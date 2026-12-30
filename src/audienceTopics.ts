import type { entryTopics, toolTopics, profileTopics, comparisonTopics } from './audienceTags'

export type Audience = 'personal' | 'business'
export type TopicCode = `P${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}` | `B${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11}`

// Tasks resolve through the same catalog as search. Planned tools cannot be linked.
export type TaskTarget =
  | { kind: 'entries'; id: keyof typeof entryTopics }
  | { kind: 'tools'; id: keyof typeof toolTopics }
  | { kind: 'tools'; id: 'cn-property-invest'; section: 'ftc' | 'rental' }
  | { kind: 'profiles'; id: keyof typeof profileTopics }
  | { kind: 'comparison'; id: keyof typeof comparisonTopics }

interface Topic {
  name: string
  summary: string
  tasks: readonly [TaskTarget, ...TaskTarget[]]
}

const definitions = {
  P1: { name: '工资与薪酬', summary: '核对工资、奖金、股权激励和缴费扣除。',
    tasks: [{kind:'tools', id:'cn-salary-bonus'}, {kind:'tools', id:'us-equity-comp'}] },
  P2: { name: '家庭财税', summary: '分配家庭扣除，比较教育与养老账户。',
    tasks: [{kind:'tools', id:'cn-couple'}, {kind:'tools', id:'us-accounts-sim'}] },
  P3: { name: '个人经营', summary: '比较独立接单、个体户与公司经营。',
    tasks: [{kind:'tools', id:'cn-entity-switch'}, {kind:'tools', id:'cn-side-income'}, {kind:'tools', id:'cn-owner-company'}] },
  P4: { name: '投资理财', summary: '查看股息、证券收益和亏损处理。',
    tasks: [{kind:'tools', id:'cn-property-invest'}, {kind:'tools', id:'us-invest-tax'}] },
  P5: { name: '房产与财产', summary: '查房屋租售、车房购置及财产转让。',
    tasks: [{kind:'tools', id:'cn-property-invest'}, {kind:'entries', id:'cn-deed-tax'}] },
  P6: { name: '财富传承', summary: '按地区查继承、赠与及遗产税。',
    tasks: [{kind:'entries', id:'cn-deed-tax'}, {kind:'entries', id:'us-fed-estate-gift-gst'}] },
  P7: { name: '跨境个人', summary: '初判居民身份，查境外所得和税收协定。',
    tasks: [{kind:'comparison', id:'wizard'}, {kind:'tools', id:'cn-property-invest', section:'ftc'},
      {kind:'entries', id:'cn-iit-foreign-ftc'}] },
  P8: { name: '个人合规', summary: '核对年度申报、海外披露和征管风险。',
    tasks: [{kind:'entries', id:'cn-prac-iit-annual-filing'}, {kind:'profiles', id:'us-resident'}] },
  B1: { name: '企业设立', summary: '比较经营主体、组织形式与设立安排。',
    tasks: [{kind:'tools', id:'cn-entity-switch'}, {kind:'entries', id:'cn-ind-startup-lifecycle'}] },
  B2: { name: '流转税', summary: '查增值税、消费税及进项处理。',
    tasks: [{kind:'entries', id:'cn-vat-2026-core'}, {kind:'comparison', id:'vat'}] },
  B3: { name: '企业所得税', summary: '查看收入、费用扣除、资产处理和汇缴申报。',
    tasks: [{kind:'entries', id:'cn-cit-deduction-caps'}, {kind:'entries', id:'cn-prac-cit-37-forms'}] },
  B4: { name: '税收优惠', summary: '查研发、高新和小微企业优惠条件。',
    tasks: [{kind:'entries', id:'cn-cit-assets-rd'}, {kind:'entries', id:'cn-cit-core-income'}] },
  B5: { name: '会计实务', summary: '查会计科目、分录和准则差异。',
    tasks: [{kind:'entries', id:'cn-acc-payroll-sharebased'}, {kind:'comparison', id:'accounting'}] },
  B6: { name: '税会差异', summary: '对照会计确认、税务处理与纳税调整。',
    tasks: [{kind:'entries', id:'cn-acc-deemed-sale'}, {kind:'entries', id:'cn-acc-deferred-tax'}] },
  B7: { name: '股权与资本', summary: '查股东分红、股权架构、激励与重组。',
    tasks: [{kind:'tools', id:'cn-owner-company'}, {kind:'entries', id:'cn-iit-dividend-capital'}, {kind:'entries', id:'cn-cit-restructuring'}] },
  B8: { name: '发票与征管', summary: '核对发票凭证、征管流程和年度风险。',
    tasks: [{kind:'entries', id:'cn-prac-invoice-28-notice'}, {kind:'entries', id:'cn-prac-audit-checklist'}] },
  B9: { name: '行业财税', summary: '按行业查电商、制造、建筑与房地产实务。',
    tasks: [{kind:'profiles', id:'cn-tech-cbec'}, {kind:'entries', id:'cn-ind-construction-realestate'}] },
  B10: { name: '跨境企业', summary: '查协定、跨境经营、预提税与反避税。',
    tasks: [{kind:'comparison', id:'dta'}, {kind:'entries', id:'cn-cit-nonresident-wht'}] },
  B11: { name: '企业退出', summary: '了解减资、清算与注销的处理环节。',
    tasks: [{kind:'entries', id:'cn-ind-startup-lifecycle'}] },
} as const satisfies Record<TopicCode, Topic>

export function audienceOf(code: TopicCode): Audience {
  return code.startsWith('P') ? 'personal' : 'business'
}

export const audienceTopics = (Object.keys(definitions) as TopicCode[]).map(code => ({
  code, audience: audienceOf(code), ...definitions[code],
}))
