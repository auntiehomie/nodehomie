import { useCallback, useEffect, useState } from 'react'
import names from './peerNames.json'
import { monitoredPeer } from './monitoredPeer.js'
import { buildMeshMatrix } from './meshMatrix.js'
import { STORAGE_KEY, meshHeaders, readMeshAuth } from './App.jsx'
import './Mesh.css'

const AUTO_REFRESH_MS = 5 * 60 * 1000

function savedUrl() {
  try { return localStorage.getItem(STORAGE_KEY) || '' } catch { return '' }
}

const CELL_TEXT = { link: 'linked', 'one-way': 'only one side reports this link', none: 'no direct link', self: '', unknown: 'unknown, node not crawled' }

export default function Mesh() {
  const [url] = useState(savedUrl)
  const [state, setState] = useState({ status: url ? 'loading' : 'no-url', data: null, at: null })
  const [crawling, setCrawling] = useState(false)

  const crawl = useCallback(async () => {
    if (!url) return
    setCrawling(true)
    try {
      const base = url.replace(/\/$/, '')
      const response = await fetch(`${base}/v1/mesh?format=json&crawl=true&validators_only=false`, { cache: 'no-store', credentials: 'omit', headers: meshHeaders(readMeshAuth()) })
      if (response.status === 401) return setState(previous => ({ ...previous, status: 'unauthorized' }))
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json()
      if (!Array.isArray(data?.nodes)) throw new Error('unexpected response')
      setState({ status: 'ok', data, at: new Date() })
    } catch {
      setState(previous => ({ ...previous, status: previous.data ? 'stale' : 'unavailable' }))
    } finally {
      setCrawling(false)
    }
  }, [url])

  useEffect(() => {
    crawl()
    const timer = setInterval(crawl, AUTO_REFRESH_MS)
    return () => clearInterval(timer)
  }, [crawl])

  const matrix = buildMeshMatrix(state.data, { knownNames: names, localPeerId: monitoredPeer })

  return (
    <div className="app mesh-page">
      <header className="app-header">
        <h1>Mesh</h1>
        <p className="subtitle">Which validators link directly to which</p>
      </header>

      {state.status === 'no-url' && <p className="mesh-note">Connect your node on the Monitor tab first. This tab uses the same node URL.</p>}
      {state.status === 'unauthorized' && <p className="mesh-note">Your node wants its admin login for mesh data. Enter it under Mesh addresses on the Monitor tab, then come back.</p>}
      {state.status === 'unavailable' && <p className="mesh-note">The mesh crawl didn't answer. The node may be busy or restarting. Try Refresh in a minute.</p>}

      {matrix.nodes.length > 0 && <>
        <section className="mesh-card mesh-headline">
          <div><strong>{matrix.linkedPairs}</strong> of {matrix.pairs} possible direct links are up</div>
          {matrix.offline.length > 0 && <p className="mesh-offline">Couldn't crawl: {matrix.offline.join(', ')}. Counts below leave {matrix.offline.length === 1 ? 'it' : 'them'} out.</p>}
          <p>A green dot means the row validator has a direct link to the column one. A gap isn't a failure: messages still reach that validator by hopping through the others.</p>
        </section>

        <section className="mesh-card mesh-grid-card" aria-label="Connection matrix">
          <div className="mesh-scroll">
            <table className="mesh-grid">
              <thead>
                <tr>
                  <th className="mesh-corner" scope="col"><span>row → col</span></th>
                  {matrix.nodes.map(col => <th key={col.id} scope="col" className={col.id === monitoredPeer ? 'mesh-col mesh-you' : 'mesh-col'}><span>{col.short}</span></th>)}
                </tr>
              </thead>
              <tbody>
                {matrix.nodes.map(row => <tr key={row.id}>
                  <th scope="row" className={row.id === monitoredPeer ? 'mesh-row mesh-you' : 'mesh-row'}>{row.short}</th>
                  {matrix.nodes.map(col => {
                    const kind = matrix.cell(row, col)
                    return <td key={col.id} className={`mesh-cell mesh-${kind}`} title={`${row.short} → ${col.short}: ${CELL_TEXT[kind]}`} aria-label={`${row.short} to ${col.short}: ${CELL_TEXT[kind] || 'self'}`}><i /></td>
                  })}
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="mesh-legend">
            <span><i className="mesh-dot mesh-link" /> linked</span>
            <span><i className="mesh-dot mesh-one-way" /> only one side reports it</span>
            <span><i className="mesh-dot mesh-none" /> no direct link</span>
            <span><i className="mesh-dot mesh-unknown" /> not reachable to ask</span>
          </div>
        </section>

        <section className="mesh-card">
          <h2 className="mesh-title">Per validator</h2>
          <ul className="mesh-summary">
            {matrix.summaries.map(node => <li key={node.id} className={node.isLocal ? 'mesh-you' : ''}>
              <div className="mesh-summary-head">
                <strong>{node.name}{node.isLocal ? ' (you)' : ''}</strong>
                <span className={!node.crawled ? 'mesh-count mesh-bad' : node.count >= node.total - 2 ? 'mesh-count mesh-good' : 'mesh-count mesh-ok'}>
                  {node.crawled ? `${node.count} of ${node.total}` : node.reason}
                </span>
              </div>
              <p>{!node.crawled
                ? (node.count ? `Couldn't be crawled. ${node.count} of ${node.total} report a link to it.` : "Couldn't be crawled, and nobody reports a link to it.")
                : node.missing.length ? `No direct link to ${node.missing.join(', ')}` : 'Linked to everyone'}</p>
            </li>)}
          </ul>
        </section>
      </>}

      <div className="footer-row mesh-footer">
        <span className="last-updated">{state.at ? `Crawled ${state.at.toLocaleTimeString()}${state.status === 'stale' ? ' (last refresh failed)' : ''}` : crawling ? 'Crawling…' : ''}</span>
        {url && <button className="btn-refresh" onClick={crawl} disabled={crawling}>{crawling ? 'Crawling…' : 'Refresh'}</button>}
      </div>
    </div>
  )
}
