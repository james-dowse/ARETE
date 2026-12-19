'use client'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useState, useEffect, useLayoutEffect } from 'react'
import { Zap, Library, BookOpen, LayoutDashboard, Settings2, Users, ChevronLeft, ChevronRight, UserCircle, Sun, Moon, Calendar, Search, X, TrendingUp, FileText, Bell, Star, Link2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useCallback } from 'react'
import CreatorBadge, { creatorName } from '@/components/CreatorBadge'

// Cinq destinations, dans l'ordre d'une semaine d'entraînement, puis ce qui sert
// moins souvent. `gap` ouvre un groupe ; l'administration se replie derrière une
// seule entrée (quatre pages qui ne concernent que l'admin encombraient le menu).
const allNav = [
  { href: '/dashboard',   label: 'Aujourd’hui',  icon: LayoutDashboard, admin: false },
  { href: '/workouts',    label: 'Séances',      icon: BookOpen,        admin: false },
  { href: '/planner',     label: 'Planning',     icon: Calendar,        admin: false },
  { href: '/library',     label: 'Syllabus',     icon: Library,         admin: false },
  { href: '/progression', label: 'Progression',  icon: TrendingUp,      admin: false },
  { href: '/generator',   label: 'Forger une séance', icon: Zap,        admin: false, gap: true },
  { href: '/resources',   label: 'Ressources',   icon: Link2,           admin: false, gap: true },
  { href: '/profile',     label: 'Mon profil',   icon: UserCircle,      admin: false },
  { href: '/admin',       label: 'Mouvements',    icon: Settings2,       admin: true, sub: true },
  { href: '/admin/users', label: 'Utilisateurs',  icon: Users,           admin: true, sub: true },
  { href: '/admin/content', label: 'Contenus',    icon: FileText,        admin: true, sub: true },
  { href: '/admin/programs', label: 'Programmes', icon: Star,            admin: true, sub: true },
]

const EXPANDED_WIDTH = 184
const COLLAPSED_WIDTH = 52
// Sous ce seuil, la sidebar se replie automatiquement pour laisser la place au contenu.
const AUTO_COLLAPSE_BELOW = 1024

interface SearchResult {
  workouts: { id: string; name: string; duration?: number | null; movements: { movement: { bioType: string } }[] }[]
  movements: { id: string; name: string; bioType: string; complexity: string }[]
  users: { id: string; firstName: string | null; lastName: string | null; hasAvatar?: boolean }[]
}

interface NotifItem {
  id: string
  title: string
  body: string | null
  link: string | null
  createdAt: string
  readAt: string | null
}

