import WorkoutsSplit from './WorkoutsSplit'

// Sur grand écran, la fiche d'une séance s'affiche à côté de la liste
// (WorkoutsSplit). Partout ailleurs sous /workouts, ce layout est transparent.
export default function WorkoutsLayout({ children }: { children: React.ReactNode }) {
  return <WorkoutsSplit>{children}</WorkoutsSplit>
}
