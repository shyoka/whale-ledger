/**
 * 鲸账 usage facts: a pure fold of one Session's durable log into the per-request
 * token facts a bill is made of — which model answered, which billing window the
 * request fell into, and how many cached / uncached / output tokens it cost.
 *
 * No imports: the Host half wraps this in a session-projection unit, and the
 * tests run it in plain Node.
 *
 * Sampling mirrors the harness's own `tokenUsage` projection (each settled
 * Assistant step contributes its last usage sample; a later sample for the same
 * step replaces the earlier one; an `llm/retry-started` reopens the step), so
 * the facts add up to the same totals the rest of the UI shows.
 *
 * @module dsh-whale-ledger/fold
 */

/** Projection key the Host half registers. */
export const PROJECTION_KEY = 'whaleLedgerUsage';

/** Beijing time is UTC+8 all year. */
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * DeepSeek's published peak windows, as `[start, end)` minutes of the Beijing
 * day: 09:00–12:00 and 14:00–18:00 on weekdays that are not public holidays.
 * Source: https://api-docs.deepseek.com/zh-cn/quick_start/pricing
 */
const PEAK_WINDOWS = [[9 * 60, 12 * 60], [14 * 60, 18 * 60]];

/** Inclusive `YYYY-MM-DD` range as a list of dates. */
function dates(from, to) {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const end = Date.UTC(ty, tm - 1, td);
  const list = [];
  for (let day = Date.UTC(fy, fm - 1, fd); day <= end; day += 86400000) {
    const value = new Date(day);
    list.push(`${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`);
  }
  return list;
}

/**
 * Chinese public holidays, as Beijing dates. A weekday that is a public holiday
 * is billed off-peak all day; weekends already are.
 *
 * - 2026: 国务院办公厅关于2026年部分节假日安排的通知（国办发明电〔2025〕7号）
 *   https://www.gov.cn/zhengce/content/202511/content_7047090.htm
 * - 2027: 国务院办公厅关于2027年部分节假日安排的通知（国办发明电〔2026〕10号）
 *   https://www.gov.cn/zhengce/content/202611/content_7085101.htm
 *
 * Make-up workdays that fall on a weekend stay off-peak: the price page says
 * weekends are off-peak, not "days off work".
 */
export const BUILTIN_HOLIDAYS = Object.freeze([
  ...dates('2026-01-01', '2026-01-03'),
  ...dates('2026-02-15', '2026-02-23'),
  ...dates('2026-04-04', '2026-04-06'),
  ...dates('2026-05-01', '2026-05-05'),
  ...dates('2026-06-19', '2026-06-21'),
  ...dates('2026-09-25', '2026-09-27'),
  ...dates('2026-10-01', '2026-10-07'),
  ...dates('2027-01-01', '2027-01-03'),
  ...dates('2027-02-05', '2027-02-13'),
  ...dates('2027-04-03', '2027-04-05'),
  ...dates('2027-05-01', '2027-05-05'),
  ...dates('2027-06-09', '2027-06-09'),
  ...dates('2027-09-15', '2027-09-15'),
  ...dates('2027-10-01', '2027-10-07'),
]);

/**
 * The holiday calendar in force: a non-empty configured list replaces the
 * built-in one, an empty or absent list keeps it.
 * @param configured - `holidays` from the Host row's configuration.
 * @returns the dates in force and a fingerprint of that list.
 */
export function resolveHolidays(configured) {
  const own = Array.isArray(configured)
    ? [...new Set(configured.filter((value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)))].sort()
    : [];
  const list = own.length > 0 ? own : [...BUILTIN_HOLIDAYS];
  let hash = 0x811c9dc5;
  for (const character of list.join(',')) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return { list, fingerprint: hash };
}

/**
 * The Beijing calendar date of an instant.
 * @param time - epoch milliseconds.
 * @returns `YYYY-MM-DD` in Beijing time.
 */
