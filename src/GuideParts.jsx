import { useState } from 'react'

export function CodeBlock({ children }) {
  const [copied, setCopied] = useState(false)
  function copy() {
    navigator.clipboard.writeText(children.trim()).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <div className="code-block">
      <pre><code>{children.trim()}</code></pre>
      <button className="copy-btn" onClick={copy}>{copied ? '✓ Copied' : 'Copy'}</button>
    </div>
  )
}

export function ExtLink({ href, children }) {
  return <a className="guide-ext-link" href={href} target="_blank" rel="noopener noreferrer">{children} ↗</a>
}
