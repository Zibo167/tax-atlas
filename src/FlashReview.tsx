import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Lightbulb, ShieldAlert, Shuffle, X } from 'lucide-react'
import { Badge, Overlay, Rich } from './Search'
import { reviewCards, type ReviewGroup } from './reviewCards'
import type { Entry } from './studioModel'
import './flashReview.css'

const groups = [
  ['', '全部'], ['T1', '中国税法'], ['ACC', '中国会计'], ['US', '美国'], ['T4', '欧洲跨境'],
] as const

type ReviewProps = {
  entries: Entry[]
  close: () => void
  onRead: (entry: Entry) => void
}

export default function FlashReview({ entries, close, onRead }: ReviewProps) {
  const [group, setGroup] = useState<ReviewGroup>('')
  const [index, setIndex] = useState(0)
  const panel = useRef<HTMLElement>(null)
  const cards = useMemo(() => reviewCards(entries, group), [entries, group])
  const count = cards.length
  // A Studio edit in another tab can shorten the deck during a review.
  const position = count ? index % count : 0
  const card = cards[position]
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0
  }, [card])
  const step = useCallback((offset: number) => {
    if (count > 1) setIndex(i => (i + count + offset) % count)
  }, [count])

  useEffect(() => {
    function navigate(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [step])

  return <Overlay title="坑点速刷" close={close}>
    <div className="flash-review">
      <header>
        <h2>坑点速刷</h2>
        <button className="icon-btn" aria-label="关闭速刷" onClick={close}><X size={19} /></button>
      </header>
      <div className="review-filters" role="group" aria-label="速刷范围">
        {groups.map(([id, label]) => <button key={id} aria-pressed={group === id} onClick={() => {
          setGroup(id)
          setIndex(0)
        }}>{label}</button>)}
      </div>
      {card ? <>
        <section className="review-card" ref={panel} tabIndex={0} aria-live="polite" aria-atomic="true">
          <div className="review-meta">
            <h3 className={card.redline ? 'review-redline' : ''}>
              {card.redline ? <ShieldAlert size={18} /> : <Lightbulb size={18} />}
              <span><Rich value={card.label} /></span>
            </h3>
            <span className="review-count">{position + 1} / {count}</span>
          </div>
          <p><Rich value={card.body} /></p>
          <div className="review-source">
            <Badge e={card.entry} />
            <span><Rich value={card.entry.title} /></span>
          </div>
        </section>
        <footer>
          <button className="btn" disabled={count < 2} aria-keyshortcuts="ArrowLeft" onClick={() => step(-1)}>
            <ArrowLeft size={16} />上一条
          </button>
          <button className="btn" disabled={count < 2} aria-keyshortcuts="ArrowRight" onClick={() => step(1)}>
            下一条<ArrowRight size={16} />
          </button>
          <button className="btn" disabled={count < 2} onClick={() => step(1 + Math.floor(Math.random() * (count - 1)))}>
            <Shuffle size={16} />随机一条
          </button>
          <button className="btn primary" onClick={() => { close(); onRead(card.entry) }}>
            <BookOpen size={16} />前往原词条深入阅读
          </button>
        </footer>
      </> : <p className="empty" role="status">该范围暂无速刷内容</p>}
    </div>
  </Overlay>
}
