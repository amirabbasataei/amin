import { t } from "@/copy/fa";
import { ButtonLink } from "./Button";

/**
 * Paging by cursor: back to the first page, on to the next. Both are links, so the page is part of the
 * address and a view can be shared or reloaded.
 */
export function Pager({
  firstHref,
  nextHref,
}: {
  firstHref: string | null;
  nextHref: string | null;
}) {
  if (!firstHref && !nextHref) return null;
  return (
    <nav aria-label={t.pager.label} className="mt-3 flex gap-2">
      {firstHref ? <ButtonLink href={firstHref}>{t.pager.first}</ButtonLink> : null}
      {nextHref ? <ButtonLink href={nextHref}>{t.pager.next}</ButtonLink> : null}
    </nav>
  );
}
