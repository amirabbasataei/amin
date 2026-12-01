import { ButtonLink } from "@/components/ui";
import { t } from "@/copy/fa";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-5 text-center">
      <div className="flex flex-col items-center gap-3">
        <h1 className="text-xl font-extrabold">{t.errors.notFoundTitle}</h1>
        <p className="text-muted">{t.errors.notFoundBody}</p>
        <ButtonLink href="/">{t.errors.home}</ButtonLink>
      </div>
    </main>
  );
}
