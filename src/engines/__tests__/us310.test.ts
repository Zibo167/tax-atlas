import { describe, expect, it } from 'vitest'
import { activeRules, baseline, ruleVersion, usByYear } from '../../studioModel'
import { sourceById } from '../../policy'
import { federalTax, projectAccounts, sellTaxLots, stateTax, type AccountPlan } from '../usTaxEngine'

const us = baseline.us
const plan = {
  accountMode: 'actual', state: 'FL', status: 'single', income: 100000, budget: 4400, years: 1, recurring: true,
  growth: 0.10, yieldRate: 0, retirementRate: .20, earnedIncome: 100000, magi: 70000, employerPlan: 'yes',
  age: 45, hdhp: 'yes', coveredMonths: 12, hsaEligible: 'yes', usedHsa: 0, family: false,
  used401k: 0, usedIra: 0, usedRoth: 0, withdrawalAge: 65, rothYears: 5, hsaUse: 'medical',
} as const
const simulate = (change: Partial<AccountPlan> = {}) => projectAccounts(us, { ...plan, ...change })

describe('T-02 · year-end lot ledger', () => {
  it.each([['yearEnd', 75.504, 3699.696], ['longTerm', 51.48, 3723.72]] as const)('%s', (saleMode, tax, net) => {
    const row = simulate({ saleMode }).annual[0]
    expect(row.deposited).toBeCloseTo(3432)
    expect(row.taxableExitTax).toBeCloseTo(tax, 6)
    expect(row.taxable).toBeCloseTo(net, 6)
    expect(row.taxable?.toFixed(2)).toBe(saleMode === 'yearEnd' ? '3699.70' : '3723.72')
  })
  it('defaults to short gains without any selection', () => {
    const result = projectAccounts(us, { income: 100000, state: 'FL', status: 'single', years: 1, budget: 4400,
      recurring: true, growth: .1, yieldRate: 0, retirementRate: .2 })
    expect(result.annual[0].taxable).toBeCloseTo(3699.70)
    expect(result.ranking).toEqual(['taxable'])
  })
  it('separates three deposits and three net dividend purchases, including exact anniversaries', () => {
    const { annual } = simulate({ years: 3, yieldRate: .02 })
    const d1 = 3432 * .02 * .85
    const d2 = (3432 * 1.1 + d1 + 3432) * .02 * .85
    const third = annual[2]
    expect(third.lots?.map(l => l.term)).toEqual(['LTCG','LTCG','LTCG','STCG','STCG','STCG'])
    expect(third.lots?.[1].basis).toBeCloseTo(d1)
    expect(third.lots?.[3].shares).toBeCloseTo(d2 / 121)
    const st = (d2 + 3432) * .10
    const lt = 3432 * .331 + (3432 + d1) * .21
    expect(third.shortGain).toBeCloseTo(st)
    expect(third.longGain).toBeCloseTo(lt)
    expect(third.taxableExitTax).toBeCloseTo(st * .22 + lt * .15)
    expect(annual[0].lots).toHaveLength(2)
  })
  it('unversioned projections default to real holding periods and exclude all unconfirmed accounts', () => {
    const result = projectAccounts(us, { income: 100000, state: 'FL', status: 'single', years: 3,
      budget: 4400, recurring: true, growth: .1, yieldRate: 0, retirementRate: .2 })
    expect(result.accountMode).toBe('actual')
    expect(result.saleMode).toBe('yearEnd')
    expect(result.ranking).toEqual(['taxable'])
    expect(result.yearEnds[0].taxable).toBeCloseTo(3699.70)
    expect(result.yearEnds[2]).not.toHaveProperty('roth')
    expect(result.yearEnds[2].shortGain).toBeCloseTo(343.2)
  })
  it('FIFO partial sale allocates basis, preserves unsold shares and signed losses', () => {
    const lots = [{ acquired: '2025-01-01', basis: 200, shares: 2, kind: 'deposit' },
      { acquired: '2025-12-31', basis: 240, shares: 2, kind: 'dividend' }] as const
    const sale = sellTaxLots(lots, '2026-12-31', 110, 3)
    expect(sale).toMatchObject({ longGain: 20, shortGain: -10, remaining: [{ shares: 1, basis: 120 }] })
    expect(sellTaxLots(sale.remaining, '2027-01-01', 110)).toMatchObject({ longGain: -10, shortGain: 0 })
    expect(() => sellTaxLots(lots, '2026-12-31', 100, 5)).toThrow()
    expect(lots[1].shares).toBe(2)
  })
  it('does not treat a capital loss as a refund', () => {
    const loss = simulate({ growth: -.1 }).annual[0]
    expect(loss.shortGain).toBeCloseTo(-343.2)
    expect(loss.taxableExitTax).toBe(0)
    expect(loss.taxable).toBeCloseTo(3088.8)
  })
  it('adds NIIT only on the part above the MAGI threshold', () => {
    const row = simulate({ income: 199900, earnedIncome: 199900 }).annual[0]
    const gain = 4400 * .76 * .1
    expect(row.taxableExitTax).toBeCloseTo(gain * .24 + (gain - 100) * .038)
  })
})

