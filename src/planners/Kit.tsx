import { useContext, useState, type ReactNode } from 'react'
import { ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { SimulationNotice } from './usePlannerDraft'
import { Currency, money } from './format'
type Rows = [string,ReactNode][]

export function Planner({presets,inputs,metrics,basis,warning,children}:{
  presets: ReactNode,inputs: ReactNode,metrics:Rows,basis: ReactNode,warning: ReactNode,children:ReactNode
}) {
  const notice = useContext(SimulationNotice)
  return <>
    <div className="presets flex flex-wrap items-center gap-2"><span>典型场景</span>{presets}</div>
    <div className="tool-layout">
      <section className="surface tool-inputs">
        <h3 className="flex items-center gap-2"><SlidersHorizontal size={17}/> 测算参数</h3>
        {inputs}
      </section>
      <section className="tool-results">
        {notice && <strong className="rule-alert">{notice}</strong>}
        {metrics.length > 0 && <dl className="metrics surface" aria-live="polite">
          {metrics.map(([label,value],i)=><div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        {children}
      </section>
    </div>
    <aside className="surface tool-compliance">
      <h3 className="flex items-center gap-2"><ShieldCheck size={19}/> 合规防坑盾与法条依据</h3>
      {notice && <strong>{notice}</strong>}
      <div>{basis}</div><div className="redline">{warning}</div>
    </aside>
  </>
}

type Numeric = {label:string,value:number,onChange:(n:number)=>void,min?:number,max?:number,step?:number,unit?:string,slider?:boolean}
export function Num({label,value,onChange,min=0,max,step,unit='',slider}: Numeric) {
  const [raw,setRaw] = useState<string>()
  const number = (s:string) => {
    const v = Math.min(max ?? Number.MAX_SAFE_INTEGER,Math.max(min,Number(s)))
    return step === 1 ? Math.round(v) : v
  }
  return <div className="numeric">
    <label className="tool-field">{label}
      <span className="numeric-box">
        <input type="number" min={min} max={max} step={step ?? 'any'}
          value={raw !== undefined && number(raw) === value ? raw : value}
          onChange={e=>{const s=e.target.value; setRaw(s); onChange(number(s))}}
          onBlur={()=>setRaw(undefined)}/>
        {unit && <span>{unit}</span>}
      </span>
    </label>
    {slider && max !== undefined && <input aria-label={label+'滑块'} className="w-full" type="range" min={min} max={max} value={value} step={step ?? 1} onChange={e=>onChange(Number(e.target.value))}/>}
  </div>
}
export function Choice({label,value,options,onChange}:{label:string,value:string,options:Record<string,string>,onChange:(s:string)=>void}) {
  return <label className="tool-field">{label}<select value={value} onChange={e=>onChange(e.target.value)}>{Object.entries(options).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
}
export function Check({label,checked,onChange}:{label:string,checked:boolean,onChange:(b:boolean)=>void}){
  return <label className="tool-check"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/>{label}</label>
}
export function Details({rows}:{rows:Rows}){
  return <dl className="surface tool-details">{rows.map(([key,val],i)=><div key={i}><dt>{key}</dt><dd>{val}</dd></div>)}</dl>
}

const short = (v:number) => new Intl.NumberFormat('zh-CN',{notation:'compact', maximumFractionDigits:1}).format(v)
const colors = ['var(--brand)','var(--green)','var(--gold)','var(--violet)','var(--red)']
export function Chart({title,data,x,series,kind='line',marker}:{ title:string,data:object[],x:string,series:Record<string,string>,kind?:'line'|'bar',marker?:{x:number,label:string}}) {
  const currency = useContext(Currency)
  const numeric = kind==='line' && data.length>0 && typeof Reflect.get(data[0],x)==='number'
  const axis = {tickLine:false,axisLine:false,tick:{fill:'var(--muted)',fontSize:11},tickMargin:10}
  const Container = kind==='bar'?BarChart:LineChart
  return <section className="surface tool-chart">
    <h3>{title}</h3>
    <div style={{height:300}}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{width:420,height:300}}>
        <Container data={data} margin={{left:0,right:20,top:marker?28:12,bottom:2}}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 4" vertical={false}/>
          <XAxis {...axis} dataKey={x} type={numeric?'number':'category'} domain={numeric?['dataMin','dataMax']:undefined} tickFormatter={numeric?short:undefined} minTickGap={14}/>
          <YAxis {...axis} tickFormatter={short} width={62}/>
          <Tooltip cursor={kind==='bar'?{fill:'var(--soft)'}:{stroke:'var(--muted)'}}
            contentStyle={{background:'var(--card)',borderColor:'var(--line)',borderRadius:8,fontSize:13}}
            formatter={val=>money(Number(val),currency)} labelFormatter={v=>numeric?money(Number(v),currency):String(v)}/>
          <Legend wrapperStyle={{fontSize:12,paddingTop:14}} iconType="circle" iconSize={8}/>
          {marker && <ReferenceLine x={marker.x} stroke="var(--amber)" strokeDasharray="4 4" label={{value:marker.label,position:'top',fontSize:11,fill:'var(--amber)'}}/>}
          {Object.entries(series).map(([k,name],i)=>{
            const color=colors[i%colors.length]
            return kind==='line'
              ? <Line key={k} dataKey={k} name={name} type="linear" dot={false} strokeWidth={2.3} stroke={color} isAnimationActive={false}/>
              : <Bar key={k} dataKey={k} name={name} fill={color} maxBarSize={52} radius={[4,4,0,0]} isAnimationActive={false}/>
          })}
        </Container>
      </ResponsiveContainer>
    </div>
  </section>
}
