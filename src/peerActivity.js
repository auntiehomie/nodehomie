// Helpers for the per-peer activity recorded by the host helper (host-health/peers.py).

const LOG_LABELS = {
  log_closed: 'closed',
  dial_failed: 'dial failed',
  bounced: 'bounced',
  rpc_failed: 'RPC failed',
  warning: 'warnings',
}

export function isValidatorPeer(id, { names = {}, meshPeer, expected } = {}) {
  if (expected?.has(id)) return true
  if (meshPeer?.node_type === 'validator') return true
  return Object.hasOwn(names, id)
}

// Validators first, then peers with the most trouble, then by name.
export function activityRows(report, { names = {}, meshPeers, expected, validatorsOnly = true } = {}) {
  const rows = (report?.peers ?? []).map(peer => {
    const meshPeer = meshPeers?.get?.(peer.peer_id)
    const name = meshPeer?.name || (Object.hasOwn(names, peer.peer_id) ? names[peer.peer_id] : null)
    const validator = isValidatorPeer(peer.peer_id, { names, meshPeer, expected })
    const trouble = (peer.drops ?? 0) + Object.values(peer.reasons ?? {}).reduce((a, b) => a + b, 0)
    return { ...peer, name, validator, trouble }
  })
  return rows
    .filter(row => !validatorsOnly || row.validator)
    .sort((a, b) => (b.validator - a.validator) || (b.trouble - a.trouble) ||
      String(a.name ?? a.peer_id).localeCompare(String(b.name ?? b.peer_id)))
}

export function logSummary(counts = {}) {
  return Object.entries(LOG_LABELS)
    .filter(([kind]) => counts[kind] > 0)
    .map(([kind, label]) => `${counts[kind]} ${label}`)
    .join(' · ')
}

export function reasonSummary(reasons = {}) {
  return Object.entries(reasons)
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => `${reason} ×${count}`)
    .join(', ')
}

export function peerReport(row, hours) {
  const head = `${row.name ?? 'Unidentified peer'} (${row.peer_id}) · last ${hours}h · ` +
    `${row.connected ? 'connected' : 'not connected'} · ${row.joins} joins · ${row.drops} drops` +
    (row.uptime_percent == null ? '' : ` · ${row.uptime_percent}% in peer list`)
  const lines = (row.events ?? []).map(event =>
    [event.time, event.label, event.detail].filter(Boolean).join(' · '))
  return [head, ...lines].join('\n')
}
