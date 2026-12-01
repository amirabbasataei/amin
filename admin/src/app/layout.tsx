import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "@fontsource-variable/estedad/index.css";
import "./globals.css";
import { t } from "@/copy/fa";
import { Providers } from "@/features/shell/Providers";

export const metadata: Metadata = {
  title: t.appName,
  description: "پنل داخلی مدیریت امین",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The CSP nonce (src/proxy.ts) only exists per request, so every page must render dynamically.
  await connection();
  return (
    <html lang="fa" dir="rtl">
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
