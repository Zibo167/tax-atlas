// Local imports and session data are untrusted, even on the same origin.
export const maxImportBytes = 2 * 1024 * 1024
export const maxDraftBytes = 4 * 1024 * 1024
export function checkSize(text:string,limit=maxImportBytes) {
  if (text.length>limit || new TextEncoder().encode(text).length>limit)
    throw new Error('文件或草稿过大，限制为 '+limit/1024+' KiB。')
}

export function parseSafeJson(text:string,limit=maxImportBytes):unknown {
  checkSize(text,limit)
  let value:unknown
  try { value=JSON.parse(text) } catch { throw new Error('请使用有效的 JSON 文件或带 json 代码块的 Markdown') }
  let nodes=0
  function check(item:unknown,depth:number) {
    if (depth>24 || ++nodes>120000) throw new Error('数据层级或记录数量超限')
    if (typeof item==='number' && !Number.isFinite(item)) throw new Error('无效数值')
    if (typeof item==='string' && item.length>65536) throw new Error('文本字段过长')
    if (typeof item!=='object' || !item) return
    for (const [key,child] of Object.entries(item)) {
      if (key.length>256 || /(^|\.)(__proto__|constructor|prototype)(\.|$)/.test(key))
        throw new Error('数据含不安全字段，已拒绝读取')
      check(child,depth+1)
    }
  }
  check(value,0)
  return value
}

export async function readImport(file:File) {
  if (!/\.(json|md|markdown)$/i.test(file.name)) throw new Error('仅接受 JSON 或 Markdown 文件')
  if (file.size>maxImportBytes) throw new Error('单文件不得超过 2 MiB')
  const text=await file.text()
  checkSize(text)
  if (/\.json$/i.test(file.name) && !/^[\s\uFEFF]*[[{]/.test(text)) throw new Error('请使用有效的 JSON 文件')
  return text
}

// Machine-readable JSON backups retain types and exact values. These guards
// are for display and text/table output, not the backup payload.
export function safeCell(text:string) {
  return /^[\s\uFEFF]*[=+\-@＝＋－＠\t\r\n]/u.test(text) ? "'"+text : text
}

export function redact(text:string) {
  return text.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[邮箱已隐藏]')
    .replace(/(?:税号|身份证号?|纳税人识别号|税务识别号|SSN|TIN|EIN|ITIN)\s*[:：#]?\s*[A-Z0-9-]{5,}/gi,'[识别号已隐藏]')
    .replace(/\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}\b|[0-9]{11,19}X?/gi,'[号码已隐藏]')
}

export function markdownText(text:string) {
  return safeCell(redact(text)).replace(/[\r\n\t\u2028\u2029]/g,' ').replace(/[<>|*_[\]\\\x60]/g,'\\$&')
}
