import type { NextConfig } from "next";
import path from "node:path";

// The repo is an npm workspace: the single lockfile lives at the repo root, so Turbopack's root
// (and file tracing) must be the repo root, not this folder.
const workspaceRoot = path.resolve(import.meta.dirname, "..");

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
};

export default nextConfig;
