import { useState } from 'react'
import { activityRows, logSummary, peerReport, reasonSummary } from './peerActivity.js'

const WINDOWS = [1, 6, 24, 72, 168]

function when(time) {
  return time ? new Date(time).toLocaleString() : null
}

export default function PeerActivity({ base, names, meshPeers, expected }) {
  const [hours, setHours] = useState(24)
  const [validatorsOnly, setValidatorsOnly] = useState(true)
  const [report, setReport] = useState(null)
  const [status, setStatus] = useState('idle')
  const [feedback, setFeedback] = useState('')

  async function load(windowHours = hours) {
    if (!base) return
    setStatus('loading')
    try {
      const response = await fetch(`${base}/node-healthz?view=peers&hours=${windowHours}`, { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const body = await response.json()
      if (!body || !('peer_activity' in body)) throw new Error('old helper')
      setReport(body.peer_activity)
      setStatus(body.peer_activity ? 'ok' : 'empty')
    } catch {
      setReport(null)
      setStatus('unavailable')
    }
  }

  async function copy(row) {
    try {
      await navigator.clipboard.writeText(peerReport(row, report.window_hours))
      setFeedback(`Copied ${row.name ?? 'peer'} report`)
    } catch {
      setFeedback('Clipboard unavailable. Select the text to copy it.')
    }
  }

  const rows = activityRows(report, { names, meshPeers, expected, validatorsOnly })

  return (
    <details className="host-health peer-activity" onToggle={event => { if (event.target.open && status === 'idle') load() }}>
      <summary>Peer activity (recorded on the node)</summary>
      <p>Joins and drops come from the node's peer list, sampled every 30 seconds by the host helper. Closed, denied, limit and duplicate reasons appear only when the node already logs those lines at its current log level.</p>
      <div className="peer-activity-controls">
        <label>Window{' '}
          <select value={hours} onChange={event => { const value = Number(event.target.value); setHours(value); load(value) }}>
            {WINDOWS.map(value => <option key={value} value={value}>{value < 24 ? `${value}h` : `${value / 24}d`}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={validatorsOnly} onChange={event => setValidatorsOnly(event.target.checked)} /> Validators only</label>
        <button onClick={() => load()} disabled={status === 'loading'}>{status === 'loading' ? 'Loading…' : '↻'}</button>
      </div>
      <span role="status">{feedback}</span>
      {status === 'unavailable' && <p>Peer history unavailable. Update the host helper under Setup Guide → Monitoring (it needs the new peers.py).</p>}
      {status === 'empty' && <p>The helper has not recorded any peer activity yet. Check back in a minute.</p>}
      {status === 'ok' && <>
        <p>{rows.length} {validatorsOnly ? 'validator ' : ''}peers · recording since {when(report.recording_since) ?? 'now'}</p>
        <ul className="peer-list">
          {rows.map(row => (
            <li className="peer-row" key={row.peer_id}>
              <strong>{row.name ?? 'Unidentified peer'}{row.validator ? ' · validator' : ''}</strong>
              <span className="peer-meta">
                <span className={row.connected ? 'peer-source' : 'peer-source peer-down'}>
                  {row.connected ? 'connected' : 'not connected'}{row.since ? ` since ${when(row.since)}` : ''}
                </span>
                <span>{row.joins} joins · {row.drops} drops</span>
                {row.uptime_percent != null && <span>{row.uptime_percent}% in peer list</span>}
              </span>
              {logSummary(row.log_counts) && <p>Logs: {logSummary(row.log_counts)}</p>}
              {reasonSummary(row.reasons) && <p>Reasons: {reasonSummary(row.reasons)}</p>}
              <details>
                <summary>Events ({row.events.length})</summary>
                <code style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{row.peer_id}</code>
                {row.events.length ? <ol>{row.events.map((event, index) => <li key={index}>
                  <time dateTime={event.time}>{when(event.time)}</time> · {event.label}{event.detail ? ` · ${event.detail}` : ''}
                </li>)}</ol> : <p>No events in this window. The peer was steady the whole time.</p>}
                <button onClick={() => copy(row)}>Copy this peer's report</button>
              </details>
            </li>
          ))}
        </ul>
        {rows.length === 0 && <p>No {validatorsOnly ? 'validator ' : ''}peers recorded in this window.</p>}
      </>}
    </details>
  )
}
