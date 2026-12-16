import { getLocale, t } from './i18n'

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

/** 1536 → "1.5 KB" (en) / "1,5 KB" (pt-BR). Base 1024, uma casa decimal a partir de KB. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  let i = 0
  let v = bytes
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024
    i++
  }
  const digits = i === 0 ? 0 : v >= 100 ? 0 : 1
  return `${v.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${UNITS[i]}`
}

export function formatSpeed(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`
}

/** 3725 → "1 h 02 min"; 95 → "1 min 35 s"; null → "calculating" / "calculando". */
export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return t().common.calculating
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  if (m > 0) return `${m} min ${String(r).padStart(2, '0')} s`
  return `${r} s`
}

/** 29.1 → "29" (digits 0) / "29,1" em pt-BR (digits 1). */
export function formatNumber(v: number, digits: number): string {
  return v.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function formatPercent(fraction: number): string {
  const p = Math.min(100, Math.max(0, fraction * 100))
  const opts = { maximumFractionDigits: 1, minimumFractionDigits: 1 }
  return (p >= 99.95 && fraction < 1 ? 99.9 : p).toLocaleString(getLocale(), opts)
}

/** "2026-12-09T16:09:21Z" → "Dec 9, 2026" / "9 dez 2026" (data local). Vazio/ inválido → "". */
export function formatDate(iso: string): string {
  const d = new Date(iso)
  if (!iso || Number.isNaN(d.getTime())) return ''
  const c = t().common
  return c.date(d.getDate(), c.months[d.getMonth()], d.getFullYear())
}

/** Local date and time: "Dec 11, 2026, 6:32 PM" / "11 dez 2026 às 18:32". Invalid → "". */
export function formatDateTime(ms: number): string {
  const d = new Date(ms)
  if (!Number.isFinite(ms) || Number.isNaN(d.getTime())) return ''
  const time = d.toLocaleTimeString(getLocale(), { hour: 'numeric', minute: '2-digit' })
  return t().common.dateTime(formatDate(d.toISOString()), time)
}

/** Há quanto tempo: "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias" (ou em inglês); mais de 30 dias → a data. */
export function formatAgo(when: string | number, now = Date.now()): string {
  const at = typeof when === 'number' ? when : new Date(when).getTime()
  if (!Number.isFinite(at)) return ''
  const s = Math.max(0, Math.round((now - at) / 1000))
  const c = t().common
  if (s < 60) return c.now
  const min = Math.floor(s / 60)
  if (min < 60) return c.minutesAgo(min)
  const h = Math.floor(min / 60)
  if (h < 24) return c.hoursAgo(h)
  const dias = Math.floor(h / 24)
  if (dias === 1) return c.yesterday
  if (dias <= 30) return c.daysAgo(dias)
  return formatDate(new Date(at).toISOString())
}
