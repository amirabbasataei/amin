import type { ReactNode } from "react";
import { t } from "@/copy/fa";
import { EnvBanner } from "@/features/shell/EnvBanner";

/** Sign-in screens: no navigation, a centred card, the environment banner on top. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-sheet">
      <EnvBanner />
      <main className="grid flex-1 place-items-center px-4 py-8">
        <div className="w-full max-w-md rounded-lg border border-line bg-paper p-6 shadow-sm">
          <p className="mb-4 text-sm font-bold text-lapis-deep">{t.appName}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
