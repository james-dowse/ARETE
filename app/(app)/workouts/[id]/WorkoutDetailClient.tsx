'use client'
import TypeIcon from '@/components/TypeIcon'
import React from 'react'
import { RichEditor, MovementModal, LibraryPicker, CutModal, CombineModal } from './lazy'
import ResumeSessionBanner from '@/components/ResumeSessionBanner'
import type { PickableMovement } from '@/components/LibraryPicker'
import { BIO_TYPE_COLORS, BIO_TYPE_ICONS, COMPLEXITY_COLORS, COMPLEXITIES, FAILURE_REPS, effectiveDifficulty } from '@/lib/types'
import { estimateWorkoutMinutes, type DurationMovement } from '@/lib/duration'
import { deplacerBlocDans, ordreDuCasier, rangsFinaux as calculerRangsFinaux } from '@/lib/workout-order'
import { combine, cutWorkoutFrom, isCombinable, parseSessionCut, proposeVersions, sessionCutJson, whyNoVersions } from '@/lib/cuts'
import { useToast } from '@/components/Toast'
import CreatorBadge, { creatorName } from '@/components/CreatorBadge'
import OverflowMenu from '@/components/OverflowMenu'
import { readableAccent } from '@/lib/color'
import { useConfirm } from '@/components/ConfirmDialog'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useEffect } from 'react'
import {
  ArrowLeft, Clock, Copy, X, Pencil, Plus,
  Trash2, ChevronDown, ChevronUp, CalendarPlus, CheckCircle2, History, FileText, PlayCircle,
  Share2, UserPlus, Scissors, Layers,
} from 'lucide-react'
import {
  Workout, WorkoutMovement, WorkoutBlock, Movement, EditState, LastPerf,
  WorkoutImage, ImageEditZone, MovementRowView, MovementRowEdit,
  BlockHeaderView, BlockHeaderEdit, BlockRestAfterEdit, EditBar, AddToWeekModal, Stat,
  AssignFromWorkoutModal, RailBloc, type ModeBloc,
  BlockTable, BlockTableHead, type TableCols,
  toEditState, toDurationMovement, stripHtml, fmtMin, fmtSec,
} from './parts'
import { ShareModal } from '@/components/ShareModal'

// Le régime d'un bloc. `dropset` n'a pas encore de champ en base : la valeur
// existe dans le type et dans le rendu, et ce sera le seul endroit à changer
// quand la colonne sera là.
const modeDuBloc = (b: WorkoutBlock): ModeBloc =>
  b.dropset ? 'dropset' : (b.superset ? 'superset' : 'classique')

// Casier des mouvements rattachés à aucun bloc. Ce n'est pas un bloc en base :
// juste une destination de glisser-déposer et un groupe d'affichage.
const HORS_BLOC = '__hors__'

