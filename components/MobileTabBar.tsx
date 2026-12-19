'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Zap, BookOpen, Calendar, MoreHorizontal, Library, TrendingUp, FileText, UserCircle, Settings2, Users, Star } from 'lucide-react'

// Barre d'onglets mobile — convention native plutôt que la sidebar rail
// repliée (52px), inutilisable au pouce. Masquée en desktop via CSS
// (.mobile-tab-bar, voir globals.css), affichée uniquement ≤768px.
const TABS = [
  { href: '/dashboard', label: 'Aujourd’hui', icon: LayoutDashboard },
  { href: '/workouts',  label: 'Séances',     icon: BookOpen },
  { href: '/planner',   label: 'Planning',    icon: Calendar },
  { href: '/library',   label: 'Syllabus',    icon: Library },
  // Cinq entrées, pas six : au-delà, les cibles tactiles passent sous les
  // 48 px recommandés sur un écran de 360 px et les libellés se tronquent.
  // La cinquième est « Plus » : sous 768 px la barre latérale est masquée, et
  // sans ce panneau Progression, Ressources, le profil et l'admin n'étaient
  // atteignables depuis aucun lien sur téléphone.
]

const PLUS = [
  { href: '/generator',   label: 'Forger une séance', icon: Zap,  admin: false },
  { href: '/progression', label: 'Progression', icon: TrendingUp, admin: false },
  { href: '/resources',   label: 'Ressources',  icon: FileText,   admin: false },
  { href: '/profile',     label: 'Mon profil',  icon: UserCircle, admin: false },
  { href: '/admin',          label: 'Mouvements',   icon: Settings2, admin: true },
  { href: '/admin/users',    label: 'Utilisateurs', icon: Users,     admin: true },
  { href: '/admin/content',  label: 'Contenus',     icon: FileText,  admin: true },
  { href: '/admin/programs', label: 'Programmes',   icon: Star,      admin: true },
]

export default function MobileTabBar() {
  const path = usePathname()
  const [ouvert, setOuvert] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)

  // Même source que la barre latérale (components/Sidebar.tsx) : une seule
  // règle pour savoir qui est admin. La réponse est mise en cache par le
  // navigateur, l'appel ne coûte rien de plus.
  useEffect(() => {
    fetch('/api/me').then(r => r.json()).then(d => { if (d?.isAdmin) setIsAdmin(true) }).catch(() => {})
  }, [])

  // Fermé à chaque navigation, et à la touche Échap.
  useEffect(() => { setOuvert(false) }, [path])
  useEffect(() => {
    if (!ouvert) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [ouvert])

  const entrees = PLUS.filter(p => !p.admin || isAdmin)
  const plusActif = entrees.some(p => path === p.href || (p.href !== '/admin' && path.startsWith(p.href + '/')))

  const onglet = (active: boolean) => ({
    flex: 1, display: 'flex', flexDirection: 'column' as const, alignItems: 'center', justifyContent: 'center',
    gap: 3, padding: '8px 4px 6px', textDecoration: 'none', background: 'none', border: 'none', cursor: 'pointer',
    // Pas de pastille ici : l'onglet actif se lit par sa couleur. --sidebar-text-active
    // est sombre (posé sur la pastille orange de la barre latérale), d'où l'orange clair.
    color: active ? 'var(--crimson-bright)' : 'var(--sidebar-text)',
  })

  return (
    <>
      {ouvert && (
        <div className="mobile-tab-bar" onClick={() => setOuvert(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,0.55)', display: 'none', alignItems: 'flex-end' }}>
          <div onClick={e => e.stopPropagation()} role="dialog" aria-label="Plus"
            style={{ width: '100%', background: 'var(--bg-card)', borderTop: '1px solid var(--border-plus)', borderRadius: 'var(--r-lg) var(--r-lg) 0 0', padding: 'var(--sp-3) var(--sp-3) calc(64px + env(safe-area-inset-bottom))' }}>
            {entrees.map(({ href, label, icon: Icon, admin }, i) => {
              const active = path === href
              const premierAdmin = admin && !entrees[i - 1]?.admin
              return (
                <div key={href}>
                  {premierAdmin && <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 800, letterSpacing: 'var(--ls-caps)', textTransform: 'uppercase', color: 'var(--text-dim)', padding: 'var(--sp-3) var(--sp-2) var(--sp-1)' }}>Administration</div>}
                  <Link href={href} onClick={() => setOuvert(false)}
                    style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', minHeight: 48, padding: '0 var(--sp-2)', borderRadius: 'var(--r-sm)', textDecoration: 'none', fontSize: 'var(--fs-body)', fontWeight: active ? 700 : 500, color: active ? 'var(--text-primary)' : 'var(--text-muted)', background: active ? 'var(--bg-elevated)' : 'transparent' }}>
                    <Icon size={18} /> {label}
                  </Link>
                </div>
              )
            })}
          </div>
        </div>
      )}
      <nav className="mobile-tab-bar surface-dark" style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 80,
        background: 'var(--sidebar-bg)', borderTop: '1px solid var(--sidebar-border)',
        display: 'none', alignItems: 'stretch', justifyContent: 'space-around',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}>
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = (path === href || path.startsWith(href + '/')) && !ouvert
          return (
            <Link key={href} href={href} style={onglet(active)}>
              <Icon size={20} strokeWidth={active ? 2.4 : 2} />
              <span style={{ fontSize: 10, fontWeight: active ? 700 : 500 }}>{label}</span>
            </Link>
          )
        })}
        <button onClick={() => setOuvert(o => !o)} aria-expanded={ouvert} style={onglet(ouvert || plusActif)}>
          <MoreHorizontal size={20} strokeWidth={ouvert || plusActif ? 2.4 : 2} />
          <span style={{ fontSize: 10, fontWeight: ouvert || plusActif ? 700 : 500 }}>Plus</span>
        </button>
      </nav>
    </>
  )
}
