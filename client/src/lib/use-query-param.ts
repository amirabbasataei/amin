"use client";
import { useEffect, useState } from "react";

/** خواندن پارامتر آدرس بدون نیاز به Suspense */
export function useQueryParam(name: string) {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => {
    setV(new URLSearchParams(window.location.search).get(name));
  }, [name]);
  return v;
}
