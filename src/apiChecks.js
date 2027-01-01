// Helpers for the public API checks recorded by host-health/apicheck.sh.

export const CAUSES = {
  NODE: { short: 'node', text: 'The node didn’t answer' },
  FUNNEL: { short: 'Funnel', text: 'Tailscale Funnel failed, the node was fine' },
  PUBLIC: { short: 'public address', text: 'The public address failed, the node and Funnel were fine' },
  INTERNET: { short: 'home internet', text: 'Home internet was down' },
  NOTIF_NODE: { short: 'notifications', text: 'The node was up but notifications didn’t answer' },
  NOTIF_PATH: { short: 'notifications (public)', text: 'Notifications failed only at the public address' },
}

const PROBE_LABELS = {
  node: 'node', funnel: 'Funnel', public: 'public', notif_node: 'notifications on node', notif_public: 'notifications public', direct: 'relay server',
  vercel_public: 'public from Vercel', vercel_direct: 'relay server from Vercel',
}

export function causeText(cause) {
  return CAUSES[cause]?.text ?? cause
}

export function causeSummary(causes = {}) {
  return Object.entries(causes)
    .sort((a, b) => b[1] - a[1])
    .map(([cause, count]) => `${CAUSES[cause]?.short ?? cause} ×${count}`)
    .join(', ')
}

export function resultText(results = {}) {
  return Object.entries(PROBE_LABELS)
    .filter(([key]) => results[key])
    .map(([key, label]) => `${label}: ${results[key] === '200' ? 'ok' : results[key]}`)
    .join(' · ')
}

// The checker samples every 20 seconds, so a long silence means it stopped.
export function checkerStopped(report, now = Date.now()) {
  const latest = Date.parse(report?.latest_sample ?? '')
  return Number.isFinite(latest) && now - latest > 5 * 60 * 1000
}
