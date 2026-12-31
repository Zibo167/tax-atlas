import { version } from '../package.json'
import { version as cn } from '../data/rules/cn-2026.json'
import { version as owner } from '../data/rules/cn-owner-2026.json'
import { version as usNext } from '../data/rules/us-2027.json'
import { version as us } from '../data/rules/us-2026.json'

export const releaseInfo = {
  version:'v'+version,
  built:'2026-12-31',
  reviewed:'2026-12-31',
  rules:['CN '+cn,owner,'US '+us,'US '+usNext],
  tools:'中国个税、经营与老板四方案，美国投资与薪酬',
  us:'美国联邦常见税务与 7 个州（CA/NY/TX/FL/WA/DE/NV）',
  europe:'英・法・德・西个人税务要点与跨境协定',
}
export const releaseLabel = releaseInfo.version+' · 构建 '+releaseInfo.built+' · 资料验证截止日 '+releaseInfo.reviewed+' · '+releaseInfo.rules.join(' / ')
export const currentRelease = {version:releaseInfo.version+' ('+releaseInfo.built+')',jurisdictions:['CN','US','跨境'],highlights:[
  'T-01 统一政策期限与资格解析，过期优惠停止计入，延续假设标注为草稿。',
  'T-02 至 T-04 按税批区分短期和长期利得，新增美国 2027 联邦税年和账户供款资格检查，分开 IRA 与 401(k)。',
  'T-05 分开居民身份事实、收款人类型和预提税上限。T-06 对照已申报基线与未优化参照，区分减税和现金变化。',
  'T-07 至 T-09 披露经营路径限制，购房分阶段测算，出租减半与扣除顺序联动，按证据层级展示来源。',
  'T-10 将常规义务改为中性核查清单，分列日期和关联辖区。T-11 统一版本及工具范围，保护草稿、导入、分享与导出。',
]}
export const releases = [
  {version:'v3.0.1 (2026-12-30)',jurisdictions:['CN','US','跨境'],highlights:[
    '11 项修复与优化。校验金额、薪奖冲突与居住天数，自查条件改为主动分享，未知链接仅展示工具目录。',
    '完善业务搜索、减资补亏禁分核对、协定清单和来源直链，统一版本信息，改善手机操作与企业排序。',
    releaseInfo.tools+'。预设金额与情景为演示示例。',
  ]},
  {version:'v3.0.0',jurisdictions:['CN','US'],highlights:['上线个人与家庭、企业与经营双专区，共用知识库。新增老板与企业四方案模拟器，合计 12 个计算器。']},
]
