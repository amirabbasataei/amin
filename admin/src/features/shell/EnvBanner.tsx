import { t } from "@/copy/fa";
import { env } from "@/lib/env";
import { cx } from "@/lib/cx";

const style = {
  development: "bg-env-dev text-env-dev-ink",
  staging: "bg-env-staging text-env-staging-ink",
  production: "bg-env-production text-env-production-ink",
} as const;

/** Always visible, so staff know which environment they are changing (آزمایشی amber, عملیاتی red). */
export function EnvBanner() {
  return (
    <div
      role="note"
      data-testid="env-banner"
      className={cx("px-4 py-1 text-center text-xs font-bold", style[env.NEXT_PUBLIC_ENVIRONMENT])}
    >
      {t.env[env.NEXT_PUBLIC_ENVIRONMENT]}
    </div>
  );
}
