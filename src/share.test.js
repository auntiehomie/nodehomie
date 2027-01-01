import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badgeMarkdown, nodeStatusShareText, shareLink, uptimeShareText, uptimeShareUrl } from './share.js'

test('node status text carries health words only, never an address', () => {
  const text = nodeStatusShareText({
    headline: 'Healthy',
    shards: [{ id: 1, label: 'synced', shard: { url: 'http://100.64.0.1:3381' } }, { id: 2, label: 'catching up' }],
    peers: 42,
  })
  assert.equal(text, 'My Hypersnap node: Healthy. Shards 1 and 2: #1 synced, #2 catching up. 42 peers. Checked from my phone with NodeHomie.')
  assert.doesNotMatch(text, /\d+\.\d+\.\d+\.\d+|http/)
  assert.doesNotMatch(nodeStatusShareText({ headline: 'Healthy', peers: 'Unavailable' }), /peers/)
})

test('uptime links name the node and text states the public score', () => {
  assert.equal(uptimeShareUrl('home homie', 'https://nodehomie.vercel.app'), 'https://nodehomie.vercel.app/uptime?node=home%20homie')
  assert.equal(uptimeShareText({ name: 'homiehouse', pct: 99.25, needs: 98 }), 'homiehouse on Hypersnap: 99.3% of Terminus uptime checks passed over the last 7 days (target 98%).')
  assert.match(uptimeShareText({ name: 'x', pct: null, needs: 98 }), /no score yet/)
})

test('badge Markdown survives spaces and brackets in a node name', () => {
  assert.equal(badgeMarkdown('my (new) node', 'https://x.test'), '[![Hypersnap uptime](https://x.test/api/badge?node=my%20%28new%29%20node)](https://x.test/uptime?node=my%20%28new%29%20node)')
})

test('shares where it can, respects a cancel, and falls back to copying', async () => {
  const copied = []
  const clipboard = { writeText: async value => { copied.push(value) } }
  assert.equal(await shareLink({ text: 't', url: 'u' }, { share: async () => {}, clipboard }), 'shared')
  assert.equal(await shareLink({ text: 't', url: 'u' }, { share: async () => { throw Object.assign(new Error(), { name: 'AbortError' }) }, clipboard }), 'cancelled')
  assert.equal(await shareLink({ text: 't', url: 'u' }, { clipboard }), 'copied')
  assert.equal(await shareLink({ text: 't' }, { clipboard }), 'copied')
  assert.deepEqual(copied, ['t u', 't'])
  assert.equal(await shareLink({ text: 't' }, {}), 'failed')
})
