import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed, EB_Garamond } from "next/font/google";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import { ToastProvider } from "@/components/Toast";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import "./globals.css";

// Charte Titane : IBM Plex Sans pour le texte. Graisses réellement utilisées,
// mesurées dans le code : 700, 600, 800, 400 (corps de texte). Plex s'arrête à
// 700 : les 800 posés en ligne retombent sur 700. Chaque graisse est un woff2
// de plus à télécharger avant le premier rendu — ce qui se paie cher hors wifi.
// Le nom de variable --font-inter est historique : lu partout, on le garde.
const inter = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

// Display — IBM Plex Sans Condensed, en capitales pour les titres d'écran
// et les gros chiffres (voir .display / h1 / .r-stat-num dans globals.css).
const fraunces = IBM_Plex_Sans_Condensed({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
});

// Logotype seul. IBM Plex Sans et sa version condensée ne portent aucun glyphe grec : sans cette
// police, le mot se rendrait dans une serif systeme, differente a chaque OS.
// Sous-ensembles grec + grec etendu uniquement (l’esprit doux de ἀ vit dans
// greek-ext) : deux woff2 minuscules, aucun glyphe latin duplique.
const brandFont = EB_Garamond({
  subsets: ["greek", "greek-ext"],
  weight: ["500"],
  variable: "--font-brand",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ARETE",
  description: "Training system powered by movement intelligence",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "ARETE" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#1B1B1E",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`h-full ${inter.variable} ${fraunces.variable} ${brandFont.variable}`}>
      <head>
        {/* Les couvertures de séance et les vignettes de la bibliothèque
            viennent toutes de ce domaine. Ouvrir la connexion pendant l'analyse
            du document évite de payer DNS + TLS au moment où la première image
            entre dans le champ — plusieurs centaines de millisecondes en 4G. */}
        <link rel="preconnect" href="https://i.ytimg.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://i.ytimg.com" />
        {/* Couvertures de séance choisies par les auteurs (Google Drive). */}
        <link rel="preconnect" href="https://lh3.googleusercontent.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://lh3.googleusercontent.com" />
      </head>
      <body className="min-h-full flex">
        <ServiceWorkerRegister />
        {/* <AttributesSync/> a été déplacé dans app/(app)/layout.tsx, qui peut
            lui passer le référentiel déjà chargé côté serveur. Ici, il partait
            systématiquement chercher /api/attributes au montage — y compris sur
            la page de connexion et les pages d'invitation, qui n'utilisent
            aucune valeur de référentiel. */}
        <ToastProvider>
          <ConfirmProvider>{children}</ConfirmProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
