'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus, Search } from 'lucide-react'
import { estimateWorkoutMinutes, type DurationBlock } from '@/lib/duration'

// Colonne de gauche de la fiche de séance sur grand écran (voir WorkoutsSplit).
//
// Volontairement plus légère que la liste complète (WorkoutsTabs) : ni filtres,
// ni tri, ni actions par carte — elle sert à passer d'une séance à l'autre sans
// revenir en arrière. Les filtres, le tri et l'onglet Coach restent sur
// /workouts. Elle lit les MÊMES réponses que la liste (/api/workouts?filter=…,
// projection WORKOUT_SELECT, sans avatar) : aucune requête nouvelle ni plus
// lourde, et une seule fois par visite puisque le layout reste monté d'une
// fiche à l'autre.

interface RailWorkout {
  id: string
  name: string
  movements: { sets?: number | null; reps?: string | null; duration?: number | null; rest?: number | null; blockId?: string | null; order?: number; movement: { bioType: string } }[]
  blocks?: DurationBlock[]
}

type Tab = 'mine' | 'community'

async function fetchList(filter: string): Promise<RailWorkout[]> {
  const r = await fetch(`/api/workouts?filter=${filter}`)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const data = await r.json()
  return Array.isArray(data) ? data : []
}

function minutes(w: RailWorkout): number {
  return estimateWorkoutMinutes(
    w.movements.map(m => ({ sets: m.sets, reps: m.reps, duration: m.duration, rest: m.rest, blockId: m.blockId, order: m.order, bioType: m.movement.bioType })),
    w.blocks,
  )
}

export default function WorkoutsRail({ currentId }: { currentId: string }) {
  const [tab, setTab] = useState<Tab>('mine')
  const [lists, setLists] = useState<Partial<Record<Tab, RailWorkout[]>>>({})
  const [error, setError] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (lists[tab]) return
    let vivant = true
    setError(false)
    const p = tab === 'mine'
      // Mêmes deux appels que l'onglet « Mes séances » de la liste : les
      // miennes puis celles que j'ai sauvegardées, sans doublon.
      ? Promise.all([fetchList('mine'), fetchList('saved')]).then(([a, b]) => {
          const seen = new Set(a.map(w => w.id))
          return [...a, ...b.filter(w => !seen.has(w.id))]
        })
      : fetchList('community')
    p.then(list => { if (vivant) setLists(prev => ({ ...prev, [tab]: list })) })
      .catch(() => { if (vivant) setError(true) })
    return () => { vivant = false }
  }, [tab, lists])

  const list = lists[tab]
  const shown = useMemo(() => {
    if (!list) return []
    const q = query.trim().toLowerCase()
    const filtered = q ? list.filter(w => w.name.toLowerCase().includes(q)) : list
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name))
  }, [list, query])

  return (
    <div className="wsplit-rail-inner">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp-3)' }}>
        <h2 className="r-h1" style={{ margin: 0, fontSize: 'var(--fs-h2)' }}>Séances</h2>
        {/* Secondaire, pas orange : sur la fiche, l'action du moment est
            « Démarrer ». Créer une séance passe par le générateur. */}
        <Link href="/generator" className="btn btn-sm btn-secondary" style={{ textDecoration: 'none' }}>
          <Plus size={14} /> Nouvelle
        </Link>
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', height: 40, padding: '0 var(--sp-3)', borderRadius: 'var(--r-sm)', background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
        <Search size={15} color="var(--text-dim)" aria-hidden />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Rechercher une séance"
          aria-label="Rechercher une séance"
          style={{ flex: 1, minWidth: 0, background: 'none', border: 0, outline: 0, color: 'var(--text-primary)', font: 'inherit', fontSize: 'var(--fs-body)' }}
        />
      </label>

      <div role="tablist" aria-label="Listes de séances" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--sp-1)', padding: 'var(--sp-1)', borderRadius: 'var(--r-sm)', background: 'var(--bg-elevated)' }}>
        {([['mine', 'Mes séances'], ['community', 'Communauté']] as const).map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            style={{
              height: 32, border: 0, borderRadius: 'var(--r-xs)', cursor: 'pointer',
              background: tab === t ? 'var(--btn-2)' : 'transparent',
              color: tab === t ? 'var(--text-primary)' : 'var(--text-muted)',
              font: 'inherit', fontSize: 'var(--fs-sm)', fontWeight: 600,
            }}>
            {label}
          </button>
        ))}
      </div>

      <nav aria-label="Séances" className="wsplit-rail-list">
        {error && <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>Impossible de charger la liste.</div>}
        {!error && !list && <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>Chargement…</div>}
        {list && shown.length === 0 && (
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>{query ? 'Aucune séance ne correspond.' : 'Aucune séance.'}</div>
        )}
        {shown.map(w => {
          const active = w.id === currentId
          const types = Array.from(new Set(w.movements.map(m => m.movement.bioType))).slice(0, 3)
          return (
            <Link key={w.id} href={`/workouts/${w.id}`} aria-current={active ? 'page' : undefined}
              className={active ? 'card' : 'wsplit-rail-item'}
              style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 'var(--sp-3) var(--sp-4)', borderRadius: 'var(--r-md)', textDecoration: 'none', color: 'var(--text-primary)' }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--sp-2)' }}>
                <span style={{ fontSize: 'var(--fs-body)', fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span>
                {active && <span aria-hidden style={{ flexShrink: 0, width: 8, height: 8, borderRadius: 'var(--r-full)', background: 'var(--accent)' }} />}
              </span>
              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                ≈ {minutes(w)} min · {w.movements.length} mouvement{w.movements.length > 1 ? 's' : ''}
              </span>
              {types.length > 0 && (
                <span style={{ display: 'flex', gap: 'var(--sp-1)', flexWrap: 'wrap' }}>
                  {types.map(t => (
                    <span key={t} style={{ fontSize: 'var(--fs-micro)', fontWeight: 600, padding: '2px 8px', borderRadius: 'var(--r-full)', background: active ? 'var(--bg-elevated)' : 'var(--btn-2)', color: 'var(--text-muted)' }}>{t}</span>
                  ))}
                </span>
              )}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
