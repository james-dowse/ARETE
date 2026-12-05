import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser, requireWorkoutReader } from '@/lib/authz'
import { loadForCopy, writeBlocks, type CopyBlock } from '@/lib/workout-copy'

// Créer une séance en mettant bout à bout des séances existantes.
//
// Les séances sources ne sont pas touchées : on écrit une NOUVELLE séance, à
// l'utilisateur, comme « Dupliquer » le fait pour une seule. Chaque source
// arrive sous une SECTION à son nom — c'est l'usage même des sections : une
// séance combinée de trois séances reste lisible comme trois parties, au lieu
// d'une suite de quinze blocs sans repère. Un bloc qui avait déjà sa section
// la garde, préfixée du nom de sa séance (voir plus bas).
//
// Les mouvements hors bloc d'une source sont regroupés dans un bloc à son nom.
// Recopiés tels quels, ils tomberaient dans « hors bloc » de la séance combinée,
// détachés de la partie d'où ils viennent.
//
// La même séance peut figurer deux fois (« Abdos » au début et à la fin) : rien
// ne l'interdit, et les blocs recopiés reçoivent de nouveaux identifiants.
export async function POST(req: NextRequest) {
  const authz = await requireUser()
  if (!authz.ok) return authz.response

  const body = await req.json().catch(() => null) as { ids?: unknown; name?: unknown } | null
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === 'string' && x.length > 0) : []
  if (ids.length < 2) {
    return NextResponse.json({ error: 'Il faut au moins deux séances à combiner' }, { status: 400 })
  }
  if (ids.length > 10) {
    return NextResponse.json({ error: 'Dix séances au plus' }, { status: 400 })
  }

  // Même garde que « Dupliquer » : on ne combine que ce qu'on a le droit de
  // lire. Sans elle, l'identifiant d'une séance privée d'un autre compte
  // suffirait à en recopier le contenu chez soi.
  for (const id of new Set(ids)) {
    const lecture = await requireWorkoutReader(id)
    if (!lecture.ok) return lecture.response
  }

  const sources = await Promise.all(ids.map(id => loadForCopy(id)))
  if (sources.some(s => !s)) return NextResponse.json({ error: 'Séance introuvable' }, { status: 404 })

  const blocks: CopyBlock[] = []
  const movements: Parameters<typeof writeBlocks>[2]['movements'] = []
  let ordreBloc = 0
  let ordreMvt = 0

  sources.forEach((src, k) => {
    const s = src!
    const section = s.name.trim().toUpperCase()
    // Les identifiants de blocs doivent être uniques dans le contenu écrit : une
    // séance présente deux fois aurait sinon deux blocs au même id, et writeBlocks
    // rattacherait les mouvements des deux au second.
    const idBloc = (id: string) => `${k}:${id}`

    for (const b of [...s.blocks].sort((a, c) => a.order - c.order)) {
      // Un bloc déjà en section garde son regroupement, préfixé de la séance
      // d'origine : « BATMAN DAY · PUSH ». Sans le préfixe, une section de la
      // source couperait la partie en deux ; sans la section, on perdrait un
      // regroupement voulu. Le moteur de coupe lit toujours « PUSH » dedans.
      blocks.push({ ...b, id: idBloc(b.id), order: ordreBloc++, section: b.section ? `${section} · ${b.section}` : section })
    }

    const connus = new Set(s.blocks.map(b => b.id))
    const orphelins = s.movements.filter(m => !m.blockId || !connus.has(m.blockId))
    const idOrphelins = `${k}:hors-bloc`
    if (orphelins.length) {
      blocks.push({
        id: idOrphelins, order: ordreBloc++, bioType: section, instructions: null,
        restAfter: null, superset: false, dropset: false, role: null, section,
      })
    }

    // Mouvements dans l'ordre des blocs puis dans leur ordre propre, pour que le
    // rang global suive la séance combinée et non l'ordre d'origine.
    const rangBloc = new Map(s.blocks.map(b => [b.id, b.order]))
    const tries = [...s.movements].sort((a, c) =>
      (rangBloc.get(a.blockId ?? '') ?? Infinity) - (rangBloc.get(c.blockId ?? '') ?? Infinity) || a.order - c.order)
    for (const m of tries) {
      const rattache = m.blockId && connus.has(m.blockId) ? idBloc(m.blockId) : idOrphelins
      movements.push({
        movementId: m.movementId, order: ordreMvt++, sets: m.sets, reps: m.reps,
        rest: m.rest, duration: m.duration, blockId: rattache,
      })
    }
  })

  const nom = typeof body?.name === 'string' && body.name.trim()
    ? body.name.trim()
    : sources.map(s => s!.name).join(' + ')

  const created = await prisma.$transaction(async txArg => {
    // Même contournement que dans app/api/workouts/[id]/duplicate/route.ts
    // (type du client de transaction de Prisma 7 sous TS strict).
    const tx = txArg as unknown as typeof prisma
    const w = await tx.workout.create({ data: { name: nom, userId: authz.userId } })
    await writeBlocks(tx, w.id, { blocks, movements })
    return w
  })

  return NextResponse.json({ id: created.id, name: created.name }, { status: 201 })
}
