# Round 1 (v2.2) 精益升级规格书：原始税档零误差校准 + 纽约 Recapture 精确化 + 出版级筹划报告导出

## 一、总策划已完成的 2026 官方原始法规校准（`data/` 已更新，请勿改动 `data/*.json`）
1. **`data/rules/us-2026.json` (`2026.2`)**：
   - 联邦 `HoH`（户主）税档已按 **IRS Rev. Proc. 2025-32 Table 2** 逐项精确校准：`17,700 / 67,450 / 105,700 / 201,775 / 256,200 / 640,600`；
   - 加州 `CA.brackets.hoh` 已按 **California FTB 2026 Schedule Z** 逐项精确校准：`22,927 / 54,316 / 70,018 / 86,654 / 102,356 / 522,385 / 626,864 / 1,044,771`；
   - `states.NY` 新增 `recapturePhaseInBand: 50000`（与 `highIncomeRecaptureAgi: 107650` 配合用于精确计算纽约州高收入档位回补）。
2. **`data/rules/cn-2026.json` (`2026.2`)**：
   - `propertyAndInvestment.secondHandHousing.vatLevyRate` 已更新为 **2026-01-01 施行的新规 `0.03`**（购买不足 2 年住房征收率由 5% 下调至 3%），同时保留 `vatLegacyLevyRate: 0.05` 供历史对比；
   - `cn-iit-property-equity-transfer` 词条与 `data/comparisons.json` (`v2.2.0`) 已同步更新。

## 二、Codex 本轮实施任务（代码建模、算税引擎与体验升级）

### 任务 1：美国税档与纽约高收入 Benefit Recapture 精确落地
1. **移除过时的“户主档位不一致待复核”警示 (`HouseholdNotice`)**：因为联邦与加州 2026 HoH 档位均已按 IRS Rev. Proc. 2025-32 表 2 与 CA FTB 2026 Schedule Z 校准完毕，请清理 `USA.tsx` 和 `README.md` 中过时的不一致警告，改为简洁标注已校准依据。
2. **在 `src/engines/usTaxEngine.ts` 实现真实的纽约州 High-Income Benefit Recapture**：
   - 当 `NY` 或 `NYC` 方案的 NY AGI（`agi`）超过 `states.NY.highIncomeRecaptureAgi`（`$107,650`）时，依据纽约 IT-201 Tax Computation Worksheet 原理精确计算档位回补：
     - 对每一个高于底档的生效边际税率档（按当前 `taxableIncome` 所落最高边际率 `r_top` 以及 NY AGI 跨越的档位阈值），计算其与基础累进税额之间的低档税额优惠（`flatTaxAtTopRate - progressiveTax`），并按 `phaseRatio = clamp((agi - threshold) / recapturePhaseInBand, 0, 1)`（`$50,000` 线性过渡窗口，精确到 4 位小数）平滑计入 `recaptureTax`！
     - 为兼顾清晰与透明：在 `StateComparison` 返回结构中新增 `recapture: number` 字段，并入 `base` 或 `surcharge` 计入 `totalTax`；在 `USA.tsx` 明细中清晰单列「纽约州高收入回补（Benefit Recapture）」金额（当 > 0 时显示），不再是“未计入”的空提醒！
   - 同步更新 `src/engines/__tests__/usTaxEngine.test.ts` 验证：
     - 2026 HoH 联邦与加州精确档位计算；
     - NY AGI ≤ `$107,650` 时 `recapture === 0`，AGI 在 `$107,650–$157,650` 间线性平滑爬坡，高于 `$157,650` 以上高收入时准确消除低档税率红利！

### 任务 2：中国二手房 2026 新规（3%）默认基线统一
- 在 `src/planners/China.tsx`（财产与投资模块）和 `src/engines/cnTaxEngine.ts` 中，默认直接使用 `cn-2026.json` 已校准的 `vatLevyRate = 0.03`（不足 2 年 3%），同时保留「对比 2025 旧口径（5%）」小切换开关供学习对照，更新对应测试与 `README.md`。

### 任务 3：智能综合筹划评估器上线「出版级报告导出 + 会话方案快照对比」
在 `src/planners/SmartDiagnostic.tsx`（及配套样式/模块）中增加克制、极简、100% 浏览器本地隐私的导出与对比工具条：
1. **一键打印 / 存为 PDF 报告 (`window.print()`)**：
   - 编写精致的 `@media print` 出版级 A4 排版样式（纯白底、清晰黑墨排版、隐藏顶栏导航/侧边输入表单/按钮、自动展开税额明细与车房账本、顶部打印「TaxAtlas · 寰宇财税库 — 个人合法税收筹划评估报告」抬头 + 生成日期 + 规则版本 `CN-2026.2` + 脱敏输入参数摘要 + 四方案对比表 + 分级筹划清单 + 车/房账本与 5 年购房压力测试 + 底部法定依据与免责声明，合理设置 `break-inside: avoid` 避免表格卡片跨页腰斩！）。
2. **一键复制 Markdown 评估摘要**：
   - 生成干净完整的 Markdown 报告（含场景摘要、4 方案税负与现金对比表、可执行筹划清单与法条依据、合规红线与免责声明），点击即复制到剪贴板并给出柔和“已复制”提示（并封装纯函数 `formatSmartReportMarkdown(input, report, rules)` 方便 Vitest 单元测试！）。
3. **当前会话方案快照对比（Session Snapshots，最多 3 组）**：
   - 允许用户点击「暂存当前快照」（仅保存在 `sessionStorage` 或内存状态中，**明确绝不写入 `localStorage` 且关闭标签页即销毁**，附一句小字隐私提示）；
   - 当暂存 ≥ 2 组快照时，自动展示一张简洁的横向「我的自定义方案对比表」（对比不同年薪/租房改买房/副业增收假设下的现状税负、最优税负、预计节税、最优方案名称与净现金，支持一键恢复某组快照继续微调或清空快照）。

## 三、验收硬性标准
- `npx tsc --noEmit`、`npm run lint`、`npm test`（含所有新增单测与集成测试）、`npm run build` 全部 0 错误通过；
- 浏览器实测桌面、深色、移动端及打印样式（`emulateMedia({ media: 'print' })` 截图确认排版干净无重叠！），保存 `docs/preview-smart-report-print.png` 供审阅，并关闭全部临时本地服务器！
