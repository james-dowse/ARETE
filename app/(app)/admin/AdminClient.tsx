'use client'
import TypeIcon from '@/components/TypeIcon'
import { BIO_TYPES, COMPLEXITIES, EQUIPMENT_TYPES, EQUIPMENT_ICONS, BIO_TYPE_COLORS, BIO_TYPE_ICONS, COMPLEXITY_COLORS } from '@/lib/types'
import { useToast } from '@/components/Toast'
import { useState, useMemo, useRef, useEffect } from 'react'
import { Plus, Search, Trash2, Pencil, X, Check, AlertTriangle, Upload, Download, CheckSquare, Copy, BarChart2 } from 'lucide-react'
import {
  Movement, UsageWorkout, SortKey, SortDir, ImportResult,
  EditableCell, NewMovementModal, DeleteConfirm, SortTh, ImportResultModal,
  AttributesTab, DuplicatesTab, WorkoutsAdminTab, StatsTab,
} from './parts'

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function AdminClient({
  initialMovements, usageMap,
}: {
  initialMovements: Movement[]
  usageMap: Record<string, number>
}) {
  const [activeTab, setActiveTab] = useState<'mouvements' | 'referentiels' | 'doublons' | 'stats' | 'workouts'>('mouvements')
  const [movements, setMovements] = useState<Movement[]>(initialMovements)
  const [search, setSearch] = useState('')
  const [bioFilter, setBioFilter] = useState('')
  const [complexityFilter, setComplexityFilter] = useState('')
  const [equipmentFilter, setEquipmentFilter] = useState('')
  const [noVideoFilter, setNoVideoFilter] = useState(false)
  // « En ligne » = a une vidéo, mais pas une des miennes : la liste de ce qui
  // reste à remplacer.
  const [enLigneFilter, setEnLigneFilter] = useState(false)

  // Bascule perso / en ligne en un clic, sans passer par le mode édition de la
  // ligne : c'est un geste qu'on répète sur des dizaines de mouvements. Mise à
  // jour immédiate à l'écran, annulée si le serveur refuse.
  const basculerVideoPerso = async (m: Movement) => {
    const valeur = !m.videoPerso
    setMovements(prev => prev.map(x => x.id === m.id ? { ...x, videoPerso: valeur } : x))
    const res = await fetch(`/api/movements/${encodeURIComponent(m.id)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoPerso: valeur }),
    }).catch(() => null)
    if (!res?.ok) setMovements(prev => prev.map(x => x.id === m.id ? { ...x, videoPerso: !valeur } : x))
  }
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'name', dir: 'asc' })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBuf, setEditBuf] = useState<Partial<Movement>>({})
  const [saving, setSaving] = useState(false)

  const [showNew, setShowNew] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const toast = useToast()
  const [importing, setImporting] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)

  // Résultat du dernier import : conservé dans localStorage (pas en base — c'est
  // un outil de travail, pas un audit) pour rester accessible après un reload ou
  // une fermeture d'onglet, jusqu'à purge explicite. La modale ne se rouvre pas
  // automatiquement ; un bandeau discret reste cliquable tant que la donnée existe.
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const [showImportModal, setShowImportModal] = useState(false)
  const IMPORT_RESULT_KEY = 'arete_last_import_result'

  useEffect(() => {
    try {
      const raw = localStorage.getItem(IMPORT_RESULT_KEY)
      if (raw) setImportResult(JSON.parse(raw))
    } catch { /* localStorage indisponible ou donnée corrompue : on ignore */ }
  }, [])

  const persistImportResult = (r: ImportResult | null) => {
    setImportResult(r)
    try {
      if (r) localStorage.setItem(IMPORT_RESULT_KEY, JSON.stringify(r))
      else localStorage.removeItem(IMPORT_RESULT_KEY)
    } catch { /* quota dépassé ou navigation privée : la session reste utilisable */ }
  }

  const discardImportResult = () => {
    persistImportResult(null)
    setShowImportModal(false)
  }

  // ── Usage panel ──
  const [usagePanel, setUsagePanel] = useState<{ id: string; name: string; workouts: UsageWorkout[] } | null>(null)
  const [usagePanelLoading, setUsagePanelLoading] = useState(false)

  const openUsagePanel = async (m: Movement) => {
    setUsagePanel({ id: m.id, name: m.name, workouts: [] })
    setUsagePanelLoading(true)
    const res = await fetch(`/api/movements/${encodeURIComponent(m.id)}/workouts`)
    const data = await res.json()
    setUsagePanel({ id: m.id, name: m.name, workouts: data })
    setUsagePanelLoading(false)
  }

  // ── Bulk selection state ──
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkWorking, setBulkWorking] = useState(false)
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false)
  const [pendingBulkUpdate, setPendingBulkUpdate] = useState<{ bioType?: string; complexity?: string; equipment?: string } | null>(null)
  const [stagedBioType, setStagedBioType] = useState('')
  const [stagedComplexity, setStagedComplexity] = useState('')
  const [stagedEquipment, setStagedEquipment] = useState('')
  const selectAllRef = useRef<HTMLInputElement>(null)

  // ── Filter + sort ──
  const filtered = useMemo(() => {
    let list = movements
    if (search) list = list.filter(m => m.name.toLowerCase().includes(search.toLowerCase()) || m.id.toLowerCase().includes(search.toLowerCase()))
    if (bioFilter) list = list.filter(m => m.bioType === bioFilter)
    if (complexityFilter) list = list.filter(m => m.complexity === complexityFilter)
    if (equipmentFilter) list = list.filter(m => m.equipment === equipmentFilter)
    if (noVideoFilter) list = list.filter(m => !m.videoUrl)
    if (enLigneFilter) list = list.filter(m => !!m.videoUrl && !m.videoPerso)
    return [...list].sort((a: Movement, b: Movement) => {
      const va = a[sort.key] ?? ''; const vb = b[sort.key] ?? ''
      return sort.dir === 'asc' ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va))
    })
  }, [movements, search, bioFilter, complexityFilter, equipmentFilter, noVideoFilter, enLigneFilter, sort])

  const toggleSort = (key: SortKey) => {
    setSort(s => s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' })
  }

  // ── Bulk selection helpers ──
  const allFilteredSelected = filtered.length > 0 && filtered.every(m => selected.has(m.id))
  const someSelected = filtered.some(m => selected.has(m.id))

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allFilteredSelected
    }
  }, [someSelected, allFilteredSelected])

  const toggleOne = (id: string) => {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  }
  const toggleAll = () => {
    if (allFilteredSelected) {
      setSelected(prev => { const n = new Set(prev); filtered.forEach(m => n.delete(m.id)); return n })
    } else {
      setSelected(prev => { const n = new Set(prev); filtered.forEach(m => n.add(m.id)); return n })
    }
  }
  const clearSelection = () => setSelected(new Set())

  const handleBulkUpdate = async (patch: { bioType?: string; complexity?: string; equipment?: string }) => {
    if (selected.size === 0) return
    setBulkWorking(true)
    const ids = [...selected]
    const res = await fetch('/api/movements/bulk', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, ...patch }),
    })
    const data = await res.json()
    if (res.ok && data.updated) {
      const updMap: Record<string, Movement> = {}
      data.updated.forEach((m: Movement) => { updMap[m.id] = m })
      setMovements(prev => prev.map(m => updMap[m.id] ?? m))
      toast(`${ids.length} mouvement${ids.length > 1 ? 's' : ''} mis à jour ✓`)
      clearSelection()
    }
    setBulkWorking(false)
  }

  const handleBulkDelete = async () => {
    setBulkWorking(true)
    const ids = [...selected]
    const res = await fetch('/api/movements/bulk', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    })
    const data = await res.json()
    if (res.ok) {
      const deletedSet = new Set(ids.filter((id: string) => !data.skippedIds?.includes(id)))
      setMovements(prev => prev.filter(m => !deletedSet.has(m.id)))
      const msg = data.skipped > 0
        ? `${data.deleted} supprimé${data.deleted > 1 ? 's' : ''} · ${data.skipped} ignoré${data.skipped > 1 ? 's' : ''} (utilisés dans des séances)`
        : `${data.deleted} mouvement${data.deleted > 1 ? 's' : ''} supprimé${data.deleted > 1 ? 's' : ''} ✓`
      toast(msg)
      clearSelection()
    }
    setBulkWorking(false)
    setShowBulkDeleteConfirm(false)
  }

  // ── Edit ──
  const startEdit = (m: Movement) => { setEditingId(m.id); setEditBuf({ name: m.name, bioType: m.bioType, complexity: m.complexity, equipment: m.equipment ?? '', description: m.description ?? '', videoUrl: m.videoUrl ?? '' }) }
  const cancelEdit = () => { setEditingId(null); setEditBuf({}) }

  const commitEdit = async (id: string) => {
    setSaving(true)
    const res = await fetch(`/api/movements/${encodeURIComponent(id)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editBuf),
    })
    if (res.ok) {
      const updated = await res.json()
      setMovements(prev => prev.map(m => m.id === id ? updated : m))
      toast('Mouvement mis à jour ✓')
    }
    setSaving(false)
    setEditingId(null)
    setEditBuf({})
  }

  const handleEditKey = (e: React.KeyboardEvent, id: string) => {
    if (e.key === 'Enter') commitEdit(id)
    if (e.key === 'Escape') cancelEdit()
  }

  // ── Delete ──
  const confirmDelete = async (id: string) => {
    setDeleteError(null)
    const res = await fetch(`/api/movements/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) {
      setMovements(prev => prev.filter(m => m.id !== id))
      toast('Mouvement supprimé')
    } else {
      const d = await res.json()
      setDeleteError(d.error)
    }
    setDeletingId(null)
  }

  // ── Import XLS ──
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    const form = new FormData()
    form.append('file', file)
    try {
      const res = await fetch('/api/movements/import', { method: 'POST', body: form })
      const data: ImportResult & { error?: string } = await res.json()
      if (!res.ok) { toast(`Erreur : ${data.error}`, 'error'); return }
      const freshRes = await fetch('/api/movements')
      const freshData = await freshRes.json()
      if (Array.isArray(freshData)) setMovements(freshData)
      persistImportResult({ ...data, at: new Date().toISOString() })
      setShowImportModal(true)
      toast(
        data.errorCount > 0
          ? `Import terminé — ${data.imported} importés, ${data.errorCount} erreur${data.errorCount > 1 ? 's' : ''}`
          : `Import terminé — ${data.imported} mouvement${data.imported !== 1 ? 's' : ''} importé${data.imported !== 1 ? 's' : ''} ✓`,
        data.errorCount > 0 ? 'error' : undefined,
      )
    } finally {
      setImporting(false)
      if (importRef.current) importRef.current.value = ''
    }
  }

  // ── Annuler un import ──
  const handleUndoImport = async () => {
    if (!importResult?.createdIds?.length) return
    const res = await fetch('/api/movements/import/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: importResult.createdIds }),
    })
    const data: { deleted: string[]; blocked: string[]; error?: string } = await res.json()
    if (!res.ok) { toast(`Erreur : ${data.error}`, 'error'); return }

    setMovements(prev => prev.filter(m => !data.deleted.includes(m.id)))

    if (data.blocked.length > 0) {
      toast(`${data.deleted.length} supprimé${data.deleted.length > 1 ? 's' : ''}, ${data.blocked.length} conservé${data.blocked.length > 1 ? 's' : ''} (déjà utilisé${data.blocked.length > 1 ? 's' : ''} dans une séance)`, 'error')
      // On garde le résultat visible, avec les ID encore existants, pour permettre un nouvel essai
      persistImportResult({ ...importResult, createdIds: data.blocked, undone: data.blocked.length === 0 })
    } else {
      toast(`Import annulé — ${data.deleted.length} mouvement${data.deleted.length > 1 ? 's' : ''} supprimé${data.deleted.length > 1 ? 's' : ''}`)
      persistImportResult({ ...importResult, createdIds: [], undone: true })
    }
  }

  // ── New ──
  const handleCreated = (m: Movement) => {
    setMovements(prev => [...prev, m].sort((a, b) => a.bioType.localeCompare(b.bioType) || a.name.localeCompare(b.name)))
    toast(`"${m.name}" créé ✓`)
  }

  // Stats
  const bioStats = BIO_TYPES.map(bt => ({ bt, count: movements.filter(m => m.bioType === bt).length }))

  return (
    <div className="page" style={{ paddingRight: activeTab === 'mouvements' && usagePanel ? 364 : 0, transition: 'padding-right 0.2s' }}>

      {/* ── Tab bar ── */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: 28, gap: 0 }}>
        {([
          { key: 'mouvements' as const, label: 'Mouvements', icon: null },
          { key: 'referentiels' as const, label: 'Référentiels', icon: null },
          { key: 'doublons' as const, label: 'Doublons', icon: <Copy size={13} /> },
          { key: 'stats' as const, label: 'Stats', icon: <BarChart2 size={13} /> },
          { key: 'workouts' as const, label: 'Séances', icon: null },
        ]).map(({ key, label, icon }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            style={{
              padding: '10px 22px', display: 'flex', alignItems: 'center', gap: 6,
              background: 'none', border: 'none',
              borderBottom: activeTab === key ? '2px solid var(--accent)' : '2px solid transparent',
              color: activeTab === key ? 'var(--accent)' : 'var(--text-muted)',
              fontWeight: activeTab === key ? 700 : 500,
              fontSize: 'var(--fs-body)', cursor: 'pointer', transition: 'color 0.15s', marginBottom: -1,
            }}>
            {icon}{label}
          </button>
        ))}
      </div>

      {/* ── Mouvements tab ── */}
      {activeTab === 'mouvements' && (<>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, marginBottom: 28 }}>
          <div>
            <h1 className="r-h1">Administration</h1>
            <p className="r-subtitle">
              {movements.length} mouvements · {filtered.length} affichés
            </p>
            {importResult && !showImportModal && (
              <button
                onClick={() => setShowImportModal(true)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8,
                  padding: '4px 10px', borderRadius: 20, fontSize: 'var(--fs-sm)', fontWeight: 600, cursor: 'pointer',
                  background: importResult.errorCount > 0 ? 'rgba(185,28,28,0.1)' : 'color-mix(in srgb, var(--cypress-light) 12%, transparent)',
                  border: `1px solid ${importResult.errorCount > 0 ? 'rgba(185,28,28,0.3)' : 'color-mix(in srgb, var(--cypress-light) 30%, transparent)'}`,
                  color: importResult.errorCount > 0 ? 'var(--red)' : 'var(--cypress-light)',
                }}
              >
                <AlertTriangle size={12} />
                Dernier import : {importResult.imported} importé{importResult.imported !== 1 ? 's' : ''}
                {importResult.errorCount > 0 ? `, ${importResult.errorCount} erreur${importResult.errorCount > 1 ? 's' : ''}` : ''}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', whiteSpace: 'nowrap' }}>
            <input ref={importRef} type="file" accept=".xlsx,.xls" onChange={handleImport} style={{ display: 'none' }} />
            <a href="/api/movements/export" download
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border-cartouche)', borderRadius: 9, fontWeight: 700, fontSize: 'var(--fs-body)', cursor: 'pointer', textDecoration: 'none' }}>
              <Download size={15} /> Exporter XLS
            </a>
            <button onClick={() => importRef.current?.click()} disabled={importing}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border-cartouche)', borderRadius: 9, fontWeight: 700, fontSize: 'var(--fs-body)', cursor: importing ? 'wait' : 'pointer', opacity: importing ? 0.6 : 1 }}>
              <Upload size={15} /> {importing ? 'Import...' : 'Importer XLS'}
            </button>
            <button onClick={() => setShowNew(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 9, fontWeight: 800, fontSize: 'var(--fs-body)', cursor: 'pointer' }}>
              <Plus size={16} /> Nouveau mouvement
            </button>
          </div>
        </div>

        {/* Mini stats bar */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
          {bioStats.map(({ bt, count }) => (
            <button key={bt} onClick={() => setBioFilter(bioFilter === bt ? '' : bt)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 20, border: `1px solid ${bioFilter === bt ? BIO_TYPE_COLORS[bt] : 'var(--border)'}`, background: bioFilter === bt ? `${BIO_TYPE_COLORS[bt]}18` : 'var(--bg-card)', color: bioFilter === bt ? BIO_TYPE_COLORS[bt] : 'var(--text-muted)', fontSize: 'var(--fs-sm)', cursor: 'pointer' }}>
              <TypeIcon type={bt} fallback={BIO_TYPE_ICONS[bt]} /> {bt}
              <span style={{ fontWeight: 700, color: BIO_TYPE_COLORS[bt] }}>{count}</span>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 9, padding: '7px 12px', flex: '0 0 260px' }}>
            <Search size={14} color="var(--text-muted)" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher par nom ou ID..." style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 13, flex: 1 }} />
            {search && <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}><X size={12} color="var(--text-muted)" /></button>}
          </div>
          <select value={complexityFilter} onChange={e => setComplexityFilter(e.target.value)}
            style={{ padding: '7px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 9, color: complexityFilter ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: 13, outline: 'none', cursor: 'pointer' }}>
            <option value="">Tous niveaux</option>
            {COMPLEXITIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={equipmentFilter} onChange={e => setEquipmentFilter(e.target.value)}
            style={{ padding: '7px 12px', background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 9, color: equipmentFilter ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: 13, outline: 'none', cursor: 'pointer' }}>
            <option value="">Tout équipement</option>
            {EQUIPMENT_TYPES.map(eq => <option key={eq} value={eq}>{EQUIPMENT_ICONS[eq]} {eq}</option>)}
          </select>
          <button onClick={() => setNoVideoFilter(v => !v)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 9, border: `1px solid ${noVideoFilter ? 'var(--red)' : 'var(--border)'}`, background: noVideoFilter ? 'rgba(192,57,43,0.1)' : 'var(--bg-card)', color: noVideoFilter ? 'var(--red)' : 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>
            🎬 Sans vidéo
            <span style={{ fontWeight: 700 }}>{movements.filter(m => !m.videoUrl).length}</span>
          </button>
          <button onClick={() => setEnLigneFilter(v => !v)}
            title="Mouvements dont la vidéo vient d'Internet : ce qui reste à remplacer par les tiennes"
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 9, border: `1px solid ${enLigneFilter ? 'var(--crimson)' : 'var(--border)'}`, background: enLigneFilter ? 'var(--crimson-ghost)' : 'var(--bg-card)', color: enLigneFilter ? 'var(--crimson-bright)' : 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>
            🌐 En ligne
            <span style={{ fontWeight: 700 }}>{movements.filter(m => !!m.videoUrl && !m.videoPerso).length}</span>
          </button>
          {(search || bioFilter || complexityFilter || equipmentFilter || noVideoFilter || enLigneFilter) && (
            <button onClick={() => { setSearch(''); setBioFilter(''); setComplexityFilter(''); setEquipmentFilter(''); setNoVideoFilter(false); setEnLigneFilter(false) }}
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', background: 'none', border: '1px solid var(--border)', borderRadius: 9, color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', cursor: 'pointer' }}>
              <X size={12} /> Réinitialiser
            </button>
          )}
        </div>

        {/* ── Bulk action bar ── */}
        {selected.size > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, padding: '10px 16px', background: 'color-mix(in srgb, var(--gold) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--gold) 25%, transparent)', borderRadius: 10, flexWrap: 'wrap' }}>
            <CheckSquare size={15} color="var(--gold)" />
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', marginRight: 4 }}>
              {selected.size} sélectionné{selected.size > 1 ? 's' : ''}
            </span>
            <button onClick={clearSelection} style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', background: 'none', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 10px', cursor: 'pointer' }}>
              Désélectionner
            </button>

            <div style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 4px' }} />

            {/* BioType */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5 }}>TYPE</span>
              <select
                value={stagedBioType}
                onChange={e => setStagedBioType(e.target.value)}
                disabled={bulkWorking}
                style={{ padding: '4px 8px', background: 'var(--bg-elevated)', border: `1px solid ${stagedBioType ? 'var(--crimson)' : 'var(--border)'}`, borderRadius: 7, color: stagedBioType ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: 'var(--fs-sm)', outline: 'none', cursor: 'pointer' }}
              >
                <option value="">Changer…</option>
                {BIO_TYPES.map(bt => <option key={bt} value={bt}>{BIO_TYPE_ICONS[bt]} {bt}</option>)}
              </select>
            </div>

            {/* Complexity */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5 }}>COMPLEXITÉ</span>
              <select
                value={stagedComplexity}
                onChange={e => setStagedComplexity(e.target.value)}
                disabled={bulkWorking}
                style={{ padding: '4px 8px', background: 'var(--bg-elevated)', border: `1px solid ${stagedComplexity ? 'var(--crimson)' : 'var(--border)'}`, borderRadius: 7, color: stagedComplexity ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: 'var(--fs-sm)', outline: 'none', cursor: 'pointer' }}
              >
                <option value="">Changer…</option>
                {COMPLEXITIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Equipment */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5 }}>ÉQUIPEMENT</span>
              <select
                value={stagedEquipment}
                onChange={e => setStagedEquipment(e.target.value)}
                disabled={bulkWorking}
                style={{ padding: '4px 8px', background: 'var(--bg-elevated)', border: `1px solid ${stagedEquipment ? 'var(--crimson)' : 'var(--border)'}`, borderRadius: 7, color: stagedEquipment ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: 'var(--fs-sm)', outline: 'none', cursor: 'pointer' }}
              >
                <option value="">Changer…</option>
                <option value="__clear__">— Effacer —</option>
                {EQUIPMENT_TYPES.map(eq => <option key={eq} value={eq}>{EQUIPMENT_ICONS[eq]} {eq}</option>)}
              </select>
            </div>

            {/* Single apply button */}
            {(stagedBioType || stagedComplexity || stagedEquipment) && (
              <button
                onClick={() => setPendingBulkUpdate({ bioType: stagedBioType || undefined, complexity: stagedComplexity || undefined, equipment: stagedEquipment === '__clear__' ? '' : (stagedEquipment || undefined) })}
                style={{ padding: '5px 12px', background: 'var(--gold)', border: 'none', borderRadius: 7, color: 'var(--ink)', fontSize: 'var(--fs-sm)', fontWeight: 700, cursor: 'pointer' }}
              >
                Appliquer
              </button>
            )}

            <div style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 4px' }} />

            <button
              onClick={() => setShowBulkDeleteConfirm(true)}
              disabled={bulkWorking}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 7, color: 'var(--red)', fontSize: 'var(--fs-sm)', fontWeight: 700, cursor: 'pointer' }}
            >
              <Trash2 size={12} /> Supprimer
            </button>

            {bulkWorking && <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>En cours…</span>}
          </div>
        )}

        {/* Table */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-cartouche)', background: 'var(--bg-elevated)' }}>
                  <th style={{ padding: '10px 8px 10px 14px', width: 36 }}>
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleAll}
                      title={allFilteredSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
                      style={{ width: 15, height: 15, cursor: 'pointer', accentColor: 'var(--gold)' }}
                    />
                  </th>
                  <SortTh label="ID" field="id" sort={sort} onSort={toggleSort} />
                  <SortTh label="NOM" field="name" sort={sort} onSort={toggleSort} />
                  <SortTh label="TYPE" field="bioType" sort={sort} onSort={toggleSort} />
                  <SortTh label="COMPLEXITÉ" field="complexity" sort={sort} onSort={toggleSort} />
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.6, color: 'var(--text-muted)' }}>ÉQUIPEMENT</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.6, color: 'var(--text-muted)' }}>DESCRIPTION</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.6, color: 'var(--text-muted)' }}>VIDÉO</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: 0.6, color: 'var(--text-muted)' }}>USAGES</th>
                  <th style={{ padding: '10px 12px', width: 90 }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((m, idx) => {
                  const isEditing = editingId === m.id
                  const usage = usageMap[m.id] || 0
                  const rowBg = isEditing ? 'var(--dirty)' : idx % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.025)'
                  return (
                    <tr key={m.id} onDoubleClick={() => { if (!isEditing) startEdit(m) }} style={{ borderBottom: '1px solid var(--border)', background: selected.has(m.id) ? 'color-mix(in srgb, var(--gold) 6%, transparent)' : rowBg, transition: 'background 0.1s', cursor: isEditing ? 'default' : 'pointer' }}>
                      {/* Checkbox */}
                      <td style={{ padding: '8px 8px 8px 14px' }} onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selected.has(m.id)}
                          onChange={() => toggleOne(m.id)}
                          style={{ width: 15, height: 15, cursor: 'pointer', accentColor: 'var(--gold)' }}
                        />
                      </td>
                      {/* ID */}
                      <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: 'var(--text-dim)', fontSize: 'var(--fs-sm)', whiteSpace: 'nowrap' }}>{m.id}</td>

                      {/* Name */}
                      <td style={{ padding: '8px 12px', minWidth: 200 }}>
                        {isEditing
                          ? <EditableCell autoFocus value={editBuf.name ?? ''} onChange={v => setEditBuf(b => ({ ...b, name: v }))} onKeyDown={e => handleEditKey(e, m.id)} />
                          : <span style={{ fontWeight: 600 }}>{m.name}</span>}
                      </td>

                      {/* BioType */}
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                        {isEditing
                          ? <EditableCell value={editBuf.bioType ?? ''} options={BIO_TYPES} onChange={v => setEditBuf(b => ({ ...b, bioType: v }))} onKeyDown={e => handleEditKey(e, m.id)} />
                          : <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: BIO_TYPE_COLORS[m.bioType] || 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
                              <TypeIcon type={m.bioType} fallback={BIO_TYPE_ICONS[m.bioType]} /> {m.bioType}
                            </span>}
                      </td>

                      {/* Complexity */}
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                        {isEditing
                          ? <EditableCell value={editBuf.complexity ?? ''} options={COMPLEXITIES} onChange={v => setEditBuf(b => ({ ...b, complexity: v }))} onKeyDown={e => handleEditKey(e, m.id)} />
                          : <span style={{ padding: '2px 8px', borderRadius: 20, fontSize: 'var(--fs-micro)', background: `${COMPLEXITY_COLORS[m.complexity] || '#fff'}18`, color: COMPLEXITY_COLORS[m.complexity] || 'var(--text-muted)' }}>
                              {m.complexity}
                            </span>}
                      </td>

                      {/* Equipment */}
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                        {isEditing
                          ? <EditableCell value={editBuf.equipment ?? ''} options={['', ...EQUIPMENT_TYPES]} onChange={v => setEditBuf(b => ({ ...b, equipment: v }))} onKeyDown={e => handleEditKey(e, m.id)} />
                          : m.equipment
                            ? <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>{EQUIPMENT_ICONS[m.equipment] || '🔧'} {m.equipment}</span>
                            : <span style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-sm)' }}>—</span>}
                      </td>

                      {/* Description */}
                      <td style={{ padding: '8px 12px', maxWidth: 200 }}>
                        {isEditing
                          ? <EditableCell value={editBuf.description ?? ''} onChange={v => setEditBuf(b => ({ ...b, description: v }))} onKeyDown={e => handleEditKey(e, m.id)} />
                          : <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{m.description || <span style={{ color: 'var(--text-dim)' }}>—</span>}</span>}
                      </td>

                      {/* Video */}
                      <td style={{ padding: '8px 12px', maxWidth: 160 }}>
                        {isEditing
                          ? <EditableCell value={editBuf.videoUrl ?? ''} onChange={v => setEditBuf(b => ({ ...b, videoUrl: v }))} onKeyDown={e => handleEditKey(e, m.id)} />
                          : m.videoUrl
                            ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <a href={m.videoUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', fontSize: 'var(--fs-sm)' }}>▶ Voir</a>
                                {/* Mousse pour « perso » : la charte la réserve à l'accompli,
                                    et une vidéo remplacée par la sienne est exactement ça. */}
                                <button onClick={() => basculerVideoPerso(m)}
                                  title={m.videoPerso ? 'Ta vidéo — cliquer pour la marquer « en ligne »' : 'Vidéo trouvée en ligne — cliquer pour la marquer comme la tienne'}
                                  style={{ padding: '2px 8px', borderRadius: 20, cursor: 'pointer', fontSize: 'var(--fs-micro)', fontWeight: 700, whiteSpace: 'nowrap',
                                    border: `1px solid ${m.videoPerso ? 'var(--green)' : 'var(--border-plus)'}`,
                                    background: m.videoPerso ? 'rgba(90,140,90,0.12)' : 'transparent',
                                    color: m.videoPerso ? 'var(--green)' : 'var(--text-dim)' }}>
                                  {m.videoPerso ? '✓ Perso' : 'En ligne'}
                                </button>
                              </span>
                            : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 7px', borderRadius: 20, background: 'rgba(192,57,43,0.1)', border: '1px solid rgba(192,57,43,0.25)', color: 'var(--red)', fontSize: 'var(--fs-micro)', fontWeight: 600 }}>Sans vidéo</span>}
                      </td>

                      {/* Usage */}
                      <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                        {usage > 0 ? (
                          <button
                            onClick={() => openUsagePanel(m)}
                            title="Voir les séances"
                            style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, color: usagePanel?.id === m.id ? 'var(--crimson-bright)' : 'var(--blue)', background: usagePanel?.id === m.id ? 'var(--crimson-ghost)' : 'rgba(96,165,250,0.08)', border: `1px solid ${usagePanel?.id === m.id ? 'var(--crimson-border)' : 'rgba(96,165,250,0.2)'}`, borderRadius: 6, padding: '2px 9px', cursor: 'pointer', transition: 'all 0.15s' }}
                          >
                            {usage}
                          </button>
                        ) : (
                          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '8px 10px' }}>
                        {isEditing ? (
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                            <button onClick={() => commitEdit(m.id)} disabled={saving}
                              title="Sauvegarder (Entrée)"
                              style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--dirty)', border: '1px solid var(--dirty-border)', color: 'var(--dirty-text)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Check size={13} />
                            </button>
                            <button onClick={cancelEdit} title="Annuler (Échap)"
                              style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <X size={13} />
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', opacity: 0 }} className="row-actions">
                            <button onClick={() => startEdit(m)} title="Modifier"
                              style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Pencil size={12} />
                            </button>
                            <button onClick={() => { setDeleteError(null); setDeletingId(m.id) }} title="Supprimer"
                              style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border-cartouche)', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {filtered.length === 0 && (
            <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--fs-body)' }}>
              Aucun mouvement trouvé
            </div>
          )}

          <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>
              {filtered.length} / {movements.length} mouvements
            </span>
            <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>Double-clic ou ✏️ pour éditer · Entrée pour valider · Échap pour annuler</span>
          </div>
        </div>

        {/* Delete error banner */}
        {deleteError && (
          <div style={{ marginTop: 14, display: 'flex', gap: 10, alignItems: 'center', padding: '10px 16px', background: 'rgba(185,28,28,0.08)', border: '1px solid rgba(185,28,28,0.25)', borderRadius: 10, fontSize: 13, color: 'var(--red)' }}>
            <AlertTriangle size={15} />
            <span style={{ flex: 1 }}>{deleteError}</span>
            <button onClick={() => setDeleteError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)' }}><X size={14} /></button>
          </div>
        )}

        {/* Modals */}
        {showNew && <NewMovementModal onSave={handleCreated} onClose={() => setShowNew(false)} />}
        {importResult && showImportModal && (
          <ImportResultModal result={importResult} onClose={() => setShowImportModal(false)} onDiscard={discardImportResult} onUndo={handleUndoImport} />
        )}
        {deletingId && (
          <DeleteConfirm
            movement={movements.find(m => m.id === deletingId)!}
            onConfirm={() => confirmDelete(deletingId)}
            onCancel={() => setDeletingId(null)}
          />
        )}
        {pendingBulkUpdate && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div onClick={() => { setPendingBulkUpdate(null); setStagedBioType(''); setStagedComplexity('') }} className="overlay-in" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
            <div className="modal-in" style={{ position: 'relative', zIndex: 1, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-lg)', padding: '24px 28px', width: 400, maxWidth: 'calc(100vw - 32px)', boxShadow: 'var(--elev-3)', textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 12 }}>✏️</div>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 12 }}>
                Modifier {selected.size} mouvement{selected.size > 1 ? 's' : ''} ?
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16, alignItems: 'center' }}>
                {pendingBulkUpdate.bioType && (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    Type → <span style={{ fontWeight: 700, color: BIO_TYPE_COLORS[pendingBulkUpdate.bioType] }}><TypeIcon type={pendingBulkUpdate.bioType} fallback={BIO_TYPE_ICONS[pendingBulkUpdate.bioType]} /> {pendingBulkUpdate.bioType}</span>
                  </div>
                )}
                {pendingBulkUpdate.complexity && (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    Complexité → <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{pendingBulkUpdate.complexity}</span>
                  </div>
                )}
              </div>
              <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', marginBottom: 22 }}>Cette action modifiera tous les mouvements sélectionnés.</div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button onClick={() => { setPendingBulkUpdate(null); setStagedBioType(''); setStagedComplexity('') }} style={{ padding: '8px 20px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>Annuler</button>
                <button
                  onClick={async () => {
                    const patch = pendingBulkUpdate
                    setPendingBulkUpdate(null)
                    setStagedBioType('')
                    setStagedComplexity('')
                    await handleBulkUpdate(patch)
                  }}
                  disabled={bulkWorking}
                  style={{ padding: '8px 22px', background: 'var(--accent)', border: 'none', borderRadius: 8, color: 'var(--on-accent)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                >
                  Confirmer
                </button>
              </div>
            </div>
          </div>
        )}

        {showBulkDeleteConfirm && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div onClick={() => setShowBulkDeleteConfirm(false)} className="overlay-in" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
            <div className="modal-in" style={{ position: 'relative', zIndex: 1, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 'var(--r-lg)', padding: '24px 28px', width: 400, maxWidth: 'calc(100vw - 32px)', boxShadow: 'var(--elev-3)', textAlign: 'center' }}>
              <div style={{ fontSize: 36, marginBottom: 12 }}>🗑️</div>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Supprimer {selected.size} mouvements ?</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 6 }}>Les mouvements utilisés dans des séances seront ignorés.</div>
              <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', marginBottom: 22 }}>Cette action est irréversible.</div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button onClick={() => setShowBulkDeleteConfirm(false)} style={{ padding: '8px 20px', background: 'none', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>Annuler</button>
                <button onClick={handleBulkDelete} disabled={bulkWorking} style={{ padding: '8px 22px', background: 'var(--red)', border: 'none', borderRadius: 8, color: '#fff', fontSize: 13, fontWeight: 700, cursor: bulkWorking ? 'wait' : 'pointer', opacity: bulkWorking ? 0.7 : 1 }}>
                  {bulkWorking ? 'Suppression…' : 'Supprimer'}
                </button>
              </div>
            </div>
          </div>
        )}

      </>)}

      {/* ── Référentiels tab ── */}
      {activeTab === 'referentiels' && <AttributesTab />}

      {/* ── Doublons tab ── */}
      {activeTab === 'doublons' && <DuplicatesTab />}

      {/* ── Stats tab ── */}
      {activeTab === 'stats' && <StatsTab />}

      {/* ── Workouts tab ── */}
      {activeTab === 'workouts' && <WorkoutsAdminTab />}

      <style>{`
        tr:hover .row-actions { opacity: 1 !important; transition: opacity 0.15s; }
        .row-actions { transition: opacity 0.15s; }
        @keyframes slideInRight { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        .usage-row:hover { background: var(--bg-elevated) !important; }
      `}</style>

      {/* ── Usage panel (fixed right, mouvements tab only) ── */}
      {activeTab === 'mouvements' && usagePanel && (
        <div style={{ position: 'fixed', top: 0, right: 0, width: 340, height: '100vh', zIndex: 40, display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)', borderLeft: '1px solid var(--border)', boxShadow: '-8px 0 32px rgba(0,0,0,0.25)', animation: 'slideInRight 0.2s ease' }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)', borderRadius: 14, overflow: 'hidden' }}>
            {/* Header */}
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>Utilisé dans</div>
                <div style={{ fontWeight: 700, fontSize: 'var(--fs-body)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{usagePanel.name}</div>
              </div>
              <button onClick={() => setUsagePanel(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, flexShrink: 0 }}>
                <X size={16} />
              </button>
            </div>

            {/* List */}
            <div style={{ maxHeight: 'calc(100vh - 180px)', overflowY: 'auto' }}>
              {usagePanelLoading ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12 }}>
                  {[1,2,3].map(i => <div key={i} style={{ height: 52, background: 'var(--bg-elevated)', borderRadius: 8, opacity: 0.5 }} />)}
                </div>
              ) : usagePanel.workouts.length === 0 ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>Aucune séance trouvée</div>
              ) : (
                <div>
                  {usagePanel.workouts.map((w, i) => {
                    const author = w.user ? ((w.user.firstName || w.user.lastName) ? `${w.user.firstName ?? ''} ${w.user.lastName ?? ''}`.trim() : w.user.email) : null
                    const date = new Date(w.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
                    return (
                      <a
                        key={w.id}
                        href={`/workouts/${w.id}?from=admin`}
                        className="usage-row"
                        style={{ display: 'block', padding: '11px 16px', borderTop: i > 0 ? '1px solid var(--border)' : 'none', textDecoration: 'none', transition: 'background 0.12s' }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)', marginBottom: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</div>
                        <div style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-muted)', display: 'flex', gap: 8 }}>
                          <span>{date}</span>
                          <span>·</span>
                          <span>{w._count.movements} mouv.</span>
                          {w.duration && <><span>·</span><span>{w.duration} min</span></>}
                          {author && <><span>·</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{author}</span></>}
                        </div>
                      </a>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Footer count */}
            {!usagePanelLoading && usagePanel.workouts.length > 0 && (
              <div style={{ padding: '8px 16px', borderTop: '1px solid var(--border)', fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>
                {usagePanel.workouts.length} séance{usagePanel.workouts.length > 1 ? 's' : ''}
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
