// Scenario assumptions from SMART_PLANNER_SPEC that are absent from the 2026 JSON.
// Rules supplied by the dataset or Policy Studio take precedence over these values.
export const smartDefaults = {
  lowIncomeMax: 150_000,
  middleIncomeMax: 400_000,
  highIncomeMax: 1_000_000,
  housingFundBaseMonthlyMax: 35_000,
  housingFundMinRate: 0.05,
  personalHouseMinDeedRate: 0.01,
  personalHouseMaxDeedRate: 0.02,
  landValueTaxBrackets: [
    { min: 0, max: 0.5, rate: 0.3 },
    { min: 0.5, max: 1, rate: 0.4 },
    { min: 1, max: 2, rate: 0.5 },
    { min: 2, max: null, rate: 0.6 },
  ],
}
