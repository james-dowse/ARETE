'use client'
import TypeIcon from '@/components/TypeIcon'
import { useState, useEffect, useCallback, useRef } from 'react'
import { Search, X, Heart, Shuffle } from 'lucide-react'
import { BIO_TYPES, COMPLEXITIES, EQUIPMENT_TYPES, BIO_TYPE_COLORS, BIO_TYPE_ICONS, COMPLEXITY_COLORS, EQUIPMENT_ICONS } from '@/lib/types'

export interface PickableMovement {
  id: string
  name: string
  bioType: string
  complexity: string
  equipment?: string | null
  description?: string | null
  videoUrl?: string | null
}

interface Props {
  currentName: string
  currentId?: string   // si fourni, le mouvement est marqué « Actuel » et non sélectionnable
  // Mouvements déjà présents dans la séance : masqués de la liste. Proposer un
  // exercice qu'on a déjà mis ailleurs dans la séance fabriquait des doublons
  // à chaque ajout. Le mouvement « Actuel » (remplacement) reste affiché.
  excludeIds?: string[]
  onPick: (m: PickableMovement) => void
  onClose: () => void
  // Panneau posé dans la page (colonne « Syllabus » du générateur sur grand
  // écran) au lieu d'une fenêtre : pas de voile, pas de focus forcé, filtres
  // repliés. `title` remplace alors l'en-tête « Choisir un mouvement ».
  inline?: boolean
  title?: string
}

function Chip({ active, color, onClick, children }: {
  active: boolean; color: string; onClick: () => void; children: React.ReactNode
}) {
  return (
    <button onClick={onClick} style={{
      padding: '3px 10px', borderRadius: 20, fontSize: 11, cursor: 'pointer',
      border: `1px solid ${active ? (color || 'var(--text-primary)') : 'var(--border)'}`,
      background: active ? (color ? `${color}18` : 'rgba(0,0,0,0.08)') : 'var(--bg-elevated)',
      color: active ? (color || 'var(--text-primary)') : 'var(--text-muted)',
      fontWeight: active ? 600 : 400,
    }}>
      {children}
    </button>
  )
}

