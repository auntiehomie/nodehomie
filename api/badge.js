import { badgeState, renderBadge } from '../lib/badge.js'
import { readTerminus } from '../lib/terminusFeed.js'

/** GET /api/badge?node=<name on the Terminus status page> */
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end()
  }
  const { node } = req.query
  const data = await readTerminus()
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
  // Image hosts such as GitHub's keep their own copy, so ask them to check again after five minutes.
  res.setHeader('Cache-Control', data ? 'public, max-age=300, s-maxage=300, stale-while-revalidate=600' : 'no-store')
  // Always 200: a page that embeds the badge shows words instead of a broken image.
  return res.status(200).send(renderBadge(badgeState(data, typeof node === 'string' ? node : '')))
}
