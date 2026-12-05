'use client'
// « Combiner avec… » : composer une nouvelle séance en mettant bout à bout la
// séance ouverte et d'autres. Rien n'est modifié dans les séances choisies ;
// le serveur écrit une séance neuve où chaque source arrive sous une section à
// son nom (voir app/api/workouts/combine/route.ts).

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Modal } from '@/components/ui'
import { useToast } from '@/components/Toast'

interface Candidate { id: string; name: string; n: number }

export default function CombineModal({ current, onClose }: {
  current: { id: string; name: string }
  onClose: () => void
}) {
  const router = useRouter()
  const toast = useToast()
  const [candidats, setCandidats] = useState<Candidate[] | null>(null)
  // L'ORDRE des clics est l'ordre de la séance combinée : la séance ouverte en
  // tête, puis les autres dans l'ordre où on les coche. Le numéro affiché le dit.
  const [choisis, setChoisis] = useState<string[]>([])
  const [recherche, setRecherche] = useState('')
  const [nom, setNom] = useState('')
  const [nomTouche, setNomTouche] = useState(false)
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    // Mes séances et celles que j'ai enregistrées : ce sont les seules que je
    // peux recopier chez moi sans avoir à les rouvrir une par une.
    const lire = (f: string) => fetch(`/api/workouts?filter=${f}`).then(r => (r.ok ? r.json() : [])).catch(() => [])
    Promise.all([lire('mine'), lire('saved')]).then(([mine, saved]) => {
      const vus = new Set<string>([current.id])
      const liste: Candidate[] = []
      for (const w of [...mine, ...saved] as { id: string; name: string; movements?: unknown[] }[]) {
        if (!w?.id || vus.has(w.id)) continue
        vus.add(w.id)
        liste.push({ id: w.id, name: w.name, n: w.movements?.length ?? 0 })
      }
      setCandidats(liste)
    })
  }, [current.id])

  const parId = useMemo(() => new Map((candidats ?? []).map(c => [c.id, c])), [candidats])
  const nomParDefaut = [current.name, ...choisis.map(id => parId.get(id)?.name ?? '')].filter(Boolean).join(' + ')
  const nomFinal = nomTouche ? nom : nomParDefaut

  const basculer = (id: string) => setChoisis(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])

  const visibles = (candidats ?? []).filter(c => c.name.toLowerCase().includes(recherche.trim().toLowerCase()))

  const creer = async () => {
    if (choisis.length === 0) return
    setEnvoi(true)
    const res = await fetch('/api/workouts/combine', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [current.id, ...choisis], name: nomFinal.trim() || undefined }),
    }).catch(() => null)
    if (!res?.ok) {
      setEnvoi(false)
      toast('La séance combinée n\'a pas pu être créée.', 'error')
      return
    }
    const { id } = await res.json()
    toast('Séance combinée créée ✓')
    router.push(`/workouts/${id}`)
  }

  return (
    <Modal onClose={onClose} maxWidth={460}>
      <div style={{ padding: 'var(--sp-5)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
        <div>
          <div className="display" style={{ fontSize: 'var(--fs-h2)', fontWeight: 700 }}>Combiner avec…</div>
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>
            Une nouvelle séance, faite de « {current.name} » puis des séances cochées, dans l&apos;ordre où tu les coches.
            Chacune garde ses blocs, sous une section à son nom. Les originales ne changent pas.
          </div>
        </div>

        <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Chercher une séance…"
          style={{ padding: '8px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', outline: 'none' }} />

        <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {candidats === null && <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>Chargement…</div>}
          {candidats !== null && visibles.length === 0 && (
            <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>Aucune autre séance.</div>
          )}
          {visibles.map(c => {
            const rang = choisis.indexOf(c.id)
            const pris = rang !== -1
            return (
              <button key={c.id} onClick={() => basculer(c.id)} aria-pressed={pris}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', textAlign: 'left', cursor: 'pointer',
                  borderRadius: 'var(--r-sm)', border: `1px solid ${pris ? 'var(--crimson)' : 'var(--border)'}`,
                  background: pris ? 'var(--crimson-ghost)' : 'transparent', color: 'var(--text-primary)',
                }}>
                {/* Le numéro de passage : 1 est la séance ouverte, toujours en tête. */}
                <span style={{
                  width: 22, height: 22, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 11, fontWeight: 800,
                  border: `1px solid ${pris ? 'var(--crimson)' : 'var(--border-plus)'}`,
                  color: pris ? 'var(--crimson-bright)' : 'var(--text-dim)',
                }}>{pris ? rang + 2 : ''}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-sm)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                <span style={{ fontSize: 11, color: 'var(--text-dim)', flexShrink: 0 }}>{c.n} mvt{c.n > 1 ? 's' : ''}</span>
              </button>
            )
          })}
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.4, marginBottom: 5 }}>NOM DE LA NOUVELLE SÉANCE</label>
          <input value={nomFinal} onChange={e => { setNom(e.target.value); setNomTouche(true) }}
            style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', outline: 'none' }} />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={creer} disabled={choisis.length === 0 || envoi}
            style={{ flex: 1, padding: '10px 16px', borderRadius: 'var(--r-sm)', border: 'none', background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 700, fontSize: 'var(--fs-body)', cursor: choisis.length === 0 || envoi ? 'not-allowed' : 'pointer', opacity: choisis.length === 0 ? 0.5 : 1 }}>
            {envoi ? 'Création…' : choisis.length === 0 ? 'Coche au moins une séance' : `Créer · ${choisis.length + 1} séances`}
          </button>
          <button onClick={onClose}
            style={{ padding: '9px 14px', borderRadius: 'var(--r-sm)', border: 'none', background: 'none', color: 'var(--text-muted)', fontWeight: 600, fontSize: 'var(--fs-sm)', cursor: 'pointer' }}>
            Annuler
          </button>
        </div>
      </div>
    </Modal>
  )
}
