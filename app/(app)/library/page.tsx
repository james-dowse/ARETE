'use client'
import TypeIcon, { aUnPictogramme } from '@/components/TypeIcon'
import MovementModal from '@/components/MovementModal'
import { BIO_TYPES, COMPLEXITIES, EQUIPMENT_TYPES, BIO_TYPE_COLORS, BIO_TYPE_ICONS, COMPLEXITY_COLORS, EQUIPMENT_ICONS } from '@/lib/types'
import { useState, useEffect, useCallback, useRef } from 'react'
import { Search, X, Star, BookOpen, ArrowUpDown, ChevronDown, ChevronUp } from 'lucide-react'
import FilterPanel, { FilterGroup, type ActiveFilter } from '@/components/FilterPanel'
import { readableAccent } from '@/lib/color'
import { youtubeThumbnail, thumbnailSrcSet } from '@/lib/video'
import { useToast } from '@/components/Toast'

type SortOption = 'name' | 'name-desc' | 'complexity' | 'complexity-desc'

const SORT_LABELS: Record<SortOption, string> = {
  name: 'Nom (A→Z)',
  'name-desc': 'Nom (Z→A)',
  complexity: 'Difficulté ↑',
  'complexity-desc': 'Difficulté ↓',
}

interface Movement {
  id: string
  name: string
  bioType: string
  complexity: string
  equipment?: string | null
  description?: string | null
  videoUrl?: string | null
}

