'use client'
import TypeIcon from '@/components/TypeIcon'
import { sizedImage, sizedImageSrcSet } from '@/lib/image'
import { RichEditor, LibraryPicker } from './lazy'
import DifficultyImageTint, { DIFFICULTY_TINT_IMG_FILTER } from '@/components/DifficultyImageTint'
import {
  BIO_TYPES, BIO_TYPE_COLORS, BIO_TYPE_ICONS,
  COMPLEXITY_COLORS, EQUIPMENT_ICONS, FAILURE_REPS,
} from '@/lib/types'
import { estimateWorkoutMinutes, type DurationMovement } from '@/lib/duration'
import { BLOCK_ROLES, BLOCK_ROLE_LABEL, inferRole, roleOf } from '@/lib/block-role'
import { useState, useRef } from 'react'
import {
  RefreshCw, Search, X, Save, Undo2, Minus, Plus,
  AlignLeft, Trash2, ChevronDown, ChevronUp, CalendarPlus, GripVertical,
  UserPlus, Check, Repeat, ChevronsDown,
} from 'lucide-react'
import UserSearchPicker, { type FoundUser } from '@/components/UserSearchPicker'

// ─── Types ────────────────────────────────────────────────────────────────────
export interface Movement {
  id: string; name: string; bioType: string; complexity: string
  equipment?: string | null; description?: string | null; videoUrl?: string | null
}
export interface WorkoutMovement {
  id: string; movementId: string; order: number
  sets?: number | null; reps?: string | null; rest?: number | null; duration?: number | null; movement: Movement
  blockId?: string | null
}
export interface WorkoutBlock {
  id: string; order: number; bioType?: string | null; instructions?: string | null; restAfter?: number | null; superset?: boolean; dropset?: boolean
  role?: string | null; section?: string | null
}
export interface Workout {
  id: string; name: string; createdAt: string
  duration?: number | null
  notes?: string | null; description?: string | null; imageUrl?: string | null; imagePosition?: string | null
  blockRest?: number | null
  tags?: string | null
  public?: boolean
  difficultyOverride?: string | null
  userId?: string | null
  user?: { id: string; email: string; firstName?: string | null; lastName?: string | null; hasAvatar?: boolean } | null
  _count?: { savedBy: number }
  movements: WorkoutMovement[]
  blocks: WorkoutBlock[]
}
export interface EditState { movementId: string; movement: Movement; sets: number; reps: string; duration: number | null; rest: number | null }

// Adapte un WorkoutMovement (forme base/API) vers l'entrée attendue par
// lib/duration.ts — réutilisé partout où une durée de séance est estimée.
export function toDurationMovement(wm: WorkoutMovement): DurationMovement {
  return {
    sets: wm.sets, reps: wm.reps, duration: wm.duration, rest: wm.rest,
    blockId: wm.blockId, order: wm.order, bioType: wm.movement.bioType,
  }
}

// ─── Image zone (view) ────────────────────────────────────────────────────────
export function WorkoutImage({ src, position, difficulty, carre }: { src: string; position?: string | null; difficulty?: string | null; carre?: boolean }) {
  // `carre` : vignette à côté du titre ou au-dessus des actions, sur grand
  // écran — le bandeau pleine largeur y tombait sous les blocs, hors de vue.
  if (carre) {
    return (
      <div style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 'var(--r-md)', overflow: 'hidden', background: 'var(--bg-elevated)', boxShadow: 'var(--card-lift-sm)' }}>
        <img src={sizedImage(src, { width: 480, height: 480 }) ?? src} srcSet={sizedImageSrcSet(src, { width: 480, height: 480 })} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: position || '50% 50%', display: 'block', filter: difficulty ? DIFFICULTY_TINT_IMG_FILTER : undefined }} />
        <DifficultyImageTint difficulty={difficulty ?? null} />
      </div>
    )
  }
  return (
    <div className="wd-cover-band" style={{ position: 'relative', marginBottom: 22, borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)' }}>
      {/* Bandeau : large mais borné à 320 px de haut — inutile d'y servir
          l'original de 3,2 Mo (voir lib/image.ts). */}
      <img src={sizedImage(src, { width: 1000, height: 640 }) ?? src} srcSet={sizedImageSrcSet(src, { width: 1000, height: 640 })} alt="" style={{ width: '100%', maxHeight: 320, objectFit: 'cover', objectPosition: position || '50% 50%', display: 'block', filter: difficulty ? DIFFICULTY_TINT_IMG_FILTER : undefined }} />
      <DifficultyImageTint difficulty={difficulty ?? null} />
    </div>
  )
}

