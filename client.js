/**
 * 鲸账 (Whale Ledger): the token-usage and cost sidebar for the Harness Web UI.
 *
 * Contributes three surfaces over the Session-scoped token projections the
 * harness already streams to the page (`contextPressure`, `contextBreakdown`,
 * `tokenUsage`, `sessionStats`, `modelSelection`):
 *
 * - a right-sidebar tab type (`token-usage`) holding the full readout, listed
 *   in the sidebar's Guide so it is discoverable without a shortcut;
 * - that tab's title chip, carrying the live context occupancy;
 * - a compact chip in the conversation header that opens the tab.
 *
 * Everything is read through the slot props the harness publishes
 * (`useProjection`); this module keeps no state of its own beyond UI state.
 * Cost is the one derived value: it prices the session's aggregate tokens with
 * the official DeepSeek price table (see `PRICING`).
 */
window.__ModuleLoader__.load({
  id: 'dsh-whale-ledger',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Package id: this module's loader id and the tab type id. */
    const PACKAGE_ID = 'dsh-whale-ledger';
    /** Locale namespace owned by this plugin. */
    const NS = 'whaleLedger';
    /** Tab type kind; also the page address suffix (`sidebar://<kind>`). */
    const KIND = 'token-usage';
    /** Style element identity, shared with the module controller's cleanup. */
    const STYLE_ID = `${PACKAGE_ID}/token-usage.css`;

    /** Simplified Chinese dictionary (the key-set source of truth). */
    const zh = {
      'tab.title': '用量',
      'tab.titlePercent': '用量 {percent}%',
      'guide.title': '鲸账',
      'guide.description': '当前对话的上下文占用与长度、缓存与输出 Token、按官网价目表估算的费用，以及轮次和耗时统计。',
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
      'activity.title': '运行统计',
      'activity.turns': '轮次',
      'activity.steps': '步骤',
      'activity.model': '模型耗时',
      'activity.tool': '工具耗时',
      'activity.speed': '输出速度',
      'activity.speedValue': '{value} tok/s',
      'activity.empty': '还没有运行数据。',
      'value.none': '—',
    };

    /** English dictionary, checked complete against the Chinese key set. */
    const en = {
      'tab.title': 'Usage',
      'tab.titlePercent': 'Usage {percent}%',
      'guide.title': 'Whale Ledger',
      'guide.description': 'Context occupancy and length, cached and output tokens, a cost estimate from the official price table, plus turns and timing for this conversation.',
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
      'activity.title': 'Activity',
      'activity.turns': 'Turns',
      'activity.steps': 'Steps',
      'activity.model': 'Model time',
      'activity.tool': 'Tool time',
      'activity.speed': 'Output speed',
      'activity.speedValue': '{value} tok/s',
      'activity.empty': 'No activity data yet.',
      'value.none': '—',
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
      '.dtu_row dt{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dtu_row dd{margin:0;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;',
      'font-size:12px;line-height:18px;white-space:nowrap}',
      '.dtu_separator{height:1px;background:var(--dsw-alias-border-l2);margin:4px 0}',
      '.dtu_cost{color:var(--dsw-alias-label-primary);font-size:18px;line-height:24px;font-weight:500;',
      'font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dtu_costAlt{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;',
      'font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.dtu_costHead{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
      '.dtu_note{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}',
    ].join('');

    /** Ring geometry: 14px viewBox, 2px stroke. */
    const RADIUS = 5.5;
    const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

    /**
     * Official DeepSeek price table, per 1M tokens, off-peak list price.
     *
     * Source: https://api-docs.deepseek.com/zh-cn/quick_start/pricing
     * (fetched 2026-11-15). `deepseek-flash` is served by
     * DeepSeek-V4.1-Flash-1017 and also bills under its legacy
     * `deepseek-v4-flash*` names; `peakFactor` is the published peak-hour
     * multiplier. Update this table when the docs change.
     */
    const PRICING = {
      peakFactor: 2,
      tiers: {
        flash: {
          cny: { hit: 0.02, miss: 1, out: 4 },
          usd: { hit: 0.003, miss: 0.15, out: 0.6 },
        },
        pro: {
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
        h('dt', { key: 'label' }, label),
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
     * The cost card: the session's tokens priced with the official table.
     *
     * Only aggregate usage is available on the client, so the amount covers the
     * off-peak list price and its peak-hour double as a range instead of
     * guessing when each request was billed.
     *
     * @param usage - `tokenUsage` projection value.
     * @param selection - `modelSelection` projection value.
     * @param t - locale seat.
     * @returns the card element.
     */
    function costCard(usage, selection, t) {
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
      ]);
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
     * @param props - standard Session slot props.
     * @returns the tab page.
     */
    function UsageTab({ useProjection, t }) {
      const pressure = useProjection('contextPressure');
      const breakdown = useProjection('contextBreakdown');
      const usage = useProjection('tokenUsage');
      const selection = useProjection('modelSelection');
      const stats = useProjection('sessionStats');
      const context = occupancy(pressure);
      return h('div', { className: 'dtu_page', 'data-token-usage-page': true }, [
        h('div', { key: 'scroll', className: 'dtu_scroll' }, [
          contextCard(context, breakdown, t),
          costCard(usage, selection, t),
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
