'use client'
import { useState, useRef, useEffect } from 'react'
import { Camera, Trash2, Save, Check, LogOut } from 'lucide-react'
import { useToast } from '@/components/Toast'
import { useConfirm } from '@/components/ConfirmDialog'

interface Profile {
  id: string; email: string
  firstName: string | null; lastName: string | null
  bio: string | null; avatarUrl: string | null
}

export default function ProfileClient() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const toast = useToast()
  const confirm = useConfirm()
  const [loggingOut, setLoggingOut] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [notLoggedIn, setNotLoggedIn] = useState(false)

  useEffect(() => {
    fetch('/api/profile').then(async r => {
      if (!r.ok) { setNotLoggedIn(true); return }
      const d: Profile = await r.json()
      if (!d?.id) { setNotLoggedIn(true); return }
      setProfile(d)
      setFirstName(d.firstName ?? '')
      setLastName(d.lastName ?? '')
      setBio(d.bio ?? '')
      setAvatarUrl(d.avatarUrl)
    })
  }, [])

  // `finally` : sans lui, un réseau lent ou un fichier illisible laissait le
  // rouet tourner sur l'avatar indéfiniment — il fallait recharger la page. Et
  // `res.ok` : sur un 401, `data.avatarUrl` valait undefined, donc les initiales
  // remplaçaient une photo qui était pourtant toujours en base.
  async function handleAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      // Les deux échecs sont distingués : un fichier que le navigateur ne sait
      // pas décoder n'est pas une panne d'envoi, et l'utilisateur n'a pas la
      // même chose à faire dans les deux cas.
      let resized: File
      try {
        resized = await resizeImage(file, 400)
      } catch {
        toast("Cette image n'a pas pu être lue — essaie un autre fichier.", 'error')
        return
      }
      const fd = new FormData()
      fd.append('file', resized, file.name)
      const res = await fetch('/api/profile/avatar', { method: 'POST', body: fd }).catch(() => null)
      const data = res && res.ok ? await res.json().catch(() => null) : null
      if (!data?.avatarUrl) {
        toast('Envoi de la photo impossible — réessaie.', 'error')
        return
      }
      setAvatarUrl(data.avatarUrl)
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // La photo ne disparaissait de l'écran qu'en apparence : sur un échec elle
  // était toujours en base et revenait au rechargement suivant.
  async function handleRemoveAvatar() {
    const res = await fetch('/api/profile/avatar', { method: 'DELETE' }).catch(() => null)
    if (!res || !res.ok) { toast('Suppression de la photo impossible — réessaie.', 'error'); return }
    setAvatarUrl(null)
  }

  async function handleSave() {
    setSaving(true); setSaved(false)
    // La mousse dit l’accompli : ne la montrer que si le serveur a confirme.
    // Sans ce controle, un 500 ou une coupure reseau affichait « enregistre »
    // et la modification etait perdue en silence.
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName, lastName, bio }),
    }).catch(() => null)
    setSaving(false)
    if (!res || !res.ok) { toast('Enregistrement impossible — reessaie.', 'error'); return }
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  const handleLogout = async () => {
    const ok = await confirm(
      'Il faudra un nouveau code par email pour revenir.',
      { title: 'Se déconnecter ?', confirmLabel: 'Se déconnecter' },
    )
    if (!ok) return
    setLoggingOut(true)
    const res = await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null)
    if (!res?.ok) {
      setLoggingOut(false)
      toast('La déconnexion a échoué', 'error')
      return
    }

    // Le service worker met en cache les réponses d'API (public/sw.js) : sans ce
    // vidage, les séances du compte quitté restent lisibles hors ligne après la
    // déconnexion — sur un téléphone partagé, c'est la seule chose qui compte.
    if ('caches' in window) {
      await caches.keys()
        .then(noms => Promise.all(noms.map(n => caches.delete(n))))
        .catch(() => {})
    }

    // Navigation complète (et non router.replace) : le cookie disparu doit être
    // constaté par le proxy, et l'arbre serveur rendu avec la session fermée.
    // `replace` pour que le bouton Retour ne ramène pas sur une page qui aurait
    // encore l'air connectée.
    window.location.replace('/login')
  }

  if (notLoggedIn) {
    return (
      <>
        <div className="page-reading" style={{ textAlign: 'center', paddingTop: 64 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔒</div>
          <h2 className="r-h2" style={{ marginBottom: 8 }}>Connexion requise</h2>
          <p className="r-subtitle" style={{ marginBottom: 24 }}>
            Tu dois être connecté pour accéder à ton profil.
          </p>
          <a
            href="/login?redirect=/profile"
            className="btn btn-md"
            style={{ background: 'var(--accent)', color: 'var(--on-accent)', textDecoration: 'none' }}
          >
            Se connecter
          </a>
        </div>
      </>
    )
  }

  if (!profile) {
    return (
      <>
        <div className="page-reading" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {[1, 2].map(i => <div key={i} className="card" style={{ height: 140, opacity: 0.5 }} />)}
        </div>
      </>
    )
  }

  const initials = ((firstName[0] ?? '') + (lastName[0] ?? '')).toUpperCase()
    || profile.email[0].toUpperCase()

  const displayName = (firstName || lastName)
    ? `${firstName} ${lastName}`.trim()
    : profile.email

  return (
    <>
      <div className="page-reading">
        <header style={{ marginBottom: 'var(--sp-6)' }}>
          <div className="t-micro" style={{ marginBottom: 6 }}>COMPTE</div>
          <h1 className="r-h1">Mon profil</h1>
          <p className="r-subtitle">Informations personnelles</p>
        </header>

        {/* ── Avatar ── */}
        <div className="card" style={{ padding: 'var(--sp-6)', marginBottom: 'var(--sp-4)', display: 'flex', alignItems: 'center', gap: 'var(--sp-6)' }}>
          {/* Photo */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div style={{
              width: 84, height: 84, borderRadius: '50%', overflow: 'hidden',
              background: 'var(--bg-elevated)', border: '2px solid var(--border-cartouche)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 30, fontWeight: 700, color: 'var(--accent)',
            }}>
              {avatarUrl
                ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : initials}
            </div>
            {uploading && (
              <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: 22, height: 22, border: '2.5px solid #fff', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
              </div>
            )}
          </div>

          {/* Actions */}
          <div>
            <div className="t-lg" style={{ marginBottom: 4 }}>{displayName}</div>
            <div className="t-sm" style={{ color: 'var(--text-muted)', marginBottom: 12 }}>{profile.email}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                onClick={() => fileRef.current?.click()}
                className="btn btn-sm"
                style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                <Camera size={13} /> {avatarUrl ? 'Changer la photo' : 'Ajouter une photo'}
              </button>
              {avatarUrl && (
                <button
                  onClick={handleRemoveAvatar}
                  className="btn btn-sm btn-ghost"
                >
                  <Trash2 size={12} /> Supprimer
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatar} />
          </div>
        </div>

        {/* ── Champs ── */}
        <div className="card" style={{ padding: 'var(--sp-6)', marginBottom: 'var(--sp-5)' }}>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: 0.5, display: 'block', marginBottom: 6 }}>PRÉNOM</label>
              <input
                className="input" value={firstName} onChange={e => setFirstName(e.target.value)}
                placeholder="Jean"
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label className="t-micro" style={{ display: 'block', marginBottom: 6 }}>NOM</label>
              <input
                className="input" value={lastName} onChange={e => setLastName(e.target.value)}
                placeholder="Dupont"
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label className="t-micro" style={{ display: 'block', marginBottom: 6 }}>EMAIL</label>
            <input
              className="input" value={profile.email} disabled
              style={{ width: '100%', color: 'var(--text-dim)', cursor: 'not-allowed' }}
            />
          </div>

          <div>
            <label className="t-micro" style={{ display: 'block', marginBottom: 6 }}>DESCRIPTION</label>
            <textarea
              className="input" value={bio} onChange={e => setBio(e.target.value)}
              placeholder="Quelques mots sur ta pratique, tes objectifs…"
              rows={4}
              style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }}
            />
          </div>
        </div>

        {/* ── Sauvegarder ── */}
        {/* Les trois boutons d'action de cet ecran (se connecter, photo, enregistrer)
            prennent de .btn la structure — hauteur, rayon, graisse, transitions — et
            gardent leur fond en ligne : .btn-primary est or, et la charte reserve l'or
            a la marque et a la progression, jamais a une action. Ici la couleur dit
            aussi un etat : terracotta pour agir, mousse pour l'accompli. */}
        <button
          onClick={handleSave} disabled={saving}
          className="btn btn-md"
          style={{ background: saved ? 'var(--green)' : 'var(--accent)', color: saved ? 'var(--ink)' : 'var(--on-accent)', cursor: saving ? 'wait' : 'pointer' }}
        >
          {saved
            ? <><Check size={15} /> Enregistré</>
            : <><Save size={15} /> {saving ? 'Sauvegarde…' : 'Enregistrer'}</>}
        </button>
      </div>

      {/* ── Session ──────────────────────────────────────────────────────────
          Fond transparent et texte estompe : la charte reserve le terracotta a
          l'action primaire de l'ecran, et c'est Enregistrer. Partir n'est pas
          l'action principale d'une page de profil, c'est la sortie — elle doit
          se trouver sans s'imposer. */}
      <div className="page-reading" style={{ marginTop: 'var(--sp-6)', paddingTop: 'var(--sp-5)', borderTop: '1px solid var(--border)' }}>
        <div className="t-micro" style={{ marginBottom: 6 }}>SESSION</div>
        <div className="t-sm" style={{ color: 'var(--text-muted)', marginBottom: 14, lineHeight: 1.5 }}>
          Connecté avec {profile.email}. La reconnexion se fait par code envoyé à cette adresse.
        </div>
        <button
          onClick={handleLogout} disabled={loggingOut}
          className="btn btn-md"
          style={{ background: 'transparent', border: '1px solid var(--border-plus)', color: 'var(--text-dim)', cursor: loggingOut ? 'wait' : 'pointer' }}
        >
          <LogOut size={15} /> {loggingOut ? 'Déconnexion…' : 'Se déconnecter'}
        </button>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </>
  )
}

// `onerror` et le garde sur `blob` : sans eux, un fichier illisible (HEIC sur
// un navigateur qui ne le décode pas, image tronquée, faux .jpg) ne déclenchait
// jamais `onload` et la promesse ne se réglait pas — l'appelant restait bloqué
// sur son rouet pour toujours. `revokeObjectURL` ferme l'URL dans tous les cas.
async function resizeImage(file: File, maxSize: number): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    const ok = (f: File) => { URL.revokeObjectURL(url); resolve(f) }
    const ko = (message: string) => { URL.revokeObjectURL(url); reject(new Error(message)) }
    img.onload = () => {
      let { width, height } = img
      if (width > height) {
        if (width > maxSize) { height = Math.round(height * maxSize / width); width = maxSize }
      } else {
        if (height > maxSize) { width = Math.round(width * maxSize / height); height = maxSize }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) { ko('Canvas indisponible'); return }
      ctx.drawImage(img, 0, 0, width, height)
      canvas.toBlob(
        blob => blob
          ? ok(new File([blob], file.name, { type: 'image/jpeg' }))
          : ko('Encodage JPEG impossible'),
        'image/jpeg', 0.85
      )
    }
    img.onerror = () => ko('Image illisible')
    img.src = url
  })
}
