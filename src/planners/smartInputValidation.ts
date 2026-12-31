import { houseFacts } from '../engines/cnHouseLifecycle'
import { actualDefaults, type SmartDiagnosticInput as Input } from '../engines/cnSmartDiagnosticEngine'
import { transactions } from '../engines/cnVat'
import { housingLabels } from './smartReport'
import { smartPresets } from './smartPresets'

// Reject incomplete or malformed session data before running the family allocation calculation.
export function isInput(value: unknown): value is Input {
  if (!value || typeof value !== 'object') return false
  const v = value as Input
  const sample = { ...houseFacts, ...actualDefaults, ...smartPresets[0].input, transaction: 'ordinary_taxable_goods', housingFundBaseMonthly: 0, annualPrivateCarLease: 0, personalHouseDeedRate: 0 }
  const optional = [...Object.keys(houseFacts), ...Object.keys(actualDefaults), 'infantsCount', 'annualSoleMaintenance', 'onlyResidence', 'transaction',
    'housingFundBaseMonthly', 'annualPrivateCarLease', 'personalHouseDeedRate']
  return Object.keys(v).every(key => Object.hasOwn(sample, key)) && Object.entries(sample).every(([key, example]) => {
    const field = v[key as keyof Input]
    if (field === undefined) return optional.includes(key)
    if (typeof field !== typeof example) return false
    return typeof field !== 'number' || (field >= (key === 'houseAppreciationRate' ? -1 : 0) && field <= Number.MAX_SAFE_INTEGER)
  }) && Number.isInteger(v.childrenCount) && v.childrenCount <= 4
    && Number.isInteger(v.infantsCount ?? 0) && (v.infantsCount ?? 0) <= v.childrenCount
    && Object.hasOwn(housingLabels, v.housingMode) && ['tier1', 'tier2', 'tier3'].includes(v.cityTier)
    && ['none', 'onlyChild', 'shared'].includes(v.elderlyMode)
    && ['none', 'degree', 'cert'].includes(v.continuingEduMode)
    && ['personal', 'privateCarForBusiness', 'companyCar'].includes(v.carStrategy)
    && (v.transaction === undefined || Object.hasOwn(transactions, v.transaction))
}
