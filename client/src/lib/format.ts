// Persian formatting lives in packages/fa-kit so the admin app can reuse it.
export * from "@amin/fa-kit";

export const daysUntil = (iso: string) =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5));
