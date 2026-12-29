import type { CnRules } from './data'

export function VatReferences({ rules, charges = false }: { rules: CnRules, charges?: boolean }) {
  const vat = rules.smallScaleVat
  const link = (url: string, title: string) =>
    <a className="underline" href={url} target="_blank" rel="noreferrer">{title}</a>
  return <>
    {link(vat.vatLawUrl, '《增值税法》第二十三条、第三十八条')} ·
    {link(vat.transitionUrl, '财政部 税务总局公告2026年第10号第一条、第三条第（三）项第6点、第六条')} ·
    {link(vat.administrationUrl, '税务总局公告2026年第4号第一、二条')}
    <br/>历史所属期　{link(vat.historical.initialUrl, '财政部 税务总局公告2023年第1号')}、
    {link(vat.historical.extensionUrl, '2023年第19号第一至三条')}、
    {link(vat.historical.quarterlyUrl, '国家税务总局公告2023年第1号第一条')}
    {charges && <><br/>附加税费　{link(vat.cityTaxUrl, '城建税法第四条')} ·
      {link(vat.educationUrl, '财税〔2016〕12号第一条')} ·
      {link(vat.reliefUrl, '财政部 税务总局公告2023年第12号第二、四条')}</>}
  </>
}
