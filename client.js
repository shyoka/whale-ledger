/**
 * 鲸账 (Whale Ledger): the token-usage and cost sidebar for the Harness Web UI.
 *
 * Contributes three surfaces over the Session-scoped projections the harness
 * streams to the page (`contextPressure`, `contextBreakdown`, `tokenUsage`,
 * `sessionStats`, `modelSelection`, and this bundle's own `whaleLedgerUsage`
 * per-request facts):
 *
 * - a right-sidebar tab type (`token-usage`) holding the full readout, listed
 *   in the sidebar's Guide so it is discoverable without a shortcut;
 * - that tab's title chip, carrying the live context occupancy;
 * - a compact chip in the conversation header that opens the tab.
 *
 * Cost is the one derived value. When the Host half's facts are present it is
 * the exact bill: every request's own tokens, model and billing window, priced
 * with the user's prices where they defined any and the official DeepSeek table
 * otherwise. Without the facts it falls back to pricing the session's aggregate
 * tokens as an off-peak-to-peak range.
 *
 * User prices live in the Host row's volatile `prices` configuration and are
 * edited here through the harness's own settings form.
 */
window.__ModuleLoader__.load({
  id: 'dsh-whale-ledger',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Package id: this module's loader id, the tab type id, and the Host row id. */
    const PACKAGE_ID = 'dsh-whale-ledger';
    /** Locale namespace owned by this plugin. */
    const NS = 'whaleLedger';
    /** Tab type kind; also the page address suffix (`sidebar://<kind>`). */
    const KIND = 'token-usage';
    /** Style element identity, shared with the module controller's cleanup. */
    const STYLE_ID = `${PACKAGE_ID}/token-usage.css`;
    /** Projection key the Host half publishes. */
    const FACTS_KEY = 'whaleLedgerUsage';
    /** Loader row id of the Host half; the settings namespace it serves. */
    const SETTINGS_NS = `${PACKAGE_ID}-host`;
    /** Stable empty map for the price rows read from settings. */
    const NO_PRICES = Object.freeze({});

    /** Simplified Chinese dictionary (the key-set source of truth). */
    const zh = {
      'tab.title': '用量',
      'tab.titlePercent': '用量 {percent}%',
      'guide.title': '鲸账',
      'guide.description': '当前对话的上下文占用与长度、按实际请求计费的费用（可自定义价格）、缓存与输出 Token，以及轮次和耗时统计。',
      'header.label': '用量',
      'header.aria': 'Token 用量，打开侧边栏',
      'header.ariaPercent': 'Token 用量，上下文已用 {percent}%，打开侧边栏',
      'context.title': '上下文',
      'context.used': '已用',
      'context.length': '上下文长度',
      'context.request': '上次请求',
      'context.remaining': '剩余',
      'context.system': '系统提示',
      'context.tools': '工具',
      'context.messages': '对话',
      'context.empty': '还没有上下文数据。发送一条消息后，这里会显示占用情况。',
      'usage.title': '本会话累计',
      'usage.input': '输入（未缓存）',
      'usage.cacheRead': '缓存读取',
      'usage.cacheWrite': '缓存写入',
      'usage.output': '输出',
      'usage.total': '合计',
      'usage.cacheHit': '缓存命中率',
      'usage.empty': '还没有服务方报告的用量。',
      'cost.title': '费用估算',
      'cost.empty': '还没有可计价的用量。',
      'cost.unknownModel': '当前模型不在内置价目表里，暂不估算费用。',
      'cost.model': '计价模型',
      'cost.peakHint': '空闲 ～ 高峰',
      'cost.hit': '缓存命中输入',
      'cost.miss': '缓存未命中输入',
      'cost.out': '输出',
      'cost.unit': '{tokens} tok · {price}/M',
      'cost.note': '按 deepseek 官网价目表估算；高峰时段（北京时间工作日 9–12 点、14–18 点，法定节假日除外）为 2 倍价；切换过模型时按最近一次请求的模型计价。',
      'cost.fallback': 'Host 侧用量事实尚未就绪（重启 dsh web 后生效），暂按累计用量估算。',
      'bill.title': '费用',
      'bill.empty': '还没有可计价的请求。',
      'bill.peak': '高峰',
      'bill.offPeak': '空闲',
      'bill.requests': '{count} 次请求',
      'bill.unknownModel': '未知模型',
      'bill.unpriced': '未计价',
      'bill.unpricedNote': '另有 {tokens} tok 未计价：{models} 不在价目表里，可在下方「价格」中添加。',
      'bill.note': '按每条请求的实际用量、模型与发起时间计费；高峰时段（北京时间工作日 9–12 点、14–18 点，法定节假日除外）按各模型的高峰倍数计价。',
      'price.title': '价格',
      'price.builtin': '内置价目（deepseek 官网空闲价，元/百万 tokens）',
      'price.builtinRow': '{model} · 命中 {hit} / 未命中 {miss} / 输出 {out} · 高峰 ×{peak}',
      'price.custom': '自定义价格',
      'price.customHint': '按模型 id 匹配，可用 * 通配；填写后优先于内置价。单位：元/百万 tokens；高峰倍数填 1 表示不分峰谷。',
      'price.model': '模型 id',
      'price.modelPlaceholder': '如 *flash* 或 minimax-cn/MiniMax-M4',
      'price.hit': '命中',
      'price.miss': '未命中',
      'price.out': '输出',
      'price.peakFactor': '高峰倍数',
      'price.remove': '删除这条价格',
      'price.add': '添加模型',
      'price.save': '保存',
      'price.reset': '恢复默认',
      'price.saving': '保存中…',
      'price.saved': '已保存',
      'price.failed': '保存失败，请检查数值后重试',
      'price.invalid': '请填写模型 id 和不小于 0 的价格，高峰倍数不小于 1',
      'price.unavailable': 'Host 侧设置不可用（重启 dsh web 或安装依赖后恢复），暂只能使用内置价目。',
      'price.readonly': '当前 profile 不允许修改设置。',
      'activity.title': '运行统计',
      'activity.turns': '轮次',
      'activity.steps': '步骤',
      'activity.model': '模型耗时',
      'activity.tool': '工具耗时',
      'activity.speed': '输出速度',
      'activity.speedValue': '{value} tok/s',
      'activity.empty': '还没有运行数据。',
      'value.none': '—',
      'value.listSeparator': '、',
    };

    /** English dictionary, checked complete against the Chinese key set. */
    const en = {
      'tab.title': 'Usage',
      'tab.titlePercent': 'Usage {percent}%',
      'guide.title': 'Whale Ledger',
      'guide.description': 'Context occupancy and length, the exact per-request bill (with your own prices when you set them), cached and output tokens, plus turns and timing for this conversation.',
      'header.label': 'Usage',
      'header.aria': 'Token usage, open the sidebar',
      'header.ariaPercent': 'Token usage, {percent}% of the context used, open the sidebar',
      'context.title': 'Context',
      'context.used': 'Used',
      'context.length': 'Context length',
      'context.request': 'Last request',
      'context.remaining': 'Remaining',
      'context.system': 'System prompt',
      'context.tools': 'Tools',
      'context.messages': 'Conversation',
      'context.empty': 'No context data yet. Send a message and the occupancy shows up here.',
      'usage.title': 'Session totals',
      'usage.input': 'Input (uncached)',
      'usage.cacheRead': 'Cache read',
      'usage.cacheWrite': 'Cache write',
      'usage.output': 'Output',
      'usage.total': 'Total',
      'usage.cacheHit': 'Cache hit rate',
      'usage.empty': 'No provider-reported usage yet.',
      'cost.title': 'Cost estimate',
      'cost.empty': 'No billable usage yet.',
      'cost.unknownModel': 'This model is not in the built-in price table, so no cost is estimated.',
      'cost.model': 'Priced model',
      'cost.peakHint': 'off-peak – peak',
      'cost.hit': 'Cache hit input',
      'cost.miss': 'Cache miss input',
      'cost.out': 'Output',
      'cost.unit': '{tokens} tok · {price}/M',
      'cost.note': 'Estimated from the official DeepSeek price table; peak hours (weekdays 09:00–12:00 and 14:00–18:00 Beijing time, excluding Chinese public holidays) cost 2x. After a model switch the latest request\'s model prices the whole session.',
      'cost.fallback': 'The Host-side usage facts are not ready yet (they arrive after a dsh web restart), so this is an estimate from the session totals.',
      'bill.title': 'Cost',
      'bill.empty': 'No billable requests yet.',
      'bill.peak': 'peak',
      'bill.offPeak': 'off-peak',
      'bill.requests': '{count} requests',
      'bill.unknownModel': 'unknown model',
      'bill.unpriced': 'not priced',
      'bill.unpricedNote': '{tokens} more tokens are not priced: {models} is not in the price table. Add it under "Prices" below.',
      'bill.note': 'Billed from each request\'s own tokens, model and start time; peak hours (weekdays 09:00–12:00 and 14:00–18:00 Beijing time, excluding Chinese public holidays) use each model\'s peak multiplier.',
      'price.title': 'Prices',
      'price.builtin': 'Built-in table (DeepSeek off-peak list price, CNY per 1M tokens)',
      'price.builtinRow': '{model} · hit {hit} / miss {miss} / out {out} · peak x{peak}',
      'price.custom': 'Custom prices',
      'price.customHint': 'Matched against the model id, `*` wildcards allowed; a match wins over the built-in table. CNY per 1M tokens; a peak multiplier of 1 means no peak pricing.',
      'price.model': 'Model id',
      'price.modelPlaceholder': 'e.g. *flash* or minimax-cn/MiniMax-M4',
      'price.hit': 'Hit',
      'price.miss': 'Miss',
      'price.out': 'Out',
      'price.peakFactor': 'Peak x',
      'price.remove': 'Remove this price',
      'price.add': 'Add model',
      'price.save': 'Save',
      'price.reset': 'Restore defaults',
      'price.saving': 'Saving…',
      'price.saved': 'Saved',
      'price.failed': 'Save failed; check the values and try again',
      'price.invalid': 'Enter a model id and prices of 0 or more; the peak multiplier is at least 1',
      'price.unavailable': 'Host-side settings are unavailable (they return after a dsh web restart or once dependencies are installed), so only the built-in table applies.',
      'price.readonly': 'This profile does not allow changing settings.',
      'activity.title': 'Activity',
      'activity.turns': 'Turns',
      'activity.steps': 'Steps',
      'activity.model': 'Model time',
      'activity.tool': 'Tool time',
      'activity.speed': 'Output speed',
      'activity.speedValue': '{value} tok/s',
      'activity.empty': 'No activity data yet.',
      'value.none': '—',
      'value.listSeparator': ', ',
    };

    /**
     * Plugin styles. Only theme tokens carry color, so light and dark themes
     * both follow the host; layout mirrors the shipped context meter and
     * sidebar footer rows.
     */
    const CSS = [
      '.dtu_chip{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 8px;',
      'border:none;border-radius:999px;background:0 0;color:var(--dsw-alias-label-tertiary);',
      'font-family:inherit;font-size:12px;line-height:20px;font-variant-numeric:tabular-nums;',
      'white-space:nowrap;cursor:pointer;flex:none}',
      '.dtu_chip[aria-expanded=true],.dtu_chip:active{background:var(--dsw-alias-interactive-bg-hover)}',
      '@media (hover:hover){.dtu_chip:hover{background:var(--dsw-alias-interactive-bg-hover);',
      'color:var(--dsw-alias-label-secondary)}}',
      '.dtu_chipLabel{min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.dtu_ring{flex:none;display:block}',
      '.dtu_ringTrack{fill:none;stroke:var(--dsw-alias-border-l3);stroke-width:2px}',
      '.dtu_ringFill{fill:none;stroke:var(--dsw-alias-label-tertiary);stroke-width:2px;stroke-linecap:round}',
      '.dtu_page{box-sizing:border-box;display:flex;flex-direction:column;height:100%;min-height:0;',
      'flex:auto;min-width:0;color:var(--dsw-alias-label-primary);',
      'font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.5}',
      '.dtu_scroll{flex:auto;min-height:0;overflow:auto;padding:10px 12px 16px;display:flex;',
      'flex-direction:column;gap:10px;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);',
      '--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',
      '.dtu_card{border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;padding:12px;',
      'display:flex;flex-direction:column;gap:8px;min-width:0}',
      '.dtu_cardTitle{margin:0;color:var(--dsw-alias-label-caption);text-transform:uppercase;',
      'letter-spacing:.04em;font-size:11px;font-weight:500;line-height:16px}',
      '.dtu_head{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}',
      '.dtu_headLabel{color:var(--dsw-alias-label-tertiary);font-size:12px}',
      '.dtu_percent{color:var(--dsw-alias-label-primary);font-weight:500;font-size:20px;',
      'line-height:26px;font-variant-numeric:tabular-nums}',
      '.dtu_figures{margin-left:auto;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;',
      'font-size:12px;white-space:nowrap}',
      '.dtu_bar{display:flex;gap:1px;height:4px;border-radius:999px;overflow:hidden;',
      'background:var(--dsw-alias-interactive-bg-hover)}',
      '.dtu_segment{height:100%;flex:none;min-width:2px;border-radius:1px;',
      'background:var(--dtu-tint,var(--dsw-alias-label-tertiary))}',
      '.dtu_tSystem{--dtu-tint:var(--dsw-static-neutral-bluish-400)}',
      '.dtu_tTools{--dtu-tint:#a78bfa}',
      '.dtu_tMessages{--dtu-tint:var(--dsw-static-blue-450)}',
      '.dtu_legend{display:flex;flex-direction:column;gap:2px;margin-top:2px}',
      '.dtu_legendRow{display:flex;align-items:center;gap:6px;font-size:12px;line-height:18px;min-width:0}',
      '.dtu_swatch{flex:none;width:8px;height:8px;border-radius:2px;display:inline-block;',
      'background:var(--dtu-tint,var(--dsw-alias-label-tertiary))}',
      '.dtu_legendLabel{color:var(--dsw-alias-label-secondary);min-width:0;overflow:hidden;',
      'text-overflow:ellipsis;white-space:nowrap}',
      '.dtu_legendValue{margin-left:auto;color:var(--dsw-alias-label-primary);',
      'font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dtu_legendShare{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;',
      'width:42px;text-align:right;white-space:nowrap}',
      '.dtu_rows{display:flex;flex-direction:column;margin:0;padding:0}',
      '.dtu_row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:2px 0}',
      '.dtu_row dt{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;min-width:0;',
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dtu_row dd{margin:0;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;',
      'font-size:12px;line-height:18px;white-space:nowrap;flex:none}',
      '.dtu_separator{height:1px;background:var(--dsw-alias-border-l2);margin:4px 0}',
      '.dtu_cost{color:var(--dsw-alias-label-primary);font-size:18px;line-height:24px;font-weight:500;',
      'font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dtu_costAlt{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;',
      'font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dtu_costHead{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
      '.dtu_note{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}',
      '.dtu_subhead{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;',
      'font-weight:500}',
      '.dtu_priceItem{display:flex;flex-direction:column;gap:4px;padding:8px;border:.5px solid',
      ' var(--dsw-alias-border-l4);border-radius:8px;min-width:0}',
      '.dtu_priceItemHead{display:flex;align-items:center;gap:4px;min-width:0}',
      '.dtu_priceFields{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}',
      '.dtu_field{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.dtu_fieldLabel{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:14px;',
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dtu_input{box-sizing:border-box;width:100%;min-width:0;height:26px;padding:0 6px;',
      'border:.5px solid var(--dsw-alias-border-l3);border-radius:7px;background:0 0;',
      'color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-variant-numeric:tabular-nums}',
      '.dtu_input::placeholder{color:var(--dsw-alias-label-tertiary)}',
      '.dtu_input:focus-visible,.dtu_btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);',
      'outline-offset:1px}',
      '.dtu_actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
      '.dtu_btn{height:26px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;',
      'background:0 0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;flex:none}',
      '@media (hover:hover){.dtu_btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}',
      '.dtu_btn:disabled{opacity:.5;cursor:default}',
      '.dtu_btnIcon{width:26px;padding:0;line-height:1}',
      '.dtu_status{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}',
      '.dtu_status[data-tone=error]{color:var(--dsw-alias-state-error-primary)}',
      '.dtu_status[data-tone=ok]{color:var(--dsw-alias-state-success-primary)}',
    ].join('');

    /** Ring geometry: 14px viewBox, 2px stroke. */
    const RADIUS = 5.5;
    const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

    /**
     * Official DeepSeek price table, per 1M tokens, off-peak list price.
     *
     * Source: https://api-docs.deepseek.com/zh-cn/quick_start/pricing
     * (re-checked 2026-12-12). `deepseek-flash` is served by
     * DeepSeek-V4.1-Flash-1017 and also bills under its legacy
     * `deepseek-v4-flash*` names; `peakFactor` is the published peak-hour
     * multiplier. Update this table when the docs change.
     */
    const PRICING = {
      peakFactor: 2,
      tiers: {
        flash: {
          label: 'deepseek-flash',
          cny: { hit: 0.02, miss: 1, out: 4 },
          usd: { hit: 0.003, miss: 0.15, out: 0.6 },
        },
        pro: {
          label: 'deepseek-v4-pro',
          cny: { hit: 0.15, miss: 4.5, out: 13.5 },
          usd: { hit: 0.022, miss: 0.66, out: 1.98 },
        },
      },
    };

    /**
     * Format a token count for a tight surface.
     * @param value - token count.
     * @returns compact count with a K or M suffix, or an em dash.
     */
    function compact(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
      const scaled = (candidate) => (candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10));
      if (value < 1000) return String(Math.round(value));
      if (value < 1000000) return `${scaled(value / 1000)}K`;
      return `${scaled(value / 1000000)}M`;
    }

    /**
     * Format an exact count with thousands separators.
     * @param value - count.
     * @returns grouped digits.
     */
    function grouped(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
      return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    /**
     * Format an amount of money with enough digits to stay readable when small.
     * @param value - amount.
     * @param symbol - currency symbol.
     * @returns the symbol followed by a fixed-precision amount.
     */
    function money(value, symbol) {
      const amount = Number.isFinite(value) && value > 0 ? value : 0;
      if (amount > 0 && amount < 0.00001) return `${symbol}<0.00001`;
      const digits = amount >= 1 ? 2 : amount >= 0.1 ? 3 : amount >= 0.001 ? 4 : 5;
      return `${symbol}${amount.toFixed(digits)}`;
    }

    /**
     * Resolve the price tier of a routed model id.
     * @param model - provider-owned model id.
     * @returns the price tier key, or undefined for an unpriced model.
     */
    function tierOf(model) {
      if (typeof model !== 'string') return undefined;
      const id = model.toLowerCase();
      if (id.includes('pro')) return 'pro';
      if (id.includes('flash')) return 'flash';
      return undefined;
    }

    /**
     * Whether a user price pattern names a model id. `*` is a wildcard.
     * @param pattern - user-entered model id or pattern.
     * @param model - routed model id.
     * @returns true when the pattern matches.
     */
    function matchModel(pattern, model) {
      const wanted = pattern.trim().toLowerCase();
      const id = model.toLowerCase();
      if (!wanted.includes('*')) return wanted === id;
      const source = wanted.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp(`^${source}$`).test(id);
    }

    /**
     * Whether one user price row is usable.
     * @param pattern - model id (or `*` pattern) it is stored under.
     * @param entry - its rates.
     * @returns true when every rate is a finite number in range.
     */
    function usablePrice(pattern, entry) {
      if (typeof pattern !== 'string' || pattern.trim() === '') return false;
      if (entry === null || typeof entry !== 'object') return false;
      const rates = [entry.hit, entry.miss, entry.out];
      if (rates.some((rate) => typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0)) return false;
      return entry.peakFactor === undefined
        || (typeof entry.peakFactor === 'number' && Number.isFinite(entry.peakFactor) && entry.peakFactor >= 1);
    }

    /**
     * The price that applies to one model: the first matching user row, then
     * the built-in DeepSeek tier.
     * @param model - routed model id.
     * @param customPrices - user rows from the Host configuration.
     * @returns the price, or null when nothing prices the model.
     */
    function resolvePrice(model, customPrices) {
      if (typeof model === 'string' && customPrices !== null && typeof customPrices === 'object') {
        for (const [pattern, entry] of Object.entries(customPrices)) {
          if (usablePrice(pattern, entry) && matchModel(pattern, model)) {
            return {
              source: 'custom',
              cny: { hit: entry.hit, miss: entry.miss, out: entry.out },
              usd: null,
              peakFactor: entry.peakFactor ?? 1,
            };
          }
        }
      }
      const tier = tierOf(model);
      if (tier === undefined) return null;
      const price = PRICING.tiers[tier];
      return { source: 'builtin', cny: price.cny, usd: price.usd, peakFactor: PRICING.peakFactor };
    }

    /**
     * Cost of one usage bucket set at one price row.
     * @param buckets - hit/miss/out token counts.
     * @param price - the row's off-peak per-1M prices.
     * @param factor - peak multiplier.
     * @returns the amount in that currency.
     */
    function costOf(buckets, price, factor) {
      return factor * ((buckets.hit * price.hit) + (buckets.miss * price.miss) + (buckets.out * price.out)) / 1000000;
    }

    /**
     * Format a duration for a stat row.
     * @param ms - milliseconds.
     * @returns `850ms`, `2.5s`, `12s`, or `3m 05s`.
     */
    function duration(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '0s';
      if (ms < 1000) return `${Math.round(ms)}ms`;
      const seconds = ms / 1000;
      if (seconds < 10) return `${Math.round(seconds * 10) / 10}s`;
      if (seconds < 60) return `${Math.round(seconds)}s`;
      const minutes = Math.floor(seconds / 60);
      const rest = Math.round(seconds - minutes * 60);
      return `${minutes}m ${rest < 10 ? '0' : ''}${rest}s`;
    }

    /**
     * Percent of `part` within `whole`, with one decimal below 100.
     * @param part - numerator.
     * @param whole - denominator.
     * @returns the percentage, or null when the denominator is unusable.
     */
    function percentOf(part, whole) {
      if (typeof part !== 'number' || typeof whole !== 'number') return null;
      if (!(whole > 0)) return null;
      return Math.round((part / whole) * 1000) / 10;
    }

    /**
     * Read one occupancy reading out of the `contextPressure` projection.
     * @param pressure - projection value, or undefined before a provider reports.
     * @returns used/capacity/percent/remaining, or null without a usable reading.
     */
    function occupancy(pressure) {
      if (pressure === null || pressure === undefined) return null;
      const used = pressure.projectedTokens ?? pressure.pressureTokens;
      if (typeof used !== 'number' || !Number.isFinite(used)) return null;
      const capacity = typeof pressure.contextWindow === 'number' ? pressure.contextWindow : undefined;
      return {
        used,
        capacity,
        percent: capacity === undefined || capacity <= 0 ? null : Math.min(100, Math.round((used / capacity) * 100)),
        remaining: capacity === undefined ? undefined : Math.max(0, capacity - used),
      };
    }

    /** Prompt-side billed input: the three disjoint billing buckets. */
    function billedInput(usage) {
      return usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
    }

    /**
     * Cache hit rate of the accumulated usage.
     * @param usage - `tokenUsage` projection value.
     * @returns the percentage, or null when there is no billed input.
     */
    function cacheHitRate(usage) {
      const total = billedInput(usage);
      if (total <= 0) return null;
      return percentOf(usage.cacheReadTokens, total);
    }

    /** The occupancy ring: percent filled, nothing hidden when the value is absent. */
    function Ring({ percent, size }) {
      const filled = typeof percent === 'number' && Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
      return h('svg', {
        className: 'dtu_ring',
        viewBox: '0 0 14 14',
        width: size,
        height: size,
        'aria-hidden': 'true',
      }, [
        h('circle', { key: 'track', className: 'dtu_ringTrack', cx: 7, cy: 7, r: RADIUS }),
        h('circle', {
          key: 'fill',
          className: 'dtu_ringFill',
          cx: 7,
          cy: 7,
          r: RADIUS,
          strokeDasharray: `${(CIRCUMFERENCE * filled) / 100} ${CIRCUMFERENCE}`,
          transform: 'rotate(-90 7 7)',
        }),
      ]);
    }

    /** One definition-list row. */
    function row(key, label, value) {
      return h('div', { className: 'dtu_row', key }, [
        h('dt', { key: 'label', title: label }, label),
        h('dd', { key: 'value' }, value),
      ]);
    }

    /** One colored legend row of the context composition. */
    function legendRow(key, tintClass, label, value, share) {
      return h('div', { className: 'dtu_legendRow', key }, [
        h('span', { key: 'swatch', className: `dtu_swatch ${tintClass}` }),
        h('span', { key: 'label', className: 'dtu_legendLabel' }, label),
        h('span', { key: 'value', className: 'dtu_legendValue' }, value),
        h('span', { key: 'share', className: 'dtu_legendShare' }, share === null ? '' : `${share}%`),
      ]);
    }

    /**
     * One card with its caption.
     * @param sectionKey - stable React key for the card inside the scroll column.
     * @param title - card caption.
     * @param children - card body elements.
     * @param note - replaces the body with one muted sentence when given.
     * @returns the card element.
     */
    function card(sectionKey, title, children, note) {
      return h('section', { key: sectionKey, className: 'dtu_card' }, [
        h('h3', { key: 'title', className: 'dtu_cardTitle' }, title),
        ...(note === undefined ? children : [h('p', { key: 'note', className: 'dtu_note' }, note)]),
      ]);
    }

    /**
     * The context card: occupancy reading, composition bar, then the figures.
     * @param context - occupancy reading, or null.
     * @param breakdown - `contextBreakdown` projection value.
     * @param t - locale seat.
     * @returns the card element.
     */
    function contextCard(context, breakdown, t) {
      if (context === null && breakdown === undefined) {
        return card('context', t('context.title'), [], t('context.empty'));
      }
      const percentText = context === null || context.percent === null ? '—' : `${context.percent}%`;
      const figures = context === null
        ? '—'
        : `${compact(context.used)}${context.capacity === undefined ? '' : ` / ${compact(context.capacity)}`}`;
      const total = breakdown === undefined ? 0 : breakdown.systemTokens + breakdown.toolsTokens + breakdown.messageTokens;
      const barPercent = context === null || context.percent === null ? 100 : context.percent;
      const segments = [];
      if (breakdown !== undefined && total > 0) {
        for (const [key, tint, value] of [
          ['system', 'dtu_tSystem', breakdown.systemTokens],
          ['tools', 'dtu_tTools', breakdown.toolsTokens],
          ['messages', 'dtu_tMessages', breakdown.messageTokens],
        ]) {
          const width = (barPercent * value) / total;
          if (width <= 0) continue;
          segments.push(h('span', { key, className: `dtu_segment ${tint}`, style: { width: `${width}%` } }));
        }
      } else {
        segments.push(h('span', { key: 'total', className: 'dtu_segment', style: { width: `${barPercent}%` } }));
      }
      const legend = breakdown === undefined ? [] : [
        h('div', { key: 'legend', className: 'dtu_legend' }, [
          legendRow('system', 'dtu_tSystem', t('context.system'), compact(breakdown.systemTokens), percentOf(breakdown.systemTokens, total)),
          legendRow('tools', 'dtu_tTools', t('context.tools'), compact(breakdown.toolsTokens), percentOf(breakdown.toolsTokens, total)),
          legendRow('messages', 'dtu_tMessages', t('context.messages'), compact(breakdown.messageTokens), percentOf(breakdown.messageTokens, total)),
        ]),
      ];
      const details = h('dl', { key: 'details', className: 'dtu_rows' }, [
        row('length', t('context.length'), context === null || context.capacity === undefined ? '—' : grouped(context.capacity)),
        row('request', t('context.request'), context === null ? '—' : grouped(context.used)),
        row('remaining', t('context.remaining'), context === null || context.remaining === undefined ? '—' : grouped(context.remaining)),
      ]);
      return card('context', t('context.title'), [
        h('div', { key: 'head', className: 'dtu_head' }, [
          h('span', { key: 'label', className: 'dtu_headLabel' }, t('context.used')),
          h('span', { key: 'percent', className: 'dtu_percent' }, percentText),
          h('span', { key: 'figures', className: 'dtu_figures' }, figures),
        ]),
        h('div', { key: 'bar', className: 'dtu_bar', role: 'img', 'aria-label': `${t('context.used')} ${percentText}` }, segments),
        ...legend,
        h('div', { key: 'separator', className: 'dtu_separator' }),
        details,
      ]);
    }

    /**
     * The fallback cost card: the session's aggregate tokens priced with the
     * built-in table as an off-peak-to-peak range, because the Host half's
     * per-request facts are not available.
     *
     * @param usage - `tokenUsage` projection value.
     * @param selection - `modelSelection` projection value.
     * @param t - locale seat.
     * @returns the card element.
     */
    function estimateCostCard(usage, selection, t) {
      const selectionValue = selection === undefined || selection === null ? null : (selection.lastUsed ?? selection.next ?? null);
      const tier = selectionValue === null ? undefined : tierOf(selectionValue.model);
      if (usage === undefined) return card('cost', t('cost.title'), [], t('cost.empty'));
      if (tier === undefined) return card('cost', t('cost.title'), [], t('cost.unknownModel'));
      const buckets = {
        hit: usage.cacheReadTokens,
        miss: usage.uncachedInputTokens + usage.cacheWriteTokens,
        out: usage.outputTokens,
      };
      if (buckets.hit + buckets.miss + buckets.out === 0) {
        return card('cost', t('cost.title'), [], t('cost.empty'));
      }
      const price = PRICING.tiers[tier];
      const range = (currency, symbol) => {
        const low = costOf(buckets, price[currency], 1);
        const high = costOf(buckets, price[currency], PRICING.peakFactor);
        return `${money(low, symbol)} – ${money(high, symbol)}`;
      };
      const unit = (tokens, rate) => t('cost.unit', { tokens: compact(tokens), price: `¥${rate}` });
      const rows = [
        row('model', t('cost.model'), selectionValue.model),
        row('hit', t('cost.hit'), unit(buckets.hit, price.cny.hit)),
        row('miss', t('cost.miss'), unit(buckets.miss, price.cny.miss)),
        row('out', t('cost.out'), unit(buckets.out, price.cny.out)),
      ];
      return card('cost', t('cost.title'), [
        h('div', { key: 'head', className: 'dtu_costHead' }, [
          h('span', { key: 'cny', className: 'dtu_cost' }, range('cny', '¥')),
          h('span', { key: 'hint', className: 'dtu_costAlt' }, t('cost.peakHint')),
        ]),
        h('span', { key: 'usd', className: 'dtu_costAlt' }, range('usd', '$')),
        h('div', { key: 'separator', className: 'dtu_separator' }),
        h('dl', { key: 'rows', className: 'dtu_rows' }, rows),
        h('p', { key: 'note', className: 'dtu_note' }, t('cost.note')),
        h('p', { key: 'fallback', className: 'dtu_note' }, t('cost.fallback')),
      ]);
    }

    /**
     * The bill: every request's own tokens, model and billing window, priced
     * with the user's prices where they defined any.
     *
     * @param facts - `whaleLedgerUsage` projection value.
     * @param customPrices - user price rows from the Host configuration.
     * @param t - locale seat.
     * @returns the card element.
     */
    function billCard(facts, customPrices, t) {
      const groups = Array.isArray(facts.groups) ? facts.groups : [];
      if (groups.length === 0) return card('bill', t('bill.title'), [], t('bill.empty'));
      const requests = typeof facts.requests === 'number'
        ? facts.requests
        : groups.reduce((total, group) => total + group.requests, 0);
      let total = 0;
      let totalUsd = 0;
      let builtinOnly = true;
      let unpricedTokens = 0;
      const unpricedModels = new Set();
      const rows = groups.map((group, index) => {
        const model = typeof group.model === 'string' ? group.model : null;
        const label = `${model ?? t('bill.unknownModel')} · ${group.peak ? t('bill.peak') : t('bill.offPeak')} · ${t('bill.requests', { count: group.requests })}`;
        const tokens = group.hit + group.miss + group.out;
        const price = resolvePrice(model, customPrices);
        if (price === null) {
          builtinOnly = false;
          unpricedTokens += tokens;
          unpricedModels.add(model ?? t('bill.unknownModel'));
          return row(`group-${index}`, label, `${compact(tokens)} tok · ${t('bill.unpriced')}`);
        }
        const factor = group.peak ? price.peakFactor : 1;
        const amount = costOf(group, price.cny, factor);
        total += amount;
        if (price.source === 'builtin') totalUsd += costOf(group, price.usd, factor);
        else builtinOnly = false;
        return row(`group-${index}`, label, `${compact(tokens)} tok · ${money(amount, '¥')}`);
      });
      const body = [
        h('div', { key: 'head', className: 'dtu_costHead' }, [
          h('span', { key: 'cny', className: 'dtu_cost' }, money(total, '¥')),
          h('span', { key: 'hint', className: 'dtu_costAlt' }, t('bill.requests', { count: requests })),
        ]),
      ];
      if (builtinOnly && total > 0) {
        body.push(h('span', { key: 'usd', className: 'dtu_costAlt' }, money(totalUsd, '$')));
      }
      if (unpricedTokens > 0) {
        body.push(h('p', {
          key: 'unpriced',
          className: 'dtu_note',
        }, t('bill.unpricedNote', { tokens: compact(unpricedTokens), models: [...unpricedModels].join(t('value.listSeparator')) })));
      }
      body.push(
        h('div', { key: 'separator', className: 'dtu_separator' }),
        h('dl', { key: 'rows', className: 'dtu_rows' }, rows),
        h('p', { key: 'note', className: 'dtu_note' }, t('bill.note')),
      );
      return card('bill', t('bill.title'), body);
    }

    /** Draft row ids only need to be unique inside one editor. */
    let draftSequence = 0;

    /**
     * The configured prices as editable drafts, in configuration order.
     * @param prices - model-id keyed price map from the Host configuration.
     * @returns one draft per row.
     */
    function toDrafts(prices) {
      if (prices === null || typeof prices !== 'object' || Array.isArray(prices)) return [];
      return Object.entries(prices).map(([model, entry]) => ({
        id: `saved:${model}`,
        model,
        hit: String(entry?.hit ?? ''),
        miss: String(entry?.miss ?? ''),
        out: String(entry?.out ?? ''),
        peakFactor: String(entry?.peakFactor ?? 1),
      }));
    }

    /**
     * Drafts as the model-id keyed map the Host schema accepts.
     * @param drafts - editor rows.
     * @returns the map, or null when one row is unusable or a model repeats.
     */
    function fromDrafts(drafts) {
      const prices = {};
      for (const draft of drafts) {
        const model = draft.model.trim();
        const hit = Number(draft.hit);
        const miss = Number(draft.miss);
        const out = Number(draft.out);
        const peakFactor = draft.peakFactor.trim() === '' ? 1 : Number(draft.peakFactor);
        if (model === '' || draft.hit.trim() === '' || draft.miss.trim() === '' || draft.out.trim() === '') return null;
        if (![hit, miss, out, peakFactor].every((value) => Number.isFinite(value))) return null;
        if (Object.hasOwn(prices, model)) return null;
        if (!usablePrice(model, { hit, miss, out, peakFactor })) return null;
        prices[model] = { hit, miss, out, peakFactor };
      }
      return prices;
    }

    /**
     * The settings-form operations that turn one price map into another. Each
     * entry is addressed by its own key, which is what the form accepts inside
     * a volatile map (whole-value sets are not addressable).
     *
     * @param saved - the price map currently stored.
     * @param next - the price map the editor holds.
     * @returns ordered set/unset operations.
     */
    function priceOps(saved, next) {
      const ops = [];
      for (const [model, row] of Object.entries(next)) {
        const before = saved[model];
        if (before !== undefined
          && before.hit === row.hit && before.miss === row.miss && before.out === row.out
          && (before.peakFactor ?? 1) === (row.peakFactor ?? 1)) continue;
        ops.push({ op: 'set', path: ['prices', model], value: row });
      }
      for (const model of Object.keys(saved)) {
        if (!Object.hasOwn(next, model)) ops.push({ op: 'unset', path: ['prices', model] });
      }
      return ops;
    }

    /** One labelled number field of a price row. */
    function priceField(draft, field, label, onChange) {
      return h('label', { key: field, className: 'dtu_field' }, [
        h('span', { key: 'label', className: 'dtu_fieldLabel' }, label),
        h('input', {
          key: 'input',
          className: 'dtu_input',
          type: 'number',
          min: field === 'peakFactor' ? 1 : 0,
          step: 'any',
          inputMode: 'decimal',
          value: draft[field],
          onChange: (event) => onChange(draft.id, field, event.target.value),
        }),
      ]);
    }

    /**
     * The price card: the built-in table, and the user's own rows when the
     * Host row's settings are reachable.
     *
     * @param props - settings snapshot, form controller, and locale seat.
     * @returns the card element.
     */
    function PriceCard({ pricing, priceForm, t }) {
      const saved = pricing.value?.prices !== null && typeof pricing.value?.prices === 'object' && !Array.isArray(pricing.value.prices)
        ? pricing.value.prices
        : NO_PRICES;
      const editable = priceForm !== null && pricing.status !== 'unavailable' && pricing.status !== 'loading' && pricing.writable !== false;
      const [drafts, setDrafts] = React.useState(() => toDrafts(saved));
      const [dirty, setDirty] = React.useState(false);
      const [status, setStatus] = React.useState('idle');
      const stored = JSON.stringify(saved);
      React.useEffect(() => {
        if (!dirty) setDrafts(toDrafts(saved));
      }, [stored, dirty]);

      const change = (id, field, value) => {
        setDirty(true);
        setStatus('idle');
        setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, [field]: value } : draft)));
      };
      const add = () => {
        setDirty(true);
        setStatus('idle');
        setDrafts((current) => [...current, { id: `new:${draftSequence += 1}`, model: '', hit: '', miss: '', out: '', peakFactor: '1' }]);
      };
      const remove = (id) => {
        setDirty(true);
        setStatus('idle');
        setDrafts((current) => current.filter((draft) => draft.id !== id));
      };
      const write = (operation) => {
        setStatus('saving');
        Promise.resolve(operation()).then((ok) => {
          if (ok) {
            setDirty(false);
            setStatus('saved');
          } else setStatus('failed');
        }, () => setStatus('failed'));
      };
      const save = () => {
        const next = fromDrafts(drafts);
        if (next === null) {
          setStatus('invalid');
          return;
        }
        const ops = priceOps(saved, next);
        if (ops.length === 0) {
          setDirty(false);
          setStatus('saved');
          return;
        }
        write(() => priceForm.mutate(ops));
      };
      const reset = () => {
        const ops = Object.keys(saved).map((model) => ({ op: 'unset', path: ['prices', model] }));
        if (ops.length === 0) return;
        write(() => priceForm.mutate(ops));
      };

      const builtin = Object.values(PRICING.tiers).map((tier) => h('p', {
        key: tier.label,
        className: 'dtu_note',
      }, t('price.builtinRow', {
        model: tier.label,
        hit: tier.cny.hit,
        miss: tier.cny.miss,
        out: tier.cny.out,
        peak: PRICING.peakFactor,
      })));

      const body = [
        h('p', { key: 'builtinLabel', className: 'dtu_subhead' }, t('price.builtin')),
        ...builtin,
      ];
      if (priceForm === null || pricing.status === 'unavailable') {
        body.push(h('p', { key: 'unavailable', className: 'dtu_note' }, t('price.unavailable')));
      } else if (pricing.writable === false) {
        body.push(h('p', { key: 'readonly', className: 'dtu_note' }, t('price.readonly')));
      } else {
        body.push(
          h('div', { key: 'separator', className: 'dtu_separator' }),
          h('p', { key: 'customLabel', className: 'dtu_subhead' }, t('price.custom')),
          h('p', { key: 'customHint', className: 'dtu_note' }, t('price.customHint')),
          ...drafts.map((draft) => h('div', { key: draft.id, className: 'dtu_priceItem' }, [
            h('div', { key: 'head', className: 'dtu_priceItemHead' }, [
              h('input', {
                key: 'model',
                className: 'dtu_input',
                type: 'text',
                value: draft.model,
                placeholder: t('price.modelPlaceholder'),
                'aria-label': t('price.model'),
                disabled: !editable,
                onChange: (event) => change(draft.id, 'model', event.target.value),
              }),
              h('button', {
                key: 'remove',
                type: 'button',
                className: 'dtu_btn dtu_btnIcon',
                'aria-label': t('price.remove'),
                title: t('price.remove'),
                disabled: !editable,
                onClick: () => remove(draft.id),
              }, '×'),
            ]),
            h('div', { key: 'fields', className: 'dtu_priceFields' }, [
              priceField(draft, 'hit', t('price.hit'), change),
              priceField(draft, 'miss', t('price.miss'), change),
              priceField(draft, 'out', t('price.out'), change),
              priceField(draft, 'peakFactor', t('price.peakFactor'), change),
            ]),
          ])),
          h('div', { key: 'actions', className: 'dtu_actions' }, [
            h('button', {
              key: 'add',
              type: 'button',
              className: 'dtu_btn',
              disabled: !editable,
              onClick: add,
            }, t('price.add')),
            h('button', {
              key: 'save',
              type: 'button',
              className: 'dtu_btn',
              disabled: !editable || status === 'saving',
              onClick: save,
            }, t('price.save')),
            h('button', {
              key: 'reset',
              type: 'button',
              className: 'dtu_btn',
              disabled: !editable || status === 'saving' || Object.keys(saved).length === 0,
              onClick: reset,
            }, t('price.reset')),
            h('span', {
              key: 'status',
              className: 'dtu_status',
              'data-tone': status === 'failed' || status === 'invalid' ? 'error' : status === 'saved' ? 'ok' : undefined,
              role: status === 'failed' || status === 'invalid' ? 'alert' : undefined,
            }, status === 'saving' ? t('price.saving')
              : status === 'saved' ? t('price.saved')
                : status === 'failed' ? t('price.failed')
                  : status === 'invalid' ? t('price.invalid')
                    : ''),
          ]),
        );
      }
      return card('prices', t('price.title'), body);
    }

    /**
     * The session-total card.
     * @param usage - `tokenUsage` projection value.
     * @param t - locale seat.
     * @returns the card element.
     */
    function totalsCard(usage, t) {
      const billed = usage === undefined ? 0 : billedInput(usage);
      if (usage === undefined || billed + usage.outputTokens === 0) {
        return card('totals', t('usage.title'), [], t('usage.empty'));
      }
      const hit = cacheHitRate(usage);
      const rows = [
        row('input', t('usage.input'), grouped(usage.uncachedInputTokens)),
        row('cacheRead', t('usage.cacheRead'), grouped(usage.cacheReadTokens)),
        row('cacheWrite', t('usage.cacheWrite'), grouped(usage.cacheWriteTokens)),
        row('output', t('usage.output'), grouped(usage.outputTokens)),
        h('div', { key: 'separator', className: 'dtu_separator' }),
        row('total', t('usage.total'), grouped(billed + usage.outputTokens)),
        row('cacheHit', t('usage.cacheHit'), hit === null ? '—' : `${hit}%`),
      ];
      return card('totals', t('usage.title'), [h('dl', { key: 'rows', className: 'dtu_rows' }, rows)]);
    }

    /**
     * The activity card: turn/step counts and where the time went.
     * @param stats - `sessionStats` projection value.
     * @param t - locale seat.
     * @returns the card element.
     */
    function activityCard(stats, t) {
      if (stats === undefined || (stats.turns === 0 && stats.steps === 0)) {
        return card('activity', t('activity.title'), [], t('activity.empty'));
      }
      const speed = stats.decodeMs > 0 && stats.decodeTokens > 0
        ? Math.round((stats.decodeTokens / (stats.decodeMs / 1000)) * 10) / 10
        : null;
      const rows = [
        row('turns', t('activity.turns'), grouped(stats.turns)),
        row('steps', t('activity.steps'), grouped(stats.steps)),
        row('model', t('activity.model'), duration(stats.llmMs)),
        row('tool', t('activity.tool'), duration(stats.toolMs)),
        row('speed', t('activity.speed'), speed === null ? '—' : t('activity.speedValue', { value: speed })),
      ];
      return card('activity', t('activity.title'), [h('dl', { key: 'rows', className: 'dtu_rows' }, rows)]);
    }

    /**
     * The right-sidebar tab body: every surface of the current Session's usage.
     * @param props - standard Session slot props plus the price settings.
     * @returns the tab page.
     */
    function UsageTab({ useProjection, usePricing, priceForm, t }) {
      const pressure = useProjection('contextPressure');
      const breakdown = useProjection('contextBreakdown');
      const usage = useProjection('tokenUsage');
      const selection = useProjection('modelSelection');
      const stats = useProjection('sessionStats');
      const facts = useProjection(FACTS_KEY);
      const pricing = usePricing((snapshot) => snapshot);
      const context = occupancy(pressure);
      const configured = pricing?.value?.prices;
      const customPrices = configured !== null && typeof configured === 'object' && !Array.isArray(configured)
        ? configured
        : NO_PRICES;
      return h('div', {
        className: 'dtu_page',
        'data-token-usage-page': true,
        'data-ledger-cost': facts === undefined ? 'estimate' : 'facts',
      }, [
        h('div', { key: 'scroll', className: 'dtu_scroll' }, [
          contextCard(context, breakdown, t),
          facts === undefined ? estimateCostCard(usage, selection, t) : billCard(facts, customPrices, t),
          h(PriceCard, { key: 'prices', pricing: pricing ?? PRICING_UNAVAILABLE, priceForm, t }),
          totalsCard(usage, t),
          activityCard(stats, t),
        ]),
      ]);
    }

    /**
     * The tab chip: title plus the live context occupancy.
     * @param props - standard Session slot props.
     * @returns the chip content.
     */
    function UsageTitle({ useProjection, t }) {
      const context = occupancy(useProjection('contextPressure'));
      const percent = context === null ? null : context.percent;
      return h(React.Fragment, null, [
        h(Ring, { key: 'ring', percent, size: 14 }),
        h('span', { key: 'label' }, percent === null ? t('tab.title') : t('tab.titlePercent', { percent })),
      ]);
    }

    /**
     * The conversation-header chip that opens the tab.
     * @param props - standard Session slot props plus the opener.
     * @returns the chip button.
     */
    function UsageHeaderChip({ sessionId, useProjection, openUsage, t }) {
      const context = occupancy(useProjection('contextPressure'));
      const percent = context === null ? null : context.percent;
      const label = percent === null ? t('header.label') : `${percent}%`;
      const description = percent === null ? t('header.aria') : t('header.ariaPercent', { percent });
      return h('button', {
        type: 'button',
        className: 'dtu_chip',
        'data-token-usage-chip': percent === null ? 'unknown' : String(percent),
        'aria-label': description,
        title: description,
        onClick: () => {
          if (typeof openUsage === 'function') openUsage(sessionId);
        },
      }, [h(Ring, { key: 'ring', percent, size: 14 }), h('span', { key: 'label', className: 'dtu_chipLabel' }, label)]);
    }

    /** What the price card sees when the harness serves no settings form. */
    const PRICING_UNAVAILABLE = Object.freeze({ status: 'unavailable', value: undefined, writable: false });

    /**
     * Install the dictionaries, styles, tab type, and the two entry points.
     * @param ctx - Client Cordis context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), `${PACKAGE_ID}: dictionaries`);

      const t = ctx.locale.bind(NS);

      ctx.effect(() => {
        if (typeof document === 'undefined') return () => {};
        const previous = document.querySelector(`style[data-plugin-css=${JSON.stringify(STYLE_ID)}]`);
        if (previous !== null) previous.remove();
        const tag = document.createElement('style');
        tag.dataset.plugin = PACKAGE_ID;
        tag.dataset.pluginCss = STYLE_ID;
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return () => {
          tag.remove();
        };
      }, `${PACKAGE_ID}: styles`);

      /**
       * The Host row's settings form, or null when the harness serves none.
       * Resolved lazily because the settings plugin may activate after this one.
       */
      let priceForm;
      const priceSettings = () => {
        if (priceForm !== undefined) return priceForm;
        const forms = ctx.get('configForms');
        if (forms === undefined || typeof forms.get !== 'function') return null;
        try {
          priceForm = forms.get(SETTINGS_NS);
        } catch (error) {
          console.error('[dsh-whale-ledger] reading the price settings failed:', error);
          priceForm = undefined;
          return null;
        }
        return priceForm;
      };
      /** Stable observable for the injected `usePricing` hook. */
      const pricingSource = {
        getSnapshot: () => priceSettings()?.getSnapshot() ?? PRICING_UNAVAILABLE,
        subscribe: (listener) => priceSettings()?.subscribe(listener) ?? (() => {}),
      };

      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: PACKAGE_ID,
        kind: KIND,
        patterns: [`sidebar://${KIND}`],
        title: () => t('tab.title'),
        guide: [{
          id: `${KIND}-page`,
          order: 20,
          title: () => t('guide.title'),
          description: () => t('guide.description'),
        }],
      }), `${PACKAGE_ID}: sidebar tab type`);

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: PACKAGE_ID,
        locale: NS,
        inject: () => ({ hooks: { pricing: pricingSource }, priceForm: priceSettings() }),
      }, UsageTab)), `${PACKAGE_ID}: tab body`);

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab.title',
        key: PACKAGE_ID,
        locale: NS,
      }, UsageTitle)), `${PACKAGE_ID}: tab title`);

      ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: PACKAGE_ID,
        order: 20,
        locale: NS,
        inject: () => ({
          openUsage: (sessionId) => {
            const sidebar = ctx.get('sidebarRight');
            if (sidebar === undefined) return;
            const mounted = sidebar.mounted === undefined ? undefined : sidebar.mounted.getSnapshot();
            if (sessionId !== undefined && (mounted === undefined || mounted === sessionId)) {
              sidebar.openTabIn(sessionId, KIND);
              return;
            }
            try {
              sidebar.openTab(KIND);
            } catch (error) {
              console.error('[dsh-whale-ledger] opening the usage tab failed:', error);
            }
          },
        }),
      }, UsageHeaderChip)), `${PACKAGE_ID}: header chip`);
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply,
    };
  },
});
