"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
export default function CryptoRedirect() {
  const r = useRouter();
  useEffect(() => {
    r.replace("/assets/crypto");
  }, [r]);
  return null;
}
