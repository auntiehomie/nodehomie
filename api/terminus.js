import { MAX_AGE_S, readTerminus } from '../lib/terminusFeed.js'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end()
  }
  const data = await readTerminus()
  if (!data) return res.status(503).json({ error: 'Terminus status page unavailable' })
  if (!data.stale) res.setHeader('Cache-Control', `public, s-maxage=${MAX_AGE_S}, stale-while-revalidate=300`)
  return res.status(200).json(data)
}
