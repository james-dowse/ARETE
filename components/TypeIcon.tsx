// Pictogramme d'un type de mouvement, à la place de l'émoji du référentiel.
//
// Les émojis changent de dessin d'un système à l'autre et jurent avec une
// palette sobre ; un tracé prend la couleur du texte qui l'entoure. Le
// référentiel reste éditable (Admin > Référentiels) : un type créé demain n'a
// pas de pictogramme ici, on retombe alors sur son émoji (`fallback`).
//
// Pas de hook : utilisable côté serveur comme côté client.

const cercle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

// Grille 24 × 24, trait rond. Silhouettes pour les gestes, objets pour le reste.
const TRACES: Record<string, string> = {
  // pompe
  poussee: `${cercle(19, 6, 2)}M16.5 8.5L5 15.5M15 9.5l1 8.5M5 15.5l-1.5 2.5`,
  // squat
  'bas du corps': `${cercle(11, 4.5, 2)}M11 7.5l-2 6M9 13.5h7M16 13.5l-1.5 6.5M12.5 20h4M10.5 9.5h7`,
  // traction à la barre
  tirage: `M4 3h16M8 3l2.5 6M16 3l-2.5 6${cercle(12, 7, 2)}M12 10v6M12 16l-2.5 5M12 16l2.5 5`,
  // poing sur une barre
  poigne: 'M6 10a2 2 0 012-2h8a2 2 0 012 2v5a5 5 0 01-5 5h-2a5 5 0 01-5-5zM10 8v4M14 8v4M6 14h7M2 10h4M18 10h4',
  // équilibre en V
  core: `${cercle(5, 8, 2)}M6.5 10.5L11 17M11 17l8.5-7M7.5 12.5l5-1.5M3 20h18`,
  // écart sauté
  complet: `${cercle(12, 4.5, 2)}M12 7.5v7M12 9L6.5 4.5M12 9l5.5-4.5M12 14.5L7.5 21M12 14.5l4.5 6.5`,
  // saut sur une box
  pliometrie: 'M13 15h8v6h-8zM3 21c0-10 6-13 13-9.5M12.5 8.5l3.5 3-4 2',
  // rotation autour d'une articulation
  mobilite: `M4.5 10a7.5 7.5 0 0113-3M18 3v4.5h-4.5M19.5 14a7.5 7.5 0 01-13 3M6 21v-4.5h4.5${cercle(12, 12, 1.5)}`,
  // gant
  boxing: 'M7 12V8a4 4 0 014-4h2a5 5 0 015 5v3a4 4 0 01-4 4H9a2 2 0 01-2-2zM7 13H5.5a1.5 1.5 0 010-3H7M9 16v4.5h6.5V16',
  // sac suspendu
  'sac de frappe': 'M12 2v2.5M9 7l3-2.5L15 7M8 10a3 3 0 013-3h2a3 3 0 013 3v8a3 3 0 01-3 3h-2a3 3 0 01-3-3zM8 11.5h8',
  // haltère
  'equipement special': 'M2.5 9.5v5M5.5 6.5v11M18.5 6.5v11M21.5 9.5v5M5.5 12h13',
}

// Les valeurs historiques du référentiel, en anglais, pointent sur les mêmes tracés.
const ALIAS: Record<string, string> = {
  push: 'poussee',
  pull: 'tirage',
  'lower body': 'bas du corps',
  'core focus': 'core',
  compound: 'complet',
}

function cle(type: string): string {
  const brut = type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
  return ALIAS[brut] ?? brut
}

export function aUnPictogramme(type: string): boolean {
  return cle(type) in TRACES
}

export default function TypeIcon({
  type,
  size = '1.15em',
  fallback,
  strokeWidth = 1.8,
}: {
  type: string
  size?: number | string
  // L'émoji du référentiel, affiché quand le type n'a pas de pictogramme.
  fallback?: string | null
  strokeWidth?: number
}) {
  const d = TRACES[cle(type)]
  if (!d) {
    return fallback ? <span aria-hidden="true" style={{ fontSize: typeof size === 'number' ? size : undefined, lineHeight: 1 }}>{fallback}</span> : null
  }
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, verticalAlign: '-0.18em' }}
    >
      <path d={d} />
    </svg>
  )
}
