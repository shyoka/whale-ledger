#!/usr/bin/env node
/**
 * 鲸账 fold test: drive the pure usage fold with synthetic events and, when
 * `WHALE_LEDGER_LOG` points at a decompressed session JSONL, cross-check it
 * against the harness's own `tokenUsage` sampling rules on real history.
 *
 *   node test/fold.test.mjs
 *   WHALE_LEDGER_LOG=/path/to/session.jsonl node test/fold.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUILTIN_HOLIDAYS, PROJECTION_KEY, beijingDate, createUnit, isPeak, resolveHolidays } from '../fold.js';

const passthrough = { parse: (value) => value };
const unit = (holidays = BUILTIN_HOLIDAYS) => createUnit({
  holidays,
  fingerprint: resolveHolidays(holidays).fingerprint,
  stateSchema: passthrough,
  viewSchema: passthrough,
});
const fold = (events, holidays) => {
  const u = unit(holidays);
  return events.reduce((state, event) => u.apply(state, event), u.init());
};
const view = (state, holidays) => unit(holidays).wire.view(state);

/** 2026-12-08 is a Tuesday; 2026-12-12 a Saturday; 2026-10-01 a public holiday. */
const at = (iso) => Date.parse(iso);
const step = (turn, n, time) => ({ type: 'step/start', seq: 0, time, data: { turn, step: n } });
const header = (model, time) => ({ type: 'request/header', seq: 0, time, data: { header: { config: { provider: 'p', model } }, reason: 'initial' } });
const message = (turn, n, time, usage) => ({ type: 'assistant/message', seq: 0, time, data: { turn, step: n, usage } });

// --- peak windows, Beijing time ---
assert.equal(isPeak(at('2026-12-08T01:30:00Z'), new Set()), true, '09:30 Beijing is peak');
assert.equal(isPeak(at('2026-12-08T03:59:59Z'), new Set()), true, '11:59:59 Beijing is peak');
assert.equal(isPeak(at('2026-12-08T04:00:00Z'), new Set()), false, '12:00 Beijing is the lunch break');
assert.equal(isPeak(at('2026-12-08T06:00:00Z'), new Set()), true, '14:00 Beijing is peak');
assert.equal(isPeak(at('2026-12-08T09:59:59Z'), new Set()), true, '17:59:59 Beijing is peak');
assert.equal(isPeak(at('2026-12-08T10:00:00Z'), new Set()), false, '18:00 Beijing is off-peak');
assert.equal(isPeak(at('2026-12-12T02:00:00Z'), new Set()), false, 'Saturday is off-peak all day');
assert.equal(isPeak(at('2026-12-06T02:00:00Z'), new Set()), false, 'Sunday is off-peak all day');
assert.equal(isPeak(at('2026-10-01T02:00:00Z'), new Set(BUILTIN_HOLIDAYS)), false, 'a public holiday is off-peak');
assert.equal(isPeak(at('2026-10-01T02:00:00Z'), new Set()), true, 'without the calendar it is a plain Thursday');
assert.equal(beijingDate(at('2026-12-08T16:30:00Z')), '2026-12-09', 'Beijing date crosses midnight at 16:00 UTC');

// --- the calendar in force ---
assert.ok(BUILTIN_HOLIDAYS.includes('2026-02-17') && BUILTIN_HOLIDAYS.includes('2027-10-07'));
assert.equal(BUILTIN_HOLIDAYS.length, new Set(BUILTIN_HOLIDAYS).size, 'no duplicate dates');
assert.deepEqual(resolveHolidays([]).list, [...BUILTIN_HOLIDAYS], 'empty configuration keeps the built-in calendar');
assert.deepEqual(resolveHolidays(['2026-01-01', 'nope', '2026-01-01']).list, ['2026-01-01'], 'a configured list replaces it');
assert.notEqual(resolveHolidays([]).fingerprint, resolveHolidays(['2026-01-01']).fingerprint, 'a different calendar fingerprints differently');
assert.equal(unit().stateVersion, 1 + (resolveHolidays([]).fingerprint % 1000000));
assert.equal(unit().key, PROJECTION_KEY);
assert.equal(unit().wire.summary, false, 'kept out of session-list summaries');

// --- one request: its own model, window and tokens ---
const one = fold([
  header('deepseek-flash', at('2026-12-08T01:00:00Z')),
  step(1, 1, at('2026-12-08T01:00:01Z')),
  message(1, 1, at('2026-12-08T01:00:20Z'), { inputTokens: 200, outputTokens: 30, cacheReadTokens: 800, cacheWriteTokens: 5 }),
  { type: 'step/end', seq: 0, time: at('2026-12-08T01:00:21Z'), data: { turn: 1, step: 1 } },
]);
assert.deepEqual(view(one), {
  requests: 1,
  groups: [{ provider: 'p', model: 'deepseek-flash', peak: true, hit: 800, miss: 205, out: 30, requests: 1 }],
});

// --- a later sample for the same step replaces the earlier one ---
const replaced = fold([
  header('deepseek-flash', at('2026-12-08T01:00:00Z')),
  step(1, 1, at('2026-12-08T01:00:01Z')),
  { type: 'assistant/attempt', seq: 0, time: at('2026-12-08T01:00:10Z'), data: { turn: 1, step: 1, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 100, outputTokens: 5 } } }] } },
  message(1, 1, at('2026-12-08T01:00:20Z'), { inputTokens: 200, outputTokens: 30, cacheReadTokens: 800 }),
]);
assert.deepEqual(view(replaced).groups, [
  { provider: 'p', model: 'deepseek-flash', peak: true, hit: 800, miss: 200, out: 30, requests: 1 },
], 'the attempt is replaced, not added');

