import { mergeStatusJson, parseTerminusPage } from '../lib/terminusStatus.js'

const BASE = 'https://status.onterminus.com'
const MAX_AGE_S = 60

let cached
let pending

async function fetchText(path) {
  const response = await fetch(BASE + path, {
    headers: { 'User-Agent': 'nodehomie-status-reader' },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${path}`)
  return response.text()
}

async function load() {
  const [html, json] = await Promise.all([fetchText('/'), fetchText('/status.json').catch(() => null)])
  const page = parseTerminusPage(html)
  if (!page.nodes.length) throw new Error('No node rows found on the status page')
  let status = null
  try { status = json ? JSON.parse(json) : null } catch { /* Uptime still works without live details. */ }
  return { ...mergeStatusJson(page, status), fetchedAt: Date.now(), source: BASE }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end()
  }
  try {
    if (!cached || Date.now() - cached.fetchedAt >= MAX_AGE_S * 1000) {
      if (!pending) pending = load().then(result => { cached = result }).finally(() => { pending = null })
      await pending
    }
    res.setHeader('Cache-Control', `public, s-maxage=${MAX_AGE_S}, stale-while-revalidate=300`)
    return res.status(200).json(cached)
  } catch {
    if (cached) return res.status(200).json({ ...cached, stale: true })
    return res.status(503).json({ error: 'Terminus status page unavailable' })
  }
}
