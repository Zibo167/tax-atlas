import { parseSafeJson } from '../safeData'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { CnRules } from '../data'
import { scopeOf, scoped } from '../scope'
import { isOwnerInput, migrateOwnerInput, ownerExample } from '../engines/cnOwnerCompanyEngine'
import { applyRate, decimal, scaled } from '../engines/fen'
import { plannerKey } from './usePlannerDraft'
import { ownerSlot } from './ownerReport'

export default function OwnerTransfer({rules,year,revenue,costRate}:{
  rules:CnRules; year:number; revenue:number; costRate:number
}) {
  const [open,setOpen]=useState(false)
  const [error,setError]=useState('')
  const [params]=useSearchParams()
  const navigate=useNavigate()
  const sales=scaled(revenue.toFixed(2))
  const cost=sales===null?null:applyRate(sales,Number(costRate.toFixed(10)))
  function confirm() {
    if (sales===null || cost===null) return
    try {
      const key=plannerKey('cn-owner-company',rules)+':'+ownerSlot
      const current=sessionStorage.getItem(key)
      const prior=current===null?ownerExample:migrateOwnerInput(parseSafeJson(current))
      if (!isOwnerInput(prior)) throw new Error()
      const imported={...prior,year:String(year),revenue:decimal(sales),cost:decimal(cost),costW:'unknown',costE:'unknown'}
      sessionStorage.setItem(key,JSON.stringify(imported))
      navigate(scoped('/planners?tool=cn-owner-company',scopeOf('/planners',params)))
    } catch { setError('会话存储不可用或原草稿异常，未覆盖。请在目标工具手动核对。') }
  }
  return <section className="surface p-4">
    <button className="cta" aria-expanded={open} onClick={()=>setOpen(!open)}>转入老板与企业四方案模拟器</button>
    {open && <div className="mt-3">
      <h3>确认公司路径的迁移字段</h3>
      <p>所属年度 → {year} 年。全年不含税销售额 → 营业收入 {sales===null?'待核':decimal(sales)} 元。</p>
      <p>销售额 × 可凭票扣除的成本率 → 经营成本 {cost===null?'待核':decimal(cost)} 元，不含另列记账费与附加。</p>
      <p>仅覆盖这三项，经营成本中工资和单位缴费改为未确认。其他字段沿用目标草稿，首次为示例。已有外部年薪不会当作股东工资转入。</p>
      <button className="btn primary" disabled={sales===null || cost===null} onClick={confirm}>确认带入并核对</button>
      <button className="btn" onClick={()=>setOpen(false)}>取消</button>
      {error && <p role="alert">{error}</p>}
    </div>}
  </section>
}
