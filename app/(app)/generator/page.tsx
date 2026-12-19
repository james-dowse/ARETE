'use client'
import TypeIcon from '@/components/TypeIcon'
import React from 'react'
import { BIO_TYPES, COMPLEXITIES, EQUIPMENT_TYPES, EQUIPMENT_ICONS, BIO_TYPE_COLORS, BIO_TYPE_ICONS, COMPLEXITY_COLORS, FAILURE_REPS, computeWorkoutDifficulty, type GeneratedMovement } from '@/lib/types'
import RichEditor from '@/components/RichEditor'
import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, Zap, Save, RefreshCw, Clock, Minus, ChevronDown, ChevronUp, Dices, Search, GripVertical } from 'lucide-react'
import MovementModal from '@/components/MovementModal'
import LibraryPicker, { type PickableMovement } from '@/components/LibraryPicker'
import {
  minPerMov as _minPerMov, sizeWorkout, planifierBlocs, categoriesPeuFournies,
  type Capacity, type Plan,
} from '@/lib/generator-math'
import { estimateWorkoutMinutes, type DurationMovement, type DurationBlock } from '@/lib/duration'
import { appliquerEnchainement } from '@/lib/superset'

// Paliers de mise en page sur grand écran (voir .gen-* dans globals.css) :
// ≥ 1200 px, la proposition se lit en sommaire + bloc ouvert ; ≥ 1440 px, le
// syllabus s'ajoute en colonne de droite et remplace la fenêtre de choix.
function useLargeur(query: string): boolean {
  return useSyncExternalStore(
    cb => { const mq = window.matchMedia(query); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

interface Block {
  id: string
  bioTypes: string[]
  complexities: string[]
  equipments: string[]
  count: number
  order: number
  instructions: string
  sets: number
  reps: string
  rest: number
  duration: number | null
  superset?: boolean
}
interface MovementParams { sets: number; reps: string; rest: number; duration: number | null }
interface Tier { key: string; label: string; complexities: string[]; sets: number; position: number }

function uid() { return Math.random().toString(36).slice(2) }

const DEFAULT_SETS = 2
const DEFAULT_REPS = '10'
const DEFAULT_REST = 60 // secondes — aligné sur WorkoutMovement.rest / WorkoutBlock.restAfter

export default function GeneratorPage() {
  const router = useRouter()
  const [blocks, setBlocks] = useState<Block[]>([
    { id: uid(), bioTypes: [], complexities: [], equipments: [], count: 3, order: 0, instructions: '', sets: DEFAULT_SETS, reps: DEFAULT_REPS, rest: DEFAULT_REST, duration: null },
  ])
  const [duration, setDuration] = useState('')
  const [workoutName, setWorkoutName] = useState('')

  // Generated movements + per-movement sets/reps
  const [generated, setGenerated] = useState<GeneratedMovement[] | null>(null)
  const [params, setParams] = useState<MovementParams[]>([])

  // Global inter-block rest (seconds between blocks, shared across all blocks)
  const [globalBlockRest, setGlobalBlockRest] = useState(120) // secondes de repos entre blocs

  const [workoutDescription, setWorkoutDescription] = useState('')
  const [descOuverte, setDescOuverte] = useState(false)

  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [showSaveTemplate, setShowSaveTemplate] = useState(false)
  const [templates, setTemplates] = useState<{ id: string; name: string; blocks: Block[] }[]>([])
  const [loadingTemplates, setLoadingTemplates] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  // Deux messages distincts, chacun à côté de son contrôle : l'un pour la
  // liste des templates, l'autre pour l'enregistrement de la structure.
  const [templatesError, setTemplatesError] = useState<string | null>(null)
  const [saveTemplateError, setSaveTemplateError] = useState<string | null>(null)
  const [claimingTemplates, setClaimingTemplates] = useState(false)

  // Les routes de récupération sont réservées à l’administrateur : sans
  // cette garde, deux comptes sur trois voient un bouton qui ne peut que
  // rendre une erreur. /api/me est mis en cache 120 s par le navigateur.
  const [estAdmin, setEstAdmin] = useState(false)
  useEffect(() => {
    let vivant = true
    fetch('/api/me')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (vivant) setEstAdmin(!!d?.isAdmin) })
      .catch(() => {})
    return () => { vivant = false }
  }, [])
  const [videoOnly, setVideoOnly] = useState(false)

  // Track which block cards are collapsed
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<string, boolean>>({})
  // Section-level collapse
  const [collapsedRandom, setCollapsedRandom] = useState(false)
  const [collapsedStructure, setCollapsedStructure] = useState(false)
  // Result panel: collapse per result block
  const [collapsedResultBlocks, setCollapsedResultBlocks] = useState<Record<string, boolean>>({})

  // Random workout — les échelons viennent d'Admin > Référentiels (table DifficultyTier),
  // plus d'indices codés en dur dans COMPLEXITIES : modifier l'échelle ne décale plus rien.
  const [randomDifficulty, setRandomDifficulty] = useState<string>('medium')
  const [tiers, setTiers] = useState<Tier[]>([])

  useEffect(() => {
    fetch('/api/tiers')
      .then(r => r.json())
      .then((d: { tiers?: Tier[] }) => {
        const list = d.tiers ?? []
        setTiers(list)
        // Garde la sélection valide si la clé par défaut n'existe pas dans la config
        setRandomDifficulty(prev =>
          list.some(t => t.key === prev) ? prev : (list[Math.min(1, list.length - 1)]?.key ?? prev)
        )
      })
      .catch(() => { /* non bloquant : les boutons restent vides, la génération sur mesure marche */ })
  }, [])

  const difficultyOptions = tiers.map(t => ({ key: t.key, label: t.label, sub: t.complexities.join(' / ') }))

  // Capacité du catalogue (mouvements par type × niveau) : sert à ne jamais demander
  // à un bloc plus que ce que la bibliothèque contient.
  const [capacity, setCapacity] = useState<Capacity>({})
  const [toutesCategories, setToutesCategories] = useState(false)
  const [infoGeneration, setInfoGeneration] = useState<string | null>(null)
  // Référentiel lu dans l'état plutôt que via la constante partagée BIO_TYPES :
  // celle-ci est mutée de façon asynchrone au chargement, donc au premier rendu
  // elle contient encore les valeurs de secours (et non celles de la base).
  const [bioTypesRef, setBioTypesRef] = useState<string[]>([])

  useEffect(() => {
    fetch('/api/capacity')
      .then(r => r.json())
      .then((d: { capacity?: Capacity }) => setCapacity(d.capacity ?? {}))
      .catch(() => { /* non bloquant : sans capacité, on retombe sur l'ancien comportement */ })
    fetch('/api/attributes')
      .then(r => r.json())
      .then((d: { bioTypes?: { value: string; position: number }[] }) =>
        setBioTypesRef([...(d.bioTypes ?? [])].sort((a, b) => a.position - b.position).map(o => o.value)))
      .catch(() => { /* non bloquant */ })
  }, [])

  const bioTypesDispo = bioTypesRef.length > 0 ? bioTypesRef : BIO_TYPES

  // Message honnête quand la bibliothèque ne peut pas servir ce qui était demandé.
  const messageDeCouverture = (plan: Plan): string | null => {
    const courts = plan.blocs.filter(b => b.count < b.demande)
    if (courts.length === 0 && plan.manquants === 0) return null
    const bouts = courts.map(b =>
      `« ${b.bioType} » ne propose que ${b.capacite} mouvement${b.capacite > 1 ? 's' : ''} à ce niveau`
    )
    let msg = bouts.join(', ')
    const reportes = courts.reduce((s, b) => s + (b.demande - b.count), 0) - plan.manquants
    if (reportes > 0) msg += ` — ${reportes} mouvement${reportes > 1 ? 's' : ''} reporté${reportes > 1 ? 's' : ''} sur les autres blocs`
    if (plan.manquants > 0) msg += ` — la séance sera plus courte de ${plan.manquants} mouvement${plan.manquants > 1 ? 's' : ''}`
    return msg + '.'
  }

  // Catégories que le catalogue ne peut pas remplir seule pour l'échelon sélectionné
  const tierCourant = tiers.find(t => t.key === randomDifficulty)
  const peuFournies = tierCourant
    ? categoriesPeuFournies(capacity, bioTypesDispo, tierCourant.complexities, 4)
    : []

  // Réglage partagé par les modes « Au hasard » et « Au temps ». Sur une séance
  // courte, le générateur s'en tient par défaut aux catégories capables de remplir
  // un bloc ; ce réglage l'autorise à piocher aussi dans les moins fournies.
  const toggleToutesCategories = peuFournies.length > 0 ? (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, marginBottom: 12, cursor: 'pointer' }}>
      <input
        type="checkbox"
        checked={toutesCategories}
        onChange={e => setToutesCategories(e.target.checked)}
        style={{ marginTop: 2, accentColor: 'var(--gold)', cursor: 'pointer', flexShrink: 0 }}
      />
      <span>
        <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 600, color: 'var(--text-muted)' }}>
          Puiser dans toutes les catégories
        </span>
        <span className="text-flow" style={{ display: 'block', fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', marginTop: 2, lineHeight: 1.35 }}>
          Y compris les moins fournies à ce niveau ({peuFournies.join(', ')}) — la séance sera complétée par d&rsquo;autres types.
        </span>
      </span>
    </label>
  ) : null

  const bandeauInfo = infoGeneration ? (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9, marginBottom: 16, padding: '11px 14px', background: 'var(--dirty)', border: '1px solid var(--dirty-border)', borderRadius: 'var(--r-sm)' }}>
      <span style={{ color: 'var(--dirty-text)', flexShrink: 0, lineHeight: 1, marginTop: 1 }}>⚠</span>
      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', lineHeight: 1.45, flex: 1 }}>{infoGeneration}</span>
      <button onClick={() => setInfoGeneration(null)}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', padding: 0, lineHeight: 1, flexShrink: 0 }}>
        ✕
      </button>
    </div>
  ) : null
  // Les trois modes de composition : hasard, temps disponible, ou bloc par bloc
  const [genMode, setGenMode] = useState<'random' | 'time' | 'structure'>('random')
  const [timeTarget, setTimeTarget] = useState(30)
  // Movement detail modal
  const [selectedMovementId, setSelectedMovementId] = useState<string | null>(null)

  // Result panel blocks — snapshot from left panel on generate, then independent
  const [resultBlocks, setResultBlocks] = useState<Block[]>([])
  // Bloc déplié à côté du sommaire, sur grand écran.
  const [blocOuvert, setBlocOuvert] = useState(0)
  // Téléphone : une étape par écran. Après la génération, les réglages
  // s'effacent derrière la proposition (où se trouve l'enregistrement) ; un
  // bouton permet d'y revenir. Sans effet au-dessus de 768 px (globals.css).
  const [voirReglages, setVoirReglages] = useState(false)
  const allerALaProposition = () => {
    setVoirReglages(false)
    setBlocOuvert(0)
    if (window.matchMedia('(max-width: 768px)').matches) window.scrollTo({ top: 0 })
  }
  const large1440 = useLargeur('(min-width: 1440px)')
  // Per-gap rests: blockRests[i] = rest (min) between resultBlock[i] and resultBlock[i+1]
  const [blockRests, setBlockRests] = useState<number[]>([])

  // Library substitution (choix manuel ou aléatoire filtré, tous deux gérés par LibraryPicker)
  const [substitutingIndex, setSubstitutingIndex] = useState<number | null>(null)
  // Library picker for adding a movement to a result block
  const [addingToBlockIndex, setAddingToBlockIndex] = useState<number | null>(null)
  // Adding a random movement to a result block
  const [addingRandomToBlock, setAddingRandomToBlock] = useState<number | null>(null)

  // `generated` et `params` sont deux tableaux PARALLÈLES, et l'affichage les
  // lit par position : params[offset du bloc + rang dans le bloc]. Ça suppose
  // les mouvements rangés par bloc. Or les ajouts se faisaient en FIN de liste :
  // ajouter un exercice au bloc 1 après génération décalait d'un cran les séries
  // et répétitions affichées de tous les blocs suivants, et le nouvel exercice
  // héritait de celles du premier mouvement du bloc 2. On insère donc à la fin
  // DE SON BLOC, au même rang dans les deux tableaux.
  // Le ref sert l'ajout aléatoire, qui insère après un await : la liste a pu
  // changer pendant la requête, et la fermeture verrait l'état d'avant.
  const generatedRef = useRef(generated)
  generatedRef.current = generated
  const insererDansBloc = (bi: number, gm: GeneratedMovement, p: MovementParams) => {
    const pos = (generatedRef.current ?? []).filter(m => m.blockIndex <= bi).length
    setGenerated(prev => { const c = (prev ?? []).slice(); c.splice(pos, 0, gm); return c })
    setParams(prev => { const c = prev.slice(); c.splice(pos, 0, p); return c })
  }

  // Monter ou descendre un bloc du résultat. Les mouvements suivent leur bloc,
  // et les deux tableaux parallèles sont réordonnés par la même permutation —
  // le tri est stable, donc l'ordre des exercices dans chaque bloc est gardé.
  // Les repos ENTRE blocs ne bougent pas : ils appartiennent aux intervalles,
  // pas aux blocs, et l'intervalle entre le 2e et le 3e reste où il est.
  const deplacerBlocResultat = (bi: number, sens: -1 | 1) => {
    const vers = bi + sens
    if (!generated || vers < 0 || vers >= resultBlocks.length) return
    const nouvel = (i: number) => (i === bi ? vers : i === vers ? bi : i)
    const gen = generated.map(m => ({ ...m, blockIndex: nouvel(m.blockIndex) }))
    const ordre = gen.map((_, i) => i).sort((a, b) => gen[a].blockIndex - gen[b].blockIndex || a - b)
    setGenerated(ordre.map(i => gen[i]))
    setParams(prev => ordre.map(i => prev[i]))
    setResultBlocks(prev => {
      const c = prev.slice()
      ;[c[bi], c[vers]] = [c[vers], c[bi]]
      return c.map((b, i) => ({ ...b, order: i }))
    })
  }

  const removeGeneratedMovement = (i: number) => {
    setGenerated(prev => prev!.filter((_, idx) => idx !== i))
    setParams(prev => prev.filter((_, idx) => idx !== i))
  }

  const removeGeneratedBlock = (bi: number) => {
    if (!generated) return
    const keepIndices = generated.map((m, idx) => ({ m, idx })).filter(({ m }) => m.blockIndex !== bi).map(({ idx }) => idx)
    // Keep movements from other blocks, renumber blockIndex for blocks above bi
    setGenerated(
      generated
        .filter(m => m.blockIndex !== bi)
        .map(m => m.blockIndex > bi ? { ...m, blockIndex: m.blockIndex - 1 } : m)
    )
    setParams(prev => keepIndices.map(i => prev[i]))
    setResultBlocks(prev => prev.filter((_, i) => i !== bi).map((b, i) => ({ ...b, order: i })))
    // Remove the gap after bi (or the last gap if bi is the last block)
    setBlockRests(prev => prev.filter((_, i) => i !== (bi < prev.length ? bi : prev.length - 1)))
  }

  const handleLibraryPick = (m: PickableMovement) => {
    if (substitutingIndex !== null) {
      setGenerated(prev => prev!.map((gm, i) =>
        i === substitutingIndex
          ? { id: m.id, name: m.name, bioType: m.bioType, complexity: m.complexity, videoUrl: m.videoUrl ?? null, blockIndex: gm.blockIndex }
          : gm
      ))
      setSubstitutingIndex(null)
    } else if (addingToBlockIndex !== null) {
      const bi = addingToBlockIndex
      const rb = resultBlocks[bi]
      insererDansBloc(bi,
        { id: m.id, name: m.name, bioType: m.bioType, complexity: m.complexity, videoUrl: m.videoUrl ?? null, blockIndex: bi },
        { sets: rb?.sets ?? DEFAULT_SETS, reps: rb?.reps ?? DEFAULT_REPS, rest: rb?.rest ?? DEFAULT_REST, duration: null })
      setAddingToBlockIndex(null)
    }
  }

  const addRandomToResultBlock = async (bi: number) => {
    const rb = resultBlocks[bi]
    setAddingRandomToBlock(bi)
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blocks: [{ bioTypes: rb.bioTypes, complexities: rb.complexities, equipments: rb.equipments, count: 1 }],
          videoOnly,
          // Toute la séance : un mouvement déjà tiré, dans ce bloc ou ailleurs,
          // ne revient pas (lib/generate-pick.ts côté serveur).
          exclude: (generatedRef.current ?? []).map(g => g.id),
        }),
      })
      if (!res.ok) {
        setInfoGeneration(res.status === 401
          ? 'Session expirée — reconnecte-toi pour générer une séance.'
          : 'La génération a échoué. Réessaie dans un instant.')
        return
      }
      const data = await res.json()
      const newMov = Array.isArray(data?.movements) ? data.movements[0] : null
      if (newMov) {
        insererDansBloc(bi, { ...newMov, blockIndex: bi },
          { sets: rb?.sets ?? DEFAULT_SETS, reps: rb?.reps ?? DEFAULT_REPS, rest: rb?.rest ?? DEFAULT_REST, duration: null })
      } else {
        setInfoGeneration(`Bloc ${bi + 1} : plus aucun mouvement distinct pour ces filtres — tous sont déjà dans la séance.`)
      }
    } finally {
      setAddingRandomToBlock(null)
    }
  }

  const addResultBlock = () => {
    setResultBlocks(prev => [...prev, {
      id: uid(), bioTypes: [], complexities: [], equipments: [],
      count: 0, order: prev.length, instructions: '',
      sets: DEFAULT_SETS, reps: DEFAULT_REPS, rest: DEFAULT_REST, duration: null, superset: false,
    }])
    setBlockRests(prev => [...prev, globalBlockRest])
  }

  const addBlock = () => setBlocks(prev => [...prev, { id: uid(), bioTypes: [], complexities: [], equipments: [], count: 3, order: prev.length, instructions: '', sets: DEFAULT_SETS, reps: DEFAULT_REPS, rest: DEFAULT_REST, duration: null, superset: false }])
  // Basculer le superset ne réécrit pas les repos saisis : la règle (repos 0
  // sauf le dernier, mêmes séries) est appliquée à l'affichage et à l'envoi
  // par appliquerEnchainement (lib/superset.ts). Le désactiver rend donc à
  // chaque mouvement le repos qu'il avait avant.
  const toggleResultSuperset = (bi: number) =>
    setResultBlocks(prev => prev.map((b, i) => i === bi ? { ...b, superset: !b.superset } : b))
  // Dans un superset, un tour fait passer tout le monde : changer les séries
  // d'un mouvement les change pour tout le bloc.
  const setSeriesBloc = (bi: number, sets: number) =>
    setParams(prev => prev.map((p, i) => generated?.[i]?.blockIndex === bi ? { ...p, sets } : p))
  // Monter ou descendre un mouvement DANS son bloc (flèches : le glisser HTML5
  // ne marche pas au doigt). Les deux tableaux parallèles bougent ensemble,
  // sinon séries, reps et repos passeraient d'un mouvement à l'autre.
  const deplacerMouvementResultat = (i: number, sens: -1 | 1) => {
    const j = i + sens
    if (!generated || j < 0 || j >= generated.length || generated[j].blockIndex !== generated[i].blockIndex) return
    const echange = <T,>(arr: T[]) => { const c = arr.slice(); [c[i], c[j]] = [c[j], c[i]]; return c }
    setGenerated(prev => prev ? echange(prev) : prev)
    setParams(prev => echange(prev))
    if (substitutingIndex === i) setSubstitutingIndex(j)
    else if (substitutingIndex === j) setSubstitutingIndex(i)
  }
  const toggleBlockDuration = (bi: number, movs: typeof generated, offset: number) => {
    if (!movs) return
    const allTimed = movs.every((_, j) => params[offset + j]?.duration != null)
    setParams(prev => prev.map((p, i) => {
      const j = i - offset
      if (j < 0 || j >= movs.length) return p
      return { ...p, duration: allTimed ? null : (p.duration ?? 45) }
    }))
  }
  const removeBlock = (id: string) => setBlocks(prev => prev.filter(b => b.id !== id))

  // Les blocs portaient un `order` mais rien ne permettait de les réordonner :
  // il fallait tout supprimer et refaire dans le bon sens. Même modèle que
  // l’éditeur de séance — une position visée entre deux blocs, et un dépôt
  // explicite, plutôt qu’un réordonnancement pendant le survol.
  const [blocGlisse, setBlocGlisse] = useState<string | null>(null)
  const [cibleBloc, setCibleBloc] = useState<number | null>(null)

  const deplacerBloc = (id: string, pos: number) => {
    setBlocks(prev => {
      const depuis = prev.findIndex(b => b.id === id)
      if (depuis === -1) return prev
      const copie = prev.slice()
      const [pris] = copie.splice(depuis, 1)
      // La position visée est comptée AVANT le retrait : descendre un bloc
      // décale d’un cran tout ce qui le suivait.
      const vers = Math.max(0, Math.min(pos > depuis ? pos - 1 : pos, copie.length))
      copie.splice(vers, 0, pris)
      return copie.map((b, i) => ({ ...b, order: i }))
    })
  }

  // Fonction de rendu, pas un composant : un composant défini dans le corps
  // est un type neuf à chaque rendu, et React démonterait la zone sous le
  // curseur en plein glisser.
  const zoneBloc = (pos: number) => {
    if (!blocGlisse) return null
    const vise = cibleBloc === pos
    return (
      <div
        onDragOver={e => { e.preventDefault(); if (!vise) setCibleBloc(pos) }}
        onDragLeave={() => { if (vise) setCibleBloc(null) }}
        onDrop={e => {
          e.preventDefault()
          if (blocGlisse) deplacerBloc(blocGlisse, pos)
          setBlocGlisse(null); setCibleBloc(null)
        }}
        style={{ height: 3, margin: '-7px 0', padding: '7px 0', boxSizing: 'content-box' }}
      >
        <div style={{
          height: 3, borderRadius: 2,
          background: vise ? 'var(--accent)' : 'transparent',
          boxShadow: vise ? '0 0 0 3px color-mix(in srgb, var(--crimson) 18%, transparent)' : 'none',
          transition: 'background 90ms',
        }} />
      </div>
    )
  }
  const updateBlock = (id: string, field: keyof Block, value: string | number | null) =>
    setBlocks(prev => prev.map(b => b.id === id ? { ...b, [field]: value } : b))
  const toggleBlockArr = (id: string, field: 'bioTypes' | 'complexities' | 'equipments', value: string) =>
    setBlocks(prev => prev.map(b => {
      if (b.id !== id) return b
      const arr = b[field]
      return { ...b, [field]: arr.includes(value) ? arr.filter(v => v !== value) : [...arr, value] }
    }))
  const toggleCollapse = (id: string) =>
    setCollapsedBlocks(prev => ({ ...prev, [id]: !prev[id] }))

  const setParam = (idx: number, field: keyof MovementParams, value: string | number | null) =>
    setParams(prev => prev.map((p, i) => i === idx ? { ...p, [field]: value } : p))

  const generate = async () => {
    setLoading(true)
    setSavedId(null)
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocks: blocks.map(b => ({ bioTypes: b.bioTypes, complexities: b.complexities, equipments: b.equipments, count: b.count })), videoOnly }),
      })
      if (!res.ok) {
        setInfoGeneration(res.status === 401
          ? 'Session expirée — reconnecte-toi pour générer une séance.'
          : 'La génération a échoué. Réessaie dans un instant.')
        return
      }
      const data = await res.json()
      // Mode sur mesure : les filtres viennent de l'utilisateur, on les respecte tels
      // quels — mais on l'avertit si la bibliothèque n'a pas pu servir son quota.
      const manque = blocks
        .map((b, i) => ({ b, i, recu: ((data?.movements ?? []) as GeneratedMovement[]).filter(m => m.blockIndex === i).length }))
        .filter(x => x.recu < x.b.count)
      setInfoGeneration(manque.length === 0 ? null : manque.map(({ b, i, recu }) => {
        const critere = [b.bioTypes.join('/'), b.complexities.join('/'), b.equipments.join('/')].filter(Boolean).join(' · ') || 'tous critères'
        return `Bloc ${i + 1} (${critere}) : ${recu} mouvement${recu > 1 ? 's' : ''} disponible${recu > 1 ? 's' : ''} sur ${b.count} demandé${b.count > 1 ? 's' : ''}`
      }).join(' — ') + '.')
      setResultBlocks([...blocks])
      setBlockRests(Array(Math.max(0, blocks.length - 1)).fill(globalBlockRest))
      setGenerated(Array.isArray(data?.movements) ? data.movements : [])
      allerALaProposition()
      setParams((Array.isArray(data?.movements) ? data.movements : []).map((m: { blockIndex: number }) => {
        const b = blocks[m.blockIndex]
        return { sets: b?.sets ?? DEFAULT_SETS, reps: b?.reps ?? DEFAULT_REPS, rest: b?.rest ?? DEFAULT_REST, duration: b?.duration ?? null }
      }))
      if (!workoutName) {
        const date = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
        setWorkoutName(`Séance ${date}`)
      }
    } finally {
      setLoading(false)
    }
  }

  const saveWorkout = async () => {
    if (!generated || !workoutName.trim()) return
    setSaving(true)
    setSaveError(null)
    try {
      const res = await fetch('/api/workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: workoutName,
          duration: duration ? Number(duration) : null,
          description: workoutDescription || null,
          blockRest: globalBlockRest,
          movements: generated.map((m, i) => ({
            movementId: m.id,
            order: i,
            sets: paramsEff[i]?.sets ?? DEFAULT_SETS,
            reps: paramsEff[i]?.duration != null ? null : (paramsEff[i]?.reps ?? DEFAULT_REPS),
            rest: paramsEff[i]?.rest ?? DEFAULT_REST,
            duration: paramsEff[i]?.duration ?? null,
            blockIndex: m.blockIndex,
          })),
          blocks: resultBlocks.map((b, i) => ({
            order: i,
            bioType: b.bioTypes[0] ?? null,
            instructions: b.instructions || null,
            restAfter: blockRests[i] ?? null,
            superset: !!b.superset,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setSaveError(data?.error ?? `Erreur ${res.status}`)
        return
      }
      setSavedId(data.id)
      if (!data.userId) {
        setSaveError('⚠ Séance sauvegardée mais non liée à ton compte — tu n\'es pas connecté. Elle n\'apparaîtra pas dans "Mes séances".')
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Erreur réseau')
    } finally {
      setSaving(false)
    }
  }

  const launchNow = async () => {
    if (!generated) return
    setLaunching(true)
    setLaunchError(null)
    try {
      const tempName = `Séance éclair · ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
      const res = await fetch('/api/workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tempName,
          duration: duration ? Number(duration) : null,
          description: null,
          blockRest: globalBlockRest,
          movements: generated.map((m, i) => ({
            movementId: m.id,
            order: i,
            sets: paramsEff[i]?.sets ?? DEFAULT_SETS,
            reps: paramsEff[i]?.duration != null ? null : (paramsEff[i]?.reps ?? DEFAULT_REPS),
            rest: paramsEff[i]?.rest ?? DEFAULT_REST,
            duration: paramsEff[i]?.duration ?? null,
            blockIndex: m.blockIndex,
          })),
          blocks: resultBlocks.map((b, i) => ({
            order: i,
            bioType: b.bioTypes[0] ?? null,
            instructions: b.instructions || null,
            restAfter: blockRests[i] ?? null,
            superset: !!b.superset,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error ?? `Erreur ${res.status}`)
      const supersetOrders = resultBlocks.map((b, i) => b.superset ? i : -1).filter(i => i >= 0)
      if (supersetOrders.length > 0) {
        localStorage.setItem(`arete_superset_init_${data.id}`, JSON.stringify(supersetOrders))
      }
      router.push(`/workouts/${data.id}/active`)
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : 'Erreur réseau')
      setLaunching(false)
    }
  }

  // Même forme que saveWorkout plus haut. Avant, « Enregistrer le modèle »
  // refermait sa fenêtre et effaçait le nom saisi sans rien vérifier : la
  // structure n'était pas enregistrée et il fallait tout resaisir.
  const saveTemplate = async () => {
    if (!templateName.trim()) return
    setSavingTemplate(true)
    setSaveTemplateError(null)
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: templateName, blocks }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setSaveTemplateError(data?.error ?? `Erreur ${res.status}`)
        return
      }
      setShowSaveTemplate(false)
      setTemplateName('')
    } catch (err) {
      setSaveTemplateError(err instanceof Error ? err.message : 'Erreur réseau')
    } finally {
      setSavingTemplate(false)
    }
  }

  // `data.map` sans contrôle jetait sur une réponse d'erreur (un objet, pas un
  // tableau) : l'exception remontait dans le gestionnaire de clic et le bouton
  // « Mes templates » ne faisait littéralement rien de visible.
  const loadTemplates = async () => {
    setLoadingTemplates(true)
    setTemplatesError(null)
    try {
      const res = await fetch('/api/templates')
      const data = await res.json().catch(() => null)
      if (!res.ok || !Array.isArray(data)) {
        setTemplatesError(data?.error ?? (res.ok ? 'Réponse inattendue du serveur' : `Erreur ${res.status}`))
        return
      }
      // L'annotation disait `bioType`/`complexity` au singulier alors que la
      // route renvoie DÉJÀ les tableaux désérialisés (voir api/templates :
      // parseArr). Le spread les portait à l'exécution, mais le type était faux
      // — il restait invisible tant que `data` était `any`.
      type BlocServi = {
        bioTypes: string[]; complexities: string[]; equipments: string[]
        count: number; order: number
      }
      setTemplates(data.map((t: { id: string; name: string; blocks: BlocServi[] }) => ({
        ...t,
        blocks: t.blocks.map((b: BlocServi) => ({ ...b, id: uid(), instructions: '', sets: DEFAULT_SETS, reps: DEFAULT_REPS, rest: DEFAULT_REST, duration: null })),
      })))
      setShowTemplates(true)
      // La liste s'affiche dans le panneau « Structure personnalisée » alors que
      // le bouton est dans l'en-tête : panneau replié, le clic n'avait aucun
      // effet visible.
      setCollapsedStructure(false)
    } catch (err) {
      setTemplatesError(err instanceof Error ? err.message : 'Erreur réseau')
    } finally {
      setLoadingTemplates(false)
    }
  }

  const applyTemplate = (tpl: { blocks: Block[] }) => {
    setBlocks(tpl.blocks.map((b, i) => ({ ...b, id: uid(), order: i })))
    setShowTemplates(false)
    setGenerated(null)
  }

  const claimTemplates = async () => {
    setClaimingTemplates(true)
    setTemplatesError(null)
    try {
      const res = await fetch('/api/templates/claim', { method: 'POST' })
      const data = await res.json().catch(() => null)
      // Sans ce contrôle, une erreur serveur donnait `claimed === undefined` et
      // la fenêtre se refermait : l'utilisateur lisait « aucun template » là où
      // la récupération n'avait simplement pas abouti.
      if (!res.ok) {
        setTemplatesError(data?.error ?? `Erreur ${res.status}`)
        return
      }
      if ((data?.claimed ?? 0) > 0) await loadTemplates()
      else setShowTemplates(false)
    } catch (err) {
      setTemplatesError(err instanceof Error ? err.message : 'Erreur réseau')
    } finally {
      setClaimingTemplates(false)
    }
  }

  const totalMovements = blocks.reduce((s, b) => s + b.count, 0)

  // Group generated movements by blockIndex — uses resultBlocks (independent of left panel after generate)
  const generatedByBlock: GeneratedMovement[][] = generated
    ? resultBlocks.map((_, bi) => (generated || []).filter(m => m.blockIndex === bi))
    : []

  // Séries et repos tels qu'ils seront ENREGISTRÉS : la règle superset
  // appliquée par-dessus la saisie (lib/superset.ts). Affichage, estimation de
  // durée, sauvegarde et démarrage lisent tous ce tableau-ci.
  const enchaine = (bi: number) => !!resultBlocks[bi]?.superset && (generatedByBlock[bi]?.length ?? 0) >= 2
  const paramsEff: MovementParams[] = generated
    ? appliquerEnchainement(generated.map(m => m.blockIndex), params, enchaine, bi => resultBlocks[bi]?.rest ?? DEFAULT_REST)
        .map(p => ({ ...p, rest: p.rest ?? DEFAULT_REST }))
    : params

  // ── Duration estimates ──
  const fmtMin = (min: number) => {
    const r = Math.round(min)
    if (r < 60) return `~${r}min`
    const h = Math.floor(r / 60); const m = r % 60
    return m > 0 ? `~${h}h${m}min` : `~${h}h`
  }
  // Règle d'estimation : 30 s de travail par série (de ~10 reps) ; repos entre les séries seulement.
  // Si le mouvement est en mode durée, la durée exacte remplace les 30 s. (logique dans lib/generator-math)
  const minPerMov = _minPerMov
  const blockEstMin = (count: number, sets: number, rest: number, dur?: number | null) => count * minPerMov(sets, rest, dur)
  const interBlockRest = (nbBlocks: number) => Math.max(0, nbBlocks - 1) * globalBlockRest / 60
  // Après génération, on repasse par le même moteur (lib/duration.ts) que la
  // fiche séance sauvegardée : mêmes mouvements, mêmes params → même nombre.
  // Avant génération (aperçu pendant la construction), les mouvements ne sont
  // pas encore choisis : l'ancien forfait 30s/série reste la meilleure approximation.
  const toGenDurationMovements = (): DurationMovement[] =>
    (generated ?? []).map((m, i) => ({
      sets: paramsEff[i]?.sets ?? DEFAULT_SETS, reps: paramsEff[i]?.reps ?? DEFAULT_REPS,
      duration: paramsEff[i]?.duration, rest: paramsEff[i]?.rest ?? DEFAULT_REST,
      bioType: m.bioType, blockId: String(m.blockIndex), order: i,
    }))
  const toGenDurationBlocks = (): DurationBlock[] =>
    resultBlocks.map((b, i) => ({ id: String(i), superset: b.superset, restAfter: blockRests[i] ?? null }))

  const totalEstMin = generated
    ? estimateWorkoutMinutes(toGenDurationMovements(), toGenDurationBlocks())
    : blocks.reduce((sum, b) => sum + b.count * minPerMov(b.sets, b.rest, b.duration), 0)
      + interBlockRest(blocks.length)

  // Difficulté globale : recalculée à chaque reroll / substitution bibliothèque (dérivée de `generated`, jamais mise en cache)
  const resultDifficulty = generated ? computeWorkoutDifficulty(generated) : null

  // ── Duration target logic ──
  // On retire les repos inter-blocs de la durée disponible avant de calculer les mouvements
  const movementTime = duration
    ? Math.max(0, Number(duration) - interBlockRest(blocks.length))
    : null
  const avgMinPerMov = blocks.length > 0
    ? blocks.reduce((s, b) => s + minPerMov(b.sets, b.rest, b.duration), 0) / blocks.length
    : minPerMov(DEFAULT_SETS, DEFAULT_REST)
  const targetMovements = movementTime !== null
    ? Math.max(1, Math.round(movementTime / avgMinPerMov))
    : null
  const durationDelta = targetMovements ? totalMovements - targetMovements : 0
  const durationOk = Math.abs(durationDelta) <= 1

  const adaptToDuration = () => {
    if (!targetMovements || targetMovements < 1) return
    const n = blocks.length
    const base = Math.max(1, Math.floor(targetMovements / n))
    const extra = Math.max(0, targetMovements - base * n)
    setBlocks(prev => prev.map((b, i) => ({ ...b, count: base + (i < extra ? 1 : 0) })))
  }

  // fixedDur : mode « Temps » — la durée cible devient l'input de base au lieu d'être tirée au sort
  const generateRandom = async (difficulty: string, fixedDur?: number) => {
    const tier = tiers.find(t => t.key === difficulty) ?? tiers[0]
    if (!tier) return
    const complexities = tier.complexities.filter(Boolean)
    const sets = tier.sets
    const label = tier.label
    if (complexities.length === 0) return

    setLoading(true)
    setSavedId(null)

    // Durée fournie (mode Temps) ou tirée au sort (20-60 min) ; dimensionnement dans lib/generator-math
    const targetDur = fixedDur ?? Math.floor(Math.random() * 41) + 20
    const { nbBlocks, distribution } = sizeWorkout({
      targetDur, sets, globalBlockRest, defaultRest: DEFAULT_REST,
      fixed: fixedDur != null,
      nbBlocksSeed: Math.floor(Math.random() * 3) + 2,
    })

    // Répartition pilotée par la capacité réelle du catalogue : chaque bloc reçoit
    // au plus ce que la bibliothèque peut servir, le reliquat part sur les autres.
    // Chaque bloc tire sur TOUS les niveaux de l'échelon (et non un seul tiré au
    // sort, ce qui réduisait le vivier de moitié et vidait les petites catégories).
    const totalMov = distribution.reduce((s, n) => s + n, 0)
    const plan = planifierBlocs({
      capacity,
      bioTypes: bioTypesDispo,
      complexities,
      nbBlocks,
      totalMov,
      autoriserPeuFournies: toutesCategories ? true : undefined,
    })

    const randomBlocks: Block[] = plan.blocs.map((p, i) => ({
      id: uid(),
      bioTypes: [p.bioType],
      complexities,
      equipments: [],
      count: p.count,
      order: i,
      instructions: '',
      sets,
      reps: DEFAULT_REPS,
      rest: DEFAULT_REST,
      duration: null,
    }))

    setInfoGeneration(messageDeCouverture(plan))

    setBlocks(randomBlocks)
    setDuration(String(targetDur))
    setCollapsedBlocks({})

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocks: randomBlocks }),
      })
      if (!res.ok) {
        setInfoGeneration(res.status === 401
          ? 'Session expirée — reconnecte-toi pour générer une séance.'
          : 'La génération a échoué. Réessaie dans un instant.')
        return
      }
      const data = await res.json()
      if (data?.incomplet) {
        const recus = Array.isArray(data.movements) ? data.movements.length : 0
        setInfoGeneration(`Pas assez de mouvements distincts pour ces filtres : ${recus} au lieu de ${totalMov}.`)
      }
      setResultBlocks([...randomBlocks])
      setBlockRests(Array(Math.max(0, randomBlocks.length - 1)).fill(globalBlockRest))
      setGenerated(Array.isArray(data?.movements) ? data.movements : [])
      allerALaProposition()
      setParams((Array.isArray(data?.movements) ? data.movements : []).map((m: { blockIndex: number }) => {
        const b = randomBlocks[m.blockIndex]
        return { sets: b?.sets ?? sets, reps: b?.reps ?? DEFAULT_REPS, rest: b?.rest ?? DEFAULT_REST, duration: null }
      }))
      const date = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
      setWorkoutName(fixedDur != null ? `Séance ${targetDur} min ${date}` : `Séance ${label} ${date}`)
    } finally {
      setLoading(false)
    }
  }

  // Une seule action orange par écran : avant la proposition, c'est
  // « Générer » ; après, c'est « Sauvegarder », et Générer passe en secondaire.
  const boutonGenerer: React.CSSProperties = generated
    ? { background: 'var(--btn-2)', color: 'var(--text-primary)' }
    : { background: 'var(--accent)', color: 'var(--on-accent)' }

  // Grand écran : sommaire + bloc ouvert, puis syllabus en colonne.
  const blocOuvertEff = Math.max(0, Math.min(blocOuvert, resultBlocks.length - 1))
  const syllabusInline = large1440 && !!generated && resultBlocks.length > 0
  const choisirDansSyllabus = (m: PickableMovement) => {
    if (substitutingIndex !== null) { handleLibraryPick(m); return }
    const bi = blocOuvertEff
    const rb = resultBlocks[bi]
    if (!rb) return
    insererDansBloc(bi,
      { id: m.id, name: m.name, bioType: m.bioType, complexity: m.complexity, videoUrl: m.videoUrl ?? null, blockIndex: bi },
      { sets: rb.sets ?? DEFAULT_SETS, reps: rb.reps ?? DEFAULT_REPS, rest: rb.rest ?? DEFAULT_REST, duration: null })
  }
  const titreBloc = (b: Block | undefined, bi: number) => (b?.bioTypes.length ? b.bioTypes.join(' / ') : `Bloc ${bi + 1}`)

  return (
    <>
      <div className="page">
        <header style={{ marginBottom: 'var(--sp-6)' }}>
          <div className="t-micro" style={{ marginBottom: 6 }}>ENTRAÎNEMENT</div>
          <h1 className="r-h1">Générateur</h1>
          <p className="r-subtitle">Trois façons de composer ta séance.</p>
          <div className="tick-rule" style={{ marginTop: 'var(--sp-4)' }} />
        </header>

        <div className={`r-gen-layout gen-layout${generated ? ' gen-avec-resultat' : ''}${syllabusInline ? ' gen-avec-syllabus' : ''}${voirReglages ? ' gen-mobile-reglages' : ''}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 420px) 1fr', gap: 32 }}>

          {/* ── Left: Builder ── */}
          <div className="gen-reglages">
            {generated && (
              <button onClick={() => { setVoirReglages(false); window.scrollTo({ top: 0 }) }} className="btn btn-md btn-secondary wd-only-mobile" style={{ width: '100%', marginBottom: 'var(--sp-4)' }}>
                Revenir à la proposition →
              </button>
            )}

            {/* ── Les trois modes de composition ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 20 }}>
              {([
                { key: 'random',    icon: '🎲', title: 'Au hasard',  sub: 'On compose pour toi' },
                { key: 'time',      icon: '⏱', title: 'Au temps',   sub: 'J’ai X minutes devant moi' },
                { key: 'structure', icon: '🧱', title: 'Sur mesure', sub: 'Je compose bloc par bloc' },
              ] as const).map(({ key, icon, title, sub }) => {
                const active = genMode === key
                return (
                  <button key={key} onClick={() => setGenMode(key)} style={{
                    padding: '14px 10px', textAlign: 'center', cursor: 'pointer',
                    borderRadius: 'var(--r-md)',
                    border: `1px solid ${active ? 'var(--crimson)' : 'var(--border)'}`,
                    background: active ? 'var(--crimson)' : 'var(--bg-card)',
                    boxShadow: active ? 'var(--elev-2)' : 'none',
                    transition: 'all 0.15s',
                  }}>
                    <div style={{ fontSize: 20, marginBottom: 6, filter: active ? 'none' : 'grayscale(0.6)' }}>{icon}</div>
                    <div className="t-body" style={{ fontWeight: 700, color: active ? 'var(--on-accent)' : 'var(--text-primary)' }}>{title}</div>
                    <div style={{ fontSize: 10.5, color: active ? 'var(--on-accent)' : 'var(--text-dim)', opacity: active ? 0.8 : 1, marginTop: 3, lineHeight: 1.3 }}>{sub}</div>
                  </button>
                )
              })}
            </div>

            {/* ── Voie 1 : au hasard ── */}
            {genMode === 'random' && (
            <div className="card" style={{ padding: '18px 20px', marginBottom: 24 }}>
              <div className="text-flow" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginBottom: 12 }}>
                Structure, mouvements et durée (20-60 min) tirés au sort. Choisis juste l&apos;intensité.
              </div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                {difficultyOptions.map(({ key, label, sub }) => {
                  const active = randomDifficulty === key
                  return (
                    <button key={key} onClick={() => setRandomDifficulty(key)} style={{
                      flex: 1, padding: '10px 6px', borderRadius: 'var(--r-sm)',
                      border: `1px solid ${active ? 'var(--crimson)' : 'var(--border-plus)'}`,
                      background: active ? 'var(--crimson-ghost)' : 'var(--bg-elevated)',
                      cursor: 'pointer', textAlign: 'center',
                      transition: 'border-color 0.12s, background 0.12s',
                    }}>
                      <div className="t-sm" style={{ fontWeight: 700, color: active ? 'var(--crimson-bright)' : 'var(--text-muted)' }}>{label}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 2 }}>{sub}</div>
                    </button>
                  )
                })}
              </div>
              {toggleToutesCategories}
              <button
                onClick={() => generateRandom(randomDifficulty)}
                disabled={loading}
                style={{ width: '100%', padding: '13px', ...boutonGenerer, border: 'none', borderRadius: 'var(--r-sm)', fontWeight: 800, fontSize: 'var(--fs-body)', letterSpacing: '0.06em', textTransform: 'uppercase', cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: loading ? 0.7 : 1, boxShadow: '0 2px 0 rgba(0,0,0,0.4)' }}
              >
                {loading ? <><RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> Composition…</> : <><Dices size={14} /> Composer</>}
              </button>
            </div>
            )}

            {/* ── Voie 2 : au temps — la durée est l'input de base ── */}
            {genMode === 'time' && (
            <div className="card" style={{ padding: '18px 20px', marginBottom: 24 }}>
              <div className="text-flow" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginBottom: 14 }}>
                Dis combien de temps tu as : l&rsquo;atelier dimensionne blocs et mouvements pour tenir exactement dedans.
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginBottom: 12 }}>
                <span className="display tnum" style={{ fontSize: 56, fontWeight: 600, color: 'var(--crimson-bright)', lineHeight: 1 }}>{timeTarget}</span>
                <span style={{ fontSize: 15, color: 'var(--text-muted)' }}>minutes</span>
              </div>
              <input
                type="range" min={15} max={120} step={5} value={timeTarget}
                onChange={e => setTimeTarget(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--crimson)', marginBottom: 10 }}
              />
              <div style={{ display: 'flex', gap: 6, marginBottom: 14, justifyContent: 'center' }}>
                {[20, 30, 45, 60, 90, 120].map(m => (
                  <button key={m} onClick={() => setTimeTarget(m)} style={{
                    padding: '5px 14px', borderRadius: 'var(--r-full)', fontSize: 'var(--fs-sm)', fontWeight: 700, cursor: 'pointer',
                    border: `1px solid ${timeTarget === m ? 'var(--crimson)' : 'var(--border)'}`,
                    background: timeTarget === m ? 'var(--crimson-ghost)' : 'transparent',
                    color: timeTarget === m ? 'var(--crimson-bright)' : 'var(--text-dim)',
                  }} className="tnum">
                    {m}&apos;
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                {difficultyOptions.map(({ key, label }) => {
                  const active = randomDifficulty === key
                  return (
                    <button key={key} onClick={() => setRandomDifficulty(key)} style={{
                      flex: 1, padding: '8px 6px', borderRadius: 'var(--r-sm)',
                      border: `1px solid ${active ? 'var(--crimson)' : 'var(--border-plus)'}`,
                      background: active ? 'var(--crimson-ghost)' : 'var(--bg-elevated)',
                      cursor: 'pointer', textAlign: 'center', transition: 'border-color 0.12s, background 0.12s',
                    }}>
                      <div className="t-sm" style={{ fontWeight: 700, color: active ? 'var(--crimson-bright)' : 'var(--text-muted)' }}>{label}</div>
                    </button>
                  )
                })}
              </div>
              {toggleToutesCategories}
              <button
                onClick={() => generateRandom(randomDifficulty, timeTarget)}
                disabled={loading}
                style={{ width: '100%', padding: '13px', ...boutonGenerer, border: 'none', borderRadius: 'var(--r-sm)', fontWeight: 800, fontSize: 'var(--fs-body)', letterSpacing: '0.06em', textTransform: 'uppercase', cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: loading ? 0.7 : 1, boxShadow: '0 2px 0 rgba(0,0,0,0.4)' }}
              >
                {loading ? <><RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> Composition…</> : <><Clock size={14} /> Composer {timeTarget} min</>}
              </button>
            </div>
            )}

            {/* ── Voie 3 : sur mesure (structure par blocs) ── */}
            {genMode === 'structure' && (<>
            {/* ── 2. Section structurée ── */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, cursor: 'pointer', userSelect: 'none' }} onClick={() => setCollapsedStructure(v => !v)}>
              <div>
                <div className="t-lg" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  Structure personnalisée
                  <span style={{ color: 'var(--text-dim)', flexShrink: 0 }}>
                    {collapsedStructure ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                  </span>
                </div>
                <div style={{ fontSize: 'var(--fs-sm)', color: targetMovements && !durationOk ? 'var(--orange)' : 'var(--text-muted)', marginTop: 2 }}>
                  {totalMovements} mvts · {fmtMin(totalEstMin)}
                </div>
              </div>
              <button onClick={e => { e.stopPropagation(); loadTemplates() }} disabled={loadingTemplates} className="btn btn-sm btn-ghost">
                <Save size={12} /> {loadingTemplates ? '…' : 'Mes templates'}
              </button>
            </div>

            {/* Hors du replié : « Mes templates » est dans l'en-tête, donc
                cliquable panneau fermé — l'erreur doit rester visible. */}
            {templatesError && (
              <div style={{ padding: '8px 12px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 7, fontSize: 'var(--fs-sm)', color: 'var(--red)', marginBottom: 14 }}>
                ⚠ {templatesError}
              </div>
            )}

            {!collapsedStructure && (<>

            {showTemplates && templates.length === 0 && (
              <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 10, padding: '12px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>Aucun template trouvé pour ce compte.</span>
                {estAdmin && (<button
                  onClick={claimTemplates}
                  disabled={claimingTemplates}
                  style={{ fontSize: 'var(--fs-sm)', color: 'var(--gold)', background: 'none', border: '1px solid color-mix(in srgb, var(--gold) 35%, transparent)', borderRadius: 6, padding: '5px 11px', cursor: claimingTemplates ? 'wait' : 'pointer', whiteSpace: 'nowrap', opacity: claimingTemplates ? 0.6 : 1 }}
                >
                  {claimingTemplates ? '…' : '↩ Récupérer mes anciens templates'}
                </button>)}
              </div>
            )}

            {showTemplates && templates.length > 0 && (
              <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 10, padding: 12, marginBottom: 14 }}>
                <div className="t-micro" style={{ color: 'var(--text-muted)', marginBottom: 8 }}>TEMPLATES SAUVEGARDÉS</div>
                {templates.map(t => (
                  <div key={t.id} style={{ padding: '8px 10px', borderRadius: 7, fontSize: 13, marginBottom: 4, background: 'var(--bg-card)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-elevated)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'var(--bg-card)')}
                  >
                    <span onClick={() => applyTemplate(t)} style={{ flex: 1, cursor: 'pointer' }}>{t.name}</span>
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', flexShrink: 0 }}>{t.blocks.reduce((s, b) => s + b.count, 0)} mvts</span>
                    <button
                      onClick={async e => {
                        e.stopPropagation()
                        // La ligne disparaissait de la liste même quand la
                        // suppression échouait : le template revenait au clic
                        // suivant sur « Mes templates ».
                        const res = await fetch(`/api/templates/${t.id}`, { method: 'DELETE' }).catch(() => null)
                        if (!res || !res.ok) { setTemplatesError('Suppression du template impossible — réessaie.'); return }
                        setTemplatesError(null)
                        setTemplates(prev => prev.filter(x => x.id !== t.id))
                      }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--text-dim)', flexShrink: 0, lineHeight: 1 }}
                      title="Supprimer"
                      onMouseEnter={e => (e.currentTarget.style.color = 'var(--red)')}
                      onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-dim)')}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Blocks */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {blocks.map((block, idx) => {
                const collapsed = !!collapsedBlocks[block.id]
                return (
                  <React.Fragment key={block.id}>
                  {zoneBloc(idx)}
                  <div className="card" style={{ overflow: 'hidden', opacity: blocGlisse === block.id ? 0.45 : 1 }}>
                    {/* Block header row */}
                    <div
                      draggable
                      onDragStart={() => setBlocGlisse(block.id)}
                      onDragEnd={() => { setBlocGlisse(null); setCibleBloc(null) }}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', cursor: 'pointer' }}
                      onClick={() => toggleCollapse(block.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <GripVertical size={13} style={{ color: 'var(--text-dim)', cursor: 'grab', flexShrink: 0 }} />
                        <span className="t-micro" style={{ color: 'var(--text-muted)' }}>BLOC {idx + 1}</span>
                        {block.bioTypes.map(bt => (
                          <span key={bt} style={{ fontSize: 'var(--fs-micro)', padding: '1px 8px', borderRadius: 20, background: `${BIO_TYPE_COLORS[bt]}22`, color: BIO_TYPE_COLORS[bt], border: `1px solid ${BIO_TYPE_COLORS[bt]}44`, fontWeight: 600 }}>
                            <TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}
                          </span>
                        ))}
                        {block.complexities.map(c => (
                          <span key={c} style={{ fontSize: 'var(--fs-micro)', padding: '1px 8px', borderRadius: 20, background: `${COMPLEXITY_COLORS[c]}22`, color: COMPLEXITY_COLORS[c], border: `1px solid ${COMPLEXITY_COLORS[c]}44`, fontWeight: 600 }}>{c}</span>
                        ))}
                        {block.equipments.map(eq => (
                          <span key={eq} style={{ fontSize: 'var(--fs-micro)', padding: '1px 8px', borderRadius: 20, background: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border-cartouche)', fontWeight: 600 }}>{EQUIPMENT_ICONS[eq]} {eq}</span>
                        ))}
                        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{block.count} mvt{block.count > 1 ? 's' : ''} · {fmtMin(blockEstMin(block.count, block.sets, block.rest, block.duration))}</span>
                        {block.instructions && (
                          <span style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 600 }}>• instructions</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {blocks.length > 1 && (
                          <button onClick={e => { e.stopPropagation(); removeBlock(block.id) }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', padding: 4 }}>
                            <Trash2 size={13} />
                          </button>
                        )}
                        <span style={{ color: 'var(--text-dim)' }}>
                          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                        </span>
                      </div>
                    </div>

                    {/* Collapsible body */}
                    {!collapsed && (
                      <div style={{ padding: '0 16px 16px' }}>
                        <div style={{ marginBottom: 12 }}>
                          <label className="t-micro" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>NOMBRE DE MOUVEMENTS</label>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            {[1, 2, 3, 4, 5, 6, 7, 8].map(n => (
                              <button key={n} onClick={() => updateBlock(block.id, 'count', n)} style={{ width: 38, height: 38, borderRadius: 8, border: block.count === n ? '1px solid var(--accent)' : '1px solid var(--border)', background: block.count === n ? 'var(--accent-dim)' : 'var(--bg-elevated)', color: block.count === n ? 'var(--accent)' : 'var(--text-muted)', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>{n}</button>
                            ))}
                            <div style={{ width: 1, height: 28, background: 'var(--border)', margin: '0 2px' }} />
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                              <input
                                type="number"
                                min={1}
                                value={block.count}
                                onChange={e => {
                                  const v = parseInt(e.target.value, 10)
                                  if (!isNaN(v) && v >= 1) updateBlock(block.id, 'count', v)
                                }}
                                style={{ width: 56, height: 36, borderRadius: 8, border: `1px dashed ${block.count > 8 ? 'var(--accent)' : 'var(--border)'}`, background: 'transparent', color: 'var(--text-primary)', fontWeight: 700, fontSize: 'var(--fs-body)', textAlign: 'center', outline: 'none' } as React.CSSProperties}
                              />
                              <span style={{ fontSize: 10, fontStyle: 'italic', color: 'var(--text-dim)', whiteSpace: 'nowrap' }}>saisie libre</span>
                            </div>
                          </div>
                        </div>
                        <div style={{ marginBottom: 12 }}>
                          <label style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                            TYPE BIOMÉCANIQUE
                            {block.bioTypes.length === 0 && <span style={{ marginLeft: 6, fontWeight: 400, fontStyle: 'italic' }}>· tous</span>}
                          </label>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {BIO_TYPES.map(bt => {
                              const active = block.bioTypes.includes(bt)
                              const c = BIO_TYPE_COLORS[bt]
                              return (
                                <button key={bt} onClick={() => toggleBlockArr(block.id, 'bioTypes', bt)} style={{ padding: '5px 12px', borderRadius: 20, fontSize: 13, cursor: 'pointer', border: `1px solid ${active ? c : 'var(--border)'}`, background: active ? `${c}22` : 'var(--bg-elevated)', color: active ? c : 'var(--text-muted)', fontWeight: active ? 700 : 400 }}>
                                  <TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                        <div style={{ marginBottom: 12 }}>
                          <label style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                            COMPLEXITÉ
                            {block.complexities.length === 0 && <span style={{ marginLeft: 6, fontWeight: 400, fontStyle: 'italic' }}>· toutes</span>}
                          </label>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {COMPLEXITIES.map(c => {
                              const active = block.complexities.includes(c)
                              const cc = COMPLEXITY_COLORS[c]
                              return (
                                <button key={c} onClick={() => toggleBlockArr(block.id, 'complexities', c)} style={{ padding: '5px 12px', borderRadius: 20, fontSize: 13, cursor: 'pointer', border: `1px solid ${active ? cc : 'var(--border)'}`, background: active ? `${cc}22` : 'var(--bg-elevated)', color: active ? cc : 'var(--text-muted)', fontWeight: active ? 700 : 400 }}>{c}</button>
                              )
                            })}
                          </div>
                        </div>
                        <div style={{ marginBottom: 12 }}>
                          <label style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                            MATÉRIEL
                            {block.equipments.length === 0 && <span style={{ marginLeft: 6, fontWeight: 400, fontStyle: 'italic' }}>· tous</span>}
                          </label>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {EQUIPMENT_TYPES.map(eq => {
                              const active = block.equipments.includes(eq)
                              return (
                                <button key={eq} onClick={() => toggleBlockArr(block.id, 'equipments', eq)} style={{ padding: '5px 12px', borderRadius: 20, fontSize: 'var(--fs-sm)', cursor: 'pointer', border: `1px solid ${active ? 'var(--text-primary)' : 'var(--border)'}`, background: active ? 'rgba(255,255,255,0.12)' : 'var(--bg-elevated)', color: active ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: active ? 700 : 400 }}>
                                  {EQUIPMENT_ICONS[eq]} {eq}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                        {/* Instructions */}
                        <div style={{ marginBottom: 12 }}>
                          <label className="t-micro" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>INSTRUCTIONS (optionnel)</label>
                          <RichEditor
                            value={block.instructions}
                            onChange={v => updateBlock(block.id, 'instructions', v)}
                            placeholder="Ex: 45s travail / 15s repos, priorité technique…"
                            minHeight={60}
                          />
                        </div>
                        {/* Per-block sets / reps ou durée / rest */}
                        <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                          <label className="t-micro" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>PARAMÈTRES</label>
                          {/* Mode toggle Reps ↔ Durée */}
                          <div style={{ display: 'flex', gap: 4, marginBottom: 10, justifyContent: 'center' }}>
                            {(['reps', 'durée'] as const).map(mode => {
                              const active = mode === 'durée' ? block.duration != null : block.duration == null
                              return (
                                <button key={mode} onClick={() => updateBlock(block.id, 'duration', mode === 'durée' ? (block.duration ?? 45) : null)}
                                  style={{ padding: '2px 10px', borderRadius: 20, fontSize: 'var(--fs-micro)', fontWeight: 700, cursor: 'pointer', border: `1px solid ${active ? (mode === 'durée' ? 'rgba(99,179,237,0.5)' : 'color-mix(in srgb, var(--gold) 50%, transparent)') : 'var(--border)'}`, background: active ? (mode === 'durée' ? 'rgba(99,179,237,0.12)' : 'color-mix(in srgb, var(--gold) 10%, transparent)') : 'transparent', color: active ? (mode === 'durée' ? 'var(--blue)' : 'var(--gold)') : 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                  {mode === 'durée' ? '⏱ Durée' : 'Reps'}
                                </button>
                              )
                            })}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-dim)', letterSpacing: 0.4 }}>SÉRIES</label>
                              <Stepper value={block.sets} min={1} max={10} onChange={v => updateBlock(block.id, 'sets', v)} />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              {block.duration != null ? (
                                <>
                                  <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--blue)', letterSpacing: 0.4 }}>DURÉE (S)</label>
                                  <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                                    {[15, 20, 30, 45, 60, 90, 120].map(s => (
                                      <button key={s} onClick={() => updateBlock(block.id, 'duration', s)}
                                        style={{ padding: '3px 6px', borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: 'pointer', border: `1px solid ${block.duration === s ? 'rgba(99,179,237,0.5)' : 'var(--border)'}`, background: block.duration === s ? 'rgba(99,179,237,0.15)' : 'var(--bg-elevated)', color: block.duration === s ? 'var(--blue)' : 'var(--text-dim)' }}>
                                        {s}s
                                      </button>
                                    ))}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-dim)', letterSpacing: 0.4 }}>REPS</label>
                                  <RepsInput value={block.reps} onChange={v => updateBlock(block.id, 'reps', v)} />
                                </>
                              )}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                              <label style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-dim)', letterSpacing: 0.4 }}>REPOS (sec)</label>
                              <Stepper value={block.rest} min={0} max={300} step={15} onChange={v => updateBlock(block.id, 'rest', v)} />
                              <span style={{ fontSize: 9, fontStyle: 'italic', color: 'var(--text-dim)' }}>entre chaque série</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  </React.Fragment>
                )
              })}
              {zoneBloc(blocks.length)}
            </div>

            <button onClick={addBlock} style={{ width: '100%', padding: '10px', border: '1px dashed var(--border)', borderRadius: 10, background: 'none', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Plus size={14} /> Ajouter un bloc
            </button>

            {/* Inter-block rest */}
            <div className="card" style={{ marginTop: 'var(--sp-5)', padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <label className="t-micro" style={{ color: 'var(--text-muted)' }}>REPOS ENTRE BLOCS (sec)</label>
                <Stepper value={globalBlockRest} min={0} max={300} step={15} onChange={setGlobalBlockRest} />
              </div>
            </div>

            {/* Workout settings */}
            <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {/* Video only toggle */}
              <button
                onClick={() => setVideoOnly(v => !v)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 7,
                  padding: '7px 13px',
                  background: videoOnly ? 'var(--crimson-ghost)' : 'var(--bg-card)',
                  border: `1px solid ${videoOnly ? 'var(--crimson-border)' : 'var(--border)'}`,
                  borderRadius: 8, cursor: 'pointer',
                  fontSize: 'var(--fs-sm)', fontWeight: videoOnly ? 700 : 500,
                  color: videoOnly ? 'var(--crimson-bright)' : 'var(--text-muted)',
                  transition: 'all 0.15s',
                }}
              >
                <span style={{ fontSize: 14 }}>▶</span>
                Vidéos uniquement
              </button>
            </div>

            <div style={{ marginTop: 12 }}>
              <label className="t-micro" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>DURÉE CIBLE (min)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-card)', border: `1px solid ${targetMovements && !durationOk ? 'var(--orange)' : 'var(--border)'}`, borderRadius: 8, padding: '8px 12px', transition: 'border-color 0.2s' }}>
                <Clock size={14} color={targetMovements && !durationOk ? 'var(--orange)' : 'var(--text-muted)'} />
                <input type="number" value={duration} onChange={e => setDuration(e.target.value)} placeholder="30" min={1} max={180}
                  style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 'var(--fs-body)', width: '100%' }} />
              </div>
            </div>

            {/* Duration guidance banner */}
            {targetMovements && (
              <div style={{ marginTop: 10, padding: '10px 14px', borderRadius: 9, background: durationOk ? 'var(--green-ghost)' : 'var(--orange-ghost)', border: `1px solid ${durationOk ? 'color-mix(in srgb, var(--cypress-light) 35%, transparent)' : 'color-mix(in srgb, var(--gold) 35%, transparent)'}`, display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: durationOk ? 'var(--green)' : 'var(--orange)' }}>
                    {durationOk
                      ? `✓ Structure adaptée pour ${duration} min`
                      : `Cible ${duration} min → ${targetMovements} mouvements recommandés`}
                  </div>
                  {!durationOk && (
                    <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-muted)', marginTop: 2 }}>
                      Structure actuelle : {totalMovements} mvts ({durationDelta > 0 ? '+' : ''}{durationDelta} vs cible) · {fmtMin(totalEstMin)} estimé
                    </div>
                  )}
                </div>
                {!durationOk && (
                  <button onClick={adaptToDuration}
                    style={{ flexShrink: 0, padding: '5px 12px', background: 'var(--orange)', border: 'none', borderRadius: 7, color: 'var(--ink)', fontSize: 'var(--fs-sm)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    Adapter
                  </button>
                )}
              </div>
            )}

            <button onClick={generate} disabled={loading} style={{ marginTop: 16, width: '100%', padding: '14px', ...boutonGenerer, border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 15, cursor: loading ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: loading ? 0.8 : 1 }}>
              {loading ? <><RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} /> Génération...</> : <><Zap size={16} /> Générer</>}
            </button>

            <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
              <button onClick={() => setShowSaveTemplate(true)} className="btn btn-sm btn-ghost" style={{ flex: 1 }}>
                Sauvegarder la structure
              </button>
            </div>

            {showSaveTemplate && (
              <>
                <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                  <input value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="Nom du template" style={{ flex: 1, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 8, padding: '8px 12px', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }} />
                  <button onClick={saveTemplate} disabled={savingTemplate} className="btn btn-sm btn-secondary">
                    {savingTemplate ? '...' : 'OK'}
                  </button>
                </div>
                {saveTemplateError && (
                  <div style={{ marginTop: 8, padding: '8px 12px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 7, fontSize: 'var(--fs-sm)', color: 'var(--red)' }}>
                    ⚠ {saveTemplateError}
                  </div>
                )}
              </>
            )}
            </>)}
            </>)}
          </div>

          {/* ── Right: Generated workout ── */}
          <div className="gen-resultat">
            {!generated && (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)', gap: 12 }}>
                <Zap size={48} strokeWidth={1} />
                <div className="t-lg">Configure et génère</div>
                <div style={{ fontSize: 13 }}>Ta séance apparaîtra ici</div>
              </div>
            )}

            {generated && (
              <div className="gen-resultat-inner">
                {bandeauInfo}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--sp-2)', marginBottom: 16 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="t-lg tnum">{generated.length} mouvements · {fmtMin(totalEstMin)}</div>
                      {resultDifficulty && (
                        <span style={{ padding: '2px 10px', borderRadius: 20, fontSize: 'var(--fs-micro)', fontWeight: 700, background: `${COMPLEXITY_COLORS[resultDifficulty]}18`, color: COMPLEXITY_COLORS[resultDifficulty], border: `1px solid ${COMPLEXITY_COLORS[resultDifficulty]}40` }}>
                          {resultDifficulty}
                        </span>
                      )}
                    </div>
                    {duration && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{duration} min défini</div>}
                  </div>
                  <button onClick={() => { setVoirReglages(true); window.scrollTo({ top: 0 }) }} className="btn btn-sm btn-ghost wd-only-mobile">
                    ← Réglages
                  </button>
                  <button onClick={generate} className="btn btn-sm btn-ghost">
                    <RefreshCw size={12} /> Regénérer
                  </button>
                </div>

                {/* Movements grouped by block. Sur grand écran : sommaire des
                    blocs à gauche, seul le bloc choisi est déplié à droite. */}
                <div className="gen-proposition">
                <nav className="gen-sommaire" aria-label="Blocs de la séance">
                  <span className="t-micro" style={{ color: 'var(--text-dim)' }}>Sommaire</span>
                  {resultBlocks.map((b, bi) => {
                    const movs = generatedByBlock[bi] ?? []
                    const ouvert = bi === blocOuvertEff
                    const tours = paramsEff[(generated ?? []).findIndex(m => m.blockIndex === bi)]?.sets
                    return (
                      <button key={b.id} onClick={() => setBlocOuvert(bi)} aria-current={ouvert ? 'true' : undefined}
                        className={ouvert ? 'card gen-sommaire-item' : 'gen-sommaire-item'}>
                        <span className="gen-sommaire-num">{bi + 1}</span>
                        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, gap: 2 }}>
                          <span style={{ fontWeight: 700, fontSize: 'var(--fs-body)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titreBloc(b, bi)}</span>
                          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                            {enchaine(bi) && tours ? `Superset · ${tours} tour${tours > 1 ? 's' : ''} · ` : ''}{movs.length} mvt
                          </span>
                        </span>
                      </button>
                    )
                  })}
                  <button onClick={() => { addResultBlock(); setBlocOuvert(resultBlocks.length) }} className="gen-sommaire-item gen-sommaire-ajout">
                    <Plus size={14} /> Ajouter un bloc
                  </button>
                </nav>
                <div className="gen-blocs" style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 20 }}>
                  {generatedByBlock.map((movs, bi) => {
                    const block = resultBlocks[bi]
                    if (!block) return null
                    // Compute the absolute index offset for this block
                    const offset = generatedByBlock.slice(0, bi).reduce((s, g) => s + g.length, 0)
                    const resultCollapsed = !!collapsedResultBlocks[block.id]
                    return (
                      <div key={block.id} className={`gen-bloc${bi === blocOuvertEff ? ' gen-bloc-ouvert' : ''}`}>
                        {/* Block header */}
                        <div className="gen-bloc-entete" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: resultCollapsed ? 0 : 8 }}>
                          <div
                            onClick={() => setCollapsedResultBlocks(prev => ({ ...prev, [block.id]: !prev[block.id] }))}
                            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1, cursor: 'pointer', userSelect: 'none' }}
                          >
                            <span className="t-micro">BLOC {bi + 1}</span>
                            {block.bioTypes.map(bt => (
                              <span key={bt} style={{ fontSize: 'var(--fs-micro)', padding: '1px 8px', borderRadius: 20, background: `${BIO_TYPE_COLORS[bt]}22`, color: BIO_TYPE_COLORS[bt], border: `1px solid ${BIO_TYPE_COLORS[bt]}44`, fontWeight: 600 }}>
                                <TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}
                              </span>
                            ))}
                            {block.complexities.map(c => (
                              <span key={c} style={{ fontSize: 'var(--fs-micro)', padding: '1px 8px', borderRadius: 20, background: `${COMPLEXITY_COLORS[c]}22`, color: COMPLEXITY_COLORS[c], border: `1px solid ${COMPLEXITY_COLORS[c]}44`, fontWeight: 600 }}>{c}</span>
                            ))}
                            {block.equipments.map(eq => (
                              <span key={eq} style={{ fontSize: 'var(--fs-micro)', padding: '1px 8px', borderRadius: 20, background: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border-cartouche)', fontWeight: 600 }}>{EQUIPMENT_ICONS[eq]} {eq}</span>
                            ))}
                            <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>
                              {fmtMin(estimateWorkoutMinutes(
                                movs.map((m, j) => ({
                                  sets: paramsEff[offset + j]?.sets ?? DEFAULT_SETS, reps: paramsEff[offset + j]?.reps ?? DEFAULT_REPS,
                                  duration: paramsEff[offset + j]?.duration, rest: paramsEff[offset + j]?.rest ?? DEFAULT_REST,
                                  bioType: m.bioType, blockId: block.id, order: j,
                                })),
                                [{ id: block.id, superset: block.superset }],
                              ))}
                            </span>
                            <span style={{ color: 'var(--text-dim)', flexShrink: 0 }}>
                              {resultCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                            </span>
                          </div>
                          <div className="gen-bloc-trait" style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                          {(() => {
                            const allTimed = movs.length > 0 && movs.every((_, j) => params[offset + j]?.duration != null)
                            return (
                              <button
                                onClick={e => { e.stopPropagation(); toggleBlockDuration(bi, movs, offset) }}
                                title={allTimed ? 'Repasser en mode reps' : 'Tout le bloc en mode durée'}
                                style={{ flexShrink: 0, background: allTimed ? 'rgba(99,179,237,0.15)' : 'none', border: allTimed ? '1px solid rgba(99,179,237,0.4)' : '1px solid var(--border)', borderRadius: 6, cursor: 'pointer', padding: '2px 8px', color: allTimed ? 'var(--blue)' : 'var(--text-dim)', fontSize: 'var(--fs-micro)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}
                              >
                                <Clock size={11} /> Durée
                              </button>
                            )
                          })()}
                          {movs.length >= 2 && (
                            <button
                              onClick={() => toggleResultSuperset(bi)}
                              title={block.superset ? 'Désactiver superset' : 'Activer superset pour ce bloc'}
                              style={{ flexShrink: 0, background: block.superset ? 'var(--crimson-ghost)' : 'none', border: block.superset ? '1px solid var(--crimson-border)' : '1px solid var(--border)', borderRadius: 6, cursor: 'pointer', padding: '2px 8px', color: block.superset ? 'var(--crimson-bright)' : 'var(--text-dim)', fontSize: 'var(--fs-micro)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}
                            >
                              <Zap size={11} /> Superset
                            </button>
                          )}
                          {/* Flèches et non glisser-déposer : le glisser HTML5 ne
                              fonctionne pas au doigt, et le générateur sert surtout
                              au téléphone. */}
                          <span style={{ display: 'flex', flexShrink: 0 }}>
                            <button onClick={() => deplacerBlocResultat(bi, -1)} disabled={bi === 0}
                              title="Monter ce bloc" aria-label={`Monter le bloc ${bi + 1}`}
                              style={{ background: 'none', border: 'none', padding: '6px 4px', cursor: bi === 0 ? 'default' : 'pointer', color: 'var(--text-dim)', opacity: bi === 0 ? 0.3 : 1, display: 'flex' }}>
                              <ChevronUp size={15} />
                            </button>
                            <button onClick={() => deplacerBlocResultat(bi, 1)} disabled={bi === resultBlocks.length - 1}
                              title="Descendre ce bloc" aria-label={`Descendre le bloc ${bi + 1}`}
                              style={{ background: 'none', border: 'none', padding: '6px 4px', cursor: bi === resultBlocks.length - 1 ? 'default' : 'pointer', color: 'var(--text-dim)', opacity: bi === resultBlocks.length - 1 ? 0.3 : 1, display: 'flex' }}>
                              <ChevronDown size={15} />
                            </button>
                          </span>
                          <button
                            onClick={() => removeGeneratedBlock(bi)}
                            title="Supprimer ce bloc du résultat"
                            style={{ flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--text-dim)', display: 'flex', alignItems: 'center' }}
                            onMouseEnter={e => { e.currentTarget.style.color = 'var(--red)' }}
                            onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-dim)' }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        {/* Block instructions preview */}
                        {!resultCollapsed && block.instructions && (
                          <div
                            className="rich-content"
                            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, padding: '7px 12px', marginBottom: 8, fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', lineHeight: 1.5 }}
                            dangerouslySetInnerHTML={{ __html: block.instructions }}
                          />
                        )}
                        {/* Movements */}
                        {!resultCollapsed && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {movs.map((m, j) => {
                            const i = offset + j
                            return (
                              <div key={`${m.id}-${i}`} className="card" style={{ padding: '12px 14px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                                  <div
                                    onClick={() => setSelectedMovementId(m.id)}
                                    style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, cursor: 'pointer' }}
                                  >
                                    <div style={{ width: 28, height: 28, borderRadius: 8, background: `${BIO_TYPE_COLORS[m.bioType] || '#fff'}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>
                                      <TypeIcon type={m.bioType} fallback={BIO_TYPE_ICONS[m.bioType] || '⚡'} />
                                    </div>
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ fontWeight: 600, fontSize: 'var(--fs-body)', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>{m.name}</div>
                                      <div style={{ display: 'flex', gap: 6, marginTop: 3 }}>
                                        <span style={{ fontSize: 'var(--fs-sm)', color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)' }}>{m.bioType}</span>
                                        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>·</span>
                                        <span style={{ fontSize: 'var(--fs-sm)', color: COMPLEXITY_COLORS[m.complexity] || 'var(--text-muted)' }}>{m.complexity}</span>
                                      </div>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', gap: 4, flexShrink: 0, alignItems: 'center' }}>
                                    <button
                                      onClick={() => setSubstitutingIndex(i)}
                                      title="Remplacer ce mouvement (choisir ou tirer au hasard, avec filtres)"
                                      style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 7, color: 'var(--text-muted)', fontSize: 'var(--fs-micro)', cursor: 'pointer' }}
                                    >
                                      <Search size={11} /> Remplacer
                                    </button>
                                    <button
                                      onClick={() => removeGeneratedMovement(i)}
                                      title="Supprimer ce mouvement"
                                      style={{ display: 'flex', alignItems: 'center', padding: '4px 6px', background: 'none', border: '1px solid var(--border)', borderRadius: 7, color: 'var(--text-dim)', cursor: 'pointer' }}
                                      onMouseEnter={e => { e.currentTarget.style.color = 'var(--red)'; e.currentTarget.style.borderColor = 'var(--red)' }}
                                      onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-dim)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                    {/* Ordre dans le bloc : flèches, utilisables au doigt comme à la souris. */}
                                    <span style={{ display: 'flex', flexDirection: 'column' }}>
                                      <button onClick={() => deplacerMouvementResultat(i, -1)} disabled={j === 0}
                                        title="Monter" aria-label={`Monter ${m.name}`}
                                        style={{ background: 'none', border: 'none', width: 28, height: 20, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: j === 0 ? 'default' : 'pointer', color: 'var(--text-dim)', opacity: j === 0 ? 0.25 : 1 }}>
                                        <ChevronUp size={15} />
                                      </button>
                                      <button onClick={() => deplacerMouvementResultat(i, 1)} disabled={j === movs.length - 1}
                                        title="Descendre" aria-label={`Descendre ${m.name}`}
                                        style={{ background: 'none', border: 'none', width: 28, height: 20, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: j === movs.length - 1 ? 'default' : 'pointer', color: 'var(--text-dim)', opacity: j === movs.length - 1 ? 0.25 : 1 }}>
                                        <ChevronDown size={15} />
                                      </button>
                                    </span>
                                  </div>
                                </div>

                                {/* Séries · Reps/Durée · Repos */}
                                <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                                  {/* Mode toggle */}
                                  <div style={{ display: 'flex', gap: 4, marginBottom: 10, justifyContent: 'center' }}>
                                    {(['reps', 'durée'] as const).map(mode => {
                                      const active = mode === 'durée' ? params[i]?.duration != null : params[i]?.duration == null
                                      return (
                                        <button key={mode} onClick={() => setParam(i, 'duration', mode === 'durée' ? (params[i]?.duration ?? 45) : null)}
                                          style={{ padding: '2px 10px', borderRadius: 20, fontSize: 'var(--fs-micro)', fontWeight: 700, cursor: 'pointer', border: `1px solid ${active ? (mode === 'durée' ? 'rgba(99,179,237,0.5)' : 'color-mix(in srgb, var(--gold) 50%, transparent)') : 'var(--border)'}`, background: active ? (mode === 'durée' ? 'rgba(99,179,237,0.12)' : 'color-mix(in srgb, var(--gold) 10%, transparent)') : 'transparent', color: active ? (mode === 'durée' ? 'var(--blue)' : 'var(--gold)') : 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                          {mode === 'durée' ? '⏱ Durée' : 'Reps'}
                                        </button>
                                      )
                                    })}
                                  </div>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5, textTransform: 'uppercase' }}>Séries</span>
                                      <Stepper value={paramsEff[i]?.sets ?? DEFAULT_SETS} min={1} max={10} onChange={v => enchaine(bi) ? setSeriesBloc(bi, v) : setParam(i, 'sets', v)} />
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                                      {params[i]?.duration != null ? (
                                        <>
                                          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--blue)', letterSpacing: 0.5, textTransform: 'uppercase' }}>Durée (s)</span>
                                          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'center' }}>
                                            {[15, 20, 30, 45, 60, 90, 120].map(s => (
                                              <button key={s} onClick={() => setParam(i, 'duration', s)}
                                                style={{ padding: '3px 7px', borderRadius: 6, fontSize: 'var(--fs-micro)', fontWeight: 700, cursor: 'pointer', border: `1px solid ${params[i]?.duration === s ? 'rgba(99,179,237,0.5)' : 'var(--border)'}`, background: params[i]?.duration === s ? 'rgba(99,179,237,0.15)' : 'var(--bg-elevated)', color: params[i]?.duration === s ? 'var(--blue)' : 'var(--text-dim)' }}>
                                                {s}s
                                              </button>
                                            ))}
                                          </div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                            <input
                                              type="number" min={5} max={3600}
                                              value={![15,20,30,45,60,90,120].includes(params[i]?.duration ?? 0) ? (params[i]?.duration ?? '') : ''}
                                              placeholder="libre"
                                              onChange={e => { const v = Number(e.target.value); if (v >= 5) setParam(i, 'duration', v) }}
                                              style={{ width: 54, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 6, padding: '3px 6px', color: 'var(--blue)', fontSize: 'var(--fs-micro)', fontWeight: 700, outline: 'none', textAlign: 'center' }}
                                            />
                                            <span style={{ fontSize: 10, color: 'var(--blue)' }}>s</span>
                                          </div>
                                        </>
                                      ) : (
                                        <>
                                          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5, textTransform: 'uppercase' }}>Reps</span>
                                          <RepsInput value={params[i]?.reps ?? DEFAULT_REPS} onChange={v => setParam(i, 'reps', v)} />
                                        </>
                                      )}
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                                      {enchaine(bi) && j < movs.length - 1 ? (
                                        <>
                                          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5, textTransform: 'uppercase' }}>Repos</span>
                                          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', padding: '6px 0', textAlign: 'center' }}>0 s — enchaîné</span>
                                        </>
                                      ) : (
                                        <>
                                          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5, textTransform: 'uppercase', textAlign: 'center' }}>{enchaine(bi) ? 'Repos avant le tour suivant (s)' : 'Repos (sec)'}</span>
                                          <Stepper value={paramsEff[i]?.rest ?? DEFAULT_REST} min={0} max={300} step={15} onChange={v => setParam(i, 'rest', v)} />
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>}
                        {/* Add movement to this block */}
                        {!resultCollapsed && <div style={{ display: 'flex', gap: 6, marginTop: movs.length > 0 ? 8 : 0 }}>
                          <button
                            onClick={() => addRandomToResultBlock(bi)}
                            disabled={addingRandomToBlock === bi}
                            style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 10px', background: 'var(--bg-elevated)', border: '1px dashed var(--border-cartouche)', borderRadius: 8, color: 'var(--text-dim)', fontSize: 'var(--fs-sm)', cursor: addingRandomToBlock === bi ? 'wait' : 'pointer', opacity: addingRandomToBlock === bi ? 0.6 : 1 }}
                          >
                            <RefreshCw size={11} style={addingRandomToBlock === bi ? { animation: 'spin 1s linear infinite' } : {}} />
                            Mouvement aléatoire
                          </button>
                          <button
                            className="gen-depuis-syllabus"
                            onClick={() => setAddingToBlockIndex(bi)}
                            style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 10px', background: 'var(--bg-elevated)', border: '1px dashed var(--border-cartouche)', borderRadius: 8, color: 'var(--text-dim)', fontSize: 'var(--fs-sm)', cursor: 'pointer' }}
                          >
                            <Search size={11} /> Depuis le syllabus
                          </button>
                        </div>}

                        {/* Per-gap inter-block rest */}
                        {bi < resultBlocks.length - 1 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
                            <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 8, padding: '5px 10px' }}>
                              <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>⏸</span>
                              <Stepper
                                value={blockRests[bi] ?? globalBlockRest}
                                min={0}
                                max={300}
                                step={15}
                                onChange={v => setBlockRests(prev => prev.map((r, i) => i === bi ? v : r))}
                              />
                              <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', whiteSpace: 'nowrap' }}>sec entre blocs</span>
                            </div>
                            <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                </div>

                {/* Add a new block to the result */}
                <button
                  className="gen-ajout-bloc"
                  onClick={addResultBlock}
                  style={{ width: '100%', marginBottom: 20, padding: '9px', border: '1px dashed var(--border)', borderRadius: 10, background: 'none', color: 'var(--text-dim)', fontSize: 'var(--fs-sm)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--text-dim)' }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-dim)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                >
                  <Plus size={13} /> Ajouter un bloc
                </button>

                {!savedId ? (
                  <div className="card gen-save" style={{ padding: 'var(--sp-4)' }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Sauvegarder cette séance</div>
                    <input value={workoutName} onChange={e => setWorkoutName(e.target.value)} placeholder="Nom de la séance" style={{ width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, padding: '8px 12px', color: 'var(--text-primary)', fontSize: 13, outline: 'none', marginBottom: 10 }} />
                    {/* Repliée tant qu'elle est vide : facultative, elle prenait la
                        moitié de la carte d'enregistrement. */}
                    {descOuverte || workoutDescription ? (
                      <div style={{ marginBottom: 10 }}>
                        <label className="t-micro" style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>DESCRIPTION (optionnel)</label>
                        <RichEditor value={workoutDescription} onChange={setWorkoutDescription} placeholder="Décris cette séance…" minHeight={60} />
                      </div>
                    ) : (
                      <button onClick={() => setDescOuverte(true)}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, padding: 0, background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer' }}>
                        <Plus size={13} /> Ajouter une description
                      </button>
                    )}
                    {saveError && (
                      <div style={{ padding: '8px 12px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 7, fontSize: 'var(--fs-sm)', color: 'var(--red)', marginBottom: 8 }}>
                        ⚠ {saveError}
                      </div>
                    )}
                    <button onClick={saveWorkout} disabled={saving || !workoutName.trim()} style={{ width: '100%', padding: '10px', background: 'var(--accent)', border: 'none', borderRadius: 8, color: 'var(--on-accent)', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <Save size={14} /> {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                    </button>

                    {launchError && (
                      <div style={{ marginTop: 8, padding: '7px 12px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 7, fontSize: 'var(--fs-sm)', color: 'var(--red)' }}>
                        ⚠ {launchError}
                      </div>
                    )}
                    <button onClick={launchNow} disabled={launching}
                      style={{ width: '100%', marginTop: 8, padding: '9px', background: 'color-mix(in srgb, var(--gold) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--gold) 30%, transparent)', borderRadius: 8, color: 'var(--gold)', fontWeight: 700, fontSize: 13, cursor: launching ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: launching ? 0.7 : 1 }}>
                      <Zap size={13} /> {launching ? 'Lancement…' : 'Démarrage rapide'}
                    </button>
                  </div>
                ) : (
                  <div className="gen-save" style={{ background: 'var(--bg-card)', border: '1px solid var(--green)', borderRadius: 10, padding: 16, textAlign: 'center' }}>
                    <div style={{ color: 'var(--green)', fontWeight: 700, fontSize: 'var(--fs-body)' }}>✓ Séance sauvegardée !</div>
                    <a href={`/workouts/${savedId}`} style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', display: 'block', marginTop: 4 }}>Voir la séance →</a>
                  </div>
                )}
              </div>
            )}
          </div>

          {syllabusInline && (
            <aside className="gen-syllabus" aria-label="Syllabus">
              <LibraryPicker
                inline
                title={substitutingIndex !== null ? 'Syllabus' : `Syllabus · ajouter au bloc ${blocOuvertEff + 1}`}
                currentName={substitutingIndex !== null && generated ? (generated[substitutingIndex]?.name ?? '') : ''}
                excludeIds={(generated ?? []).map(g => g.id)}
                currentId={substitutingIndex !== null && generated ? generated[substitutingIndex]?.id : undefined}
                onPick={choisirDansSyllabus}
                onClose={() => { setSubstitutingIndex(null); setAddingToBlockIndex(null) }}
              />
            </aside>
          )}
        </div>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <MovementModal movementId={selectedMovementId} onClose={() => setSelectedMovementId(null)} />

      {!syllabusInline && (substitutingIndex !== null || addingToBlockIndex !== null) && (
        <LibraryPicker
          currentName={substitutingIndex !== null && generated ? (generated[substitutingIndex]?.name ?? '') : ''}
          // Toute la séance générée : un exercice déjà tiré dans un autre bloc
          // serait un doublon tout autant.
          excludeIds={(generated ?? []).map(g => g.id)}
          currentId={substitutingIndex !== null && generated ? generated[substitutingIndex]?.id : undefined}
          onPick={handleLibraryPick}
          onClose={() => { setSubstitutingIndex(null); setAddingToBlockIndex(null) }}
        />
      )}
    </>
  )
}

// ─── Stepper component ────────────────────────────────────────────────────────
function Stepper({ value, min, max, step = 1, onChange }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 0, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, overflow: 'hidden' }}>
      <button onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min}
        style={{ width: 30, height: 30, background: 'none', border: 'none', cursor: value > min ? 'pointer' : 'default', color: value > min ? 'var(--text-primary)' : 'var(--text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Minus size={12} />
      </button>
      <span style={{ width: 32, textAlign: 'center', fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text-primary)' }}>{value}</span>
      <button onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max}
        style={{ width: 30, height: 30, background: 'none', border: 'none', cursor: value < max ? 'pointer' : 'default', color: value < max ? 'var(--text-primary)' : 'var(--text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Plus size={12} />
      </button>
    </div>
  )
}

// ─── Reps input ───────────────────────────────────────────────────────────────
function RepsInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const isFailure = value === FAILURE_REPS
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <input value={value} onChange={e => onChange(e.target.value)} placeholder="10"
        style={{ width: 80, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, padding: '6px 10px', color: 'var(--text-primary)', fontSize: 'var(--fs-body)', fontWeight: 700, outline: 'none', textAlign: 'center' }} />
      <button type="button" onClick={() => onChange(isFailure ? DEFAULT_REPS : FAILURE_REPS)}
        title="Séries jusqu'à l'échec"
        style={{ fontSize: 10, padding: '5px 8px', borderRadius: 20, cursor: 'pointer', fontWeight: 700, border: `1px solid ${isFailure ? 'var(--red)' : 'var(--border)'}`, background: isFailure ? 'rgba(239,68,68,0.12)' : 'var(--bg-elevated)', color: isFailure ? 'var(--red)' : 'var(--text-dim)' }}>
        🔥 Échec
      </button>
    </div>
  )
}
