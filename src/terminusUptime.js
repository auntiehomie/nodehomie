// Terminus scores a node on today (UTC) plus the six full days before it.
const DAY_MS = 24 * 60 * 60 * 1000
const WINDOW_DAYS = 7

function goodChecks(day) {
  return day.pct == null ? 0 : Math.round(day.pct * day.checks / 100)
}

function utcDayStart(ms) {
  const d = new Date(ms)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

function dayMs(date) {
  return Date.parse(`${date}T00:00:00Z`)
}

// Percentage working over the scoring window that ends on the newest listed day.
export function windowPercent(days) {
  const window = days.slice(-WINDOW_DAYS)
  const total = window.reduce((sum, day) => sum + day.checks, 0)
  if (!total) return null
  return 100 * window.reduce((sum, day) => sum + goodChecks(day), 0) / total
}

// When the 7-day score first reaches `needs`, if every check passes from `nowMs` on
// (one check a minute). Returns { met: true } when it already has, otherwise
// { at: ms } or null when no listed history is usable.
export function projectRecovery(days, needs, nowMs = Date.now()) {
  if (!days?.length || !Number.isFinite(needs)) return null
  const current = windowPercent(days)
  if (current != null && current >= needs) return { met: true, at: nowMs }

  const known = new Map(days.map(day => [day.date, day]))
  const todayStart = utcDayStart(nowMs)
  const newest = days[days.length - 1]
  if (dayMs(newest.date) !== todayStart) return null
  const stepMs = 10 * 60 * 1000

  for (let t = nowMs + stepMs; t <= nowMs + (WINDOW_DAYS + 1) * DAY_MS; t += stepMs) {
    const end = utcDayStart(t)
    let good = 0
    let total = 0
    for (let i = WINDOW_DAYS - 1; i >= 0; i--) {
      const start = end - i * DAY_MS
      const day = known.get(new Date(start).toISOString().slice(0, 10))
      if (start < todayStart) {
        if (day) { good += goodChecks(day); total += day.checks }
        continue
      }
      // Today: what's recorded so far plus the minutes still to come.
      const past = start === todayStart && day ? day : { checks: 0, pct: null }
      const from = start === todayStart ? nowMs : start
      const minutes = Math.max(0, Math.floor((Math.min(t, start + DAY_MS) - from) / 60000))
      good += goodChecks(past) + minutes
      total += past.checks + minutes
    }
    if (total && 100 * good / total >= needs) return { met: false, at: t }
  }
  return null
}

// Most recent days that weren't fully working, newest first.
export function recentBadDays(days, limit = 7) {
  return days.filter(day => day.pct != null && day.pct < 100).slice(-limit).reverse()
}