export default function LibraryPage() {
  const [movements, setMovements] = useState<Movement[]>([])
  const [loading, setLoading] = useState(true)
  const [echec, setEchec] = useState(false)
  const [search, setSearch] = useState('')
  // Multi-sélection : un ensemble vide = pas de restriction sur ce critère
  const [bioFilters, setBioFilters] = useState<Set<string>>(new Set())
  const [complexityFilters, setComplexityFilters] = useState<Set<string>>(new Set())
  const [equipmentFilters, setEquipmentFilters] = useState<Set<string>>(new Set())
  const [sortBy, setSortBy] = useState<SortOption>('name')
  // On stocke les sections REPLIÉES : une typologie qui apparaît (nouveau filtre,
  // nouvelle donnée) est donc dépliée par défaut, sans avoir à l'enregistrer.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  // Sans recherche ni filtre, c'est l'inverse : tout est replié sauf le premier
  // groupe. Rendre les 376 mouvements d'un coup coûtait plus de 6 000 nœuds et
  // près de 300 images pour un écran qui n'en montre qu'une dizaine. null = la
  // valeur par défaut (premier groupe ouvert), tant qu'on n'a rien touché.
  const [openGroups, setOpenGroups] = useState<Set<string> | null>(null)

  const toggleInSet = (set: Set<string>, setSet: (s: Set<string>) => void, value: string) => {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    setSet(next)
  }
  const [selectedMovementId, setSelectedMovementId] = useState<string | null>(null)
  const [favIds, setFavIds] = useState<Set<string>>(new Set())
  const [favsEchec, setFavsEchec] = useState(false)
  const [tab, setTab] = useState<'all' | 'favorites'>('all')
  const toast = useToast()

  // Chargement des favoris.
  //
  // L'appel était suivi d'un `.catch(() => {})` : en cas d'échec, toutes les
  // étoiles s'affichaient vides et rien ne le signalait. L'utilisateur
  // rappuyait pour « remettre » un favori qu'il croyait perdu — et comme
  // /api/favorites BASCULE, le serveur le SUPPRIMAIT. Un échec de lecture
  // détruisait donc des données. Désormais l'échec est visible (bandeau +
  // étoiles grisées) et toute modification est refusée tant qu'on ne connaît
  // pas l'état réel.
  const chargerFavoris = useCallback(async () => {
    try {
      const res = await fetch('/api/favorites')
      if (!res.ok) throw new Error(String(res.status))
      const ids = await res.json()
      if (!Array.isArray(ids)) throw new Error('réponse inattendue')
      setFavIds(new Set(ids as string[]))
      setFavsEchec(false)
    } catch {
      setFavsEchec(true)
    }
  }, [])

  useEffect(() => { chargerFavoris() }, [chargerFavoris])

  // bioType/complexity/equipment sont désormais filtrés côté client (multi-sélection) :
  // seule la recherche texte reste envoyée au serveur.
  // La marque du terme chargé vit ici, au-dessus de fetchMovements, parce que
  // c’est lui qui doit pouvoir la relâcher en cas d’échec.
  const termeCharge = useRef<string | null>(null)

  const fetchMovements = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    try {
      const res = await fetch(`/api/movements?${params}`)
      if (!res.ok) throw new Error(String(res.status))
      setMovements(await res.json())
      setEchec(false)
    } catch {
      // Sans ce relâchement, la garde de l’effet ci-dessous interdirait de
      // redemander ce terme tant que le composant reste monté : un creux de
      // réseau gelait la recherche sur ce mot jusqu’au rechargement complet.
      // L’application est une PWA avec une page hors ligne : une requête qui
      // tombe est un cas de marche normale, pas un imprévu.
      termeCharge.current = null
      setEchec(true)
    } finally {
      setLoading(false)
    }
  }, [search])

  // Le terme déjà chargé ne se redemande pas. Ce garde couvre deux cas d'un
  // coup : le premier passage, où il n'y a rien à débouncer — la page demande
  // ses données tout de suite — et le double montage de StrictMode en dev, qui
  // rejoue l'effet sur la même ref et reprogrammerait sinon un fetch inutile
  // 300 ms plus tard. La ref est déclarée plus haut, avec fetchMovements.
  useEffect(() => {
    if (termeCharge.current === search) return
    if (termeCharge.current === null) {
      termeCharge.current = search
      fetchMovements()
      return
    }
    // Frappe de l'utilisateur : là, l'anti-rebond a un sens.
    const t = setTimeout(() => {
      termeCharge.current = search
      fetchMovements()
    }, 300)
    return () => clearTimeout(t)
  }, [fetchMovements, search])

  const toggleFav = async (id: string) => {
    // On ne touche pas aux favoris quand on ne sait pas lesquels sont posés :
    // l'appel BASCULE, donc un clic sur une étoile faussement vide retire le
    // favori au lieu de l'ajouter.
    if (favsEchec) { toast('Favoris indisponibles — recharge la liste avant de les modifier', 'error'); return }
    try {
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ movementId: id }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const data = await res.json()
      // Sur un 401, le corps est `{ error }` : `data.favorited` valait undefined
      // et l'étoile s'éteignait alors que rien n'avait bougé en base.
      if (typeof data?.favorited !== 'boolean') throw new Error('réponse inattendue')
      setFavIds(prev => {
        const next = new Set(prev)
        if (data.favorited) next.add(id)
        else next.delete(id)
        return next
      })
    } catch {
      setFavsEchec(true)
      toast('Favori non enregistré', 'error')
    }
  }

  // Tri par pertinence quand une recherche est active, alphabétique sinon
  const relevanceScore = (name: string, q: string): number => {
    const n = name.toLowerCase()
    const s = q.toLowerCase().trim()
    if (!s) return 0
    if (n === s) return 3
    if (n.startsWith(s)) return 2
    if (n.includes(` ${s}`) || n.includes(`-${s}`)) return 1
    return 0
  }

  const complexityRank = (c: string) => {
    const i = COMPLEXITIES.indexOf(c)
    return i === -1 ? COMPLEXITIES.length : i
  }

  const sortComparator = (a: Movement, b: Movement) => {
    switch (sortBy) {
      case 'name-desc': return b.name.localeCompare(a.name)
      case 'complexity': {
        const d = complexityRank(a.complexity) - complexityRank(b.complexity)
        return d !== 0 ? d : a.name.localeCompare(b.name)
      }
      case 'complexity-desc': {
        const d = complexityRank(b.complexity) - complexityRank(a.complexity)
        return d !== 0 ? d : a.name.localeCompare(b.name)
      }
      case 'name':
      default: return a.name.localeCompare(b.name)
    }
  }

  // La pertinence de recherche prime sur le tri choisi quand on filtre par texte
  const sorted = search
    ? [...movements].sort((a, b) => {
        const diff = relevanceScore(b.name, search) - relevanceScore(a.name, search)
        return diff !== 0 ? diff : a.name.localeCompare(b.name)
      })
    : [...movements].sort(sortComparator)

  // Filtres client-side, multi-sélection : OR à l'intérieur d'un critère, AND entre critères
  const matchesFilters = (m: Movement) =>
    (bioFilters.size === 0 || bioFilters.has(m.bioType)) &&
    (complexityFilters.size === 0 || complexityFilters.has(m.complexity)) &&
    (equipmentFilters.size === 0 || (m.equipment != null && equipmentFilters.has(m.equipment)))

  // Résumé permanent des filtres actifs, le panneau étant replié.
  const activeFilterPills: ActiveFilter[] = [
    ...[...bioFilters].map(bt => ({
      key: `bio:${bt}`, label: bt, color: BIO_TYPE_COLORS[bt],
      onRemove: () => toggleInSet(bioFilters, setBioFilters, bt),
    })),
    ...[...complexityFilters].map(c => ({
      key: `cx:${c}`, label: c, color: readableAccent(COMPLEXITY_COLORS[c]),
      onRemove: () => toggleInSet(complexityFilters, setComplexityFilters, c),
    })),
    ...[...equipmentFilters].map(eq => ({
      key: `eq:${eq}`, label: eq, color: 'var(--text-muted)',
      onRemove: () => toggleInSet(equipmentFilters, setEquipmentFilters, eq),
    })),
  ]

  const clearAllFilters = () => {
    setBioFilters(new Set())
    setComplexityFilters(new Set())
    setEquipmentFilters(new Set())
  }

  const filtered = sorted.filter(matchesFilters)
  const displayed = tab === 'favorites' ? filtered.filter(m => favIds.has(m.id)) : filtered

  const groupByBio = bioFilters.size === 0
  const grouped: Record<string, Movement[]> = {}
  if (groupByBio) {
    displayed.forEach(m => {
      if (!grouped[m.bioType]) grouped[m.bioType] = []
      grouped[m.bioType].push(m)
    })
  }
  const groupNames = Object.keys(grouped).sort((a, b) => a.localeCompare(b))
  // Recherche ou filtre actif : on veut voir tous les résultats sans déplier.
  const enRecherche = !!search || activeFilterPills.length > 0
  const ouvertsParcours = openGroups ?? new Set(groupNames.slice(0, 1))
  const estReplie = (bt: string) => enRecherche ? collapsedGroups.has(bt) : !ouvertsParcours.has(bt)
  const basculerGroupe = (bt: string) => {
    if (enRecherche) { toggleInSet(collapsedGroups, setCollapsedGroups, bt); return }
    const next = new Set(ouvertsParcours)
    if (next.has(bt)) next.delete(bt); else next.add(bt)
    setOpenGroups(next)
  }
  const toutReplier = () => enRecherche ? setCollapsedGroups(new Set(groupNames)) : setOpenGroups(new Set())
  const toutDeplier = () => enRecherche ? setCollapsedGroups(new Set()) : setOpenGroups(new Set(groupNames))

  const tabBtn = (t: 'all' | 'favorites'): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 13,
    fontWeight: tab === t ? 700 : 500,
    background: tab === t ? 'var(--accent)' : 'transparent',
    color: tab === t ? 'var(--on-accent)' : 'var(--text-muted)',
    transition: 'all 0.15s',
  })

  return (
    <>
      <div className="page">
        {/* En-tête commun aux six écrans : surtitre, titre, puis un FAIT —
            ici le nombre de mouvements réellement affichés, filtres compris,
            et non une formule d'accroche. */}
        <header style={{ marginBottom: 'var(--sp-6)' }}>
          <div className="t-micro" style={{ marginBottom: 6 }}>RÉFÉRENTIEL</div>
          <h1 className="r-h1">Syllabus</h1>
          <p className="r-subtitle">
            {loading ? '...' : `${displayed.length} mouvement${displayed.length !== 1 ? 's' : ''}`}
          </p>
        </header>

        {/* Tab bar */}
        <div className="card" style={{ display: 'flex', gap: 4, marginBottom: 20, padding: 4, width: 'fit-content' }}>
          <button style={tabBtn('all')} onClick={() => setTab('all')}><BookOpen size={13} /> Tous</button>
          <button style={tabBtn('favorites')} onClick={() => setTab('favorites')}>
            <Star size={13} fill={tab === 'favorites' ? 'var(--on-accent)' : 'none'} /> Favoris {!favsEchec && favIds.size > 0 && <span style={{ fontSize: 11, opacity: 0.75 }}>({favIds.size})</span>}
          </button>
        </div>

        {/* L'indisponibilité des favoris se DIT : sans ce bandeau, l'utilisateur
            agissait sur une image fausse (toutes les étoiles vides) et finissait
            par effacer les favoris qu'il croyait remettre. */}
        {favsEchec && (
          <div className="card" style={{ marginBottom: 20, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderColor: 'var(--red)' }}>
            <span className="t-sm" style={{ color: 'var(--red)', fontWeight: 600 }}>Favoris indisponibles</span>
            <span className="t-sm" style={{ color: 'var(--text-muted)', flex: 1, minWidth: 180 }}>
              Les étoiles ci-dessous ne reflètent pas l’état réel : modification désactivée.
            </span>
            <button className="btn btn-sm btn-ghost" onClick={() => chargerFavoris()}>Réessayer</button>
          </div>
        )}

        {/* Filters (hidden in favorites tab) */}
        {tab === 'all' && (
          <div style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', flex: 1, minWidth: 220 }}>
                <Search size={16} color="var(--text-muted)" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher un mouvement..." style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 14, flex: 1 }} />
                {search && <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}><X size={14} color="var(--text-muted)" /></button>}
              </div>

              <div
                title={search ? 'Recherche active : tri par pertinence' : undefined}
                className="card"
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '10px 14px', opacity: search ? 0.5 : 1 }}
              >
                <ArrowUpDown size={14} color="var(--text-muted)" />
                <select
                  value={sortBy}
                  disabled={!!search}
                  onChange={e => setSortBy(e.target.value as SortOption)}
                  style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 14, cursor: search ? 'default' : 'pointer' }}
                >
                  {(Object.keys(SORT_LABELS) as SortOption[]).map(opt => (
                    <option key={opt} value={opt} style={{ background: 'var(--bg-card)' }}>{SORT_LABELS[opt]}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Filtres repliés par défaut : la bibliothèque alignait 35 pastilles
                avant le premier mouvement (voir components/FilterPanel.tsx).
                Multi-sélection : plusieurs types se combinent en OU. */}
            <FilterPanel active={activeFilterPills} onClearAll={clearAllFilters}>

            <FilterGroup title="Type de mouvement">
              {BIO_TYPES.map(bt => {
                const active = bioFilters.has(bt)
                const color = BIO_TYPE_COLORS[bt]
                return (
                  <button key={bt} onClick={() => toggleInSet(bioFilters, setBioFilters, bt)} style={{ padding: '6px 14px', borderRadius: 20, fontSize: 13, cursor: 'pointer', border: `1px solid ${active ? color : 'var(--border)'}`, background: active ? `${color}22` : 'var(--bg-card)', color: active ? color : 'var(--text-muted)', fontWeight: active ? 600 : 400 }}>
                    <TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}
                  </button>
                )
              })}
            </FilterGroup>

            <FilterGroup title="Difficulté">
              {COMPLEXITIES.map(c => {
                const active = complexityFilters.has(c)
                const color = COMPLEXITY_COLORS[c]
                return (
                  <button key={c} onClick={() => toggleInSet(complexityFilters, setComplexityFilters, c)} style={{ padding: '6px 14px', borderRadius: 20, fontSize: 13, cursor: 'pointer', border: `1px solid ${active ? color : 'var(--border)'}`, background: active ? `${color}22` : 'var(--bg-card)', color: active ? color : 'var(--text-muted)' }}>
                    {c}
                  </button>
                )
              })}
            </FilterGroup>

            <FilterGroup title="Équipement">
              {EQUIPMENT_TYPES.map(eq => {
                const active = equipmentFilters.has(eq)
                return (
                  <button key={eq} onClick={() => toggleInSet(equipmentFilters, setEquipmentFilters, eq)} style={{ padding: '5px 12px', borderRadius: 20, fontSize: 12, cursor: 'pointer', border: `1px solid ${active ? 'var(--text-muted)' : 'var(--border)'}`, background: active ? 'rgba(255,255,255,0.1)' : 'var(--bg-card)', color: active ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: active ? 600 : 400 }}>
                    {EQUIPMENT_ICONS[eq]} {eq}
                  </button>
                )
              })}
            </FilterGroup>

            </FilterPanel>
          </div>
        )}

        {/* Search bar in favorites tab */}
        {tab === 'favorites' && (
          <div className="card" style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px' }}>
            <Search size={16} color="var(--text-muted)" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filtrer les favoris..." style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 14, flex: 1 }} />
            {search && <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}><X size={14} color="var(--text-muted)" /></button>}
          </div>
        )}

        {loading && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} style={{ background: 'var(--bg-card)', borderRadius: 10, height: 72, animation: 'pulse 1.5s ease-in-out infinite' }} />
            ))}
          </div>
        )}

        {!loading && groupByBio && groupNames.length > 0 && (
          <div style={{ display: 'flex', gap: 14, marginBottom: 14 }}>
            <button
              className="btn btn-sm btn-ghost"
              onClick={toutReplier}
            >Tout replier</button>
            <button
              className="btn btn-sm btn-ghost"
              onClick={toutDeplier}
            >Tout déplier</button>
          </div>
        )}

        {!loading && groupByBio && (
          groupNames.map(bt => {
            const mvts = grouped[bt]
            const collapsed = estReplie(bt)
            return (
              <div key={bt} style={{ marginBottom: collapsed ? 10 : 28 }}>
                <div
                  onClick={() => basculerGroupe(bt)}

                  style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: collapsed ? 0 : 12, cursor: 'pointer', userSelect: 'none' }}
                >
                  <span style={{ fontSize: 18 }}><TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /></span>
                  <h2 className="t-lg" style={{ margin: 0, color: BIO_TYPE_COLORS[bt] || 'var(--text-primary)' }}>{bt}</h2>
                  <span className="t-sm tnum" style={{ color: 'var(--text-dim)' }}>{mvts.length}</span>
                  <span style={{ marginLeft: 'auto', color: 'var(--text-dim)', display: 'flex' }}>
                    {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                  </span>
                </div>
                {!collapsed && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
                    {mvts.map(m => <MovementCard key={m.id} movement={m} isFav={favIds.has(m.id)} favIndispo={favsEchec} onFav={toggleFav} onClick={() => setSelectedMovementId(m.id)} />)}
                  </div>
                )}
              </div>
            )
          })
        )}

        {!loading && !groupByBio && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
            {displayed.map(m => <MovementCard key={m.id} movement={m} isFav={favIds.has(m.id)} favIndispo={favsEchec} onFav={toggleFav} onClick={() => setSelectedMovementId(m.id)} />)}
          </div>
        )}

        {!loading && echec && (
          <div style={{ textAlign: 'center', padding: '64px 20px', color: 'var(--text-muted)' }}>
            <div className="display r-h2" style={{ color: 'var(--text-primary)', marginBottom: 6 }}>
              Liste indisponible
            </div>
            <div className="t-body" style={{ marginBottom: 16 }}>
              Les mouvements n’ont pas pu être chargés. Vérifie ta connexion.
            </div>
            <button className="btn btn-md btn-primary" onClick={() => fetchMovements()}>Réessayer</button>
          </div>
        )}

        {!loading && !echec && displayed.length === 0 && (
          <div style={{ textAlign: 'center', padding: '64px 20px', color: 'var(--text-muted)' }}>
            {tab === 'favorites'
              ? <Star size={34} style={{ opacity: 0.3, marginBottom: 14 }} />
              : <Search size={34} style={{ opacity: 0.3, marginBottom: 14 }} />}
            <div className="display r-h2" style={{ color: 'var(--text-primary)', marginBottom: 6 }}>
              {tab === 'favorites' ? (favsEchec ? 'Favoris indisponibles' : 'Aucun favori') : 'Aucun mouvement'}
            </div>
            <div className="t-body">
              {tab === 'favorites'
                // Une liste vide parce que le chargement a échoué n'est pas une
                // liste vide : le dire évite de croire ses favoris perdus.
                ? (favsEchec ? 'La liste n’a pas pu être chargée : elle n’est pas vide pour autant.' : 'L’étoile sur une fiche de mouvement l’ajoute ici.')
                : 'Aucun résultat pour cette recherche ou ces filtres.'}
            </div>
          </div>
        )}
      </div>

      <MovementModal movementId={selectedMovementId} onClose={() => setSelectedMovementId(null)} />

      <style>{`@keyframes pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 0.8; } }`}</style>
    </>
  )
}

