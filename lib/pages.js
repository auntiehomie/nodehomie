export const SITE_URL = 'https://nodehomie.vercel.app'

const escapeHtml = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** index.html with one page's title, description and address filled in. */
export function renderPage(template, pages, path) {
  const title = escapeHtml(pages[path].title)
  const description = escapeHtml(pages[path].description)
  const url = SITE_URL + path
  const head = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="NodeHomie" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE_URL}/share-card.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="NodeHomie, a Hypersnap node monitor, showing a sample node" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ')
  return template
    .replace(/<title>[^<]*<\/title>/, () => head)
    .replace('<div id="root"></div>', () => `<div id="root"></div>\n    <noscript><h1>${title}</h1><p>${description}</p><p>NodeHomie needs JavaScript to run.</p></noscript>`)
}

export function renderSitemap(pages) {
  const urls = Object.keys(pages).map(path => `  <url><loc>${SITE_URL}${path}</loc></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}
