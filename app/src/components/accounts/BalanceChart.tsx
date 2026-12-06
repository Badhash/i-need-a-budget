// Courbe de solde explorable : au doigt (glisser, iOS/mobile) ou a la souris
// (survol, desktop), un curseur suit la courbe jour par jour et l'appelant
// affiche le solde du jour pointe. Au relachement, retour au solde actuel.

import { useCallback, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { AccountStats } from '@/lib/accounts'
import { addDays, fmtEUR, today } from '@/lib/format'
import { haptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'
import { SPARK_H, SPARK_W, monotonePath, sparkPoints, toneColor, type SparklineTone } from './Sparkline'

const W = SPARK_W
const H = SPARK_H

interface BalanceChartProps {
  /** Soldes jour par jour, du plus ancien a aujourd'hui. */
  values: number[]
  /** Jour pointe (index dans values), null au repos. */
  index: number | null
  onScrub: (index: number | null) => void
  /** Clic sans glisser (desktop : ouvrir les transactions du compte). */
  onActivate?: () => void
  tone?: SparklineTone
  /**
   * Tout geste parti de la courbe l'explore (feuille : aucun defilement a
   * proteger). Sinon le defilement vertical de la page reste possible.
   */
  lockScroll?: boolean
  strokeWidth?: number
  className?: string
}

export function BalanceChart({
  values,
  index,
  onScrub,
  onActivate,
  tone = 'accent',
  lockScroll = false,
  strokeWidth = 2,
  className,
}: BalanceChartProps) {
  const id = useId().replace(/:/g, '')
  // Zone de trace (le conteneur peut deborder en marge de toucher via padding).
  const ref = useRef<HTMLDivElement>(null)
  // Pointeur tactile (ou stylet) en cours d'exploration ; la souris explore au survol.
  const pointer = useRef<number | null>(null)
  const sent = useRef<number | null>(null)
  const geo = useMemo(() => {
    if (values.length < 2) return null
    const pts = sparkPoints(values)
    return { pts, line: monotonePath(pts) }
  }, [values])

  if (!geo) return <div aria-hidden className={className} />

  const emit = (i: number | null) => {
    if (i === sent.current) return
    sent.current = i
    onScrub(i)
  }
  const indexAt = (clientX: number): number | null => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || r.width === 0) return null
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    return Math.round(t * (values.length - 1))
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return
    pointer.current = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    emit(indexAt(e.clientX))
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || pointer.current === e.pointerId) emit(indexAt(e.clientX))
  }
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return
    pointer.current = null
    emit(null)
  }
  const onPointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') emit(null)
  }

  const active = index !== null && index >= 0 && index < geo.pts.length
  const [px, py] = geo.pts[active ? index : geo.pts.length - 1]!
  const color = toneColor(tone)
  const left = `${(px / W) * 100}%`
  const top = `${(py / H) * 100}%`

  return (
    <div
      aria-hidden
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onPointerLeave={onPointerLeave}
      onClick={onActivate}
      className={cn(
        'relative animate-fade-in select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none]',
        lockScroll ? 'touch-none' : 'touch-pan-y',
        onActivate && 'cursor-pointer',
        className,
      )}
    >
      <div ref={ref} className="relative h-full w-full">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible">
          <defs>
            <linearGradient id={`${id}-fill`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={H}>
              <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.24 }} />
              <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
            </linearGradient>
            {/* Le trait s'intensifie jusqu'au jour pointe (aujourd'hui au repos). */}
            <linearGradient
              id={`${id}-stroke`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2={Math.max(active ? px : W, 1)}
              y2="0"
            >
              <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.35 }} />
              <stop offset="70%" style={{ stopColor: color, stopOpacity: 0.9 }} />
              <stop offset="100%" style={{ stopColor: color, stopOpacity: 1 }} />
            </linearGradient>
            <clipPath id={`${id}-past`}>
              <rect x={-2} y={-H} width={(active ? px : W) + 2} height={H * 3} />
            </clipPath>
            <clipPath id={`${id}-rest`}>
              <rect x={active ? px : W} y={-H} width={W + 2} height={H * 3} />
            </clipPath>
          </defs>
          <path
            d={`${geo.line}L${W},${H}L0,${H}Z`}
            fill={`url(#${id}-fill)`}
            stroke="none"
            clipPath={`url(#${id}-past)`}
          />
          <path
            d={geo.line}
            fill="none"
            stroke={`url(#${id}-stroke)`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            clipPath={`url(#${id}-past)`}
          />
          {active && (
            // Apres le jour pointe : la suite de l'histoire, en retrait.
            <path
              d={geo.line}
              fill="none"
              style={{ stroke: toneColor('neutral', 0.35) }}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              clipPath={`url(#${id}-rest)`}
            />
          )}
        </svg>
        {active && (
          <span
            className="pointer-events-none absolute -bottom-1 -top-1 w-px -translate-x-1/2"
            style={{
              left,
              background: `linear-gradient(to bottom, transparent, ${toneColor(tone, 0.5)} 25%, ${toneColor(tone, 0.5)} 75%, transparent)`,
            }}
          />
        )}
        <span className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={{ left, top }}>
          <span
            className={cn(
              'block rounded-full transition-[width,height,box-shadow] duration-150 ease-spring motion-reduce:transition-none',
              active ? 'h-3 w-3' : 'h-2 w-2',
            )}
            style={{
              backgroundColor: color,
              boxShadow: active
                ? `0 0 0 3px rgb(var(--surface)), 0 0 0 9px ${toneColor(tone, 0.18)}`
                : '0 0 0 3px rgb(var(--surface))',
            }}
          />
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Etat d'exploration partage par la feuille (mobile) et la tuile (desktop)
// ---------------------------------------------------------------------------

export interface BalanceScrub {
  /** Jour pointe dans stats.daily, null au repos. */
  index: number | null
  /** Date ISO du jour pointe. */
  date: string | null
  /** Solde en fin de journee du jour pointe. */
  value: number | null
  onScrub: (index: number | null) => void
}

export function useBalanceScrub(stats: AccountStats | undefined): BalanceScrub {
  const [index, setIndex] = useState<number | null>(null)
  const month = useRef<string | null>(null)
  const from = stats?.dailyFrom
  const onScrub = useCallback(
    (i: number | null) => {
      setIndex(i)
      // Petit tic a chaque changement de mois (Android ; iOS l'ignore sans erreur).
      const m = i === null || !from ? null : addDays(from, i).slice(0, 7)
      if (m !== null && month.current !== null && m !== month.current) haptic(4)
      month.current = m
    },
    [from],
  )
  const daily = stats?.daily
  const valid = index !== null && daily !== undefined && from !== undefined && index < daily.length
  return {
    index: valid ? index : null,
    date: valid ? addDays(from, index) : null,
    value: valid ? daily[index]! : null,
    onScrub,
  }
}

const scrubDay = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})
const scrubDayYear = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** '2026-09-17' -> 'Mer. 17 septembre' (annee ajoutee hors annee courante), aujourd'hui -> 'Aujourd'hui'. */
export function fmtScrubDate(date: string, now: string = today()): string {
  if (date === now) return "Aujourd'hui"
  const d = new Date(`${date}T00:00:00Z`)
  const s = (date.slice(0, 4) === now.slice(0, 4) ? scrubDay : scrubDayYear).format(d)
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Ecart du solde pointe avec le solde actuel, en toutes lettres. */
export function fmtScrubDelta(value: number, current: number): string {
  const diff = current - value
  if (diff === 0) return "Comme aujourd'hui"
  return `${fmtEUR(Math.abs(diff))} de ${diff > 0 ? 'moins' : 'plus'} qu'aujourd'hui`
}