export function beijingDate(time) {
  const value = new Date(time + BEIJING_OFFSET_MS);
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Whether DeepSeek bills an instant at the peak rate.
 * @param time - epoch milliseconds.
 * @param holidays - public-holiday dates (`YYYY-MM-DD`, Beijing).
 * @returns true inside a peak window on a weekday that is not a holiday.
 */
export function isPeak(time, holidays) {
  if (typeof time !== 'number' || !Number.isFinite(time)) return false;
  const value = new Date(time + BEIJING_OFFSET_MS);
  const weekday = value.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  if (holidays.has(beijingDate(time))) return false;
  const minutes = value.getUTCHours() * 60 + value.getUTCMinutes();
  return PEAK_WINDOWS.some(([start, end]) => minutes >= start && minutes < end);
}

/** A non-negative finite token count, or undefined. */
function count(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** The usage sample an Assistant settlement carries, or undefined. */
function usageOf(event) {
  const data = event.data;
  if (data === null || typeof data !== 'object') return undefined;
  if (event.type === 'assistant/message' && data.usage !== undefined) return data.usage;
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined;
  const stream = Array.isArray(data.stream) ? data.stream : [];
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index];
    if (record !== null && typeof record === 'object' && record.type === 'chunk' && record.chunk?.type === 'usage') {
      return record.chunk.usage;
    }
  }
  return undefined;
}

/** The route a request event names, or undefined. */
function routeOf(event) {
  const config = event.type === 'request/header' ? event.data?.header?.config : event.data;
  if (config === null || typeof config !== 'object' || typeof config.model !== 'string') return undefined;
  return { provider: typeof config.provider === 'string' ? config.provider : null, model: config.model };
}

/** One group's identity as a plain-object key. */
function groupKey(route, peak) {
  return JSON.stringify([route?.provider ?? null, route?.model ?? null, peak]);
}

/** The billing buckets of one usage sample, or undefined when a count is unusable. */
function bucketsOf(usage) {
  if (usage === null || typeof usage !== 'object') return undefined;
  const input = count(usage.inputTokens);
  const output = count(usage.outputTokens);
  if (input === undefined || output === undefined) return undefined;
  return {
    hit: count(usage.cacheReadTokens) ?? 0,
    miss: input + (count(usage.cacheWriteTokens) ?? 0),
    out: output,
  };
}

/** An empty group. */
function emptyGroup(route, peak) {
  return { provider: route?.provider ?? null, model: route?.model ?? null, peak, hit: 0, miss: 0, out: 0, requests: 0 };
}

/**
 * Schemas for the unit when `zod` is not resolvable. The projection registry
 * only calls `.parse`, so a validator exposing that is enough; it still
 * rejects a malformed checkpoint row instead of folding garbage.
 * @returns the state and view schemas.
 */
export function createFallbackSchemas() {
  const fail = (what) => {
    throw new TypeError(`whaleLedgerUsage: ${what}`);
  };
  const tokenCount = (value, what) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail(`${what} must be a non-negative number`);
  };
  const group = (value, what) => {
    if (value === null || typeof value !== 'object') fail(`${what} must be an object`);
    if (value.provider !== null && typeof value.provider !== 'string') fail(`${what}.provider must be a string or null`);
    if (value.model !== null && typeof value.model !== 'string') fail(`${what}.model must be a string or null`);
    if (typeof value.peak !== 'boolean') fail(`${what}.peak must be a boolean`);
    tokenCount(value.hit, `${what}.hit`);
    tokenCount(value.miss, `${what}.miss`);
    tokenCount(value.out, `${what}.out`);
    if (!Number.isInteger(value.requests) || value.requests < 0) fail(`${what}.requests must be a count`);
  };
  const state = (value) => {
    if (value === null || typeof value !== 'object') fail('state must be an object');
    if (value.groups === null || typeof value.groups !== 'object') fail('state.groups must be an object');
    for (const [key, entry] of Object.entries(value.groups)) group(entry, `state.groups[${JSON.stringify(key)}]`);
    if (value.last !== null) {
      if (typeof value.last !== 'object') fail('state.last must be an object or null');
      if (!Number.isFinite(value.last.turn) || !Number.isFinite(value.last.step)) fail('state.last.turn/step must be numbers');
      if (typeof value.last.key !== 'string') fail('state.last.key must be a string');
      tokenCount(value.last.hit, 'state.last.hit');
      tokenCount(value.last.miss, 'state.last.miss');
      tokenCount(value.last.out, 'state.last.out');
    }
    if (value.route !== null) {
      if (typeof value.route !== 'object' || typeof value.route.model !== 'string') fail('state.route must be an object with a model');
      if (value.route.provider !== null && typeof value.route.provider !== 'string') fail('state.route.provider must be a string or null');
    }
    if (value.step !== null) {
      if (typeof value.step !== 'object' || !Number.isFinite(value.step.turn) || !Number.isFinite(value.step.step) || !Number.isFinite(value.step.time)) {
        fail('state.step must be an object with turn, step and time');
      }
    }
    return value;
  };
  return {
    stateSchema: { parse: state },
    viewSchema: {
      parse: (value) => {
        if (value === null || typeof value !== 'object') fail('view must be an object');
        if (!Number.isInteger(value.requests) || value.requests < 0) fail('view.requests must be a count');
        if (!Array.isArray(value.groups)) fail('view.groups must be an array');
        value.groups.forEach((entry, index) => group(entry, `view.groups[${index}]`));
        return value;
      },
    },
  };
}

