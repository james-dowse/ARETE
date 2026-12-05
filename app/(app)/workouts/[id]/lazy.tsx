'use client'
import dynamic from 'next/dynamic'

// Composants de la fiche de séance qui ne s'affichent que sur action (mode
// édition, fenêtres). Les charger à la demande évite d'embarquer l'éditeur
// riche et les fenêtres dans le JavaScript d'une simple lecture.
//
// RichEditor apparaît dans la page même (description, consignes de bloc) : son
// remplaçant garde une hauteur proche, sinon la page saute au chargement.
export const RichEditor = dynamic(() => import('@/components/RichEditor'), {
  ssr: false,
  loading: () => (
    <div style={{ minHeight: 60, borderRadius: 'var(--r-sm)', border: '1px solid var(--border)', background: 'var(--bg-elevated)' }} />
  ),
})

export const LibraryPicker = dynamic(() => import('@/components/LibraryPicker'), { ssr: false })
export const MovementModal = dynamic(() => import('@/components/MovementModal'), { ssr: false })
export const CutModal = dynamic(() => import('./CutModal'), { ssr: false })
export const CombineModal = dynamic(() => import('./CombineModal'), { ssr: false })
