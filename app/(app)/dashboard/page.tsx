import TypeIcon from '@/components/TypeIcon'
import ResumeSessionBanner from '@/components/ResumeSessionBanner'
import { prisma } from '@/lib/prisma'
import { BIO_TYPE_COLORS, BIO_TYPE_ICONS } from '@/lib/types'
import { syncAttributesFromDb } from '@/lib/attributes-server'
import { getCurrentUser } from '@/lib/session'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

const WEEK_GOAL = 5

function getGreeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Bonjour'
  if (hour >= 12 && hour < 18) return 'Bon après-midi'
  if (hour >= 18 && hour < 22) return 'Bonsoir'
  return 'Bonne nuit'
}

function formatDate(): string {
  return new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).toUpperCase()
}

function getDisplayName(email: string): string {
  return email.split('@')[0].split('.')[0].toUpperCase()
}

// Date du jour et lundi de la semaine côté Europe/Paris (le serveur tourne en UTC).
// Le planner stocke weekStart = date ISO du lundi minuit local → selon le fuseau du
// client au moment de l'enregistrement, ça donne le lundi OU le dimanche en UTC ;
// on interroge donc les deux variantes.
function parisWeekInfo() {
  const parisNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }))
  const day = parisNow.getDay() // 0=Dim … 6=Sam
  const dayIdx = (day + 6) % 7 // 0=Lun … 6=Dim (convention planner)
  const monday = new Date(parisNow)
  monday.setDate(parisNow.getDate() + (day === 0 ? -6 : 1 - day))
  const iso = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`
  const mondayUTC = new Date(iso)
  const sundayUTC = new Date(mondayUTC.getTime() - 86400000)
  return { dayIdx, weekStartCandidates: [sundayUTC, mondayUTC], weekBegin: sundayUTC, monday: mondayUTC }
}


// ── Échelle typographique de la page d'accueil ──────────────────────────────
// Trois niveaux seulement, pour que la page se lise d'un coup d'œil :
//   1. le titre héros (serif, casse naturelle)
//   2. les libellés de section (casse normale)
//   3. les micro-libellés en capitales (date, eyebrow, badges, CTA)
// Les micro-libellés partageaient auparavant six interlettrages différents
// (0.02 → 0.18em) : tout est ramené ici à une seule valeur.
const SECTION_LABEL: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: '0.01em',
  color: 'var(--text-muted)',
  margin: 0,
}

const SECTION_LABEL_GOLD: React.CSSProperties = {
  ...SECTION_LABEL,
  color: 'var(--gold-dim)',
}

// Capitales : interlettrage unique, indispensable pour rester lisible en petit.
const MICRO: React.CSSProperties = {
  fontSize: 'var(--fs-micro)',
  fontWeight: 800,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
}

export default async function DashboardPage() {
  await syncAttributesFromDb()
  const hour = new Date().getHours()
  const greeting = getGreeting(hour)
  const dateStr = formatDate()

  const user = await getCurrentUser()
  const displayName = user
    ? (user.firstName?.trim() || getDisplayName(user.email))
    : null

  const monthBegin = new Date()
  monthBegin.setDate(1)
  monthBegin.setHours(0, 0, 0, 0)
  const { dayIdx, weekStartCandidates, weekBegin, monday } = parisWeekInfo()

  // Un seul aller-retour : ces neuf requêtes sont indépendantes entre elles et
  // ne dépendent que de `user`. Les enchaîner en quatre vagues successives
  // multipliait la latence réseau par quatre sur la page d'accueil.
  type RecentSession = { id: string; doneAt: Date; workout: { id: string; name: string; duration: number | null; movements: { movement: { bioType: string } }[] } }
  type MonthSession = { workout: { duration: number | null } | null }
  type WeekPlanResult = { entries: { id: string; dayOfWeek: number; order: number; workout: { id: string; name: string; duration: number | null; movements: { id: string; movement: { bioType: string } }[] } }[] } | null
  type SiteContentRow = { id: string; key: string; title: string | null; body: string; active: boolean; updatedAt: Date }
  type ResourceRow = { id: string; title: string; url: string; source: string; category: string; order: number; createdAt: Date }

  // Le tuple entier est casté en une fois plutôt que chaque promesse
  // individuellement : sur ce Promise.all à 11 éléments mêlant des types
  // Prisma profondément imbriqués, TS abandonnait l'inférence tuple-par-tuple
  // et retombait sur un type homogène `any`/`unknown` pour TOUTES les
  // positions déstructurées (pas seulement celle en cause).
  const [
    movementCount, workoutCount, templateCount, bioStats,
    recentSessions, monthSessions,
    weekPlan, weekSessionCount, siteContents, resources,
  ] = await Promise.all([
    prisma.movement.count(),
    prisma.workout.count(),
    prisma.workoutTemplate.count(),
    prisma.movement.groupBy({ by: ['bioType'], _count: true }) as Promise<{ bioType: string; _count: number }[]>,
    // `.catch((): never[] => [])` plutôt que `.catch(() => [])` : un tableau vide
    // littéral sans contexte s'infère `any[]`, et `any` contamine toute l'union
    // du ternaire — perdant le typage de tout ce bloc et de ce qui en dépend.
    user ? prisma.workoutSession.findMany({
      where: { userId: user.id },
      take: 5,
      orderBy: { doneAt: 'desc' },
      include: { workout: { select: { id: true, name: true, duration: true, movements: { select: { movement: { select: { bioType: true } } } } } } },
    }).catch((): never[] => []) : Promise.resolve([] as never[]),
    user ? prisma.workoutSession.findMany({
      where: { userId: user.id, doneAt: { gte: monthBegin } },
      include: { workout: { select: { duration: true } } },
    }).catch((): never[] => []) : Promise.resolve([] as never[]),
    user ? prisma.weekPlan.findFirst({
      where: { userId: user.id, weekStart: { in: weekStartCandidates } },
      include: {
        entries: {
          orderBy: [{ dayOfWeek: 'asc' }, { order: 'asc' }],
          include: { workout: { select: { id: true, name: true, duration: true, movements: { select: { id: true, movement: { select: { bioType: true } } } } } } },
        },
      },
    }).catch(() => null) : Promise.resolve(null) as Promise<({ entries: { id: string; dayOfWeek: number; order: number; workout: { id: string; name: string; duration: number | null; movements: { id: string; movement: { bioType: string } }[] } }[] }) | null>,
    user ? prisma.workoutSession.count({ where: { userId: user.id, doneAt: { gte: weekBegin } } }).catch(() => 0) : Promise.resolve(0),
    prisma.siteContent.findMany({ where: { active: true } }).catch((): never[] => []),
    prisma.resource.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'desc' }], take: 3 }).catch((): never[] => []),
  ]) as [
    number, number, number, { bioType: string; _count: number }[],
    RecentSession[], MonthSession[],
    WeekPlanResult, number, SiteContentRow[], ResourceRow[],
  ]

  // Le corps vide est exclu : l'admin peut laisser un contenu actif en ayant
  // effacé son texte, et le panneau se rendait alors vide, titre compris.
  const textContents = siteContents.filter(c => c.key !== 'resources' && c.body.trim())
  const resourcesEnabled = siteContents.some(c => c.key === 'resources')

  // Depuis quand, et non combien de jours d’affilee : un compteur de serie
  // retombe a zero apres deux semaines d’arret et accueille le retour par un
  // reproche. Le fait brut ne juge rien et reste vrai un mauvais jour.
  const daysSince = recentSessions[0]
    ? Math.floor((Date.now() - new Date(recentSessions[0].doneAt).getTime()) / 86_400_000)
    : null
  const monthMinutes = monthSessions.reduce((sum, s) => sum + (s.workout?.duration || 0), 0)
  const monthHours = Math.round(monthMinutes / 60)
  const weekEntries = weekPlan?.entries ?? []
  const DAY_LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
  // Horizon du héros : toute la semaine à partir d'aujourd'hui (jamais le passé,
  // dayOfWeek < dayIdx), première occurrence trouvée — pas seulement "aujourd'hui".
  // weekEntries est déjà trié par dayOfWeek puis order (requête Prisma), donc [0]
  // est bien la plus proche dans le temps.
  const restOfWeek = weekEntries.filter(e => e.dayOfWeek >= dayIdx)
  const heroEntry = restOfWeek[0]
  const heroIsToday = heroEntry?.dayOfWeek === dayIdx

  // « Prochaines séances » : le reste de la semaine après le héros.
  const upcomingEntries = restOfWeek.filter(e => e.id !== heroEntry?.id).slice(0, 4)

  const maxBio = Math.max(...bioStats.map(s => s._count), 1)

  // Ring hebdo : circonférence r=40 → 2πr ≈ 251.2
  const ringCirc = 251.2
  const ringPct = Math.min(weekSessionCount / WEEK_GOAL, 1)
  const ringDash = `${(ringCirc * ringPct).toFixed(1)} ${ringCirc.toFixed(1)}`

  const heroBioTypes = heroEntry
    ? Array.from(new Set(heroEntry.workout.movements.map(m => m.movement.bioType))).slice(0, 3)
    : []

  const MONTH_LABELS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
  const heroDate = heroEntry ? new Date(monday.getTime() + heroEntry.dayOfWeek * 86400000) : null
  const heroDateLabel = heroDate
    ? `${DAY_LABELS[heroEntry!.dayOfWeek]} ${heroDate.getDate()} ${MONTH_LABELS[heroDate.getMonth()]}`
    : null

  return (
    <>
      <div className="page">

        <ResumeSessionBanner />

        {/* ── Hero : séance du jour ────────────────────────────────── */}
        <div className="hero-today surface-dark" style={{
          position: 'relative',
          background: 'var(--grain-card), radial-gradient(120% 100% at 10% -10%, rgba(255,255,255,0.07), transparent 55%), linear-gradient(160deg, #38383C 0%, #2A2A2D 55%, #1F1F22 100%)',
          padding: '28px 32px 32px 32px',
          marginBottom: 32,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          minHeight: 380,
        }}>
          {/* logo en filigrane */}
          <svg style={{ position: 'absolute', right: -78, bottom: -104, pointerEvents: 'none' }} width="392" height="392" viewBox="0 0 100 100" fill="none" opacity={0.075}>
            <circle cx="50" cy="50" r="40" stroke="#F4F4F5" strokeWidth="4.5" />
            <line x1="50" y1="14" x2="19" y2="74" stroke="#F4F4F5" strokeWidth="4.5" strokeLinecap="round" />
            <line x1="50" y1="14" x2="81" y2="74" stroke="#F4F4F5" strokeWidth="4.5" strokeLinecap="round" />
          </svg>
          {/* fondu vers le fond de page */}
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 90, background: 'linear-gradient(180deg, rgba(31,31,34,0) 0%, rgba(31,31,34,0.85) 100%)', pointerEvents: 'none' }} />

          {/* ligne du haut : date + salutation / ring */}
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ ...MICRO, color: 'var(--text-dim)' }}>{dateStr}</span>
              <span style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--text-primary)' }}>
                {greeting}{displayName && <span style={{ color: 'var(--gold)', fontWeight: 700 }}> {displayName}</span>}
              </span>
            </div>
            {user && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ position: 'relative', width: 76, height: 76, flexShrink: 0 }}>
                  <svg width="76" height="76" viewBox="0 0 92 92">
                    <circle cx="46" cy="46" r="40" fill="none" stroke="var(--track)" strokeWidth="5" />
                    <circle cx="46" cy="46" r="40" fill="none" stroke="var(--gold)" strokeWidth="5" strokeLinecap="round" strokeDasharray={ringDash} transform="rotate(-90 46 46)" />
                  </svg>
                  <div style={{ position: 'absolute', top: 0, left: 0, width: 76, height: 76, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                    <span className="display tnum" style={{ fontSize: 22, color: 'var(--text-primary)', lineHeight: 1 }}>
                      {weekSessionCount}<span style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-body)' }}>/{WEEK_GOAL}</span>
                    </span>
                    <span style={{ ...MICRO, fontSize: 8, color: 'var(--text-dim)' }}>semaine</span>
                  </div>
                </div>
                <Link href="/profile" title="Mon profil" style={{ textDecoration: 'none', flexShrink: 0 }}>
                  <div className="avatar-btn" style={{
                    width: 44, height: 44, borderRadius: '50%',
                    overflow: 'hidden',
                    background: 'var(--bg-elevated)',
                    border: '2px solid var(--gold-border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 16, fontWeight: 700, color: 'var(--gold)',
                    cursor: 'pointer',
                    transition: 'border-color 0.15s, box-shadow 0.15s',
                  }}>
                    {user.avatarUrl
                      ? <img src={user.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : ((user.firstName?.[0] ?? '') + (user.lastName?.[0] ?? '')).toUpperCase() || user.email[0].toUpperCase()
                    }
                  </div>
                </Link>
              </div>
            )}
          </div>

          {/* corps : eyebrow + titre + meta + CTA */}
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 24, height: 2, background: 'var(--crimson-bright)' }} />
              <span style={{ ...MICRO, color: 'var(--crimson-bright)' }}>
                {heroEntry ? (heroIsToday ? 'Séance du jour' : 'Prochaine séance') : 'Aucune séance planifiée'}
              </span>
            </div>

            {/* Capitales en Plex Condensed, comme tout titre d'écran (règle h1 de
                globals.css) : la condensée est dessinée pour ça, là où le serif
                Newsreader d'avant faisait se télescoper les lettres. */}
            <h1 className="display hero-title" style={{ margin: 0, fontSize: 40, lineHeight: 1.05, letterSpacing: '0.005em', color: 'var(--text-primary)' }}>
              {heroEntry ? heroEntry.workout.name : 'Forge ta séance'}
            </h1>
            {heroDateLabel && (
              <span style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--text-muted)', marginTop: -8 }}>
                {heroDateLabel}
              </span>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
              {heroEntry && (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15.5 14" /></svg>
                    <span style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--text-muted)' }}>{heroEntry.workout.duration ? `${heroEntry.workout.duration} min` : '—'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round"><path d="M4 9 v6 M20 9 v6 M7 7 v10 M17 7 v10 M7 12 h10" /></svg>
                    <span style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--text-muted)' }}>{heroEntry.workout.movements.length} mouvements</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {heroBioTypes.map(bt => (
                      <span key={bt} style={{ ...MICRO, fontSize: 10, padding: '3px 10px', border: `1px solid ${BIO_TYPE_COLORS[bt] || 'var(--gold-border)'}`, color: BIO_TYPE_COLORS[bt] || 'var(--gold)' }}>
                        {bt}
                      </span>
                    ))}
                  </div>
                </>
              )}
              <div style={{ flexGrow: 1 }} />
              {heroEntry ? (
                <Link href={`/workouts/${heroEntry.workout.id}/active`} style={{ textDecoration: 'none' }}>
                  <div className="cta-crimson" style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    background: 'var(--crimson)',
                    padding: '16px 36px',
                    cursor: 'pointer',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.5), 0 8px 20px -6px rgba(0,0,0,0.6)',
                  }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="var(--on-accent)"><polygon points="6 4 20 12 6 20 6 4" /></svg>
                    <span style={{ ...MICRO, fontSize: 13, color: 'var(--on-accent)' }}>
                      Démarrer
                    </span>
                  </div>
                </Link>
              ) : (
                <div style={{ display: 'flex', gap: 10 }}>
                  <Link href="/library" style={{ textDecoration: 'none' }}>
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      border: '1px solid var(--border-plus)',
                      padding: '15px 28px',
                      cursor: 'pointer',
                    }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-primary)" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><line x1="16.5" y1="16.5" x2="21" y2="21" /></svg>
                      <span style={{ ...MICRO, fontSize: 13, color: 'var(--text-primary)' }}>
                        Explorer
                      </span>
                    </div>
                  </Link>
                  <Link href="/generator" style={{ textDecoration: 'none' }}>
                    <div className="cta-crimson" style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      background: 'var(--crimson)',
                      padding: '16px 36px',
                      cursor: 'pointer',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.5), 0 8px 20px -6px rgba(0,0,0,0.6)',
                    }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="var(--on-accent)"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
                      <span style={{ ...MICRO, fontSize: 13, color: 'var(--on-accent)' }}>
                        Forger
                      </span>
                    </div>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Contenus éditables (Admin > Contenus) ───────────────── */}
        {/* "resources" a sa propre carte (widget de liens, pas de texte libre) :
            elle ne rejoint pas cette grille de contenus texte. */}
        {textContents.length > 0 && (
          <div className="r-grid-2" style={{ display: 'grid', gridTemplateColumns: textContents.length === 1 ? '1fr' : '1fr 1fr', gap: 16, marginBottom: 32 }}>
            {textContents.map(c => (
              <div key={c.id} style={{ background: 'var(--grain-card), var(--card-surface)', borderRadius: 'var(--r-md)', padding: '20px 24px', boxShadow: 'var(--card-lift-sm)' }}>
                {c.title && <p style={{ ...SECTION_LABEL_GOLD, marginBottom: 10 }}>{c.title}</p>}
                <p style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-muted)', margin: 0, whiteSpace: 'pre-wrap' }}>{c.body}</p>
              </div>
            ))}
          </div>
        )}

        {/* ── Ressources utiles (widget, indépendant du toggle des contenus texte) ── */}
        {resourcesEnabled && resources.length > 0 && (
          <div style={{ marginBottom: 32, background: 'var(--grain-card), var(--card-surface)', borderRadius: 'var(--r-md)', overflow: 'hidden', boxShadow: 'var(--card-lift-sm)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px 12px 20px' }}>
              <p style={{ ...SECTION_LABEL_GOLD, margin: 0 }}>Ressources utiles</p>
              <Link href="/resources" style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--text-muted)' }}>Tout voir →</Link>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {resources.map((r, i) => (
                <a key={r.id} href={r.url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 20px', borderTop: '1px solid var(--border)', textDecoration: 'none' }}>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span>
                    <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-dim)' }}>{r.source}</span>
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* ── Prochaines séances (seulement si quelque chose est planifié) ── */}
        {upcomingEntries.length > 0 && (
          <div style={{ marginBottom: 32 }}>
            <p style={SECTION_LABEL_GOLD}>Prochaines séances</p>
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 12, background: 'var(--bg-card)', border: '1px solid var(--border-cartouche)' }}>
              {upcomingEntries.map((entry, i) => (
                <Link key={entry.id} href={`/workouts/${entry.workout.id}`} style={{ textDecoration: 'none' }}>
                  <div className="workout-row" style={{
                    display: 'flex', alignItems: 'center', gap: 16,
                    padding: '14px 20px',
                    borderTop: i > 0 ? '1px solid var(--border)' : 'none',
                    cursor: 'pointer',
                  }}>
                    <span style={{ ...MICRO, fontSize: 10, color: 'var(--gold)', width: 82, flexShrink: 0 }}>
                      {entry.dayOfWeek === dayIdx ? "Aujourd'hui" : DAY_LABELS[entry.dayOfWeek]}
                    </span>
                    <span style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--text-primary)', flexGrow: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.workout.name}
                    </span>
                    {entry.workout.duration && (
                      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', flexShrink: 0 }}>{entry.workout.duration} min</span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* ── Stats ────────────────────────────────────────────── */}
        <div className="r-grid-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 40 }}>
          {[
            { value: workoutCount, label: 'Séances', gold: false },
            { value: daysSince ?? '—', label: daysSince === 1 ? 'Jour depuis la dernière' : 'Jours depuis la dernière', gold: false },
            { value: movementCount, label: 'Mouvements', gold: false },
            { value: user ? monthHours : templateCount, label: user ? 'Heures ce mois-ci' : 'Templates', gold: false },
          ].map(({ value, label, gold }) => (
            <div key={label} className="r-stat-cell" style={{
              background: 'var(--grain-card), var(--card-surface)',
              borderRadius: 'var(--r-md)',
              padding: '24px 28px',
              borderTop: gold ? `2px solid var(--gold)` : '2px solid transparent',
              boxShadow: 'var(--card-lift-sm)',
            }}>
              <div className="display r-stat-num tnum" style={{ fontSize: 44, lineHeight: 1, color: gold ? 'var(--gold)' : 'var(--text-primary)' }}>
                {value}
              </div>
              <div style={{ ...SECTION_LABEL, marginTop: 10, color: 'var(--text-muted)' }}>
                {label}
              </div>
            </div>
          ))}
        </div>

        {/* ── Corps 2 colonnes ─────────────────────────────────── */}
        <div className="r-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'start' }}>

          {/* Campagnes récentes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <p style={SECTION_LABEL_GOLD}>Dernières séances</p>
              {recentSessions.length > 0 && (
                <Link href="/workouts" style={{ fontSize: 13, color: 'var(--gold-dim)', textDecoration: 'none', letterSpacing: '0.02em', fontWeight: 600 }}>
                  Tout voir →
                </Link>
              )}
            </div>

            {recentSessions.length > 0 ? (
              <div style={{ background: 'var(--grain-card), var(--card-surface)', borderRadius: 'var(--r-md)', overflow: 'hidden', boxShadow: 'var(--card-lift-sm)' }}>
                {recentSessions.map((s, i) => {
                  const bioTypes = Array.from(new Set(s.workout.movements.map(m => m.movement.bioType)))
                  const dominant = bioTypes[0]
                  const barColor = BIO_TYPE_COLORS[dominant] || 'var(--gold)'
                  const doneStr = new Date(s.doneAt).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
                  return (
                    <Link key={s.id} href={`/workouts/${s.workout.id}`} style={{ textDecoration: 'none' }}>
                      <div className="workout-row" style={{
                        padding: '14px 20px',
                        display: 'flex', alignItems: 'center', gap: 14,
                        borderTop: i > 0 ? '1px solid var(--border)' : 'none',
                        transition: 'background 0.15s', cursor: 'pointer',
                      }}>
                        <div style={{ width: 3, height: 28, background: barColor, flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {s.workout.name}
                          </div>
                          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginTop: 2 }}>
                            {doneStr}{s.workout.duration ? ` · ${s.workout.duration} min` : ''}
                          </div>
                        </div>
                        <span style={{ ...MICRO, fontSize: 10, padding: '2px 9px', border: '1px solid color-mix(in srgb, var(--cypress-light) 40%, transparent)', color: 'var(--cypress-light)', flexShrink: 0 }}>
                          Accomplie
                        </span>
                      </div>
                    </Link>
                  )
                })}
              </div>
            ) : (
              <div style={{ padding: '32px 20px', textAlign: 'center', borderRadius: 'var(--r-md)', background: 'var(--bg-card)' }}>
                <span style={{ fontSize: 13, color: 'var(--text-dim)' }}>Aucune séance accomplie pour l&apos;instant</span>
              </div>
            )}

            {/* CTA secondaire */}
            <Link href="/generator" style={{ textDecoration: 'none' }}>
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                background: 'var(--gold-ghost)', border: '1px solid var(--gold-border)',
                padding: '16px 20px', cursor: 'pointer', borderRadius: 'var(--r-md)',
              }} className="cta-ghost-gold">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
                  <span className="display" style={{ fontSize: 'var(--fs-lg)', color: 'var(--gold)' }}>Forger une nouvelle séance</span>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
              </div>
            </Link>
          </div>

          {/* Répartition de la bibliothèque de mouvements */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={SECTION_LABEL_GOLD}>Mouvements par type</p>
            <div style={{ background: 'var(--grain-card), var(--card-surface)', borderRadius: 'var(--r-md)', padding: '24px 28px', boxShadow: 'var(--card-lift-sm)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {bioStats.sort((a, b) => b._count - a._count).map(stat => {
                  const pct = Math.round((stat._count / maxBio) * 100)
                  const color = BIO_TYPE_COLORS[stat.bioType] || 'var(--text-muted)'
                  return (
                    <div key={stat.bioType}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                        <span style={{ fontSize: 'var(--fs-body)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ opacity: 0.7 }}><TypeIcon type={stat.bioType} fallback={BIO_TYPE_ICONS[stat.bioType]} /></span>
                          {stat.bioType}
                        </span>
                        <span className="display tnum" style={{ fontSize: 16, color }}>
                          {stat._count}
                        </span>
                      </div>
                      <div style={{ height: 4, background: 'var(--border-plus)' }}>
                        <div style={{ height: '100%', background: color, width: `${pct}%`, transition: 'width 0.6s ease' }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ── État vide ─────────────────────────────────────────── */}
        {workoutCount === 0 && (
          <div style={{ padding: '80px 0', textAlign: 'center' }}>
            <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.01em', color: 'var(--text-dim)', marginBottom: 24 }}>
              Aucune séance encore
            </div>
            <Link href="/generator" style={{ textDecoration: 'none' }}>
              <button style={{ ...MICRO, fontSize: 'var(--fs-sm)', padding: '12px 32px', background: 'var(--crimson)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer' }}>
                Commencer
              </button>
            </Link>
          </div>
        )}

      </div>

      <style>{`
        .cta-crimson:hover { filter: brightness(1.12); transform: translateY(-2px) scale(1.005); box-shadow: 0 2px 3px rgba(0,0,0,0.5), 0 12px 24px -8px rgba(0,0,0,0.6); }
        .cta-ghost-gold:hover { background: var(--gold-ghost) !important; }
        .hero-today { border-radius: var(--r-lg); }
        .hero-today .cta-crimson, .hero-today a > div { border-radius: var(--r-sm); }
        .workout-row:hover { background: var(--bg-elevated) !important; }
        .avatar-btn:hover { border-color: var(--gold) !important; box-shadow: 0 0 0 3px var(--gold-ghost) !important; }
        @media (max-width: 720px) {
          .hero-today { min-height: 460px; padding: 24px 20px 28px 20px !important; }
          .hero-title { font-size: 30px !important; }
          /* Plex est plus large que Karla : à 375 px les deux CTA ne tenaient plus côte à côte. */
          .hero-today .cta-crimson, .hero-today a > div:not(.avatar-btn) { padding-left: 20px !important; padding-right: 20px !important; }
          .r-grid-4 { grid-template-columns: repeat(2, 1fr) !important; }
          .r-grid-2 { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </>
  )
}
