import { useCallback, useEffect, useState } from 'react'
import { STORAGE_KEY } from './App.jsx'
import { causeSummary, causeText, checkerStopped, resultText } from './apiChecks.js'

const WINDOW_DAYS = 7

function savedBase() {
  try { return (localStorage.getItem(STORAGE_KEY) || '').replace(/\/$/, '') } catch { return '' }
}

function timeText(iso) {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
}

function dayLabel(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

// Which part of the node's public API failed, as recorded on the node itself.
export default function ApiChecks() {
  const [base] = useState(savedBase)
  const [state, setState] = useState({ status: 'loading', report: null })

  const load = useCallback(async () => {
    setState(previous => ({ ...previous, status: 'loading' }))
    try {
      const response = await fetch(`${base}/node-healthz?view=api&days=${WINDOW_DAYS}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const body = await response.json()
      if (!body || !('api_checks' in body)) return setState({ status: 'old-helper', report: null })
      setState({ status: body.api_checks ? 'ok' : 'empty', report: body.api_checks })
    } catch {
      setState({ status: 'unavailable', report: null })
    }
  }, [base])

  useEffect(() => { if (base) load() }, [base, load])

  // Only for people who connected their own node on the Monitor page.
  if (!base) return null
  const { status, report } = state

  return (
    <section className="up-card">
      <div className="up-mine-head">
        <h2 className="up-title">Where it failed</h2>
        <button type="button" className="btn-refresh" onClick={load} disabled={status === 'loading'}>{status === 'loading' ? 'Loading…' : 'Refresh'}</button>
      </div>
      <p className="up-intro">Your node tests itself, Tailscale Funnel, its public address and notifications about every 20 seconds.</p>
      {status === 'unavailable' && <p className="up-note">Couldn't reach your node's monitor. Check that Tailscale is on, then refresh.</p>}
      {status === 'old-helper' && <p className="up-note">Your node's monitor needs an update to show this. See Setup Guide → Monitoring.</p>}
      {status === 'empty' && <p className="up-note">No checks recorded yet. Install apicheck.sh from Setup Guide → Monitoring.</p>}
      {report && <>
        {checkerStopped(report) && <p className="up-note up-bad">The checker stopped. Its last check was {timeText(report.latest_sample)}.</p>}
        <p className="up-intro">{report.notifications_since
          ? `Notifications checked since ${timeText(report.notifications_since)}.`
          : 'Notifications are not being checked yet. Update apicheck.sh on the node.'}</p>
        <table className="api-table">
          <thead><tr><th>Day (UTC)</th><th>Failed checks</th><th>Where</th></tr></thead>
          <tbody>
            {[...report.days].reverse().map(day => <tr key={day.date}>
              <td>{dayLabel(day.date)}</td>
              <td className={day.failed ? 'up-bad' : 'up-good'}>{day.failed} of {day.samples.toLocaleString()}</td>
              <td>{causeSummary(day.causes) || 'none'}</td>
            </tr>)}
          </tbody>
        </table>
        {report.events.length > 0 && <details>
          <summary>Recent failures ({report.events.length})</summary>
          <ul className="api-events">
            {report.events.map(event => <li key={`${event.start}-${event.cause}`}>
              <strong>{causeText(event.cause)}</strong>
              <span>{timeText(event.start)}{event.samples > 1 ? ` to ${timeText(event.end)}, ${event.samples} checks in a row` : ', 1 check'}</span><br />
              <span>{resultText(event.results)}</span>
            </li>)}
          </ul>
        </details>}
      </>}
    </section>
  )
}
