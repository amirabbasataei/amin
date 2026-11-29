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
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera becomes camera=(self) only once QR scanning is real (Phase 12+).
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Legacy equivalent of CSP frame-ancestors 'none'.
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@amin/fa-kit"],
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
