import type { TaskTarget } from './audienceTopics'

interface Direction {
  name: string
  available: string
  targets: readonly TaskTarget[]
  gap: string
}

// Only currently reachable objects belong in targets. Resolve them by kind + ID,
// so a tool's deep link stays identical in both audiences.
export const roadmap: readonly Direction[] = [
  {
    name: '个人全年综合税负', available: '综合评估的年度税负、现金与工资奖金方案',
    targets: [{kind:'tools', id:'cn-smart-diagnostic'}, {kind:'tools', id:'cn-salary-bonus'}],
    gap: '补齐其他收入类型和年度申报差额。',
  },
  {
    name: '房屋买卖', available: '二手房转让分项、购房压力测试与契税解读',
    targets: [{kind:'tools', id:'cn-property-invest'}, {kind:'tools', id:'cn-smart-diagnostic'},
      {kind:'entries', id:'cn-deed-tax'}, {kind:'entries', id:'cn-iit-property-equity-transfer'}],
    gap: '细化地区、住房情形和买卖双方费用。',
  },
  {
    name: 'A 股、港股、美股收益对比', available: 'A 股股息和美国投资分开测算，港股通见境外所得解读',
    targets: [{kind:'tools', id:'cn-property-invest'}, {kind:'tools', id:'us-invest-tax'},
      {kind:'entries', id:'cn-iit-foreign-ftc'}],
    gap: '缺三市场统一币种和税后回报比较。',
  },
  {
    name: '境外所得抵免', available: '财产与投资的境外抵免分项可对两国股票转让和股息分国试算，列出超额',
    targets: [{kind:'tools', id:'cn-property-invest', section:'ftc'}, {kind:'entries', id:'cn-iit-foreign-ftc'},
      {kind:'comparison', id:'dta'}],
    gap: '补其他所得、更多来源国、往年结转台账和汇率换算。',
  },
  {
    name: '家庭全年税负', available: '夫妻扣除分配与综合评估的配偶收入情形',
    targets: [{kind:'tools', id:'cn-couple'}, {kind:'tools', id:'cn-smart-diagnostic'}],
    gap: '缺家庭成员多收入和完整支出模型。',
  },
  {
    name: '退休养老金', available: '中国个人养老金缴存与领取本金试算、美国账户复利比较',
    targets: [{kind:'tools', id:'cn-salary-bonus'}, {kind:'tools', id:'us-accounts-sim'},
      {kind:'entries', id:'cn-iit-bonus-equity'}],
    gap: '细化领取路径和长期购买力。',
  },
  {
    name: '多国税后收入与生活成本', available: '已收录地区的税制矩阵和居民初判',
    targets: [{kind:'comparison', id:'jurisdiction'}, {kind:'comparison', id:'wizard'}],
    gap: '缺可比收入、当地支出、汇率及数据源。',
  },
  {
    name: '企业全年综合税负', available: '经营身份选择及单一股东工资分红、企业所得税与现金对比',
    targets: [{kind:'tools', id:'cn-entity-switch'}, {kind:'tools', id:'cn-owner-company'}],
    gap: '完整流转税、地方附加与全年申报仍待扩展。',
  },
  {
    name: '一般与小规模纳税人', available: '增值税总则与新旧对照，经营身份工具含小规模测算',
    targets: [{kind:'entries', id:'cn-vat-2026-core'}, {kind:'comparison', id:'vat'},
      {kind:'tools', id:'cn-entity-switch'}],
    gap: '缺一般纳税人进项抵扣、客户报价及身份资格的成套比较。',
  },
  {
    name: '企业所得税汇缴', available: '申报表勾稽、扣除限额及递延税解读',
    targets: [{kind:'entries', id:'cn-prac-cit-37-forms'}, {kind:'entries', id:'cn-cit-deduction-caps'},
      {kind:'entries', id:'cn-acc-deferred-tax'}],
    gap: '缺完整纳税调整和申报表间校验。',
  },
  {
    name: '老板工资与分红', available: '工资与分红四方案、可分配额、期末现金及薪酬账务解读',
    targets: [{kind:'tools', id:'cn-entity-switch'}, {kind:'entries', id:'cn-iit-dividend-capital'},
      {kind:'entries', id:'cn-acc-payroll-sharebased'}, {kind:'tools', id:'cn-owner-company'}],
    gap: '多股东、跨年和跨境另行论证。',
  },
  {
    name: '经营主体对比', available: '原工具比较个人、个体户和公司',
    targets: [{kind:'tools', id:'cn-entity-switch'}],
    gap: '合伙等主体需要独立核实规则。',
  },
  {
    name: '研发加计扣除', available: '研发、高新与硬科技专题',
    targets: [{kind:'entries', id:'cn-cit-assets-rd'}, {kind:'entries', id:'cn-ind-software-ic-tech'}],
    gap: '缺项目费用归集和资格判定。',
  },
  {
    name: '个人与公司购车', available: '综合评估车费情形与车房边界解读',
    targets: [{kind:'tools', id:'cn-smart-diagnostic'}, {kind:'entries', id:'cn-iit-company-car-house-planning'},
      {kind:'entries', id:'cn-vehicle-purchase-tax'}],
    gap: '缺车辆全周期处置与私用比例建模。',
  },
  {
    name: '固定资产折旧', available: '固定资产年限表和资产税务处理',
    targets: [{kind:'entries', id:'cn-acc-inventory-fixed-intangible'}, {kind:'entries', id:'cn-cit-assets-rd'}],
    gap: '缺会计、税务双轨折旧台账。',
  },
  {
    name: '股权转让与持股架构', available: '股权转让、创业持股和企业重组专题',
    targets: [{kind:'entries', id:'cn-iit-property-equity-transfer'}, {kind:'entries', id:'cn-ind-startup-lifecycle'},
      {kind:'entries', id:'cn-cit-restructuring'}],
    gap: '缺多层持股与退出成本模型。',
  },
  {
    name: '企业清算注销', available: '创业公司全生命周期中的减资、清算与注销说明',
    targets: [{kind:'entries', id:'cn-ind-startup-lifecycle'}],
    gap: '缺资产处置、债务清偿与剩余财产分配计算。',
  },
]
