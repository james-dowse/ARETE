'use client'
import TypeIcon from '@/components/TypeIcon'
import { BIO_TYPES, COMPLEXITIES, EQUIPMENT_TYPES, EQUIPMENT_ICONS, BIO_TYPE_COLORS, BIO_TYPE_ICONS } from '@/lib/types'
import { useAttributes, type AttributeOption } from '@/lib/useAttributes'
import { useToast } from '@/components/Toast'
import { useConfirm } from '@/components/ConfirmDialog'
import { useState, useEffect } from 'react'
import { Plus, Search, Trash2, Pencil, X, Check, AlertTriangle, ChevronUp, ChevronDown, ChevronsUpDown, Copy } from 'lucide-react'

export interface Movement {
  id: string; name: string; bioType: string; complexity: string; equipment?: string | null
  description?: string | null; imageUrl?: string | null; videoUrl?: string | null; videoPerso?: boolean
}

export interface UsageWorkout {
  id: string; name: string; createdAt: string; duration?: number | null
  user?: { firstName: string | null; lastName: string | null; email: string } | null
  _count: { movements: number }
}

export type SortKey = 'id' | 'name' | 'bioType' | 'complexity'
export type SortDir = 'asc' | 'desc'

// ─── Inline cell editor ───────────────────────────────────────────────────────
export function EditableCell({
  value, type = 'text', options, autoFocus = false,
  onChange, onKeyDown,
}: {
  value: string; type?: string; options?: string[]; autoFocus?: boolean
  onChange: (v: string) => void; onKeyDown?: (e: React.KeyboardEvent) => void
}) {
  if (options) {
    return (
      <select value={value} onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown}
        style={{ width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--accent)', borderRadius: 6, padding: '4px 8px', color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', outline: 'none' }}>
        {options.map(o => <option key={o} value={o}>{o || '—'}</option>)}
      </select>
    )
  }
  return (
    <input autoFocus={autoFocus} value={value} type={type} onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown}
      style={{ width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--accent)', borderRadius: 6, padding: '4px 8px', color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', outline: 'none' }} />
  )
}

