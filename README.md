# TaxAtlas · 寰宇财税库 v2.4.0

面向中国个人、美国投资者及财税专业读者的静态工具站。目标域名为 [tax.zibo-zhou.top](https://tax.zibo-zhou.top)，页眉可以返回 [Zibo Zhou 主站](https://zibo-zhou.top)。使用 React、TypeScript、React Router、Tailwind CSS、Recharts 和 Vite。无需数据库、服务端 API 或第三方密钥。

内置 **83 篇词条、42 条官方来源、53 张速查表和 11 个计算器**（中国 6 个、美国 5 个）。本版新增[美国股权激励测算器](https://tax.zibo-zhou.top/planners?tool=us-equity-comp)与[跨境居民与协定速判向导](https://tax.zibo-zhou.top/compare?tab=wizard)。查看[桌面、深色和手机预览](docs/preview-round3-equity-wizard.png)。

## 本地运行

推荐使用 Node.js 24 LTS 和 npm，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。按 `Ctrl+K`、`⌘K` 或 `/` 搜索，按 `Esc` 关闭搜索、手机目录或坑点速刷。在输入框内可以正常输入斜杠。

| 路径 | 功能 |
| --- | --- |
| `/` | 总览、快捷搜索、政策时效和四个百科模块入口 |
| `/library` | 百科目录、检索流、速查表总汇、词条收藏和坑点速刷 |
| `/compare` | 税制、会计、双边协定和增值税新旧规则四张表，第五个标签为居民与协定向导 |
| `/planners` | 智能综合评估、工资奖金、夫妻扣除、经营身份、副业、财产投资，以及美国投资税、亏损收割、账户复利、NRA 与 UCITS、股权激励 |
| `/studio` | 试调规则、查到期日、编辑词条、导入导出、生成 Issue、查看来源与日志 |

### 美国股权激励测算器

在「税收筹划」选择「美国投资专项」中的第五项。手机上可用计算器下拉菜单。测算器与 `/library?entry=us-fed-equity-comp` 双向关联。各模式分别保留当前页面的输入，链接仅记录工具与模式。

| 模式与直达路径 | 输入与结果 |
| --- | --- |
| RSU 归属补税缺口 `/planners?tool=us-equity-comp` | 输入身份、所在地、全年 W-2 底薪与归属市值。比较归属前后的联邦所得税、州和地方税及额外医保税，减去联邦补充工资预扣和已另扣的税额。负值表示预扣有余。 |
| ISO 行权与 AMT `/planners?tool=us-equity-comp&mode=iso` | 输入标准扣除前普通收入、行权股数、行权价和公允价。曲线标出零 AMT 区间与本次行权位置。点击「按最大安全股数试算」可核对临界点。 |
| ESPP 处置对比 `/planners?tool=us-equity-comp&mode=espp` | 购入即卖按购买日市价，合格处置按另填的卖出价。可切换 Lookback，修改折扣、股数与两类税率。分别比较普通所得、长期资本利得、联邦税额和税后收益。 |

- **RSU** 假设全年只有这一笔补充工资，雇主单列并选择固定比例法，前 100 万美元预扣 22%，超额部分预扣 37%。额外医保税按合报 25 万美元、单身及户主 20 万美元以上的新增工资计 0.9%。支持 FL、TX、CA、NY、NYC、WA。可选填归属时另扣的州税、市税和额外医保税，无需再填联邦预扣。未计常规医保税、社安税、抵免与跨州分摊。参见 [IRS Publication 15 第 7 节](https://www.irs.gov/pub/irs-prior/p15--2026.pdf#page=23)和[额外医保税说明](https://www.irs.gov/taxtopics/tc560)。
- **ISO** 假设行权后持有至年末，AMTI 为扣除前普通收入加正行权价差。2026 年单身及户主免税额 $90,100，合报 $140,200。分别从 $500,000 和 $1,000,000 起按超出额的 50% 递减。扣除免税额后，前 $244,500 按 26%，超出部分按 28%。暂定最低税超过常规联邦税的部分为额外 AMT。引擎按美分和整股分别二分查找，未计其他 AMT 调整、优惠税率所得、抵免或州税。参见 [IRS Rev. Proc. 2025-32 §3.10](https://www.irs.gov/irb/2025-45_IRB)和 [Form 6251](https://www.irs.gov/instructions/i6251)。
- **ESPP** 假设合格处置已跨过授予后两年与购入后一年两个期限。合格处置时普通所得以实际正收益和授予日折扣额的较小者为限。价格下跌造成的资本亏损单列，不预设可抵税。两种情景的卖价可能不同，可把卖出日股价设为购买日股价来单独比较税差。参见 [IRS Publication 525](https://www.irs.gov/publications/p525)。

纯函数位于 [usEquityEngine.ts](src/engines/usEquityEngine.ts)。在 `/studio?tab=rules&region=us` 中搜索 `federal.amt` 或 `federal.equityComp`，可修改免税额、递减率、两档税率、预扣与医保门槛、ESPP 默认折扣上限。工作台用小数录入比例，计算器的百分比输入框用百分数。

### 跨境居民与协定速判向导

打开 `/compare?tab=wizard`。两栏可独立操作，居民初判不会自动设定协定资格。

- **中国** 按住所和全年 183 天判断。无住所居民需回看此前六年是否每年住满 183 天，以及是否有单次离境超过 30 天。豁免提示仅涉及境外支付的境外所得，详见[财政部、税务总局公告 2019 年第 34 号](https://fgk.chinatax.gov.cn/zcfgk/c102416/c5202334/content.html)。
- **美国** 按[实质居留测试](https://www.irs.gov/individuals/international-taxpayers/substantial-presence-test)核对当年 31 天与三年加权 183 天。开启 F-1 豁免后假设填入的在美天数均可排除，但当年实际在美满 183 天仍会显示 §871(a)(2) 提示。30% 风险取决于税务住所、所得来源及协定待遇，详见 [IRS 非居民学生资本利得说明](https://www.irs.gov/individuals/international-taxpayers/the-taxation-of-capital-gains-of-nonresident-students-scholars-and-employees-of-foreign-governments)。
- **英国** 按 4 月 6 日起的英国税年填报，未满 183 天仍可能因住所、工作或联系等条件成为居民。自 2025 年 4 月 6 日起，迁入前连续十个税年非居民者可核对首四个连续税年的 FIG 申请条件。参见[英国居民测试](https://www.gov.uk/tax-foreign-income/residence)与 [HMRC 的 FIG 指南](https://www.gov.uk/guidance/check-if-you-can-claim-the-4-year-foreign-income-and-gains-regime)。
- **协定速查** 从 `data/comparisons.json` 的 `treatyLookup` 读取 12 组跨境流向和五档主体与持股比例。股息、利息、特许权使用费、设备特许权使用费各列协定上限与降幅。数据仅提供一个法定基准 `statutoryDividend`，四行以此作比较。中国侧采用非居民企业基准，美国侧未纳入组合利息等豁免。请按所得性质、受益所有人、持股期限、PPT／LOB 和所需表单核实待遇。切换流向或主体会清空已勾选的核对项。

### 智能综合评估

打开 `/planners` 或 `/planners?tool=cn-smart-diagnostic`，选择五个预设之一，再按个人情况修改。年度税负和可支配现金并排列示。配偶收入填 0 时只算本人，填写后计入家庭总额，收入分层仍按本人计算。养老金领取税在清单中单列，购房全周期税费不并入年度税负。

- **打印 / 导出 PDF 报告** 打开浏览器打印窗口，可选择「另存为 PDF」。[A4 报告预览](docs/preview-smart-report-print.png)展示场景摘要、日期、当前规则版本（如 `CN-2026.2`）、四方案对比、税额明细、车房账本、筹划清单及官方依据。填写模拟购房总价后附持有与退出压力测试，默认持有 5 年。启用政策工作台草稿时，报告会标注「本地草稿」。
- **复制 Markdown 摘要** 复制当前测算的税负、净现金、筹划条件、合规红线与依据。浏览器拒绝剪贴板权限时，可在展开的文本框中手动复制。
- **暂存当前快照** 最多保留 3 组输入，暂存 2 组后自动并排比较。可恢复任一组继续调整、逐组移除或清空。比较表按当前生效的同一套规则重算，快照不会进入报告。

个体户与公司路径仅纳入真实独立业务。模型假设不含税销售额按季均分，已填写的车费包含当年折旧或租金，私车租金按月均分。购房压力测试以购价近似土地增值税扣除基数、按增值差额估算公司销售环节增值税及附加，实际申报需核对房产所在地规则。

工作台的「智能综合评估」分组使用中国规则的 `smartPlanning` 节。规格里额外的分层界限、缴存基数参考值、个人契税区间和土增税税档由 `src/smartDefaults.ts` 补充，支持草稿试算、恢复与导出。查看[评估器规格](docs/SMART_PLANNER_SPEC.md)和[桌面预览](docs/preview-smart-planner.png)。

### 财税百科

内置 **83 篇词条**（中国税法 39 篇、中国会计 19 篇、美国 15 篇、欧洲与跨境 10 篇），关联 **42 条官方来源**。首页、百科、计算器和政策工作台按当前词条统计篇数与表数，包含已保存的本地草稿。

| 阅读模式 | 使用方法 |
| --- | --- |
| 百科目录 `/library` | 按模块、编章和子专题查阅，手机上点「章节目录」打开目录。「上一章」和「下一章」按当前筛选范围连续翻阅。 |
| 检索流 `/library?mode=stream` | 在目录中输入关键词会自动进入检索流。可搜索文号、英文术语、表格单元格、案例数字和来源。点击卡片阅读带高亮的全文，点「返回检索结果」继续查找。 |
| 速查表总汇 `/library?mode=tables` | 汇集 **53 张**税率、限额及对照表。输入关键词会在当前模式内筛选，例如搜索 `9810` 查找出口监管代码。手机可横向滑动表格。点「查看完整法条」阅读原章，再点「返回速查表总汇」继续查表。 |

三种模式均可按司法辖区、内容性质、效力状态和实务标签筛选。在正文标题栏或检索卡片上点书签图标即可收藏，再点一次取消。「仅看收藏」可与其他条件叠加，括号内显示全库已收藏的词条数。速查表总汇只显示其中带表的词条。

点「坑点速刷」逐条复习全库 **175 条**易错点和合规红线。速刷使用独立的辖区筛选，按 `←` 或 `→` 翻页，点「随机一条」切换题目，点「前往原词条深入阅读」查看原文。

查看[速查表总汇预览](docs/preview-tables-hub.png)、[桌面预览](docs/preview-library-desktop.png)、[深色预览](docs/preview-library-dark.png)和[手机预览](docs/preview-library-mobile.png)。

### 测试与生产预览

```sh
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run preview
```

`npm test` 单次运行 Vitest，包含计算边界、草稿、导入导出与页面交互。生产文件写入 `dist/`。构建会把入口复制为 `404.html`，并保留 `CNAME`、`_redirects`、`art/` 和静态资源。按 `Ctrl+C` 停止本地服务。

## 数据与隐私

收入、持仓和测算结果仅在浏览器本地处理，不写入网址或上传至服务器。刷新后表单还原预设。站内导航使用查询参数记录检索词、筛选项和工具编号，请勿在搜索栏输入敏感资料。访问外部官方页面或 GitHub 时，浏览器会连接相应网站。

- 仅点击「暂存当前快照」后，智能评估才将该组输入写入本标签页的 `sessionStorage`（`taxatlas:smart-snapshots:v1`）。关闭标签页即清除，存储不可用时仅保留在当前页面内存中。快照和计算器输入绝不写入 `localStorage`。
- 打印与复制仅包含当前场景。场景摘要按收入来源、住房等类别概括，报告明细仍含财务金额。请妥善保管剪贴板内容、打印件和导出的文件。
- `atlas.theme` 记录浅色或深色偏好。
- 收藏仅在当前站点的 `localStorage` 中以 `taxatlas:bookmarks:v1` 保存词条 ID 列表。存储不可用时，收藏仍可在本页内存中使用，刷新后未保存的变更会丢失。
- `taxatlas:studio:v1` 保存中美两套规则的差异字段及知识词条草稿。相同来源的标签页通过存储事件同步。其他域名、浏览器和设备无法直接读取。清除站点数据前请先导出。
- 计算器的「规则版本」可跳转到对应工作台。草稿只影响相应计算和日期展示，不会改写法规引文、对比表或仓库。禁止浏览器存储时页面会提示本次编辑无法持久保存。

## 维护政策

### 试算、审校与导出

1. 打开 `/studio?tab=rules`，选择 CN-2026 或 US-2026。按中文名称或字段路径搜索。比例填小数，金额按当地货币填写。修改档位上限时自动衔接下一档起点，并重算中国速算扣除数和奖金临界值。
2. 在另一标签页打开计算器核查相同场景的变化。使用单项撤回或「恢复本站整理版」清除所选地区的覆盖。导出 JSON 获得该地区合并后的完整规则。工作台所称的本站整理版指仓库内置版本，仍需按下文逐项审校。
3. 在「到期雷达」查看距离截止日的本地自然日数。中国阶段性政策与美国年度复核项分开标识。到期提示不会自动推定后续政策，更新年度前需核实新规则。
4. 在「词条编辑」录入唯一 ID、司法辖区、所属编章、子专题、中文标题、英文术语、文号、日期及来源，再补充核心规则、坑点、合规红线、分录和税会差异。构成要素、速查表和演算案例随词条保存，可通过 JSON 或 Markdown 导入更新。未提供编章的旧草稿列在相应模块的「其他专题」。保存到本地后，知识库立即使用新词条。移除单条草稿可以恢复原词条。
5. 支持导入单个 JSON 词条、数组或含 `entries` 数组的对象。Markdown 采用二级标题及带 `json` 标记的围栏代码块，以保留嵌套分录。建议先导出整库作为格式模板。导入后核对新增与覆盖数量，确认合并才会按 ID 更新。文件内重复 ID、无效日期或未知来源会被拒绝。
6. 「生成 GitHub Issue」打开 [Zibo167/tax-atlas 投稿页](https://github.com/Zibo167/tax-atlas/issues/new)，预填摘要、适用时间和依据。请在打开前移除私人数据，在 GitHub 核对并自行提交。

### 将审定版本落到仓库

| 文件 | 修改内容 |
| --- | --- |
| `data/sources.json` | 维护稳定的来源 ID、机构、官方 URL、文号和核验日期。跨文件引用使用 `sourceIds`。 |
| `data/rules/cn-2026.json` 与 `us-2026.json` | 审查导出的差异后更新税档、开关、门槛和 `expiringPolicies`，同步版本及日期。跨年度换文件名时更新 `src/studioModel.ts` 的导入。 |
| `data/knowledge/*.json` | 按中国税法、中国会计、美国税务、欧洲跨境四个文件分别合并 `entries`，保留文件头和稳定 ID。不要把整库备份复制到每个文件。 |
| `data/comparisons.json` | 更新四张矩阵、`treatyLookup`、`lastUpdated` 和 `changelog`，检查协定方向、持股档位和跳转目标。 |

核实 `relatedIds` 和 `linkedCalculator` 关联，工具 ID 见 `src/catalog.ts`。新政策若改变公式，应同时更新 `src/engines/`、对应边界测试与 UI 提示。清除测试草稿，在干净环境执行类型检查、测试和构建。审核差异后连同锁文件一起提交，合并至 `main` 才会发布经审定的版本。

### 模型范围与待复核项

本站复现[项目规格](docs/MASTER_PLAN.md)及仓库规则，用于教学和方案比较。以下差异应在正式申报或更新基线前核对。

- **中国增值税**　经营身份工具按所属期自动选择规则。2023–2025 年月报不超过 10 万元、季报不超过 30 万元免征。2026–2027 年达到该金额即全额计税，符合条件的普通交易减按 1%，销售或出租不动产、转让土地使用权另核。详见[增值税法第二十三、三十八条](https://fgk.chinatax.gov.cn/zcfgk/c100009/c5237365/content.html)与[衔接公告第一、三、六条](https://fgk.chinatax.gov.cn/zcfgk/c102416/c5247434/content.html)。年度模式按最高季占比和其余三季均分估算，也可填单月或单季实际不含税销售额。价外代收增值税单列，附加计入自身税负。两项教育附加按[财税〔2016〕12号第一条](https://www.mof.gov.cn/gp/xxgkml/szs/201601/t20160129_2510571.htm)含本数免征，城建税默认按市区估算。
- **个人销售住房**。自 2026 年 1 月 1 日起，按[财政部 税务总局公告 2025 年第 17 号](https://fgk.chinatax.gov.cn/zcfgk/c102416/c5246356/content.html)，符合条件的个人出售购入不足 2 年的住房默认按 3% 全额计征增值税，满 2 年免征。「对比 2025 旧口径（5%）」可并列查看历史结果。购房压力测试采用现行口径。
- **美国户主档位**。联邦普通所得和加州户主（HoH）税档由 `US-2026.3` 或当前草稿提供。联邦户主 24% 档上限为 $201,750。校准参考 [IRS Rev. Proc. 2025-32 表 2](https://www.irs.gov/irb/2025-45_IRB) 和 [California FTB 2026 Schedule Z](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html)。
- **纽约州高收入回补**。NY 和 NYC 均计入州税回补，纽约市税另计。依照 [2026 IT-201 工作表](https://www.tax.ny.gov/forms/html-instructions/2026/it/it201i-2026.htm)，NY AGI 超过 107,650 美元后开始回补，首段过渡区间为 50,000 美元，比例四舍五入至小数点后四位。后续档位仅回补新增税差，AGI 超过 2,500 万美元时按最高税率计算。模型用未取整的累进税额计算税差，与表列整数金额可能有舍入差。工作台可调整起点和过渡区间。
- **模型假设**。经营路径使用不含增值税的销售额，最高季度以外的收入均分到其他三季。比较中应保证经营真实且满足各项优惠条件。账户复利使用相同税前预算、年初投入、合格股息再投资及固定年度规则，未来收益和税制均可能改变。NRA 对比单列遗产税敞口，期末净值未扣除居住国税和遗产税。

## 发布到 tax.zibo-zhou.top

选择一个托管平台作为线上目标。两者均从根路径部署，Vite 的 `base` 为 `/`。同一时间 DNSPod 的 `tax` 记录只指向一个目标。不要更改个人主站的 `@` 与 `www` 记录。

### 方案一 · Cloudflare Pages

1. 将仓库推送至 GitHub。在 Cloudflare 控制台的 Workers & Pages 中新建 Pages 项目，连接 Git 并选择 `Zibo167/tax-atlas`。
2. 生产分支选 `main`，根目录为仓库根目录，构建命令填 `npm run build`，输出目录填 `dist`。建议设置环境变量 `NODE_VERSION` 为 `24`。保存并部署。
3. 确认分配的 `项目名.pages.dev` 地址可打开。在该 Pages 项目的 Custom domains 中选择 Set up a custom domain，先绑定 `tax.zibo-zhou.top`，再按下方步骤配置 DNSPod。无需迁移主域名的 NS。直接添加 CNAME 而未绑定项目可能导致 522，详见 [Cloudflare 自定义域名说明](https://developers.cloudflare.com/pages/configuration/custom-domains/)。
4. 等待域名状态变为 Active 并签发 TLS 证书。`public/_redirects` 提供 `/* /index.html 200` 的 SPA 回退。若只使用 Cloudflare，可在仓库 Actions 中停用 GitHub Pages 工作流，避免同时触发两次部署。

### 方案二 · GitHub Pages

1. 在仓库 Settings → Pages 的 Build and deployment 中，将 Source 设置为 GitHub Actions。确保仓库允许 Actions，并在 Pages 中添加自定义域名 `tax.zibo-zhou.top`。
2. 推送到 `main` 或在 Actions 手动运行 `Deploy TaxAtlas to GitHub Pages`。工作流位于 [deploy.yml](.github/workflows/deploy.yml)，会安装锁定依赖、测试、构建、上传 `dist` 并部署。配置依据见 [GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
3. 在 DNSPod 配置下表中的 GitHub 目标。等待 DNS 检查通过及证书可用，勾选 Enforce HTTPS。自定义工作流仍需在仓库设置中绑定域名，详见 [GitHub Pages 域名管理](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)。
4. 直接打开子路径时 GitHub Pages 通过 `404.html` 加载同一应用。路由内容可正常显示，但首个 HTTP 响应可能为 404。站点以独立子域名根路径为目标，默认的仓库子路径不适用这份资源路径设置。

### 腾讯云 DNSPod

1. 在腾讯云「云解析 DNS」打开 `zibo-zhou.top` 的解析记录。如果 DNS 实际托管在其他服务商，则在权威 DNS 处操作。先检查是否存在冲突的同名记录。
2. 添加或更新一条记录，主机记录为 `tax`，类型为 `CNAME`，线路为默认，TTL 使用默认值。按所选平台填写记录值，去掉协议、路径和斜杠。

| 线上平台 | CNAME 记录值 |
| --- | --- |
| Cloudflare Pages | 控制台实际分配的 `项目名.pages.dev` |
| GitHub Pages | `zibo167.github.io`，不带仓库名 |

3. 保存后使用 `nslookup -type=CNAME tax.zibo-zhou.top` 核对目标。腾讯云操作说明见 [CNAME 记录](https://cloud.tencent.com/document/product/302/3450)。
4. 使用 HTTPS 检查首页，并直接访问和刷新 `/library`、`/compare?tab=wizard`、`/planners?tool=us-equity-comp&mode=iso` 和 `/studio?tab=rules&region=us`。检查深浅主题、搜索快捷键、图表、返回主站链接及 [Open Graph 分享图](public/art/taxatlas.png)。

原创图形的用途、文件与配色见[插画说明](docs/artwork.md)。

## 本地集成回归

先运行 `npx tsc --noEmit`、`npm run lint`、`npm test` 和 `npm run build`。再执行 `npm run test:browser`，用 playwright-core 和本机 Chrome 访问本次构建的产物。使用 Edge 时可将环境变量 BROWSER_CHANNEL 设为 msedge。脚本在 127.0.0.1 的临时端口启动预览，使用独立浏览器上下文，退出时关闭预览和浏览器，截图及虚构输入生成的报告写入被忽略的 v2-a658ffb.local 目录。

工作台区分原文直链、专题入口、检索入口和待复核。链接检查与内容复核分开记录，未列截止日只针对已核对的条款。智能综合评估按方案值减现状基线计算税负与现金变化，默认当期税负优先，也可按可支配现金降序查看。排序随本次查看生效，旧快照仍只存输入。
