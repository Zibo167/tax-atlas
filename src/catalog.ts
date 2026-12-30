export const defaultCnPlanner = 'cn-smart-diagnostic'

export const plannerNames: Record<string,string> = {
  [defaultCnPlanner]: '智能综合评估',
  'cn-salary-bonus': '工资与年终奖',
  'cn-couple': '夫妻扣除分配',
  'cn-owner-company': '老板与企业综合税负模拟器',
  'cn-entity-switch': '经营身份选择',
  'cn-side-income': '副业汇算清缴',
  'cn-property-invest': '财产与投资',
  'us-invest-tax': '联邦与州投资税',
  'us-loss-harvest': '亏损收割',
  'us-accounts-sim': '账户复利对比',
  'us-nra-ucits': 'NRA 与爱尔兰 UCITS',
  'us-equity-comp': '美国股权激励测算器',
}
export const plannerCount = Object.keys(plannerNames).length
export const wizardTab = {id:'wizard', name:'跨境居民与协定速判向导'}
export const matrices = [
  {id:'jurisdiction', name:'税制横向矩阵', fields:{dimension:'比较维度',cn:'中国',usFed:'美国联邦',usStates:'美国重点州 / 市',uk:'英国',fr:'法国',de:'德国',es:'西班牙'}},
  {id:'accounting', name:'会计准则差异', fields:{topic:'会计事项',cas:'中国 CAS',usGaap:'美国 US GAAP',ifrs:'国际 IFRS'}},
  {id:'dta', name:'双边税收协定', fields:{pair:'缔约双方',dividends:'股息',interest:'利息',royalties:'特许权使用费',antiAbuse:'反滥用与适用条件'}},
  {id:'vat', name:'增值税法新旧对比', fields:{topic:'条款主题',oldRule:'原暂行条例',newRule2026:'2026 年新法',impact:'实务影响'}},
]
export const navigation = [['/','概览'],['/library','知识库'],['/compare','跨境对比'],['/planners','税收筹划'],['/compliance','合规预判'],['/studio','政策工作台']]
export const popular = ['增值税法','年终奖','LTCG','税会差异']
