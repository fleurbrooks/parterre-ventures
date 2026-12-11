import type { Metadata, Viewport } from "next";
import { Manrope, Newsreader } from "next/font/google";
import { RegisterSW } from "@/components/RegisterSW";
import "./globals.css";

const serif = Newsreader({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-serif" });
const sans = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Parterre Ventures · The Studio", template: "%s · Parterre Ventures" },
  description: "Fleur's venture studio.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "The Studio", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#2F6B67", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU" className={`${serif.variable} ${sans.variable}`}>
      <body>
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