// Une séance qui est une version d'une autre (lib/cuts.ts, Workout.cut).
export interface VersionInfo {
  label: string
  sourceId: string | null       // null : l'origine a été supprimée
  sourceName: string
  sourceChanged: boolean        // l'origine a changé depuis la copie
  retouched: boolean            // la version a été modifiée depuis sa création
}
// Les versions enregistrées d'une séance, par l'utilisateur courant.
export interface SavedVersion { id: string; label: string }

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function WorkoutDetailClient({ workout: initial, backTo, isAdmin, passages = 0, dernierPassage = null, versionInfo = null, savedVersions = [] }: { workout: Workout; backTo?: string; isAdmin?: boolean; passages?: number; dernierPassage?: string | null; versionInfo?: VersionInfo | null; savedVersions?: SavedVersion[] }) {
  const router = useRouter()

  const [editMode, setEditMode] = useState(false)
  const [editStates, setEditStates] = useState<EditState[]>([])
  const [blockInstructions, setBlockInstructions] = useState<Record<string, string>>({})
  const [blockSuperset, setBlockSuperset] = useState<Record<string, boolean>>({})
  const [blockDropset, setBlockDropset] = useState<Record<string, boolean>>({})
  // Section d'un bloc : '' = hors section. Une section est la suite de blocs
  // CONSÉCUTIFS portant le même nom — il n'y a pas d'entité « section », donc
  // rien à créer, à remapper ni à nettoyer.
  const [blockSection, setBlockSection] = useState<Record<string, string>>({})
  const [blocsSelectionnes, setBlocsSelectionnes] = useState<Set<string>>(new Set())
  const [blockTitle, setBlockTitle] = useState<Record<string, string>>({})
  const [blockRestAfter, setBlockRestAfter] = useState<Record<string, number | null>>({})
  // Rôle choisi par bloc ; '' = « Auto », déduit du nom (lib/block-role.ts).
  const [blockRole, setBlockRole] = useState<Record<string, string>>({})
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [imageUrl, setImageUrl] = useState<string | null>(initial.imageUrl ?? null)
  const [imagePosition, setImagePosition] = useState<string | null>(initial.imagePosition ?? null)
  const originals = initial.movements

  const [duplicating, setDuplicating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showAddToWeek, setShowAddToWeek] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showAssign, setShowAssign] = useState(false)
  const toast = useToast()
  const confirm = useConfirm()
  const [saving, setSaving] = useState(false)
  const [sessions, setSessions] = useState<{ id: string; doneAt: string; note?: string | null; cut?: string | null }[]>([])
  // Pastilles « Versions » cochées ; ['full'] = la séance entière.
  const [versionKeys, setVersionKeys] = useState<string[]>(['full'])
  const [showCut, setShowCut] = useState<false | 'duree' | 'blocs'>(false)
  const [showCombine, setShowCombine] = useState(false)
  const [savingVersion, setSavingVersion] = useState(false)
  const [syncingVersion, setSyncingVersion] = useState(false)
  const [sessionsOpen, setSessionsOpen] = useState(false)
  // Mobile, mode lecture : les types de la séance sont repliés derrière un
  // bouton, pour que le premier bloc tienne dans le premier écran.
  const [typesOuverts, setTypesOuverts] = useState(false)
  const [loggingSession, setLoggingSession] = useState(false)
  const [selectedMovementId, setSelectedMovementId] = useState<string | null>(null)
  const [addingToBlockId, setAddingToBlockId] = useState<string | null>(null)
  // Mouvements ajoutés en édition, pas encore persistés : symétrique avec la suppression
  // (differée jusqu'à Sauvegarder), au lieu de sauvegarder immédiatement à l'ajout.
  const [pendingAdds, setPendingAdds] = useState<{ tempId: string; blockId: string | null; orig: WorkoutMovement; es: EditState }[]>([])
  const [removedWmIds, setRemovedWmIds] = useState<Set<string>>(new Set())
  const [removedBlockIds, setRemovedBlockIds] = useState<Set<string>>(new Set())
  // Blocs ajoutés en édition, pas encore persistés — même logique différée que
  // pendingAdds pour les mouvements. Un mouvement ajouté dans un bloc pending
  // référence ce tempId comme blockId ; handleSave le remappe vers le vrai ID
  // une fois le bloc créé côté serveur.
  interface PendingBlock { tempId: string; bioType: string; instructions: string; superset: boolean; dropset: boolean; restAfter: number | null; role: string; section: string }
  const [pendingBlocks, setPendingBlocks] = useState<PendingBlock[]>([])
  const handleAddBlock = () => {
    const tempId = `new-block-${Math.random().toString(36).slice(2)}`
    setPendingBlocks(prev => [...prev, { tempId, bioType: '', instructions: '', superset: false, dropset: false, restAfter: null, role: '', section: '' }])
  }
  const [collapsedViewBlocks, setCollapsedViewBlocks] = useState<Record<string, boolean>>({})
  const toggleViewBlock = (id: string) => setCollapsedViewBlocks(prev => ({ ...prev, [id]: !prev[id] }))
  const [editTags, setEditTags] = useState<string[]>(() => initial.tags ? initial.tags.split(',').map(t => t.trim()).filter(Boolean) : [])
  const [tagInput, setTagInput] = useState('')
  const [editPublic, setEditPublic] = useState(!!initial.public)
  const [editDifficultyOverride, setEditDifficultyOverride] = useState(initial.difficultyOverride ?? '')
  const [movementOrder, setMovementOrder] = useState<Record<string, number>>({})
  const [draggedWmId, setDraggedWmId] = useState<string | null>(null)
  // Le bloc d’un mouvement devient un état modifiable : sans lui, le
  // regroupement lisait `orig.blockId` et déplacer un mouvement d’un bloc à
  // l’autre était impossible par construction, quoi qu’on fasse à l’écran.
  // `null` est une valeur légitime ici : « détaché de tout bloc ». D'où le type
  // nullable, et la lecture par `in` plutôt que par `??` partout — `??` ferait
  // retomber un détachement explicite sur le blockId d'origine.
  const [movementBlock, setMovementBlock] = useState<Record<string, string | null>>({})
  // La cible de dépôt, visée précisément : un bloc et une position entre deux
  // lignes. L’ancien modèle réordonnait pendant le survol, ce qui faisait
  // vibrer la liste et interdisait de viser le début ou la fin d’un bloc.
  const [cibleDepot, setCibleDepot] = useState<{ blockId: string; pos: number } | null>(null)
  // Ordre des blocs (édition) — même mécanique que movementOrder pour les
  // mouvements : un glisser-déposer réordonne localement, la vraie valeur
  // `order` n'est envoyée au serveur qu'à la sauvegarde, sur les blocs dont
  // la position a réellement changé.
  const [blockOrder, setBlockOrder] = useState<Record<string, number>>({})
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null)
  // Même traitement que pour les mouvements : une position visée entre deux
  // blocs, plutôt qu’un réordonnancement pendant le survol.
  const [cibleBloc, setCibleBloc] = useState<number | null>(null)

  // Déplace un mouvement vers un bloc et une position donnés, puis renumérote
  // tout le monde. La renumérotation globale est volontaire : `order` est un
  // rang global dans ce schéma, et ne renuméroter qu’un bloc laisserait des
  // rangs qui s’entrelacent entre blocs.
  const deplacerMouvement = (wmId: string, versBlocId: string, pos: number) => {
    const pend = pendingAdds.find(p => p.tempId === wmId)

    // Ordre d’affichage actuel des blocs, pour renuméroter dans le bon sens.
    const blocsOrdonnes = [
      ...initial.blocks
        .filter(b => !removedBlockIds.has(b.id))
        .slice()
        .sort((a, b) => (blockOrder[a.id] ?? a.order) - (blockOrder[b.id] ?? b.order))
        .map(b => b.id),
      // Les blocs créés dans cette édition, affichés après les autres : sans
      // eux, glisser un mouvement vers un bloc pas encore enregistré était refusé.
      ...pendingBlocks.map(pb => pb.tempId),
      // En dernier, comme à l'affichage : les orphelins se lisent après les blocs.
      HORS_BLOC,
    ]

    // Contenu de chaque bloc avant déplacement, le mouvement déplacé retiré.
    const contenu: Record<string, string[]> = {}
    for (const bid of blocsOrdonnes) contenu[bid] = getBlockOrderedIds(bid).filter(id => id !== wmId)
    if (!contenu[versBlocId]) return

    const borne = Math.max(0, Math.min(pos, contenu[versBlocId].length))
    contenu[versBlocId].splice(borne, 0, wmId)

    const cible = versBlocId === HORS_BLOC ? null : versBlocId
    if (pend) {
      // Un mouvement pas encore enregistré n’a pas de ligne en base : c’est
      // `pendingAdds` qui porte son bloc.
      setPendingAdds(prev => prev.map(x => x.tempId === wmId ? { ...x, blockId: cible } : x))
    } else {
      setMovementBlock(prev => ({ ...prev, [wmId]: cible }))
    }

    const rangs: Record<string, number> = {}
    let n = 0
    for (const bid of blocsOrdonnes) for (const id of contenu[bid]) rangs[id] = n++
    setMovementOrder(prev => ({ ...prev, ...rangs }))
  }

  // Une zone de dépôt entre deux lignes. Haute de 2 px au repos pour ne pas
  // écarter la liste, elle s’épaissit et se colore dès qu’on la survole avec
  // un mouvement en main. Le padding invisible lui donne une cible de 14 px,
  // sinon elle serait impossible à viser.
  // Fonction de rendu, PAS un composant : defini dans le corps du composant,
  // un composant est un type neuf a chaque rendu, et React demonte puis remonte
  // son sous-arbre. La zone disparaissait donc sous le curseur en plein glisser.
  const zoneDepot = (blockId: string, pos: number) => {
    const actif = !!draggedWmId
    const vise = cibleDepot?.blockId === blockId && cibleDepot?.pos === pos
    if (!actif) return null
    return (
      <div
        onDragOver={e => { e.preventDefault(); if (!vise) setCibleDepot({ blockId, pos }) }}
        onDragLeave={() => { if (vise) setCibleDepot(null) }}
        onDrop={e => {
          e.preventDefault()
          if (draggedWmId) reordonner(draggedWmId, blockId, pos)
          setDraggedWmId(null); setCibleDepot(null)
        }}
        style={{ height: 2, margin: '-6px 0', padding: '6px 0', boxSizing: 'content-box' }}
      >
        <div style={{
          height: 2, borderRadius: 2,
          background: vise ? 'var(--accent)' : 'transparent',
          boxShadow: vise ? '0 0 0 3px color-mix(in srgb, var(--crimson) 18%, transparent)' : 'none',
          transition: 'background 90ms',
        }} />
      </div>
    )
  }

  // Le casier (bloc, ou HORS_BLOC) d'une ligne, enregistrée ou ajoutée.
  const casierDeLigne = (rowId: string): string => {
    const pend = pendingAdds.find(x => x.tempId === rowId)
    if (pend) return pend.blockId ?? HORS_BLOC
    const o = originals.find(x => x.id === rowId)
    return o ? casier(o) : HORS_BLOC
  }

  const poserRepos = (rowId: string, rest: number | null) => {
    setEditStates(prev => prev.map((es, i) => originals[i]?.id === rowId ? { ...es, rest } : es))
    setPendingAdds(prev => prev.map(x => x.tempId === rowId ? { ...x, es: { ...x.es, rest } } : x))
  }

  // Déplacer un mouvement (glisser à la souris OU flèches, ces dernières seules
  // utilisables au doigt : le glisser HTML5 n'existe pas sur écran tactile).
  // Passe par deplacerMouvement, puis fait suivre la règle des blocs enchaînés
  // : si le dernier mouvement d'un bloc superset/dropset change, le nouveau
  // dernier reprend le repos d'avant le tour suivant et l'ancien passe à 0.
  const reordonner = (rowId: string, versBlocId: string, pos: number) => {
    const deBloc = casierDeLigne(rowId)
    const blocs = deBloc === versBlocId ? [versBlocId] : [deBloc, versBlocId]
    const avant = Object.fromEntries(blocs.map(b => [b, getBlockOrderedIds(b)]))
    deplacerMouvement(rowId, versBlocId, pos)
    for (const b of blocs) {
      if (b === HORS_BLOC || !estEnchaine(b)) continue
      const apres = avant[b].filter(id => id !== rowId)
      if (b === versBlocId) apres.splice(Math.max(0, Math.min(pos, apres.length)), 0, rowId)
      const ancien = avant[b][avant[b].length - 1]
      const nouveau = apres[apres.length - 1]
      if (!nouveau || ancien === nouveau) continue
      poserRepos(nouveau, ancien ? getRowRest(ancien) : null)
      for (const id of apres) if (id !== nouveau) poserRepos(id, 0)
    }
  }

  // Flèches monter/descendre d'une ligne dans son bloc.
  const fleches = (blocId: string, rowId: string, pos: number, n: number) => ({
    onMonter: pos > 0 ? () => reordonner(rowId, blocId, pos - 1) : undefined,
    onDescendre: pos < n - 1 ? () => reordonner(rowId, blocId, pos + 1) : undefined,
  })

  const deplacerBloc = (blocId: string, pos: number) => {
    const ordre = initial.blocks
      .filter(b => !removedBlockIds.has(b.id))
      .slice()
      .sort((a, b) => (blockOrder[a.id] ?? a.order) - (blockOrder[b.id] ?? b.order))
      .map(b => b.id)
    // Nouvel ordre et section du bloc : règles et cas limites dans
    // lib/workout-order.ts (deplacerBlocDans) et son test. null = reposé à sa
    // place, rien ne doit changer.
    const parId = new Map(initial.blocks.map(b => [b.id, b]))
    const res = deplacerBlocDans(ordre, blocId, pos, id => sectionDe(parId.get(id)!))
    if (!res) return
    const ids = res.ids
    const rangs: Record<string, number> = {}
    ids.forEach((id, i) => { rangs[id] = i })
    setBlockOrder(prev => ({ ...prev, ...rangs }))

    // Un bloc déplacé prend la section de l'endroit où on le lâche (choix de
    // l'utilisateur). Garder sa section d'origine faisait d'un bloc sorti du
    // milieu de « PUSH » une seconde section « PUSH » isolée plus bas.
    // La règle : il rejoint le groupe du bloc AU-DESSUS de lui — c'est le groupe
    // qu'il prolonge. Lâché tout en haut, il rejoint celui du bloc en dessous.
    // Entre deux blocs d'une même section, les deux règles donnent la même.
    setBlockSection(prev => ({ ...prev, [blocId]: res.section }))


    // Les mouvements suivent leur bloc : leur rang global doit être recalculé,
    // sinon l’ordre affiché et l’ordre enregistré divergent.
    const rangsMvt: Record<string, number> = {}
    let n = 0
    for (const bid of ids) for (const mid of getBlockOrderedIds(bid)) rangsMvt[mid] = n++
    setMovementOrder(prev => ({ ...prev, ...rangsMvt }))
  }

  // Zone de dépôt entre deux blocs.
  const zoneBloc = (pos: number) => {
    if (!draggedBlockId) return null
    const vise = cibleBloc === pos
    // Purement visuelle : c'est le bloc entier qui reçoit le glisser et décide
    // de la position (voir le conteneur du bloc). Garder ici ses propres
    // gestionnaires ferait jouer le dépôt deux fois, une par niveau.
    return (
      <div style={{ height: 3, margin: '-8px 0', padding: '8px 0', boxSizing: 'content-box', pointerEvents: 'none' }}>
        <div style={{
          height: 3, borderRadius: 2,
          background: vise ? 'var(--gold)' : 'transparent',
          boxShadow: vise ? '0 0 0 3px color-mix(in srgb, var(--gold) 20%, transparent)' : 'none',
          transition: 'background 90ms',
        }} />
      </div>
    )
  }

  // ── Superset : mêmes séries pour tout le bloc, repos 0 sauf sur le dernier ──
  // Un bloc superset enchaîne ses mouvements sans pause (1→2→…→X), puis observe
  // un repos avant de recommencer le tour. Ce repos vit sur le dernier mouvement
  // du bloc ; les autres n'ont donc pas de repos éditable (forcé à 0).
  const isSupersetBlock = (blockId: string): boolean =>
    blockSuperset[blockId] ?? pendingBlocks.find(pb => pb.tempId === blockId)?.superset ?? false

  // Un dropset obéit EXACTEMENT aux deux mêmes règles de cohérence : un seul
  // nombre de séries pour tout le bloc (ici : le nombre de descentes), et repos
  // 0 partout sauf sur le dernier palier. Ce qui change est le vocabulaire, et
  // une règle de plus — les répétitions valent « Échec » par défaut, puisqu'un
  // palier se mène à l'échec par définition.
  const isDropsetBlock = (blockId: string): boolean =>
    blockDropset[blockId] ?? pendingBlocks.find(pb => pb.tempId === blockId)?.dropset ?? false

  // « Enchaîné » = superset OU dropset. C'est ce prédicat, et non `isSupersetBlock`,
  // que doivent interroger toutes les règles de cohérence.
  const estEnchaine = (blockId: string): boolean => isSupersetBlock(blockId) || isDropsetBlock(blockId)

  // ── Sections ────────────────────────────────────────────────────────────
  const sectionDe = (b: { id: string; section?: string | null }): string =>
    blockSection[b.id] ?? b.section ?? ''

  const blocsOrdonnes = (): WorkoutBlock[] => initial.blocks
    .filter(b => !removedBlockIds.has(b.id))
    .slice()
    .sort((a, b) => (blockOrder[a.id] ?? a.order) - (blockOrder[b.id] ?? b.order))

  const basculerSelection = (id: string) => setBlocsSelectionnes(prev => {
    const n = new Set(prev)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  // Regrouper, c'est rendre les blocs CONSÉCUTIFS puis leur poser le même nom.
  // Sans le rassemblement, une sélection discontinue (blocs 2, 3 et 5) donnerait
  // deux sections du même nom au lieu d'une — correct selon la règle, mais ce
  // n'est pas ce que « regrouper » veut dire. Les blocs choisis remontent donc
  // à la position du premier d'entre eux, dans leur ordre relatif.
  const creerSection = (nom: string) => {
    const choisis = blocsSelectionnes
    if (choisis.size === 0) return
    const ordre = blocsOrdonnes().map(b => b.id)
    const premier = ordre.findIndex(id => choisis.has(id))
    if (premier === -1) return
    const pris = ordre.filter(id => choisis.has(id))
    const reste = ordre.filter(id => !choisis.has(id))
    // Le point d'insertion : le nombre de blocs non choisis qui se trouvaient
    // avant le premier choisi.
    const pivot = reste.filter(id => ordre.indexOf(id) < premier).length
    const nouvel = [...reste.slice(0, pivot), ...pris, ...reste.slice(pivot)]

    const rangs: Record<string, number> = {}
    nouvel.forEach((id, i) => { rangs[id] = i })
    setBlockOrder(prev => ({ ...prev, ...rangs }))
    setBlockSection(prev => {
      const n = { ...prev }
      for (const id of pris) n[id] = nom
      return n
    })
    setBlocsSelectionnes(new Set())
  }

  const retirerDeSection = () => {
    setBlockSection(prev => {
      const n = { ...prev }
      for (const id of blocsSelectionnes) n[id] = ''
      return n
    })
    setBlocsSelectionnes(new Set())
  }

  // Renommer une section = renommer tous les blocs de la suite. Il n'y a pas de
  // ligne « section » à mettre à jour ailleurs.
  const renommerSection = (ancien: string, nouveau: string) => {
    setBlockSection(prev => {
      const n = { ...prev }
      for (const b of blocsOrdonnes()) {
        if ((prev[b.id] ?? b.section ?? '') === ancien) n[b.id] = nouveau
      }
      return n
    })
  }

  // Ordre d'un bloc = mouvements existants (triés) puis mouvements en attente
  // (dans leur ordre d'ajout) — fonctionne aussi bien pour un bloc existant
  // que pour un bloc tout juste créé (où seuls des pendingAdds existent).
  // Le bloc courant d’un mouvement : celui où le glisser-déposer l’a mis,
  // sinon celui d’origine.
  const blocDe = (o: { id: string; blockId?: string | null }): string | null =>
    o.id in movementBlock ? movementBlock[o.id] : (o.blockId ?? null)

  // « Hors bloc » se manipule comme un bloc : même groupement, mêmes zones de
  // dépôt, même renumérotation. Sans ça, un mouvement détaché n'a aucun endroit
  // où être déposé — et c'est exactement ce qui rendait les 15 orphelins d'Alan
  // Hanik impossibles à rattacher.
  // Trois cas tombent dans « hors bloc », et pas seulement le premier :
  //   blockId nul ; blockId pointant vers un bloc qui n'existe plus (donnée
  //   abîmée) ; bloc supprimé dans la session d'édition en cours — la relation
  //   est optionnelle, donc sa suppression détachera ces mouvements plutôt que
  //   de les effacer. Les montrer évite d'en fabriquer de nouveaux sans le voir.
  const casier = (o: { id: string; blockId?: string | null }): string => {
    const b = blocDe(o)
    if (!b || removedBlockIds.has(b)) return HORS_BLOC
    const existe = initial.blocks.some(x => x.id === b) || pendingBlocks.some(p => p.tempId === b)
    return existe ? b : HORS_BLOC
  }

  // Existants ET ajouts de cette édition, triés ENSEMBLE. Avant, les ajouts
  // étaient collés en fin de bloc dans leur ordre d'ajout, quel que soit le rang
  // que le glisser leur avait donné : impossible de mettre les paliers d'un
  // dropset dans l'ordre sans sauvegarder d'abord. Un ajout jamais déplacé
  // n'a pas de rang : il reste en fin de bloc, dans l'ordre où on l'a ajouté.
  const getBlockOrderedIds = (blockId: string): string[] => {
    const existants = originals
      .filter(o => casier(o) === blockId && !removedWmIds.has(o.id))
      .map(o => ({ id: o.id, rang: movementOrder[o.id] ?? o.order }))
    const ajouts = pendingAdds
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => (p.blockId ?? HORS_BLOC) === blockId)
      .map(({ p, i }) => ({ id: p.tempId, rang: movementOrder[p.tempId] ?? 1e9 + i }))
    return ordreDuCasier([...existants, ...ajouts])
  }

  const getRowSets = (rowId: string): number => {
    const pend = pendingAdds.find(p => p.tempId === rowId)
    if (pend) return pend.es.sets
    const idx = originals.findIndex(o => o.id === rowId)
    return idx !== -1 ? editStates[idx].sets : 2
  }

  const getRowRest = (rowId: string): number | null => {
    const pend = pendingAdds.find(p => p.tempId === rowId)
    if (pend) return pend.es.rest
    const idx = originals.findIndex(o => o.id === rowId)
    return idx !== -1 ? editStates[idx].rest : null
  }

  // Ces trois fonctions passent par `blocDe` et non par `originals[i].blockId` :
  // depuis le glisser-déposer entre blocs, le bloc d'un mouvement est celui où la
  // souris l'a posé, et le `blockId` d'origine ne vaut plus que jusqu'au premier
  // déplacement. Les lire sur l'original égalisait l'ancien bloc et pas le nouveau.
  const syncSupersetSets = (blockId: string, sets: number) => {
    setEditStates(prev => prev.map((es, i) => originals[i] && blocDe(originals[i]) === blockId ? { ...es, sets } : es))
    setPendingAdds(prev => prev.map(p => p.blockId === blockId ? { ...p, es: { ...p.es, sets } } : p))
  }

  const zeroRestExceptLast = (blockId: string) => {
    const orderedIds = getBlockOrderedIds(blockId)
    const lastId = orderedIds[orderedIds.length - 1]
    setEditStates(prev => prev.map((es, i) => {
      const o = originals[i]
      return (o && blocDe(o) === blockId && o.id !== lastId) ? { ...es, rest: 0 } : es
    }))
    setPendingAdds(prev => prev.map(p => (p.blockId === blockId && p.tempId !== lastId) ? { ...p, es: { ...p.es, rest: 0 } } : p))
  }

  // Les répétitions d'un palier : « Échec » par défaut. On ne touche QUE les
  // lignes laissées à la valeur par défaut (« 10 ») — écraser une prescription
  // que l'utilisateur a saisie serait une perte silencieuse.
  const echecParDefaut = (blockId: string) => {
    const ids = new Set(getBlockOrderedIds(blockId))
    setEditStates(prev => prev.map((es, i) => {
      const o = originals[i]
      return (o && ids.has(o.id) && (es.reps === '10' || es.reps === '')) ? { ...es, reps: FAILURE_REPS } : es
    }))
    setPendingAdds(prev => prev.map(p =>
      (ids.has(p.tempId) && (p.es.reps === '10' || p.es.reps === '')) ? { ...p, es: { ...p.es, reps: FAILURE_REPS } } : p))
  }

  // Un seul point d'entrée pour les deux régimes : ils sont exclusifs, et les
  // activer séparément laissait la porte ouverte à un bloc marqué les deux.
  const handleToggleRegime = (blockId: string, isPending: boolean, regime: 'superset' | 'dropset') => {
    const dejaActif = regime === 'superset' ? isSupersetBlock(blockId) : isDropsetBlock(blockId)
    const turningOn = !dejaActif
    const superset = turningOn && regime === 'superset'
    const dropset = turningOn && regime === 'dropset'

    if (isPending) {
      setPendingBlocks(prev => prev.map(x => x.tempId === blockId ? { ...x, superset, dropset } : x))
    } else {
      setBlockSuperset(prev => ({ ...prev, [blockId]: superset }))
      setBlockDropset(prev => ({ ...prev, [blockId]: dropset }))
    }

    if (turningOn) {
      const orderedIds = getBlockOrderedIds(blockId)
      if (orderedIds.length > 0) {
        syncSupersetSets(blockId, getRowSets(orderedIds[0]))
        zeroRestExceptLast(blockId)
        if (dropset) echecParDefaut(blockId)
      }
    }
  }

  const handleAddMovementToBlock = (blockId: string, m: PickableMovement) => {
    const resolvedBlockId = blockId === '__flat__' ? null : blockId
    const tempId = `new-${Math.random().toString(36).slice(2)}`
    const movement: Movement = { id: m.id, name: m.name, bioType: m.bioType, complexity: m.complexity, equipment: m.equipment, description: m.description, videoUrl: m.videoUrl }
    // Dans un bloc superset, le nouveau mouvement hérite du nombre de séries commun
    // et n'a pas de repos éditable tant qu'il n'est pas le dernier du bloc.
    const isSuper = !!resolvedBlockId && estEnchaine(resolvedBlockId)
    const existingIds = resolvedBlockId ? getBlockOrderedIds(resolvedBlockId) : []
    const previousLastId = existingIds[existingIds.length - 1] ?? null
    const sets = isSuper && existingIds.length > 0 ? getRowSets(existingIds[0]) : 2
    const orig: WorkoutMovement = { id: tempId, movementId: m.id, order: Number.MAX_SAFE_INTEGER, sets, reps: '10', duration: null, rest: isSuper ? 0 : null, movement, blockId: resolvedBlockId }
    setPendingAdds(prev => [...prev, { tempId, blockId: resolvedBlockId, orig, es: toEditState(orig) }])
    setAddingToBlockId(null)
    // Ce nouveau mouvement devient le dernier du bloc : l'ancien dernier n'a plus
    // à avoir de repos éditable, on le remet à 0.
    if (isSuper && previousLastId) {
      setEditStates(prev => prev.map((es, i) => originals[i]?.id === previousLastId ? { ...es, rest: 0 } : es))
      setPendingAdds(prev => prev.map(p => p.tempId === previousLastId ? { ...p, es: { ...p.es, rest: 0 } } : p))
    }
  }

  // Track last viewed (fire-and-forget)
  useEffect(() => {
    fetch(`/api/workouts/${initial.id}/view`, { method: 'POST' }).catch(() => {})
  }, [initial.id])

  // Load sessions
  useEffect(() => {
    fetch(`/api/workouts/${initial.id}/sessions`)
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setSessions(data) })
      .catch(() => {})
  }, [initial.id])

  // Dernière perf par mouvement — aperçu "la dernière fois" avant de lancer la séance
  const [lastPerf, setLastPerf] = useState<Record<string, LastPerf>>({})
  useEffect(() => {
    fetch(`/api/workouts/${initial.id}/last-performance`)
      .then(r => r.json())
      .then(d => setLastPerf(d || {}))
      .catch(() => {})
  }, [initial.id])

  const handleLogSession = async () => {
    setLoggingSession(true)
    const res = await fetch(`/api/workouts/${initial.id}/sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(version ? { cut: sessionCutJson(version) } : {}) }).catch(() => null)
    if (!res || !res.ok) {
      toast('Impossible d\'enregistrer la séance', 'error')
      setLoggingSession(false)
      return
    }
    const s = await res.json()
    setSessions(prev => [s, ...prev])
    setLoggingSession(false)
    toast('Séance enregistrée ✓')
  }

  // Session toast auto-hide already handled above

  // Auto-enter edit mode if navigated with ?edit=1
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('edit') === '1') {
      handleEnterEdit()
      window.history.replaceState({}, '', window.location.pathname)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Dirty checks ──
  const isDirtyMovements = editMode && (pendingAdds.length > 0 || editStates.some((es, i) => {
    const orig = originals[i]
    return es.movementId !== orig.movementId || es.sets !== (orig.sets ?? 2) || es.reps !== (orig.reps ?? '10') || es.duration !== (orig.duration ?? null) || es.rest !== (orig.rest ?? null)
  }))
  const blockChanged = (b: WorkoutBlock) =>
    (blockInstructions[b.id] ?? '') !== (b.instructions ?? '') ||
    (blockSuperset[b.id] ?? false) !== !!b.superset ||
    (blockDropset[b.id] ?? false) !== !!b.dropset ||
    (blockSection[b.id] ?? b.section ?? '') !== (b.section ?? '') ||
    (blockTitle[b.id] ?? '') !== (b.bioType ?? '') ||
    (blockRestAfter[b.id] ?? null) !== (b.restAfter ?? null) ||
    (blockRole[b.id] ?? '') !== (b.role ?? '')
  const isDirtyBlocks = editMode && initial.blocks.some(blockChanged)
  // Champ vidé = pas un changement : on ne doit jamais envoyer un nom vide
  const isDirtyName = editMode && editName.trim() !== '' && editName.trim() !== initial.name
  const isDirtyDescription = editMode && stripHtml(editDescription) !== stripHtml(initial.description ?? '')
  const isDirtyImage = editMode && imageUrl !== (initial.imageUrl ?? null)
  const isDirtyImagePosition = editMode && !isDirtyImage && imagePosition !== (initial.imagePosition ?? null)
  const isDirtyTags = editMode && editTags.join(',') !== (initial.tags ?? '')
  const isDirtyPublic = editMode && editPublic !== !!initial.public
  const isDirtyDifficultyOverride = editMode && editDifficultyOverride !== (initial.difficultyOverride ?? '')
  const isDirtyOrder = editMode && originals.some(o => (movementOrder[o.id] ?? o.order) !== o.order)
  const isDirtyBlockOrder = editMode && initial.blocks.some(b => (blockOrder[b.id] ?? b.order) !== b.order)
  // Changer un mouvement de bloc sans changer son rang global n'était détecté
  // par rien : ni `isDirtyMovements` (qui ne compare que les champs de série),
  // ni `isDirtyOrder`. Déplacer la dernière ligne d'un bloc vers le début du
  // suivant laisse justement le rang inchangé — la barre affichait « Aucune
  // modification » et le bouton Sauvegarder disparaissait, alors que l'écran
  // montrait bien le mouvement à sa nouvelle place. `handleSave`, lui, savait
  // déjà envoyer le changement : il n'était jamais appelé.
  const isDirtyBlockMembership = editMode && originals.some(o => blocDe(o) !== (o.blockId ?? null))
  const isDirty = isDirtyMovements || isDirtyBlocks || isDirtyName || isDirtyDescription || isDirtyImage || isDirtyImagePosition || isDirtyTags || isDirtyPublic || isDirtyDifficultyOverride || isDirtyOrder || isDirtyBlockOrder || isDirtyBlockMembership || removedWmIds.size > 0 || removedBlockIds.size > 0 || pendingBlocks.length > 0

  const pendingCount = editMode
    ? editStates.filter((es, i) => {
        const orig = originals[i]
        return es.movementId !== orig.movementId || es.sets !== (orig.sets ?? 2) || es.reps !== (orig.reps ?? '10') || es.duration !== (orig.duration ?? null) || es.rest !== (orig.rest ?? null)
      }).length
      + initial.blocks.filter(blockChanged).length
      + (isDirtyName ? 1 : 0)
      + (isDirtyDescription ? 1 : 0)
      + (isDirtyImage ? 1 : 0)
      + (isDirtyOrder ? 1 : 0)
      + (isDirtyBlockOrder ? 1 : 0)
      + originals.filter(o => blocDe(o) !== (o.blockId ?? null)).length
      + removedWmIds.size
      + removedBlockIds.size
      + pendingAdds.length
      + pendingBlocks.length
    : 0

  const handleEnterEdit = () => {
    setEditStates(initial.movements.map(toEditState))
    const initBI: Record<string, string> = {}
    const initBS: Record<string, boolean> = {}
    const initBD: Record<string, boolean> = {}
    const initBT: Record<string, string> = {}
    const initRA: Record<string, number | null> = {}
    const initRO: Record<string, string> = {}
    const initSE: Record<string, string> = {}
    initial.blocks.forEach(b => { initBI[b.id] = b.instructions ?? ''; initBS[b.id] = !!b.superset; initBD[b.id] = !!b.dropset; initBT[b.id] = b.bioType ?? ''; initRA[b.id] = b.restAfter ?? null; initRO[b.id] = b.role ?? ''; initSE[b.id] = b.section ?? '' })
    setBlockInstructions(initBI)
    setBlockSuperset(initBS)
    setBlockDropset(initBD)
    setBlockTitle(initBT)
    setBlockRestAfter(initRA)
    setBlockRole(initRO)
    setBlockSection(initSE)
    setBlocsSelectionnes(new Set())
    setEditName(initial.name)
    setEditDescription(initial.description ?? '')
    setImageUrl(initial.imageUrl ?? null); setImagePosition(initial.imagePosition ?? null)
    setEditPublic(!!initial.public)
    setEditDifficultyOverride(initial.difficultyOverride ?? '')
    setRemovedWmIds(new Set()); setRemovedBlockIds(new Set()); setPendingAdds([]); setPendingBlocks([])
    const initOrder: Record<string, number> = {}
    initial.movements.forEach(wm => { initOrder[wm.id] = wm.order })
    setMovementOrder(initOrder)
    const initBlockOrder: Record<string, number> = {}
    initial.blocks.forEach(b => { initBlockOrder[b.id] = b.order })
    setBlockOrder(initBlockOrder)
    setEditMode(true)
  }

  const handleCancelAll = () => {
    setEditStates(initial.movements.map(toEditState))
    const initBI: Record<string, string> = {}
    const initBS: Record<string, boolean> = {}
    const initBD: Record<string, boolean> = {}
    const initBT: Record<string, string> = {}
    const initRA: Record<string, number | null> = {}
    const initRO: Record<string, string> = {}
    const initSE: Record<string, string> = {}
    initial.blocks.forEach(b => { initBI[b.id] = b.instructions ?? ''; initBS[b.id] = !!b.superset; initBD[b.id] = !!b.dropset; initBT[b.id] = b.bioType ?? ''; initRA[b.id] = b.restAfter ?? null; initRO[b.id] = b.role ?? ''; initSE[b.id] = b.section ?? '' })
    setBlockInstructions(initBI)
    setBlockSuperset(initBS)
    setBlockDropset(initBD)
    setBlockTitle(initBT)
    setBlockRestAfter(initRA)
    setBlockRole(initRO)
    setBlockSection(initSE)
    setBlocsSelectionnes(new Set())
    setEditName(initial.name)
    setEditDescription(initial.description ?? '')
    setImageUrl(initial.imageUrl ?? null); setImagePosition(initial.imagePosition ?? null)
    setEditPublic(!!initial.public)
    setEditDifficultyOverride(initial.difficultyOverride ?? '')
    setRemovedWmIds(new Set()); setRemovedBlockIds(new Set()); setPendingAdds([]); setPendingBlocks([])
    const initOrder: Record<string, number> = {}
    initial.movements.forEach(wm => { initOrder[wm.id] = wm.order })
    setMovementOrder(initOrder)
    const initBlockOrder: Record<string, number> = {}
    initial.blocks.forEach(b => { initBlockOrder[b.id] = b.order })
    setBlockOrder(initBlockOrder)
    setEditMode(false)
  }

  const handleUpdate = (idx: number, patch: Partial<EditState>) => {
    setEditStates(prev => prev.map((es, i) => i === idx ? { ...es, ...patch } : es))
    // Superset : les séries doivent rester identiques sur tout le bloc.
    if (patch.sets !== undefined) {
      const o = originals[idx]
      const blockId = o ? blocDe(o) : null
      if (blockId && estEnchaine(blockId)) syncSupersetSets(blockId, patch.sets)
    }
  }

  // Même logique que handleUpdate, mais pour un mouvement encore en attente
  // (pendingAdds) — utilisé par les lignes ajoutées en édition avant sauvegarde.
  const handlePendingUpdate = (tempId: string, patch: Partial<EditState>, blockId: string | null) => {
    setPendingAdds(prev => prev.map(x => x.tempId === tempId ? { ...x, es: { ...x.es, ...patch } } : x))
    if (patch.sets !== undefined && blockId && estEnchaine(blockId)) syncSupersetSets(blockId, patch.sets)
  }

  const handleRevert = (idx: number) =>
    setEditStates(prev => prev.map((es, i) => i === idx ? toEditState(originals[i]) : es))

  const handleSave = async () => {
    setSaving(true)

    // Filet de sécurité superset : quel que soit l'état de l'UI (un réordonnancement
    // par glisser-déposer ne remet pas à jour "qui est le dernier", par exemple), on
    // recalcule ici la contrainte réelle — mêmes séries partout, repos 0 sauf sur le
    // dernier mouvement du bloc — et on l'applique aux corps de requête plus bas.
    const forcedSets = new Map<string, number>()
    const forcedRest = new Map<string, number | null>()
    const allBlockIds = new Set([
      ...initial.blocks.filter(b => !removedBlockIds.has(b.id)).map(b => b.id),
      ...pendingBlocks.map(pb => pb.tempId),
    ])
    allBlockIds.forEach(blockId => {
      if (!estEnchaine(blockId)) return
      const ordered = getBlockOrderedIds(blockId)
      if (ordered.length === 0) return
      const targetSets = getRowSets(ordered[0])
      const lastId = ordered[ordered.length - 1]
      ordered.forEach(rowId => {
        forcedSets.set(rowId, targetSets)
        forcedRest.set(rowId, rowId === lastId ? getRowRest(rowId) : 0)
      })
    })

    // Les blocs en attente doivent exister côté serveur AVANT les mouvements qui
    // les référencent : cette étape est donc séquentielle, avant le Promise.all
    // qui gère le reste (indépendant entre les entrées).
    const blockIdMap: Record<string, string> = {}
    if (pendingBlocks.length > 0) {
      const created = await Promise.all(pendingBlocks.map(pb =>
        fetch(`/api/workouts/${initial.id}/blocks`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bioType: pb.bioType || null, instructions: pb.instructions || null, superset: pb.superset, dropset: pb.dropset, restAfter: pb.restAfter, role: pb.role || null, section: pb.section || null }),
        }).then(r => r.ok ? r.json() : null).catch(() => null)
      ))
      if (created.some(c => !c)) {
        setSaving(false)
        toast('Un bloc n\'a pas pu être créé — réessaie.', 'error')
        return
      }
      pendingBlocks.forEach((pb, i) => { blockIdMap[pb.tempId] = created[i].id })
    }

    // Le rang FINAL de chaque mouvement, existant ou ajouté, dans l'ordre où
    // l'écran les montre : blocs dans leur ordre, blocs créés dans cette édition
    // à la suite, puis le hors-bloc ; dans chaque bloc, l'ordre affiché.
    // On l'envoie explicitement à chaque écriture. Avant, les ajouts partaient en
    // parallèle et le serveur leur donnait « dernier rang + 1 » : même dernier lu
    // par toutes les requêtes (rangs en double), et pris en fin de séance quel
    // que soit le bloc (blocs entrelacés). La séance active, qui suit les rangs,
    // sautait alors d'un bloc à l'autre — fatal en plein dropset.
    // Effet de bord voulu : sauvegarder une séance aux rangs abîmés les répare.
    // Calcul testé dans lib/workout-order.test.ts.
    const rangsFinaux = calculerRangsFinaux(
      [...blocsOrdonnes().map(b => b.id), ...pendingBlocks.map(pb => pb.tempId), HORS_BLOC].map(getBlockOrderedIds),
    )

    const rangDe = (id: string, repli: number) => rangsFinaux.get(id) ?? repli

    const changedMovements = editStates.filter((es, i) => {
      const orig = originals[i]
      const effSets = forcedSets.get(orig.id) ?? es.sets
      const effRest = forcedRest.has(orig.id) ? forcedRest.get(orig.id)! : es.rest
      return es.movementId !== orig.movementId || effSets !== (orig.sets ?? 2) || es.reps !== (orig.reps ?? '10')
        || es.duration !== (orig.duration ?? null) || effRest !== (orig.rest ?? null)
        || rangDe(orig.id, orig.order) !== orig.order
        || blocDe(orig) !== (orig.blockId ?? null)
    })
    const blockOrderChanged = (b: WorkoutBlock) => (blockOrder[b.id] ?? b.order) !== b.order
    const changedBlocks = initial.blocks.filter(b => blockChanged(b) || blockOrderChanged(b))

    const results = await Promise.all([
      ...changedMovements.map(es => {
        const absIdx = editStates.indexOf(es)
        const orig = originals[absIdx]
        const effSets = forcedSets.get(orig.id) ?? es.sets
        const effRest = forcedRest.has(orig.id) ? forcedRest.get(orig.id)! : es.rest
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: Record<string, any> = {}
        if (es.movementId !== orig.movementId) body.newMovementId = es.movementId
        if (effSets !== (orig.sets ?? 2)) body.sets = effSets
        if (es.reps !== (orig.reps ?? '10')) body.reps = es.reps
        if (es.duration !== (orig.duration ?? null)) body.duration = es.duration
        if (effRest !== (orig.rest ?? null)) body.rest = effRest
        if (rangDe(orig.id, orig.order) !== orig.order) body.order = rangDe(orig.id, orig.order)
        // Le PATCH accepte blockId depuis le 11/10 ; le client ne s’en servait
        // pas, d’où l’impossibilité de déplacer un mouvement entre deux blocs.
        // `blocDe` et non `movementBlock[...] ?? …` : la valeur null veut dire
        // « détaché », et la route PATCH l'accepte comme tel.
        const bidCible = blocDe(orig)
        if (bidCible !== (orig.blockId ?? null)) body.blockId = bidCible
        return fetch(`/api/workouts/${initial.id}/movements/${orig.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        }).catch(() => null)
      }),
      ...changedBlocks.map(b =>
        fetch(`/api/workouts/${initial.id}/blocks/${b.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instructions: blockInstructions[b.id], superset: blockSuperset[b.id] ?? false, dropset: blockDropset[b.id] ?? false, section: blockSection[b.id] ?? b.section ?? '',
            bioType: blockTitle[b.id] || null, restAfter: blockRestAfter[b.id] ?? null,
            role: blockRole[b.id] || null,
            ...(blockOrderChanged(b) ? { order: blockOrder[b.id] } : {}),
          }),
        }).catch(() => null)
      ),
      ...((isDirtyName || isDirtyDescription || isDirtyTags || isDirtyPublic || isDirtyDifficultyOverride || isDirtyImage || isDirtyImagePosition) ? [
        fetch(`/api/workouts/${initial.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(isDirtyName ? { name: editName.trim() } : {}),
            ...(isDirtyDescription ? { description: editDescription } : {}),
            ...(isDirtyTags ? { tags: editTags.join(',') || null } : {}),
            ...(isDirtyPublic ? { public: editPublic } : {}),
            ...(isDirtyDifficultyOverride ? { difficultyOverride: editDifficultyOverride || null } : {}),
            ...(isDirtyImage ? { imageUrl } : {}),
            ...(isDirtyImagePosition ? { imagePosition } : {}),
          }),
        }).catch(() => null)
      ] : []),
      ...[...removedWmIds].map(wmId =>
        fetch(`/api/workouts/${initial.id}/movements/${wmId}`, { method: 'DELETE' }).catch(() => null)
      ),
      ...[...removedBlockIds].map(blockId =>
        fetch(`/api/workouts/${initial.id}/blocks/${blockId}`, { method: 'DELETE' }).catch(() => null)
      ),
      ...pendingAdds.map(p => {
        const blockId = p.blockId !== null ? (blockIdMap[p.blockId] ?? p.blockId) : null
        const sets = forcedSets.get(p.tempId) ?? p.es.sets
        const rest = forcedRest.has(p.tempId) ? forcedRest.get(p.tempId)! : p.es.rest
        return fetch(`/api/workouts/${initial.id}/movements`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ movementId: p.es.movementId, blockId, sets, reps: p.es.reps, duration: p.es.duration, rest, order: rangsFinaux.get(p.tempId) }),
        }).catch(() => null)
      }),
    ])

    const failed = results.filter(r => !r || !r.ok).length
    setSaving(false)
    if (failed > 0) {
      toast(`${failed} modification${failed > 1 ? 's' : ''} n'a pas pu être sauvegardée — réessaie.`, 'error')
      return
    }
    setPendingAdds([])
    setPendingBlocks([])
    setEditMode(false)
    toast('Modifications sauvegardées ✓')
    router.refresh()
  }

  const handleDuplicate = async () => {
    setDuplicating(true)
    const res = await fetch(`/api/workouts/${initial.id}/duplicate`, { method: 'POST' }).catch(() => null)
    setDuplicating(false)
    if (!res || !res.ok) { toast('Échec de la duplication', 'error'); return }
    const copy = await res.json()
    router.push(`/workouts/${copy.id}`)
  }

  // Le DELETE cascade (prisma/schema.prisma) sur WorkoutSession — et donc sur
  // ses SessionSet : les passages déjà faits, leurs séries, leurs charges et
  // leur ressenti partent avec la séance. C'est la seule donnée que
  // l'utilisateur ne peut pas refaire de mémoire, et l'ancien message n'en
  // disait rien : il ne parlait que du nombre de personnes ayant sauvegardé le
  // workout, c'est-à-dire de la perte la plus facile à réparer. `passages` est
  // déjà en props (compté côté serveur dans page.tsx), donc on le chiffre.
  const handleDelete = async () => {
    const savedCount = initial._count?.savedBy ?? 0
    const perte = passages === 0
      ? 'Tous les passages enregistrés sur cette séance seront supprimés avec elle : séries, charges et ressenti, sans retour possible.'
      : passages === 1
        ? 'Ton passage sur cette séance sera supprimé avec elle : séries, charges et ressenti, sans retour possible.'
        : `Tes ${passages} passages sur cette séance seront supprimés avec elle : séries, charges et ressenti, sans retour possible.`
    const partage = savedCount === 0 ? ''
      : savedCount === 1 ? " Un autre utilisateur l'a sauvegardée : il perdra son accès et son propre historique."
      : ` ${savedCount} autres utilisateurs l'ont sauvegardée : ils perdront leur accès et leur propre historique.`
    if (!await confirm(perte + partage, { title: 'Supprimer définitivement cette séance ?', danger: true })) return
    setDeleting(true)
    const res = await fetch(`/api/workouts/${initial.id}`, { method: 'DELETE' }).catch(() => null)
    if (!res || !res.ok) {
      toast('Échec de la suppression', 'error')
      setDeleting(false)
      return
    }
    router.push(backTo ?? '/workouts')
  }

  // Inclut les ajouts encore en attente (pas persistés) dans tous les agrégats affichés,
  // pour que le compteur de mouvements / la difficulté / la durée reflètent l'aperçu réel.
  const allEditStates = editMode ? [...editStates, ...pendingAdds.map(p => p.es)] : []

  const allMovementIds = editMode
    ? allEditStates.map(es => es.movementId)
    : initial.movements.map(m => m.movementId)

  const bioTypes = Array.from(new Set(
    (editMode ? allEditStates.map(es => es.movement.bioType) : initial.movements.map(m => m.movement.bioType))
  ))

  // Difficulté globale : recalculée à chaque changement de mouvement (reroll, bibliothèque, ajout/suppression),
  // sauf si un ajustement manuel est actif (editDifficultyOverride / initial.difficultyOverride), qui prime toujours.
  const computedMovementsForDifficulty = editMode ? allEditStates.map(es => ({ complexity: es.movement.complexity })) : initial.movements.map(m => ({ complexity: m.movement.complexity }))
  const difficulty = editMode
    ? effectiveDifficulty(editDifficultyOverride || null, computedMovementsForDifficulty)
    : effectiveDifficulty(initial.difficultyOverride, computedMovementsForDifficulty)

  // Même estimation que partout ailleurs dans l'app (liste des séances, aperçu
  // de bloc, générateur) — voir lib/duration.ts. En édition, reconstruit blockId
  // par mouvement (EditState ne le porte pas) pour rester exacte y compris sur
  // les blocs superset et les blocs tout juste créés (pas encore sauvegardés).
  const editDurationMovements: DurationMovement[] = [
    ...editStates.map((es, i) => ({
      sets: es.sets, reps: es.reps, duration: es.duration, rest: es.rest,
      blockId: originals[i]?.blockId ?? null, order: originals[i]?.order ?? i,
      bioType: es.movement.bioType,
    })),
    ...pendingAdds.map(p => ({
      sets: p.es.sets, reps: p.es.reps, duration: p.es.duration, rest: p.es.rest,
      blockId: p.blockId, order: Number.MAX_SAFE_INTEGER, bioType: p.es.movement.bioType,
    })),
  ]
  const editDurationBlocks = [
    ...initial.blocks.filter(b => !removedBlockIds.has(b.id)).map(b => ({
      id: b.id, superset: blockSuperset[b.id] ?? b.superset, dropset: blockDropset[b.id] ?? b.dropset, restAfter: blockRestAfter[b.id] ?? b.restAfter,
    })),
    ...pendingBlocks.map(pb => ({ id: pb.tempId, superset: pb.superset, dropset: pb.dropset, restAfter: pb.restAfter })),
  ]
  const estimatedMin = editMode
    ? estimateWorkoutMinutes(editDurationMovements, editDurationBlocks)
    : estimateWorkoutMinutes(initial.movements.map(toDurationMovement), initial.blocks)

  // ── Versions de la séance (lib/cuts.ts) ─────────────────────────────────────
  // Calculées à l'affichage, rien en base : une version coupe la séance en blocs
  // entiers. Types de travail et HIIT se cochent ensemble (Push + Pull), le reste
  // se choisit seul. Hors édition seulement : en édition, on voit tout.
  const cutW = cutWorkoutFrom(initial)
  const versions = editMode ? [] : proposeVersions(cutW)
  const pickedVersions = versions.filter(v => versionKeys.includes(v.key))
  const version = pickedVersions.length ? combine(cutW, pickedVersions) : versions[0]
  const isCut = !!version && version.rule.kind !== 'full'
  const keptBlocks = new Set(isCut ? version.result.keptBlockIds : initial.blocks.map(b => b.id))
  const droppedWhy = new Map(isCut ? version.result.dropped.map(d => [d.blockId, d.reason] as const) : [])
  const versionMin = isCut ? Math.max(1, Math.round(version.result.seconds / 60)) : estimatedMin
  // Blocs qui portent des mouvements : il en faut deux pour couper quoi que ce soit.
  const cuttable = initial.blocks.filter(b => initial.movements.some(m => m.blockId === b.id)).length
  const noVersionsWhy = editMode ? null : whyNoVersions(cutW)
  const toggleVersion = (key: string) => {
    const v = versions.find(x => x.key === key)
    if (!v) return
    if (!isCombinable(v)) { setVersionKeys([key]); return }
    setVersionKeys(prev => {
      const cur = prev.filter(k => { const x = versions.find(y => y.key === k); return !!x && isCombinable(x) })
      const next = cur.includes(key) ? cur.filter(k => k !== key) : [...cur, key]
      return next.length ? next : ['full']
    })
  }

  const startVersion = (key: string | null) =>
    router.push(`/workouts/${initial.id}/active${key ? `?version=${encodeURIComponent(key)}` : ''}`)

  // Enregistre une version comme séance à part entière, puis l'ouvre.
  const saveVersion = async (key: string) => {
    setSavingVersion(true)
    const res = await fetch(`/api/workouts/${initial.id}/versions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }),
    }).catch(() => null)
    setSavingVersion(false)
    if (!res || res.status !== 201) {
      const err = await res?.json().catch(() => null)
      toast(err?.error ?? 'Impossible d’enregistrer la version', 'error')
      return
    }
    const created = await res.json() as { id: string; name: string }
    setShowCut(false)
    toast(`Version « ${created.name} » enregistrée`)
    router.push(`/workouts/${created.id}`)
  }

  // Remet une version à jour depuis sa séance d'origine.
  const syncVersion = async (force = false): Promise<void> => {
    setSyncingVersion(true)
    const res = await fetch(`/api/workouts/${initial.id}/version-sync`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force }),
    }).catch(() => null)
    setSyncingVersion(false)
    if (res?.ok) { toast('Version remise à jour depuis la séance d’origine'); router.refresh(); return }
    const err = await res?.json().catch(() => null)
    if (err?.retouched && !force) {
      const ok = await confirm('Cette version a été modifiée depuis sa création. La mettre à jour remplace ses blocs et ses mouvements par ceux de la séance d’origine. Les séances déjà faites ne changent pas.', { title: 'Remplacer vos modifications ?', confirmLabel: 'Mettre à jour', danger: true })
      if (ok) return syncVersion(true)
      return
    }
    toast(err?.error ?? 'Mise à jour impossible', 'error')
  }

  const hasBlocks = initial.blocks.length > 0
  const blockMovementsMap: Record<string, WorkoutMovement[]> = {}
  if (hasBlocks) {
    initial.blocks.forEach(b => { blockMovementsMap[b.id] = [] })
    initial.movements.forEach(wm => { if (wm.blockId && blockMovementsMap[wm.blockId]) blockMovementsMap[wm.blockId].push(wm) })
  }
  // Tout ce que la boucle par bloc ne montrera jamais : `blockId` nul, ou
  // pointant vers un bloc qui n'existe plus.
  const orphanMovements = hasBlocks
    ? initial.movements.filter(wm => !wm.blockId || !blockMovementsMap[wm.blockId])
    : []
  const blockEditStatesMap: Record<string, { es: EditState; orig: WorkoutMovement; absIdx: number }[]> = {}
  if (hasBlocks && editMode) {
    initial.blocks.forEach(b => { blockEditStatesMap[b.id] = [] })
    blockEditStatesMap[HORS_BLOC] = []
    originals.forEach((orig, absIdx) => {
      // Après un ajout de mouvement, `initial.movements` (donc `originals`) grandit sur le
      // rendu qui suit router.refresh(), avant que l'effect ne rattrape `editStates` (un
      // render plus tard). Sans ce garde, `editStates[absIdx]` vaut undefined pour l'entrée
      // fraîchement ajoutée et fait planter MovementRowEdit.
      const bid = casier(orig)
      if (blockEditStatesMap[bid] && editStates[absIdx] && !removedWmIds.has(orig.id))
        blockEditStatesMap[bid].push({ es: editStates[absIdx], orig, absIdx })
    })
    Object.values(blockEditStatesMap).forEach(list =>
      list.sort((a, b) => (movementOrder[a.orig.id] ?? a.orig.order) - (movementOrder[b.orig.id] ?? b.orig.order))
    )
  }

  // Actions secondaires : les mêmes dans le menu « … » de l'en-tête et dans le
  // panneau latéral du grand écran — une seule liste, pour qu'aucune ne
  // manque d'un côté.
  const actionsSecondaires: { label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }[] = [
    ...(hasBlocks ? [{ label: 'Raccourcir…', icon: <Scissors size={14} />, onClick: () => setShowCut('duree') }] : []),
    { label: 'Recommander', icon: <Share2 size={14} />, onClick: () => setShowShare(true) },
    ...(isAdmin ? [{ label: 'Assigner à un utilisateur', icon: <UserPlus size={14} />, onClick: () => setShowAssign(true) }] : []),
    { label: 'Exporter en PDF', icon: <FileText size={14} />, onClick: () => window.open(`/workouts/${initial.id}/print`, '_blank') },
    { label: duplicating ? 'Copie…' : 'Dupliquer', icon: <Copy size={14} />, onClick: () => handleDuplicate(), disabled: duplicating },
    { label: 'Combiner avec…', icon: <Layers size={14} />, onClick: () => setShowCombine(true) },
    { label: 'Modifier', icon: <Pencil size={14} />, onClick: () => handleEnterEdit() },
    { label: deleting ? 'Suppression…' : 'Supprimer', icon: <Trash2 size={14} />, onClick: () => handleDelete(), danger: true, disabled: deleting },
  ]

  // Colonnes du tableau de lecture (grand écran) : seulement celles dont la
  // séance a la donnée.
  const tableCols: TableCols = {
    rest: initial.movements.some(m => !!m.rest),
    last: Object.values(lastPerf).some(lp => !!lp?.last && (lp.last.weight != null || lp.last.reps != null)),
  }

  return (
    <>
      <div className={`page-list${editMode ? ' wd-edition' : ' wd-lecture'}`} style={{ paddingBottom: isDirty ? 100 : 32 }}>
        {/* Panneau d'actions du grand écran (≥ 1440 px, voir .wd-aside dans
            globals.css) : il remplace la rangée de boutons de l'en-tête, qui
            reste celle du téléphone et des écrans moyens. */}
        {!editMode && (
          <aside className="wd-aside" aria-label="Actions de la séance">
            <div className="wd-aside-inner">
              {initial.imageUrl && <WorkoutImage carre src={initial.imageUrl} position={initial.imagePosition} difficulty={difficulty} />}
              <div className="card" style={{ padding: 'var(--sp-5)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                <button onClick={() => startVersion(isCut ? version.key : null)} className="btn btn-lg btn-primary" style={{ width: '100%' }}>
                  <PlayCircle size={16} /> Démarrer{isCut ? ` · ${version.label}` : ''}
                </button>
                <button onClick={() => setShowAddToWeek(true)} className="btn btn-md btn-secondary" style={{ width: '100%' }}>
                  <CalendarPlus size={15} /> Planifier
                </button>
                <button onClick={handleLogSession} disabled={loggingSession} className="btn btn-md btn-ghost" style={{ width: '100%', color: 'var(--green)', borderColor: 'var(--cypress-light)' }}>
                  <CheckCircle2 size={15} /> {loggingSession ? '…' : 'J\'ai fait'}
                </button>
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                  {dernierPassage
                    ? `Dernière fois : ${new Date(dernierPassage).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}`
                    : 'Jamais faite'}
                </span>
              </div>
              <div className="card" style={{ padding: 'var(--sp-2) var(--sp-3)', display: 'flex', flexDirection: 'column' }}>
                {actionsSecondaires.map(a => (
                  <button key={a.label} onClick={a.onClick} disabled={a.disabled} className="wd-aside-action"
                    style={{ color: a.danger ? 'var(--red)' : undefined }}>
                    {a.icon} {a.label}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}

        <Link href={backTo ?? '/workouts'} style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', textDecoration: 'none', fontSize: 13, marginBottom: 24 }}>
          <ArrowLeft size={14} /> {backTo === '/admin' ? 'Retour à l\'administration' : 'Retour aux séances'}
        </Link>

        <ResumeSessionBanner workoutId={initial.id} />

        {/* Cette séance est une version d'une autre : d'où elle vient, et si
            l'origine a changé depuis la copie. */}
        {versionInfo && !editMode && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', marginBottom: 16, border: '1px solid var(--border-plus)', borderRadius: 'var(--r-md)', background: 'var(--bg-card)', fontSize: 13 }}>
            <span style={{ color: 'var(--text-muted)' }}>
              Version <b style={{ color: 'var(--text-primary)' }}>{versionInfo.label}</b> de{' '}
              {versionInfo.sourceId
                ? <Link href={`/workouts/${versionInfo.sourceId}`} style={{ color: 'var(--text-primary)', fontWeight: 700 }}>{versionInfo.sourceName}</Link>
                : <span>« {versionInfo.sourceName} » (séance d’origine supprimée)</span>}
            </span>
            {versionInfo.sourceChanged && (
              <>
                <span style={{ color: 'var(--dirty-text)', fontWeight: 600 }}>La séance d’origine a changé.</span>
                <button onClick={() => syncVersion()} disabled={syncingVersion}
                  style={{ marginLeft: 'auto', padding: '6px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border-plus)', background: 'none', color: 'var(--text-primary)', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: syncingVersion ? 'wait' : 'pointer' }}>
                  {syncingVersion ? 'Mise à jour…' : 'Mettre à jour'}
                </button>
              </>
            )}
          </div>
        )}

        {/* Header — entre 1024 et 1440 px, l'illustration s'y loge en carré à
            droite (.wd-cover-head) ; au-delà elle monte dans le panneau
            d'actions, en deçà elle reste le bandeau de la présentation. */}
        <div style={{ marginBottom: 22, display: 'flex', gap: 'var(--sp-5)', alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ minWidth: 0, marginBottom: 14 }}>
            {editMode ? (
              <input
                value={editName}
                onChange={e => setEditName(e.target.value)}
                placeholder="Nom de la séance"
                style={{ fontSize: 26, fontWeight: 800, background: isDirtyName ? 'var(--dirty)' : 'var(--bg-elevated)', border: `1px solid ${isDirtyName ? 'var(--dirty-border)' : 'var(--border)'}`, borderRadius: 8, padding: '4px 10px', color: isDirtyName ? 'var(--dirty-text)' : 'var(--text-primary)', outline: 'none', width: '100%', maxWidth: 480 }}
              />
            ) : (
              <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, wordBreak: 'break-word' }}>{initial.name}</h1>
            )}
            <div style={{ display: 'flex', gap: 14, marginTop: 8, flexWrap: 'wrap' }}>
              {/* La date de création ne répond à aucune question qu'on se pose en
                  ouvrant une séance. Le nombre de fois où on l'a faite, si. */}
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                {passages === 0
                  ? 'Jamais faite'
                  : `${passages}${passages === 1 ? 're' : 'e'} passage${dernierPassage ? ` · dernière fois le ${new Date(dernierPassage).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : ''}`}
              </span>
              {initial.duration && <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--text-muted)' }}><Clock size={12} /> {initial.duration} min</span>}
              {initial.user && (
                <Link href={`/users/${initial.user.id}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-muted)', textDecoration: 'none' }}>
                  <CreatorBadge user={initial.user} size={20} />
                  {creatorName(initial.user)}
                </Link>
              )}
            </div>
          </div>
          <div className="wd-head-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!editMode ? (
              <>
                {/* Deux actions en clair, le reste dans le menu « … ». Huit
                    boutons de poids identique sur deux rangées rendaient
                    « Démarrer » invisible. Terracotta plein : la palette la
                    réserve à « l'action, le maintenant » — elle était en or,
                    couleur de la marque et de la progression. */}
                <button onClick={() => startVersion(isCut ? version.key : null)}
                  style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 20px', background: 'var(--accent)', border: '1px solid transparent', borderRadius: 'var(--r-sm)', color: 'var(--on-accent)', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', boxShadow: 'var(--elev-1)' }}>
                  <PlayCircle size={15} /> Démarrer{isCut ? ` · ${version.label}` : ''}
                </button>
                <button onClick={handleLogSession} disabled={loggingSession}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 15px', background: 'none', border: '1px solid var(--cypress-light)', borderRadius: 'var(--r-sm)', color: 'var(--green)', fontSize: 13, fontWeight: 600, cursor: loggingSession ? 'wait' : 'pointer' }}>
                  <CheckCircle2 size={14} /> {loggingSession ? '…' : 'J\'ai fait'}
                </button>
                <button onClick={() => setShowAddToWeek(true)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 15px', background: 'none', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', color: 'var(--text-muted)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                  <CalendarPlus size={14} /> Planning
                </button>
                <OverflowMenu items={actionsSecondaires} />
              </>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', background: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 9 }}>
                <Pencil size={13} color="var(--on-accent)" />
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--on-accent)' }}>Mode édition</span>
              </div>
            )}
          </div>
        </div>
        {!editMode && initial.imageUrl && (
          <div className="wd-cover-head" style={{ width: 168, flexShrink: 0 }}>
            <WorkoutImage carre src={initial.imageUrl} position={initial.imagePosition} difficulty={difficulty} />
          </div>
        )}
        </div>

        {/* Versions — rangée de pastilles, rien n'est écrit en la touchant. */}
        {!editMode && initial.movements.length > 0 && (versions.length > 1 || savedVersions.length > 0 || cuttable >= 2 || !!noVersionsWhy) && (
          <div style={{ marginBottom: 18 }}>
            <div className="t-micro" style={{ color: 'var(--text-dim)', marginBottom: 8 }}>Versions</div>
            <div role="group" aria-label="Versions de la séance" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
              {versions.map(v => {
                const on = v.key === 'full' ? !isCut : versionKeys.includes(v.key)
                return (
                  <button key={v.key} onClick={() => toggleVersion(v.key)} aria-pressed={on}
                    style={{
                      flexShrink: 0, display: 'inline-flex', alignItems: 'baseline', gap: 6, padding: '6px 12px',
                      borderRadius: 'var(--r-full)', cursor: 'pointer', fontSize: 'var(--fs-sm)', fontWeight: 700,
                      border: `1px solid ${on ? 'var(--crimson)' : 'var(--border-plus)'}`,
                      background: on ? 'var(--crimson-ghost)' : 'var(--bg-card)', color: 'var(--text-primary)',
                    }}>
                    {v.label}
                    <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 800, color: 'var(--orange)' }}>{fmtMin(Math.max(1, Math.round(v.result.seconds / 60)))}</span>
                  </button>
                )
              })}
              {cuttable >= 2 && (
                <button onClick={() => setShowCut('blocs')}
                  style={{
                    flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px',
                    borderRadius: 'var(--r-full)', cursor: 'pointer', fontSize: 'var(--fs-sm)', fontWeight: 700,
                    border: '1px dashed var(--border-plus)', background: 'none', color: 'var(--text-muted)',
                  }}>
                  <Scissors size={12} /> Sur mesure…
                </button>
              )}
            </div>
            {noVersionsWhy && (
              <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', marginTop: 6, maxWidth: '68ch' }}>{noVersionsWhy}</div>
            )}
            {isCut && (
              <button onClick={() => saveVersion(version.key)} disabled={savingVersion}
                style={{ marginTop: 8, padding: 0, border: 'none', background: 'none', color: 'var(--crimson-bright)', fontWeight: 700, fontSize: 'var(--fs-sm)', textDecoration: 'underline', textUnderlineOffset: 3, cursor: savingVersion ? 'wait' : 'pointer' }}>
                {savingVersion ? 'Enregistrement…' : `Enregistrer « ${version.label} » comme version`}
              </button>
            )}
            {savedVersions.length > 0 && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', marginTop: 8, fontSize: 'var(--fs-sm)' }}>
                <span style={{ color: 'var(--text-dim)' }}>Enregistrées :</span>
                {savedVersions.map(v => (
                  <Link key={v.id} href={`/workouts/${v.id}`} style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{v.label}</Link>
                ))}
              </div>
            )}
            {isCut && version.result.looseDropped > 0 && (
              <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', marginTop: 6 }}>
                {version.result.looseDropped} mouvement{version.result.looseDropped > 1 ? 's' : ''} hors bloc ne {version.result.looseDropped > 1 ? 'sont' : 'est'} pas dans cette version.
              </div>
            )}
          </div>
        )}

        {/* Stats — sous 768 px en lecture, une ligne de texte remplace les tuiles. */}
        {!editMode && (
          <div className="wd-only-mobile wd-stats-line" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginBottom: 'var(--sp-3)' }}>
            {isCut ? initial.movements.filter(wm => !!wm.blockId && keptBlocks.has(wm.blockId)).length : initial.movements.length} mouvements · {bioTypes.length} type{bioTypes.length > 1 ? 's' : ''} · <span style={{ color: 'var(--gold)', fontWeight: 700 }}>{fmtMin(versionMin)}</span>
          </div>
        )}
        <div className={`r-detail-stats${editMode ? '' : ' wd-hide-mobile'}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginBottom: 18 }}>
          <Stat value={isCut ? initial.movements.filter(wm => !!wm.blockId && keptBlocks.has(wm.blockId)).length : initial.movements.length} label="Mouvements" color="var(--accent)" />
          <Stat value={bioTypes.length} label="Types" color="var(--blue)" />
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 10, padding: '12px 14px', textAlign: 'center' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--orange)' }}>{fmtMin(versionMin)}</div>
            <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-muted)', marginTop: 2 }}>
              {isCut ? `Version ${version.label}` : initial.duration ? `${initial.duration}min prévu` : 'Estimé'}
            </div>
          </div>
        </div>

        {/* Bio tags */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
          {editMode ? (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <select
                value={editDifficultyOverride}
                onChange={e => setEditDifficultyOverride(e.target.value)}
                style={{
                  padding: '6px 12px', borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: 'pointer', outline: 'none',
                  background: difficulty ? `${COMPLEXITY_COLORS[difficulty]}18` : 'var(--bg-elevated)',
                  color: difficulty ? readableAccent(COMPLEXITY_COLORS[difficulty]) : 'var(--text-muted)',
                  border: `1px solid ${difficulty ? `${COMPLEXITY_COLORS[difficulty]}40` : 'var(--border)'}`,
                }}
              >
                <option value="">Auto{difficulty ? ` (${difficulty})` : ''}</option>
                {COMPLEXITIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              {isDirtyDifficultyOverride && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--dirty)', fontWeight: 600 }}>modifié</span>}
            </span>
          ) : difficulty && (
            <span style={{ padding: '6px 16px', borderRadius: 20, fontSize: 15, fontWeight: 700, background: `${COMPLEXITY_COLORS[difficulty]}18`, color: readableAccent(COMPLEXITY_COLORS[difficulty]), border: `1px solid ${COMPLEXITY_COLORS[difficulty]}40` }}>
              {difficulty}
            </span>
          )}
          {!editMode && bioTypes.length > 0 && (
            <button className="wd-only-mobile" onClick={() => setTypesOuverts(o => !o)} aria-expanded={typesOuverts}
              style={{ padding: '6px 14px', borderRadius: 20, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer', background: 'transparent', border: '1px solid var(--border-plus)', color: 'var(--text-muted)' }}>
              {typesOuverts ? 'Masquer les types' : `${bioTypes.length} type${bioTypes.length > 1 ? 's' : ''}`}
            </button>
          )}
          {bioTypes.map(bt => (
            <span key={bt} className={!editMode && !typesOuverts ? 'wd-hide-mobile' : undefined} style={{ padding: '6px 16px', borderRadius: 20, fontSize: 15, fontWeight: 600, background: `${BIO_TYPE_COLORS[bt] || '#000'}10`, color: BIO_TYPE_COLORS[bt] || 'var(--text-muted)', border: `1px solid ${BIO_TYPE_COLORS[bt] || '#000'}20` }}>
              <TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}
            </span>
          ))}
        </div>

        {/* Edit hint */}
        {editMode && !isDirty && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'var(--accent-dim)', border: '1px solid var(--border)', borderRadius: 8, marginBottom: 16, fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
            <Pencil size={12} color="var(--text-dim)" />
            <span>Modifie les mouvements, la description, les photos et les instructions des blocs.</span>
          </div>
        )}

        {/* ── IMAGE et DESCRIPTION ──
            Sous 768 px en lecture, ce bloc passe après la liste des blocs
            (order CSS, voir .wd-lecture dans globals.css) : on vient pour faire
            la séance, la présentation se lit ensuite. */}
        <div className="wd-intro">
        {editMode ? (
          <ImageEditZone
            url={imageUrl}
            position={imagePosition}
            onUrlChange={u => { setImageUrl(u); setImagePosition(null) }}
            onPositionChange={setImagePosition}
          />
        ) : (
          initial.imageUrl && <WorkoutImage src={initial.imageUrl} position={initial.imagePosition} difficulty={difficulty} />
        )}

        {/* ── DESCRIPTION ── */}
        {editMode ? (
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: isDirtyDescription ? 'var(--dirty-text)' : 'var(--text-muted)', letterSpacing: 0.6, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
              DESCRIPTION {isDirtyDescription && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--dirty)', fontWeight: 600 }}>modifié</span>}
            </label>
            <RichEditor
              key="description"
              value={editDescription}
              onChange={setEditDescription}
              placeholder="Décris cette séance…"
              minHeight={90}
              highlight={isDirtyDescription}
            />
          </div>
        ) : (
          initial.description && stripHtml(initial.description) && (
            <div style={{ marginBottom: 22, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, padding: '14px 16px' }}>
              <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.8, marginBottom: 8 }}>DESCRIPTION</div>
              <div
                className="rich-content"
                style={{ fontSize: 'var(--fs-body)', lineHeight: 1.7, color: 'var(--text-primary)' }}
                dangerouslySetInnerHTML={{ __html: initial.description }}
              />
            </div>
          )
        )}

        </div>

        {/* ── TAGS ── */}
        {editMode ? (
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: isDirtyTags ? 'var(--dirty-text)' : 'var(--text-muted)', letterSpacing: 0.6, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 8 }}>
              TAGS {isDirtyTags && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--dirty)', fontWeight: 600 }}>modifié</span>}
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {editTags.map(tag => (
                <span key={tag} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 20, background: 'var(--gold-ghost)', border: '1px solid var(--gold-border)', color: 'var(--gold)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                  #{tag}
                  <button onClick={() => setEditTags(prev => prev.filter(t => t !== tag))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--gold)', display: 'flex', lineHeight: 1 }}>
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={tagInput}
                onChange={e => setTagInput(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))}
                onKeyDown={e => {
                  if ((e.key === 'Enter' || e.key === ',') && tagInput.trim()) {
                    e.preventDefault()
                    const t = tagInput.trim()
                    if (!editTags.includes(t)) setEditTags(prev => [...prev, t])
                    setTagInput('')
                  }
                }}
                placeholder="Ajouter un tag…"
                style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, padding: '6px 10px', color: 'var(--text-primary)', fontSize: 13, outline: 'none', flex: 1 }}
              />
              <button
                onClick={() => { const t = tagInput.trim(); if (t && !editTags.includes(t)) { setEditTags(prev => [...prev, t]); setTagInput('') } }}
                disabled={!tagInput.trim()}
                style={{ padding: '6px 12px', background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', cursor: 'pointer' }}
              >
                + Ajouter
              </button>
            </div>
          </div>
        ) : (
          initial.tags && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
              {initial.tags.split(',').map(t => t.trim()).filter(Boolean).map(tag => (
                <span key={tag} style={{ padding: '2px 10px', borderRadius: 20, background: 'var(--gold-ghost)', border: '1px solid var(--gold-border)', color: 'var(--gold)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                  #{tag}
                </span>
              ))}
            </div>
          )
        )}

        {/* ── PUBLICATION ── */}
        {editMode ? (
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--text-primary)' }}>
              <input
                type="checkbox"
                checked={editPublic}
                onChange={async e => {
                  const checked = e.target.checked
                  if (checked) {
                    const missing: string[] = []
                    if (!stripHtml(editDescription)) missing.push('description')
                    if (initial.blocks.some(b => !stripHtml(blockInstructions[b.id] ?? ''))) missing.push('instructions de bloc')
                    if (editName.trim().startsWith('Séance')) missing.push('titre personnalisé')
                    if (missing.length > 0 && !await confirm(`Ce workout semble incomplet (${missing.join(', ')}). Publier quand même sur la Communauté ?`, { confirmLabel: 'Publier quand même' })) {
                      return
                    }
                  }
                  setEditPublic(checked)
                }}
                style={{ width: 16, height: 16, accentColor: 'var(--gold)' }}
              />
              Publier sur la Communauté
              {isDirtyPublic && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--dirty)', fontWeight: 600 }}>modifié</span>}
            </label>
          </div>
        ) : (
          initial.userId && (
            <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', marginBottom: 16 }}>
              {initial.public ? 'Publié sur la Communauté' : 'Privé (non publié sur la Communauté)'}
            </div>
          )
        )}

        {/* Barre de regroupement : elle n'existe que pendant une sélection, pour
            ne pas ajouter un bandeau permanent à un écran déjà dense. */}
        {editMode && blocsSelectionnes.size > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 'var(--sp-3)', padding: '8px 12px', borderRadius: 'var(--r-md)', background: 'var(--crimson-ghost)', border: '1px solid var(--crimson-border)' }}>
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--crimson-bright)' }}>
              {blocsSelectionnes.size} bloc{blocsSelectionnes.size > 1 ? 's' : ''} sélectionné{blocsSelectionnes.size > 1 ? 's' : ''}
            </span>
            <button onClick={() => creerSection('NOUVELLE SECTION')}
              style={{ minHeight: 32, padding: '0 12px', borderRadius: 'var(--r-sm)', cursor: 'pointer', border: '1px solid var(--crimson)', background: 'transparent', color: 'var(--crimson-bright)', fontSize: 'var(--fs-sm)', fontWeight: 700 }}>
              Créer une section
            </button>
            <button onClick={retirerDeSection}
              style={{ minHeight: 32, padding: '0 12px', borderRadius: 'var(--r-sm)', cursor: 'pointer', border: '1px solid var(--border-plus)', background: 'transparent', color: 'var(--text-dim)', fontSize: 'var(--fs-sm)', fontWeight: 700 }}>
              Retirer de la section
            </button>
            <button onClick={() => setBlocsSelectionnes(new Set())}
              style={{ minHeight: 32, padding: '0 10px', borderRadius: 'var(--r-sm)', cursor: 'pointer', border: 'none', background: 'transparent', color: 'var(--text-dim)', fontSize: 'var(--fs-sm)' }}>
              Annuler
            </button>
          </div>
        )}

        {/* ── MOVEMENTS ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!editMode && initial.movements.length > 0 && (
            <div className="wd-table"><BlockTableHead cols={tableCols} /></div>
          )}
          {hasBlocks ? (
            initial.blocks
              .filter(block => !removedBlockIds.has(block.id))
              .slice()
              .sort((a, b) => (blockOrder[a.id] ?? a.order) - (blockOrder[b.id] ?? b.order))
              .map((block, bi, tousLesBlocs) => {
              // Une section commence quand le nom change par rapport au bloc
              // précédent. Rien d'autre à stocker : la suite EST la section.
              const maSection = sectionDe(block)
              const sectionPrecedente = bi > 0 ? sectionDe(tousLesBlocs[bi - 1]) : ''
              const debutDeSection = maSection !== '' && maSection !== sectionPrecedente
              const enteteSection = debutDeSection ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: bi === 0 ? 0 : 'var(--sp-5)', marginBottom: 'var(--sp-2)' }}>
                  {editMode ? (
                    <input
                      value={maSection}
                      onChange={e => renommerSection(maSection, e.target.value.toUpperCase())}
                      aria-label="Nom de la section"
                      style={{
                        fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase',
                        padding: '4px 10px', borderRadius: 'var(--r-sm)', outline: 'none',
                        background: 'var(--bg-elevated)', border: '1px solid var(--border)',
                        color: 'var(--text-primary)', minWidth: 0, flexShrink: 1,
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', color: 'var(--text-primary)' }}>
                      {maSection}
                    </span>
                  )}
                  <div style={{ flex: 1, height: 1, background: 'var(--border-plus)' }} />
                </div>
              ) : null
              // Bloc hors de la version choisie : une ligne en pointillé qui dit
              // pourquoi, plutôt qu'une disparition sans explication.
              if (!editMode && isCut && !keptBlocks.has(block.id)) {
                return (
                  <React.Fragment key={block.id}>
                  {enteteSection}
                  <div style={{ marginTop: bi === 0 ? 0 : 10, padding: '8px 12px', border: '1px dashed var(--border-plus)', borderRadius: 'var(--r-md)', display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-dim)', letterSpacing: 1 }}>BLOC {bi + 1}</span>
                    <span style={{ fontSize: 'var(--fs-body)', fontWeight: 800, color: 'var(--text-dim)', textDecoration: 'line-through' }}>{block.bioType || 'Sans nom'}</span>
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>{droppedWhy.get(block.id) ?? 'Hors de cette version'}</span>
                  </div>
                  </React.Fragment>
                )
              }
              const blockMovements = blockMovementsMap[block.id] || []
              const blockES = (blockEditStatesMap[block.id] || []).filter(({ orig }) => !removedWmIds.has(orig.id))
              const blockCollapsed = !editMode && !!collapsedViewBlocks[block.id]
              const blockIsSuper = estEnchaine(block.id)
              const regimeBloc: 'superset' | 'dropset' = isDropsetBlock(block.id) ? 'dropset' : 'superset'
              const blockOrderedIds = editMode && blockIsSuper ? getBlockOrderedIds(block.id) : []
              const lastInBlockId = blockOrderedIds[blockOrderedIds.length - 1]
              const roleFor = (id: string): 'none' | 'linked' | 'last' =>
                !blockIsSuper ? 'none' : (id === lastInBlockId ? 'last' : 'linked')
              return (
                <div key={block.id}
                  // Tout le bloc est une cible de dépôt, et non plus seulement la
                  // ligne de 3 px qui le sépare du voisin : entre deux blocs hauts
                  // de plusieurs écrans, il fallait viser une bande de 19 px en
                  // plein glisser. Moitié haute = avant ce bloc, moitié basse =
                  // après. C'est aussi ce qui rend la FIN atteignable : il n'y
                  // avait de zone qu'avant chaque bloc, jamais après le dernier.
                  onDragOver={editMode && draggedBlockId ? e => {
                    e.preventDefault()
                    const r = e.currentTarget.getBoundingClientRect()
                    const pos = e.clientY < r.top + r.height / 2 ? bi : bi + 1
                    if (cibleBloc !== pos) setCibleBloc(pos)
                  } : undefined}
                  onDrop={editMode && draggedBlockId ? e => {
                    e.preventDefault()
                    if (cibleBloc !== null) deplacerBloc(draggedBlockId, cibleBloc)
                    setDraggedBlockId(null); setCibleBloc(null)
                  } : undefined}
                >
                  {enteteSection}
                  {editMode && zoneBloc(bi)}
                  {editMode && (
                    // Case de sélection : le seul ajout permanent à l'écran
                    // d'édition. Regrouper se fait en deux gestes — cocher, puis
                    // « Créer une section » dans la barre qui apparaît.
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 4, cursor: 'pointer', fontSize: 'var(--fs-micro)', color: blocsSelectionnes.has(block.id) ? 'var(--crimson-bright)' : 'var(--text-dim)' }}>
                      <input
                        type="checkbox"
                        checked={blocsSelectionnes.has(block.id)}
                        onChange={() => basculerSelection(block.id)}
                        style={{ width: 14, height: 14, accentColor: 'var(--accent)' }}
                      />
                      {sectionDe(block) ? `dans « ${sectionDe(block)} »` : 'sélectionner'}
                    </label>
                  )}
                  {editMode ? (
                    <BlockHeaderEdit
                      block={block} index={bi}
                      title={blockTitle[block.id] ?? ''}
                      onTitleChange={v => setBlockTitle(prev => ({ ...prev, [block.id]: v }))}
                      role={blockRole[block.id] ?? ''}
                      onRoleChange={v => setBlockRole(prev => ({ ...prev, [block.id]: v }))}
                      instructions={blockInstructions[block.id] ?? ''}
                      onChange={v => setBlockInstructions(prev => ({ ...prev, [block.id]: v }))}
                      superset={blockSuperset[block.id] ?? false}
                      canSuperset={getBlockOrderedIds(block.id).length > 1}
                      onToggleSuperset={() => handleToggleRegime(block.id, false, 'superset')}
                      dropset={blockDropset[block.id] ?? false}
                      canDropset={getBlockOrderedIds(block.id).length >= 1}
                      onToggleDropset={() => handleToggleRegime(block.id, false, 'dropset')}
                      isDirty={blockChanged(block)}
                      onRemove={() => setRemovedBlockIds(prev => new Set([...prev, block.id]))}
                      isDragging={draggedBlockId === block.id}
                      onDragStart={() => setDraggedBlockId(block.id)}
                      onMonter={bi > 0 ? () => deplacerBloc(block.id, bi - 1) : undefined}
                      onDescendre={bi < tousLesBlocs.length - 1 ? () => deplacerBloc(block.id, bi + 2) : undefined}
                      onDragOver={() => {}}
                      onDrop={() => { setDraggedBlockId(null); setCibleBloc(null) }}
                      onDragEnd={() => { setDraggedBlockId(null); setCibleBloc(null) }}
                    />
                  ) : (
                    <div className="wd-cards">
                    <BlockHeaderView
                      block={block} index={bi} movements={blockMovementsMap[block.id] || []}
                      collapsed={blockCollapsed} onToggle={() => toggleViewBlock(block.id)}
                      mode={modeDuBloc(block)}
                    />
                    </div>
                  )}
                  {!editMode && (
                    <div className="wd-table" style={{ marginTop: bi === 0 ? 0 : 'var(--sp-2)' }}>
                      <BlockTable number={bi + 1} block={block} mode={modeDuBloc(block)}
                        movements={blockMovements} lastPerf={lastPerf} cols={tableCols}
                        onMovementClick={setSelectedMovementId} />
                    </div>
                  )}
                  {!blockCollapsed && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {editMode
                        ? <>
                            {(() => {
                              // Existants et ajouts dans une même suite, dans l'ordre réel du
                              // bloc, avec une zone de dépôt entre chaque ligne.
                              const ordre = getBlockOrderedIds(block.id)
                              return <>
                              {ordre.map((rowId, pos) => {
                                const ex = blockES.find(x => x.orig.id === rowId)
                                const p = ex ? null : pendingAdds.find(x => x.tempId === rowId)
                                if (!ex && !p) return null
                                if (p) return (
                                  <React.Fragment key={rowId}>
                                  {zoneDepot(block.id, pos)}
                                  <MovementRowEdit es={p.es} original={p.orig} index={-1} displayNumber={pos + 1} allMovementIds={allMovementIds} onMovementClick={setSelectedMovementId}
                                    supersetRole={roleFor(p.tempId)} regime={regimeBloc}
                                    {...fleches(block.id, p.tempId, pos, ordre.length)}
                                    onUpdate={(_, patch) => handlePendingUpdate(p.tempId, patch, block.id)}
                                    onRevert={() => setPendingAdds(prev => prev.map(x => x.tempId === p.tempId ? { ...x, es: toEditState(x.orig) } : x))}
                                    onRemove={() => setPendingAdds(prev => prev.filter(x => x.tempId !== p.tempId))}
                                    isDragging={draggedWmId === p.tempId}
                                    onDragStart={() => setDraggedWmId(p.tempId)}
                                    onDragOver={() => {}}
                                    onDrop={() => { setDraggedWmId(null); setCibleDepot(null) }}
                                    onDragEnd={() => { setDraggedWmId(null); setCibleDepot(null) }}
                                  />
                                  </React.Fragment>
                                )
                                const { es, orig, absIdx } = ex!
                                return (
                              <React.Fragment key={orig.id}>
                              {zoneDepot(block.id, pos)}
                              <MovementRowEdit es={es} original={orig} index={absIdx} displayNumber={pos + 1} allMovementIds={allMovementIds} onUpdate={handleUpdate} onRevert={handleRevert} onMovementClick={setSelectedMovementId}
                                supersetRole={roleFor(orig.id)} regime={regimeBloc}
                                {...fleches(block.id, orig.id, pos, ordre.length)}
                                onRemove={() => setRemovedWmIds(prev => new Set([...prev, orig.id]))}
                                isDragging={draggedWmId === orig.id}
                                onDragStart={() => setDraggedWmId(orig.id)}
                                // Le survol d’une ligne ne réordonne plus : c’est la zone
                                // entre les lignes qui porte la cible, pour pouvoir viser
                                // le début et la fin d’un bloc.
                                onDragOver={() => {}}
                                onDrop={() => { setDraggedWmId(null); setCibleDepot(null) }}
                                onDragEnd={() => { setDraggedWmId(null); setCibleDepot(null) }}
                              />
                              </React.Fragment>
                                )
                              })}
                              {zoneDepot(block.id, ordre.length)}
                              </>
                            })()}
                          </>
                        : <div className="wd-cards"><RailBloc
                            mode={modeDuBloc(block)}
                            tours={blockMovements[0]?.sets ?? 3}
                            lignes={blockMovements.map((wm, i) => <MovementRowView key={wm.id} wm={wm} index={i} onMovementClick={setSelectedMovementId} lastPerf={lastPerf[wm.movement.id]} />)}
                          /></div>
                      }
                      {editMode && (
                        <button onClick={() => setAddingToBlockId(block.id)}
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px', background: 'none', border: '1px dashed var(--border)', borderRadius: 10, color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer' }}>
                          <Plus size={13} /> Ajouter un mouvement
                        </button>
                      )}
                      {editMode && (
                        <BlockRestAfterEdit
                          block={block}
                          restAfter={blockRestAfter[block.id] ?? null}
                          onRestAfterChange={v => setBlockRestAfter(prev => ({ ...prev, [block.id]: v }))}
                        />
                      )}
                    </div>
                  )}
                  {/* Inter-block rest */}
                  {!editMode && !blockCollapsed && bi < initial.blocks.length - 1 && (block.restAfter != null || initial.blockRest != null)
                    && (!isCut || initial.blocks.some(b2 => b2.order > block.order && keptBlocks.has(b2.id))) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
                      <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        ⏸ {fmtSec((block.restAfter ?? initial.blockRest)!)} · repos entre blocs
                      </span>
                      <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                    </div>
                  )}
                  {/* L'indicateur de la position « tout à la fin », posé sous le
                      dernier bloc — celui qui manquait. */}
                  {editMode && bi === tousLesBlocs.length - 1 && zoneBloc(bi + 1)}
                </div>
              )
            })
          ) : (
            editMode
              ? <>
                  {/* Une séance sans bloc EST le casier hors-bloc : même ordre, mêmes
                      zones de dépôt, même déplacement que partout ailleurs. Avant,
                      les mouvements ajoutés y étaient collés en fin de liste, sans
                      glisser possible : il fallait sauvegarder pour les ranger —
                      exactement le cas d'un WOD qu'on compose de zéro. */}
                  {getBlockOrderedIds(HORS_BLOC).map((rowId, pos) => {
                    const i = originals.findIndex(o => o.id === rowId)
                    const p = i === -1 ? pendingAdds.find(x => x.tempId === rowId) : null
                    if (i === -1 && !p) return null
                    const glisser = {
                      ...fleches(HORS_BLOC, rowId, pos, getBlockOrderedIds(HORS_BLOC).length),
                      isDragging: draggedWmId === rowId,
                      onDragStart: () => setDraggedWmId(rowId),
                      onDragOver: () => {},
                      onDrop: () => { setDraggedWmId(null); setCibleDepot(null) },
                      onDragEnd: () => { setDraggedWmId(null); setCibleDepot(null) },
                    }
                    return (
                      <React.Fragment key={rowId}>
                      {zoneDepot(HORS_BLOC, pos)}
                      {p ? (
                        <MovementRowEdit es={p.es} original={p.orig} index={-1} displayNumber={pos + 1} allMovementIds={allMovementIds} onMovementClick={setSelectedMovementId}
                          onUpdate={(_, patch) => setPendingAdds(prev => prev.map(x => x.tempId === p.tempId ? { ...x, es: { ...x.es, ...patch } } : x))}
                          onRevert={() => setPendingAdds(prev => prev.map(x => x.tempId === p.tempId ? { ...x, es: toEditState(x.orig) } : x))}
                          onRemove={() => setPendingAdds(prev => prev.filter(x => x.tempId !== p.tempId))}
                          {...glisser}
                        />
                      ) : editStates[i] ? (
                        <MovementRowEdit es={editStates[i]} original={originals[i]} index={i} displayNumber={pos + 1} allMovementIds={allMovementIds} onUpdate={handleUpdate} onRevert={handleRevert} onMovementClick={setSelectedMovementId}
                          onRemove={() => setRemovedWmIds(prev => new Set([...prev, rowId]))}
                          {...glisser}
                        />
                      ) : null}
                      </React.Fragment>
                    )
                  })}
                  {zoneDepot(HORS_BLOC, getBlockOrderedIds(HORS_BLOC).length)}
                </>
              : <>
                  <div className="wd-cards" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {initial.movements.map((wm, i) => <MovementRowView key={wm.id} wm={wm} index={i} onMovementClick={setSelectedMovementId} lastPerf={lastPerf[wm.movement.id]} />)}
                  </div>
                  {initial.movements.length > 0 && (
                    <div className="wd-table">
                      <BlockTable title="Mouvements" movements={initial.movements} lastPerf={lastPerf} cols={tableCols} onMovementClick={setSelectedMovementId} />
                    </div>
                  )}
                </>
          )}
          {/* Les mouvements rattachés à aucun bloc. Sans ce rattrapage, une séance
              qui a des blocs mais dont les mouvements portent `blockId = null`
              affichait ses en-têtes de bloc et pas un seul mouvement : la fiche
              paraissait vide alors que la séance était complète. Même défaut que
              celui déjà corrigé sur l'écran de séance active. */}
          {!editMode && !isCut && hasBlocks && orphanMovements.length > 0 && (
            <>
            <div className="wd-cards" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              {orphanMovements.map((wm, i) => (
                <MovementRowView key={wm.id} wm={wm} index={i} onMovementClick={setSelectedMovementId} lastPerf={lastPerf[wm.movement.id]} />
              ))}
            </div>
            <div className="wd-table" style={{ marginTop: 'var(--sp-2)' }}>
              <BlockTable title="Hors bloc" movements={orphanMovements} lastPerf={lastPerf} cols={tableCols} onMovementClick={setSelectedMovementId} />
            </div>
            </>
          )}
          {/* Les mêmes orphelins, mais EN ÉDITION. Sans cette section, la boucle
              par bloc était le seul rendu du mode édition : une séance de 22
              mouvements dont 15 détachés s'ouvrait à 7 lignes. Rien n'était
              perdu en base — simplement invisible, donc irréparable depuis
              l'application, ce qui est pire qu'une perte visible.
              La section s'affiche aussi quand elle est vide pendant un glisser,
              pour offrir une destination « détacher du bloc ». */}
          {editMode && hasBlocks && ((blockEditStatesMap[HORS_BLOC] ?? []).length > 0 || !!draggedWmId) && (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 800, color: 'var(--text-dim)', letterSpacing: 1 }}>HORS BLOC</span>
                <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(blockEditStatesMap[HORS_BLOC] ?? []).map(({ es, orig, absIdx }, pos) => (
                  <React.Fragment key={orig.id}>
                    {zoneDepot(HORS_BLOC, pos)}
                    <MovementRowEdit
                      es={es} original={orig} index={absIdx} displayNumber={pos + 1}
                      allMovementIds={allMovementIds} onUpdate={handleUpdate} onRevert={handleRevert}
                      onMovementClick={setSelectedMovementId}
                      {...fleches(HORS_BLOC, orig.id, pos, (blockEditStatesMap[HORS_BLOC] ?? []).length)}
                      onRemove={() => setRemovedWmIds(prev => new Set([...prev, orig.id]))}
                      isDragging={draggedWmId === orig.id}
                      onDragStart={() => setDraggedWmId(orig.id)}
                      onDragOver={() => {}}
                      onDrop={() => { setDraggedWmId(null); setCibleDepot(null) }}
                      onDragEnd={() => { setDraggedWmId(null); setCibleDepot(null) }}
                    />
                  </React.Fragment>
                ))}
                {zoneDepot(HORS_BLOC, (blockEditStatesMap[HORS_BLOC] ?? []).length)}
              </div>
            </div>
          )}
          {editMode && !hasBlocks && (
            <button onClick={() => setAddingToBlockId('__flat__')}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px', background: 'none', border: '1px dashed var(--border)', borderRadius: 10, color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer' }}>
              <Plus size={13} /> Ajouter un mouvement
            </button>
          )}

          {/* Blocs ajoutés en édition, pas encore persistés */}
          {editMode && pendingBlocks.map((pb, pbi) => {
            const fakeBlock: WorkoutBlock = { id: pb.tempId, order: 0, bioType: '', instructions: '', superset: false, dropset: false, restAfter: null }
            const blockAdds = pendingAdds.filter(p => p.blockId === pb.tempId)
            return (
              <div key={pb.tempId}>
                <BlockHeaderEdit
                  block={fakeBlock} index={initial.blocks.filter(b => !removedBlockIds.has(b.id)).length + pbi}
                  title={pb.bioType}
                  onTitleChange={v => setPendingBlocks(prev => prev.map(x => x.tempId === pb.tempId ? { ...x, bioType: v } : x))}
                  role={pb.role}
                  onRoleChange={v => setPendingBlocks(prev => prev.map(x => x.tempId === pb.tempId ? { ...x, role: v } : x))}
                  instructions={pb.instructions}
                  onChange={v => setPendingBlocks(prev => prev.map(x => x.tempId === pb.tempId ? { ...x, instructions: v } : x))}
                  superset={pb.superset}
                  canSuperset={blockAdds.length > 1}
                  onToggleSuperset={() => handleToggleRegime(pb.tempId, true, 'superset')}
                  dropset={pb.dropset}
                  canDropset={blockAdds.length >= 1}
                  onToggleDropset={() => handleToggleRegime(pb.tempId, true, 'dropset')}
                  isDirty={false}
                  onRemove={() => {
                    setPendingBlocks(prev => prev.filter(x => x.tempId !== pb.tempId))
                    setPendingAdds(prev => prev.filter(p => p.blockId !== pb.tempId))
                  }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {getBlockOrderedIds(pb.tempId).map(rowId => blockAdds.find(x => x.tempId === rowId)).filter((x): x is typeof blockAdds[number] => !!x).map((p, pos, liste) => (
                    <React.Fragment key={p.tempId}>
                    {zoneDepot(pb.tempId, pos)}
                    <MovementRowEdit es={p.es} original={p.orig} index={-1} displayNumber={pos + 1} allMovementIds={allMovementIds} onMovementClick={setSelectedMovementId}
                      supersetRole={!pb.superset && !pb.dropset ? 'none' : (pos === liste.length - 1 ? 'last' : 'linked')}
                      regime={pb.dropset ? 'dropset' : 'superset'}
                      {...fleches(pb.tempId, p.tempId, pos, liste.length)}
                      onUpdate={(_, patch) => handlePendingUpdate(p.tempId, patch, pb.tempId)}
                      onRevert={() => setPendingAdds(prev => prev.map(x => x.tempId === p.tempId ? { ...x, es: toEditState(x.orig) } : x))}
                      onRemove={() => setPendingAdds(prev => prev.filter(x => x.tempId !== p.tempId))}
                      isDragging={draggedWmId === p.tempId}
                      onDragStart={() => setDraggedWmId(p.tempId)}
                      onDragOver={() => {}}
                      onDrop={() => { setDraggedWmId(null); setCibleDepot(null) }}
                      onDragEnd={() => { setDraggedWmId(null); setCibleDepot(null) }}
                    />
                    </React.Fragment>
                  ))}
                  {zoneDepot(pb.tempId, blockAdds.length)}
                  <button onClick={() => setAddingToBlockId(pb.tempId)}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px', background: 'none', border: '1px dashed var(--border)', borderRadius: 10, color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer' }}>
                    <Plus size={13} /> Ajouter un mouvement
                  </button>
                  <BlockRestAfterEdit
                    block={fakeBlock}
                    restAfter={pb.restAfter}
                    onRestAfterChange={v => setPendingBlocks(prev => prev.map(x => x.tempId === pb.tempId ? { ...x, restAfter: v } : x))}
                  />
                </div>
              </div>
            )
          })}

          {editMode && (
            <button onClick={handleAddBlock}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px', marginTop: 4, background: 'var(--bg-elevated)', border: '1px dashed var(--text-dim)', borderRadius: 10, color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', fontWeight: 700, cursor: 'pointer' }}>
              <Plus size={13} /> Ajouter un bloc
            </button>
          )}
        </div>

        {initial.notes && (
          <div style={{ marginTop: 22, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, padding: '14px 16px' }}>
            <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.8, marginBottom: 6 }}>NOTES</div>
            <div style={{ fontSize: 'var(--fs-body)', lineHeight: 1.6 }}>{initial.notes}</div>
          </div>
        )}
      </div>

      {editMode && isDirty && <EditBar count={pendingCount} onSave={handleSave} onCancel={handleCancelAll} saving={saving} />}

      {editMode && !isDirty && (
        <div style={{ position: 'fixed', bottom: 'calc(28px + var(--mobile-tabbar-h, 0px))', left: '50%', transform: 'translateX(-50%)', background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 14, padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 4px 16px rgba(0,0,0,0.1)', zIndex: 50, animation: 'slideUp 0.25s ease' }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucune modification</span>
          <button onClick={() => setEditMode(false)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 16px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <X size={13} /> Quitter l'édition
          </button>
        </div>
      )}

      {selectedMovementId && <MovementModal movementId={selectedMovementId} onClose={() => setSelectedMovementId(null)} />}

      {addingToBlockId && (
        <LibraryPicker
          currentName=""
          // Toute la séance, et pas seulement le bloc visé : un exercice déjà
          // présent ailleurs serait un doublon tout autant. Les mouvements
          // retirés dans cette édition redeviennent proposables.
          excludeIds={[
            ...editStates.filter((_, i) => originals[i] && !removedWmIds.has(originals[i].id)).map(es => es.movementId),
            ...pendingAdds.map(p => p.es.movementId),
          ]}
          onPick={m => handleAddMovementToBlock(addingToBlockId, m)}
          onClose={() => setAddingToBlockId(null)}
        />
      )}

      {showAddToWeek && (
        <AddToWeekModal
          workoutId={initial.id}
          onClose={() => setShowAddToWeek(false)}
          onAdded={() => toast('Ajouté au planner ✓')}
        />
      )}

      {showShare && (
        <ShareModal workout={{ id: initial.id, name: initial.name }} onClose={() => setShowShare(false)} />
      )}

      {showAssign && (
        <AssignFromWorkoutModal workout={{ id: initial.id, name: initial.name }} onClose={() => setShowAssign(false)} />
      )}

      {/* Historique des séances */}
      {sessions.length > 0 && !editMode && (
        <div style={{ maxWidth: 700, marginTop: 32 }}>
          <div
            onClick={() => setSessionsOpen(o => !o)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none', marginBottom: sessionsOpen ? 12 : 0 }}
          >
            <History size={14} color="var(--text-muted)" />
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.6, textTransform: 'uppercase' }}>Historique</span>
            <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{sessions.length} séance{sessions.length > 1 ? 's' : ''}</span>
            {sessions[0] && (
              <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', marginLeft: 4 }}>
                · dernière {new Date(sessions[0].doneAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
              </span>
            )}
            <span style={{ marginLeft: 'auto', color: 'var(--text-dim)', display: 'flex' }}>
              {sessionsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </span>
          </div>
          {sessionsOpen && (
            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 10, overflow: 'hidden' }}>
              {sessions.map((s, i) => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                  <CheckCircle2 size={13} color="var(--green)" />
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {new Date(s.doneAt).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                  {parseSessionCut(s.cut) && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>· {parseSessionCut(s.cut)!.label}</span>}
                  <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', marginLeft: 'auto' }}>
                    {new Date(s.doneAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showCombine && (
        <CombineModal current={{ id: initial.id, name: initial.name }} onClose={() => setShowCombine(false)} />
      )}

      {showCut && (
        <CutModal
          workout={cutW}
          initialMode={showCut}
          saving={savingVersion}
          onClose={() => setShowCut(false)}
          onStart={key => { setShowCut(false); startVersion(key) }}
          onSave={key => saveVersion(key)}
        />
      )}

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes slideUp { from { opacity: 0; transform: translateX(-50%) translateY(16px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }
      `}</style>
    </>
  )
}
