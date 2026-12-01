import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";

/**
 * Per-request nonce CSP (Next.js 16 `proxy`, the successor of middleware).
 * See node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md.
 * Pages must render dynamically for the nonce to be applied: the root layout awaits `connection()`.
 * Other security headers (HSTS, nosniff, Referrer-Policy, ...) are static and live in next.config.ts.
 * The panel talks to exactly one origin besides itself: the admin API.
 */
const isDev = process.env.NODE_ENV === "development";
const apiOrigin = new URL(env.NEXT_PUBLIC_ADMIN_API_URL).origin;
const useHttps = apiOrigin.startsWith("https://");

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");

  const csp = [
    `default-src 'self'`,
    // 'strict-dynamic' lets the nonced framework scripts load their own chunks. React needs eval in dev only.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // React server-rendered style="" attributes cannot carry a nonce. Style attributes cannot run script.
    `style-src-attr 'unsafe-inline'`,
    // The authenticator QR code is drawn locally as SVG; nothing is fetched from a third party.
    `img-src 'self' blob: data:`,
    `font-src 'self'`,
    `connect-src 'self' ${apiOrigin}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    ...(useHttps ? [`upgrade-insecure-requests`] : []),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
