import test from 'node:test'
import assert from 'node:assert/strict'
import { badgeState, renderBadge } from './badge.js'

const data = {
  intro: 'A node is trusted when it passes 98% of its checks.',
  nodes: [{ name: 'a', pct: 99.25, needs: null }, { name: 'b', pct: 95, needs: 98 }, { name: 'c', pct: 40, needs: 98 }, { name: 'd', pct: null, needs: null }],
}

test('badge states the public score and colors it against the target', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(name => badgeState(data, name))
  assert.equal(a.value, '99.3% · 7 days')
  assert.equal(new Set([a.color, b.color, c.color]).size, 3)
  assert.equal(badgeState(data, 'd').value, 'no score yet')
})

test('badge never repeats unlisted names and says when the source is down', () => {
  const svg = renderBadge(badgeState(data, '"><script>alert(1)</script>'))
  assert.match(svg, /not listed/)
  assert.doesNotMatch(svg, /script|alert/)
  assert.equal(badgeState(null, 'a').value, 'unavailable')
})
