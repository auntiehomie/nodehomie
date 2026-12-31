import { PeerIdentity, ValidatorEvidence } from './ValidatorEvidence'
import { consensusId, meshReachable, parseRoster, rosterRows } from './validatorRoster.js'
import names from './peerNames.json'
import { monitoredPeer } from './monitoredPeer.js'
import IncidentTimeline from './IncidentTimeline'
import PeerActivity from './PeerActivity'
import { MeshAddresses } from './MeshAddresses'
import { buildAddressBook } from './meshAddresses.js'
import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { nodeStatusShareText, shareLink } from './share.js'
import { SITE_URL } from '../lib/pages.js'
import {
  EXPECTED_SHARDS,
  appendStorageSample,
  calculateStorageRunway,
  classifyShard,
  nodeDatabaseSize,
  nodeMessageCount,
  protocolUpgradeStatus,
  sampleMessageActivity,
  shardDelaySeconds,
  shardHeight,
  shardId,
  shardMempoolSize,
  summarizePeerStability,
  summarizeShards,
} from './health.js'
import './App.css'
import './Demo.css'

export const STORAGE_KEY = 'nodehomie_url'
const STORAGE_HISTORY_PREFIX = 'nodehomie_storage_history:'
const MESH_AUTH_KEY = 'nodehomie_mesh_auth'
const CRAWL_INTERVAL_MS = 5 * 60 * 1000

export function readMeshAuth() {
  try { return sessionStorage.getItem(MESH_AUTH_KEY) || '' } catch { return '' }
}

export function meshHeaders(token) {
  return token ? { Authorization: 'Basic ' + token } : {}
}

function formatSpeed(bps) {
  if (bps === undefined || bps === null) return '—'
  if (bps < 1) return '<1 blk/s'
  if (bps < 1000) return `~${Math.round(bps)} blk/s`
  return `~${(bps / 1000).toFixed(1)}k blk/s`
}

function formatDelay(seconds) {
  if (!Number.isFinite(seconds)) return 'Unavailable'
  if (seconds < 60) return `${Math.round(seconds)}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
  return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m`
}

