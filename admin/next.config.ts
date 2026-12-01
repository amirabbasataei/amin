import type { NextConfig } from "next";
import path from "node:path";
// Imported for its side effect: validates the public env vars so a bad value fails the build.
import "./src/lib/env";

// The repo is an npm workspace: the single lockfile lives at the repo root, so Turbopack's root
// (and file tracing) must be the repo root, not this folder.
const workspaceRoot = path.resolve(import.meta.dirname, "..");

// The CSP (with its per-request nonce) is set in src/proxy.ts. These headers are static.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Staff pages carry no useful referrer for other sites; send nothing cross-origin.
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), publickey-credentials-get=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Legacy equivalent of CSP frame-ancestors 'none'.
  { key: "X-Frame-Options", value: "DENY" },
  // Keep the panel out of search engines even if it is ever reachable from the internet.
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@amin/fa-kit"],
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // Staff pages show personal data: nothing is cached by the browser or a proxy. The hashed static
      // assets keep Next's own long-lived caching.
      {
        source: "/((?!_next/static|_next/image).*)",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
