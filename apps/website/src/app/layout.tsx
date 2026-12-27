import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { PrototypeBanner } from "@drip-sense/ui";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "Drip-Sense — Offline-First Gravity IV Monitor Concept",
    template: "%s | Drip-Sense",
  },
  description:
    "A clip-on load-cell monitor concept that alerts hospital wards before a gravity IV bag runs dry — local alarms, offline ward hub, zero patient data. Prototype only; not a medical device.",
  openGraph: {
    title: "Drip-Sense — Offline-First Gravity IV Monitor Concept",
    description:
      "Prototype engineering portal, interactive ward sandbox, and 3D CAD viewer. Not certified or approved for patient use.",
    type: "website",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="flex min-h-screen flex-col antialiased">
        <PrototypeBanner />
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
