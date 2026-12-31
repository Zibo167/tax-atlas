import { radarPolicies, draftLabel } from './engines/ruleResolver'
import { ArrowRight, Building2, UsersRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { ownerTool } from './audienceCatalog'
import { audienceTopics, type Audience } from './audienceTopics'
import { buildAudienceCatalog, taskHref } from './audienceCatalog'
import { daysLeft, useData } from './data'
import { Rich, SearchBox } from './Search'
import { discoveryPath, scopeLabels, scoped } from './scope'

const zones = {
  personal: {
    Icon: UsersRound, subtitle: '算工资与年终奖，查投资、家庭扣除和境外收入',
    tasks: [
      ['工资与年终奖','/planners?tool=cn-salary-bonus'], ['夫妻扣除分配','/planners?tool=cn-couple'],
      ['投资测算','/planners?tool=us-invest-tax'], ['个人自查','/compliance'],
    ],
    more: [['老板与企业',ownerTool.href], ['经营身份选择','/planners?tool=cn-entity-switch'], ['年度汇算','/library?entry=cn-prac-iit-annual-filing']],
    policies: ['exp-cn-bonus', 'exp-cn-equity', 'exp-cn-indbiz', 'exp-cn-hainan-15'],
  },
  business: {
    Icon: Building2, subtitle: '查增值税和税会差异，比较经营主体与分红方案',
    tasks: [
      ['经营身份选择','/planners?tool=cn-entity-switch'], ['老板与企业',ownerTool.href], ['税会差异','/library?mode=stream&topic=B6'],
      ['增值税','/library?entry=cn-vat-2026-core'], ['企业自查','/compliance'],
    ],
    more: [['增值税速查表','/library?entry=cn-vat-2026-core#rates'], ['股东分红','/library?q=股东分红']],
    policies: ['exp-cn-smallvat', 'exp-cn-slpe', 'exp-cn-indbiz', 'exp-cn-equity'],
  },
}

function Tasks({scope, compact=false}: {scope: Audience; compact?: boolean}) {
  const {tasks,more} = zones[scope]
  return <>
    <div className="task-links">
      {(compact ? tasks : [...tasks, ...more]).map(([name, url]) =>
        <Link key={url} to={scoped(url, scope)}>{name}</Link>)}
    </div>
  </>
}

export function Entrances() {
  const [params]=useSearchParams()
  return <section className="entrances" aria-label="财税专区">
    {(['personal', 'business'] as const).map(scope => {
      const {Icon, subtitle} = zones[scope]
      return <article key={scope} className="surface zone-card">
        <h2><Link to={discoveryPath('/'+scope,params)}><Icon size={23}/>{scopeLabels[scope]}<ArrowRight size={20}/></Link></h2>
        <p>{subtitle}</p>
        <Tasks scope={scope} compact/>
      </article>
    })}
  </section>
}

const perspectives = [
  ['经营身份选择','cn-ind-startup-lifecycle','比较到手收入与承担的责任','比较主体成本、利润留存和申报义务'],
  ['股权激励','cn-iit-bonus-equity','确认所得时点与缴税资金','核对授予条件、备案和代扣安排'],
  ['股东分红','cn-iit-dividend-capital','估算股息红利税后实收','核对可分配利润与扣缴责任'],
  ['公司购车','cn-iit-company-car-house-planning','确认车辆归属和个人使用影响','留存业务用途、发票和资产记录'],
  ['个人经营','cn-iit-individual-biz','核算经营所得、扣除与汇算','核查交易实质、凭证与用工关系'],
]

export default function Zone({scope}: {scope: Audience}) {
  const {entries, cn} = useData()
  const {subtitle, policies} = zones[scope]
  const items = buildAudienceCatalog(entries)
  const link = (href: string) => scoped(href, scope)
  return <div className="zone-page">
    <section className="zone-top">
      <div>
        <div className="eyebrow">{scope === 'personal' ? 'Personal & Family' : 'Business'}</div>
        <h1>{scopeLabels[scope]}</h1><p>{subtitle}</p>
        <SearchBox/>
      </div>
      <section className="surface zone-card">
        <h2>常用任务</h2>
        <Tasks scope={scope}/>
        <div className="zone-more">
          <Link to={link('/compare')}>跨境财税 →</Link>
          <Link to={link('/library?mode=stream')}>知识与法规 →</Link>
          <Link to={link('/library?mode=tables')}>速查表总汇 →</Link>
        </div>
      </section>
    </section>
    <div className="section-title"><h2>按主题查阅</h2><span>Topics</span><i/></div>
    <section className="topic-grid" aria-label="专区主题目录">
      {audienceTopics.filter(t => t.audience === scope).map(({code, name, summary, tasks}) => {
        const related = items.filter(i => i.topics.includes(code))
        const articles = related.filter(i => i.kind === 'entries')
        const table = related.find(i => i.kind === 'tables')
        const example = entries.find(e => e.workedCases?.length && articles.some(i => i.id === e.id))
        const source = related.find(i => i.kind === 'sources')
        if (!articles.length) return null
        return <article className="surface topic" key={code}>
          <h3><Link to={link('/library?mode=stream&topic=' + code)}><span>{code}</span>{name} <small>{articles.length} 篇 →</small></Link></h3>
          <p>{code === 'P6' || code === 'B11' ? '相关专题 · ' : ''}{summary}</p>
          {tasks.map(task => {
            const url = taskHref(items, task)
            const item = items.find(i => i.kind === task.kind && i.id === task.id)
            return item && url && <Link key={url} className="topic-task" to={link(url)}><Rich value={item.title}/></Link>
          })}
          <div className="zone-more">
            {source && <Link to={link('/studio?tab=sources&source=' + source.id)}>法规</Link>}
            <Link to={link(articles[0].href)}>解读</Link>
            {example && <Link to={link('/library?entry=' + example.id + '#cases')}>案例</Link>}
            {table && <Link to={link(table.href)}>速查</Link>}
          </div>
        </article>
      })}
    </section>
    <div className="section-title"><h2>同一专题，两种视角</h2><i/></div>
    <section className="surface dual-topics">
      {perspectives.map(([name, id, personal, business]) => <div key={id}>
        <Link to={link('/library?entry=' + id)}>{name} →</Link>
        <p><strong>个人关心什么</strong>{personal}</p><p><strong>企业需要处理什么</strong>{business}</p>
      </div>)}
    </section>
    <div className="section-title"><h2>政策时效提醒</h2><i/><Link to={link('/studio?tab=changelog')}>更新日志 →</Link></div>
    <div className="surface policy-dates">
      {radarPolicies(cn).filter(p => policies.includes(p.id)).map(p =>
        <Link key={p.id} to={link('/studio?tab=expiry')}>{p.title}<strong>{cn.simulationMode === 'assume_extension' && draftLabel + ' · '}{p.effectiveTo} {daysLeft(p.effectiveTo) < 0 ? '已到期' : '到期'}</strong></Link>)}
    </div>
  </div>
}
