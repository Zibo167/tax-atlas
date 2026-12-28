import { createContext } from 'react'

const formatter = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2,minimumFractionDigits:2})
export const money = (n:number, currency='¥') => currency + formatter.format(n)
export const pct = (n:number) => (n*100).toLocaleString('zh-CN',{maximumFractionDigits:3})+'%'
export const Currency = createContext('¥')
