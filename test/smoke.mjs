#!/usr/bin/env node
/**
 * 鲸账 smoke test: load the Client module with stubbed browser globals and
 * React, run its registration, then render every surface once with plausible
 * projection values.
 *
 * It proves the module parses, registers all five contributions, and that the
 * render paths and cost arithmetic hold — it is not a visual check.
 *
 *   node test/smoke.mjs
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'client.js'), 'utf8');

let registration;
globalThis.window = { __ModuleLoader__: { load(value) { registration = value; } } };
globalThis.document = {
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
  head: { appendChild() {} },
};

// eslint-disable-next-line no-new-func -- the module registers itself on window
new Function(source)();

/** Minimal React stand-in: createElement suffices for the pure components used here. */
const React = {
  Fragment: Symbol('Fragment'),
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState: (initial) => [initial, () => {}],
};
const module = registration.factory((specifier) => {
  if (specifier === 'react') return React;
  throw new Error(`unexpected require: ${specifier}`);
});
assert.equal(typeof module.apply, 'function', 'module exports apply');
assert.deepEqual(module.inject, ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs']);

const surfaces = new Map();
const tabTypes = [];
const labels = [];
const t = (key, params) => (params === undefined ? key : `${key}(${JSON.stringify(params)})`);
const ctx = {
  locale: {
    register: (ns, dicts) => {
      assert.equal(ns, 'whaleLedger');
      assert.deepEqual(Object.keys(dicts).sort(), ['en', 'zh']);
      assert.equal(Object.keys(dicts.zh).length, Object.keys(dicts.en).length, 'locale key parity');
      return () => {};
    },
    bind: () => t,
  },
  sidebarRightTabs: { register: (definition) => { tabTypes.push(definition); return () => {}; } },
  slots: {
    inject: (_name, callback) => { callback(); return () => {}; },
    register: (options, component) => { surfaces.set(`${options.name}|${options.key ?? options.id}`, component); return () => {}; },
  },
  effect: (factory, label) => { labels.push(label); factory(); return () => {}; },
};
module.apply(ctx);

// --- registration ---
assert.equal(tabTypes.length, 1, 'one tab type');
assert.equal(tabTypes[0].kind, 'token-usage');
assert.equal(tabTypes[0].id, 'dsh-whale-ledger');
assert.ok(tabTypes[0].guide.length >= 1, 'listed in the sidebar guide');
assert.equal(surfaces.size, 3, 'tab body, tab title, header chip');
assert.equal(labels.length, 6, 'dictionaries, styles, type, body, title, chip');

const tab = surfaces.get('sidebar.right.pane.tab|dsh-whale-ledger');
const title = surfaces.get('sidebar.right.pane.tab.title|dsh-whale-ledger');
const chip = surfaces.get('conversation.session.header.utilities|dsh-whale-ledger');
assert.ok(tab && title && chip, 'all three surfaces registered');

/** Flatten a stubbed element tree into its text nodes. */
function text(node, out = []) {
  if (node === null || node === undefined || node === false) return out;
  if (Array.isArray(node)) {
    for (const child of node) text(child, out);
    return out;
  }
  if (typeof node === 'object' && 'children' in node) text(node.children, out);
  else out.push(String(node));
  return out;
}

const full = {
  contextPressure: { pressureTokens: 57000, projectedTokens: 57600, contextWindow: 128000 },
  contextBreakdown: { systemTokens: 4200, toolsTokens: 8900, messageTokens: 44500 },
  tokenUsage: { uncachedInputTokens: 200000, cacheReadTokens: 500000, cacheWriteTokens: 0, outputTokens: 50000 },
  sessionStats: { turns: 12, steps: 48, llmMs: 180000, toolMs: 45000, ttftMs: 1, ttftSteps: 1, decodeMs: 20000, decodeTokens: 50000 },
  modelSelection: { lastUsed: { provider: 'deepseek-account', model: 'deepseek-flash' }, next: null },
};
const renderTab = (projections) => text(tab({ useProjection: (key) => projections[key], t })).join(' | ');

// --- flash pricing: 500K hit + 200K miss + 50K output = ¥0.410 / ¥0.820 ---
const flashPage = renderTab(full);
assert.match(flashPage, /45%/, 'context occupancy');
assert.match(flashPage, /57\.6K \/ 128K/, 'context used / length');
assert.match(flashPage, /128,000/, 'exact context length');
assert.match(flashPage, /¥0\.410 – ¥0\.820/, 'off-peak and peak CNY range');
assert.match(flashPage, /\$0\.0615 – \$0\.123/, 'off-peak and peak USD range');
assert.match(flashPage, /deepseek-flash/, 'priced model row');
assert.match(flashPage, /750,000/, 'session total tokens');
assert.match(flashPage, /71\.4%/, 'cache hit rate');

// --- pro tier: 500K hit + 200K miss + 50K output = ¥1.65 / ¥3.30 ---
const proPage = renderTab({
  ...full,
  modelSelection: { lastUsed: { provider: 'deepseek-account', model: 'deepseek-v4-pro' }, next: null },
});
assert.match(proPage, /¥1\.65 – ¥3\.30/, 'pro price tier');

// --- no data yet, and an unpriced model ---
assert.match(renderTab({}), /context\.empty/);
assert.match(renderTab({ usage: undefined }), /cost\.empty/);
const unknown = renderTab({
  ...full,
  modelSelection: { lastUsed: { provider: 'other', model: 'mystery-model' }, next: null },
});
assert.match(unknown, /cost\.unknownModel/, 'unpriced model says so instead of guessing');

// --- title chip and header chip render without data ---
title({ useProjection: (key) => full[key], t });
chip({ sessionId: 'session-1', useProjection: (key) => full[key], openUsage: () => {}, t });
chip({ sessionId: 'session-1', useProjection: () => undefined, openUsage: () => {}, t });

console.log('鲸账 smoke test: ok');
