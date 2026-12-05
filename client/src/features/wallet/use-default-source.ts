"use client";
import { useEffect, useState } from "react";
import { sourcesOf, useDemoStore } from "@/lib/store";
import { useQueryParam } from "@/lib/use-query-param";

/** منبع پیش‌فرض: اگر از پیشنهاد سود آمده باشد، موجودی قابل‌برداشت */
export function useDefaultSource() {
  const { state } = useDemoStore();
  const from = useQueryParam("from");
  const [id, setId] = useState("");
  useEffect(() => {
    const list = sourcesOf(state);
    const pick =
      from === "claimable"
        ? list.find((h) => h.state === "claimable")
        : [...list].sort((a, b) => b.amount - a.amount)[0];
    setId((cur) =>
      cur && list.some((h) => h.id === cur) && from !== "claimable" ? cur : (pick?.id ?? ""),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  return [id, setId] as const;
}
