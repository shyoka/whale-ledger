# 鲸账 · Whale Ledger

当前对话的 **Token 用量 + 费用** 侧边栏，给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Web 界面用的插件。

钱是按**每次请求自己的用量**算的：哪一次请求、用的哪个模型、落在高峰还是空闲时段、命中多少缓存、输出多少 token，都来自会话日志本身，而不是拿总量估个价。价格可以改：内置 deepseek 官网价目表，也可以按模型自己填，改完立刻按你的价重算。

```
上下文 45%   57.6K / 128K
费用     ¥0.594           17 次请求
         deepseek-flash · 空闲 · 12 次   750K tok · ¥0.410
         deepseek-flash · 高峰 · 5 次    160K tok · ¥0.184
```

## 界面

| 位置 | 内容 |
| --- | --- |
| 右侧边栏「用量」页 | 上下文占用与**上下文长度**、系统提示/工具/对话构成、**费用**（按请求、按模型、峰谷分开列）、**价格**（内置表 + 自定义）、会话累计 token 与缓存命中率、轮次/步骤/模型耗时/工具耗时/输出速度 |
| 右侧边栏「指南」卡片 | 「鲸账」入口 |
| 对话标题右侧 | 环形占用条 + 百分比，点一下打开上面这页 |

## 费用是怎么算的

### 用量事实来自 Host 投影

插件注册了一个会话投影单元 `whaleLedgerUsage`（`host.js` + `fold.js`），它跟着会话日志逐条推进、只保留 O(1) 状态，输出「按（模型，峰谷）分组」的用量：

```json
{ "requests": 17,
  "groups": [
    { "provider": "deepseek-account", "model": "deepseek-flash", "peak": false,
      "hit": 500000, "miss": 200000, "out": 50000, "requests": 12 }
  ] }
```

取样规则与 harness 自己的 `tokenUsage` 投影一致：每一步的 Assistant 结算取最后一个 usage 样本，同一步后到的样本替换先到的（`llm/retry-started` 会重开这一步，所以重试会算成新请求）。`test/fold.test.mjs` 会用真实会话日志对铺一遍，断言 token 合计与 `tokenUsage` 完全一致。

高峰/空闲按**请求发起时间**（该步 `step/start`）判定，北京时间（UTC+8）：

- 周一至周五 **09:00–12:00、14:00–18:00** 为高峰；
- 周末与**法定节假日**全天为空闲。

