'use client'
import TypeIcon from '@/components/TypeIcon'
import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BIO_TYPES, COMPLEXITIES, BIO_TYPE_COLORS, BIO_TYPE_ICONS, COMPLEXITY_COLORS, effectiveDifficulty } from '@/lib/types'
import { estimateWorkoutMinutes, type DurationBlock } from '@/lib/duration'
import { stripHtmlMultiline } from '@/lib/html'
import { thumbnailSrcSet } from '@/lib/video'
import { coverSources } from '@/lib/image'
import { readableAccent } from '@/lib/color'
import DifficultyImageTint, { DIFFICULTY_TINT_IMG_FILTER } from '@/components/DifficultyImageTint'
import CreatorBadge, { creatorName } from '@/components/CreatorBadge'
import FilterPanel, { FilterGroup, type ActiveFilter } from '@/components/FilterPanel'
import OverflowMenu from '@/components/OverflowMenu'
import { useConfirm } from '@/components/ConfirmDialog'
import { useToast } from '@/components/Toast'
import { Zap, Users, User, Share2, X, CheckCircle2, Bookmark, BookmarkCheck, Layers, Star, Clock, ChevronDown, ChevronUp, CalendarPlus, Copy, Pencil, Trash2, PlayCircle, Search, ArrowUpDown } from 'lucide-react'
import { ShareModal } from '@/components/ShareModal'

// `hasAvatar` et non l'image : les listes ne transportent plus le data URI
// base64 du créateur (il était dupliqué par cartouche) — voir lib/avatar.ts.
interface WorkoutUser { id: string; email: string; firstName?: string | null; lastName?: string | null; hasAvatar?: boolean }
interface WorkoutMovementItem {
  id: string; sets?: number | null; reps?: string | null; duration?: number | null
  rest?: number | null; blockId?: string | null; order?: number
  movement: { bioType: string; name: string; complexity: string }
}
interface Workout {
  id: string
  name: string
  description?: string | null
  createdAt: string
  duration?: number | null
  imageUrl?: string | null
  // Couverture calculée côté serveur : imageUrl, sinon la vignette de la
  // première vidéo de démonstration de la séance (lib/workout-select.ts).
  coverUrl?: string | null
  imagePosition?: string | null
  movements: WorkoutMovementItem[]
  blocks?: (DurationBlock & { order?: number; bioType?: string | null })[]
  public?: boolean
  difficultyOverride?: string | null
  _count?: { savedBy: number; versions?: number }
  user?: WorkoutUser | null
  isSaved?: boolean
  isFavorite?: boolean
  tags?: string | null
  _savedSource?: string
  _savedAt?: string
  _lastViewedAt?: string | null
}

const fmtMin = (min: number) => min < 60 ? `~${min}min` : `~${Math.floor(min / 60)}h${min % 60 > 0 ? `${min % 60}min` : ''}`

// ── Tri ──────────────────────────────────────────────────────────────────────
type SortOption = 'recent' | 'oldest' | 'name' | 'name-desc' | 'duration' | 'movements'

const SORT_LABELS: Record<SortOption, string> = {
  recent: 'Plus récent',
  oldest: 'Plus ancien',
  name: 'Nom (A→Z)',
  'name-desc': 'Nom (Z→A)',
  duration: 'Durée croissante',
  movements: 'Nb mouvements',
}

// ── Filtre durée ─────────────────────────────────────────────────────────────
type DurationPreset = 'all' | 'lt30' | '30' | '45' | '60' | 'custom'

const DURATION_PRESET_LABELS: Record<Exclude<DurationPreset, 'all' | 'custom'>, string> = {
  lt30: '< 30 min',
  '30': '~30 min',
  '45': '~45 min',
  '60': '~60 min',
}

// Libellé lisible d'une fourchette de durée personnalisée, pour la pastille de
// filtre actif (le panneau étant replié, la pastille est la seule trace).
function durationLabel(mode: 'between' | 'lte' | 'gte', min: string, max: string): string {
  if (mode === 'lte') return `≤ ${max || '?'} min`
  if (mode === 'gte') return `≥ ${min || '?'} min`
  return `${min || '?'}–${max || '?'} min`
}

// Tolérance ±5 min sur les presets ronds : une séance à 28 min ne doit pas être
// exclue du preset "~30 min" pour un simple arrondi d'estimation.
function matchesDurationPreset(minutes: number, preset: DurationPreset): boolean {
  switch (preset) {
    case 'lt30': return minutes < 30
    case '30':   return minutes >= 25 && minutes <= 35
    case '45':   return minutes >= 40 && minutes <= 50
    case '60':   return minutes >= 55 && minutes <= 65
    default:     return true
  }
}

const toDurationMovements = (movements: WorkoutMovementItem[]) => movements.map(m => ({
  sets: m.sets, reps: m.reps, duration: m.duration, rest: m.rest,
  blockId: m.blockId, order: m.order, bioType: m.movement.bioType,
}))
const estimatedMinutes = (w: Workout): number => estimateWorkoutMinutes(toDurationMovements(w.movements), w.blocks)

// Aperçu compact du WOD pour le cartouche : une colonne par bloc (les
// mouvements sans bloc forment une colonne finale sans titre), pour exploiter
// toute la largeur de la carte. Chaque colonne tronque ses mouvements ; si le
// workout a plus de blocs que MAX_COLUMNS, une pastille "+N blocs" les résume.
const CARD_PREVIEW_MAX_COLUMNS = 4
const CARD_PREVIEW_MAX_ROWS_PER_COLUMN = 5

// Le "titre" d'un bloc est stocké dans son champ bioType (texte libre saisi en
// édition) ; à défaut on retombe sur "Bloc N".
function blockTitle(bioType: string | null | undefined, fallback: string): string {
  const text = (bioType ?? '').trim()
  return text || fallback
}

interface PreviewColumn {
  label: string | null
  movements: { name: string; bioType: string }[]
  hiddenInColumn: number
}