export default function Sidebar() {
  const path = usePathname()
  const router = useRouter()
  const [isAdmin, setIsAdmin] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [showSearch, setShowSearch] = useState(false)
  const [searchQ, setSearchQ] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResult | null>(null)
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchEchec, setSearchEchec] = useState(false)
  // Numéro de la dernière recherche lancée : sert à ignorer les réponses
  // retardataires d'un terme déjà abandonné.
  const rechercheSeq = useRef(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const [showNotifs, setShowNotifs] = useState(false)
  const [notifs, setNotifs] = useState<NotifItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loggedIn, setLoggedIn] = useState(false)

  useEffect(() => {
    // Réponse mise en cache par le navigateur (voir /api/me) : sur les
    // navigations suivantes ce fetch ne repart pas sur le réseau.
    fetch('/api/me').then(r => r.json()).then(data => {
      if (data?.isAdmin) setIsAdmin(true)
      if (data?.id) setLoggedIn(true)
    }).catch(() => {})
  }, [])

  const fetchNotifs = useCallback(() => {
    fetch('/api/notifications').then(r => r.json()).then(data => {
      setNotifs(data.items ?? [])
      setUnreadCount(data.unreadCount ?? 0)
    }).catch(() => {})
  }, [])

  // Sondage des notifications suspendu quand l'onglet (ou l'application, sur
  // mobile) n'est pas au premier plan : sans ça, une app ouverte en arrière-plan
  // continuait à interroger le serveur toutes les minutes indéfiniment — coût
  // réseau et batterie pour un badge que personne ne regarde. On rattrape le
  // retard au retour au premier plan.
  useEffect(() => {
    if (!loggedIn) return
    let id: ReturnType<typeof setInterval> | null = null

    const start = () => {
      if (id !== null) return
      fetchNotifs()
      id = setInterval(fetchNotifs, 60000)
    }
    const stop = () => {
      if (id === null) return
      clearInterval(id)
      id = null
    }
    const onVisibility = () => (document.visibilityState === 'visible' ? start() : stop())

    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
    }
  }, [loggedIn, fetchNotifs])

  const openNotifs = () => {
    setShowNotifs(s => !s)
    if (!showNotifs) fetchNotifs()
  }

  const markAllRead = async () => {
    setUnreadCount(0)
    setNotifs(ns => ns.map(n => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })))
    await fetch('/api/notifications/read-all', { method: 'PATCH' })
  }

  const markOneRead = async (n: NotifItem) => {
    if (n.readAt) return
    setNotifs(ns => ns.map(x => x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x))
    setUnreadCount(c => Math.max(0, c - 1))
    await fetch(`/api/notifications/${n.id}/read`, { method: 'PATCH' })
  }

  // L'administration est repliée par défaut ; elle reste dépliée tant qu'on s'y trouve.
  const [adminOuvert, setAdminOuvert] = useState(false)
  const dansAdmin = path.startsWith('/admin')
  const navPrincipal = allNav.filter(item => !item.admin)
  const navAdmin = isAdmin && (adminOuvert || dansAdmin) ? allNav.filter(item => item.admin) : []

  // Replié par défaut sous le seuil, et suit le redimensionnement de fenêtre —
  // sauf si l'utilisateur a lui-même choisi un état (on ne le contredit plus ensuite).
  const userToggledRef = useRef(false)
  useLayoutEffect(() => {
    const apply = () => {
      if (userToggledRef.current) return
      setCollapsed(window.innerWidth < AUTO_COLLAPSE_BELOW)
    }
    apply()
    window.addEventListener('resize', apply)
    return () => window.removeEventListener('resize', apply)
  }, [])

  // La transition CSS de largeur reste désactivée jusqu'au premier rendu complet :
  // sur Chromium, animer `width`/`margin-left` (calc(var(--sidebar-w))) alors que la
  // variable CSS vient d'être posée en JS avant la peinture initiale laisse parfois
  // la boîte peinte à l'ancienne largeur alors que le style annonce la nouvelle —
  // un vrai bug de rendu, reproductible sur mobile. On n'anime qu'à partir des
  // interactions qui suivent, jamais sur la décision de repli automatique au chargement.
  const [readyForTransition, setReadyForTransition] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setReadyForTransition(true))
    return () => cancelAnimationFrame(id)
  }, [])

  // Persist theme
  useEffect(() => {
    const saved = localStorage.getItem('arete-theme') as 'dark' | 'light' | null
    if (saved) { setTheme(saved); document.documentElement.setAttribute('data-theme', saved) }
  }, [])

  // Global search
  //
  // La longueur se mesure APRÈS trim : testée sur la chaîne brute, « a » suivi
  // d'une espace ou deux espaces passaient la garde, partaient au serveur et en
  // ramenaient un corps incomplet — voir app/api/search/route.ts. Les deux côtés
  // sont corrigés ; on garde ici la normalisation de la réponse, parce qu'une
  // sidebar qui plante emmène toute l'application avec elle.
  const doSearch = useCallback(async (q: string) => {
    const terme = q.trim()
    // Le numéro s'incrémente même quand on n'interroge pas : effacer la saisie
    // doit aussi invalider la réponse de la frappe précédente encore en vol.
    const seq = ++rechercheSeq.current
    if (terme.length < 2) { setSearchResults(null); setSearchEchec(false); setSearchLoading(false); return }
    setSearchLoading(true)
    setSearchEchec(false)
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(terme)}`)
      if (!res.ok) throw new Error(String(res.status))
      const data = await res.json()
      // Réponse d'une frappe précédente arrivée en retard : on la jette, sinon
      // elle écrase les résultats du terme courant.
      if (seq !== rechercheSeq.current) return
      setSearchResults({
        workouts: data?.workouts ?? [],
        movements: data?.movements ?? [],
        users: data?.users ?? [],
      })
    } catch {
      // Sans ce rattrapage, un échec réseau (PWA en salle) laissait
      // « Recherche… » affiché indéfiniment : il n'y avait ni test de res.ok
      // ni catch, et le rejet de la promesse n'éteignait jamais le chargement.
      if (seq !== rechercheSeq.current) return
      setSearchResults(null)
      setSearchEchec(true)
    } finally {
      if (seq === rechercheSeq.current) setSearchLoading(false)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => doSearch(searchQ), 220)
    return () => clearTimeout(t)
  }, [searchQ, doSearch])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setShowSearch(s => !s)
        setSearchQ('')
        setSearchResults(null)
        setSearchEchec(false)
        setTimeout(() => searchRef.current?.focus(), 50)
      }
      if (e.key === 'Escape') { setShowSearch(false); setSearchQ('') }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const openSearch = () => {
    setShowSearch(true); setSearchQ(''); setSearchResults(null); setSearchEchec(false)
    setTimeout(() => searchRef.current?.focus(), 50)
  }

  const navigate = (href: string) => {
    setShowSearch(false); setSearchQ(''); router.push(href)
  }

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    localStorage.setItem('arete-theme', next)
  }

  // Met à jour la CSS variable utilisée par AppShell pour le margin-left —
  // avant peinture aussi, pour rester synchrone avec la largeur réelle de la sidebar.
  useLayoutEffect(() => {
    const w = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH
    document.documentElement.style.setProperty('--sidebar-w', `${w}px`)
  }, [collapsed])

  const w = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH

  return (
    <>
    <aside className="app-sidebar-desktop surface-dark" style={{
      position: 'fixed',
      top: 'var(--sidebar-gap)',
      left: 'var(--sidebar-gap)',
      height: 'calc(100vh - var(--sidebar-gap) * 2)',
      background: 'var(--sidebar-bg)',
      border: '1px solid var(--sidebar-border)',
      borderRadius: 'var(--r-lg)',
      width: w,
      display: 'flex',
      flexDirection: 'column',
      flexShrink: 0,
      transition: readyForTransition ? 'width 0.22s cubic-bezier(0.4,0,0.2,1)' : 'none',
      overflow: 'hidden',
      boxShadow: 'var(--elev-2)',
      zIndex: 50,
    }}>

      {/* ── Brand ── */}
      <div style={{ padding: collapsed ? '22px 0 18px' : '22px 16px 18px', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start', transition: 'padding 0.22s', flexShrink: 0 }}>
        <Link href="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: collapsed ? 0 : 10 }}>
          <Image src="/logo.svg" alt="ARETE" width={26} height={26} style={{ flexShrink: 0, opacity: 0.9 }} />
          <div style={{ overflow: 'hidden', width: collapsed ? 0 : 'auto', opacity: collapsed ? 0 : 1, transition: 'opacity 0.15s, width 0.22s', whiteSpace: 'nowrap' }}>
            <div className="brandmark" style={{ fontSize: 20, color: 'var(--gold)', lineHeight: 1.45 }}>ἀρετή</div>
          </div>
        </Link>
      </div>

      {/* ── Séparateur ── */}
      <div style={{ height: 1, background: 'linear-gradient(90deg, color-mix(in srgb, var(--gold) 15%, transparent) 0%, transparent 80%)', margin: collapsed ? '0 8px' : '0 16px', transition: 'margin 0.22s', flexShrink: 0 }} />

      {/* ── Main nav — hauteur naturelle (pas flex:1) ── */}
      <nav style={{ display: 'flex', flexDirection: 'column', padding: collapsed ? '16px 6px 0' : '16px 8px 0', transition: 'padding 0.22s' }}>
        {!collapsed && (
          <div style={{ fontSize: 9.5, fontWeight: 700, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.12em', padding: '0 8px', marginBottom: 8, whiteSpace: 'nowrap' }}>
            Navigation
          </div>
        )}
        {[...navPrincipal, null, ...navAdmin].map(item => {
          if (item === null) {
            if (!isAdmin) return null
            return (
              <button
                key="admin-toggle"
                onClick={() => setAdminOuvert(o => !o)}
                aria-expanded={adminOuvert || dansAdmin}
                title={collapsed ? 'Administration' : undefined}
                className="nav-link"
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start',
                  gap: collapsed ? 0 : 8, padding: collapsed ? '9px 0' : '7px 8px', marginTop: 12, marginBottom: 1,
                  borderRadius: 'var(--r-sm)', background: 'transparent', border: 'none', cursor: 'pointer',
                  color: 'var(--sidebar-text)', fontFamily: 'inherit', fontSize: 13, textAlign: 'left',
                  whiteSpace: 'nowrap', overflow: 'hidden',
                }}
              >
                <Settings2 size={collapsed ? 17 : 13} strokeWidth={1.8} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1, overflow: 'hidden', maxWidth: collapsed ? 0 : 160, opacity: collapsed ? 0 : 1, transition: 'max-width 0.22s, opacity 0.15s' }}>
                  Administration
                </span>
                {!collapsed && <ChevronRight size={12} style={{ flexShrink: 0, transform: adminOuvert || dansAdmin ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }} />}
              </button>
            )
          }
          const { href, label, icon: Icon } = item
          const sub = 'sub' in item && item.sub
          const gap = 'gap' in item && item.gap
          // Une page fille garde son entrée allumée (la fiche d'une séance reste
          // dans « Séances »). /admin fait exception : ses pages sœurs commencent
          // par le même préfixe.
          const active = path === href || (href !== '/admin' && path.startsWith(href + '/'))
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={`nav-link${active ? ' nav-active' : ''}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: collapsed ? 'center' : 'flex-start',
                gap: collapsed ? 0 : 8,
                padding: collapsed ? '9px 0' : sub ? '5px 8px 5px 22px' : '7px 8px',
                borderRadius: 'var(--r-sm)',
                marginTop: gap ? 12 : 0,
                marginBottom: 1,
                textDecoration: 'none',
                background: active ? 'var(--sidebar-active-bg)' : 'transparent',
                boxShadow: active ? 'inset 0 0 0 1px var(--gold-border)' : 'none',
                color: active ? 'var(--sidebar-text-active)' : sub ? 'rgba(255,255,255,0.38)' : 'var(--sidebar-text)',
                fontWeight: active ? 600 : 400,
                fontSize: sub ? 12.5 : 13,
                letterSpacing: active ? '0.01em' : 0,
                transition: 'color 0.12s, background 0.12s, padding 0.22s, box-shadow 0.15s',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
              }}
            >
              <Icon size={collapsed ? 17 : sub ? 11 : 13} strokeWidth={active ? 2.5 : 1.8} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', maxWidth: collapsed ? 0 : 160, opacity: collapsed ? 0 : 1, transition: 'max-width 0.22s, opacity 0.15s' }}>
                {label}
              </span>
            </Link>
          )
        })}
      </nav>

      {/* ── Notifications ── */}
      {loggedIn && (
        <div style={{ padding: collapsed ? '6px 6px 0' : '6px 8px 0', flexShrink: 0 }}>
          <button
            onClick={openNotifs}
            title="Notifications"
            style={{
              width: '100%', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start',
              gap: 7, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 'var(--r-sm)', padding: collapsed ? '7px' : '6px 8px', cursor: 'pointer',
              color: 'rgba(255,255,255,0.35)', transition: 'color 0.15s, background 0.15s, border-color 0.15s',
              position: 'relative',
            }}
            onMouseEnter={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.7)'; e.currentTarget.style.borderColor = 'color-mix(in srgb, var(--gold) 40%, transparent)' }}
            onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.35)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)' }}
          >
            <span style={{ position: 'relative', display: 'flex' }}>
              <Bell size={13} strokeWidth={1.8} style={{ flexShrink: 0 }} />
              {unreadCount > 0 && (
                <span style={{ position: 'absolute', top: -3, right: -4, width: 7, height: 7, borderRadius: '50%', background: 'var(--crimson)', border: '1px solid var(--sidebar-bg)' }} />
              )}
            </span>
            <span style={{ fontSize: 11, flex: 1, textAlign: 'left', maxWidth: collapsed ? 0 : 100, opacity: collapsed ? 0 : 1, overflow: 'hidden', whiteSpace: 'nowrap', transition: 'max-width 0.22s, opacity 0.15s' }}>
              Notifications
            </span>
            {!collapsed && unreadCount > 0 && (
              <span style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--gold)', whiteSpace: 'nowrap' }}>{unreadCount}</span>
            )}
          </button>
        </div>
      )}

      {/* ── Recherche ── */}
      <div style={{ padding: collapsed ? '6px 6px 0' : '6px 8px 0', flexShrink: 0 }}>
        <button
          onClick={openSearch}
          title="Recherche globale (Ctrl+K)"
          style={{
            width: '100%', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start',
            gap: 7, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 'var(--r-sm)', padding: collapsed ? '7px' : '6px 8px', cursor: 'pointer',
            color: 'rgba(255,255,255,0.35)', transition: 'color 0.15s, background 0.15s, border-color 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.7)'; e.currentTarget.style.borderColor = 'color-mix(in srgb, var(--gold) 40%, transparent)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.35)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)' }}
        >
          <Search size={13} strokeWidth={1.8} style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 11, flex: 1, textAlign: 'left', maxWidth: collapsed ? 0 : 100, opacity: collapsed ? 0 : 1, overflow: 'hidden', whiteSpace: 'nowrap', transition: 'max-width 0.22s, opacity 0.15s' }}>
            Rechercher…
          </span>
          {!collapsed && <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.2)', whiteSpace: 'nowrap', letterSpacing: '0.04em' }}>Ctrl K</span>}
        </button>
      </div>

      {/* ── Bouton toggle — collé sous les liens ── */}
      <div style={{ padding: collapsed ? '8px 6px' : '8px 8px', flexShrink: 0 }}>
        <button
          onClick={() => { userToggledRef.current = true; setCollapsed(c => !c) }}
          title={collapsed ? 'Déplier le menu' : 'Replier le menu'}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
            background: 'color-mix(in srgb, var(--gold) 8%, transparent)',
            border: '1px solid color-mix(in srgb, var(--gold) 22%, transparent)',
            borderRadius: 'var(--r-sm)',
            padding: '7px',
            cursor: 'pointer',
            color: 'color-mix(in srgb, var(--gold) 70%, transparent)',
            transition: 'color 0.15s, background 0.15s, border-color 0.15s',
            overflow: 'hidden',
          }}
          onMouseEnter={e => {
            const b = e.currentTarget as HTMLButtonElement
            b.style.background = 'color-mix(in srgb, var(--gold) 16%, transparent)'
            b.style.borderColor = 'color-mix(in srgb, var(--gold) 50%, transparent)'
            b.style.color = 'var(--gold)'
          }}
          onMouseLeave={e => {
            const b = e.currentTarget as HTMLButtonElement
            b.style.background = 'color-mix(in srgb, var(--gold) 8%, transparent)'
            b.style.borderColor = 'color-mix(in srgb, var(--gold) 22%, transparent)'
            b.style.color = 'color-mix(in srgb, var(--gold) 70%, transparent)'
          }}
        >
          {collapsed ? <ChevronRight size={15} strokeWidth={2.5} /> : <ChevronLeft size={15} strokeWidth={2.5} />}
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.04em', maxWidth: collapsed ? 0 : 70, opacity: collapsed ? 0 : 1, transition: 'max-width 0.22s, opacity 0.15s', overflow: 'hidden', whiteSpace: 'nowrap' }}>
            Replier
          </span>
        </button>
      </div>

      {/* ── Footer — poussé en bas ── */}
      <div style={{ marginTop: 'auto', padding: collapsed ? '12px 6px' : '12px 8px', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {/* Dark/light toggle */}
        <button
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start',
            gap: 7, background: 'color-mix(in srgb, var(--gold) 6%, transparent)', border: '1px solid color-mix(in srgb, var(--gold) 15%, transparent)',
            borderRadius: 'var(--r-sm)', padding: collapsed ? '7px' : '7px 8px', cursor: 'pointer',
            color: 'rgba(255,255,255,0.45)', transition: 'color 0.15s, background 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.75)'; e.currentTarget.style.background = 'color-mix(in srgb, var(--gold) 12%, transparent)' }}
          onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.45)'; e.currentTarget.style.background = 'color-mix(in srgb, var(--gold) 6%, transparent)' }}
        >
          {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          <span style={{ fontSize: 11, maxWidth: collapsed ? 0 : 90, opacity: collapsed ? 0 : 1, overflow: 'hidden', whiteSpace: 'nowrap', transition: 'max-width 0.22s, opacity 0.15s' }}>
            {theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          </span>
        </button>

        {!collapsed && (
          <div style={{ fontSize: 8.5, color: 'rgba(255,255,255,0.10)', letterSpacing: '0.06em', padding: '2px 0 0' }}>
            © 2026 ARETE
          </div>
        )}
      </div>
    </aside>

    {/* ── Search overlay ── */}

    {showSearch && (
      <div
        onClick={() => { setShowSearch(false); setSearchQ('') }}
        className="overlay-in"
        style={{
          position: 'fixed', inset: 0, zIndex: 200,
          background: 'rgba(0,0,0,0.4)',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
          paddingTop: '12vh',
        }}
      >
        <div
          onClick={e => e.stopPropagation()}
          className="modal-in"
          style={{
            width: 560, maxWidth: 'calc(100vw - 32px)',
            background: 'var(--bg-card)', borderRadius: 'var(--r-lg)',
            border: '1px solid var(--gold-border)',
            boxShadow: 'var(--elev-3)',
            overflow: 'hidden',
          }}
        >
          {/* Input */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <Search size={16} style={{ color: 'color-mix(in srgb, var(--gold) 70%, transparent)', flexShrink: 0 }} />
            <input
              ref={searchRef}
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
              placeholder="Rechercher une séance, un mouvement…"
              style={{
                flex: 1, background: 'transparent', border: 'none', outline: 'none',
                color: 'var(--text-primary)', fontSize: 15, fontFamily: 'inherit',
              }}
            />
            {searchQ && (
              <button onClick={() => setSearchQ('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', padding: 0, display: 'flex' }}>
                <X size={14} />
              </button>
            )}
          </div>

          {/* Results */}
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            {searchLoading && (
              <div style={{ padding: '20px 16px', fontSize: 13, color: 'var(--text-dim)', textAlign: 'center' }}>Recherche…</div>
            )}
            {!searchLoading && searchEchec && (
              <div style={{ padding: '20px 16px', fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
                <div style={{ marginBottom: 10 }}>Recherche indisponible. Vérifie ta connexion.</div>
                <button
                  onClick={() => doSearch(searchQ)}
                  style={{ background: 'color-mix(in srgb, var(--gold) 10%, transparent)', border: '1px solid var(--gold-border)', borderRadius: 'var(--r-sm)', color: 'var(--gold)', fontSize: 12, fontWeight: 600, padding: '6px 14px', cursor: 'pointer' }}
                >
                  Réessayer
                </button>
              </div>
            )}
            {!searchLoading && searchResults && searchResults.workouts.length === 0 && searchResults.movements.length === 0 && searchResults.users.length === 0 && (
              <div style={{ padding: '20px 16px', fontSize: 13, color: 'var(--text-dim)', textAlign: 'center' }}>Aucun résultat</div>
            )}
            {!searchLoading && searchResults && searchResults.workouts.length > 0 && (
              <>
                <div style={{ padding: '10px 16px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', color: 'color-mix(in srgb, var(--gold) 60%, transparent)' }}>Séances</div>
                {searchResults.workouts.map(w => (
                  <button
                    key={w.id}
                    onClick={() => navigate(`/workouts/${w.id}`)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                      padding: '9px 16px', background: 'none', border: 'none', cursor: 'pointer',
                      textAlign: 'left', color: 'var(--text-primary)',
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--gold) 8%, transparent)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'none' }}
                  >
                    <BookOpen size={13} style={{ color: 'color-mix(in srgb, var(--gold) 60%, transparent)', flexShrink: 0 }} />
                    <span style={{ fontSize: 14, flex: 1 }}>{w.name}</span>
                    {w.duration && <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{w.duration} min</span>}
                  </button>
                ))}
              </>
            )}
            {!searchLoading && searchResults && searchResults.movements.length > 0 && (
              <>
                <div style={{ padding: '10px 16px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', color: 'color-mix(in srgb, var(--gold) 60%, transparent)', borderTop: searchResults.workouts.length > 0 ? '1px solid var(--border)' : 'none', marginTop: searchResults.workouts.length > 0 ? 4 : 0 }}>Mouvements</div>
                {searchResults.movements.map(m => (
                  <button
                    key={m.id}
                    onClick={() => navigate(`/library?movement=${m.id}`)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                      padding: '9px 16px', background: 'none', border: 'none', cursor: 'pointer',
                      textAlign: 'left', color: 'var(--text-primary)',
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--gold) 8%, transparent)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'none' }}
                  >
                    <Library size={13} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
                    <span style={{ fontSize: 14, flex: 1 }}>{m.name}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{m.bioType}</span>
                  </button>
                ))}
              </>
            )}
            {!searchLoading && searchResults && searchResults.users.length > 0 && (
              <>
                <div style={{ padding: '10px 16px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', color: 'color-mix(in srgb, var(--gold) 60%, transparent)', borderTop: (searchResults.workouts.length > 0 || searchResults.movements.length > 0) ? '1px solid var(--border)' : 'none', marginTop: (searchResults.workouts.length > 0 || searchResults.movements.length > 0) ? 4 : 0 }}>Utilisateurs</div>
                {searchResults.users.map(u => (
                  <button
                    key={u.id}
                    onClick={() => navigate(`/users/${u.id}`)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                      padding: '9px 16px', background: 'none', border: 'none', cursor: 'pointer',
                      textAlign: 'left', color: 'var(--text-primary)',
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--gold) 8%, transparent)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'none' }}
                  >
                    <CreatorBadge user={u} size={20} />
                    <span style={{ fontSize: 14, flex: 1 }}>{creatorName(u)}</span>
                  </button>
                ))}
              </>
            )}
            {/* Invite tant que le terme utile fait moins de deux caractères :
                une saisie d'espaces seules ne lance rien, l'écran ne doit pas
                rester vide pour autant. */}
            {!searchLoading && !searchEchec && searchQ.trim().length < 2 && (
              <div style={{ padding: '18px 16px', fontSize: 13, color: 'var(--text-dim)', textAlign: 'center' }}>Tapez pour rechercher…</div>
            )}
          </div>
        </div>
      </div>
    )}

    {/* ── Notifications overlay ── */}
    {showNotifs && (
      <div
        onClick={() => setShowNotifs(false)}
        className="overlay-in"
        style={{
          position: 'fixed', inset: 0, zIndex: 200,
          background: 'rgba(0,0,0,0.4)',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
          paddingTop: '12vh',
        }}
      >
        <div
          onClick={e => e.stopPropagation()}
          className="modal-in"
          style={{
            width: 420, maxWidth: 'calc(100vw - 32px)',
            background: 'var(--bg-card)', borderRadius: 'var(--r-lg)',
            border: '1px solid var(--gold-border)',
            boxShadow: 'var(--elev-3)',
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>Notifications</span>
            {unreadCount > 0 && (
              <button onClick={markAllRead} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11.5, color: 'var(--gold-dim)', fontWeight: 600 }}>
                Tout marquer comme lu
              </button>
            )}
          </div>
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            {notifs.length === 0 && (
              <div style={{ padding: '24px 16px', fontSize: 13, color: 'var(--text-dim)', textAlign: 'center' }}>Aucune notification</div>
            )}
            {notifs.map(n => {
              const content = (
                <div
                  key={n.id}
                  onClick={() => { markOneRead(n); if (n.link) navigate(n.link); else setShowNotifs(false) }}
                  style={{
                    padding: '12px 16px', cursor: 'pointer', borderBottom: '1px solid var(--border)',
                    background: n.readAt ? 'transparent' : 'color-mix(in srgb, var(--gold) 6%, transparent)',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'color-mix(in srgb, var(--gold) 10%, transparent)' }}
                  onMouseLeave={e => { e.currentTarget.style.background = n.readAt ? 'transparent' : 'color-mix(in srgb, var(--gold) 6%, transparent)' }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    {!n.readAt && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--gold)', marginTop: 5, flexShrink: 0 }} />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{n.title}</div>
                      {n.body && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>{n.body}</div>}
                      <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 4 }}>
                        {new Date(n.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                </div>
              )
              return content
            })}
          </div>
        </div>
      </div>
    )}
    </>
  )
}
