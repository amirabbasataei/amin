import { z } from "zod";

/**
 * Public environment variables, validated once at build time (next.config.ts imports this file,
 * so a missing or malformed value fails the build). Next.js only inlines `process.env.NEXT_PUBLIC_*`
 * when it is written out in full, so every variable is listed explicitly below.
 * There are deliberately no fallbacks: a build must never silently point at localhost.
 * Plain http is accepted only for localhost; anything else must be https.
 */
const url = z
  .url()
  .refine(
    (v) => v.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(v),
    {
      message: "must be an https URL (http is allowed only for localhost)",
    },
  );

const schema = z.object({
  NEXT_PUBLIC_API_URL: url,
  NEXT_PUBLIC_AMIAN_URL: url,
  NEXT_PUBLIC_KARIMAN_URL: url,
});

const parsed = schema.safeParse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_AMIAN_URL: process.env.NEXT_PUBLIC_AMIAN_URL,
  NEXT_PUBLIC_KARIMAN_URL: process.env.NEXT_PUBLIC_KARIMAN_URL,
});

if (!parsed.success) {
  throw new Error(
    `Invalid public environment (see client/.env.example):\n${z.prettifyError(parsed.error)}`,
  );
}

export const env = parsed.data;
