#!/usr/bin/env node
/**
 * 鲸账 client smoke test: load the browser module with stubbed browser globals
 * and a tiny React runtime, then render every surface and drive the price
 * editor like a user.
 *
 * It proves the module parses, registers all five contributions, that the bill
 * arithmetic holds, and which settings operations the editor sends — it is not
 * a visual check.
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

/** Minimal React runtime: element trees plus the two hooks the editor uses. */
function createRuntime() {
  const hooks = [];
  const effects = [];
  let cursor = 0;
  const React = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (initial) => {
      const slot = cursor;
      cursor += 1;
      if (!(slot in hooks)) hooks[slot] = typeof initial === 'function' ? initial() : initial;
      return [hooks[slot], (next) => {
        hooks[slot] = typeof next === 'function' ? next(hooks[slot]) : next;
      }];
    },
    useEffect: (fn) => { effects.push(fn); },
  };
  return {
    React,
    /** Drop hook memory; a new card mount starts from its initial state. */
    reset() {
      hooks.length = 0;
      effects.length = 0;
    },
    render(Component, props) {
      cursor = 0;
      effects.length = 0;
      const tree = Component(props);
      for (const effect of effects.splice(0)) effect();
      return tree;
    },
  };
}

const runtime = createRuntime();
const module = registration.factory((specifier) => {
  if (specifier === 'react') return runtime.React;
  throw new Error(`unexpected require: ${specifier}`);
});
assert.equal(typeof module.apply, 'function', 'module exports apply');
assert.deepEqual(module.inject, ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs']);

/**
 * The fake settings form the client resolves once and then keeps reading. Its
 * snapshot is swapped per scenario, the way the real mirror republishes one.
 */
const form = (() => {
  let snapshot = { status: 'ready', value: { prices: {} }, writable: true, revision: 0 };
  const writes = [];
  return {
    writes,
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    show: ({ status = 'ready', writable = true, prices = {} } = {}) => {
      snapshot = { status, value: status === 'ready' ? { prices } : undefined, writable, revision: snapshot.revision + 1 };
    },
    mutate: (ops) => {
      writes.push(ops);
      const prices = { ...snapshot.value?.prices };
      for (const op of ops) {
        if (op.op === 'set') prices[op.path[1]] = op.value;
        else delete prices[op.path[1]];
      }
      snapshot = { ...snapshot, value: { prices }, revision: snapshot.revision + 1 };
      return Promise.resolve(true);
    },
  };
})();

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
      for (const key of Object.keys(dicts.zh)) assert.ok(key in dicts.en, `en is missing ${key}`);
      return () => {};
    },
    bind: () => t,
  },
  get: (name) => (name === 'configForms' ? { get: () => form } : undefined),
  sidebarRightTabs: { register: (definition) => { tabTypes.push(definition); return () => {}; } },
  slots: {
    inject: (_name, callback) => { callback(); return () => {}; },
    register: (options, component) => { surfaces.set(`${options.name}|${options.key ?? options.id}`, { options, component }); return () => {}; },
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

const entry = surfaces.get('sidebar.right.pane.tab|dsh-whale-ledger');
const title = surfaces.get('sidebar.right.pane.tab.title|dsh-whale-ledger').component;
const chip = surfaces.get('conversation.session.header.utilities|dsh-whale-ledger').component;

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

/** Find one element by its React key. */
function find(node, key) {
  if (node === null || node === undefined || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((child) => find(child, key)).find(Boolean);
  if (node.props?.key === key) return node;
  return find(node.children, key);
}

/** Mount the price card as a new instance (React would reset its hooks). */
function mountCard(page) {
  runtime.reset();
  const element = find(page, 'prices');
  return runtime.render(element.type, element.props);
}

/** Re-render the mounted card after an interaction. */
function redraw(page) {
  const element = find(page, 'prices');
  return runtime.render(element.type, element.props);
}

const projections = {
  contextPressure: { pressureTokens: 57000, projectedTokens: 57600, contextWindow: 128000 },
  contextBreakdown: { systemTokens: 4200, toolsTokens: 8900, messageTokens: 44500 },
  tokenUsage: { uncachedInputTokens: 250000, cacheReadTokens: 600000, cacheWriteTokens: 0, outputTokens: 60000 },
  sessionStats: { turns: 12, steps: 48, llmMs: 180000, toolMs: 45000, ttftMs: 1, ttftSteps: 1, decodeMs: 20000, decodeTokens: 50000 },
  modelSelection: { lastUsed: { provider: 'deepseek-account', model: 'deepseek-flash' }, next: null },
};
/** Two flash groups: 12 off-peak requests, then 5 at the peak rate. */
const facts = {
  requests: 17,
  groups: [
    { provider: 'deepseek-account', model: 'deepseek-flash', peak: false, hit: 500000, miss: 200000, out: 50000, requests: 12 },
    { provider: 'deepseek-account', model: 'deepseek-flash', peak: true, hit: 100000, miss: 50000, out: 10000, requests: 5 },
  ],
};

/** Render the tab through its registered inject face, like the renderer does. */
function renderTab(extra = {}, settings = form) {
  const values = { ...projections, ...extra };
  const injected = entry.options.inject();
  const page = runtime.render(entry.component, {
    useProjection: (key) => values[key],
    usePricing: (selector) => selector(injected.hooks.pricing.getSnapshot()),
    priceForm: injected.priceForm,
    t,
  });
  return { page, rendered: text(page).join(' | '), attrs: page.props, injected };
}

// --- exact bill from facts: ¥0.41 off-peak + ¥0.184 at the peak rate ---
const billed = renderTab({ whaleLedgerUsage: facts });
assert.equal(billed.attrs['data-ledger-cost'], 'facts');
assert.match(billed.rendered, /bill\.title/);
assert.match(billed.rendered, /45%/, 'context occupancy');
assert.match(billed.rendered, /¥0\.594\b/, 'exact CNY total');
assert.match(billed.rendered, /\$0\.0891\b/, 'exact USD total');
assert.match(billed.rendered, /bill\.requests\({"count":17}\)/);
assert.match(billed.rendered, /bill\.offPeak/);
assert.match(billed.rendered, /bill\.peak/);
assert.doesNotMatch(billed.rendered, /cost\.fallback/, 'no estimate note when facts exist');

// --- the user's own prices win, and carry no USD figure ---
form.show({ prices: { '*flash*': { hit: 0.1, miss: 2, out: 8, peakFactor: 1 } } });
const customPage = renderTab({ whaleLedgerUsage: facts });
assert.match(customPage.rendered, /¥1\.04\b/, 'custom price, no peak surcharge');
assert.doesNotMatch(customPage.rendered, /\$/, 'custom prices are CNY only');

// --- a model nothing prices is reported, not guessed ---
const unpriced = renderTab({
  whaleLedgerUsage: {
    requests: 1,
    groups: [{ provider: 'x', model: 'mystery-model', peak: false, hit: 0, miss: 1000, out: 100, requests: 1 }],
  },
});
assert.match(unpriced.rendered, /bill\.unpriced/);
assert.match(unpriced.rendered, /bill\.unpricedNote/);

// --- without the Host facts the card falls back to the range estimate ---
const estimated = renderTab();
assert.equal(estimated.attrs['data-ledger-cost'], 'estimate');
assert.match(estimated.rendered, /cost\.fallback/);
assert.match(estimated.rendered, /¥0\.50[0-9]* – ¥1\.00[0-9]*/, 'off-peak to peak range');

// --- price editor: unchanged rows write nothing ---
form.writes.length = 0;
const edited = renderTab({ whaleLedgerUsage: facts });
let card = mountCard(edited.page);
assert.match(text(card).join(' | '), /price\.builtinRow/, 'built-in table shown');
find(card, 'save').props.onClick();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.deepEqual(form.writes, [], 'an unchanged table writes nothing');

// --- editing one rate sends a single keyed set ---
const hitInput = (function walk(node) {
  if (node === null || node === undefined || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map(walk).find(Boolean);
  if (node.type === 'input' && node.props?.value === '0.1') return node;
  return walk(node.children);
}(card));
assert.ok(hitInput, 'hit input rendered for the saved row');
hitInput.props.onChange({ target: { value: '0.2' } });
card = redraw(edited.page);
find(card, 'save').props.onClick();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.deepEqual(form.writes, [[{ op: 'set', path: ['prices', '*flash*'], value: { hit: 0.2, miss: 2, out: 8, peakFactor: 1 } }]]);

// --- removing a row sends an unset for its key ---
form.writes.length = 0;
form.show({ prices: { 'a-model': { hit: 1, miss: 2, out: 3, peakFactor: 1 } } });
const removed = renderTab({ whaleLedgerUsage: facts });
let removedCard = mountCard(removed.page);
find(removedCard, 'remove').props.onClick();
removedCard = redraw(removed.page);
find(removedCard, 'save').props.onClick();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.deepEqual(form.writes, [[{ op: 'unset', path: ['prices', 'a-model'] }]]);

// --- an unusable row never reaches the Host ---
form.writes.length = 0;
form.show({ prices: { bad: { hit: -1, miss: 1, out: 1, peakFactor: 1 } } });
const brokenPage = renderTab({ whaleLedgerUsage: facts });
const brokenCard = mountCard(brokenPage.page);
find(brokenCard, 'save').props.onClick();
await new Promise((resolve) => setTimeout(resolve, 0));
assert.deepEqual(form.writes, [], 'invalid prices are not written');

// --- no settings form: the card says so instead of breaking ---
form.show({ status: 'unavailable', writable: false });
const none = renderTab({ whaleLedgerUsage: facts });
const noneCard = mountCard(none.page);
assert.match(text(noneCard).join(' | '), /price\.unavailable/);

// --- title chip and header chip render with and without data ---
title({ useProjection: (key) => projections[key], t });
chip({ sessionId: 'session-1', useProjection: (key) => projections[key], openUsage: () => {}, t });
chip({ sessionId: 'session-1', useProjection: () => undefined, openUsage: () => {}, t });

console.log('鲸账 client smoke test: ok');
