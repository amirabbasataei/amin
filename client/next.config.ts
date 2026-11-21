import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // پوشه‌ی کیف کنار قطره است؛ ریشه صریح تعیین می‌شود تا lockfile قطره اشتباه گرفته نشود
  turbopack: { root: path.resolve(".") },
};

export default nextConfig;
