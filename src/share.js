import { SITE_URL } from '../lib/pages.js'

/**
 * Share helpers. Nothing shared ever includes the node's address, IP or peer
 * ID: only the health words the dashboard shows and public Terminus scores.
 */

export function nodeStatusShareText({ headline, shards = [], peers }) {
  const shardText = shards.length ? ` Shards 1 and 2: ${shards.map(s => `#${s.id} ${s.label}`).join(', ')}.` : ''
  const peerText = typeof peers === 'number' && Number.isFinite(peers) ? ` ${peers} peers.` : ''
  return `My Hypersnap node: ${headline}.${shardText}${peerText} Checked from my phone with NodeHomie.`
}

export function uptimeShareUrl(name, origin = SITE_URL) {
  return `${origin}/uptime?node=${encodeURIComponent(name)}`
}

export function uptimeShareText({ name, pct, needs }) {
  const score = pct == null ? 'no score yet' : `${Number(pct).toFixed(1)}%`
  return `${name} on Hypersnap: ${score} of Terminus uptime checks passed over the last 7 days (target ${needs}%).`
}

export function badgeImageUrl(name, origin = SITE_URL) {
  return `${origin}/api/badge?node=${encodeURIComponent(name)}`
}

/** Markdown for a README or profile: the live badge, linked to the node's uptime. */
export function badgeMarkdown(name, origin = SITE_URL) {
  // encodeURIComponent leaves ( and ) alone, and ) would end the Markdown link.
  const safe = url => url.replace(/\(/g, '%28').replace(/\)/g, '%29')
  return `[![Hypersnap uptime](${safe(badgeImageUrl(name, origin))})](${safe(uptimeShareUrl(name, origin))})`
}

/** Opens the share sheet where there is one, otherwise copies. */
export async function shareLink({ text, url }, nav = globalThis.navigator) {
  const payload = url ? { text, url } : { text }
  if (nav?.share) {
    try {
      await nav.share(payload)
      return 'shared'
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled'
    }
  }
  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(url ? `${text} ${url}` : text)
      return 'copied'
    } catch { /* fall through */ }
  }
  return 'failed'
}