function buildCardPreview(w: Workout): { columns: PreviewColumn[]; hiddenBlocksCount: number } {
  const blocks = (w.blocks ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  const byBlock = new Map<string, WorkoutMovementItem[]>()
  const flat: WorkoutMovementItem[] = []
  for (const m of w.movements) {
    if (m.blockId) {
      if (!byBlock.has(m.blockId)) byBlock.set(m.blockId, [])
      byBlock.get(m.blockId)!.push(m)
    } else {
      flat.push(m)
    }
  }
  for (const arr of byBlock.values()) arr.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

  const allColumns: PreviewColumn[] = []
  blocks.forEach((b, i) => {
    const mvs = byBlock.get(b.id) ?? []
    if (mvs.length === 0) return
    allColumns.push({
      label: blockTitle(b.bioType, `Bloc ${i + 1}`),
      movements: mvs.slice(0, CARD_PREVIEW_MAX_ROWS_PER_COLUMN).map(m => ({ name: m.movement.name, bioType: m.movement.bioType })),
      hiddenInColumn: Math.max(0, mvs.length - CARD_PREVIEW_MAX_ROWS_PER_COLUMN),
    })
  })
  // Comme la fiche détail (WorkoutDetailClient) : dès qu'il y a des blocs, les
  // mouvements sans blockId ne sont pas affichés (résidus d'édition antérieurs
  // à l'ajout de blocs) — sinon ils formeraient une colonne fantôme qui ne
  // correspond à aucun bloc réel du WOD.
  if (blocks.length === 0 && flat.length > 0) {
    allColumns.push({
      label: null,
      movements: flat.slice(0, CARD_PREVIEW_MAX_ROWS_PER_COLUMN).map(m => ({ name: m.movement.name, bioType: m.movement.bioType })),
      hiddenInColumn: Math.max(0, flat.length - CARD_PREVIEW_MAX_ROWS_PER_COLUMN),
    })
  }

  return {
    columns: allColumns.slice(0, CARD_PREVIEW_MAX_COLUMNS),
    hiddenBlocksCount: Math.max(0, allColumns.length - CARD_PREVIEW_MAX_COLUMNS),
  }
}

function sortWorkouts(list: Workout[], sortBy: SortOption): Workout[] {
  const arr = [...list]
  switch (sortBy) {
    case 'oldest':    return arr.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    case 'name':      return arr.sort((a, b) => a.name.localeCompare(b.name))
    case 'name-desc': return arr.sort((a, b) => b.name.localeCompare(a.name))
    case 'duration':  return arr.sort((a, b) => estimatedMinutes(a) - estimatedMinutes(b))
    case 'movements': return arr.sort((a, b) => b.movements.length - a.movements.length)
    case 'recent':
    default:          return arr.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }
}

// ── Helpers semaine ─────────────────────────────────────────────────────────
function getMonday(d: Date): Date {
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const mon = new Date(d)
  mon.setDate(d.getDate() + diff)
  mon.setHours(0, 0, 0, 0)
  return mon
}
// Ne pas utiliser toISOString() : ça convertit en UTC et décale la date
// d'un jour pour les fuseaux en avance sur UTC (Europe/Paris), désynchronisant
// le WeekPlan créé ici de celui que /api/planner recherche côté Planning.
function toISODate(d: Date): string { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

// ── Modale ajout au planner ──────────────────────────────────────────────────
const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

function AddToWeekModal({ workoutId, onClose, onAdded }: { workoutId: string; onClose: () => void; onAdded: () => void }) {
  const [selected, setSelected] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const toast = useToast()
  const weekStart = toISODate(getMonday(new Date()))
  const todayIdx = (() => { const d = new Date().getDay(); return d === 0 ? 6 : d - 1 })()

  async function handleAdd() {
    if (selected === null) return
    setSaving(true)
    // `catch` puis `res.ok` : hors réseau `fetch` rejette, et l'exception
    // laissait le bouton figé sur « Ajout… » à jamais ; sur un 500 la modale se
    // refermait en silence sans que rien ne soit ajouté à la semaine.
    const res = await fetch('/api/planner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workoutId, dayOfWeek: selected, weekStart }),
    }).catch(() => null)
    setSaving(false)
    if (!res || !res.ok) { toast("Impossible d'ajouter cette séance à ta semaine", 'error'); return }
    toast(`Ajoutée à ta semaine — ${DAYS_FR[selected]}`, 'info')
    onAdded()
    onClose()
  }

  return (
    <div onClick={onClose} className="overlay-in" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 24 }}>
      <div onClick={e => e.stopPropagation()} className="modal-in" style={{ background: 'var(--bg-card)', border: '1px solid var(--gold-border)', borderRadius: 'var(--r-lg)', width: '100%', maxWidth: 380, padding: '24px 24px 20px', boxShadow: 'var(--elev-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarPlus size={16} color="var(--gold)" />
            <span className="t-lg">Ajouter à ma semaine</span>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--text-muted)' }}><X size={16} /></button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginBottom: 20 }}>
          {DAYS_FR.map((day, i) => (
            <button
              key={i}
              onClick={() => setSelected(i)}
              style={{
                padding: '10px 4px', borderRadius: 10, border: `2px solid ${selected === i ? 'var(--crimson)' : i === todayIdx ? 'color-mix(in srgb, var(--gold) 30%, transparent)' : 'var(--border)'}`,
                background: selected === i ? 'var(--crimson-ghost)' : 'var(--bg-elevated)',
                color: selected === i ? 'var(--crimson-bright)' : i === todayIdx ? 'color-mix(in srgb, var(--gold) 80%, transparent)' : 'var(--text-muted)',
                fontSize: 'var(--fs-micro)', fontWeight: 700, cursor: 'pointer', textAlign: 'center',
              }}
            >{day}</button>
          ))}
        </div>
        <button
          onClick={handleAdd}
          disabled={selected === null || saving}
          className="btn btn-md"
          style={{ width: '100%', background: 'var(--accent)', color: 'var(--on-accent)' }}
        >
          <CalendarPlus size={14} />
          {saving ? 'Ajout…' : selected !== null ? `Ajouter — ${DAYS_FR[selected]}` : 'Choisir un jour'}
        </button>
      </div>
    </div>
  )
}

// ── Message de suppression ───────────────────────────────────────────────────
// Le DELETE d'une séance cascade (prisma/schema.prisma) sur WorkoutSession —
// et donc sur ses SessionSet : les passages déjà faits, leurs séries, leurs
// charges et leur ressenti partent avec elle. C'est la seule donnée que
// l'utilisateur ne peut pas refaire de mémoire, et l'ancien message n'en
// parlait pas : il ne mentionnait que le nombre de personnes ayant sauvegardé
// la séance, c'est-à-dire la perte la plus facile à réparer.
// La liste ne transporte pas le compte de passages (WORKOUT_SELECT ne remonte
// que `savedBy`), d'où la formulation sans chiffre ici ; la fiche détail, qui
// reçoit `passages` en props, le nomme.
function deleteWorkoutMessage(savedCount: number): string {
  const perte = 'Tous les passages enregistrés sur cette séance seront supprimés avec elle : séries, charges et ressenti, sans retour possible.'
  if (savedCount === 0) return perte
  if (savedCount === 1) return `${perte} Un autre utilisateur l'a sauvegardée : il perdra son accès et son propre historique.`
  return `${perte} ${savedCount} autres utilisateurs l'ont sauvegardée : ils perdront leur accès et leur propre historique.`
}