法定节假日内置 2026、2027 两年（来源：[2026 年通知](https://www.gov.cn/zhengce/content/202511/content_7047090.htm)、[2027 年通知](https://www.gov.cn/zhengce/content/202611/content_7085101.htm)），节假日调休的周末仍按周末算——官网写的是「周末及法定节假日全天均为空闲时段」。

### 价格

内置价目（[deepseek 官方《模型 & 价格》](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)，2026-12 核对），元 / 百万 tokens，空闲价：

| 模型 | 缓存命中 | 缓存未命中 | 输出 | 高峰 |
| --- | ---: | ---: | ---: | ---: |
| deepseek-flash | 0.02 | 1 | 4 | ×2 |
| deepseek-v4-pro | 0.15 | 4.5 | 13.5 | ×2 |

费用 = Σ（每组的命中/未命中/输出 tokens × 该模型的对应单价 × 该组是否为高峰）。缓存写入计入未命中。内置表同时带美元价（`$0.003 / $0.15 / $0.6` 与 `$0.022 / $0.66 / $1.98`），只有当所有已计价分组都命中内置表时才会多显示一行美元。

### 自定义价格

「用量」页的**价格**卡片里可以按模型填自己的价：

- 键是模型 id，`*` 通配（例如 `*flash*`、`*pro*`、`MiniMax-M4`）；
- 每行四个数：命中 / 未命中 / 输出（元 / 百万 tokens）与**高峰倍数**（自定义价默认 1，也就是不分峰谷；内置表是 2）；
- 命中的自定义行优先于内置表；没命中的模型按内置表；都不命中就列成「未计价」，不会瞎猜。

自定义价存在 profile 的插件配置里（`dsh.profile` 的 patch 层），所有浏览器、所有设备共用，升级插件不丢。也可以直接写在 `cordis.patch.yml`：

```yaml
- id: dsh-whale-ledger-host
  config:
    prices:
      MiniMax-M4: { hit: 0.1, miss: 2, out: 8, peakFactor: 1 }
```

`prices` 是 volatile 字段：在界面里改会即时生效，不会重启插件、不会丢当前会话的投影。`holidays` 是普通字段（改了要重启这一行），可以整体替换内置节假日日历：

```yaml
- id: dsh-whale-ledger-host
  config:
    holidays: ['2026-02-16', '2026-02-17']
```

## 数据来源

| 来源 | 用途 |
| --- | --- |
| `contextPressure` | 上下文占用、上下文长度、剩余 |
| `contextBreakdown` | 系统提示 / 工具 / 对话的构成 |
| `tokenUsage` | 会话累计 token 与缓存命中率（交叉核对用） |
| `sessionStats` | 轮次、步骤、模型/工具耗时、输出速度 |
| `modelSelection` | 最近一次请求的模型（无事实时的估算卡片用） |
| **`whaleLedgerUsage`**（本插件） | 按（模型，峰谷）分组的真实用量，费用就是它算出来的 |

投影是只读的：插件不写会话日志、不改 `tokenUsage`、不在客户端折叠事件。

## 结构

```
host.js              # Host 半：注册 whaleLedgerUsage 投影单元 + 价格/节假日配置
fold.js              # 纯函数：日志折叠、峰谷判定、节假日日历、回退 schema
client.js            # 浏览器半：侧边栏页、页标题、标题栏读数、价格编辑器
cordis.patch.yml     # 一行 Loader 条目（id 是设置命名空间的名字）
locale/{zh,en}.json  # 插件管理器里的标题与描述
test/                # fold / host / client 三个无需浏览器的测试
```

Host 半和浏览器半共用一行：Loader 行的 `name` 是包名（浏览器半靠它被发现），行 id `dsh-whale-ledger-host` 只是标签，同时用作设置命名空间。

## 安装

```sh
# 依赖是 schema 库，缺了也能跑（价格设置会不可用）
pnpm install        # 或 npm install

dsh plugin --profile web add /path/to/whale-ledger     # 本地目录
# 或
dsh plugin --profile web add github:shyoka/whale-ledger
```

装好后刷新页面。Host 半的投影单元需要 Harness 进程加载它：本仓库把 Host 代码放在包根导出的 `host.js`，行 id 与包名不同，**更新插件时会重新 import 新的模块 URL，因此不必重启整个 `dsh web`**；首次安装同理。装完可以这样确认：

```sh
# 宿主侧应能看到这一行的配置 schema
curl -s -H @/root/.dsh/.bridge_headers http://127.0.0.1:32801/app/help | head
```

## 卸载

设置 → 插件 里停用/卸载 `dsh-whale-ledger`，或 `dsh plugin --profile web remove dsh-whale-ledger`。

## 开发

纯 JS，无构建步骤。仅有的两个依赖（`@deepseek-ai/schemastery`、`zod`）都是可选的：缺 schemastery 时没有价格设置，缺 zod 时投影用自带的回退 schema 校验，插件本体总能加载。

```sh
node --check client.js && node --check host.js
npm test            # fold（含真实日志对铺）+ host（配置与单元）+ client（渲染与编辑器）
```

`test/fold.test.mjs` 支持用真实会话日志对铺：

```sh
WHALE_LEDGER_LOG=/path/to/session.jsonl node test/fold.test.mjs
```

样式只用主题 token（`--dsw-alias-*` 等），浅色/深色跟随宿主；不依赖 harness 内部组件包。

## 已知限制

- 峰谷按请求发起时间判定；跨过窗口边界（如 11:59 发起、12:01 结束）的请求按下界算。
- 内置节假日只有 2026–2027；其他年份请用 `holidays` 覆盖，或按工作日算（仍然是空闲/高峰两档）。
- 自定义价按模型 id 匹配，不含 provider 前缀；同一模型换了 provider 会用同一份价。
- Host 半没就绪时（未安装/未加载），费用卡片自动退回「按会话总量估算」并明确标注。
- 没有截图：GUI 需要 `dsh web` 打印的带 token 链接，插件本身不含界面图。

## 贡献者

- [shyoka](https://github.com/shyoka) — 项目作者与维护者
- **DeepSeek** — AI 协作：设计与编码
- **MiniMax** — AI 协作：设计与编码

## License

MIT
