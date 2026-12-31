import React, { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom'
import App from './App.jsx'
import SetupGuide from './SetupGuide.jsx'
import Troubleshooting from './Troubleshooting.jsx'
import About from './About.jsx'
import Mesh from './Mesh.jsx'
import Uptime from './Uptime.jsx'
import Demo from './Demo.jsx'
import pages from './pages.json'
import './index.css'

function NavBar() {
  return (
    <nav className="bottom-nav">
      <NavLink to="/" end className={({ isActive }) => isActive ? 'nav-tab nav-active' : 'nav-tab'}>
        <span className="nav-icon">◉</span>
        <span className="nav-label">Monitor</span>
      </NavLink>
      <NavLink to="/mesh" className={({ isActive }) => isActive ? 'nav-tab nav-active' : 'nav-tab'}>
        <span className="nav-icon">⋈</span>
        <span className="nav-label">Mesh</span>
      </NavLink>
      <NavLink to="/uptime" className={({ isActive }) => isActive ? 'nav-tab nav-active' : 'nav-tab'}>
        <span className="nav-icon">▦</span>
        <span className="nav-label">Uptime</span>
      </NavLink>
      <NavLink to="/guide" className={({ isActive }) => isActive ? 'nav-tab nav-active' : 'nav-tab'}>
        <span className="nav-icon">☰</span>
        <span className="nav-label">Setup Guide</span>
      </NavLink>
      <NavLink to="/about" className={({ isActive }) => isActive ? 'nav-tab nav-active' : 'nav-tab'}>
        <span className="nav-icon">◎</span>
        <span className="nav-label">About</span>
      </NavLink>
    </nav>
  )
}

function PageTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = (pages[pathname.replace(/\/+$/, '') || '/'] ?? pages['/']).title
  }, [pathname])
  return null
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <PageTitle />
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/demo" element={<Demo />} />
        <Route path="/mesh" element={<Mesh />} />
        <Route path="/uptime" element={<Uptime />} />
        <Route path="/guide" element={<SetupGuide />} />
        <Route path="/troubleshooting" element={<Troubleshooting />} />
        <Route path="/about" element={<About />} />
      </Routes>
      <NavBar />
    </BrowserRouter>
  </React.StrictMode>
)
