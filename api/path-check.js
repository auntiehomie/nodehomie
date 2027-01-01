// Tests the node's API from Vercel's network, where home checks can't see: once
// through the public address (Vercel, then Tailscale Funnel) and once through the
// relay server. host-health/apicheck.sh calls this once a minute and logs the answer.
// The addresses are fixed here, so callers can't point it at anything else.

const PUBLIC_URL = 'https://rpc.homiehouse.xyz/v1/info'
const DIRECT_URL = 'http://45.55.104.71:3381/v1/info'
const TIMEOUT_MS = 10_000

// Same format as probe() in apicheck.sh: <http code>/<curl exit code>/<seconds>/-/-
export async function probe(url, fetchImpl = fetch, timeoutMs = TIMEOUT_MS) {
  const started = Date.now()
  const line = (code, exit) => `${code}/${exit}/${((Date.now() - started) / 1000).toFixed(3)}/-/-`
  try {
    const response = await fetchImpl(url, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
    await response.arrayBuffer()
    return line(response.status, 0)
  } catch (error) {
    return line('000', error?.name === 'TimeoutError' ? 28 : 7)
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end()
  }
  const [viaPublic, viaDirect] = await Promise.all([probe(PUBLIC_URL), probe(DIRECT_URL)])
  // A short shared cache keeps repeated calls from multiplying requests to the node.
  res.setHeader('Cache-Control', 'public, s-maxage=15')
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  return res.status(200).send(`vercel_public=${viaPublic} vercel_direct=${viaDirect}\n`)
}
