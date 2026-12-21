// Reads the public node uptime from the Terminus status page (status.onterminus.com).
// The per-day squares only exist in the page's HTML, so this parses that markup;
// live details (version, block age) come from its /status.json.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

function decode(text) {
  return text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim()
}

export function parseDay(title, className = '') {
  const match = /^(\d{1,2}) ([A-Za-z]+) (\d{4}): (.*)$/.exec(decode(title))
  if (!match) return null
  const month = MONTHS[match[2].slice(0, 3).toLowerCase()]
  if (!month) return null
  const date = `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`
  const result = /([\d.]+)% of (\d+) checks/.exec(match[4])
  const level = /\bd-(full|some|low)\b/.exec(className)?.[1] ?? null
  if (!result) return { date, pct: null, checks: 0, level: null }
  return { date, pct: Number(result[1]), checks: Number(result[2]), level }
}

function parseLabel(label) {
  const needs = /needs ([\d.]+)%/.exec(label)
  const parts = label.split(/\s*·\s*/)
  const state = /^(\w+):/.exec(label)?.[1] ?? (parts.includes('Trusted') ? 'Trusted' : null)
  return {
    label,
    state,
    trusted: parts.includes('Trusted'),
    inUse: parts.includes('In use'),
    builtIn: parts.includes('Built in'),
    needs: needs ? Number(needs[1]) : null,
  }
}

export function parseTerminusPage(html) {
  const nodes = []
  const rowPattern = /<div class="hrow"><span>([^<]*)<small>([^<]*)<\/small><\/span><div class="cells"[^>]*>([\s\S]*?)<\/div><b>([^<]*)<\/b>/g
  for (const row of html.matchAll(rowPattern)) {
    const days = []
    for (const cell of row[3].matchAll(/<i((?:\s+[a-z-]+="[^"]*")*)\s*>/g)) {
      const title = /title="([^"]*)"/.exec(cell[1])?.[1]
      const className = /class="([^"]*)"/.exec(cell[1])?.[1] ?? ''
      const day = title && parseDay(title, className)
      if (day) days.push(day)
    }
    const pct = Number.parseFloat(row[4])
    nodes.push({ name: decode(row[1]), ...parseLabel(decode(row[2])), pct: Number.isFinite(pct) ? pct : null, days })
  }

  const live = new Map()
  for (const chip of html.matchAll(/<a class="chip ([^"]*)" href="([^"]*)"[^>]*?title="([^"]*)"[^>]*><i><\/i>([^<]+)/g)) {
    if (!chip[2].includes('#network')) continue
    const title = decode(chip[3])
    const split = title.indexOf(': ')
    const name = decode(chip[4])
    if (live.has(name)) continue
    live.set(name, {
      host: split > 0 ? title.slice(0, split) : null,
      phrase: split > 0 ? title.slice(split + 2) : title,
      chip: chip[1].split(/\s+/).filter(word => word !== 'on' && word !== 'chip')[0] ?? null,
    })
  }

  const intro = /<h2>Public nodes<\/h2><p>([^<]*)<\/p>/.exec(html)?.[1]
  return {
    intro: intro ? decode(intro) : null,
    nodes: nodes.map(node => ({ ...node, live: live.get(node.name) ?? null })),
  }
}

// Adds version and block age from /status.json, matched by host.
export function mergeStatusJson(page, status) {
  const network = status?.network ?? {}
  const byHost = new Map()
  for (const entry of [...(network.nodes ?? []), ...(network.comparedWith ?? []), ...(network.otherNodes ?? [])]) {
    if (entry?.node && !byHost.has(entry.node)) byHost.set(entry.node, entry)
  }
  return {
    ...page,
    checkedAt: Number.isFinite(status?.checked) ? status.checked : null,
    stale: Boolean(status?.stale),
    nodes: page.nodes.map(node => {
      const extra = node.live?.host ? byHost.get(node.live.host) : null
      if (!extra) return node
      return {
        ...node,
        live: {
          ...node.live,
          answering: extra.answering ?? (extra.state ? extra.state === 'up' : null),
          version: extra.version ?? null,
          newestBlockSecondsAgo: extra.newestBlockSecondsAgo ?? null,
          blocksBehindBest: extra.blocksBehindBest ?? null,
        },
      }
    }),
  }
}
