import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { SITE_URL, renderPage, renderSitemap } from './lib/pages.js'

const pages = JSON.parse(readFileSync(new URL('./src/pages.json', import.meta.url), 'utf8'))

// Link previews and most crawlers do not run JavaScript, so write an HTML file
// for each page with its own title and description. Vercel serves these files
// before it applies the catch-all rewrite to index.html.
const staticPages = {
  name: 'nodehomie-static-pages',
  apply: 'build',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const template = bundle['index.html']?.source
    if (!template) this.error('index.html was not built')
    for (const path of Object.keys(pages)) {
      if (path === '/') continue
      this.emitFile({ type: 'asset', fileName: `${path.slice(1)}/index.html`, source: renderPage(String(template), pages, path) })
    }
    bundle['index.html'].source = renderPage(String(template), pages, '/')
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: renderSitemap(pages) })
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n` })
  },
}

export default defineConfig({
  plugins: [react(), staticPages],
})