// --- an identical repeat changes nothing ---
const before = fold([
  header('deepseek-flash', at('2026-12-08T01:00:00Z')),
  step(1, 1, at('2026-12-08T01:00:01Z')),
  message(1, 1, at('2026-12-08T01:00:20Z'), { inputTokens: 200, outputTokens: 30 }),
]);
const after = unit().apply(before, message(1, 1, at('2026-12-08T01:00:25Z'), { inputTokens: 200, outputTokens: 30 }));
assert.equal(after, before, 'same reference: nothing republishes');

// --- a retry adds its own request ---
const retried = fold([
  header('deepseek-flash', at('2026-12-08T01:00:00Z')),
  step(1, 1, at('2026-12-08T01:00:01Z')),
  message(1, 1, at('2026-12-08T01:00:20Z'), { inputTokens: 200, outputTokens: 30 }),
  { type: 'llm/retry-started', seq: 0, time: at('2026-12-08T01:00:21Z'), data: { turn: 1, step: 1 } },
  message(1, 1, at('2026-12-08T01:00:40Z'), { inputTokens: 220, outputTokens: 40 }),
]);
assert.deepEqual(view(retried).groups[0], { provider: 'p', model: 'deepseek-flash', peak: true, hit: 0, miss: 420, out: 70, requests: 2 });

// --- a model switch and a window change split the groups ---
const mixed = fold([
  header('deepseek-flash', at('2026-12-08T01:00:00Z')),
  step(1, 1, at('2026-12-08T01:00:01Z')),
  message(1, 1, at('2026-12-08T01:00:20Z'), { inputTokens: 100, outputTokens: 10 }),
  { type: 'step/end', seq: 0, time: 0, data: { turn: 1, step: 1 } },
  header('minimax-cn/MiniMax-M4', at('2026-12-08T10:00:00Z')),
  step(2, 1, at('2026-12-08T10:00:01Z')),
  message(2, 1, at('2026-12-08T10:00:20Z'), { inputTokens: 300, outputTokens: 20, cacheReadTokens: 900 }),
]);
assert.deepEqual(view(mixed), {
  requests: 2,
  groups: [
    { provider: 'p', model: 'deepseek-flash', peak: true, hit: 0, miss: 100, out: 10, requests: 1 },
    { provider: 'p', model: 'minimax-cn/MiniMax-M4', peak: false, hit: 900, miss: 300, out: 20, requests: 1 },
  ],
});

// --- unusable events are ignored, not folded ---
const quiet = unit().init();
for (const event of [
  null,
  { type: 'turn/start', seq: 0, time: 0, data: { turn: 1 } },
  { type: 'assistant/message', seq: 0, time: 0, data: { turn: 1, step: 1 } },
  message(1, 1, 0, { inputTokens: -1, outputTokens: 5 }),
  { type: 'request/header', seq: 0, time: 0, data: { header: {} } },
]) {
  assert.equal(unit().apply(quiet, event), quiet, `ignored: ${JSON.stringify(event?.type ?? null)}`);
}

// --- real history: the facts must add up to the harness's own totals ---
const logPath = process.env.WHALE_LEDGER_LOG;
if (logPath) {
  const events = readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((row) => typeof row.type === 'string' && row.type !== 'session');
  const usageOf = (event) => {
    if (event.type === 'assistant/message' && event.data.usage !== undefined) return event.data.usage;
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined;
    const stream = Array.isArray(event.data.stream) ? event.data.stream : [];
    for (let index = stream.length - 1; index >= 0; index -= 1) {
      const record = stream[index];
      if (record?.type === 'chunk' && record.chunk?.type === 'usage') return record.chunk.usage;
    }
    return undefined;
  };
  // The `tokenUsage` projection's rules, restated: last sample per step replaces, a retry reopens.
  let totals = { input: 0, output: 0, read: 0, write: 0 };
  let last = null;
  for (const event of events) {
    if (event.type === 'llm/retry-started') {
      if (last !== null && last.turn === event.data.turn && last.step === event.data.step) last = null;
      continue;
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue;
    const usage = usageOf(event);
    if (usage === undefined) continue;
    const buckets = { input: usage.inputTokens, output: usage.outputTokens, read: usage.cacheReadTokens ?? 0, write: usage.cacheWriteTokens ?? 0 };
    const previous = last !== null && last.turn === event.data.turn && last.step === event.data.step ? last.buckets : null;
    if (previous !== null && JSON.stringify(previous) === JSON.stringify(buckets)) continue;
    for (const key of Object.keys(totals)) totals[key] += buckets[key] - (previous?.[key] ?? 0);
    last = { turn: event.data.turn, step: event.data.step, buckets };
  }
  const factsView = view(events.reduce((state, event) => unit().apply(state, event), unit().init()));
  const facts = factsView.groups.reduce((sum, group) => ({
    hit: sum.hit + group.hit,
    miss: sum.miss + group.miss,
    out: sum.out + group.out,
    requests: sum.requests + group.requests,
  }), { hit: 0, miss: 0, out: 0, requests: 0 });
  assert.equal(facts.hit, totals.read, 'cache reads match tokenUsage');
  assert.equal(facts.miss, totals.input + totals.write, 'uncached input plus cache writes match tokenUsage');
  assert.equal(facts.out, totals.output, 'output matches tokenUsage');
  assert.equal(factsView.requests, facts.requests);
  console.log(`  real log: ${events.length} events, ${factsView.requests} requests, ${factsView.groups.length} groups`);
  for (const group of factsView.groups) {
    console.log(`    ${group.model ?? '(unknown)'} ${group.peak ? 'peak' : 'off-peak'} x${group.requests}: hit ${group.hit}, miss ${group.miss}, out ${group.out}`);
  }
}

console.log('鲸账 fold test: ok');
