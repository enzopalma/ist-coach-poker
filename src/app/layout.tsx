import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "IST | Estación de Póker 6-Max · GTO, PT4 & Laboratorio",
  description:
    "Plataforma espacial de estudio y operación de póker 6-Max Cash conectada a PokerTracker 4: Sesión en Vivo, Laboratorio de Manos, Detector de Leaks, Tablas Preflop 13x13 y Sala de Estudio.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`dark ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body className="h-screen w-screen overflow-hidden bg-[#0d1117] text-[#ece7dd] font-sans antialiased selection:bg-[#d4943a]/30 selection:text-[#ece7dd]">
        {children}
      </body>
    </html>
  );
}
