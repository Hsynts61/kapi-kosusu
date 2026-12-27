import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PwaRegister } from "@/components/PwaRegister";
import { LanguageProvider } from "@/lib/i18n";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kapı Koşusu 3D — Gate Runner, Mob Cannon & King Defense",
  description:
    "Doğru matematik kapılarından geç, ordunu büyüt, Kızıl Kale'yi yık ve Kral Savunması'nda kulelerini kur! Mobil öncelikli, 60 FPS 3D web oyunu.",
  applicationName: "Kapı Koşusu 3D",
  metadataBase: new URL("https://kapi-kosusu.vercel.app"),
  openGraph: {
    type: "website",
    title: "Kapı Koşusu 3D — 3'ü 1 Arada 3D Aksiyon & Savunma Oyunu",
    description:
      "Kapı Koşusu, Ordu Topu ve Kral Savunması modlarıyla 60 FPS 3D mobil web oyunu!",
    url: "https://kapi-kosusu.vercel.app",
    siteName: "Kapı Koşusu 3D",
    images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Kapı Koşusu 3D" }],
    locale: "tr_TR",
    alternateLocale: ["en_US"],
  },
  twitter: {
    card: "summary",
    title: "Kapı Koşusu 3D",
    description: "60 FPS 3D Gate Runner, Mob Cannon & King Defense web game.",
    images: ["/icon-512.png"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Kapı Koşusu 3D",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#020617",
};

const VIDEO_GAME_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "VideoGame",
  name: "Kapı Koşusu 3D",
  alternateName: "Gate Runner 3D",
  url: "https://kapi-kosusu.vercel.app",
  genre: ["Action", "Arcade", "Tower Defense"],
  playMode: "SinglePlayer",
  applicationCategory: "Game",
  operatingSystem: "Web Browser, Android, iOS",
  inLanguage: ["tr", "en"],
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="h-full overflow-hidden bg-slate-950 font-sans text-white">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(VIDEO_GAME_JSON_LD) }}
        />
        <ErrorBoundary>
          <LanguageProvider>
            <PwaRegister />
            {children}
          </LanguageProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
