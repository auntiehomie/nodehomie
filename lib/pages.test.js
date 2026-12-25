import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderPage, renderSitemap } from './pages.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const pages = JSON.parse(read('../src/pages.json'))

test('every route has its own title and description', () => {
  const routes = [...read('../src/main.jsx').matchAll(/<Route path="([^"*]+)"/g)].map(match => match[1])
  assert.deepEqual(routes.sort(), Object.keys(pages).sort())
  assert.equal(new Set(Object.values(pages).map(page => page.title)).size, routes.length)
})

test('fills in the page head from the real index.html', () => {
  const html = renderPage(read('../index.html'), pages, '/guide')
  assert.match(html, /<title>How to set up a Hypersnap node \| NodeHomie<\/title>/)
  assert.match(html, /rel="canonical" href="https:\/\/nodehomie\.vercel\.app\/guide"/)
  assert.match(html, /<noscript><h1>How to set up/)
  assert.equal(html.match(/<title>/g).length, 1)
  assert.match(renderSitemap(pages), /<loc>https:\/\/nodehomie\.vercel\.app\/demo<\/loc>/)
})
