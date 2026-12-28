# TaxAtlas 知识库 v2.0 升级规格书（全景专业百科架构）

## 一、升级动因与目标
用户反馈 v1.0 的 `/library`“知识库流有点太简单了，希望是那种涵盖几乎所有内容的，内容完整的”。

总策划与数据团队已将知识库从 29 篇扩充至 **72 篇体系化、教科书+实务手册级深度词条**，完整覆盖：
- **中国税法（32 篇）**：18 个法定税种**逐一独立成篇**（不再合并凑数），增值税/企业所得税/个人所得税均按专题分章深写，并新增《税收征管法》、2024 两高涉税司法解释（逃税/虚开出罪边界）、金税四期风控体系；
- **中国会计与税会差异（15 篇）**：基本准则与会计科目全景表、增值税 10 大二级专栏分录、CAS 1/2/3/4/6/8/9/11/14/16/18/20/21/22/28/29/33 核心准则、《小企业会计准则》差异、视同销售四象限与个体户建账规范；
- **美国联邦与重点州税（15 篇）**：Form 1040 全链路（含 2026 SALT 40,400 美元新上限与 1,500 万美元永久遗产税免税额）、投资税/LTCG 堆叠、期权与 §1256/加密资产、亏损收割与洗售、401k/IRA/Roth/HSA/529、RSU/NSO/ISO/ESPP/§83(b)、实体架构（LLC/S-Corp/C-Corp/QBI/QSBS）、NRA 与弃籍税、7 大重点州（CA/NY+NYC/FL/TX/WA/DE/NV）、各州销售税与 Wayfair 经济联结、US GAAP 核心对比；
- **欧洲与中欧/美欧跨境（10 篇）**：中欧五大协定、受益所有人与 MLI PPT、美欧协定与 LOB 五大测试、爱尔兰 UCITS vs 卢森堡基金、欧盟 PSD/IRD/ATAD 指令、欧盟 VAT OSS/IOSS、英国 2026/27（含 2025 废除 Non-Dom 转 4 年 FIG 新制）、法国（家庭商数/PFU 30%/IFI）、德荷爱控股枢纽、CRS/FATCA/支柱二 15%/OECD 转让定价。

---

## 二、数据结构扩展字段（完全向后兼容原有字段）

每个 `Entry` 在保留原有全部必填与可选字段的基础上，新增以下结构化专业百科字段（均设为可选以兼容已有草稿导入）：

```ts
export interface EntryLegalFramework {
  taxpayer: string          // 纳税义务人 / 适用主体
  taxBaseAndFormula: string // 计税依据与核心计算公式
  timingAndFiling: string   // 纳税义务发生时间 / 申报期限与地点
}

export interface EntryRateTable {
  caption: string
  columns: string[]
  rows: string[][]
}

export interface EntryWorkedCase {
  title: string
  facts: string       // 案情与已知条件
  calculation: string // 逐步演算过程
  takeaway: string    // 筹划或避坑结论
}

// Entry 新增可选字段：
// chapter?: string           如 "第一编 中国流转税法"
// subChapter?: string        如 "增值税"
// legalFramework?: EntryLegalFramework
// rateTable?: EntryRateTable
// workedCases?: EntryWorkedCase[]
// complianceRedlines?: string[]
```

---

## 三、`/library` 界面与交互升级要求（简洁但不失美感）

请在保持当前极简财经出版美学（温暖纸张底色、宪政深蓝、克制留白、深浅双色一致）的基础上，把 `/library` 从“简单扁平卡片流”升级为**专业财税百科工作台（Encyclopedia Workspace）**：

1. **双模式切换（默认「百科目录阅读模式」+ 可切「检索流卡片模式」）**：
   - **百科目录阅读模式（桌面端双栏 / 移动端顶部抽屉目录）**：
     - **左侧分级目录树（Taxonomy Sidebar）**：按 4 大知识库模块 → `chapter`（编/专题）可折叠分组展示全部 72 篇词条，每组显示数量徽章（如 `中国税法 · 32 篇（18/18 税种全覆盖）`），当前选中词条高亮，顶部保留快捷搜索与辖区/状态/标签筛选条；
     - **右侧沉浸式完整正文阅读区（Full Handbook Reader）**：直接完整渲染当前词条正文（无需挤在窄抽屉里！），顶部展示**面包屑（辖区 › 编 › 税种/专题）+ 页内小目录锚点（制度构成 / 税率速查表 / 核心规则 / 细枝末节 / 实务演算 / 会计分录 / 税会差异 / 合规红线 / 官方来源）**，底部提供「上一章 / 下一章」连贯翻阅与相关词条跳转！
   - **检索流卡片模式（当用户输入搜索词或手动切换至列表流时）**：
     - 展示匹配条数、按相关度排序的精致卡片（含 `chapter` 标签、核心摘要高亮、是否包含税率表/案例/分录/税会差异的微图标指示），点击任意卡片直接在右侧完整阅读视图或全宽阅读层打开！
2. **新增专业内容块渲染（优雅克制，tabular-nums 对齐）**：
   - **法定构成要素三栏卡片 (`legalFramework`)**：清晰呈现「适用主体」「计税依据与公式」「时间与申报」；
   - **嵌入式税率/限额速查表 (`rateTable`)**：使用现有 `table-shell` + `atlas-table` 样式，带标题 `caption` 与移动端横向平滑滚动；
   - **实务数字演算案例 (`workedCases`)**：精致编号卡片，区分「已知条件」「演算过程（等宽/tabular-nums）」「实务结论」；
   - **合规与稽查红线 (`complianceRedlines`)**：克制的朱红左侧竖线提醒卡，与普通坑点明确区分。
3. **全局检索与首页联动升级**：
   - `src/libraryIndex.ts` 全文搜索索引必须纳入新字段：`chapter`、`subChapter`、`legalFramework`、`rateTable`（表头与单元格）、`workedCases`、`complianceRedlines`，确保搜任意税目名、扣除比例、案例数字或英文术语都能瞬间命中！
   - 首页 `/ ` 的统计数字与覆盖图谱卡片动态读取实际词条数（72 篇、35+ 官方来源、中国 18/18 税种全覆盖），不再写死旧数字。
   - `/studio` 的知识库词条编辑器同步兼容展示与编辑 `chapter`、`subChapter`、`complianceRedlines` 及新字段透传保存（不丢失 `rateTable`、`workedCases`、`legalFramework`）。
4. **验收要求**：
   - `npx tsc --noEmit`、`npm run lint`、`npm test`（补充针对 72 篇数据完整性、18 税种检索、新字段渲染与目录模式交互的测试）、`npm run build` 全部通过；
   - 浏览器实测 `/library` 桌面与移动端视觉效果后，**务必关闭所有临时本地服务**以确保干净退出。