function MovementCard({ movement: m, isFav, favIndispo, onFav, onClick }: { movement: Movement; isFav: boolean; favIndispo: boolean; onFav: (id: string) => void; onClick: () => void }) {
  const thumb = youtubeThumbnail(m.videoUrl)
  // Surface du système : .card porte fond, bordure, rayon et ombre, et
  // .card-interactive reprend le survol qui était recalculé ici à la main
  // — un liseré maison par écran ne fait pas une interface.
  return (
    <div
      className="card card-interactive"
      style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', position: 'relative' }}
    >
      <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
        {/* Vignette de la démonstration quand elle existe : la bibliothèque est
            avant tout un catalogue visuel, et toutes les lignes portaient
            jusqu'ici la même pastille ⚡ (repli des types sans icône dans le
            référentiel) — du bruit, aucune information. */}
        <div style={{
          position: 'relative', width: 38, height: 38, borderRadius: 'var(--r-xs)', overflow: 'hidden', flexShrink: 0,
          background: `${BIO_TYPE_COLORS[m.bioType] || '#fff'}18`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
        }}>
          {thumb ? (
            <img
              src={thumb}
              srcSet={thumbnailSrcSet(thumb)}
              sizes="38px"
              alt="" loading="lazy" decoding="async"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (aUnPictogramme(m.bioType) || BIO_TYPE_ICONS[m.bioType]) ? (
            <TypeIcon type={m.bioType} fallback={BIO_TYPE_ICONS[m.bioType]} size={20} />
          ) : (
            <span style={{ fontSize: 14, fontWeight: 800, color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)' }}>
              {m.name.trim().charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="t-body" style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 3, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)' }}>{m.bioType}</span>
            <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>·</span>
            <span style={{ fontSize: 12, color: COMPLEXITY_COLORS[m.complexity] || 'var(--text-muted)' }}>{m.complexity}</span>
            {m.equipment && (
              <>
                <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>·</span>
                <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{EQUIPMENT_ICONS[m.equipment] || '🔧'} {m.equipment}</span>
              </>
            )}
          </div>
        </div>
        {m.videoUrl && <span style={{ fontSize: 14, color: 'var(--text-dim)', flexShrink: 0 }}>▶</span>}
      </div>
      <button
        onClick={e => { e.stopPropagation(); onFav(m.id) }}
        disabled={favIndispo}
        // L'étoile grisée dit « on ne sait pas » plutôt que « pas en favori » :
        // c'est la différence entre informer et inventer un état.
        title={favIndispo ? 'Favoris indisponibles' : isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        style={{ background: 'none', border: 'none', cursor: favIndispo ? 'not-allowed' : 'pointer', padding: 4, color: isFav ? 'var(--gold)' : 'var(--text-dim)', flexShrink: 0, transition: 'color 0.15s', opacity: favIndispo ? 0.35 : 1 }}
      >
        <Star size={14} fill={isFav ? 'var(--gold)' : 'none'} />
      </button>
    </div>
  )
}
