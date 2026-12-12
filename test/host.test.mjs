#!/usr/bin/env node
/**
 * 鲸账 Host test: load the Host half with a fake projection registry, then
 * drive the unit it registers the way the registry does — build a cell, fold
 * committed events, validate the wire view — and check the configuration
 * schema the settings form edits.
 *
 *   node test/host.test.mjs
 */
import assert from 'node:assert/strict';
import { apply, Config, inject } from '../host.js';

assert.deepEqual(inject, ['sessionProjections'], 'the registry is the row’s  dependency');

// --- configuration schema (absent when schemastery is not installed) ---
if (Config === undefined) {
  console.warn('  note: schemastery is not resolvable here, so the price schema is skipped');
} else {
  const empty = Config({});
  assert.equal(typeof empty.prices?.get, 'function', 'prices is a live reference');
  assert.deepEqual(empty.prices.get(), {}, 'no custom prices by default');
  assert.deepEqual(empty.holidays, [], 'the built-in holiday calendar by default');
  const configured = Config({ prices: { 'MiniMax-M4': { hit: 0.1, miss: 2, out: 8 } } });
  assert.deepEqual(configured.prices.get(), { 'MiniMax-M4': { hit: 0.1, miss: 2, out: 8, peakFactor: 1 } }, 'a row fills in the peak default');
  assert.throws(() => Config({ prices: { bad: { hit: -1, miss: 1, out: 1 } } }), 'negative rates are rejected');
  assert.throws(() => Config({ prices: { bad: { hit: 1, miss: 1, out: 1, peakFactor: 0.5 } } }), 'a peak factor below 1 is rejected');
  assert.ok(JSON.stringify(Config.toJSON()).includes('volatile'), 'prices stays volatile so the browser can edit it live');
}

// --- the registered unit ---
const registered = [];
const ctx = { sessionProjections: { register: async (definition) => { registered.push(definition); return { dispose: async () => {} }; } } };
await apply(ctx, {});
assert.equal(registered.length, 1, 'one unit per row activation');
const unit = registered[0];
assert.equal(unit.key, 'whaleLedgerUsage');
assert.equal(unit.wire.summary, false, 'kept out of session-list summaries');
assert.ok(Number.isSafeInteger(unit.stateVersion) && unit.stateVersion >= 0);
assert.equal(typeof unit.stateSchema.parse, 'function');
assert.equal(typeof unit.wire.viewSchema.parse, 'function');

/** Build a cell and fold events through it, like the registry's drive does. */
function fold(events, definition = unit) {
  let state = definition.init();
  for (const event of events) state = definition.apply(state, event);
  return definition.wire.viewSchema.parse(definition.wire.view(state));
}

const at = (iso) => Date.parse(iso);
const step = (turn, n, time) => ({ type: 'step/start', seq: 0, time, data: { turn, step: n } });
const header = (model, time) => ({ type: 'request/header', seq: 0, time, data: { header: { config: { provider: 'deepseek-account', model } }, reason: 'initial' } });
const message = (turn, n, time, usage) => ({ type: 'assistant/message', seq: 0, time, data: { turn, step: n, usage } });

// 2026-12-08 is a Tuesday: 09:30 Beijing is peak, 20:00 Beijing is off-peak.
const view = fold([
  header('deepseek-flash', at('2026-12-08T01:25:00Z')),
  step(1, 1, at('2026-12-08T01:30:00Z')),
  message(1, 1, at('2026-12-08T01:30:20Z'), { inputTokens: 200, outputTokens: 30, cacheReadTokens: 800 }),
  { type: 'step/end', seq: 0, time: at('2026-12-08T01:30:21Z'), data: { turn: 1, step: 1 } },
  header('MiniMax-M4', at('2026-12-08T11:55:00Z')),
  step(2, 1, at('2026-12-08T12:00:00Z')),
  message(2, 1, at('2026-12-08T12:00:30Z'), { inputTokens: 300, outputTokens: 20 }),
]);
assert.deepEqual(view, {
  requests: 2,
  groups: [
    { provider: 'deepseek-account', model: 'deepseek-flash', peak: true, hit: 800, miss: 200, out: 30, requests: 1 },
    { provider: 'deepseek-account', model: 'MiniMax-M4', peak: false, hit: 0, miss: 300, out: 20, requests: 1 },
  ],
});

// --- the calendar in force is configuration, and restarts the row ---
await (async () => {
  const holidays = [];
  const configured = [];
  await apply(
    { sessionProjections: { register: async (definition) => { configured.push(definition); return { dispose: async () => {} }; } } },
    { holidays: ['2026-12-08'] },
  );
  const holidayUnit = configured[0];
  assert.notEqual(holidayUnit.stateVersion, unit.stateVersion, 'a different calendar fingerprints the fold');
  const onHoliday = fold([
    header('deepseek-flash', at('2026-12-08T01:25:00Z')),
    step(1, 1, at('2026-12-08T01:30:00Z')),
    message(1, 1, at('2026-12-08T01:30:20Z'), { inputTokens: 10, outputTokens: 1 }),
  ], holidayUnit);
  assert.equal(onHoliday.groups[0].peak, false, 'a configured holiday is billed off-peak');
  assert.equal(holidays.length, 0);
})();

console.log('鲸账 host test: ok');