describe('T-03 · federal vintages', () => {
  it('reproduces the $280.50 federal difference independently of state estimates', () => {
    const input = { status: 'single', income: 100000, shortGain: 0, longGain: 0, ordinaryDividends: 0, qualifiedDividends: 0 } as const
    const old = federalTax(us, input)
    const next = federalTax(usByYear[2027], input)
    expect(old.total).toBe(13170)
    expect(next.total).toBe(12889.5)
    expect(federalTax(usByYear[2027], { ...input, status: 'mfs' })).toMatchObject({ total: 12889.5, threshold: 125000 })
    expect(old.total - next.total).toBe(280.5)
    expect(ruleVersion('us', usByYear[2027], false)).toContain('站内内置')
    expect(sourceById('us-irs-2027').clause).toContain('3.11')
    expect(activeRules('us', { 'federal.standardDeduction.single': 17000 }, 2027).taxYear).toBe(2027)
    expect(us.federal.standardDeduction.single).toBe(16100)
  })
  it.each([
    ['single', 16600, 661375, 51050, 563200, 93000, 515950],
    ['mfj', 33200, 793650, 102100, 633600, 144700, 1031900],
    ['hoh', 24925, 661350, 68350, 598400, 93000, 515950],
    ['mfs', 16600, 396825, 51050, 316800, 72350, 515950],
  ] as const)('checks 2027 %s thresholds and continuous bands', (status, deduction, top, zero, middle, amt, phase) => {
    const f = usByYear[2027].federal
    expect(f.standardDeduction[status]).toBe(deduction)
    expect(f.ordinaryBrackets[status].map(b => b.rate)).toEqual([.1,.12,.22,.24,.32,.35,.37])
    expect(f.ordinaryBrackets[status][6].min).toBe(top)
    expect(f.ltcgBrackets[status].map(b => b.min)).toEqual([0, zero, middle])
    expect(f.amt.exemption[status]).toBe(amt)
    expect(f.amt.phaseoutThreshold[status]).toBe(phase)
    for (const table of [f.ordinaryBrackets[status], f.ltcgBrackets[status]])
      table.slice(1).forEach((b,i) => expect(b.min).toBe(table[i].max))
  })
  it('does not pull 2028 WA tax into either year', () => {
    expect(sourceById('us-wa-2028').effectiveFrom).toBe('2028-01-01')
    for (const rules of Object.values(usByYear))
      expect(stateTax(rules, 'WA', 'single', 2000000, 0).total).toBe(0)
    expect(Object.values(usByYear[2027].states).every(s => s.reviewStatus === 'pending_review')).toBe(true)
  })
})

describe('T-04 · contribution and withdrawal gates', () => {
  it('excludes unfunded plans entirely and permits an explicit savings deposit', () => {
    const change = { earnedIncome: 0, income: 0, hdhp: 'no' } as const
    const result = simulate(change)
    expect(result.ranking).toEqual([])
    for (const key of ['traditional401k','traditionalIra','roth','taxable','hsa']) {
      expect(result.annual[0]).not.toHaveProperty(key)
      expect(result.annual[0].taxes).not.toHaveProperty(key)
    }
    const savings = simulate({ ...change, funding: 'savings' })
    expect(savings.ranking).toEqual(['taxable'])
    expect(savings.annual[0].deposited).toBe(4400)
    expect(simulate({ earnedIncome: 0, income: 0 }).ranking).toEqual(['hsa'])
    expect(simulate({ ...change, accountMode: 'theoretical' }).ranking).toHaveLength(5)
  })
  it('separates plan access, deductible IRA and MAGI limits', () => {
    const without = simulate({ employerPlan: 'no', magi: 200000 })
    expect(without.ranking).not.toContain('traditional401k')
    expect(without.ranking).toContain('traditionalIra')
    expect(without.ranking).not.toContain('roth')
    const covered = simulate({ magi: 100000 })
    expect(covered.ranking).toContain('traditional401k')
    expect(covered.eligibility.traditionalIra.reason).toContain('可以供款')
    expect(covered.annual[0]).not.toHaveProperty('traditionalIra')
    expect(simulate({ magi: 160500 }).eligibility.roth.remaining).toBe(3750)
    expect(simulate({ magi: 160500, usedRoth: 500 }).ranking).not.toContain('roth')
    expect(simulate({ magi: 168000 }).ranking).not.toContain('roth')
    expect(projectAccounts(usByYear[2027], { ...plan, magi: 165500 }).eligibility.roth.remaining).toBe(3750)
  })
  it.each([
    [{ employerPlan: 'unknown' }, 'traditional401k'], [{ used401k: 23000 }, 'traditional401k'],
    [{ usedRoth: 4000 }, 'traditionalIra'], [{ usedIra: 7000 }, 'roth'],
    [{ hdhp: 'no' }, 'hsa'], [{ coveredMonths: 11 }, 'hsa'], [{ hsaEligible: 'unknown' }, 'hsa'],
    [{ usedHsa: 1 }, 'hsa'], [{ hsaUse: 'other' }, 'hsa'], [{ withdrawalAge: 55 }, 'traditionalIra'],
    [{ rothYears: 4 }, 'roth'], [{ magi: undefined }, 'roth'],
  ] as const)('omits disallowed or unknown %j', (patch, key) => {
    const result = simulate(patch)
    expect(result.ranking).not.toContain(key)
    expect(result.annual[0]).not.toHaveProperty(key)
  })
})
