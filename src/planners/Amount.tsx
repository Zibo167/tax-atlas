import { useId } from 'react'

// Keep the editable string intact. Native number inputs discard malformed pasted text.
export function Amount({ label, raw, error, change, sliderMax, step }: {
  label: string; raw: string | number; error?: string; change: (value: string) => void
  sliderMax?: number; step?: number
}) {
  const id = useId()
  return <div className="numeric">
    <label className="tool-field">{label}
      <span className="numeric-box">
        <input type="text" inputMode="decimal" value={raw} onChange={e => change(e.target.value)}
          aria-invalid={!!error} aria-describedby={error ? id : undefined}
          role={step ? 'spinbutton' : undefined} aria-valuemin={step ? 0 : undefined}
          aria-valuenow={step && !error ? Number(raw) : undefined}
          aria-valuetext={step && error ? String(raw) || '待填写' : undefined}
          onKeyDown={e => {
            if (!step || error || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
            e.preventDefault()
            const next = Number(raw) + (e.key === 'ArrowUp' ? step : -step)
            if (next >= 0) change(next.toFixed(2))
          }}/>
        <span>元</span>
      </span>
    </label>
    {error && <div id={id} className="amount-error" role="alert">{error}</div>}
    {!error && sliderMax !== undefined && <input type="range" className="w-full" aria-label={label+'滑块'}
      min={0} max={sliderMax} step={0.01} value={Number(raw)} onChange={e => change(e.target.value)}/>}
  </div>
}
