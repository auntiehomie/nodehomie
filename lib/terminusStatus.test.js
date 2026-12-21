import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeStatusJson, parseDay, parseTerminusPage } from './terminusStatus.js'

const html = `
<ul class="chips" aria-label="Nodes"><li><a class="chip up on" href="/#network" aria-current="true" title="haatz.quilibrium.com: Keeping up"><i></i>haatz<small>default</small></a></li><li><a class="chip down" href="/?node=homiehouse#network" title="rpc.homiehouse.xyz: Doesn&#39;t answer feed"><i></i>homiehouse</a></li></ul>
<ul class="chips" aria-label="Whose messages"><li><a class="chip up" href="/?messages=imgnai#messages" data-messages="imgnai"><i></i>imgnai<small>backup</small></a></li></ul>
<div class="heat">
<div class="hrow"><span>Default node</span><div class="cells" role="img" aria-label="x"><i class="d-full" title="20 Dec 2026: 100% of 1440 checks working"></i></div><b>97.9%</b></div>
</div>
<div class="sechead"><div><h2>Public nodes</h2><p>A node is trusted once it&#39;s been watched for 14 days and 98.0% of its checks worked over the last 7.</p></div></div>
<div class="heat">
<div class="hrow"><span>haatz<small>Built in · Trusted · In use</small></span><div class="cells" role="img" aria-label="x"><i title="23 Sept 2026: not checked"></i><i class="d-full" title="21 Dec 2026: 100% of 675 checks working"></i></div><b>99.9%</b></div>
<div class="hrow"><span>homiehouse<small>Watching: Working 25.3% of the last 7 days (needs 98.0%)</small></span><div class="cells" role="img" aria-label="x"><i class="d-low" title="20 Dec 2026: 87.7% of 1440 checks working"></i><i class="d-full" title="21 Dec 2026: 100% of 675 checks working"></i></div><b>25.3%</b></div>
</div>`

test('parses day titles, including "Sept"', () => {
  assert.deepEqual(parseDay('23 Sept 2026: not checked'), { date: '2026-09-23', pct: null, checks: 0, level: null })
  assert.deepEqual(parseDay('1 Dec 2026: 98.9% of 1300 checks working', 'd-some'), { date: '2026-12-01', pct: 98.9, checks: 1300, level: 'some' })
  assert.equal(parseDay('garbage'), null)
})

test('reads only public node rows, with state, target and live chip', () => {
  const page = parseTerminusPage(html)
  assert.match(page.intro, /98\.0% of its checks/)
  assert.deepEqual(page.nodes.map(n => n.name), ['haatz', 'homiehouse'])
  const [haatz, homie] = page.nodes
  assert.equal(haatz.trusted, true)
  assert.equal(haatz.builtIn, true)
  assert.equal(haatz.days.length, 2)
  assert.equal(homie.state, 'Watching')
  assert.equal(homie.needs, 98)
  assert.equal(homie.pct, 25.3)
  assert.deepEqual(homie.live, { host: 'rpc.homiehouse.xyz', phrase: "Doesn't answer feed", chip: 'down' })
  assert.equal(haatz.live.chip, 'up')
})

test('adds version and block age from status.json by host', () => {
  const merged = mergeStatusJson(parseTerminusPage(html), {
    checked: 5,
    network: { otherNodes: [{ node: 'rpc.homiehouse.xyz', answering: false, version: '0.17.23', newestBlockSecondsAgo: 9, blocksBehindBest: 2 }] },
  })
  assert.equal(merged.checkedAt, 5)
  assert.equal(merged.nodes[1].live.version, '0.17.23')
  assert.equal(merged.nodes[1].live.answering, false)
  assert.equal(merged.nodes[0].live.version, undefined)
})
