// Shared statutory and cash ceilings. Amounts are integer fen.
// Article 225 tests both reserves after the Article 210 appropriation.
export function distributionRestriction(reduction:string, capital:bigint|null, reserves:bigint|null) {
  if (reduction==='none') return 'none'
  if (reduction!=='applies' || capital===null || reserves===null) return 'unknown'
  return reserves*2n<capital ? 'blocked' : 'released'
}

export function distributionCeiling(restriction:ReturnType<typeof distributionRestriction>,
  distributable:bigint|null,cash:bigint|null,cap:bigint|null,unknown=false) {
  if (restriction==='blocked') return 0n
  if (restriction==='unknown' || distributable===null || cash===null || unknown) return null
  const available=cash>0n ? cash : 0n
  const limit=available<distributable ? available : distributable
  return cap!==null && cap<limit ? cap : limit
}
