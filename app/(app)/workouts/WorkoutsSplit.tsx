'use client'
import { useSyncExternalStore } from 'react'
import { useSelectedLayoutSegments } from 'next/navigation'
import WorkoutsRail from './WorkoutsRail'

// Fiche de séance sur grand écran : la liste à gauche, la fiche à droite.
//
// Posé dans le layout de /workouts plutôt que dans la page de la fiche : il
// reste monté quand on passe d'une séance à l'autre, la liste n'est donc
// chargée qu'une fois. La route /workouts/[id] ne change pas : l'adresse d'une
// fiche reste partageable et le retour arrière suit l'historique normal.
//
// Seule la fiche elle-même est concernée (un segment sous /workouts) : la
// liste complète, la séance active et l'impression rendent leurs enfants tels
// quels.
//
// L'emplacement de la colonne est toujours rendu (le CSS décide de l'afficher,
// voir .wsplit dans globals.css) pour que le HTML serveur et le premier rendu
// client soient identiques ; son CONTENU n'est monté qu'au-dessus du seuil, ce
// qui évite au téléphone de charger une liste qu'il ne montre pas.
const LARGE = '(min-width: 1200px)'

function subscribe(cb: () => void) {
  const mq = window.matchMedia(LARGE)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

export default function WorkoutsSplit({ children }: { children: React.ReactNode }) {
  const segments = useSelectedLayoutSegments()
  const large = useSyncExternalStore(subscribe, () => window.matchMedia(LARGE).matches, () => false)
  if (segments.length !== 1) return <>{children}</>
  const id = segments[0]
  return (
    <div className="wsplit">
      <aside className="wsplit-rail" aria-label="Autres séances">
        {large && <WorkoutsRail currentId={id} />}
      </aside>
      <div className="wsplit-main">{children}</div>
    </div>
  )
}
