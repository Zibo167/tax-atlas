// All cash flows use integer fen. Round at the individual tax or contribution,
// never at a threshold. Half a fen rounds away from zero.
export function scaled(raw: string, places = 2): bigint | null {
  const match = /^(-?)(\d{1,16})(?:\.(\d+))?$/.exec(raw.trim())
  if (!match || (match[3]?.length ?? 0) > places) return null
  return BigInt(match[1] + match[2] + (match[3] ?? '').padEnd(places,'0'))
}

export function divide(n: bigint, d: bigint): bigint {
  if (d <= 0n) throw new RangeError('分母必须大于零')
  return n < 0n ? -divide(-n,d) : (n + d / 2n) / d
}

export function yuan(amount: number) {
  const value = scaled(String(amount))
  if (value === null) throw new RangeError('金额须精确到分')
  return value
}

export function applyRate(amount: bigint, rate: number) {
  const factor = scaled(String(rate), 10)
  if (factor === null) throw new RangeError('请复核比例精度')
  return divide(amount * factor, 10_000_000_000n)
}

export function decimal(value: bigint, group = false) {
  const n = value < 0n ? -value : value
  const units = n / 100n
  return (value < 0n ? '-' : '') + (group ? units.toLocaleString('en-US') : units.toString()) +
    '.' + String(n % 100n).padStart(2,'0')
}