// ─── New Movement Form (modal) ────────────────────────────────────────────────
export function NewMovementModal({
  onSave, onClose,
}: {
  onSave: (m: Movement) => void; onClose: () => void
}) {
  const [form, setForm] = useState({ name: '', bioType: BIO_TYPES[0], complexity: COMPLEXITIES[0], equipment: '', description: '', videoUrl: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // Prévisualisation du prochain ID : purement informatif (pour copie manuelle
  // vers Excel notamment), le serveur recalcule la vraie valeur à la création.
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch('/api/movements/next-id').then(r => r.json()).then(d => setPreviewId(d.id)).catch(() => {})
  }, [])

  const copyId = () => {
    if (!previewId) return
    navigator.clipboard.writeText(previewId).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    })
  }

  const set = (k: string, v: string) => { setForm(f => ({ ...f, [k]: v })); setError('') }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) { setError('Le nom est obligatoire'); return }
    setSaving(true)
    const res = await fetch('/api/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    if (!res.ok) {
      const d = await res.json()
      setError(d.error || 'Erreur inconnue')
      setSaving(false)
      return
    }
    const created = await res.json()
    onSave(created)
    onClose()
  }

  const fieldStyle = {
    width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--border)',
    borderRadius: 8, padding: '8px 12px', color: 'var(--text-primary)', fontSize: 13, outline: 'none',
  }
  const labelStyle = { fontSize: 'var(--fs-micro)', color: 'var(--text-muted)', display: 'block', marginBottom: 5, fontWeight: 600, letterSpacing: 0.5 }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={onClose} className="overlay-in" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} />
      <form onSubmit={handleSubmit} className="modal-in" style={{ position: 'relative', zIndex: 1, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-lg)', width: 500, maxWidth: 'calc(100vw - 32px)', padding: '24px', boxShadow: 'var(--elev-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 700 }}>Nouveau mouvement</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 14, marginBottom: 14 }}>
          <div>
            <label style={labelStyle}>ID</label>
            <button
              type="button"
              onClick={copyId}
              disabled={!previewId}
              title="Copier l'ID"
              style={{ ...fieldStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontFamily: 'monospace', fontWeight: 700, color: previewId ? 'var(--accent)' : 'var(--text-dim)', cursor: previewId ? 'pointer' : 'default', textAlign: 'left' }}
            >
              {previewId ?? '…'}
              {previewId && <Copy size={13} color={copied ? 'var(--cypress-light, #5FD08A)' : 'var(--text-dim)'} />}
            </button>
            <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 3 }}>{copied ? 'Copié ✓' : 'Auto-généré'}</div>
          </div>
          <div>
            <label style={labelStyle}>NOM *</label>
            <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="ex: Bulgarian Split Squat" required autoFocus style={fieldStyle} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
          <div>
            <label style={labelStyle}>TYPE BIOMÉCANIQUE *</label>
            <select value={form.bioType} onChange={e => set('bioType', e.target.value)} style={fieldStyle}>
              {BIO_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label style={labelStyle}>COMPLEXITÉ *</label>
            <select value={form.complexity} onChange={e => set('complexity', e.target.value)} style={fieldStyle}>
              {COMPLEXITIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label style={labelStyle}>ÉQUIPEMENT</label>
            <select value={form.equipment} onChange={e => set('equipment', e.target.value)} style={fieldStyle}>
              <option value="">—</option>
              {EQUIPMENT_TYPES.map(eq => <option key={eq} value={eq}>{EQUIPMENT_ICONS[eq]} {eq}</option>)}
            </select>
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>DESCRIPTION</label>
          <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={2} placeholder="Description optionnelle..." style={{ ...fieldStyle, resize: 'vertical' }} />
        </div>

        <div style={{ marginBottom: 20 }}>
          <label style={labelStyle}>URL VIDÉO</label>
          <input value={form.videoUrl} onChange={e => set('videoUrl', e.target.value)} placeholder="https://..." type="url" style={fieldStyle} />
        </div>

        {error && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 12px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 8, marginBottom: 14, fontSize: 13, color: 'var(--red)' }}>
            <AlertTriangle size={14} /> {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={{ padding: '9px 18px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>Annuler</button>
          <button type="submit" disabled={saving} style={{ padding: '9px 22px', background: 'var(--accent)', border: 'none', borderRadius: 8, color: 'var(--on-accent)', fontSize: 13, fontWeight: 800, cursor: saving ? 'wait' : 'pointer', opacity: saving ? 0.7 : 1 }}>
            {saving ? 'Création...' : 'Créer'}
          </button>
        </div>
      </form>
    </div>
  )
}

// ─── Résultat d'import ────────────────────────────────────────────────────────
export interface ImportErrorDetail {
  line: number
  name: string
  id: string
  type: string
  typeLabel: string
  message: string
}
export interface ImportResult {
  imported: number
  createdIds?: string[] // permet d'annuler l'import (POST /api/movements/import/undo)
  updated?: number
  updatedIds?: string[] // reconnus par ID ou par nom, mis à jour en place — non annulables
  errorCount: number
  errors: ImportErrorDetail[]
  at?: string // horodatage ISO, ajouté côté client pour l'historique local
  undone?: boolean // l'annulation a déjà été effectuée
}

const ERROR_TYPE_COLORS: Record<string, string> = {
  doublon_fichier: 'var(--orange)',
  id_non_conforme: 'var(--red)',
  champs_manquants: 'var(--text-muted)',
  erreur_bdd: 'var(--red)',
}

export function ImportResultModal({
  result, onClose, onDiscard, onUndo,
}: {
  result: ImportResult; onClose: () => void; onDiscard: () => void; onUndo: () => Promise<void>
}) {
  const [undoing, setUndoing] = useState(false)
  const [confirmingUndo, setConfirmingUndo] = useState(false)

  const handleUndoClick = async () => {
    if (!confirmingUndo) { setConfirmingUndo(true); return }
    setUndoing(true)
    try { await onUndo() } finally { setUndoing(false); setConfirmingUndo(false) }
  }

  const canUndo = !result.undone && (result.createdIds?.length ?? 0) > 0

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={onClose} className="overlay-in" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} />
      <div className="modal-in" style={{ position: 'relative', zIndex: 1, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-lg)', width: 760, maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 64px)', display: 'flex', flexDirection: 'column', boxShadow: 'var(--elev-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px 16px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 700 }}>Résultat de l&apos;import</h2>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
              {result.undone ? (
                <span style={{ color: 'var(--text-dim)', fontStyle: 'italic' }}>Import annulé — mouvements supprimés</span>
              ) : (
                <span style={{ color: 'var(--cypress-light, #5FD08A)', fontWeight: 600 }}>{result.imported} importé{result.imported !== 1 ? 's' : ''}</span>
              )}
              {!!result.updated && <> · <span style={{ color: 'var(--gold)', fontWeight: 600 }}>{result.updated} mis à jour</span></>}
              {result.errorCount > 0 && <> · <span style={{ color: 'var(--red)', fontWeight: 600 }}>{result.errorCount} erreur{result.errorCount !== 1 ? 's' : ''}</span></>}
              {result.at && <> · {new Date(result.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</>}
            </div>
            {!!result.updated && !result.undone && (
              <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', marginTop: 4 }}>
                Mouvements reconnus par ID ou par nom et mis à jour en place — non annulables.
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {canUndo && (
              <button
                onClick={handleUndoClick}
                disabled={undoing}
                style={{ background: 'none', border: 'none', cursor: undoing ? 'wait' : 'pointer', color: confirmingUndo ? 'var(--red)' : 'var(--text-muted)', fontSize: 'var(--fs-sm)', fontWeight: confirmingUndo ? 700 : 400 }}
              >
                {undoing ? 'Annulation…' : confirmingUndo ? `Confirmer — supprimer ${result.createdIds!.length} mouvement${result.createdIds!.length > 1 ? 's' : ''} ?` : "Annuler l'import"}
              </button>
            )}
            <button onClick={onDiscard} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', fontSize: 'var(--fs-sm)' }}>Purger</button>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
          </div>
        </div>
        <div style={{ padding: '0 24px 14px', fontSize: 11.5, color: 'var(--text-dim)', marginTop: -10 }}>
          Ce résultat reste accessible (bouton en haut de la page Mouvements) tant que tu ne le purges pas.
        </div>

        {result.errors.length > 0 ? (
          <div style={{ overflowY: 'auto', padding: '0 24px 20px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-sm)' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-dim)', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: '6px 8px', fontWeight: 600 }}>Ligne</th>
                  <th style={{ padding: '6px 8px', fontWeight: 600 }}>Mouvement</th>
                  <th style={{ padding: '6px 8px', fontWeight: 600 }}>ID</th>
                  <th style={{ padding: '6px 8px', fontWeight: 600 }}>Erreur</th>
                  <th style={{ padding: '6px 8px', fontWeight: 600 }}>Détail</th>
                </tr>
              </thead>
              <tbody>
                {result.errors.map((e, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '7px 8px', color: 'var(--text-dim)' }}>{e.line}</td>
                    <td style={{ padding: '7px 8px' }}>{e.name}</td>
                    <td style={{ padding: '7px 8px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>{e.id || '—'}</td>
                    <td style={{ padding: '7px 8px' }}>
                      <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, padding: '2px 8px', borderRadius: 20, color: ERROR_TYPE_COLORS[e.type] || 'var(--text-muted)', background: `${ERROR_TYPE_COLORS[e.type] || 'var(--text-muted)'}18` }}>
                        {e.typeLabel}
                      </span>
                    </td>
                    <td style={{ padding: '7px 8px', color: 'var(--text-muted)' }}>{e.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: '0 24px 24px', color: 'var(--text-muted)', fontSize: 13 }}>Aucune erreur — tout a été importé proprement.</div>
        )}
      </div>
    </div>
  )
}

// ─── Delete confirmation ──────────────────────────────────────────────────────
export function DeleteConfirm({ movement, onConfirm, onCancel }: { movement: Movement; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={onCancel} className="overlay-in" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
      <div className="modal-in" style={{ position: 'relative', zIndex: 1, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-lg)', padding: '24px 28px', width: 380, maxWidth: 'calc(100vw - 32px)', boxShadow: 'var(--elev-3)', textAlign: 'center' }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>🗑️</div>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Supprimer ce mouvement ?</div>
        <div style={{ fontSize: 'var(--fs-body)', color: 'var(--accent)', marginBottom: 4 }}>{movement.name}</div>
        <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginBottom: 22 }}>Cette action est irréversible.</div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button onClick={onCancel} style={{ padding: '8px 20px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>Annuler</button>
          <button onClick={onConfirm} style={{ padding: '8px 20px', background: 'var(--red)', border: 'none', borderRadius: 8, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Supprimer</button>
        </div>
      </div>
    </div>
  )
}

// ─── Sort header ──────────────────────────────────────────────────────────────
export function SortTh({ label, field, sort, onSort }: { label: string; field: SortKey; sort: { key: SortKey; dir: SortDir }; onSort: (k: SortKey) => void }) {
  const active = sort.key === field
  return (
    <th onClick={() => onSort(field)} style={{ padding: '10px 12px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.6, color: active ? 'var(--accent)' : 'var(--text-muted)', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        {label}
        {active ? (sort.dir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />) : <ChevronsUpDown size={12} style={{ opacity: 0.3 }} />}
      </span>
    </th>
  )
}

// ─── Référentiels — one category section ──────────────────────────────────────
function AttributeSection({
  title, category, items, hasIcon, hasColor, hasTempo, onReload,
}: {
  title: string
  category: string
  items: AttributeOption[]
  hasIcon?: boolean
  hasColor?: boolean
  hasTempo?: boolean
  onReload: () => Promise<void>
}) {
  const confirm = useConfirm()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBuf, setEditBuf] = useState<{ value: string; icon: string; color: string; tempo: string }>({ value: '', icon: '', color: '', tempo: '' })
  const [saving, setSaving] = useState(false)
  const [addForm, setAddForm] = useState({ value: '', icon: '', color: '', tempo: '' })
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const startEdit = (o: AttributeOption) => {
    setEditingId(o.id)
    setEditBuf({ value: o.value, icon: o.icon ?? '', color: o.color ?? '', tempo: o.tempo != null ? String(o.tempo) : '' })
    setError('')
  }
  const cancelEdit = () => { setEditingId(null); setEditBuf({ value: '', icon: '', color: '', tempo: '' }) }

  const commitEdit = async (id: string) => {
    setSaving(true)
    const body: Record<string, string | number | null> = { value: editBuf.value.trim() }
    if (hasIcon) body.icon = editBuf.icon.trim() || null
    if (hasColor) body.color = editBuf.color.trim() || null
    if (hasTempo) body.tempo = editBuf.tempo.trim() === '' ? null : Number(editBuf.tempo)
    const res = await fetch(`/api/attributes/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    setSaving(false)
    if (res.ok) { setEditingId(null); await onReload() } else { const d = await res.json(); setError(d.error || 'Erreur') }
  }

  const handleDelete = async (id: string) => {
    if (!await confirm('Supprimer cette valeur ?', { danger: true })) return
    const res = await fetch(`/api/attributes/${id}`, { method: 'DELETE' })
    if (res.ok) { await onReload() } else { const d = await res.json(); setError(d.error || 'Erreur') }
  }

  const handleMove = async (opt: AttributeOption, idx: number, dir: 'up' | 'down') => {
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= items.length) return
    const swap = items[swapIdx]
    await Promise.all([
      fetch(`/api/attributes/${opt.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ position: swap.position }) }),
      fetch(`/api/attributes/${swap.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ position: opt.position }) }),
    ])
    await onReload()
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!addForm.value.trim()) return
    setAdding(true)
    const body: Record<string, string | number | null> = { category, value: addForm.value.trim() }
    if (hasIcon) body.icon = addForm.icon.trim() || null
    if (hasColor) body.color = addForm.color.trim() || null
    if (hasTempo) body.tempo = addForm.tempo.trim() === '' ? null : Number(addForm.tempo)
    const res = await fetch('/api/attributes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    setAdding(false)
    if (res.ok) { setAddForm({ value: '', icon: '', color: '', tempo: '' }); await onReload() } else { const d = await res.json(); setError(d.error || 'Erreur') }
  }

  const inp = (v: string, onChange: (x: string) => void, placeholder: string, width?: number) => (
    <input value={v} onChange={e => onChange(e.target.value)} placeholder={placeholder}
      style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 6, padding: '5px 8px', color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', outline: 'none', width: width ?? 'auto', minWidth: 0 }} />
  )

  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)' }}>
        <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{title}</span>
        <span style={{ marginLeft: 8, fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{items.length}</span>
      </div>

      {error && (
        <div style={{ margin: '8px 12px 0', padding: '6px 10px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 7, fontSize: 'var(--fs-sm)', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <AlertTriangle size={12} /> {error}
          <button onClick={() => setError('')} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)' }}><X size={11} /></button>
        </div>
      )}

      <div>
        {items.map((opt, idx) => (
          <div key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--border)', minHeight: 42 }}>
            {editingId === opt.id ? (
              <>
                {inp(editBuf.value, v => setEditBuf(b => ({ ...b, value: v })), 'Valeur', 120)}
                {hasIcon && inp(editBuf.icon, v => setEditBuf(b => ({ ...b, icon: v })), 'Icône', 56)}
                {hasColor && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input type="color" value={editBuf.color || '#888888'} onChange={e => setEditBuf(b => ({ ...b, color: e.target.value }))}
                      style={{ width: 28, height: 28, padding: 2, border: '1px solid var(--border)', borderRadius: 5, cursor: 'pointer', background: 'none' }} />
                    <button onClick={() => setEditBuf(b => ({ ...b, color: '' }))} title="Effacer couleur"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', padding: 2 }}><X size={10} /></button>
                  </div>
                )}
                {hasTempo && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3 }} title="Secondes par répétition, pour estimer la durée d'une série au nombre de reps">
                    <input type="number" step="0.1" min="0" value={editBuf.tempo} onChange={e => setEditBuf(b => ({ ...b, tempo: e.target.value }))} placeholder="3"
                      style={{ width: 44, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 6, padding: '5px 6px', color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', outline: 'none' }} />
                    <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>s/rep</span>
                  </div>
                )}
                <button onClick={() => commitEdit(opt.id)} disabled={saving} title="Sauvegarder"
                  style={{ marginLeft: 'auto', width: 26, height: 26, borderRadius: 6, background: 'var(--dirty,color-mix(in srgb, var(--gold) 15%, transparent))', border: '1px solid var(--accent)', color: 'var(--accent)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Check size={12} />
                </button>
                <button onClick={cancelEdit} title="Annuler"
                  style={{ width: 26, height: 26, borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <X size={12} />
                </button>
              </>
            ) : (
              <>
                {opt.icon && <span title={opt.icon} style={{ fontSize: 16, lineHeight: 1, flexShrink: 0, maxWidth: 24, overflow: 'hidden', whiteSpace: 'nowrap', display: 'inline-block' }}>{opt.icon}</span>}
                {opt.color && <span style={{ width: 10, height: 10, borderRadius: '50%', background: opt.color, flexShrink: 0, border: '1px solid rgba(255,255,255,0.15)' }} />}
                <span title={opt.value} style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: opt.color || 'var(--text-primary)' }}>{opt.value}</span>
                {hasTempo && (
                  <span title="Secondes par répétition (estimation de durée)" style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', flexShrink: 0 }}>
                    {opt.tempo != null ? `${opt.tempo}s/rep` : '— s/rep'}
                  </span>
                )}
                <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                  <button onClick={() => handleMove(opt, idx, 'up')} disabled={idx === 0} title="Monter"
                    style={{ width: 22, height: 22, borderRadius: 5, background: 'none', border: 'none', color: idx === 0 ? 'var(--text-dim)' : 'var(--text-muted)', cursor: idx === 0 ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: idx === 0 ? 0.3 : 1 }}>
                    <ChevronUp size={12} />
                  </button>
                  <button onClick={() => handleMove(opt, idx, 'down')} disabled={idx === items.length - 1} title="Descendre"
                    style={{ width: 22, height: 22, borderRadius: 5, background: 'none', border: 'none', color: idx === items.length - 1 ? 'var(--text-dim)' : 'var(--text-muted)', cursor: idx === items.length - 1 ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: idx === items.length - 1 ? 0.3 : 1 }}>
                    <ChevronDown size={12} />
                  </button>
                </div>
                <div className="attr-row-actions" style={{ display: 'flex', gap: 4, opacity: 0 }}>
                  <button onClick={() => startEdit(opt)} title="Modifier"
                    style={{ width: 26, height: 26, borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Pencil size={11} />
                  </button>
                  <button onClick={() => handleDelete(opt.id)} title="Supprimer"
                    style={{ width: 26, height: 26, borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Trash2 size={11} />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Add form */}
      <form onSubmit={handleAdd} style={{ display: 'flex', gap: 6, padding: '10px 12px', borderTop: '1px solid var(--border)', background: 'rgba(0,0,0,0.04)', alignItems: 'center', flexWrap: 'wrap' }}>
        {inp(addForm.value, v => setAddForm(f => ({ ...f, value: v })), 'Nouvelle valeur…', 120)}
        {hasIcon && inp(addForm.icon, v => setAddForm(f => ({ ...f, icon: v })), 'Icône', 56)}
        {hasColor && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="color" value={addForm.color || '#888888'} onChange={e => setAddForm(f => ({ ...f, color: e.target.value }))}
              style={{ width: 28, height: 28, padding: 2, border: '1px solid var(--border)', borderRadius: 5, cursor: 'pointer', background: 'none' }} />
            <button type="button" onClick={() => setAddForm(f => ({ ...f, color: '' }))} title="Pas de couleur"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', padding: 2 }}><X size={10} /></button>
          </div>
        )}
        {hasTempo && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <input type="number" step="0.1" min="0" value={addForm.tempo} onChange={e => setAddForm(f => ({ ...f, tempo: e.target.value }))} placeholder="3"
              style={{ width: 44, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 6, padding: '5px 6px', color: 'var(--text-primary)', fontSize: 'var(--fs-sm)', outline: 'none' }} />
            <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>s/rep</span>
          </div>
        )}
        <button type="submit" disabled={adding || !addForm.value.trim()}
          style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', background: 'var(--accent)', border: 'none', borderRadius: 7, color: 'var(--on-accent)', fontSize: 'var(--fs-sm)', fontWeight: 700, cursor: adding ? 'wait' : 'pointer', opacity: adding ? 0.7 : 1, flexShrink: 0 }}>
          <Plus size={12} /> Ajouter
        </button>
      </form>
    </div>
  )
}

// ─── Référentiels tab ─────────────────────────────────────────────────────────
export function AttributesTab() {
  const { bioTypes, complexities, equipments, loading, error, reload } = useAttributes()

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
        {[1, 2, 3].map(i => <div key={i} style={{ height: 200, background: 'var(--bg-card)', borderRadius: 12, opacity: 0.5 }} />)}
      </div>
    )
  }

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Référentiels</h2>
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-body)', color: 'var(--text-muted)' }}>
          Valeurs possibles pour les types biomécaniques, complexités et équipements.
        </p>
      </div>
      {error && (
        <div style={{ marginBottom: 16, padding: '10px 14px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 8, fontSize: 13, color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={14} /> {error}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
        <AttributeSection
          title="Types Biomécaniques"
          category="bioType"
          items={bioTypes}
          hasIcon
          hasColor
          hasTempo
          onReload={reload}
        />
        <AttributeSection
          title="Complexités"
          category="complexity"
          items={complexities}
          hasColor
          onReload={reload}
        />
        <AttributeSection
          title="Équipements"
          category="equipment"
          items={equipments}
          hasIcon
          onReload={reload}
        />
      </div>
      <DifficultyTiersSection complexities={complexities} />
      <style>{`
        div:hover .attr-row-actions { opacity: 1 !important; }
        .attr-row-actions { transition: opacity 0.15s; }
      `}</style>
    </div>
  )
}

// ─── Échelons de difficulté ──────────────────────────────────────────────────
// Le générateur tirait ses niveaux sur COMPLEXITIES[0..3] : toute modification de
// l'échelle décalait silencieusement les échelons. Ils sont désormais paramétrés ici.
interface Tier { key: string; label: string; complexities: string[]; sets: number; position: number }

export function DifficultyTiersSection({ complexities }: { complexities: AttributeOption[] }) {
  const [tiers, setTiers] = useState<Tier[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const toast = useToast()

  useEffect(() => {
    fetch('/api/tiers')
      .then(r => r.json())
      .then(d => setTiers(d.tiers ?? []))
      .catch(() => setTiers([]))
  }, [])

  const patch = (i: number, field: keyof Tier, value: string | number | string[]) => {
    setTiers(prev => prev!.map((t, j) => j === i ? { ...t, [field]: value } : t))
    setDirty(true)
  }
  const toggleCx = (i: number, value: string) =>
    setTiers(prev => {
      setDirty(true)
      return prev!.map((t, j) => {
        if (j !== i) return t
        const has = t.complexities.includes(value)
        return { ...t, complexities: has ? t.complexities.filter(c => c !== value) : [...t.complexities, value] }
      })
    })
  const addTier = () => {
    setTiers(prev => [...prev!, { key: `tier${Date.now().toString(36)}`, label: 'Nouvel échelon', complexities: [], sets: 3, position: prev!.length }])
    setDirty(true)
  }
  const removeTier = (i: number) => {
    setTiers(prev => prev!.filter((_, j) => j !== i))
    setDirty(true)
  }

  const save = async () => {
    if (!tiers) return
    setSaving(true)
    try {
      const res = await fetch('/api/tiers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tiers }),
      })
      const data = await res.json()
      if (!res.ok) { toast(data?.error ?? `Erreur ${res.status}`, 'error'); return }
      setTiers(data.tiers)
      setDirty(false)
      toast('Échelons enregistrés', 'success')
    } catch {
      toast('Erreur réseau', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (!tiers) return null
  const scale = complexities.map(c => c.value)

  return (
    <div style={{ marginTop: 32 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, marginBottom: 14 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 800 }}>Échelons de difficulté</h3>
          <p style={{ margin: '5px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            Niveaux tirés par le générateur pour chaque échelon, et nombre de séries associé.
            Si tu modifies l&rsquo;échelle des complexités ci-dessus, ajuste ces correspondances ici.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button onClick={addTier}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)', color: 'var(--text-muted)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <Plus size={13} /> Échelon
          </button>
          <button onClick={save} disabled={!dirty || saving}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 18px', borderRadius: 'var(--r-sm)', border: 'none', background: dirty ? 'var(--gold)' : 'var(--bg-elevated)', color: dirty ? 'var(--ink)' : 'var(--text-dim)', fontSize: 13, fontWeight: 800, cursor: dirty && !saving ? 'pointer' : 'default' }}>
            <Check size={13} /> {saving ? '…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {tiers.map((t, i) => {
          const vide = t.complexities.length === 0
          return (
            <div key={t.key} style={{ background: 'var(--bg-card)', border: `1px solid ${vide ? 'var(--dirty-border)' : 'var(--border)'}`, borderRadius: 10, padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
                <input
                  value={t.label}
                  onChange={e => patch(i, 'label', e.target.value)}
                  style={{ flex: 1, minWidth: 180, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-sm)', padding: '8px 12px', color: 'var(--text-primary)', fontSize: 'var(--fs-body)', fontWeight: 700, outline: 'none' }}
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  Séries
                  <input
                    type="number" min={1} max={10} value={t.sets}
                    onChange={e => patch(i, 'sets', Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                    style={{ width: 58, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-sm)', padding: '8px 6px', color: 'var(--text-primary)', fontSize: 'var(--fs-body)', fontWeight: 700, textAlign: 'center', outline: 'none' }}
                  />
                </label>
                <button onClick={() => removeTier(i)} title="Supprimer cet échelon"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', padding: 4, display: 'flex' }}>
                  <Trash2 size={14} />
                </button>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {scale.map(c => {
                  const active = t.complexities.includes(c)
                  return (
                    <button key={c} onClick={() => toggleCx(i, c)}
                      style={{ padding: '5px 13px', borderRadius: 20, fontSize: 13, cursor: 'pointer', border: `1px solid ${active ? 'var(--crimson)' : 'var(--border)'}`, background: active ? 'var(--crimson-ghost)' : 'var(--bg-elevated)', color: active ? 'var(--crimson-bright)' : 'var(--text-muted)', fontWeight: active ? 700 : 400 }}>
                      {c}
                    </button>
                  )
                })}
                {vide && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-sm)', color: 'var(--dirty-text)', marginLeft: 4 }}>
                    <AlertTriangle size={12} /> aucun niveau sélectionné
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Doublons tab ────────────────────────────────────────────────────────────
export function DuplicatesTab() {
  const [data, setData] = useState<{ key: string; group: { id: string; name: string; bioType: string }[] }[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({})
  const [merging, setMerging] = useState<string | null>(null)
  const toast = useToast()
  const confirm = useConfirm()

  useEffect(() => {
    fetch('/api/admin/duplicates')
      .then(r => r.json())
      .then(d => {
        const groups = d.duplicates ?? []
        setData(groups)
        // Par défaut : garder le plus ancien (id numérique le plus bas) — les mouvements
        // du référentiel officiel ont des id numériques, les customs "custom-…" passent en dernier.
        setKeepChoice(Object.fromEntries(groups.map((g: { key: string; group: { id: string }[] }) => {
          const sorted = [...g.group].sort((a, b) => {
            const na = Number(a.id), nb = Number(b.id)
            if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb
            return Number.isFinite(na) ? -1 : Number.isFinite(nb) ? 1 : 0
          })
          return [g.key, sorted[0].id]
        })))
        setLoading(false)
      })
      .catch(e => { setError(String(e)); setLoading(false) })
  }, [])

  const handleMerge = async (key: string, group: { id: string; name: string }[]) => {
    const keepId = keepChoice[key]
    const mergeIds = group.filter(m => m.id !== keepId).map(m => m.id)
    if (mergeIds.length === 0) return
    const keepName = group.find(m => m.id === keepId)?.name ?? keepId
    if (!await confirm(
      `Fusionner ${mergeIds.length} entrée${mergeIds.length > 1 ? 's' : ''} vers « ${keepName} » ? Les séances existantes seront réassignées, les autres entrées supprimées définitivement.`,
      { danger: true, confirmLabel: 'Fusionner' }
    )) return
    setMerging(key)
    try {
      const res = await fetch('/api/admin/duplicates/merge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepId, mergeIds }),
      })
      if (!res.ok) { const d = await res.json(); toast(d.error || 'Échec de la fusion', 'error'); return }
      setData(prev => prev ? prev.filter(g => g.key !== key) : prev)
      // Le nombre de séries reportées est le seul retour qui atteste que l'historique
      // de charges a suivi le mouvement conservé ; un « ✓ » muet avait déjà laissé
      // passer la perte sans que personne ne la remarque.
      const { sets = 0 } = await res.json().catch(() => ({ sets: 0 }))
      toast(sets > 0 ? `Fusion ✓ · ${sets} série${sets > 1 ? 's' : ''} reportée${sets > 1 ? 's' : ''}` : 'Mouvements fusionnés ✓')
    } catch {
      toast('Erreur réseau', 'error')
    } finally {
      setMerging(null)
    }
  }

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Doublons</h2>
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-body)', color: 'var(--text-muted)' }}>
          Mouvements dont le nom normalisé est identique (casse, accents, ponctuation ignorés).
        </p>
      </div>
      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[1,2,3].map(i => <div key={i} style={{ height: 80, background: 'var(--bg-card)', borderRadius: 10, opacity: 0.5 }} />)}
        </div>
      )}
      {error && <div style={{ color: 'var(--red)', fontSize: 13 }}>{error}</div>}
      {data && data.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
          <Copy size={36} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 4 }}>Aucun doublon détecté</div>
          <div style={{ fontSize: 13 }}>Tous les mouvements ont un nom unique.</div>
        </div>
      )}
      {data && data.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {data.map(({ key, group }) => (
            <div key={key} style={{ background: 'var(--bg-card)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 10, overflow: 'hidden' }}>
              <div style={{ padding: '8px 14px', background: 'rgba(239,68,68,0.06)', borderBottom: '1px solid rgba(239,68,68,0.15)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Copy size={12} color="var(--red)" />
                <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--red)', letterSpacing: 0.5, textTransform: 'uppercase', flex: 1 }}>
                  {group.length} entrées · clé : «{key}»
                </span>
                <button onClick={() => handleMerge(key, group)} disabled={merging === key}
                  style={{ padding: '4px 12px', borderRadius: 20, border: '1px solid var(--red)', background: 'none', color: 'var(--red)', fontSize: 'var(--fs-micro)', fontWeight: 700, cursor: merging === key ? 'default' : 'pointer' }}>
                  {merging === key ? 'Fusion…' : 'Fusionner'}
                </button>
              </div>
              {group.map((m, i) => (
                <label key={m.id} style={{ display: 'flex', gap: 12, padding: '9px 14px', borderTop: i > 0 ? '1px solid var(--border)' : 'none', alignItems: 'center', cursor: 'pointer' }}>
                  <input type="radio" name={`keep-${key}`} checked={keepChoice[key] === m.id}
                    onChange={() => setKeepChoice(prev => ({ ...prev, [key]: m.id }))}
                    style={{ accentColor: 'var(--gold)' }} title="Conserver ce mouvement" />
                  <span style={{ fontFamily: 'monospace', fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', minWidth: 48 }}>{m.id}</span>
                  <span style={{ fontWeight: 600, fontSize: 13, flex: 1 }}>{m.name}</span>
                  <span style={{ fontSize: 'var(--fs-micro)', color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)', padding: '2px 8px', borderRadius: 10, background: `${BIO_TYPE_COLORS[m.bioType]}15` }}><TypeIcon type={m.bioType} fallback={BIO_TYPE_ICONS[m.bioType]} /> {m.bioType}</span>
                  {keepChoice[key] === m.id && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--gold)' }}>CONSERVER</span>}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Admin Workouts tab ───────────────────────────────────────────────────────
interface AdminWorkout {
  id: string
  name: string
  createdAt: string
  duration?: number | null
  tags?: string | null
  isPublic?: boolean
  user?: { id: string; email: string; firstName: string | null; lastName: string | null } | null
  _count: { movements: number; savedBy: number }
}

export function WorkoutsAdminTab() {
  const [workouts, setWorkouts] = useState<AdminWorkout[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const toast = useToast()

  useEffect(() => {
    fetch('/api/admin/workouts')
      .then(async r => {
        const d = await r.json()
        if (!r.ok) { setFetchError(d.error ?? `HTTP ${r.status}`); setLoading(false); return }
        setWorkouts(Array.isArray(d) ? d : [])
        setLoading(false)
      })
      .catch(e => { setFetchError(String(e)); setLoading(false) })
  }, [])

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/workouts/${id}`, { method: 'DELETE' })
    if (res.ok) {
      setWorkouts(prev => prev.filter(w => w.id !== id))
      toast('Séance supprimée ✓')
    } else {
      toast('Échec de la suppression', 'error')
    }
    setDeletingId(null)
  }

  const filtered = workouts.filter(w =>
    !search ||
    w.name.toLowerCase().includes(search.toLowerCase()) ||
    w.user?.email.toLowerCase().includes(search.toLowerCase()) ||
    `${w.user?.firstName ?? ''} ${w.user?.lastName ?? ''}`.toLowerCase().includes(search.toLowerCase())
  )

  const deletingWorkout = workouts.find(w => w.id === deletingId)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, gap: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Séances communauté</h2>
          <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-body)', color: 'var(--text-muted)' }}>
            {loading ? '…' : `${filtered.length} / ${workouts.length} séances`} — tous utilisateurs confondus.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 9, padding: '7px 12px', width: 280, flexShrink: 0 }}>
          <Search size={14} color="var(--text-muted)" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom ou utilisateur…"
            style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 13, flex: 1 }} />
          {search && <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}><X size={12} color="var(--text-muted)" /></button>}
        </div>
      </div>

      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[1,2,3,4,5].map(i => <div key={i} style={{ height: 58, background: 'var(--bg-card)', borderRadius: 10, opacity: 0.4 }} />)}
        </div>
      )}

      {fetchError && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 16px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 10, fontSize: 13, color: 'var(--red)', marginBottom: 16 }}>
          <AlertTriangle size={15} />
          <span style={{ flex: 1 }}><b>Erreur :</b> {fetchError}</span>
        </div>
      )}

      {!loading && !fetchError && filtered.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)', fontSize: 'var(--fs-body)' }}>Aucune séance trouvée</div>
      )}

      {!loading && !fetchError && filtered.length > 0 && (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)' }}>
                <th style={{ padding: '9px 14px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.5, color: 'var(--text-muted)' }}>NOM</th>
                <th style={{ padding: '9px 12px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.5, color: 'var(--text-muted)' }}>AUTEUR</th>
                <th style={{ padding: '9px 12px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.5, color: 'var(--text-muted)' }}>DATE</th>
                <th style={{ padding: '9px 12px', textAlign: 'center', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.5, color: 'var(--text-muted)' }}>MOUV.</th>
                <th style={{ padding: '9px 12px', textAlign: 'center', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.5, color: 'var(--text-muted)' }}>SAUV.</th>
                <th style={{ padding: '9px 12px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.5, color: 'var(--text-muted)' }}>TAGS</th>
                <th style={{ padding: '9px 12px', width: 80 }} />
              </tr>
            </thead>
            <tbody>
              {filtered.map((w, i) => {
                const author = w.user
                  ? ((w.user.firstName || w.user.lastName)
                    ? `${w.user.firstName ?? ''} ${w.user.lastName ?? ''}`.trim()
                    : w.user.email.split('@')[0])
                  : '—'
                const dateStr = new Date(w.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' })
                const tags = w.tags ? w.tags.split(',').map(t => t.trim()).filter(Boolean) : []
                return (
                  <tr key={w.id} style={{ borderTop: i > 0 ? '1px solid var(--border)' : 'none', transition: 'background 0.1s' }} className="admin-wod-row">
                    <td style={{ padding: '11px 14px' }}>
                      <a href={`/workouts/${w.id}`} target="_blank" rel="noopener noreferrer"
                        style={{ fontWeight: 600, color: 'var(--text-primary)', textDecoration: 'none' }}
                        onMouseEnter={e => { (e.target as HTMLElement).style.color = 'var(--accent)' }}
                        onMouseLeave={e => { (e.target as HTMLElement).style.color = 'var(--text-primary)' }}>
                        {w.name}
                      </a>
                      {w.duration && <span style={{ marginLeft: 8, fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{w.duration} min</span>}
                    </td>
                    <td style={{ padding: '11px 12px', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{author}</td>
                    <td style={{ padding: '11px 12px', fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', whiteSpace: 'nowrap' }}>{dateStr}</td>
                    <td style={{ padding: '11px 12px', textAlign: 'center', fontWeight: 700, fontSize: 13 }}>{w._count.movements}</td>
                    <td style={{ padding: '11px 12px', textAlign: 'center', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                      {w._count.savedBy > 0 ? <span style={{ fontWeight: 700, color: 'var(--gold)' }}>{w._count.savedBy}</span> : '—'}
                    </td>
                    <td style={{ padding: '11px 12px', maxWidth: 180 }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {tags.map(tag => (
                          <span key={tag} style={{ fontSize: 10, padding: '2px 7px', borderRadius: 20, background: 'color-mix(in srgb, var(--gold) 10%, transparent)', color: 'var(--gold)', border: '1px solid color-mix(in srgb, var(--gold) 20%, transparent)' }}>#{tag}</span>
                        ))}
                      </div>
                    </td>
                    <td style={{ padding: '11px 10px', textAlign: 'right' }}>
                      <button
                        onClick={() => setDeletingId(w.id)}
                        title="Supprimer cette séance"
                        style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0 }}
                        className="admin-wod-del"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div style={{ padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>
            {filtered.length} séance{filtered.length > 1 ? 's' : ''} — cliquer le nom pour ouvrir dans un nouvel onglet
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deletingWorkout && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onClick={() => setDeletingId(null)} className="overlay-in" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
          <div className="modal-in" style={{ position: 'relative', zIndex: 1, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-lg)', padding: '24px 28px', width: 400, maxWidth: 'calc(100vw - 32px)', boxShadow: 'var(--elev-3)', textAlign: 'center' }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>🗑️</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Supprimer cette séance ?</div>
            <div style={{ fontSize: 'var(--fs-body)', color: 'var(--accent)', marginBottom: 4, fontWeight: 600 }}>{deletingWorkout.name}</div>
            <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginBottom: 4 }}>
              par {deletingWorkout.user?.email ?? '—'} · {deletingWorkout._count.movements} mouvements
            </div>
            {deletingWorkout._count.savedBy > 0 && (
              <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--orange)', marginBottom: 4 }}>
                ⚠ Sauvegardé par {deletingWorkout._count.savedBy} utilisateur{deletingWorkout._count.savedBy > 1 ? 's' : ''}
              </div>
            )}
            <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', marginBottom: 22 }}>Cette action est irréversible.</div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button onClick={() => setDeletingId(null)} style={{ padding: '8px 20px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>Annuler</button>
              <button onClick={() => handleDelete(deletingWorkout.id)} style={{ padding: '8px 20px', background: 'var(--red)', border: 'none', borderRadius: 8, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Supprimer</button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .admin-wod-row:hover .admin-wod-del { opacity: 1 !important; transition: opacity 0.15s; }
        .admin-wod-del { transition: opacity 0.15s; }
        .admin-wod-del:hover { background: rgba(239,68,68,0.1) !important; border-color: rgba(239,68,68,0.3) !important; color: var(--red) !important; }
      `}</style>
    </div>
  )
}

// ─── Stats tab ────────────────────────────────────────────────────────────────
interface StatsData {
  totals: { users: number; workouts: number; movements: number; saved: number; favorites: number }
  topMovements: { movement: { id: string; name: string; bioType: string }; count: number }[]
  workoutsByUser: { email: string; count: number }[]
  videos?: {
    bibliotheque: number; avecVideo: number; perso: number; enLigne: number; sansVideo: number
    aTourner: { movement: { id: string; name: string; bioType: string }; count: number; etat: 'en ligne' | 'sans vidéo' }[]
  }
}

export function StatsTab() {
  const [data, setData] = useState<StatsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/admin/stats')
      .then(r => r.json())
      .then(d => { setData(d); setLoading(false) })
      .catch(e => { setError(String(e)); setLoading(false) })
  }, [])

  if (loading) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {[1,2,3].map(i => <div key={i} style={{ height: 120, background: 'var(--bg-card)', borderRadius: 12, opacity: 0.5 }} />)}
    </div>
  )
  if (error) return <div style={{ color: 'var(--red)', fontSize: 13 }}>{error}</div>
  if (!data) return null

  const { totals, topMovements, workoutsByUser, videos } = data
  const maxMov = topMovements[0]?.count ?? 1
  const maxUser = workoutsByUser[0]?.count ?? 1

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Statistiques</h2>
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-body)', color: 'var(--text-muted)' }}>Données agrégées tous utilisateurs confondus.</p>
      </div>

      {/* Totaux */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, marginBottom: 28 }}>
        {[
          { label: 'Utilisateurs', value: totals.users },
          { label: 'Séances', value: totals.workouts },
          { label: 'Mouvements', value: totals.movements },
          { label: 'Sauvegardés', value: totals.saved },
          { label: 'Favoris', value: totals.favorites },
        ].map(({ label, value }) => (
          <div key={label} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, padding: '16px 18px' }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--gold)' }}>{value}</div>
            <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-muted)', marginTop: 4, letterSpacing: 0.5, textTransform: 'uppercase' }}>{label}</div>
          </div>
        ))}
      </div>

      {/* ── Vidéos : où en est le remplacement ───────────────────────────
          La part de vidéos perso se lit sur la bibliothèque ENTIÈRE, pas sur
          les seuls mouvements qui ont une vidéo : sinon, filmer un mouvement
          qui n'en avait pas ferait baisser le pourcentage. */}
      {videos && (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, padding: '16px 18px', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Vidéos perso</span>
            <span style={{ fontSize: 28, fontWeight: 800, color: 'var(--gold)' }}>{videos.perso}</span>
            <span style={{ fontSize: 'var(--fs-body)', color: 'var(--text-muted)' }}>
              / {videos.bibliotheque} mouvements · {videos.bibliotheque ? Math.round((videos.perso / videos.bibliotheque) * 100) : 0} %
            </span>
          </div>
          {/* Une barre en trois parts : les miennes, celles en ligne, rien. */}
          <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--bg-elevated)' }}>
            <div style={{ width: `${videos.bibliotheque ? (videos.perso / videos.bibliotheque) * 100 : 0}%`, background: 'var(--green)' }} />
            <div style={{ width: `${videos.bibliotheque ? (videos.enLigne / videos.bibliotheque) * 100 : 0}%`, background: 'var(--text-dim)', opacity: 0.6 }} />
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 8, fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
            <span><span style={{ color: 'var(--green)', fontWeight: 700 }}>■</span> perso {videos.perso}</span>
            <span><span style={{ color: 'var(--text-dim)', fontWeight: 700 }}>■</span> en ligne {videos.enLigne}</span>
            <span>sans vidéo {videos.sansVideo}</span>
          </div>

          {videos.aTourner.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
                À tourner en priorité — les plus présents dans les séances
              </div>
              {videos.aTourner.map((m, i) => (
                <div key={m.movement.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                  <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', minWidth: 18, textAlign: 'right' }}>{i + 1}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.movement.name}</span>
                  <span style={{ fontSize: 'var(--fs-micro)', color: m.etat === 'sans vidéo' ? 'var(--red)' : 'var(--text-dim)' }}>{m.etat}</span>
                  <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--text-muted)', minWidth: 54, textAlign: 'right' }}>{m.count} fois</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        {/* Top mouvements */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)' }}>
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Top 10 mouvements</span>
          </div>
          <div>
            {topMovements.map((m, i) => (
              <div key={m.movement.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 16px', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', minWidth: 18, textAlign: 'right' }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.movement.name}</div>
                  <div style={{ fontSize: 10, color: BIO_TYPE_COLORS[m.movement.bioType] || 'var(--text-dim)' }}>{m.movement.bioType}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 80 }}>
                  <div style={{ height: 4, borderRadius: 2, background: 'var(--gold)', width: `${Math.round((m.count / maxMov) * 60)}px`, flexShrink: 0 }} />
                  <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--gold)', minWidth: 20 }}>{m.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Workouts par user */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)' }}>
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Séances par utilisateur</span>
          </div>
          <div>
            {workoutsByUser.map((u, i) => (
              <div key={u.email} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 16px', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)', minWidth: 18, textAlign: 'right' }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 80 }}>
                  <div style={{ height: 4, borderRadius: 2, background: 'var(--accent)', width: `${Math.round((u.count / maxUser) * 60)}px`, flexShrink: 0 }} />
                  <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--text-muted)', minWidth: 20 }}>{u.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