// ── Workout card ─────────────────────────────────────────────────────────────
function WorkoutCard({
  w, context, onShare, onToggleSave, onDelete, onToggleFavorite,
}: {
  w: Workout
  context: 'mine' | 'saved' | 'community'
  onShare?: () => void
  onToggleSave?: (saved: boolean) => void
  onDelete?: () => void
  onToggleFavorite?: (fav: boolean) => void
}) {
  const router = useRouter()
  const confirm = useConfirm()
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [toggling, setToggling] = useState(false)
  const [isSaved, setIsSaved] = useState(w.isSaved ?? false)
  const [isFavorite, setIsFavorite] = useState(w.isFavorite ?? false)
  const [addingToWeek, setAddingToWeek] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const bioTypes = Array.from(new Set(w.movements.map(m => m.movement.bioType)))
  const difficulty = effectiveDifficulty(w.difficultyOverride, w.movements.map(m => ({ complexity: m.movement.complexity })))
  const estMin = estimateWorkoutMinutes(toDurationMovements(w.movements), w.blocks)
  const { columns: previewColumns, hiddenBlocksCount } = buildCardPreview(w)

  // Même forme pour les quatre actions qui suivent : `catch` sur le fetch, puis
  // `res.ok` avant de toucher à l'état. Sans ça, l'interface confirmait des
  // actions qui n'avaient pas eu lieu — ou restait figée sur son libellé de
  // chargement, l'exception de `fetch` empêchant le `setXxx(false)` qui suivait.
  // `e` optionnel : ces actions sont aussi déclenchées depuis le menu « … »,
  // qui n'a pas d'événement de carte à neutraliser.
  async function handleDuplicate(e?: React.MouseEvent) {
    e?.preventDefault(); e?.stopPropagation()
    setDuplicating(true)
    const res = await fetch(`/api/workouts/${w.id}/duplicate`, { method: 'POST' }).catch(() => null)
    if (!res || !res.ok) { setDuplicating(false); toast('Échec de la duplication', 'error'); return }
    const copy = await res.json().catch(() => null)
    setDuplicating(false)
    if (!copy?.id) { toast('Échec de la duplication', 'error'); return }
    router.push(`/workouts/${copy.id}`)
  }

  async function handleDelete(e?: React.MouseEvent) {
    e?.preventDefault(); e?.stopPropagation()
    if (!await confirm(deleteWorkoutMessage(w._count?.savedBy ?? 0), { title: 'Supprimer cette séance ?', danger: true })) return
    setDeleting(true)
    const res = await fetch(`/api/workouts/${w.id}`, { method: 'DELETE' }).catch(() => null)
    setDeleting(false)
    // Avant ce contrôle, un 500 faisait disparaître la carte de la liste alors
    // que la séance existait toujours : elle réapparaissait au rechargement.
    if (!res || !res.ok) { toast('Échec de la suppression', 'error'); return }
    onDelete?.()
  }

  async function handleToggleSave() {
    setSaving(true)
    const method = isSaved ? 'DELETE' : 'POST'
    const res = await fetch(`/api/workouts/${w.id}/save`, { method }).catch(() => null)
    setSaving(false)
    if (!res || !res.ok) {
      toast(isSaved ? 'Impossible de retirer cette séance' : 'Impossible de sauvegarder cette séance', 'error')
      return
    }
    const next = !isSaved
    setIsSaved(next)
    onToggleSave?.(next)
  }

  async function handleToggleFavorite(e: React.MouseEvent) {
    e.preventDefault()
    setToggling(true)
    const res = await fetch(`/api/workouts/${w.id}/favorite`, { method: 'POST' }).catch(() => null)
    const data = res && res.ok ? await res.json().catch(() => null) : null
    setToggling(false)
    if (!data || typeof data.favorited !== 'boolean') { toast('Impossible de changer ce favori', 'error'); return }
    setIsFavorite(data.favorited)
    onToggleFavorite?.(data.favorited)
  }

  const showFooter = context === 'mine' || context === 'saved' || context === 'community'

  return (
    <div className="card card-interactive" style={{ borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
      <Link href={`/workouts/${w.id}`} style={{ textDecoration: 'none', display: 'block', padding: '18px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 14 }}>
          {/* Couverture : l'image de la séance, sinon la vignette de sa première
              vidéo de démonstration (lib/workout-select.ts). Faute des deux, une
              plaque teintée par la difficulté plutôt que le même logo délavé sur
              toutes les cartouches — une liste doit se lire au coup d'œil. */}
          <div className="wod-card-cover" style={{
            position: 'relative', borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0,
            alignSelf: 'flex-start',
            border: '1px solid var(--border-cartouche)',
            background: difficulty
              ? `linear-gradient(145deg, ${COMPLEXITY_COLORS[difficulty]}26 0%, var(--bg-elevated) 70%)`
              : 'var(--bg-elevated)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {w.coverUrl ? (
              <>
                {(() => {
                  // Dimensionnée à la taille d'affichage : ces couvertures
                  // Google Drive pèsent 3,2 Mo en pleine résolution.
                  const cover = coverSources(w.coverUrl, { width: 104, height: 130 })
                  return (
                    <img
                      src={cover.src ?? undefined}
                      srcSet={cover.srcSet}
                      sizes={cover.sizes}
                      alt="" loading="lazy" decoding="async"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: w.imagePosition || '50% 50%', display: 'block', filter: difficulty ? DIFFICULTY_TINT_IMG_FILTER : undefined }}
                    />
                  )
                })()}
                <DifficultyImageTint difficulty={difficulty} />
              </>
            ) : (
              <img src="/logo.svg" alt="" loading="lazy" decoding="async" style={{ width: '38%', height: '38%', objectFit: 'contain', opacity: 0.22, display: 'block' }} />
            )}
          </div>

          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div className="display t-lg" style={{ lineHeight: 1.2, letterSpacing: '-0.005em' }}>{w.name}</div>
                  {isFavorite && <Star size={12} fill="var(--gold)" color="var(--gold)" style={{ flexShrink: 0 }} />}
                </div>
                {w.description && stripHtmlMultiline(w.description) && (
                  <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'pre-line', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{stripHtmlMultiline(w.description)}</div>
                )}
                <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {new Date(w.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}
                  {w.duration ? ` · ${w.duration} min cible` : ''}
                  {(w._count?.versions ?? 0) > 0 && ` · ${w._count!.versions} version${w._count!.versions! > 1 ? 's' : ''}`}
                  {w.user && (
                    <>
                      <span>·</span>
                      <span
                        onClick={e => { e.preventDefault(); e.stopPropagation(); router.push(`/users/${w.user!.id}`) }}
                        style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
                      >
                        <CreatorBadge user={w.user} size={16} />
                        {creatorName(w.user)}
                      </span>
                    </>
                  )}
                  {context === 'saved' && w._savedSource === 'shared' && (
                    <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 10, background: 'color-mix(in srgb, var(--gold) 12%, transparent)', color: 'var(--gold)', border: '1px solid color-mix(in srgb, var(--gold) 25%, transparent)', fontWeight: 600 }}>recommandé</span>
                  )}
                </div>
              </div>
              {/* La durée estimée prime : c'est ce sur quoi on choisit une
                  séance. Le nombre de mouvements n'était pas légendé et se
                  lisait comme un score. */}
              <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 12 }}>
                <div className="display tnum" style={{ fontSize: 20, fontWeight: 700, color: 'var(--gold)', lineHeight: 1.1 }}>{fmtMin(estMin)}</div>
                <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-dim)', marginTop: 2, whiteSpace: 'nowrap' }}>
                  {w.movements.length} mouv.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="wod-preview-row" style={{ marginTop: 12, display: 'flex', gap: 1 }}>
          {previewColumns.map((col, ci) => (
            <div key={ci} className="wod-preview-col" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {col.label && <div className="t-micro" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{col.label}</div>}
              {col.movements.map((m, mi) => (
                <div key={mi} style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span style={{ width: 4, height: 4, borderRadius: '50%', background: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)', flexShrink: 0 }} />
                  <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{m.name}</span>
                </div>
              ))}
              {col.hiddenInColumn > 0 && <div style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>+{col.hiddenInColumn}…</div>}
            </div>
          ))}
          {hiddenBlocksCount > 0 && (
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 44 }}>
              <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-dim)' }}>+{hiddenBlocksCount} blocs</span>
            </div>
          )}
        </div>

        <div style={{ marginTop: 10, display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {difficulty && (
            <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, fontWeight: 700, background: `${COMPLEXITY_COLORS[difficulty]}18`, color: readableAccent(COMPLEXITY_COLORS[difficulty]), border: `1px solid ${COMPLEXITY_COLORS[difficulty]}40` }}>{difficulty}</span>
          )}
          {bioTypes.map(bt => (
            <span key={bt} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, background: `${BIO_TYPE_COLORS[bt] || '#fff'}15`, color: BIO_TYPE_COLORS[bt] || 'var(--text-muted)', border: `1px solid ${BIO_TYPE_COLORS[bt] || '#fff'}28` }}>{bt}</span>
          ))}
          {w.tags && w.tags.split(',').map(t => t.trim()).filter(Boolean).map(tag => (
            <span key={tag} style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, background: 'var(--gold-ghost)', color: 'var(--gold)', border: '1px solid var(--gold-border)' }}>#{tag}</span>
          ))}
          {context === 'mine' && (
            <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, background: w.public ? 'var(--green-ghost)' : 'var(--bg-elevated)', color: w.public ? 'var(--green)' : 'var(--text-dim)', border: `1px solid ${w.public ? 'var(--green)' : 'var(--border)'}40` }}>
              {w.public ? 'Publié' : 'Privé'}
            </span>
          )}
        </div>
      </Link>

      {showFooter && (
        <div style={{ borderTop: '1px solid var(--border)', padding: '10px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          {/* Une seule action primaire en clair. Le reste passe dans le menu
              « … » : sept boutons de même poids rendaient « Démarrer »
              indiscernable et débordaient de l'écran sur téléphone. */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {(context === 'mine' || context === 'saved') && (
              <button onClick={handleToggleFavorite} disabled={toggling}
                title={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                className="btn btn-sm btn-ghost" style={{ width: 32, padding: 0, color: isFavorite ? 'var(--gold)' : undefined }}>
                <Star size={14} fill={isFavorite ? 'var(--gold)' : 'none'} />
              </button>
            )}
            {context === 'community' && (
              <button onClick={e => { e.preventDefault(); handleToggleSave() }} disabled={saving}
                className="btn btn-sm btn-ghost" style={{ borderColor: isSaved ? 'var(--gold-border)' : undefined, color: isSaved ? 'var(--gold)' : undefined }}>
                {isSaved ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                {isSaved ? 'Sauvegardé' : 'Sauvegarder'}
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {/* Terracotta plein : c'est « l'action, le maintenant » de la
                palette. Elle était en or, la couleur réservée à la marque et à
                la progression — et strictement identique au bouton Planning. */}
            <button onClick={e => { e.preventDefault(); router.push(`/workouts/${w.id}/active`) }}
              className="btn btn-sm" style={{ background: 'var(--accent)', color: 'var(--on-accent)', boxShadow: 'var(--elev-1)' }}>
              <PlayCircle size={14} /> Démarrer
            </button>
            {(context === 'mine' || context === 'saved') && (
              <button onClick={e => { e.preventDefault(); setAddingToWeek(true) }}
                title="Ajouter au planning"
                className="btn btn-sm btn-ghost">
                <CalendarPlus size={13} /> Planning
              </button>
            )}
            <OverflowMenu items={[
              ...(context === 'mine' && onShare ? [{ label: 'Recommander', icon: <Share2 size={14} />, onClick: onShare }] : []),
              ...(context === 'mine' ? [
                { label: duplicating ? 'Duplication…' : 'Dupliquer', icon: <Copy size={14} />, onClick: () => handleDuplicate(), disabled: duplicating },
                { label: 'Modifier', icon: <Pencil size={14} />, onClick: () => router.push(`/workouts/${w.id}?edit=1`) },
                { label: deleting ? 'Suppression…' : 'Supprimer', icon: <Trash2 size={14} />, onClick: () => handleDelete(), danger: true, disabled: deleting },
              ] : []),
              ...(context === 'saved' ? [
                { label: saving ? 'Retrait…' : 'Retirer de mes séances', icon: <X size={14} />, onClick: () => handleToggleSave(), disabled: saving },
              ] : []),
            ]} />
          </div>
        </div>
      )}
      {addingToWeek && (
        <AddToWeekModal
          workoutId={w.id}
          onClose={() => setAddingToWeek(false)}
          onAdded={() => {}}
        />
      )}
    </div>
  )
}

// ── Section label ────────────────────────────────────────────────────────────
function SectionLabel({ icon, label, count }: { icon: React.ReactNode; label: string; count: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, marginTop: 4 }}>
      <span style={{ color: 'var(--text-dim)', display: 'flex' }}>{icon}</span>
      <span className="t-micro">{label}</span>
      <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{count}</span>
    </div>
  )
}