function formatMessageRate(perSecond) {
  if (perSecond === undefined || perSecond === null) return 'Measuring…'
  if (perSecond === 0) return '0 msg/s'
  if (perSecond < 0.1) return '<0.1 msg/s'
  if (perSecond < 100) return `${perSecond.toFixed(1)} msg/s`
  return `${Math.round(perSecond).toLocaleString()} msg/s`
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return 'Unavailable'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

function formatRunway(days) {
  if (!Number.isFinite(days)) return 'Measuring…'
  if (days < 1) return '<1 day'
  if (days < 90) return `~${Math.round(days)} days`
  return `~${(days / 30.4).toFixed(1)} months`
}

export function ShardCard({ shard, speed, trend }) {
  const delay = shardDelaySeconds(shard)
  const height = shardHeight(shard)
  const id = shardId(shard)
  const { status, label } = classifyShard(shard, trend)

  return (
    <div className={`shard-card shard-${status}`}>
      <div className="shard-header">
        <span className="shard-title">Shard {id}</span>
        <span className={`badge badge-${status}`}>
          {status === 'synced' ? '● synced' : status === 'stalled' ? '○ stalled' : status === 'unknown' ? '○ unknown' : `◐ ${label}`}
        </span>
      </div>
      <div className="shard-stats">
        <div className="stat stat-full">
          <span className="stat-label">Sync delay behind wall clock</span>
          <span className={`stat-value color-${status}`} style={{ fontSize: '15px' }}>{formatDelay(delay)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Block processing rate</span>
          {status === 'synced' ? (
            <span className="stat-value color-synced" style={{ fontSize: '15px' }}>Live</span>
          ) : speed === undefined ? (
            <span className="stat-value" style={{ fontSize: '13px', color: 'var(--text-dim)' }}>Measuring…</span>
          ) : speed < 1 ? (
            <span className="stat-value" style={{ fontSize: '13px', color: 'var(--text-dim)' }}>No height change this sample</span>
          ) : (
            <span className={`stat-value color-${speed >= 500 ? 'synced' : speed >= 50 ? 'close' : 'behind'}`} style={{ fontSize: '15px' }}>
              {formatSpeed(speed)}
            </span>
          )}
        </div>
        <div className="stat">
          <span className="stat-label">Block height</span>
          <span className="stat-value">{height === null ? 'Unavailable' : height.toLocaleString()}</span>
        </div>
      </div>
    </div>
  )
}

function normalizePeerResponse(payload) {
  if (Array.isArray(payload)) return { peers: payload, count: payload.length }
  if (Array.isArray(payload?.peers)) return { peers: payload.peers, count: payload.peers.length }
  if (Array.isArray(payload?.currentPeers)) return { peers: payload.currentPeers, count: payload.currentPeers.length }
  if (Number.isFinite(payload?.numPeers)) return { peers: [], count: payload.numPeers }
  if (Number.isFinite(payload?.num_peers)) return { peers: [], count: payload.num_peers }
  return null
}

function peerId(peer) {
  return peer.peer_id ?? peer.peerId ?? peer.id ?? 'Unknown peer'
}

function peerAddress(peer, entry) {
  if (entry?.advertised) return entry.advertised.text
  return peer.contact_info?.gossip_address ?? peer.contactInfo?.gossipAddress ??
    peer.observed_address ?? peer.observedAddress ?? ''
}

function peerVersion(peer) {
  return peer.contact_info?.snapchain_version ?? peer.contactInfo?.snapchainVersion ?? ''
}

export function StorageOutlook({ outlook, monitorConnected }) {
  if (!outlook) return null
  const lowRunway = Number.isFinite(outlook.daysRemaining) && outlook.daysRemaining < 30
  return (
    <section className={`operator-card ${lowRunway ? 'operator-warning' : ''}`} aria-labelledby="storage-outlook-title">
      <div className="operator-card-header">
        <h2 id="storage-outlook-title">Storage outlook</h2>
        <span>{lowRunway ? 'Needs attention' : 'Database growth'}</span>
      </div>
      <div className="operator-grid">
        <div><span className="stat-label">Database size</span><strong>{formatBytes(outlook.size)}</strong></div>
        <div><span className="stat-label">Database drive free</span><strong>{formatBytes(outlook.freeBytes)}</strong></div>
        <div><span className="stat-label">Growth per day</span><strong>{outlook.growthPerDay ? formatBytes(outlook.growthPerDay) : 'Measuring…'}</strong></div>
        <div><span className="stat-label">Estimated runway</span><strong>{formatRunway(outlook.daysRemaining)}</strong></div>
      </div>
      <p className="operator-note">
        {!monitorConnected
          ? 'Connect the optional machine-health monitor to calculate remaining disk runway.'
          : outlook.growthPerDay === null
            ? 'NodeHomie needs at least 15 minutes of database history before estimating growth.'
            : 'Estimate uses recent database growth and current free space; snapshot cleanup and compaction can change it.'}
      </p>
    </section>
  )
}

export function UpgradeReadiness({ status, version }) {
  const warning = status.urgency === 'soon' || status.urgency === 'overdue'
  return (
    <section className={`operator-card ${warning ? 'operator-warning' : ''}`} aria-labelledby="upgrade-title">
      <div className="operator-card-header">
        <h2 id="upgrade-title">Protocol readiness</h2>
        <span>{version || 'Version unavailable'}</span>
      </div>
      {status.scheduled ? (
        <>
          <strong className="operator-primary">
            {status.urgency === 'overdue'
              ? 'Scheduled activation time has passed'
              : `${Math.max(1, Math.ceil(status.daysRemaining))} day${Math.ceil(status.daysRemaining) === 1 ? '' : 's'} until activation`}
          </strong>
          <p className="operator-note">
            {new Date(status.scheduledAt).toLocaleString()} · Confirm this node release supports the scheduled engine version before activation.
          </p>
        </>
      ) : (
        <p className="operator-note">The node is not reporting a scheduled engine upgrade.</p>
      )}
    </section>
  )
}

export function EngineShard({ shard, speed, trend }) {
  if (!shard) return null
  const delay = shardDelaySeconds(shard)
  const height = shardHeight(shard)
  const mempoolSize = shardMempoolSize(shard)
  const { status, label } = classifyShard(shard, trend)
  return (
    <details className="engine-panel">
      <summary>
        <span><strong>Network engine</strong><small>Shard 0 orders message-shard blocks</small></span>
        <span className={`badge badge-${status}`}>{label}</span>
      </summary>
      <div className="engine-grid">
        <div><span className="stat-label">Sync delay</span><strong>{formatDelay(delay)}</strong></div>
        <div><span className="stat-label">Block height</span><strong>{height === null ? 'Unavailable' : height.toLocaleString()}</strong></div>
        <div><span className="stat-label">Processing rate</span><strong>{speed === undefined ? 'Measuring…' : formatSpeed(speed)}</strong></div>
        <div><span className="stat-label">Mempool</span><strong>{mempoolSize === null ? 'Not reported' : mempoolSize.toLocaleString()}</strong></div>
      </div>
    </details>
  )
}

export function HostHealth({ health }) {
  if (!health) return (
    <section className="host-health host-unavailable">
      <div><h2>Machine health</h2><span className="health-note">Optional host monitor not connected</span></div>
      <p>Node and shard health are available above. Follow Setup Guide → Monitoring to add disk and container metrics.</p>
    </section>
  )
  const disk = (health.disks || []).map(item => `${item.name}: ${item.used_percent}% used, ${Math.floor(item.free_bytes / 1024 ** 3)} GiB free`).join(' · ')
  return (
    <section className={`host-health ${health.container?.running ? 'host-ok' : 'host-warning'}`}>
      <div className="host-health-heading"><h2>Machine health</h2><span>{health.container?.running ? 'Container running' : 'Container stopped'}</span></div>
      <div className="host-metrics">
        <span>CPU {health.container?.cpu_percent ?? '—'}%</span>
        <span>Memory {health.container?.memory_usage ?? '—'} / {health.container?.memory_limit ?? '—'}</span>
        <span>{disk || 'Disk data unavailable'}</span>
        <span>Restarts {health.container?.restart_count ?? '—'}</span>
      </div>
      {health.warnings?.length > 0 && <p className="health-note">{health.warnings.join(' · ')}</p>}
    </section>
  )
}

function CastIndexProgress({ progress }) {
  return (
    <section className="host-health" aria-label="Cast index backfill">
      <h2>Cast index backfill</h2>
      <p className="health-note">Indexes stored casts independently of block sync.</p>
      {progress?.status === 'reported' && progress.sources?.length > 0 ? (
        <ul className="cast-index-sources">
          {progress.sources.map(source => (
            <li key={`${source.shard_id}:${source.source_prefix}`}>
              <strong>Shard {source.shard_id} · Source {source.source_prefix}</strong>
              <span>{source.casts_indexed.toLocaleString()} casts indexed · {source.complete ? 'Complete' : 'In progress'}</span>
              <span className="health-note">
                Last FID {source.last_fid.toLocaleString()} · {new Date(source.reported_at).toLocaleTimeString()}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="health-note">
          {progress?.status === 'no_recent_progress'
            ? 'No progress reported in the recent node logs.'
            : 'Progress unavailable. This metric requires the updated host monitor.'}
        </p>
      )}
    </section>
  )
}

/** Shares the health words above (never the node's address) with a link to NodeHomie. */
function ShareStatusButton({ headline, shards, peers }) {
  const [result, setResult] = useState(null)
  async function share() {
    const outcome = await shareLink({ text: nodeStatusShareText({ headline, shards, peers }), url: SITE_URL })
    setResult(outcome)
    if (outcome === 'copied' || outcome === 'failed') setTimeout(() => setResult(null), 2500)
  }
  return (
    <button type="button" className="btn-share-status" onClick={share}>
      {result === 'copied' ? 'Copied' : result === 'failed' ? "Couldn't share" : 'Share status'}
    </button>
  )
}

export default function App() {
  const [url, setUrl] = useState(() => localStorage.getItem(STORAGE_KEY) || '')
  const [inputUrl, setInputUrl] = useState(() => localStorage.getItem(STORAGE_KEY) || '')
  const [data, setData] = useState(null)
  const [peers, setPeers] = useState(null)
  const [mesh, setMesh] = useState(null)
  const [meshStatus, setMeshStatus] = useState('loading')
  const [meshAuth, setMeshAuth] = useState(readMeshAuth)
  const meshAuthRef = useRef(meshAuth)
  const [topology, setTopology] = useState(null)
  const [crawling, setCrawling] = useState(false)
  const [peerList, setPeerList] = useState([])
  const [peerError, setPeerError] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [refreshInterval, setRefreshInterval] = useState(30)
  const [speeds, setSpeeds] = useState({})
  const [trends, setTrends] = useState({})
  const [hostHealth, setHostHealth] = useState(null)
  const [messageActivity, setMessageActivity] = useState(null)
  const [storageOutlook, setStorageOutlook] = useState(null)
  const [peerActivity, setPeerActivity] = useState(null)
  const timerRef = useRef(null)
  const peerFailuresRef = useRef(0)
  const [peerStale, setPeerStale] = useState(false)
  const prevShardRef = useRef({})
  const prevMessageRef = useRef(null)
  const trendsRef = useRef({})
  const peerIdsRef = useRef(null)
  const hostRequestRef = useRef(null)

  const fetchData = useCallback(async (targetUrl) => {
    if (!targetUrl) return
    setLoading(true)
    setError(null)
    if (window.location.protocol === 'https:' && targetUrl.startsWith('http:')) {
      setError('MIXED_CONTENT')
      setData(null)
      setLoading(false)
      return
    }
    const base = targetUrl.replace(/\/$/, '')
    hostRequestRef.current?.abort()
    const hostRequest = new AbortController()
    hostRequestRef.current = hostRequest
    setMesh(previous => previous?.base === base ? previous : null)
    fetch(`${base}/v1/mesh?format=json&validators_only=false`, { signal: hostRequest.signal, cache: 'no-store', credentials: 'omit', headers: meshHeaders(meshAuthRef.current) })
      .then(response => {
        if (response.status === 401) {
          const unauthorized = new Error('unauthorized')
          unauthorized.unauthorized = true
          throw unauthorized
        }
        return response.ok ? response.json() : null
      })
      .then(view => {
        if (hostRequestRef.current !== hostRequest) return
        const ok = view?.self?.peer_id && Array.isArray(view.peers)
        setMesh(ok ? {
          base, self: view.self,
          peers: new Map(view.peers.map(peer => [peer.peer_id, peer])),
        } : null)
        setMeshStatus(ok ? 'ok' : 'unavailable')
      })
      .catch(meshError => {
        if (hostRequestRef.current !== hostRequest) return
        setMesh(null)
        if (meshError?.name !== 'AbortError') setMeshStatus(meshError?.unauthorized ? 'unauthorized' : 'unavailable')
      })
    const hostTimeout = setTimeout(() => hostRequest.abort(), 8000)
    fetch(`${base}/node-healthz`, { signal: hostRequest.signal })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then(health => {
        if (hostRequestRef.current === hostRequest) setHostHealth(health)
      })
      .catch(() => {
        if (hostRequestRef.current === hostRequest) setHostHealth(null)
      })
      .finally(() => clearTimeout(hostTimeout))
    try {
      const [infoRes, peersRes] = await Promise.allSettled([
        fetch(`${base}/v1/info`),
        fetch(`${base}/v1/currentPeers`),
      ])
      if (infoRes.status === 'rejected' || !infoRes.value.ok)
        throw new Error(infoRes.reason?.message ?? `HTTP ${infoRes.value?.status}`)
      const json = await infoRes.value.json()
      setData(json)
      setLastUpdated(new Date())
      const now = Date.now()
      const totalMessages = nodeMessageCount(json)
      if (totalMessages === null) {
        prevMessageRef.current = null
        setMessageActivity(null)
      } else {
        const activity = sampleMessageActivity(prevMessageRef.current, totalMessages, now)
        prevMessageRef.current = activity
          ? { total: activity.total, sampledAt: activity.sampledAt }
          : null
        setMessageActivity(activity)
      }
      const newSpeeds = {}
      const newPrev = {}
      const newTrends = { ...trendsRef.current }
      const shardList = json.shardInfos ?? json.shard_infos ?? []
      shardList.forEach(s => {
        const id = shardId(s)
        const h = shardHeight(s)
        const delay = shardDelaySeconds(s)
        const prev = prevShardRef.current[id]
        if (prev && h !== null && prev.height !== null) {
          const elapsed = (now - prev.time) / 1000
          newSpeeds[id] = elapsed > 0 ? Math.max(0, (h - prev.height) / elapsed) : undefined
          const improved = h > prev.height || (delay !== null && prev.delay !== null && delay < prev.delay)
          const prior = trendsRef.current[id]
          const lastProgress = improved ? now : (prior?.lastProgress ?? now)
          newTrends[id] = { advancing: improved, lastProgress, stalled: delay > 60 && now - lastProgress >= 5 * 60 * 1000 }
        }
        newPrev[id] = { height: h, delay, time: now }
      })
      prevShardRef.current = newPrev
      trendsRef.current = newTrends
      setSpeeds(newSpeeds)
      setTrends(newTrends)
      try {
        if (peersRes.status === 'rejected') throw peersRes.reason
        let response = peersRes.value
        // Older node builds may expose only the legacy route.
        if (response.status === 404) response = await fetch(`${base}/v1/peers`)
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const normalized = normalizePeerResponse(await response.json())
        if (!normalized) throw new Error('Unexpected response from peer endpoint')
        setPeers(normalized.count)
        setPeerList(normalized.peers)
        const activity = summarizePeerStability(normalized.peers, peerIdsRef.current ?? [])
        setPeerActivity(peerIdsRef.current === null ? { ...activity, gained: [], lost: [] } : activity)
        peerIdsRef.current = activity.ids
        setPeerError(null)
        setPeerStale(false)
        peerFailuresRef.current = 0
      } catch (peerFetchError) {
        // The node answers 400 when its internal peer query times out while it is busy
        // (e.g. catching up). Keep the last good list for a couple of refreshes.
        peerFailuresRef.current += 1
        if (peerIdsRef.current !== null && peerFailuresRef.current < 3) {
          setPeerStale(true)
        } else {
          setPeers(null)
          setPeerList([])
          setPeerActivity(null)
          setPeerStale(false)
          setPeerError(peerFetchError?.message || 'Peer endpoint unavailable')
        }
      }
    } catch (e) {
      setError(e.message)
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (url && refreshInterval > 0) {
      timerRef.current = setInterval(() => fetchData(url), refreshInterval * 1000)
    }
    return () => clearInterval(timerRef.current)
  }, [url, refreshInterval, fetchData])

  useEffect(() => {
    setHostHealth(null)
    if (url) fetchData(url)
    return () => {
      hostRequestRef.current?.abort()
      hostRequestRef.current = null
    }
  }, [url, fetchData])

  useEffect(() => {
    const size = nodeDatabaseSize(data)
    if (!url || size === null) {
      setStorageOutlook(null)
      return
    }
    const key = `${STORAGE_HISTORY_PREFIX}${url}`
    let previous = []
    try { previous = JSON.parse(localStorage.getItem(key) || '[]') } catch { previous = [] }
    const samples = appendStorageSample(previous, size, Date.now())
    try { localStorage.setItem(key, JSON.stringify(samples)) } catch { /* Storage history is optional. */ }
    const databaseDisk = hostHealth?.disks?.find(disk => disk.name === 'database')
    setStorageOutlook(calculateStorageRunway(samples, databaseDisk?.free_bytes))
  }, [data, hostHealth, url])

  const crawlMesh = useCallback(async () => {
    if (!url) return
    const base = url.replace(/\/$/, '')
    setCrawling(true)
    try {
      const response = await fetch(`${base}/v1/mesh?format=json&crawl=true&validators_only=false`, { cache: 'no-store', credentials: 'omit', headers: meshHeaders(meshAuthRef.current) })
      if (response.status === 401) setMeshStatus('unauthorized')
      if (!response.ok) return
      const topo = await response.json()
      if (Array.isArray(topo?.nodes)) setTopology({ base, data: topo, at: new Date() })
    } catch { /* The local mesh view still provides contact-info addresses. */ } finally {
      setCrawling(false)
    }
  }, [url])

  useEffect(() => {
    if (!url) return
    crawlMesh()
    const timer = setInterval(crawlMesh, CRAWL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [url, meshAuth, crawlMesh])

  function saveMeshCredentials(user, pass) {
    const token = user || pass ? btoa(`${user}:${pass}`) : ''
    try {
      if (token) sessionStorage.setItem(MESH_AUTH_KEY, token)
      else sessionStorage.removeItem(MESH_AUTH_KEY)
    } catch { /* Credentials then last until the page reloads. */ }
    meshAuthRef.current = token
    setMeshAuth(token)
    setMeshStatus('loading')
    fetchData(url)
  }

  function connect() {
    const trimmed = inputUrl.trim()
    if (!trimmed) return
    localStorage.setItem(STORAGE_KEY, trimmed)
    setUrl(trimmed)
  }

  function disconnect() {
    localStorage.removeItem(STORAGE_KEY)
    setUrl('')
    setInputUrl('')
    setData(null)
    setPeers(null)
    setPeerList([])
    setPeerError(null)
    setPeerStale(false)
    peerFailuresRef.current = 0
    setSpeeds({})
    setTrends({})
    trendsRef.current = {}
    setHostHealth(null)
    setMessageActivity(null)
    setStorageOutlook(null)
    setPeerActivity(null)
    setTopology(null)
    setMesh(null)
    setMeshStatus('loading')
    prevShardRef.current = {}
    prevMessageRef.current = null
    peerIdsRef.current = null
    setError(null)
    clearInterval(timerRef.current)
  }

  const shards = data?.shardInfos ?? data?.shard_infos ?? []
  const visibleShards = shards.filter(s => EXPECTED_SHARDS.includes(shardId(s)))
  const engineShard = shards.find(s => shardId(s) === 0)
  const shardSummary = summarizeShards(shards, trends)
  const healthHeadline = shardSummary.some(s => s.status === 'stalled' || s.status === 'missing') ? 'Needs attention' : shardSummary.every(s => s.status === 'synced') ? 'Healthy' : shardSummary.some(s => s.status === 'unknown') ? 'Telemetry incomplete' : 'Synchronizing'
  const infoPeerCount = data?.numPeers ?? data?.num_peers
  const peerDisplay = peers ?? infoPeerCount ?? (peerError ? 'Unavailable' : '—')
  const evidence = hostHealth?.validator_evidence
  const nodeId = data?.peerId ?? data?.peer_id
  const matchingMesh = mesh?.base === url.replace(/\/$/, '') && mesh.self.peer_id === nodeId ? mesh : null
  const matchingEvidence = nodeId && evidence?.identity === nodeId ? evidence : null
  const evidenceStale = Date.now() / 1000 - (matchingEvidence?.checked_at ?? 0) > 150
  const [schedule, setSchedule] = useState([])
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch('https://raw.githubusercontent.com/farcasterorg/hypersnap/main/validators.toml', { signal: controller.signal })
        if (response.ok) setSchedule(parseRoster(await response.text()))
      } catch { /* Mounted schedule and mesh observations remain available. */ }
    }
    refresh()
    const timer = setInterval(refresh, 300000)
    return () => { clearInterval(timer); controller.abort() }
  }, [])
  const matchingTopology = topology?.base === url.replace(/\/$/, '') ? topology : null
  const addressBook = buildAddressBook({ mesh: matchingMesh, topology: matchingTopology?.data, knownNames: names, localPeerId: nodeId })
  const roles = rosterRows(visibleShards, schedule, evidenceStale ? [] : matchingEvidence?.shards)
  const expected = new Set(roles.flatMap(row => row.active ?? []))
  expected.delete(nodeId)
  expected.delete(consensusId(matchingMesh?.self.consensus_public_key))
  const observed = new Set(peerList.flatMap(peer => {
    const id = peerId(peer)
    return [id, consensusId(matchingMesh?.peers.get(id)?.consensus_public_key)]
  }))
  const missing = [...expected].filter(id => !observed.has(id))
  const relayed = meshReachable(matchingTopology?.data, nodeId)
  const viaMesh = missing.filter(id => relayed.has(id)).length
  const [publicSample, setPublicSample] = useState(null)
  const [sampleError, setSampleError] = useState(false)
  const needsPublic = nodeId === monitoredPeer && (evidenceStale || visibleShards.some(shard => !matchingEvidence?.shards?.some(row => row.id === shardId(shard) && row.votes?.checked > 0)))
  useEffect(() => {
    if (!needsPublic) return
    const controller = new AbortController()
    fetch('/api/validator-votes', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('RPC unavailable')
        const sample = await response.json()
        if (sample.identity !== monitoredPeer || !Array.isArray(sample.shards)) throw new Error('Unexpected sample')
        if (!controller.signal.aborted) {
          setPublicSample(sample)
          setSampleError(false)
        }
      })
      .catch(() => { if (!controller.signal.aborted) setSampleError(true) })
    return () => controller.abort()
  }, [needsPublic, lastUpdated])
  const voteSample = needsPublic && publicSample && (!matchingEvidence || evidenceStale || publicSample.shards.some(row => row.votes?.checked > 0)) ? publicSample : matchingEvidence
  const version = data?.version ? `v${data.version}` : null
  const shardsSynced = shardSummary.every(s => s.status === 'synced')
  const upgradeStatus = protocolUpgradeStatus(data?.nextEngineVersionTimestamp ?? data?.next_engine_version_timestamp)

  return (
    <div className="app">
      <header className="app-header">
        <h1>NodeHomie</h1>
        <p className="subtitle">Hypersnap node monitor</p>
      </header>

      {!url ? (
        <div className="setup-card">
          <p className="setup-intro">
            See your Hypersnap node's sync, peers, disk space and upgrades from your phone. Free, with no account.{' '}
            <Link to="/demo">Try it with a sample node</Link>
          </p>
          <label className="input-label" htmlFor="node-url">Node URL</label>
          <input
            id="node-url"
            type="text"
            className="url-input"
            placeholder="https://your-node.ts.net:3381"
            value={inputUrl}
            onChange={e => setInputUrl(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && connect()}
          />
          <button className="btn-connect" onClick={connect}>Connect</button>
          <p className="setup-intro">Don't have a node yet? <Link to="/guide">Follow the setup guide</Link>.</p>
        </div>
      ) : (
        <>
          <div className="node-bar">
            <div className="node-info">
              <span className={`status-dot ${data ? 'dot-green' : error ? 'dot-red' : 'dot-amber'}`} />
              <span className="node-url">{url}</span>
              {version && <span className="version-badge">{version}</span>}
            </div>
            <button className="btn-disconnect" onClick={disconnect}>Disconnect</button>
          </div>

          {error && (
            <div className="error-banner">
              {error === 'MIXED_CONTENT' ? (
                <>
                  <strong>HTTPS → HTTP blocked by browser.</strong> Your node is HTTP but this page is HTTPS. Fix: use the node's <code>https://</code> address, or open the app over HTTP instead (e.g. save it as a local file or self-host without TLS).
                </>
              ) : (
                <>Could not reach node: {error}. Check URL and Tailscale. <Link to="/troubleshooting">Node trouble? See fixes</Link></>
              )}
            </div>
          )}

          <CastIndexProgress progress={hostHealth?.cast_index} />
          <ValidatorEvidence self={matchingMesh?.self} evidence={voteSample} publicLookup={needsPublic} sampleError={needsPublic && sampleError} stale={Date.now() / 1000 - (voteSample?.checked_at ?? 0) > 150} />
          <IncidentTimeline events={hostHealth?.incidents} />

          {data && (
            <>
              <section className="health-summary" aria-label="Node health summary">
                <strong>{healthHeadline}</strong>
                <span>Shards 1 and 2: {shardSummary.map(s => `#${s.id} ${s.label}`).join(' · ')}</span>
                <ShareStatusButton headline={healthHeadline} shards={shardSummary} peers={typeof peerDisplay === 'number' ? peerDisplay : undefined} />
              </section>
              <HostHealth health={hostHealth} />
              <StorageOutlook outlook={storageOutlook} monitorConnected={Boolean(hostHealth)} />
              <UpgradeReadiness status={upgradeStatus} version={version} />
              <div className="top-stats">
                <div className="top-stat">
                  <span className="stat-label">Peers</span>
                  <span className="stat-value">{peerDisplay}</span>
                </div>
                <div className="top-stat">
                  <span className="stat-label">Auto-refresh</span>
                  <select
                    value={refreshInterval}
                    onChange={e => setRefreshInterval(Number(e.target.value))}
                    className="refresh-select"
                  >
                    <option value={0}>Off</option>
                    <option value={15}>15s</option>
                    <option value={30}>30s</option>
                    <option value={60}>1m</option>
                    <option value={300}>5m</option>
                  </select>
                </div>
              </div>

              {messageActivity && (
                <section className="message-activity" aria-labelledby="message-activity-title">
                  <div className="message-activity-header">
                    <h2 id="message-activity-title">Message activity</h2>
                    <span className={shardsSynced ? 'message-mode message-mode-live' : 'message-mode message-mode-catchup'}>
                      {shardsSynced ? '● live' : '◐ includes catch-up'}
                    </span>
                  </div>
                  <div className="message-activity-grid">
                    <div className="message-stat">
                      <span className="stat-label">Total indexed</span>
                      <span className="stat-value">{messageActivity.total.toLocaleString()}</span>
                    </div>
                    <div className="message-stat">
                      <span className="stat-label">Since last refresh</span>
                      <span className="stat-value">
                        {messageActivity.delta === null ? 'Measuring…' : `+${messageActivity.delta.toLocaleString()}`}
                      </span>
                    </div>
                    <div className="message-stat">
                      <span className="stat-label">{shardsSynced ? 'Message rate' : 'Indexing rate'}</span>
                      <span className="stat-value">{formatMessageRate(messageActivity.perSecond)}</span>
                    </div>
                  </div>
                  <p className="message-activity-note">
                    {shardsSynced
                      ? 'Messages indexed by this node since the previous sample.'
                      : 'This rate includes historical indexing until both shards are synced.'}
                  </p>
                </section>
              )}

              <section className="peers-panel" aria-labelledby="connected-peers-title">
                <div className="peers-panel-header">
                  <h2 id="connected-peers-title">Connected peers</h2>
                  <span className={peerError ? 'peer-count peer-count-error' : 'peer-count'}>
                    {peers === null ? 'Unavailable' : `${peers} connected${peerStale ? ' (last refresh failed)' : ''}`}
                  </span>
                </div>
                {!peerError && expected.size > 0 && peers === peerList.length && <details>
                  <summary>{expected.size - missing.length} of {expected.size} scheduled validator peers connected directly{viaMesh ? `, ${viaMesh} more through the mesh` : ''}</summary>
                  {missing.length ? <ul>{missing.map(id => <li key={id}>{names[id] ?? id} · {relayed.has(id) ? 'reachable through mesh (one hop via another validator)' : matchingTopology ? 'not seen in peer list or crawl' : 'absent from peer list'}</li>)}</ul>
                    : <p>All scheduled validator peers appear in this sample.</p>}
                </details>}
                {peerError ? (
                  <p className="peer-empty">Could not load peer connections ({peerError}). The node is reachable, but its peer endpoint did not return usable data.</p>
                ) : peerList.length > 0 ? (
                  <>
                    {peerActivity && (
                      <div className="peer-summary">
                        <span>{peerActivity.sources.collected} collected</span>
                        <span>{peerActivity.sources.derived} derived</span>
                        <span>{peerActivity.gained.length ? `+${peerActivity.gained.length} joined` : 'No joins'}</span>
                        <span>{peerActivity.lost.length ? `−${peerActivity.lost.length} dropped` : 'No drops'}</span>
                      </div>
                    )}
                    <ul className="peer-list">
                      {peerList.map((peer, index) => (
                        <li className="peer-row" key={`${peerId(peer)}-${index}`}>
                          <PeerIdentity id={peerId(peer)} meshPeer={matchingMesh?.peers.get(peerId(peer))} evidence={{ shards: roles }} />
                          <span className="peer-meta">
                            {peer.source && <span className="peer-source">{peer.source}</span>}
                            {peerVersion(peer) && <span className="peer-version">v{peerVersion(peer)}</span>}
                            {peerAddress(peer, addressBook.get(peerId(peer))) && <span className="peer-address" title={addressBook.get(peerId(peer))?.advertised ? 'Advertised address' : peerAddress(peer)}>{peerAddress(peer, addressBook.get(peerId(peer)))}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : peers > 0 ? (
                  <p className="peer-empty">The node reports {peers} connected peers, but did not include peer details.</p>
                ) : (
                  <p className="peer-empty">No connected peers are currently reported by the node.</p>
                )}
              </section>

              {hostHealth && <PeerActivity key={url} base={url.replace(/\/$/, '')} names={names} meshPeers={matchingMesh?.peers} expected={expected} />}

              <MeshAddresses book={addressBook} status={meshStatus} crawledAt={matchingTopology?.at} onCrawl={crawlMesh} crawling={crawling} hasCredentials={Boolean(meshAuth)} onSaveCredentials={saveMeshCredentials} />

              <EngineShard shard={engineShard} speed={speeds[0]} trend={trends[0]} />

              <div className="shards-list">
                {visibleShards.map(s => (
                  <ShardCard key={shardId(s)} shard={s} speed={speeds[shardId(s)]} trend={trends[shardId(s)]} />
                ))}
                {visibleShards.length === 0 && <p className="peer-empty">The node did not report shard 1 or 2.</p>}
              </div>

              <div className="footer-row">
                {lastUpdated && (
                  <span className="last-updated">Updated {lastUpdated.toLocaleTimeString()}</span>
                )}
                <button className="btn-refresh" onClick={() => fetchData(url)} disabled={loading}>
                  {loading ? 'Refreshing…' : '↻ Refresh'}
                </button>
              </div>
            </>
          )}

          {loading && !data && (
            <div className="loading">Connecting to node…</div>
          )}
        </>
      )}
    </div>
  )
}
