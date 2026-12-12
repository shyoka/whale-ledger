/**
 * 鲸账 (Whale Ledger) Host half: the per-request usage facts the browser
 * prices, plus the configuration that says which prices and which holiday
 * calendar apply.
 *
 * The package root export is this file, so the bundle's one Loader row mounts
 * it directly. Both schema libraries are optional at runtime: without them the
 * row still activates (facts keep flowing, prices fall back to the built-in
 * table), which keeps a plain `git clone` + local install usable before
 * dependencies are installed.
 *
 * @module dsh-whale-ledger
 */
import { createFallbackSchemas, createUnit, resolveHolidays } from './fold.js';

/** The projection registry is the row's whole purpose; without it the fiber stays pending. */
export const inject = ['sessionProjections'];

/**
 * Row configuration.
 *
 * - `prices` — the user's own prices, in 元 per 1M tokens, keyed by the routed
 *   model id (`*` wildcards allowed). Volatile: the browser edits it in place
 *   through the settings form, so no restart is needed and a running Session
 *   keeps its projection. An empty map keeps the built-in DeepSeek table.
 * - `holidays` — public-holiday dates (`YYYY-MM-DD`, Beijing) billed off-peak.
 *   An empty list keeps the built-in calendar. Ordinary field: a change
 *   restarts the row so every Session refolds under the new calendar.
 *
 * `undefined` when schemastery is not resolvable; the row then activates
 * unconfigurable instead of failing.
 */
export let Config;
try {
  const { default: z } = await import('@deepseek-ai/schemastery');
  Config = z.object({
    prices: z.dict(z.object({
      hit: z.number().min(0),
      miss: z.number().min(0),
      out: z.number().min(0),
      peakFactor: z.number().min(1).default(1),
    })).default({}).volatile(),
    holidays: z.array(z.string()).default([]),
  });
} catch (error) {
  console.warn(`[dsh-whale-ledger] schemastery is not resolvable, so price settings are disabled: ${error?.message ?? error}`);
}

/**
 * The registry's schemas: zod when it resolves, a plain validator otherwise.
 * @returns state and view schemas for the unit.
 */
async function schemas() {
  let z = null;
  try {
    ({ z } = await import('zod'));
  } catch (error) {
    console.warn(`[dsh-whale-ledger] zod is not resolvable, so the usage projection is validated by its fallback schemas: ${error?.message ?? error}`);
  }
  if (z === null) return createFallbackSchemas();
  const count = z.number().nonnegative();
  const group = z.object({
    provider: z.string().nullable(),
    model: z.string().nullable(),
    peak: z.boolean(),
    hit: count,
    miss: count,
    out: count,
    requests: z.number().int().nonnegative(),
  });
  return {
    stateSchema: z.object({
      groups: z.record(z.string(), group),
      last: z.union([z.null(), z.object({
        turn: z.number(),
        step: z.number(),
        key: z.string(),
        hit: count,
        miss: count,
        out: count,
      })]),
      route: z.union([z.null(), z.object({ provider: z.string().nullable(), model: z.string() })]),
      step: z.union([z.null(), z.object({ turn: z.number(), step: z.number(), time: z.number() })]),
    }),
    viewSchema: z.object({ requests: z.number().int().nonnegative(), groups: z.array(group) }),
  };
}

/**
 * Register the `whaleLedgerUsage` projection unit for the configured calendar.
 * @param ctx - registrant context carrying the projection registry.
 * @param config - the row's resolved configuration.
 * @returns when the unit is registered.
 */
export async function apply(ctx, config) {
  const { list, fingerprint } = resolveHolidays(config?.holidays);
  await ctx.sessionProjections.register(createUnit({ holidays: list, fingerprint, ...(await schemas()) }));
}
