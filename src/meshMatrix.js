// Helpers for the "Mesh" tab: who links directly to whom, from a mesh crawl
// (/v1/mesh?format=json&crawl=true). Each crawled node reports its own peer
// list; a cell is a link when the row node lists the column node as connected.

export function shortLabel(name) {
  return String(name).replace(/\s*\(.*\)\s*$/, '').trim()
}

export function buildMeshMatrix(topology, { knownNames = {}, localPeerId } = {}) {
  const nodes = new Map()
  const label = (id, fromNode) => (Object.hasOwn(knownNames, id) ? knownNames[id] : null) || fromNode || '…' + id.slice(-7)

  for (const node of topology?.nodes ?? []) {
    const id = node?.self?.peer_id
    if (!id || nodes.has(id)) continue
    const links = new Set()
    for (const peer of node.peers ?? []) {
      if (peer?.peer_id && peer.peer_id !== id && peer.connected) links.add(peer.peer_id)
    }
    nodes.set(id, { id, name: label(id, node.self.name), crawled: true, links, reason: null })
  }
  for (const node of topology?.unreachable ?? []) {
    const id = node?.peer_id
    if (!id || nodes.has(id)) continue
    nodes.set(id, { id, name: label(id, node.name), crawled: false, links: new Set(), reason: String(node.reason || 'unreachable').replace(/_/g, ' ') })
  }

  const order = [...nodes.values()].sort((a, b) =>
    Number(b.id === localPeerId) - Number(a.id === localPeerId) ||
    Number(b.crawled) - Number(a.crawled) ||
    a.name.localeCompare(b.name))
  for (const node of order) node.short = shortLabel(node.name)

  // A link counts when either side reports it; a one-way report is flagged.
  const linked = (a, b) => a.links.has(b.id) || b.links.has(a.id)
  const cell = (row, col) => {
    if (row.id === col.id) return 'self'
    if (!row.crawled) return 'unknown'
    if (row.links.has(col.id)) return col.crawled && !col.links.has(row.id) ? 'one-way' : 'link'
    return 'none'
  }

  // Counts are among crawled nodes only: an unreachable node (offline, or
  // refusing dials) would otherwise show up as "missing" in every row.
  const crawled = order.filter(node => node.crawled)
  const summaries = order.map(node => {
    const others = crawled.filter(other => other.id !== node.id)
    const connected = others.filter(other => linked(node, other))
    return {
      id: node.id, name: node.name, short: node.short, crawled: node.crawled, reason: node.reason,
      isLocal: node.id === localPeerId,
      count: connected.length, total: others.length,
      missing: others.filter(other => !connected.includes(other)).map(other => other.short),
    }
  })

  let pairs = 0
  let linkedPairs = 0
  for (let i = 0; i < crawled.length; i += 1) {
    for (let j = i + 1; j < crawled.length; j += 1) {
      pairs += 1
      if (linked(crawled[i], crawled[j])) linkedPairs += 1
    }
  }

  const offline = order.filter(node => !node.crawled).map(node => node.short)
  return { nodes: order, cell, summaries, pairs, linkedPairs, offline }
}
