import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/session'
import { isAdmin } from '@/lib/admin'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  if (!isAdmin(user.email)) return NextResponse.json({ error: 'Interdit' }, { status: 403 })

  const [
    totalUsers,
    totalWorkouts,
    totalMovements,
    totalSaved,
    totalFavorites,
    topMovements,
    workoutsByUser,
    bibliotheque,
    avecVideo,
    videosPerso,
    usageTous,
    candidats,
  ] = await Promise.all([
    prisma.invitedUser.count(),
    prisma.workout.count(),
    prisma.movement.count(),
    prisma.savedWorkout.count(),
    prisma.favoriteWorkout.count(),
    // Top 10 mouvements les plus utilisés dans les workouts
    prisma.workoutMovement.groupBy({
      by: ['movementId'],
      _count: { movementId: true },
      orderBy: { _count: { movementId: 'desc' } },
      take: 10,
    }),
    // Workouts par user (nombre de créations)
    prisma.workout.groupBy({
      by: ['userId'],
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 10,
    }),
    // ── Vidéos : remplacer petit à petit celles trouvées en ligne par les
    // miennes. La bibliothèque seulement — les mouvements « custom » créés à la
    // volée par un utilisateur ne sont pas à moi de filmer.
    prisma.movement.count({ where: { custom: false } }),
    prisma.movement.count({ where: { custom: false, videoUrl: { not: null } } }),
    prisma.movement.count({ where: { custom: false, videoUrl: { not: null }, videoPerso: true } }),
    prisma.workoutMovement.groupBy({ by: ['movementId'], _count: { movementId: true } }),
    prisma.movement.findMany({
      where: { custom: false, OR: [{ videoUrl: null }, { videoPerso: false }] },
      select: { id: true, name: true, bioType: true, videoUrl: true },
    }),
  ])

  // `groupBy` avec `orderBy` sur un agrégat casse l'inférence de type de Prisma
  // sous ce TS strict (any implicite en cascade) — annotations explicites.
  const topMoves = topMovements as { movementId: string; _count: { movementId: number } }[]
  const usersWithCounts = workoutsByUser as { userId: string | null; _count: { id: number } }[]

  // Résoudre noms des mouvements top
  const movIds = topMoves.map(m => m.movementId)
  const movNames = await prisma.movement.findMany({ where: { id: { in: movIds } }, select: { id: true, name: true, bioType: true } }) as { id: string; name: string; bioType: string }[]
  const movMap = Object.fromEntries(movNames.map(m => [m.id, m]))

  // Résoudre emails des users top
  const uIds = usersWithCounts.map(u => u.userId).filter(Boolean) as string[]
  const users = await prisma.invitedUser.findMany({ where: { id: { in: uIds } }, select: { id: true, email: true } }) as { id: string; email: string }[]
  const userMap = Object.fromEntries(users.map(u => [u.id, u.email]))

  // « À tourner en priorité » : les mouvements pas encore filmés par moi, rangés
  // par nombre d'apparitions dans les séances. Remplacer d'abord la vidéo d'un
  // exercice présent dans vingt séances vaut mieux que celle d'un exercice
  // jamais utilisé — c'est l'ordre qui fait progresser le plus vite ce que les
  // utilisateurs voient réellement.
  const usage = new Map((usageTous as { movementId: string; _count: { movementId: number } }[]).map(u => [u.movementId, u._count.movementId]))
  const aTourner = (candidats as { id: string; name: string; bioType: string; videoUrl: string | null }[])
    .map(m => ({ movement: { id: m.id, name: m.name, bioType: m.bioType }, count: usage.get(m.id) ?? 0, etat: m.videoUrl ? 'en ligne' : 'sans vidéo' }))
    .filter(m => m.count > 0)
    .sort((a, b) => b.count - a.count || a.movement.name.localeCompare(b.movement.name))
    .slice(0, 10)

  return NextResponse.json({
    videos: {
      bibliotheque, avecVideo, perso: videosPerso,
      enLigne: avecVideo - videosPerso, sansVideo: bibliotheque - avecVideo,
      aTourner,
    },
    totals: { users: totalUsers, workouts: totalWorkouts, movements: totalMovements, saved: totalSaved, favorites: totalFavorites },
    topMovements: topMoves.map(m => ({
      movement: movMap[m.movementId] ?? { id: m.movementId, name: '?', bioType: '?' },
      count: m._count.movementId,
    })),
    workoutsByUser: usersWithCounts.map(u => ({
      email: u.userId ? (userMap[u.userId] ?? u.userId) : '(anonyme)',
      count: u._count.id,
    })),
  })
}
