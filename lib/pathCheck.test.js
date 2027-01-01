import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { probe } from '../api/path-check.js'

test('reports status codes, timeouts and refused connections like apicheck.sh', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/hang') return
    res.statusCode = req.url === '/bad' ? 502 : 200
    res.end('x')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  assert.match(await probe(`${base}/ok`), /^200\/0\/[\d.]+\/-\/-$/)
  assert.match(await probe(`${base}/bad`), /^502\/0\//)
  assert.match(await probe(`${base}/hang`, fetch, 100), /^000\/28\//)
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  assert.match(await probe(`${base}/ok`), /^000\/7\//)
})