/**
 * Build the projection unit for one holiday calendar.
 *
 * `stateVersion` folds in the calendar's fingerprint: a changed calendar must
 * not reuse a checkpoint that classified requests under the old one.
 *
 * @param options - calendar and the two schemas the registry validates with.
 * @param options.holidays - public-holiday dates in force.
 * @param options.fingerprint - fingerprint of that list.
 * @param options.stateSchema - schema of the persisted state.
 * @param options.viewSchema - schema of the client view.
 * @returns a session-projection definition.
 */
export function createUnit({ holidays, fingerprint, stateSchema, viewSchema }) {
  const calendar = holidays instanceof Set ? holidays : new Set(holidays);
  return {
    key: PROJECTION_KEY,
    stateVersion: 1 + (fingerprint % 1000000),
    stateSchema,
    init: () => ({ groups: {}, last: null, route: null, step: null }),
    apply: (state, event) => {
      if (event === null || typeof event !== 'object') return state;
      switch (event.type) {
        case 'request/header':
        case 'request/context': {
          const route = routeOf(event);
          if (route === undefined) return state;
          return state.route?.provider === route.provider && state.route?.model === route.model
            ? state
            : { ...state, route };
        }
        case 'step/start':
          return { ...state, step: { turn: event.data.turn, step: event.data.step, time: event.time } };
        case 'step/end':
          return state.step === null ? state : { ...state, step: null };
        case 'llm/retry-started': {
          const open = state.last !== null && state.last.turn === event.data.turn && state.last.step === event.data.step;
          return open ? { ...state, last: null } : state;
        }
        case 'assistant/message':
        case 'assistant/attempt': {
          const buckets = bucketsOf(usageOf(event));
          if (buckets === undefined) return state;
          const { turn, step } = event.data;
          const started = state.step !== null && state.step.turn === turn && state.step.step === step
            ? state.step.time
            : event.time;
          const peak = isPeak(started, calendar);
          const key = groupKey(state.route, peak);
          const previous = state.last !== null && state.last.turn === turn && state.last.step === step ? state.last : null;
          if (previous !== null && previous.key === key
            && previous.hit === buckets.hit && previous.miss === buckets.miss && previous.out === buckets.out) {
            return state;
          }
          const groups = { ...state.groups };
          if (previous !== null) {
            const before = groups[previous.key];
            if (before !== undefined) {
              const left = {
                ...before,
                hit: before.hit - previous.hit,
                miss: before.miss - previous.miss,
                out: before.out - previous.out,
                requests: before.requests - 1,
              };
              if (left.requests <= 0) delete groups[previous.key];
              else groups[previous.key] = left;
            }
          }
          const current = groups[key] ?? emptyGroup(state.route, peak);
          groups[key] = {
            ...current,
            hit: current.hit + buckets.hit,
            miss: current.miss + buckets.miss,
            out: current.out + buckets.out,
            requests: current.requests + 1,
          };
          return { ...state, groups, last: { turn, step, key, ...buckets } };
        }
        default:
          return state;
      }
    },
    wire: {
      viewSchema,
      summary: false,
      view: (state) => ({
        requests: Object.values(state.groups).reduce((total, group) => total + group.requests, 0),
        groups: Object.values(state.groups).map(({ provider, model, peak, hit, miss, out, requests }) => ({
          provider, model, peak, hit, miss, out, requests,
        })),
      }),
    },
  };
}
