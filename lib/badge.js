// The uptime badge: a small SVG with a node's public Terminus score.

const DEFAULT_NEEDS = 98
const LABEL = 'Hypersnap uptime'
const COLORS = { good: '#15803d', ok: '#a16207', bad: '#b91c1c', none: '#525252' }

const escapeXml = value => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

/** What the badge says. `data` is null when the status page can't be read. */
export function badgeState(data, name) {
  const node = data?.nodes.find(entry => entry.name === name)
  if (!data) return { value: 'unavailable', color: COLORS.none }
  if (!node) return { value: 'not listed', color: COLORS.none }
  if (node.pct == null) return { value: 'no score yet', color: COLORS.none }
  const needs = node.needs ?? (Number(/([\d.]+)% of its checks/.exec(data.intro ?? '')?.[1]) || DEFAULT_NEEDS)
  const color = node.pct >= needs ? COLORS.good : node.pct >= needs - 5 ? COLORS.ok : COLORS.bad
  return { value: `${node.pct.toFixed(1)}% · 7 days`, color }
}

export function renderBadge({ value, color }) {
  // Fixed text lengths keep the layout the same whatever font the reader has.
  const labelText = LABEL.length * 6.5
  const valueText = value.length * 6.5
  const labelWidth = labelText + 12
  const width = labelWidth + valueText + 12
  const text = `${LABEL}: ${value}`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${escapeXml(text)}"><title>${escapeXml(text)}</title><clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath><g clip-path="url(#r)"><rect width="${labelWidth}" height="20" fill="#27272a"/><rect x="${labelWidth}" width="${width - labelWidth}" height="20" fill="${color}"/></g><g fill="#fff" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="6" y="14" textLength="${labelText}" lengthAdjust="spacingAndGlyphs">${LABEL}</text><text x="${labelWidth + 6}" y="14" textLength="${valueText}" lengthAdjust="spacingAndGlyphs">${escapeXml(value)}</text></g></svg>`
}
