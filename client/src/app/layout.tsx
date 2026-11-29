import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "@fontsource-variable/estedad/index.css";
import "./globals.css";
import { WalletProvider } from "@/lib/store";
import Shell from "@/components/Shell";

export const metadata: Metadata = {
  title: "امین",
  description: "همه‌ی دارایی‌ها، یک‌جا",
};
export const viewport: Viewport = { themeColor: "#1c39bb", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The CSP nonce (src/proxy.ts) only exists per request, so every page must render dynamically.
  await connection();
  return (
    <html lang="fa" dir="rtl">
      <body className="min-h-dvh bg-paper font-sans text-[15.5px] leading-7 text-ink antialiased">
        <WalletProvider>
          <Shell>{children}</Shell>
        </WalletProvider>
      </body>
    </html>
  );
}