export default function LibraryPicker({ currentName, currentId, excludeIds, onPick, onClose, inline = false, title }: Props) {
  const [filtresOuverts, setFiltresOuverts] = useState(!inline)
  const exclus = new Set((excludeIds ?? []).filter(id => id !== currentId))
  const [search, setSearch] = useState('')
  // Multi-sélection : un ensemble vide = pas de restriction sur ce critère
  const [bioFilter, setBioFilter] = useState<Set<string>>(new Set())
  const [complexityFilter, setComplexityFilter] = useState<Set<string>>(new Set())
  const [equipmentFilter, setEquipmentFilter] = useState<Set<string>>(new Set())
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [results, setResults] = useState<PickableMovement[]>([])
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [showCustomForm, setShowCustomForm] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customVideo, setCustomVideo] = useState('')
  const [customError, setCustomError] = useState('')
  const [creatingCustom, setCreatingCustom] = useState(false)

  const toggle = (set: Set<string>, setSet: (s: Set<string>) => void, value: string) => {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    setSet(next)
  }

  const doFetch = useCallback(async () => {
    setLoading(true)
    const p = new URLSearchParams()
    if (bioFilter.size) p.set('bioType', [...bioFilter].join(','))
    if (complexityFilter.size) p.set('complexity', [...complexityFilter].join(','))
    if (equipmentFilter.size) p.set('equipment', [...equipmentFilter].join(','))
    if (search) p.set('search', search)
    if (favoritesOnly) p.set('favorites', '1')
    const res = await fetch(`/api/movements?${p}`)
    setResults(await res.json())
    setLoading(false)
  }, [bioFilter, complexityFilter, equipmentFilter, search, favoritesOnly])

  useEffect(() => { const t = setTimeout(doFetch, 200); return () => clearTimeout(t) }, [doFetch])
  useEffect(() => { if (!inline) inputRef.current?.focus() }, [inline])

  // Tirage aléatoire dans l'ensemble déjà filtré (mêmes critères que la liste
  // affichée : types, niveau, équipement, favoris, recherche) — l'aléatoire
  // n'est plus un bouton à part, juste une façon de choisir dans ce même picker.
  const handleRandomPick = () => {
    // Jamais un mouvement déjà dans la séance (ni l'actuel) : un tirage qui
    // retombait sur la liste complète quand tout était exclu fabriquait le
    // doublon que l'exclusion devait empêcher. Plus rien de distinct : rien.
    const pool = results.filter(m => m.id !== currentId && !exclus.has(m.id))
    const pick = pool[Math.floor(Math.random() * pool.length)]
    if (pick) onPick(pick)
  }

  const handleCreateCustom = async () => {
    const name = customName.trim()
    if (!name) { setCustomError('Nom requis'); return }
    setCreatingCustom(true)
    setCustomError('')
    try {
      const res = await fetch('/api/movements/custom', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, videoUrl: customVideo.trim() || undefined }),
      })
      const data = await res.json()
      if (!res.ok) { setCustomError(data.error || 'Erreur'); return }
      onPick(data)
    } catch {
      setCustomError('Erreur réseau')
    } finally {
      setCreatingCustom(false)
    }
  }

  const nbFiltres = bioFilter.size + complexityFilter.size + equipmentFilter.size
  const contenu = (
    <>
        {/* Header */}
        <div style={{ padding: '16px 20px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{title ?? 'Choisir un mouvement'}</div>
            {currentName && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>
                Remplace : <span style={{ color: 'var(--text-primary)' }}>{currentName}</span>
              </div>
            )}
          </div>
          {(!inline || currentName) && (
            <button onClick={onClose} aria-label={inline ? 'Annuler le remplacement' : 'Fermer'} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}>
              <X size={17} />
            </button>
          )}
        </div>

        {/* Source tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)' }}>
          <button
            onClick={() => setFavoritesOnly(false)}
            style={{
              flex: 1, padding: '9px 12px', background: 'none', border: 'none',
              borderBottom: `2px solid ${!favoritesOnly ? 'var(--accent)' : 'transparent'}`,
              color: !favoritesOnly ? 'var(--text-primary)' : 'var(--text-muted)',
              fontWeight: !favoritesOnly ? 700 : 400, fontSize: 13, cursor: 'pointer',
              transition: 'color 0.15s',
            }}
          >
            Tous les mouvements
          </button>
          <button
            onClick={() => setFavoritesOnly(true)}
            style={{
              flex: 1, padding: '9px 12px', background: 'none', border: 'none',
              borderBottom: `2px solid ${favoritesOnly ? 'var(--red)' : 'transparent'}`,
              color: favoritesOnly ? 'var(--red)' : 'var(--text-muted)',
              fontWeight: favoritesOnly ? 700 : 400, fontSize: 13, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
              transition: 'color 0.15s',
            }}
          >
            <Heart size={13} fill={favoritesOnly ? 'currentColor' : 'none'} />
            Mes favoris
          </button>
        </div>

        {/* Filters */}
        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: inline ? 'wrap' : undefined }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, padding: '6px 11px', flex: 1, minWidth: inline ? 150 : undefined }}>
              <Search size={13} color="var(--text-muted)" />
              <input
                ref={inputRef}
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={favoritesOnly ? 'Rechercher dans mes favoris…' : 'Rechercher…'}
                style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 13, flex: 1 }}
              />
              {search && <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={11} color="var(--text-muted)" /></button>}
            </div>
            <button onClick={handleRandomPick} disabled={results.length === 0}
              title="Tirer un mouvement au hasard parmi les résultats filtrés"
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: 'var(--gold-ghost)', border: '1px solid var(--gold-border)', borderRadius: 8, color: 'var(--gold)', fontSize: 12.5, fontWeight: 700, cursor: results.length === 0 ? 'default' : 'pointer', opacity: results.length === 0 ? 0.5 : 1, whiteSpace: 'nowrap' }}>
              <Shuffle size={13} /> Aléatoire
            </button>
          </div>
          {inline && (
            <button onClick={() => setFiltresOuverts(o => !o)} aria-expanded={filtresOuverts}
              style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', fontSize: 12, fontWeight: 600 }}>
              {filtresOuverts ? 'Masquer les filtres' : `Filtres${nbFiltres ? ` (${nbFiltres})` : ''}`}
            </button>
          )}
          {filtresOuverts && <>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {bioFilter.size > 0 && <Chip active={false} color="" onClick={() => setBioFilter(new Set())}>✕ Tous</Chip>}
            {BIO_TYPES.map(bt => (
              <Chip key={bt} active={bioFilter.has(bt)} color={BIO_TYPE_COLORS[bt]} onClick={() => toggle(bioFilter, setBioFilter, bt)}>
                <TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}
              </Chip>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {complexityFilter.size > 0 && <Chip active={false} color="" onClick={() => setComplexityFilter(new Set())}>✕ Tous niveaux</Chip>}
            {COMPLEXITIES.map(c => (
              <Chip key={c} active={complexityFilter.has(c)} color={COMPLEXITY_COLORS[c]} onClick={() => toggle(complexityFilter, setComplexityFilter, c)}>
                {c}
              </Chip>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {equipmentFilter.size > 0 && <Chip active={false} color="" onClick={() => setEquipmentFilter(new Set())}>✕ Tout équipement</Chip>}
            {EQUIPMENT_TYPES.map(eq => (
              <Chip key={eq} active={equipmentFilter.has(eq)} color="" onClick={() => toggle(equipmentFilter, setEquipmentFilter, eq)}>
                {EQUIPMENT_ICONS[eq]} {eq}
              </Chip>
            ))}
          </div>
          </>}
        </div>

        {/* Results */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 10px' }}>
          {loading && <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>Chargement…</div>}
          {!loading && results.length === 0 && (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              {favoritesOnly
                ? (<><Heart size={28} strokeWidth={1.2} color="var(--text-dim)" /><span>Aucun favori pour l&apos;instant — ouvre la fiche d&apos;un mouvement et clique ♥ pour l&apos;ajouter.</span></>)
                : 'Aucun résultat'
              }
            </div>
          )}
          {!loading && !favoritesOnly && !showCustomForm && (
            <button onClick={() => { setShowCustomForm(true); setCustomName(search) }}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px', marginTop: 4, background: 'none', border: '1px dashed var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
              + Mouvement personnalisé (nom + vidéo, pour cette séance)
            </button>
          )}
          {showCustomForm && (
            <div style={{ padding: 12, marginTop: 4, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                autoFocus
                value={customName}
                onChange={e => setCustomName(e.target.value)}
                placeholder="Nom du mouvement"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 7, padding: '8px 10px', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
              />
              <input
                value={customVideo}
                onChange={e => setCustomVideo(e.target.value)}
                placeholder="Lien vidéo (optionnel)"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 7, padding: '8px 10px', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
              />
              {customError && <div style={{ fontSize: 12, color: 'var(--red)' }}>{customError}</div>}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={() => { setShowCustomForm(false); setCustomError('') }}
                  style={{ padding: '7px 14px', background: 'none', border: '1px solid var(--border)', borderRadius: 7, color: 'var(--text-muted)', fontSize: 12.5, cursor: 'pointer' }}>
                  Annuler
                </button>
                <button onClick={handleCreateCustom} disabled={creatingCustom || !customName.trim()}
                  style={{ padding: '7px 14px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 7, fontSize: 12.5, fontWeight: 700, cursor: creatingCustom ? 'default' : 'pointer', opacity: !customName.trim() ? 0.6 : 1 }}>
                  {creatingCustom ? '…' : 'Ajouter'}
                </button>
              </div>
            </div>
          )}
          {!loading && exclus.size > 0 && results.some(m => exclus.has(m.id)) && (
            <div style={{ fontSize: 11, color: 'var(--text-dim)', padding: '2px 10px 6px' }}>
              {results.filter(m => exclus.has(m.id)).length} déjà dans la séance, masqué{results.filter(m => exclus.has(m.id)).length > 1 ? 's' : ''}
            </div>
          )}
          {!loading && results.filter(m => !exclus.has(m.id)).map(m => {
            const isCurrent = currentId != null && m.id === currentId
            return (
            <button key={m.id} onClick={() => { if (!isCurrent) onPick(m) }}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: '9px 10px', borderRadius: 8,
                background: isCurrent ? 'var(--accent-dim)' : 'transparent',
                border: `1px solid ${isCurrent ? 'var(--border)' : 'transparent'}`,
                cursor: isCurrent ? 'default' : 'pointer', marginBottom: 2, textAlign: 'left',
                transition: 'background 0.1s',
              }}
              onMouseEnter={e => { if (!isCurrent) { e.currentTarget.style.background = 'var(--bg-elevated)'; e.currentTarget.style.borderColor = 'var(--border)' } }}
              onMouseLeave={e => { if (!isCurrent) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent' } }}
            >
              <div style={{ width: 32, height: 32, borderRadius: 8, background: `${BIO_TYPE_COLORS[m.bioType] || '#000'}12`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0 }}>
                <TypeIcon type={m.bioType} fallback={BIO_TYPE_ICONS[m.bioType] || '⚡'} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</div>
                <div style={{ fontSize: 11, marginTop: 2 }}>
                  <span style={{ color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)' }}>{m.bioType}</span>
                  <span style={{ color: 'var(--text-dim)' }}> · </span>
                  <span style={{ color: COMPLEXITY_COLORS[m.complexity] || 'var(--text-muted)' }}>{m.complexity}</span>
                  {m.equipment && (
                    <>
                      <span style={{ color: 'var(--text-dim)' }}> · </span>
                      <span style={{ color: 'var(--text-dim)' }}>{EQUIPMENT_ICONS[m.equipment] || '🔧'} {m.equipment}</span>
                    </>
                  )}
                </div>
              </div>
              {isCurrent && <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>Actuel</span>}
            </button>
          )})}
        </div>

        {!inline && (
        <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ padding: '7px 16px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>
            Annuler
          </button>
        </div>
        )}
    </>
  )

  if (inline) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%', minHeight: 0 }}>
        {contenu}
      </div>
    )
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={onClose} className="overlay-in" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
      <div className="modal-in" style={{
        position: 'relative', zIndex: 1,
        background: 'var(--bg-card)', border: '1px solid var(--gold-border)', borderRadius: 'var(--r-lg)',
        width: 560, maxWidth: 'calc(100vw - 32px)', maxHeight: '82vh', display: 'flex', flexDirection: 'column',
        overflow: 'hidden', boxShadow: 'var(--elev-3)',
      }}>
        {contenu}
      </div>
    </div>
  )
}
