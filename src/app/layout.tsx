import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Clinique sous pression',
  description:
    "Jeu sérieux de gestion d'une maison de santé : accès, qualité, satisfaction, viabilité, bien-être — cinq objectifs en tension.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  )
}