// ── Tabs principal ───────────────────────────────────────────────────────────
interface Assignment {
  id: string
  note: string | null
  scheduledFor: string | null
  createdAt: string
  done: boolean
  workout: Workout
  assignedBy: { firstName: string | null; lastName: string | null; email: string }
}

export default function WorkoutsTabs({ currentUserId }: { currentUserId: string | null }) {
  const [tab, setTab] = useState<'mine' | 'community' | 'coach'>('mine')
  const [myWorkouts, setMyWorkouts] = useState<Workout[]>([])
  const [savedWorkouts, setSavedWorkouts] = useState<Workout[]>([])
  const [communityWorkouts, setCommunityWorkouts] = useState<Workout[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [sharingWorkout, setSharingWorkout] = useState<Workout | null>(null)
  const toast = useToast()
  const [claiming, setClaiming] = useState(false)
  // La route de récupération est réservée à l’administrateur : sans cette
  // garde, deux comptes sur trois voient un bouton qui ne peut que rendre une
  // erreur. /api/me est mis en cache 120 s par le navigateur.
  const [estAdmin, setEstAdmin] = useState(false)
  useEffect(() => {
    let vivant = true
    fetch('/api/me')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (vivant) setEstAdmin(!!d?.isAdmin) })
      .catch(() => {})
    return () => { vivant = false }
  }, [])
  const [recentsOpen, setRecentsOpen] = useState(false)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  // Filtres multi-sélection : un ensemble vide = pas de restriction sur ce critère
  const [activeTags, setActiveTags] = useState<Set<string>>(new Set())
  const [bioFilters, setBioFilters] = useState<Set<string>>(new Set())
  const [difficultyFilters, setDifficultyFilters] = useState<Set<string>>(new Set())
  const [durationPreset, setDurationPreset] = useState<DurationPreset>('all')
  const [durationCustomMode, setDurationCustomMode] = useState<'between' | 'lte' | 'gte'>('between')
  const [durationCustomMin, setDurationCustomMin] = useState('')
  const [durationCustomMax, setDurationCustomMax] = useState('')
  const [sortBy, setSortBy] = useState<SortOption>('name')
  const [searchQuery, setSearchQuery] = useState('')
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set())
  const [followedOnly, setFollowedOnly] = useState(false)

  const toggleInSet = (set: Set<string>, setSet: (s: Set<string>) => void, value: string) => {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    setSet(next)
  }

  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (p.get('imported') === '1') {
      toast('Séance sauvegardée')
      window.history.replaceState({}, '', '/workouts')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Le tag n'est plus filtré côté serveur : toutes les données du tab sont
  // chargées une fois, puis les filtres (bio/difficulté/tags, multi-sélection)
  // s'appliquent côté client comme le reste — plus de rechargement réseau
  // à chaque clic sur un tag.
  const loadMine = useCallback(async () => {
    setFetchError(null)
    try {
      const [rMine, rSaved] = await Promise.all([
        fetch('/api/workouts?filter=mine').then(async r => {
          const data = await r.json()
          if (!r.ok) throw new Error(data?.details ?? data?.error ?? `HTTP ${r.status}`)
          return Array.isArray(data) ? data : []
        }),
        fetch('/api/workouts?filter=saved').then(async r => {
          const data = await r.json()
          if (!r.ok) throw new Error(data?.details ?? data?.error ?? `HTTP ${r.status}`)
          return Array.isArray(data) ? data : []
        }),
      ])
      setMyWorkouts(rMine)
      setSavedWorkouts(rSaved)
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Erreur de chargement')
    }
  }, [])

  // Même garde que loadMine. Avant, une réponse d'erreur était stockée telle
  // quelle dans communityWorkouts : le `.filter` du rendu suivant jetait sur un
  // objet et toute la page tombait dans la frontière d'erreur.
  const loadCommunity = useCallback(async () => {
    setFetchError(null)
    try {
      const [data, follows] = await Promise.all([
        fetch('/api/workouts?filter=community').then(async r => {
          const d = await r.json()
          if (!r.ok) throw new Error(d?.details ?? d?.error ?? `HTTP ${r.status}`)
          return Array.isArray(d) ? d : []
        }),
        fetch('/api/follows').then(r => r.json()).catch(() => ({ followedIds: [] })),
      ])
      setCommunityWorkouts(data)
      setFollowedIds(new Set(follows?.followedIds ?? []))
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Erreur de chargement')
    }
  }, [])

  // Celle-ci part aussi au montage, hors de l'onglet coach : une promesse
  // rejetée y restait non traitée, sans rien afficher.
  const loadCoach = useCallback(async () => {
    const res = await fetch('/api/assignments').catch(() => null)
    const data = res && res.ok ? await res.json().catch(() => null) : null
    setAssignments(Array.isArray(data) ? data : [])
  }, [])

  // Un onglet déjà chargé n'est pas rechargé quand on y revient : avant, chaque
  // aller-retour entre « Mes séances » et « Communauté » relançait les requêtes
  // et réaffichait le squelette, alors que les données étaient déjà en mémoire.
  // Les mutations (import, suppression, favori…) rafraîchissent explicitement
  // l'onglet concerné, donc rien ne peut rester périmé sans qu'on le sache.
  const loadedTabs = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (loadedTabs.current.has(tab)) return
    setLoading(true)
    const p = tab === 'mine' ? loadMine() : tab === 'community' ? loadCommunity() : loadCoach()
    p.then(() => loadedTabs.current.add(tab)).finally(() => setLoading(false))
  }, [tab, loadMine, loadCommunity, loadCoach])

  // Chargé en tâche de fond dès le montage (pas seulement au clic sur l'onglet)
  // pour afficher tout de suite le badge de séances coach en attente.
  useEffect(() => { loadCoach().then(() => loadedTabs.current.add('coach')) }, [loadCoach])

  const tabStyle = (t: 'mine' | 'community' | 'coach'): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: 7,
    padding: '9px 18px', borderRadius: 8, border: 'none', cursor: 'pointer',
    fontWeight: tab === t ? 700 : 500, fontSize: 13,
    background: tab === t ? 'var(--accent)' : 'transparent',
    color: tab === t ? 'var(--on-accent)' : 'var(--text-muted)',
    transition: 'all 0.15s',
  })

  const hasAnything = myWorkouts.length > 0 || savedWorkouts.length > 0

  const handleClaimWorkouts = async () => {
    setClaiming(true)
    try {
      const res = await fetch('/api/workouts/claim', { method: 'POST' }).catch(() => null)
      // Sans ce contrôle, une erreur serveur donnait `claimed === undefined` et
      // l'écran annonçait « Aucune séance orpheline trouvée » : l'utilisateur
      // concluait qu'il n'avait rien à récupérer.
      if (!res || !res.ok) { toast('Récupération impossible — réessaie.', 'error'); return }
      const { claimed } = await res.json().catch(() => ({ claimed: 0 }))
      if (claimed > 0) {
        toast(`${claimed} séance${claimed > 1 ? 's' : ''} récupérée${claimed > 1 ? 's' : ''} ✓`)
        await loadMine()
      } else {
        toast('Aucune séance orpheline trouvée', 'info')
      }
    } finally {
      setClaiming(false)
    }
  }

  // Tags disponibles dans l'onglet courant
  const allTagsSet = new Set<string>()
  const allSrc = tab === 'mine' ? [...myWorkouts, ...savedWorkouts] : communityWorkouts
  allSrc.forEach(w => w.tags?.split(',').map(t => t.trim()).filter(Boolean).forEach(t => allTagsSet.add(t)))
  const availableTags = Array.from(allTagsSet).sort()

  // Résumé des filtres actifs, affiché en permanence à côté du bouton
  // « Filtrer » : le panneau est replié, mais on doit toujours voir ce qui
  // restreint la liste — et pouvoir le retirer d'un clic.
  const activeFilterPills: ActiveFilter[] = [
    ...[...bioFilters].map(bt => ({
      key: `bio:${bt}`, label: bt, color: BIO_TYPE_COLORS[bt],
      onRemove: () => toggleInSet(bioFilters, setBioFilters, bt),
    })),
    ...[...difficultyFilters].map(c => ({
      key: `diff:${c}`, label: c, color: readableAccent(COMPLEXITY_COLORS[c]),
      onRemove: () => toggleInSet(difficultyFilters, setDifficultyFilters, c),
    })),
    ...(durationPreset !== 'all' ? [{
      key: 'duration',
      label: durationPreset === 'custom'
        ? durationLabel(durationCustomMode, durationCustomMin, durationCustomMax)
        : DURATION_PRESET_LABELS[durationPreset],
      color: 'var(--gold)',
      onRemove: () => { setDurationPreset('all'); setDurationCustomMin(''); setDurationCustomMax('') },
    }] : []),
    ...[...activeTags].map(tag => ({
      key: `tag:${tag}`, label: `#${tag}`, color: 'var(--crimson-bright)',
      onRemove: () => toggleInSet(activeTags, setActiveTags, tag),
    })),
  ]

  const clearAllFilters = () => {
    setBioFilters(new Set())
    setDifficultyFilters(new Set())
    setActiveTags(new Set())
    setDurationPreset('all')
    setDurationCustomMin('')
    setDurationCustomMax('')
  }

  // Filtre local, multi-sélection : recherche texte + type biomécanique + difficulté + tags,
  // tous appliqués côté client. À l'intérieur d'un critère c'est un OU (une séance "Tirage"
  // OU "Poussée" matche si les deux sont cochés), entre critères c'est un ET.
  const matchesFilter = (w: Workout) => {
    if (tab === 'community' && followedOnly && !(w.user && followedIds.has(w.user.id))) return false
    if (searchQuery.trim() && !w.name.toLowerCase().includes(searchQuery.trim().toLowerCase())) return false
    if (bioFilters.size > 0 && !w.movements.some(wm => bioFilters.has(wm.movement.bioType))) return false
    if (difficultyFilters.size > 0) {
      const diff = effectiveDifficulty(w.difficultyOverride, w.movements.map(wm => ({ complexity: wm.movement.complexity })))
      if (!diff || !difficultyFilters.has(diff)) return false
    }
    if (activeTags.size > 0) {
      const tags = w.tags?.split(',').map(t => t.trim()).filter(Boolean) ?? []
      if (!tags.some(t => activeTags.has(t))) return false
    }
    if (durationPreset !== 'all') {
      const minutes = estimatedMinutes(w)
      if (durationPreset === 'custom') {
        const min = durationCustomMin ? Number(durationCustomMin) : null
        const max = durationCustomMax ? Number(durationCustomMax) : null
        if (durationCustomMode === 'lte' && max !== null && minutes > max) return false
        if (durationCustomMode === 'gte' && min !== null && minutes < min) return false
        if (durationCustomMode === 'between') {
          if (min !== null && minutes < min) return false
          if (max !== null && minutes > max) return false
        }
      } else if (!matchesDurationPreset(minutes, durationPreset)) {
        return false
      }
    }
    return true
  }
  const myWorkoutsFiltered = sortWorkouts(myWorkouts.filter(matchesFilter), sortBy)
  const savedWorkoutsFiltered = sortWorkouts(savedWorkouts.filter(matchesFilter), sortBy)
  const communityWorkoutsFiltered = sortWorkouts(communityWorkouts.filter(matchesFilter), sortBy)

  // Sections dérivées
  const allMine = [...myWorkoutsFiltered, ...savedWorkoutsFiltered]
  const favorites = allMine.filter(w => w.isFavorite)
  // Récents : triés par lastViewedAt (saved) ou createdAt (mine), top 5, non favoris
  const nonFavs = allMine.filter(w => !w.isFavorite)
  const recents = [...nonFavs].sort((a, b) => {
    const da = new Date(a._lastViewedAt ?? a._savedAt ?? a.createdAt).getTime()
    const db = new Date(b._lastViewedAt ?? b._savedAt ?? b.createdAt).getTime()
    return db - da
  }).slice(0, 5)

  const updateFavorite = (id: string, fav: boolean) => {
    setMyWorkouts(prev => prev.map(w => w.id === id ? { ...w, isFavorite: fav } : w))
    setSavedWorkouts(prev => prev.map(w => w.id === id ? { ...w, isFavorite: fav } : w))
  }

  return (
    <>
      {/* Tabs + compteur dynamique. `flexWrap` : sur 375 px le compteur passait
          hors écran, tronqué au milieu d'un mot. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, rowGap: 8, flexWrap: 'wrap', marginBottom: 24 }}>
        <div style={{ display: 'flex', gap: 4, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-sm)', padding: 4, boxShadow: 'var(--shadow-sm)' }}>
          <button style={tabStyle('mine')} onClick={() => setTab('mine')}><User size={14} /> Mes séances</button>
          <button style={tabStyle('community')} onClick={() => setTab('community')}><Users size={14} /> Communauté</button>
          {assignments.length > 0 && (
            <button style={tabStyle('coach')} onClick={() => setTab('coach')}>
              <Star size={14} /> Programme du coach
              {assignments.some(a => !a.done) && (
                <span style={{ fontSize: 10, fontWeight: 800, background: 'var(--crimson)', color: 'var(--on-accent)', borderRadius: 20, padding: '1px 6px', marginLeft: 2 }}>
                  {assignments.filter(a => !a.done).length}
                </span>
              )}
            </button>
          )}
        </div>
        {!loading && (
          <span className="t-body" style={{ color: 'var(--text-muted)' }}>
            {tab === 'mine' && `${myWorkoutsFiltered.length + savedWorkoutsFiltered.length} entraînement${myWorkoutsFiltered.length + savedWorkoutsFiltered.length !== 1 ? 's' : ''}`}
            {tab === 'community' && `${communityWorkoutsFiltered.length} entraînement${communityWorkoutsFiltered.length !== 1 ? 's' : ''} dans la communauté`}
            {tab === 'coach' && `${assignments.length} WOD assigné${assignments.length !== 1 ? 's' : ''}`}
          </span>
        )}
      </div>

      {/* Recherche texte + tri (masqués sur l'onglet coach : liste dédiée, pas de filtres) */}
      {tab !== 'coach' && <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 9, padding: '8px 12px', maxWidth: 340, flex: 1, minWidth: 200 }}>
          <Search size={14} color="var(--text-muted)" />
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Rechercher une séance…"
            style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 13, flex: 1 }}
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}>
              <X size={12} color="var(--text-muted)" />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 9, padding: '8px 12px' }}>
          <ArrowUpDown size={13} color="var(--text-muted)" />
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as SortOption)}
            style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 13, cursor: 'pointer' }}
          >
            {(Object.keys(SORT_LABELS) as SortOption[]).map(opt => (
              <option key={opt} value={opt} style={{ background: 'var(--bg-card)' }}>{SORT_LABELS[opt]}</option>
            ))}
          </select>
        </div>

        {tab === 'community' && (
          <button
            onClick={() => setFollowedOnly(v => !v)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9, fontSize: 13, fontWeight: 600, cursor: 'pointer',
              background: followedOnly ? 'var(--gold-ghost)' : 'var(--bg-card)',
              color: followedOnly ? 'var(--gold)' : 'var(--text-muted)',
              border: `1px solid ${followedOnly ? 'var(--gold-border)' : 'var(--border)'}`,
            }}
          >
            <Users size={13} /> Abonnements
          </button>
        )}
      </div>

      {/* Filtres repliés par défaut — voir components/FilterPanel.tsx pour le
          pourquoi (mur de pastilles avant le premier contenu sur mobile). */}
      <FilterPanel active={activeFilterPills} onClearAll={clearAllFilters}>

      <FilterGroup title="Type de mouvement">
        {BIO_TYPES.map(bt => {
          const active = bioFilters.has(bt)
          return (
            <button
              key={bt}
              onClick={() => toggleInSet(bioFilters, setBioFilters, bt)}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '4px 12px', borderRadius: 20, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer',
                background: active ? `${BIO_TYPE_COLORS[bt]}18` : 'var(--bg-card)',
                color: active ? BIO_TYPE_COLORS[bt] : 'var(--text-muted)',
                border: `1px solid ${active ? BIO_TYPE_COLORS[bt] : 'var(--border)'}`,
                transition: 'all 0.15s',
              }}
            ><TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}</button>
          )
        })}
      </FilterGroup>

      <FilterGroup title="Difficulté">
        {COMPLEXITIES.map(c => {
          const active = difficultyFilters.has(c)
          const color = COMPLEXITY_COLORS[c]
          const label = readableAccent(color)
          return (
            <button
              key={c}
              onClick={() => toggleInSet(difficultyFilters, setDifficultyFilters, c)}
              style={{
                padding: '4px 12px', borderRadius: 20, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer',
                background: active ? `${color}18` : 'var(--bg-card)',
                color: active ? label : 'var(--text-muted)',
                border: `1px solid ${active ? label : 'var(--border)'}`,
                transition: 'all 0.15s',
              }}
            >{c}</button>
          )
        })}
      </FilterGroup>

      <FilterGroup title="Durée">
        {(['lt30', '30', '45', '60'] as const).map(p => {
          const active = durationPreset === p
          return (
            <button
              key={p}
              onClick={() => setDurationPreset(active ? 'all' : p)}
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '4px 12px', borderRadius: 20, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer',
                background: active ? 'var(--gold-ghost)' : 'var(--bg-card)',
                color: active ? 'var(--gold)' : 'var(--text-muted)',
                border: `1px solid ${active ? 'var(--gold-border)' : 'var(--border)'}`,
                transition: 'all 0.15s',
              }}
            ><Clock size={11} /> {DURATION_PRESET_LABELS[p]}</button>
          )
        })}
        <button
          onClick={() => setDurationPreset(durationPreset === 'custom' ? 'all' : 'custom')}
          style={{
            display: 'flex', alignItems: 'center', gap: 5,
            padding: '4px 12px', borderRadius: 20, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer',
            background: durationPreset === 'custom' ? 'var(--gold-ghost)' : 'var(--bg-card)',
            color: durationPreset === 'custom' ? 'var(--gold)' : 'var(--text-muted)',
            border: `1px solid ${durationPreset === 'custom' ? 'var(--gold-border)' : 'var(--border)'}`,
            transition: 'all 0.15s',
          }}
        >Durée personnalisée</button>

        {durationPreset === 'custom' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <select
              value={durationCustomMode}
              onChange={e => setDurationCustomMode(e.target.value as 'between' | 'lte' | 'gte')}
              style={{ fontSize: 'var(--fs-sm)', padding: '4px 6px', borderRadius: 8, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)' }}
            >
              <option value="between">Entre</option>
              <option value="lte">≤</option>
              <option value="gte">≥</option>
            </select>
            {durationCustomMode !== 'lte' && (
              <input
                type="number" min={0} placeholder="min"
                value={durationCustomMin}
                onChange={e => setDurationCustomMin(e.target.value)}
                style={{ width: 56, fontSize: 'var(--fs-sm)', padding: '4px 8px', borderRadius: 8, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', color: 'var(--text-primary)' }}
              />
            )}
            {durationCustomMode === 'between' && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>—</span>}
            {durationCustomMode !== 'gte' && (
              <input
                type="number" min={0} placeholder="max"
                value={durationCustomMax}
                onChange={e => setDurationCustomMax(e.target.value)}
                style={{ width: 56, fontSize: 'var(--fs-sm)', padding: '4px 8px', borderRadius: 8, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', color: 'var(--text-primary)' }}
              />
            )}
            <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>min</span>
          </div>
        )}
      </FilterGroup>

      {availableTags.length > 0 && (
        <FilterGroup title="Étiquettes">
          {availableTags.map(tag => (
            <button
              key={tag}
              onClick={() => toggleInSet(activeTags, setActiveTags, tag)}
              style={{
                padding: '4px 12px', borderRadius: 20, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer',
                background: activeTags.has(tag) ? 'var(--crimson-ghost)' : 'var(--bg-card)',
                color: activeTags.has(tag) ? 'var(--crimson-bright)' : 'var(--text-muted)',
                border: `1px solid ${activeTags.has(tag) ? 'var(--crimson-border)' : 'var(--border)'}`,
                transition: 'all 0.15s',
              }}
            >#{tag}</button>
          ))}
        </FilterGroup>
      )}

      </FilterPanel>

      </>}

      {/* Erreur de chargement */}
      {fetchError && (
        <div style={{ padding: '12px 16px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 10, fontSize: 13, color: 'var(--red)', marginBottom: 16 }}>
          ⚠ Erreur : {fetchError}
        </div>
      )}

      {/* Skeleton */}
      {loading && (
        <div className="wod-list">
          {[1, 2, 3].map(i => <div key={i} style={{ height: 140, background: 'var(--bg-card)', borderRadius: 'var(--r-md)', animation: 'pulse 1.5s ease-in-out infinite' }} />)}
        </div>
      )}

      {/* ── Onglet MES WORKOUTS ── */}
      {!loading && tab === 'mine' && (
        <>
          {!hasAnything && !fetchError && (
            <div style={{ textAlign: 'center', padding: '80px 0', color: 'var(--text-muted)' }}>
              {/* Composé plutôt qu'un emoji posé au centre : c'est le tout
                  premier écran que voit un compte neuf. */}
              <img src="/logo.svg" alt="" width={56} height={56} style={{ opacity: 0.22, marginBottom: 18 }} />
              <div className="display r-h2" style={{ color: 'var(--text-primary)', marginBottom: 8 }}>Rien à l&apos;entraînement</div>
              <div style={{ fontSize: 'var(--fs-body)', marginBottom: 26, maxWidth: 380, marginLeft: 'auto', marginRight: 'auto' }}>
                Le générateur compose une séance à partir de tes contraintes — durée, matériel, niveau.
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                <Link href="/generator">
                  {/* .btn .btn-md pour la géométrie, fond terracotta conservé :
                      .btn-primary est or, et la charte interdit l'or sur une action. */}
                  <button className="btn btn-md" style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}>
                    <Zap size={14} /> Générer
                  </button>
                </Link>
                {estAdmin && (<button
                  onClick={handleClaimWorkouts}
                  disabled={claiming}
                  className="btn btn-md btn-ghost"
                >
                  {claiming ? '…' : '↩ Récupérer mes anciennes séances'}
                </button>)}
              </div>
            </div>
          )}

          {hasAnything && myWorkoutsFiltered.length === 0 && savedWorkoutsFiltered.length === 0 && (
            <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
              <div className="display t-lg" style={{ color: 'var(--text-primary)', marginBottom: 4 }}>Aucun résultat</div>
              <div className="t-body">Aucune séance ne correspond à ta recherche ou à ce filtre</div>
            </div>
          )}

          {/* Section Favoris */}
          {favorites.length > 0 && (
            <div style={{ marginBottom: 32 }}>
              <div
                onClick={() => setFavoritesOpen(o => !o)}
                style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: favoritesOpen ? 12 : 0, marginTop: 4, cursor: 'pointer', userSelect: 'none' }}
              >
                <span style={{ color: 'var(--gold)', display: 'flex' }}><Star size={13} fill="var(--gold)" /></span>
                <span className="t-micro">Favoris</span>
                <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{favorites.length}</span>
                <span style={{ marginLeft: 'auto', color: 'var(--text-dim)', display: 'flex' }}>{favoritesOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</span>
              </div>
              {favoritesOpen && (
                <div className="wod-list">
                  {favorites.map(w => (
                    <WorkoutCard
                      key={w.id}
                      w={w}
                      context={myWorkouts.find(x => x.id === w.id) ? 'mine' : 'saved'}
                      onShare={myWorkouts.find(x => x.id === w.id) ? () => setSharingWorkout(w) : undefined}
                      onDelete={myWorkouts.find(x => x.id === w.id) ? () => setMyWorkouts(prev => prev.filter(x => x.id !== w.id)) : undefined}
                      onToggleSave={savedWorkouts.find(x => x.id === w.id) ? () => setSavedWorkouts(prev => prev.filter(x => x.id !== w.id)) : undefined}
                      onToggleFavorite={fav => updateFavorite(w.id, fav)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section Récents (non favoris) */}
          {recents.length > 0 && (
            <div style={{ marginBottom: 32 }}>
              <div
                onClick={() => setRecentsOpen(o => !o)}
                style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: recentsOpen ? 12 : 0, marginTop: 4, cursor: 'pointer', userSelect: 'none' }}
              >
                <span style={{ color: 'var(--text-dim)', display: 'flex' }}><Clock size={13} /></span>
                <span className="t-micro">Récents</span>
                <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{recents.length}</span>
                <span style={{ marginLeft: 'auto', color: 'var(--text-dim)', display: 'flex' }}>{recentsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</span>
              </div>
              {recentsOpen && <div className="wod-list">
                {recents.map(w => (
                  <WorkoutCard
                    key={w.id}
                    w={w}
                    context={myWorkouts.find(x => x.id === w.id) ? 'mine' : 'saved'}
                    onShare={myWorkouts.find(x => x.id === w.id) ? () => setSharingWorkout(w) : undefined}
                    onDelete={myWorkouts.find(x => x.id === w.id) ? () => setMyWorkouts(prev => prev.filter(x => x.id !== w.id)) : undefined}
                    onToggleSave={savedWorkouts.find(x => x.id === w.id) ? () => setSavedWorkouts(prev => prev.filter(x => x.id !== w.id)) : undefined}
                    onToggleFavorite={fav => updateFavorite(w.id, fav)}
                  />
                ))}
              </div>}
            </div>
          )}

          {myWorkoutsFiltered.length > 0 && (
            <div style={{ marginBottom: 32 }}>
              <SectionLabel icon={<Zap size={13} />} label="Mes créations" count={myWorkoutsFiltered.length} />
              <div className="wod-list">
                {myWorkoutsFiltered.map(w => (
                  <WorkoutCard
                    key={w.id}
                    w={w}
                    context="mine"
                    onShare={() => setSharingWorkout(w)}
                    onDelete={() => setMyWorkouts(prev => prev.filter(x => x.id !== w.id))}
                    onToggleFavorite={fav => updateFavorite(w.id, fav)}
                  />
                ))}
              </div>
            </div>
          )}

          {savedWorkoutsFiltered.length > 0 && (
            <div>
              <SectionLabel icon={<Layers size={13} />} label="Sauvegardés" count={savedWorkoutsFiltered.length} />
              <div className="wod-list">
                {savedWorkoutsFiltered.map(w => (
                  <WorkoutCard
                    key={w.id}
                    w={w}
                    context="saved"
                    onToggleSave={() => setSavedWorkouts(prev => prev.filter(x => x.id !== w.id))}
                    onToggleFavorite={fav => updateFavorite(w.id, fav)}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ── Onglet COMMUNAUTÉ ── */}
      {!loading && tab === 'community' && (
        <>
          {communityWorkoutsFiltered.length === 0 && (
            <div style={{ textAlign: 'center', padding: '80px 0', color: 'var(--text-muted)' }}>
              {/* Composé plutôt qu'un emoji posé au centre, comme l'état vide
                  d'accueil : un 👥 système ne suit ni la palette ni la police. */}
              <img src="/logo.svg" alt="" width={48} height={48} style={{ opacity: 0.22, marginBottom: 14 }} />
              <div className="display t-lg" style={{ color: 'var(--text-primary)', marginBottom: 6 }}>Aucune séance</div>
              <div style={{ fontSize: 13 }}>
                {communityWorkouts.length === 0 ? 'Les séances de tes coéquipiers apparaîtront ici' : 'Aucun résultat pour ce filtre'}
              </div>
            </div>
          )}
          {communityWorkoutsFiltered.length > 0 && (
            <div className="wod-list">
              {communityWorkoutsFiltered.map(w => (
                <WorkoutCard
                  key={w.id}
                  w={w}
                  context="community"
                  onToggleSave={saved => {
                    setCommunityWorkouts(prev => prev.map(x => x.id === w.id ? { ...x, isSaved: saved } : x))
                    if (saved) toast('Séance sauvegardée')
                  }}
                  onShare={() => setSharingWorkout(w)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {!loading && tab === 'coach' && (
        <>
          {assignments.length === 0 && (
            <div style={{ textAlign: 'center', padding: '80px 0', color: 'var(--text-muted)' }}>
              {/* Composé plutôt qu'un emoji posé au centre, comme l'état vide
                  d'accueil : un ⭐ système ne suit ni la palette ni la police. */}
              <img src="/logo.svg" alt="" width={48} height={48} style={{ opacity: 0.22, marginBottom: 14 }} />
              <div className="display t-lg" style={{ color: 'var(--text-primary)', marginBottom: 6 }}>Aucun WOD assigné</div>
              <div className="t-body">Les séances que ton coach t&apos;assigne apparaîtront ici</div>
            </div>
          )}
          {assignments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {assignments.map(a => (
                <div key={a.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
                    {a.done ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: 'var(--green, #6a9)', padding: '2px 10px', border: '1px solid rgba(120,180,140,0.35)', borderRadius: 20 }}>
                        <CheckCircle2 size={12} /> Fait
                      </span>
                    ) : (
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gold)', padding: '2px 10px', border: '1px solid var(--gold-border)', borderRadius: 20 }}>À faire</span>
                    )}
                    {a.scheduledFor && (
                      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>
                        Prévu le {new Date(a.scheduledFor).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}
                      </span>
                    )}
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>
                      — assigné par {a.assignedBy.firstName || a.assignedBy.email.split('@')[0]}
                    </span>
                  </div>
                  {a.note && (
                    <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', fontStyle: 'italic', marginBottom: 8, paddingLeft: 2 }}>
                      « {a.note} »
                    </div>
                  )}
                  <WorkoutCard w={a.workout} context="community" />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Modale recommandation */}
      {sharingWorkout && <ShareModal workout={sharingWorkout} onClose={() => setSharingWorkout(null)} />}

      <style>{`@keyframes pulse { 0%,100%{opacity:.4} 50%{opacity:.8} }`}</style>
    </>
  )
}
