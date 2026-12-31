import type { UsRules } from '../data'
import type { AccountPlan } from './usTaxEngine'

export type Account = 'taxable' | 'traditional401k' | 'traditionalIra' | 'roth' | 'hsa'
export type Confirmation = 'yes' | 'no' | 'unknown'
export interface AccountFacts {
  accountMode?: 'actual' | 'theoretical'
  saleMode?: 'yearEnd' | 'longTerm'
  funding?: 'wages' | 'savings'
  earnedIncome?: number
  magi?: number
  employerPlan?: Confirmation
  spousePlan?: Confirmation
  used401k?: number
  usedIra?: number
  usedRoth?: number
  usedHsa?: number
  family?: boolean
  hdhp?: Confirmation
  hsaEligible?: Confirmation
  coveredMonths?: number
  age?: number
  withdrawalAge?: number
  rothYears?: number
  hsaUse?: 'medical' | 'other' | 'unknown'
}

type Decision = { status: 'available' | 'blocked' | 'pending'; reason: string; remaining: number | null }
const pending = (reason: string): Decision => ({ status: 'pending', reason, remaining: null })
const blocked = (reason: string, remaining = 0): Decision => ({ status: 'blocked', reason, remaining })
const available = (reason: string, remaining: number | null = null): Decision => ({ status: 'available', reason, remaining })
const amount = (n?: number): n is number => n !== undefined && Number.isFinite(n) && n >= 0

// Pub 590-A worksheets 1-2 and 2-2. Apply shared IRA and compensation
// ceilings separately from the MAGI reduction.
function reduced(limit: number, magi: number, start: number, end: number) {
  if (magi >= end) return 0
  if (magi <= start) return limit
  return Math.min(limit, Math.max(200, Math.ceil(limit * (end - magi) / ((end - start) * 10)) * 10))
}

export function assessAccounts(rules: UsRules, p: AccountPlan, net: number, hsaDeposit: number) {
  const c = rules.federal.contributionLimits
  const { earnedIncome: earned, age, withdrawalAge, budget, magi, usedIra, usedRoth, coveredMonths } = p
  const joint = p.status === 'mfj'
  function check(required: number, remaining: number, reason: string) {
    remaining = Math.max(0, remaining)
    if (required <= 0 || required > remaining + 1e-8) return blocked('超过剩余额度或无可投入金额。' + reason, remaining)
    return available(reason, remaining)
  }
  function retirement() {
    if (!amount(withdrawalAge) || withdrawalAge < 59.5 || withdrawalAge < (age ?? 0))
      return pending('提取年龄待核，提前提取及例外另核。')
  }
  function k401() {
    if (p.employerPlan === 'no') return blocked('未参加雇主 401(k) 计划。')
    if (p.employerPlan !== 'yes' || !amount(p.used401k)) return pending('雇主计划或已占用限额待核。')
    const room = Math.min(c.k401Employee, earned!) - p.used401k
    if (budget > room && age! >= 50 && budget <= earned! - p.used401k)
      return pending('超出常规递延上限，追加资格及强制 Roth 待核。')
    return retirement() ?? check(budget, room, '仅计算雇员常规递延。')
  }
  function ira(roth: boolean) {
    if (!amount(usedIra) || !amount(usedRoth)) return pending('两类 IRA 已占用金额待核。')
    const limit = c.ira + (age! >= 50 ? c.iraCatchUp50 : 0)
    const cap = Math.min(earned!, limit)
    const room = cap - usedRoth - usedIra
    if (room <= 0) return blocked('IRA 共享额度或合格报酬已用尽。')
    if (roth) {
      if (!amount(magi)) return pending('Roth MAGI 待核。')
      const allowed = joint ? reduced(cap, magi, c.rothJointStart, c.rothJointEnd)
        : reduced(cap, magi, c.rothSingleStart, c.rothSingleEnd)
      if (allowed <= usedRoth) return blocked('Roth MAGI 达到禁入上限或递减后额度已用尽。')
      if (!amount(p.rothYears) || p.rothYears < 5) return pending('提取时 Roth 五个纳税年度条件待核。')
      return retirement() ?? check(net, Math.min(room, allowed - usedRoth), '按税后入金核对 MAGI 递减及共享额度。')
    }
    const shared = check(budget, room, '与 Roth IRA 共用限额。')
    if (shared.status !== 'available') return shared
    if (p.employerPlan !== 'yes' && p.employerPlan !== 'no') return pending('本人雇主计划覆盖待核，无法判断可抵扣额。')
    const covered = p.employerPlan === 'yes'
    if (!covered && joint && p.spousePlan !== 'yes' && p.spousePlan !== 'no') return pending('配偶计划覆盖待核。')
    if (covered || (joint && p.spousePlan === 'yes')) {
      if (!amount(magi)) return pending('抵扣所用 MAGI 待核。')
      const deductible = !covered ? reduced(limit, magi, c.rothJointStart, c.rothJointEnd)
        : joint ? reduced(limit, magi, c.iraCoveredJointStart, c.iraCoveredJointEnd)
        : reduced(limit, magi, c.iraCoveredSingleStart, c.iraCoveredSingleEnd)
      if (budget + usedIra > deductible)
        return pending('可以供款，但 MAGI 限制全额抵扣。部分抵扣及税后成本另核，暂停税前比较。')
    }
    return retirement() ?? shared
  }
  function hsa() {
    if (p.hdhp === 'no' || p.hsaEligible === 'no' || coveredMonths === 0) return blocked('无合格 HDHP 覆盖月份或其他 HSA 条件不符。')
    if (p.hdhp !== 'yes' || p.hsaEligible !== 'yes' || !amount(age) || !amount(p.usedHsa)
      || !amount(coveredMonths) || !Number.isInteger(coveredMonths) || coveredMonths > 12 || typeof p.family !== 'boolean')
      return pending('HDHP、覆盖月份、年龄、已占用额度或其他 HSA 资格待核。')
    const annual = (p.family ? c.hsaFamily : c.hsaSelf) + (age >= 55 ? c.hsaCatchUp55 : 0)
    if (p.hsaUse !== 'medical' || !amount(withdrawalAge) || withdrawalAge < age)
      return pending('仅比较合格医疗提取，其他用途及附加税另核。')
    return check(hsaDeposit, annual * coveredMonths / 12 - p.usedHsa, '按月初合格月份折算，扣雇主及家庭占额，不使用末月规则。')
  }
  const compensation = earned === 0 ? blocked('合格劳动报酬为零。' + (joint ? '配偶 IRA 例外另核。' : ''))
    : !amount(earned) || !amount(age) ? pending('合格劳动报酬或年龄待核。') : null
  const taxable = p.funding === 'savings' ? available('使用既有税后储蓄投入（而非税前工资）。')
    : budget > Math.min(earned ?? p.income, p.income) ? blocked('工资预算不足，可明确选择既有税后储蓄。')
    : available('税前工资扣除投入对应所得税后入金。')
  const decisions: Record<Account, Decision> = {
    taxable, traditional401k: compensation ?? k401(), traditionalIra: compensation ?? ira(false),
    roth: compensation ?? ira(true), hsa: hsa(),
  }
  for (const key of Object.keys(decisions) as Account[]) {
    if (!amount(budget) || !budget) decisions[key] = blocked('请输入正的投入预算。')
    else if (p.accountMode === 'theoretical') decisions[key] = available('理论同预算，假设资格、抵扣及合规提取均成立。')
  }
  return decisions
}