// ─── Image zone (edit) ────────────────────────────────────────────────────────
// Photo renseignée par URL : pas d'upload de fichier, pas de stockage a gerer.
export function ImageEditZone({ url, position, onUrlChange, onPositionChange }: {
  url: string | null | undefined
  position: string | null | undefined
  onUrlChange: (u: string | null) => void
  onPositionChange: (p: string | null) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState(url || '')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const objectPosition = position || '50% 50%'

  const toDirectImageUrl = (raw: string) => {
    const driveMatch = raw.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([\w-]+)/)
    if (driveMatch) return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`
    return raw
  }

  const applyUrl = () => {
    const trimmed = toDirectImageUrl(draft.trim())
    if (!trimmed) { onUrlChange(null); setError(''); return }
    try {
      const u = new URL(trimmed)
      if (!['http:', 'https:'].includes(u.protocol)) throw new Error('protocole non supporté')
      onUrlChange(trimmed)
      setError('')
    } catch {
      setError('URL invalide')
    }
  }

  const updatePositionFromEvent = (clientX: number, clientY: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100))
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100))
    onPositionChange(`${x.toFixed(0)}% ${y.toFixed(0)}%`)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    updatePositionFromEvent(e.clientX, e.clientY)
  }
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    updatePositionFromEvent(e.clientX, e.clientY)
  }
  const handlePointerUp = () => setDragging(false)

  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-muted)', display: 'block', marginBottom: 6, fontWeight: 600, letterSpacing: 0.4 }}>
        PHOTO DU WORKOUT (URL)
      </label>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyUrl() } }}
          placeholder="https://..."
          style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', fontSize: 13 }}
        />
        <button onClick={applyUrl}
          style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: 'var(--gold)', color: '#111', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
          Appliquer
        </button>
        {url && (
          <button onClick={() => { setDraft(''); setError(''); onUrlChange(null) }}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'none', color: '#b91c1c', cursor: 'pointer' }}>
            <Trash2 size={14} />
          </button>
        )}
      </div>
      {error && <div style={{ fontSize: 'var(--fs-micro)', color: '#b91c1c', marginTop: 4 }}>{error}</div>}
      {url && (
        <>
          <div
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{ position: 'relative', marginTop: 8, borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border)', cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' }}>
            {/* Même maxHeight que WorkoutImage (fiche figée) : sans ça, le cadre de
                repositionnement recadre différemment de l'affichage final, et
                l'ajustement ne se voit correctement qu'après sauvegarde. */}
            <img src={url} alt="" draggable={false}
              onError={() => setError("Impossible de charger cette image — vérifie l'URL")}
              onLoad={() => setError('')}
              style={{ width: '100%', maxHeight: 320, objectFit: 'cover', objectPosition, display: 'block', pointerEvents: 'none' }} />
            {position && (
              <button onPointerDown={e => e.stopPropagation()} onClick={() => onPositionChange(null)}
                style={{ position: 'absolute', bottom: 8, right: 8, padding: '5px 10px', background: 'rgba(255,255,255,0.9)', border: 'none', borderRadius: 7, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer', color: '#111', backdropFilter: 'blur(4px)' }}>
                Recentrer
              </button>
            )}
          </div>
          <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', marginTop: 6 }}>
            Glisse dans le cadre pour repositionner l&apos;image
          </div>
        </>
      )}
    </div>
  )
}

// ─── View Row ─────────────────────────────────────────────────────────────────
export interface LastPerf { last: { weight: number | null; reps: number | null } | null; lastAt?: Date | string | null; bestWeight: number | null }

export function MovementRowView({ wm, index, onMovementClick, lastPerf }: { wm: WorkoutMovement; index: number; onMovementClick: (id: string) => void; lastPerf?: LastPerf }) {
  const m = wm.movement
  const hasSetsReps = wm.sets || wm.reps || wm.duration != null
  const lp = lastPerf?.last
  const hasLast = !!lp && (lp.weight != null || lp.reps != null)
  // « jamais travaillé » n'est affiché que si le serveur a bien répondu pour ce
  // mouvement : sans cette distinction, un chargement en cours ressemblerait à
  // une absence d'historique.
  const jours = lastPerf?.lastAt
    ? Math.floor((Date.now() - new Date(lastPerf.lastAt).getTime()) / 86_400_000)
    : null
  const depuis = jours == null
    ? (lastPerf && !hasLast ? 'jamais travaillé' : null)
    : jours === 0 ? "aujourd'hui"
    : jours === 1 ? 'hier'
    : jours < 31 ? `il y a ${jours} j`
    : `il y a ${Math.round(jours / 30)} mois`
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 26, height: 26, borderRadius: 7, background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'var(--fs-micro)', fontWeight: 800, color: 'var(--text-dim)', flexShrink: 0 }}>{index + 1}</div>
      <div
        onClick={() => onMovementClick(m.id)}
        style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, cursor: 'pointer' }}
      >
        <div style={{ width: 36, height: 36, borderRadius: 10, background: `${BIO_TYPE_COLORS[m.bioType] || '#000'}12`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}><TypeIcon type={m.bioType} fallback={BIO_TYPE_ICONS[m.bioType] || '⚡'} /></div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 'var(--fs-body)', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>{m.name}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 3, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 'var(--fs-micro)', color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)' }}>{m.bioType}</span>
            <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>·</span>
            <span style={{ fontSize: 'var(--fs-micro)', padding: '1px 7px', borderRadius: 20, background: `${COMPLEXITY_COLORS[m.complexity] || '#000'}12`, color: COMPLEXITY_COLORS[m.complexity] || 'var(--text-muted)' }}>{m.complexity}</span>
            {m.equipment && (
              <>
                <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>·</span>
                <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{EQUIPMENT_ICONS[m.equipment] || '🔧'} {m.equipment}</span>
              </>
            )}
            {hasSetsReps && (
              <>
                <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>·</span>
                <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: wm.duration != null ? 'var(--blue)' : 'var(--text-primary)', background: 'var(--bg-elevated)', border: `1px solid ${wm.duration != null ? 'rgba(99,179,237,0.3)' : 'var(--border)'}`, borderRadius: 6, padding: '1px 8px' }}>
                  {wm.sets ?? '—'} × {wm.duration != null ? `${wm.duration}s` : (wm.reps ?? '—')}
                </span>
                {wm.rest != null && (
                  <>
                    <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>·</span>
                    <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-muted)' }}>⏱ {fmtSec(wm.rest)} repos entre chaque série</span>
                  </>
                )}
              </>
            )}
          </div>
          {/* Depuis quand, et pas seulement combien : un mouvement laissé de côté
              depuis sept mois ne se charge pas comme un mouvement fait la semaine
              dernière. Et quand la réponse est « jamais », c’est encore une
              information — la seule de cette ligne qui apprenne quelque chose. */}
          {(hasLast || depuis) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5, fontSize: 'var(--fs-micro)', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
              {hasLast ? (
                <>
                  <span style={{ opacity: 0.7 }}>↩</span>
                  <span style={{ fontWeight: 600 }}>Dernière fois&nbsp;:</span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>
                    {lp!.weight != null ? `${lp!.weight} kg` : ''}{lp!.weight != null && lp!.reps != null ? ' × ' : ''}{lp!.reps != null ? `${lp!.reps} reps` : ''}
                  </span>
                  {depuis && <span style={{ color: 'var(--text-dim)' }}>· {depuis}</span>}
                </>
              ) : (
                <span style={{ color: 'var(--text-dim)' }}>jamais travaillé</span>
              )}
            </div>
          )}
        </div>
      </div>
      {m.videoUrl && <span style={{ fontSize: 14, color: 'var(--text-dim)', flexShrink: 0 }}>▶</span>}
    </div>
  )
}

// ─── Edit Row ─────────────────────────────────────────────────────────────────
export function MovementRowEdit({ es, original, index, displayNumber, allMovementIds, onUpdate, onRevert, onMovementClick, onRemove, onDragStart, onDragOver, onDrop, onDragEnd, isDragging, supersetRole = 'none', regime = 'superset', onMonter, onDescendre }: {
  // Flèches monter/descendre : le seul réordonnancement qui marche au doigt
  // (le glisser HTML5 n'existe pas sur écran tactile). Absentes = bout de liste.
  onMonter?: () => void; onDescendre?: () => void
  es: EditState; original: WorkoutMovement; index: number; displayNumber: number; allMovementIds: string[]
  onUpdate: (idx: number, patch: Partial<EditState>) => void; onRevert: (idx: number) => void
  onMovementClick: (id: string) => void; onRemove: () => void
  onDragStart: () => void; onDragOver: () => void; onDrop: () => void; onDragEnd: () => void
  isDragging: boolean
  // 'none' : mouvement hors superset. 'linked' : dans un bloc superset mais pas le
  // dernier — s'enchaîne sans repos, le champ est donc verrouillé à 0. 'last' :
  // dernier du bloc — son repos sépare la fin d'un tour du début du suivant.
  supersetRole?: 'none' | 'linked' | 'last'
  // Le régime du bloc ne change RIEN à la mécanique de la ligne — mêmes séries
  // partout, repos 0 sauf sur le dernier — seulement les mots. Dire « tour »
  // à quelqu'un qui descend des paliers lui fait chercher un tour qui n'existe pas.
  regime?: 'superset' | 'dropset'
}) {
  const [showPicker, setShowPicker] = useState(false)
  const m = es.movement
  const isDirtyMovement = es.movementId !== original.movementId
  const isDirtySets = es.sets !== (original.sets ?? 2)
  const isDirtyReps = es.reps !== (original.reps ?? '10')
  const isDirtyDuration = es.duration !== (original.duration ?? null)
  const isDirtyRest = es.rest !== (original.rest ?? null)
  const isDirty = isDirtyMovement || isDirtySets || isDirtyReps || isDirtyDuration || isDirtyRest

  return (
    <>
      <div
        draggable
        onDragStart={onDragStart}
        onDragOver={e => { e.preventDefault(); onDragOver() }}
        onDrop={e => { e.preventDefault(); onDrop() }}
        onDragEnd={onDragEnd}
        style={{ background: isDirty ? 'var(--dirty)' : 'var(--bg-card)', border: `1px solid ${isDirty ? 'var(--dirty-border)' : 'var(--border)'}`, borderRadius: 12, padding: '12px 14px', transition: 'all 0.2s', opacity: isDragging ? 0.4 : 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
            <div className="wd-grip" style={{ display: 'flex', alignItems: 'center', color: 'var(--text-dim)', cursor: 'grab' }} title="Glisser pour réordonner">
              <GripVertical size={14} />
            </div>
            <span style={{ display: 'flex', flexDirection: 'column' }}>
              <button type="button" onClick={onMonter} disabled={!onMonter} title="Monter" aria-label={`Monter ${m.name}`}
                style={{ background: 'none', border: 'none', width: 28, height: 22, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: onMonter ? 'pointer' : 'default', color: 'var(--text-dim)', opacity: onMonter ? 1 : 0.25 }}>
                <ChevronUp size={15} />
              </button>
              <button type="button" onClick={onDescendre} disabled={!onDescendre} title="Descendre" aria-label={`Descendre ${m.name}`}
                style={{ background: 'none', border: 'none', width: 28, height: 22, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: onDescendre ? 'pointer' : 'default', color: 'var(--text-dim)', opacity: onDescendre ? 1 : 0.25 }}>
                <ChevronDown size={15} />
              </button>
            </span>
          </div>
          <div style={{ width: 26, height: 26, borderRadius: 7, background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'var(--fs-micro)', fontWeight: 800, color: 'var(--text-dim)', flexShrink: 0 }}>{displayNumber}</div>
          <div
            onClick={() => onMovementClick(m.id)}
            style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, cursor: 'pointer' }}
          >
            <div style={{ width: 36, height: 36, borderRadius: 10, background: `${BIO_TYPE_COLORS[m.bioType] || '#000'}12`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}><TypeIcon type={m.bioType} fallback={BIO_TYPE_ICONS[m.bioType] || '⚡'} /></div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>{m.name}</span>
                {isDirtyMovement && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--dirty)', color: 'var(--dirty-text)', fontWeight: 600, flexShrink: 0 }}>modifié</span>}
              </div>
              {isDirtyMovement
                ? <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', marginTop: 1 }}><span style={{ textDecoration: 'line-through', marginRight: 4 }}>{original.movement.name}</span><span style={{ color: 'var(--dirty-text)' }}>→ {m.name}</span></div>
                : <div style={{ fontSize: 'var(--fs-micro)', color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)', marginTop: 1 }}>{m.bioType}</div>
              }
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5, flexShrink: 0, alignItems: 'center' }}>
            {isDirty && (
              <button onClick={() => onRevert(index)} title="Rétablir"
                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', background: 'none', border: '1px solid var(--dirty-border)', borderRadius: 7, color: 'var(--dirty-text)', fontSize: 'var(--fs-micro)', cursor: 'pointer' }}>
                <Undo2 size={11} /> Rétablir
              </button>
            )}
            <button onClick={() => setShowPicker(true)}
              title="Remplacer ce mouvement (choisir ou tirer au hasard, avec filtres)"
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 7, color: 'var(--text-muted)', fontSize: 'var(--fs-micro)', cursor: 'pointer' }}>
              <Search size={11} /> Remplacer
            </button>
            <button onClick={onRemove} title="Supprimer ce mouvement"
              style={{ display: 'flex', alignItems: 'center', padding: '4px 6px', background: 'none', border: '1px solid var(--border)', borderRadius: 7, color: 'var(--text-dim)', fontSize: 'var(--fs-micro)', cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.color = 'var(--red)'; e.currentTarget.style.borderColor = 'var(--red)' }}
              onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-dim)'; e.currentTarget.style.borderColor = 'var(--border)' }}
            >
              <Trash2 size={11} />
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
            <span
              title={supersetRole !== 'none' ? 'Superset : même nombre de séries pour tout le bloc' : undefined}
              style={{ fontSize: 'var(--fs-micro)', color: isDirtySets ? 'var(--dirty-text)' : 'var(--text-muted)', width: 46, flexShrink: 0, fontWeight: isDirtySets ? 600 : 400 }}
            >
              Séries{supersetRole !== 'none' ? ' ⚡' : ''}
            </span>
            <Stepper value={es.sets} min={1} max={10} onChange={v => onUpdate(index, { sets: v })} highlight={isDirtySets} />
          </div>
          <span style={{ fontSize: 14, color: 'var(--text-dim)', fontWeight: 700 }}>×</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
            <button
              onClick={() => onUpdate(index, es.duration != null ? { duration: null } : { duration: 45, reps: '' })}
              style={{ fontSize: 10, padding: '2px 7px', borderRadius: 20, background: es.duration != null ? 'rgba(99,179,237,0.12)' : 'var(--bg-elevated)', border: `1px solid ${(es.duration != null ? isDirtyDuration : isDirtyReps) ? 'var(--dirty-border)' : (es.duration != null ? 'rgba(99,179,237,0.4)' : 'var(--border)')}`, color: es.duration != null ? 'var(--blue)' : 'var(--text-muted)', cursor: 'pointer', fontWeight: 600, flexShrink: 0 }}
            >
              {es.duration != null ? '⏱ Durée' : '🔢 Reps'}
            </button>
            {es.duration != null ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="number" min={5} max={600} value={es.duration ?? 45}
                    onChange={e => onUpdate(index, { duration: Number(e.target.value) })}
                    style={{ width: 60, background: isDirtyDuration ? 'var(--dirty)' : 'var(--bg-elevated)', border: `1px solid ${isDirtyDuration ? 'var(--dirty-border)' : 'rgba(99,179,237,0.4)'}`, borderRadius: 8, padding: '5px 8px', color: isDirtyDuration ? 'var(--dirty-text)' : 'var(--blue)', fontSize: 'var(--fs-body)', fontWeight: 700, outline: 'none', textAlign: 'center' }}
                  />
                  <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--blue)', fontWeight: 600 }}>s</span>
                </div>
                <div style={{ display: 'flex', gap: 3 }}>
                  {[15, 20, 30, 45, 60, 90, 120].map(s => (
                    <button key={s} onClick={() => onUpdate(index, { duration: s })}
                      style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: es.duration === s ? 'rgba(99,179,237,0.2)' : 'var(--bg-elevated)', border: `1px solid ${es.duration === s ? 'rgba(99,179,237,0.5)' : 'var(--border)'}`, color: es.duration === s ? 'var(--blue)' : 'var(--text-dim)', cursor: 'pointer' }}>
                      {s}s
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input value={es.reps} onChange={e => onUpdate(index, { reps: e.target.value })}
                  style={{ width: 80, background: isDirtyReps ? 'var(--dirty)' : 'var(--bg-elevated)', border: `1px solid ${isDirtyReps ? 'var(--dirty-border)' : 'var(--border)'}`, borderRadius: 8, padding: '5px 10px', color: isDirtyReps ? 'var(--dirty-text)' : 'var(--text-primary)', fontSize: 'var(--fs-body)', fontWeight: 700, outline: 'none', textAlign: 'center', transition: 'all 0.2s' }} />
                <button type="button" onClick={() => onUpdate(index, { reps: es.reps === FAILURE_REPS ? '10' : FAILURE_REPS })}
                  title="Séries jusqu'à l'échec"
                  style={{ fontSize: 10, padding: '5px 8px', borderRadius: 20, cursor: 'pointer', fontWeight: 700, border: `1px solid ${es.reps === FAILURE_REPS ? 'var(--red)' : 'var(--border)'}`, background: es.reps === FAILURE_REPS ? 'rgba(239,68,68,0.12)' : 'var(--bg-elevated)', color: es.reps === FAILURE_REPS ? 'var(--red)' : 'var(--text-dim)' }}>
                  🔥 Échec
                </button>
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <span style={{ fontSize: 'var(--fs-micro)', color: isDirtyRest ? 'var(--dirty-text)' : 'var(--text-muted)', width: 46, flexShrink: 0, fontWeight: isDirtyRest ? 600 : 400 }}>Repos</span>
          {supersetRole === 'linked' ? (
            <span title={regime === 'dropset'
              ? "Dropset : les paliers s'enchaînent sans repos — seul le dernier en a un, avant la descente suivante."
              : "Superset : les mouvements s'enchaînent sans repos — seul le dernier du bloc en a un, avant le tour suivant."}
              style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', fontStyle: 'italic' }}>
              {regime === 'dropset' ? '0s — palier enchaîné' : '0s — enchaîné (superset)'}
            </span>
          ) : (
            <>
              <input
                type="number" min={0} max={600} step={5}
                value={es.rest ?? ''}
                placeholder="0"
                onChange={e => onUpdate(index, { rest: e.target.value === '' ? null : Number(e.target.value) })}
                style={{ width: 56, background: isDirtyRest ? 'var(--dirty)' : 'var(--bg-elevated)', border: `1px solid ${isDirtyRest ? 'var(--dirty-border)' : 'var(--border)'}`, borderRadius: 8, padding: '4px 8px', color: isDirtyRest ? 'var(--dirty-text)' : 'var(--text-primary)', fontSize: 13, fontWeight: 700, outline: 'none', textAlign: 'center' }}
              />
              <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }} title={supersetRole === 'last' ? (regime === 'dropset' ? 'Repos entre la fin de cette descente et le début de la suivante' : 'Repos entre la fin de ce tour et le début du suivant') : undefined}>
                {supersetRole === 'last'
                  ? (regime === 'dropset' ? 'sec avant la descente suivante' : 'sec avant le tour suivant')
                  : 'sec entre séries'}
              </span>
              <div style={{ display: 'flex', gap: 3 }}>
                {[15, 30, 45, 60, 90, 120].map(s => (
                  <button key={s} onClick={() => onUpdate(index, { rest: s })}
                    style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: es.rest === s ? 'var(--dirty)' : 'var(--bg-elevated)', border: `1px solid ${es.rest === s ? 'var(--dirty-border)' : 'var(--border)'}`, color: es.rest === s ? 'var(--dirty-text)' : 'var(--text-dim)', cursor: 'pointer' }}>
                    {s}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      {showPicker && (
        <LibraryPicker
          currentName={m.name}
          currentId={m.id}
          excludeIds={allMovementIds}
          onPick={newM => { setShowPicker(false); onUpdate(index, { movementId: newM.id, movement: newM }) }}
          onClose={() => setShowPicker(false)}
        />
      )}
    </>
  )
}

// ─── Rail de bloc (vue lecture) ───────────────────────────────────────────────
//
// Trois modes, trois formes — et la forme dit la seule chose qui distingue
// réellement les trois : OÙ SE TROUVE LE REPOS.
//
//   classique — rail interrompu : le blanc entre les segments EST le repos
//   superset  — rail continu qui se referme : on enchaîne, et on revient
//   dropset   — rail continu en escalier : on enchaîne, et on ne revient pas
//
// Le rail est en `--text-dim`, et c'est délibéré sur deux points.
//
// Pas de teinte de marque : terracotta est l'action, l'or la marque, la mousse
// l'accompli. En prendre une pour étiqueter une structure, c'est la vider de son
// sens partout ailleurs. La forme suffit à distinguer les trois modes.
//
// Pas la couleur du `bioType` du bloc non plus — c'était l'idée de départ, elle
// ne tient pas : `WorkoutBlock.bioType` n'est pas un type biomécanique, c'est le
// TITRE LIBRE du bloc (« CONDITIONNEMENT 1 », « HEAVY LIFT »…, cf. le champ de
// BlockHeaderEdit). La correspondance avec BIO_TYPE_COLORS échoue donc presque
// toujours, et quand elle réussit par hasard le rail change de couleur sans
// raison lisible. Une seule encre, prévisible.
//
// `--text-dim` et non `--text-muted` : un trait de structure dessiné dans une
// encre de TEXTE se lit comme une barre noire, surtout en thème clair où
// --text-muted vaut #55503f.
//
// Le rail classique est volontairement un filet de `--border` : 56 blocs sur 72
// sont classiques, et de l'encre pleine sur le cas par défaut ferait le mur que
// la charte proscrit. L'encre suit l'information.
export type ModeBloc = 'classique' | 'superset' | 'dropset'

// La densité EST le mécanisme : serré = on enchaîne, aéré = on se repose.
// C'est le seul signal qui ne coûte aucune encre — il se joue dans le vide qui
// sépare déjà les cartouches.
const ECART_AERE = 14   // classique : le blanc entre les cartouches est le repos
const ECART_SERRE = 3   // enchaîné : les cartouches se touchent presque
const MARCHE = 11       // dropset : décalage d'un palier au suivant

// Trois habillages possibles pour les deux régimes enchaînés. Le choix n'est pas
// cosmétique : terracotta est l'action, l'or la marque, la mousse l'accompli — en
// prendre une pour étiqueter une structure la vide de son sens partout ailleurs.
// D'où « surface », qui distingue par le FOND et n'emprunte aucune teinte.
// Une troisième piste a été essayée et écartée : distinguer les deux régimes par
// le RELIEF (plateau plus sombre pour l'un, plus clair pour l'autre, sans aucune
// teinte). Elle tient en thème sombre et s'effondre en clair, où le plateau
// sombre tombe exactement sur la couleur du fond de page et disparaît. Il aurait
// fallu deux jeux de valeurs par thème pour un gain que `neutre` obtient déjà.
export type VarianteRail = 'neutre' | 'couleur'

interface Habillage { fond: string; bord: string; lisere: string; encre: string }

const HABILLAGE: Record<VarianteRail, Record<'superset' | 'dropset', Habillage>> = {
  // NEUTRE (en service) : un plateau, un liseré d'encre de structure.
  neutre: {
    superset: { fond: 'var(--bg-elevated)', bord: 'var(--border-plus)', lisere: 'var(--text-dim)', encre: 'var(--text-dim)' },
    dropset: { fond: 'var(--bg-elevated)', bord: 'var(--border-plus)', lisere: 'var(--text-dim)', encre: 'var(--text-dim)' },
  },
  // COULEUR : plus immédiatement reconnaissable, et c'est une EXCEPTION À LA
  // CHARTE — l'or cesse de vouloir dire « marque et progression » le jour où il
  // veut aussi dire « superset ». À n'activer qu'en l'écrivant dans AGENTS.md.
  couleur: {
    superset: { fond: 'var(--bg-elevated)', bord: 'var(--gold-border)', lisere: 'var(--gold)', encre: 'var(--gold)' },
    dropset: { fond: 'var(--bg-elevated)', bord: 'var(--crimson-border)', lisere: 'var(--crimson)', encre: 'var(--crimson-bright)' },
  },
}

export function RailBloc({ mode, tours, lignes, variante = 'neutre' }: {
  mode: ModeBloc
  tours?: number
  lignes: React.ReactNode[]
  variante?: VarianteRail
}) {
  // Un seul mouvement : il n'y a rien à enchaîner, aucun régime à signaler.
  if (lignes.length < 2) return <div style={{ display: 'flex', flexDirection: 'column', gap: ECART_AERE }}>{lignes}</div>

  // CLASSIQUE — aéré. Chaque mouvement vit sa vie et se repose entre ses séries :
  // les cartouches respirent, et rien ne les réunit. C'est le cas par défaut, il
  // ne reçoit donc aucun ajout — ni cadre, ni étiquette, ni rail.
  if (mode === 'classique') {
    return <div style={{ display: 'flex', flexDirection: 'column', gap: ECART_AERE }}>{lignes}</div>
  }

  // SUPERSET et DROPSET — serrés et réunis dans un seul cadre, parce que ce sont
  // UNE unité qu'on exécute d'un trait. Le décalage distingue ensuite les deux :
  // le superset revient à la même marche à chaque tour, le dropset descend.
  const dropset = mode === 'dropset'
  const h = HABILLAGE[variante][dropset ? 'dropset' : 'superset']
  return (
    <div style={{
      background: h.fond,
      border: `1px solid ${h.bord}`,
      borderLeft: h.lisere === 'transparent' ? `1px solid ${h.bord}` : `3px solid ${h.lisere}`,
      borderRadius: 'var(--r-md)',
      padding: '8px 8px 6px',
      display: 'flex', flexDirection: 'column', gap: ECART_SERRE,
    }}>
      {lignes.map((ligne, i) => (
        <div key={i} style={{ marginLeft: dropset ? i * MARCHE : 0 }}>{ligne}</div>
      ))}
      <div style={{
        marginTop: 3, marginLeft: dropset ? (lignes.length - 1) * MARCHE : 0,
        display: 'flex', alignItems: 'center', gap: 5,
        color: h.encre, fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.04em',
      }}>
        {dropset
          ? <><ChevronsDown size={13} /> descente · {lignes.length} paliers</>
          : <><Repeat size={12} /> × {tours ?? 3} tours</>}
      </div>
    </div>
  )
}

// ─── Block Header (view) ──────────────────────────────────────────────────────
export function BlockHeaderView({ block, index, movements, collapsed, onToggle, mode = 'classique' }: {
  block: WorkoutBlock; index: number; movements: WorkoutMovement[]
  collapsed: boolean; onToggle: () => void; mode?: ModeBloc
}) {
  const color = block.bioType ? BIO_TYPE_COLORS[block.bioType] : 'var(--text-muted)'
  // Un seul bloc dans le tableau : son propre restAfter n'est jamais compté (il
  // est déjà affiché séparément, comme séparateur avant le bloc suivant).
  const estMin = estimateWorkoutMinutes(movements.map(toDurationMovement), [block])
  return (
    <div style={{ marginTop: index === 0 ? 0 : 10, marginBottom: collapsed ? 0 : 8 }}>
      <div
        onClick={onToggle}
        style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: (!collapsed && block.instructions) ? 8 : 0, cursor: 'pointer', userSelect: 'none' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-dim)', letterSpacing: 1 }}>BLOC {index + 1}</span>
          {block.bioType && (
            <span style={{ fontSize: 18, fontWeight: 800, letterSpacing: -0.2, color }}>
              <TypeIcon type={block.bioType} fallback={BIO_TYPE_ICONS[block.bioType]} /> {block.bioType}
            </span>
          )}
          {/* Étiquette neutre, et non plus la pastille or : l'or est réservé à la
              marque et à la progression, pas à une étiquette de structure. Quand
              le bloc est déplié c'est le rail qui porte le signal ; replié, il
              n'y a plus que cette ligne, d'où le maintien d'un mot. */}
          {mode !== 'classique' && (
            <span style={{ fontSize: 10, padding: '1px 8px', borderRadius: 20, background: 'transparent', color: 'var(--text-dim)', border: '1px solid var(--border-plus)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {mode === 'superset'
                ? <><Repeat size={10} /> Superset</>
                : <><ChevronsDown size={10} /> Dropset</>}
            </span>
          )}
          <BlockRoleTag block={block} />
          {movements.length > 0 && (
            <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{fmtMin(estMin)}</span>
          )}
          <span style={{ color: 'var(--text-dim)', display: 'flex', alignItems: 'center' }}>
            {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </span>
        </div>
        <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
      </div>
      {!collapsed && block.instructions && (
        <div style={{ background: `${color}0d`, border: `1px solid ${color}25`, borderRadius: 8, padding: '8px 12px', marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
            <AlignLeft size={11} color={color} />
            <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color, letterSpacing: 0.4 }}>INSTRUCTIONS</span>
          </div>
          <div
            className="rich-content"
            style={{ fontSize: 'var(--fs-body)', lineHeight: 1.6, color: 'var(--text-muted)' }}
            dangerouslySetInnerHTML={{ __html: block.instructions }}
          />
        </div>
      )}
    </div>
  )
}

// ─── Rôle du bloc (lecture) ───────────────────────────────────────────────────
// Pointillé et « ? » tant que le rôle est seulement déduit du nom : une
// déduction ne se fait pas passer pour un choix.
export function BlockRoleTag({ block }: { block: WorkoutBlock }) {
  const r = roleOf(block)
  return (
    <span
      title={r.confirmed ? 'Rôle du bloc' : 'Rôle déduit du nom du bloc, à confirmer en édition'}
      style={{
        fontSize: 10, padding: '1px 8px', borderRadius: 20, color: 'var(--text-dim)', fontWeight: 700,
        letterSpacing: '0.06em', textTransform: 'uppercase',
        border: `1px ${r.confirmed ? 'solid' : 'dashed'} var(--border-plus)`,
      }}
    >
      {BLOCK_ROLE_LABEL[r.role]}{r.confirmed ? '' : ' ?'}
    </span>
  )
}

// ─── Block Header (edit) ──────────────────────────────────────────────────────
export function BlockHeaderEdit({
  block, index, title, onTitleChange, role, onRoleChange, instructions, onChange, superset, canSuperset, onToggleSuperset,
  dropset = false, canDropset = false, onToggleDropset, isDirty, onRemove,
  onDragStart, onDragOver, onDrop, onDragEnd, isDragging, onMonter, onDescendre,
}: {
  block: WorkoutBlock; index: number
  title: string; onTitleChange: (v: string) => void
  role: string; onRoleChange: (v: string) => void
  instructions: string; onChange: (v: string) => void
  superset: boolean; canSuperset: boolean; onToggleSuperset: () => void
  dropset?: boolean; canDropset?: boolean; onToggleDropset?: () => void
  isDirty: boolean; onRemove: () => void
  // Glisser-déposer pour réordonner les blocs entre eux — seule cette ligne
  // d'en-tête est draggable, pas tout le bloc (pour ne pas gêner le clic sur
  // les mouvements en dessous).
  onDragStart?: () => void; onDragOver?: () => void; onDrop?: () => void; onDragEnd?: () => void
  isDragging?: boolean
  // Monter / descendre : la même chose que le glisser, au doigt. Le glisser
  // HTML5 ne se déclenche pas sur un écran tactile ; sans ces flèches, un bloc
  // ne se réordonnait pas depuis le téléphone. Absentes = premier ou dernier.
  onMonter?: () => void; onDescendre?: () => void
}) {
  const isTitleDirty = title !== (block.bioType ?? '')
  const isRoleDirty = role !== (block.role ?? '')
  return (
    <div style={{ marginTop: index === 0 ? 0 : 14, marginBottom: 8 }}>
      <div
        draggable={!!onDragStart}
        onDragStart={onDragStart}
        onDragOver={e => { e.preventDefault(); onDragOver?.() }}
        onDrop={e => { e.preventDefault(); onDrop?.() }}
        onDragEnd={onDragEnd}
        style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, opacity: isDragging ? 0.4 : 1, transition: 'opacity 0.15s' }}
      >
        {onDragStart && (
          <span style={{ display: 'flex', alignItems: 'center', color: 'var(--text-dim)', cursor: 'grab', flexShrink: 0 }} title="Glisser pour réordonner ce bloc">
            <GripVertical size={14} />
          </span>
        )}
        <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 800, color: 'var(--text-dim)', letterSpacing: 1, flexShrink: 0 }}>BLOC {index + 1}</span>
        <input
          value={title}
          // La casse réelle doit suivre l'affichage : sans ceci, `textTransform:
          // uppercase` montre des majuscules pendant la saisie mais la valeur
          // stockée reste en minuscules, ce qui ressort ailleurs dans l'app.
          onChange={e => onTitleChange(e.target.value.toUpperCase())}
          placeholder="Nom du bloc (ex. ECHAUFFEMENT)"
          style={{
            flex: 1, minWidth: 0, fontSize: 16, fontWeight: 800, letterSpacing: 0.2, textTransform: 'uppercase',
            padding: '6px 12px', borderRadius: 10, outline: 'none',
            background: isTitleDirty ? 'var(--dirty)' : 'var(--bg-elevated)',
            border: `1px solid ${isTitleDirty ? 'var(--dirty-border)' : 'var(--border)'}`,
            color: isTitleDirty ? 'var(--dirty-text)' : 'var(--text-primary)',
          }}
        />
        {isDirty && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--dirty)', color: 'var(--dirty-text)', fontWeight: 600, flexShrink: 0 }}>modifié</span>}
        {/* Deux régimes exclusifs, deux pastilles. Elles restent en terracotta
            parce que ce sont des INTERRUPTEURS — une action, pas une étiquette
            d'état ; l'étiquette, elle, est neutre en vue lecture.
            Les portes diffèrent : un circuit exige plusieurs stations, un
            dropset de charge n'a qu'un seul mouvement et autant de paliers que
            de séries. Fermer le dropset à ≥ 2 rendrait cette forme-là
            inatteignable depuis l'interface. */}
        {canSuperset && (
          <button onClick={onToggleSuperset}
            title={superset ? 'Bloc en superset : enchaîner les mouvements sans repos entre eux' : 'Passer ce bloc en superset'}
            style={{
              flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, padding: '2px 9px', borderRadius: 20, cursor: 'pointer',
              fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
              border: `1px solid ${superset ? 'var(--crimson)' : 'var(--border)'}`,
              background: superset ? 'var(--crimson-ghost)' : 'transparent',
              color: superset ? 'var(--crimson-bright)' : 'var(--text-dim)',
            }}>
            <Repeat size={11} /> Superset
          </button>
        )}
        {canDropset && onToggleDropset && (
          <button onClick={onToggleDropset}
            title={dropset ? 'Bloc en dropset : une descente, paliers enchaînés sans repos' : 'Passer ce bloc en dropset'}
            style={{
              flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, padding: '2px 9px', borderRadius: 20, cursor: 'pointer',
              fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
              border: `1px solid ${dropset ? 'var(--crimson)' : 'var(--border)'}`,
              background: dropset ? 'var(--crimson-ghost)' : 'transparent',
              color: dropset ? 'var(--crimson-bright)' : 'var(--text-dim)',
            }}>
            <ChevronsDown size={11} /> Dropset
          </button>
        )}
        {(onMonter || onDescendre) && (
          <span style={{ display: 'flex', flexShrink: 0 }}>
            <button onClick={onMonter} disabled={!onMonter} title="Monter ce bloc" aria-label={`Monter le bloc ${index + 1}`}
              style={{ background: 'none', border: 'none', padding: '6px 3px', cursor: onMonter ? 'pointer' : 'default', color: 'var(--text-dim)', opacity: onMonter ? 1 : 0.3, display: 'flex' }}>
              <ChevronUp size={15} />
            </button>
            <button onClick={onDescendre} disabled={!onDescendre} title="Descendre ce bloc" aria-label={`Descendre le bloc ${index + 1}`}
              style={{ background: 'none', border: 'none', padding: '6px 3px', cursor: onDescendre ? 'pointer' : 'default', color: 'var(--text-dim)', opacity: onDescendre ? 1 : 0.3, display: 'flex' }}>
              <ChevronDown size={15} />
            </button>
          </span>
        )}
        <button onClick={onRemove} title="Supprimer ce bloc"
          style={{ flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--text-dim)', display: 'flex', alignItems: 'center' }}
          onMouseEnter={e => { e.currentTarget.style.color = 'var(--red)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-dim)' }}
        >
          <Trash2 size={13} />
        </button>
      </div>
      {/* Le rôle sert à proposer des versions courtes de la séance (lib/cuts.ts).
          « Auto » garde la déduction par le nom du bloc, et la montre. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <label htmlFor={`role-${block.id}`} style={{ fontSize: 'var(--fs-micro)', color: isRoleDirty ? 'var(--dirty-text)' : 'var(--text-muted)', fontWeight: 600, letterSpacing: 0.4 }}>RÔLE</label>
        <select
          id={`role-${block.id}`}
          value={role}
          onChange={e => onRoleChange(e.target.value)}
          style={{
            fontSize: 13, fontWeight: 600, padding: '4px 8px', borderRadius: 8, outline: 'none',
            background: isRoleDirty ? 'var(--dirty)' : 'var(--bg-elevated)',
            border: `1px solid ${isRoleDirty ? 'var(--dirty-border)' : 'var(--border)'}`,
            color: isRoleDirty ? 'var(--dirty-text)' : 'var(--text-primary)',
          }}
        >
          <option value="">Auto · {BLOCK_ROLE_LABEL[inferRole(title).role]}</option>
          {BLOCK_ROLES.map(r => <option key={r} value={r}>{BLOCK_ROLE_LABEL[r]}</option>)}
        </select>
        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>Sert à proposer des versions courtes de la séance.</span>
      </div>
      <div style={{ marginBottom: 8 }}>
        <label style={{ fontSize: 'var(--fs-micro)', color: isDirty ? 'var(--dirty-text)' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5, marginBottom: 5, fontWeight: 600, letterSpacing: 0.4 }}>
          <AlignLeft size={11} /> INSTRUCTIONS
        </label>
        <RichEditor
          key={block.id}
          value={instructions}
          onChange={onChange}
          placeholder="Ajouter des instructions pour ce bloc…"
          minHeight={60}
          highlight={isDirty}
        />
      </div>
    </div>
  )
}

// ─── Repos après ce bloc (édition) ─────────────────────────────────────────────
// Rendu séparément, sous le bloc auquel il se rapporte (entre ce bloc et le
// suivant) plutôt qu'en haut avec le titre/instructions — pour matcher l'endroit
// où ce repos s'affiche réellement en mode lecture (le séparateur inter-blocs).
export function BlockRestAfterEdit({ block, restAfter, onRestAfterChange }: {
  block: WorkoutBlock; restAfter: number | null; onRestAfterChange: (v: number | null) => void
}) {
  const isRestDirty = restAfter !== (block.restAfter ?? null)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, padding: '8px 10px', background: 'var(--bg-elevated)', borderRadius: 10, border: `1px solid ${isRestDirty ? 'var(--dirty-border)' : 'var(--border)'}` }}>
      <span style={{ fontSize: 'var(--fs-micro)', color: isRestDirty ? 'var(--dirty-text)' : 'var(--text-muted)', fontWeight: isRestDirty ? 600 : 400 }}>⏸ Repos après ce bloc</span>
      <input
        type="number" min={0} max={600} step={5}
        value={restAfter ?? ''}
        placeholder="0"
        onChange={e => onRestAfterChange(e.target.value === '' ? null : Number(e.target.value))}
        style={{ width: 60, background: isRestDirty ? 'var(--dirty)' : 'var(--bg-card)', border: `1px solid ${isRestDirty ? 'var(--dirty-border)' : 'var(--border)'}`, borderRadius: 8, padding: '4px 8px', color: isRestDirty ? 'var(--dirty-text)' : 'var(--text-primary)', fontSize: 13, fontWeight: 700, outline: 'none', textAlign: 'center' }}
      />
      <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>sec avant le bloc suivant</span>
    </div>
  )
}

// ─── Edit Bar ─────────────────────────────────────────────────────────────────
export function EditBar({ count, onSave, onCancel, saving }: {
  count: number; onSave: () => void; onCancel: () => void; saving: boolean
}) {
  return (
    <div style={{ position: 'fixed', bottom: 'calc(28px + var(--mobile-tabbar-h, 0px))', left: '50%', transform: 'translateX(-50%)', background: 'var(--bg-card)', border: '1px solid var(--accent)', borderRadius: 14, padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.15)', zIndex: 50, minWidth: 340, animation: 'slideUp 0.25s ease' }}>
      <div style={{ flex: 1 }}>
        <span style={{ fontSize: 'var(--fs-body)', fontWeight: 700, color: 'var(--text-primary)' }}>{count} modification{count > 1 ? 's' : ''}</span>
        <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 6 }}>non sauvegardée{count > 1 ? 's' : ''}</span>
      </div>
      <button onClick={onCancel} disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
        <Undo2 size={13} /> Annuler tout
      </button>
      <button onClick={onSave} disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 18px', background: 'var(--accent)', border: 'none', borderRadius: 8, color: 'var(--on-accent)', fontSize: 13, fontWeight: 800, cursor: saving ? 'wait' : 'pointer', opacity: saving ? 0.7 : 1 }}>
        <Save size={13} /> {saving ? 'Sauvegarde…' : 'Sauvegarder'}
      </button>
    </div>
  )
}

// ─── Stepper ──────────────────────────────────────────────────────────────────
export function Stepper({ value, min, max, onChange, highlight }: { value: number; min: number; max: number; onChange: (v: number) => void; highlight?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', background: highlight ? 'var(--dirty)' : 'var(--bg-elevated)', border: `1px solid ${highlight ? 'var(--dirty-border)' : 'var(--border)'}`, borderRadius: 8, overflow: 'hidden', transition: 'all 0.2s' }}>
      <button onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}
        style={{ width: 28, height: 30, background: 'none', border: 'none', cursor: value > min ? 'pointer' : 'default', color: value > min ? 'var(--text-primary)' : 'var(--text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Minus size={11} />
      </button>
      <span style={{ width: 28, textAlign: 'center', fontSize: 13, fontWeight: 700, color: highlight ? 'var(--dirty-text)' : 'var(--text-primary)' }}>{value}</span>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}
        style={{ width: 28, height: 30, background: 'none', border: 'none', cursor: value < max ? 'pointer' : 'default', color: value < max ? 'var(--text-primary)' : 'var(--text-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Plus size={11} />
      </button>
    </div>
  )
}

// ─── Add to week modal ────────────────────────────────────────────────────────
const DAYS_FR = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']

function getMonday(d: Date): Date {
  const day = d.getDay(); const diff = day === 0 ? -6 : 1 - day
  const mon = new Date(d); mon.setDate(d.getDate() + diff); mon.setHours(0, 0, 0, 0); return mon
}

export function AddToWeekModal({ workoutId, onClose, onAdded }: { workoutId: string; onClose: () => void; onAdded: () => void }) {
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const weekStart = getMonday(new Date())
  // Ne pas utiliser toISOString() ici : ça convertit en UTC et décale la date
  // d'un jour pour les fuseaux en avance sur UTC (Europe/Paris), donc le
  // WeekPlan créé ne correspond pas à celui que /api/planner recherche au
  // chargement de la page Planning (même bug que planner/page.tsx::toISODate).
  const weekStartStr = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-${String(weekStart.getDate()).padStart(2, '0')}`

  async function handleAdd() {
    if (selectedDay === null) return
    setSaving(true)
    const res = await fetch('/api/planner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workoutId, dayOfWeek: selectedDay, weekStart: weekStartStr }),
    })
    setSaving(false)
    if (!res.ok) return
    onAdded()
    onClose()
  }

  const today = new Date().getDay() // 0=Sun, 1=Mon…
  const todayIdx = today === 0 ? 6 : today - 1

  return (
    <div onClick={onClose} className="overlay-in" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 24 }}>
      <div onClick={e => e.stopPropagation()} className="modal-in" style={{ background: 'var(--bg-card)', border: '1px solid var(--gold-border)', borderRadius: 'var(--r-lg)', width: '100%', maxWidth: 380, padding: '24px', boxShadow: 'var(--elev-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarPlus size={16} color="var(--gold)" />
            <span style={{ fontWeight: 700, fontSize: 15 }}>Ajouter au planning</span>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}><X size={16} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 20 }}>
          {DAYS_FR.map((day, i) => (
            <button
              key={i}
              onClick={() => setSelectedDay(i)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 9, border: `1px solid ${selectedDay === i ? 'var(--crimson)' : i === todayIdx ? 'var(--gold-border)' : 'var(--border)'}`, background: selectedDay === i ? 'var(--crimson-ghost)' : 'var(--bg-elevated)', cursor: 'pointer', textAlign: 'left', transition: 'all 0.12s' }}
            >
              <span style={{ fontWeight: 600, fontSize: 'var(--fs-body)', color: selectedDay === i ? 'var(--crimson-bright)' : 'var(--text-primary)', flex: 1 }}>{day}</span>
              {i === todayIdx && <span style={{ fontSize: 10, color: 'var(--gold)', fontWeight: 600 }}>Aujourd'hui</span>}
            </button>
          ))}
        </div>
        <button
          onClick={handleAdd}
          disabled={selectedDay === null || saving}
          style={{ width: '100%', padding: '11px', background: selectedDay !== null ? 'var(--accent)' : 'var(--bg-elevated)', color: selectedDay !== null ? 'var(--on-accent)' : 'var(--text-dim)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 'var(--fs-body)', cursor: selectedDay !== null ? 'pointer' : 'default', transition: 'all 0.15s' }}
        >
          {saving ? 'Ajout…' : 'Ajouter'}
        </button>
      </div>
    </div>
  )
}

// ─── Assigner à un utilisateur (admin) ──────────────────────────────────────
export function AssignFromWorkoutModal({ workout, onClose }: { workout: { id: string; name: string }; onClose: () => void }) {
  const [picked, setPicked] = useState<FoundUser | null>(null)
  const [note, setNote] = useState('')
  const [scheduledFor, setScheduledFor] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  async function handleAssign() {
    if (!picked) return
    setSaving(true)
    await fetch('/api/admin/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workoutId: workout.id, assignedToId: picked.id, note, scheduledFor: scheduledFor || null }),
    })
    setSaving(false)
    setDone(true)
    setTimeout(onClose, 1200)
  }

  return (
    <div onClick={onClose} className="overlay-in" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 24 }}>
      <div onClick={e => e.stopPropagation()} className="modal-in" style={{ background: 'var(--bg-card)', border: '1px solid var(--gold-border)', borderRadius: 'var(--r-lg)', width: '100%', maxWidth: 420, padding: '24px 24px 20px', boxShadow: 'var(--elev-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <UserPlus size={16} color="var(--gold)" />
              <span style={{ fontWeight: 700, fontSize: 16 }}>Assigner au programme</span>
            </div>
            <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{workout.name}</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--text-muted)' }}><X size={16} /></button>
        </div>

        {done ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--green)', fontSize: 'var(--fs-body)', padding: '8px 0' }}>
            <Check size={16} /> WOD assigné, notification envoyée.
          </div>
        ) : !picked ? (
          <UserSearchPicker onSelect={setPicked} autoFocus placeholder="Nom, prénom ou email…" />
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--gold-ghost)', border: '1px solid var(--gold-border)', borderRadius: 8, padding: '10px 12px', marginBottom: 12 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--gold)' }}>{picked.email}</span>
              <button onClick={() => setPicked(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11.5, color: 'var(--text-dim)' }}>Changer</button>
            </div>
            <label style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.04em', color: 'var(--text-dim)', textTransform: 'uppercase' }}>Note (optionnel)</label>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              rows={2}
              maxLength={280}
              style={{ width: '100%', marginTop: 6, marginBottom: 12, padding: '8px 10px', background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 13, fontFamily: 'inherit', resize: 'vertical' }}
            />
            <label style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.04em', color: 'var(--text-dim)', textTransform: 'uppercase' }}>Date prévue (optionnel)</label>
            <input
              type="date"
              value={scheduledFor}
              onChange={e => setScheduledFor(e.target.value)}
              style={{ width: '100%', marginTop: 6, marginBottom: 16, padding: '8px 10px', background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 13 }}
            />
            <button
              onClick={handleAssign}
              disabled={saving}
              style={{ width: '100%', padding: '10px 16px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.6 : 1 }}
            >
              {saving ? 'Assignation…' : 'Assigner'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

// ─── Stat ─────────────────────────────────────────────────────────────────────
export function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 10, padding: '12px 14px', textAlign: 'center' }}>
      <div style={{ fontSize: 22, fontWeight: 800, color }}>{value}</div>
      <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-muted)', marginTop: 2 }}>{label}</div>
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
export function toEditState(wm: WorkoutMovement): EditState {
  return { movementId: wm.movementId, movement: wm.movement, sets: wm.sets ?? 2, reps: wm.reps ?? '10', duration: wm.duration ?? null, rest: wm.rest ?? null }
}
export { stripHtmlMultiline as stripHtml } from '@/lib/html'
export function fmtMin(min: number) {
  const r = Math.round(min)
  if (r < 60) return `~${r}min`
  const h = Math.floor(r / 60); const m = r % 60
  return m > 0 ? `~${h}h${m}min` : `~${h}h`
}
// Repos : toujours stocke et affiche en secondes (les valeurs importees de Notion
// comme la valeur par defaut du generateur sont desormais homogenes sur cette unite).
export function fmtSec(sec: number) {
  if (sec < 60) return `${sec} sec`
  const m = Math.floor(sec / 60), s = sec % 60
  return s > 0 ? `${m}min${String(s).padStart(2, '0')}` : `${m} min`
}

// ─── Lecture en tableau (grand écran) ─────────────────────────────────────────
// Sur bureau, la fiche se lit comme un tableau : une carte par bloc, dans
// l'ordre, et une ligne par mouvement avec des colonnes alignées d'un bloc à
// l'autre. Sous 1024 px, ce rendu est masqué au profit des cartouches
// (MovementRowView) : voir .wd-table / .wd-cards dans globals.css.
//
// Pas de colonne « charge » : une séance ne prescrit aucune charge (le modèle
// ne porte que séries, reps, durée et repos). La charge vue ici est celle de la
// dernière fois, lue sur /api/workouts/[id]/last-performance. Les colonnes
// repos et dernière fois ne sont posées que si au moins un mouvement de la
// séance a la donnée : une colonne entière de tirets n'apprend rien.
export interface TableCols { rest: boolean; last: boolean }

export function tableTemplate(c: TableCols): string {
  return ['minmax(0, 1fr)', '88px', c.rest ? '64px' : null, c.last ? '112px' : null].filter(Boolean).join(' ')
}

export function BlockTableHead({ cols }: { cols: TableCols }) {
  return (
    <div aria-hidden style={{
      display: 'grid', gridTemplateColumns: tableTemplate(cols), gap: 'var(--sp-3)', alignItems: 'center',
      padding: '0 var(--sp-5) 0 calc(var(--sp-5) + 28px + var(--sp-4))',
      fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-dim)',
    }}>
      <span>Mouvement</span>
      <span>Dose</span>
      {cols.rest && <span>Repos</span>}
      {cols.last && <span>Dernière fois</span>}
    </div>
  )
}

function depuisJours(lastAt?: Date | string | null): string | null {
  if (!lastAt) return null
  const j = Math.floor((Date.now() - new Date(lastAt).getTime()) / 86_400_000)
  return j <= 0 ? "aujourd'hui" : j === 1 ? 'hier' : j < 31 ? `il y a ${j} j` : `il y a ${Math.round(j / 30)} mois`
}

export function BlockTable({ number, block, title, mode = 'classique', movements, lastPerf, cols, onMovementClick }: {
  number?: number
  block?: WorkoutBlock
  title?: string
  mode?: ModeBloc
  movements: WorkoutMovement[]
  lastPerf: Record<string, LastPerf>
  cols: TableCols
  onMovementClick: (id: string) => void
}) {
  const enchaine = mode !== 'classique' && movements.length > 1
  const tours = movements[0]?.sets ?? 3
  const setsUniformes = movements.length > 0 && movements.every(m => (m.sets ?? null) === (movements[0].sets ?? null))
  const regime = enchaine
    ? (mode === 'dropset' ? `Dropset · ${movements.length} paliers` : `Superset · ${tours} tour${tours > 1 ? 's' : ''}`)
    : (setsUniformes && movements[0]?.sets ? `${movements[0].sets} série${movements[0].sets > 1 ? 's' : ''}` : null)
  const estMin = block ? estimateWorkoutMinutes(movements.map(toDurationMovement), [block]) : null
  const libelle = title ?? (block?.bioType || (number != null ? `Bloc ${number}` : 'Mouvements'))
  return (
    <div className="card" style={{ padding: 'var(--sp-4) var(--sp-5)', display: 'flex', gap: 'var(--sp-4)' }}>
      <span style={{ flex: 'none', width: 28, height: 28, borderRadius: 'var(--r-full)', background: 'var(--btn-2)', color: 'var(--text-primary)', fontSize: 'var(--fs-body)', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {number ?? '·'}
      </span>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--sp-3)', flexWrap: 'wrap', paddingBottom: 'var(--sp-2)' }}>
          <span style={{ fontSize: 'var(--fs-lg)', fontWeight: 700 }}>
            {block?.bioType && <TypeIcon type={block.bioType} fallback={BIO_TYPE_ICONS[block.bioType]} />} {libelle}
          </span>
          {regime && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>{regime}</span>}
          {block && <BlockRoleTag block={block} />}
          {estMin != null && movements.length > 0 && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', marginLeft: 'auto' }}>{fmtMin(estMin)}</span>}
        </div>
        {block?.instructions && (
          <div className="rich-content" style={{ fontSize: 'var(--fs-sm)', lineHeight: 1.55, color: 'var(--text-muted)', paddingBottom: 'var(--sp-2)' }}
            dangerouslySetInnerHTML={{ __html: block.instructions }} />
        )}
        {movements.map(wm => {
          const lp = lastPerf[wm.movement.id]
          const last = lp?.last && (lp.last.weight != null || lp.last.reps != null) ? lp.last : null
          const unite = wm.duration != null ? `${wm.duration} s` : (wm.reps ? `${wm.reps} reps` : '—')
          // Enchaîné : les tours sont dans l'en-tête, la ligne ne dit que la dose
          // d'un passage. Classique : chaque mouvement porte ses séries.
          const dose = enchaine || !wm.sets ? unite : `${wm.sets} × ${wm.duration != null ? `${wm.duration} s` : (wm.reps ?? '—')}`
          return (
            <div key={wm.id} style={{ display: 'grid', gridTemplateColumns: tableTemplate(cols), gap: 'var(--sp-3)', alignItems: 'center', minHeight: 40, borderTop: '1px solid var(--border)', fontSize: 'var(--fs-body)' }}>
              <button type="button" onClick={() => onMovementClick(wm.movement.id)}
                style={{ all: 'unset', cursor: 'pointer', fontWeight: 600, minWidth: 0, padding: '8px 0', lineHeight: 1.3, overflowWrap: 'anywhere', textDecoration: 'underline dotted', textUnderlineOffset: 3, textDecorationColor: 'var(--border-plus)' }}>
                {wm.movement.name}{wm.movement.videoUrl ? <span aria-label="vidéo" style={{ color: 'var(--text-dim)', marginLeft: 6, fontSize: 'var(--fs-micro)' }}>▶</span> : null}
              </button>
              <span className="tnum">{dose}</span>
              {cols.rest && <span className="tnum" style={{ color: 'var(--text-muted)' }}>{wm.rest ? fmtSec(wm.rest) : '—'}</span>}
              {cols.last && (
                <span className="tnum" style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', minWidth: 0 }}>
                  {last ? (
                    <>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                        {last.weight != null ? `${last.weight} kg` : ''}{last.weight != null && last.reps != null ? ' × ' : ''}{last.reps != null ? (last.weight != null ? `${last.reps}` : `${last.reps} reps`) : ''}
                      </span>
                      {depuisJours(lp?.lastAt) && <span style={{ display: 'block', color: 'var(--text-dim)', fontSize: 'var(--fs-micro)' }}>{depuisJours(lp?.lastAt)}</span>}
                    </>
                  ) : lp ? <span style={{ color: 'var(--text-dim)' }}>jamais</span> : '—'}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
