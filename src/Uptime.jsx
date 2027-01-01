import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { projectRecovery, recentBadDays, windowPercent } from './terminusUptime.js'
import { badgeImageUrl, badgeMarkdown, shareLink, uptimeShareText, uptimeShareUrl } from './share.js'
import ApiChecks from './ApiChecks.jsx'
import './Uptime.css'

const MINE_KEY = 'nodehomie_terminus_node'
const AUTO_REFRESH_MS = 2 * 60 * 1000
const SHOWN_DAYS = 30
const DEFAULT_NEEDS = 98

function savedMine() {
  try { return localStorage.getItem(MINE_KEY) || '' } catch { return '' }
}

function dayLabel(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function dayText(day) {
  return day.pct == null ? `${dayLabel(day.date)}: not checked` : `${dayLabel(day.date)}: ${day.pct}% of ${day.checks} checks working`
}

function scoreClass(pct, needs) {
  if (pct == null) return ''
  if (pct >= needs) return 'up-good'
  if (pct >= needs - 5) return 'up-ok'
  return 'up-bad'
}

function whenText(ms) {
  return new Date(ms).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function Cells({ node, selected, onSelect }) {
  const days = node.days.slice(-SHOWN_DAYS)
  return (
    <div className="up-cells" role="img" aria-label={`${node.name}: last ${days.length} days`}>
      {days.map(day => <button
        type="button"
        key={day.date}
        className={`up-cell ${day.level ? `up-${day.level}` : ''} ${selected === day.date ? 'up-selected' : ''}`}
        title={dayText(day)}
        aria-label={dayText(day)}
        onClick={() => onSelect(selected === day.date ? null : day.date)}
      />)}
    </div>
  )
}

function LiveLine({ live }) {
  if (!live) return null
  const bits = [live.phrase]
  if (live.version) bits.push(`v${live.version}`)
  if (live.newestBlockSecondsAgo != null) bits.push(`newest block ${live.newestBlockSecondsAgo} s ago`)
  if (live.blocksBehindBest) bits.push(`${live.blocksBehindBest} blocks behind`)
  const bad = live.answering === false || (live.chip && live.chip !== 'up')
  return <p className={bad ? 'up-live up-bad' : 'up-live'}>Right now: {bits.join(' · ')}</p>
}

function NodeRow({ node, isMine, needs }) {
  const [selected, setSelected] = useState(null)
  const day = selected && node.days.find(d => d.date === selected)
  return (
    <li className={isMine ? 'up-row up-mine-row' : 'up-row'}>
      <div className="up-row-head">
        <div>
          <strong>{node.name}{isMine ? ' (you)' : ''}</strong>
          <small>{node.label}</small>
        </div>
        <span className={`up-pct ${scoreClass(node.pct, node.needs ?? needs)}`}>{node.pct ?? '–'}%</span>
      </div>
      <Cells node={node} selected={selected} onSelect={setSelected} />
      {day && <p className="up-day-detail">{dayText(day)}</p>}
    </li>
  )
}

function ShareScore({ node, pct, needs }) {
  const [result, setResult] = useState(null)
  async function share() {
    const outcome = await shareLink({ text: uptimeShareText({ name: node.name, pct, needs }), url: uptimeShareUrl(node.name) })
    setResult(outcome)
    if (outcome === 'copied' || outcome === 'failed') setTimeout(() => setResult(null), 2500)
  }
  return (
    <button type="button" className="up-share" onClick={share}>
      {result === 'copied' ? 'Link copied' : result === 'failed' ? "Couldn't share" : 'Share this score'}
    </button>
  )
}

function Badge({ name }) {
  const [result, setResult] = useState(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(badgeMarkdown(name))
      setResult('copied')
    } catch {
      setResult('failed')
    }
    setTimeout(() => setResult(null), 2500)
  }
  return (
    <div className="up-badge">
      <h3>Badge for your README or site</h3>
      <img src={badgeImageUrl(name, '')} alt={`Hypersnap uptime badge for ${name}`} height="20" loading="lazy" />
      <p>It updates by itself and links to this page.</p>
      <button type="button" className="up-share" onClick={copy}>
        {result === 'copied' ? 'Badge code copied' : result === 'failed' ? "Couldn't copy" : 'Copy badge code'}
      </button>
    </div>
  )
}

function MyCard({ node, needs, checkedAt, shared }) {
  const target = node.needs ?? needs
  const pct = node.pct ?? windowPercent(node.days)
  const recovery = projectRecovery(node.days, target, checkedAt ?? Date.now())
  const bad = recentBadDays(node.days.slice(-14), 5)
  return (
    <section className="up-card up-mine">
      <div className="up-mine-head">
        <div>
          <h2>{node.name}</h2>
          <p className="up-state">{shared ? `Shared link · ${node.label}` : node.label}</p>
        </div>
        <div className="up-mine-score">
          <span className={`up-big ${scoreClass(pct, target)}`}>{pct == null ? '–' : `${Number(pct).toFixed(1)}%`}</span>
          <small>last 7 days · needs {target}%</small>
        </div>
      </div>
      <div className="up-meter" aria-hidden="true">
        <div className={`up-meter-fill ${scoreClass(pct, target)}`} style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} />
        <div className="up-meter-target" style={{ left: `${target}%` }} />
      </div>
      <LiveLine live={node.live} />
      {recovery && !recovery.met && <p className="up-eta">If every check passes from now on, you reach {target}% around <strong>{whenText(recovery.at)}</strong>.</p>}
      {recovery?.met && !node.trusted && <p className="up-eta">You're over {target}%. Terminus should mark you trusted at its next check.</p>}
      {bad.length > 0 && <div className="up-bad-days">
        <h3>Days with problems (last 2 weeks)</h3>
        <ul>{bad.map(day => <li key={day.date}><span>{dayLabel(day.date)}</span><span className={scoreClass(day.pct, target)}>{day.pct}%</span></li>)}</ul>
      </div>}
      <ShareScore node={node} pct={pct} needs={target} />
      <Badge name={node.name} />
    </section>
  )
}

export default function Uptime() {
  const [state, setState] = useState({ status: 'loading', data: null, at: null })
  const [loading, setLoading] = useState(false)
  const [mine, setMine] = useState(savedMine)
  const [searchParams, setSearchParams] = useSearchParams()
  const sharedName = searchParams.get('node')?.slice(0, 80) || ''

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/terminus', { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json()
      if (!Array.isArray(data?.nodes)) throw new Error('unexpected response')
      setState({ status: 'ok', data, at: new Date() })
    } catch {
      setState(previous => ({ ...previous, status: previous.data ? 'stale' : 'unavailable' }))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const timer = setInterval(load, AUTO_REFRESH_MS)
    return () => clearInterval(timer)
  }, [load])

  function chooseMine(name) {
    if (sharedName) setSearchParams({}, { replace: true })
    setMine(name)
    try { localStorage.setItem(MINE_KEY, name) } catch { /* Choice lasts for this visit only. */ }
  }

  const nodes = state.data?.nodes ?? []
  const needs = Number(/([\d.]+)% of its checks/.exec(state.data?.intro ?? '')?.[1]) || DEFAULT_NEEDS
  // A shared link (/uptime?node=name) shows that node up close without changing the visitor's own pick.
  const sharedNode = sharedName ? nodes.find(node => node.name === sharedName) : undefined
  const myNode = nodes.find(node => node.name === mine)
  const focusNode = sharedNode ?? myNode
  const ordered = focusNode ? [focusNode, ...nodes.filter(node => node !== focusNode)] : nodes

  return (
    <div className="app uptime-page">
      <header className="app-header">
        <h1>Uptime</h1>
        <p className="subtitle">Public node checks from the Terminus status page</p>
      </header>

      {state.status === 'loading' && !state.data && <p className="up-note">Loading Terminus checks…</p>}
      {state.status === 'unavailable' && <p className="up-note">The Terminus status page didn't answer. Try Refresh in a minute.</p>}

      {focusNode && <MyCard node={focusNode} needs={needs} checkedAt={state.data.checkedAt} shared={focusNode === sharedNode && sharedName !== mine} />}
      {state.data && sharedName && !sharedNode && <p className="up-note">“{sharedName}” from the shared link isn't listed on Terminus right now.</p>}
      {state.data && !mine && <p className="up-note">Run one of these nodes? Pick yours below to see its score up close.</p>}
      {state.data && mine && !myNode && <p className="up-note">“{mine}” isn't listed on Terminus. Pick your node below.</p>}

      <ApiChecks />

      {nodes.length > 0 && <section className="up-card">
        <h2 className="up-title">Public nodes</h2>
        {state.data.intro && <p className="up-intro">{state.data.intro}</p>}
        <ul className="up-list">
          {ordered.map(node => <NodeRow key={node.name} node={node} isMine={node.name === mine} needs={needs} />)}
        </ul>
        <div className="up-legend">
          <span><i className="up-cell up-full" /> all good</span>
          <span><i className="up-cell up-some" /> a few problems</span>
          <span><i className="up-cell up-low" /> many problems</span>
          <span><i className="up-cell" /> not checked</span>
        </div>
        <p className="up-intro">Squares are UTC days, newest on the right. Tap one for its numbers.</p>
        <label className="up-pick">Your node
          <select value={mine} onChange={event => chooseMine(event.target.value)}>
            {!mine && <option value="" disabled>Choose a node</option>}
            {nodes.map(node => <option key={node.name} value={node.name}>{node.name}</option>)}
            {mine && !myNode && <option value={mine}>{mine}</option>}
          </select>
        </label>
      </section>}

      <div className="footer-row">
        <span className="last-updated">
          {state.at ? `Updated ${state.at.toLocaleTimeString()}${state.status === 'stale' || state.data?.stale ? ' (last refresh failed)' : ''}` : ''}
          {' · '}<a href="https://status.onterminus.com/" target="_blank" rel="noreferrer">status.onterminus.com</a>
        </span>
        <button className="btn-refresh" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
    </div>
  )
}
