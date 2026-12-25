import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const metadata: Metadata = {
  metadataBase: new URL(production ? `https://${production}` : "http://localhost:3000"),
  title: { default: "SynthMove-ETH: synthetic city mobility twin", template: "%s | SynthMove-ETH" },
  description: "Synthetic populations for Zurich and Yogyakarta: people who do not exist, travelling a real multimodal network, with electric cars that run empty and links that can fail.",
};
export const viewport: Viewport = { themeColor: "#07090e", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
