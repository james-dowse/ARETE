import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkoutOwner } from '@/lib/authz'

// POST: ajoute un mouvement à un workout (optionnellement dans un bloc), en fin de liste
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const authz = await requireWorkoutOwner(id)
  if (!authz.ok) return authz.response
  const body = await req.json()
  const { movementId, blockId, sets, reps, duration, rest, order } = body
  if (!movementId) return NextResponse.json({ error: 'movementId requis' }, { status: 400 })

  if (blockId) {
    const block = await prisma.workoutBlock.findUnique({ where: { id: blockId }, select: { workoutId: true } })
    if (!block || block.workoutId !== id) return NextResponse.json({ error: 'Bloc introuvable' }, { status: 404 })
  }

  // Le rang, s'il est fourni, fait foi. L'éditeur envoie ses ajouts EN PARALLÈLE
  // avec le rang final de chacun : « dernier + 1 » calculé ici, chaque requête
  // lisait le même dernier avant qu'aucune n'ait écrit — d'où des rangs en
  // double — et le prenait à la fin de toute la séance, si bien qu'un exercice
  // ajouté au bloc 1 passait après le bloc 3 et que la séance active sautait
  // d'un bloc à l'autre en pleine descente. « Dernier + 1 » ne reste qu'un repli
  // pour un ajout isolé.
  const last = Number.isInteger(order) ? null : await prisma.workoutMovement.findFirst({
    where: { workoutId: id },
    orderBy: { order: 'desc' },
    select: { order: true },
  })

  const created = await prisma.workoutMovement.create({
    data: {
      workoutId: id,
      movementId,
      blockId: blockId ?? null,
      order: Number.isInteger(order) ? order : (last?.order ?? -1) + 1,
      sets: sets ?? 2,
      reps: reps ?? '10',
      duration: duration ?? null,
      rest: rest ?? null,
    },
    include: { movement: true },
  })

  return NextResponse.json(created, { status: 201 })
}
