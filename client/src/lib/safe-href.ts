/**
 * Links that come from data (notification hrefs, Block actions) may only point inside the app.
 * Accepts a same-origin relative path such as "/activity/t1" or "/pockets?new=1#x".
 * Rejects absolute URLs, protocol-relative ("//evil.com"), backslash tricks ("/\evil.com"),
 * javascript:/data: schemes and control characters, returning the fallback instead.
 */
export function safeHref(href: string | null | undefined, fallback = "/home"): string {
  if (!href) return fallback;
  if (!href.startsWith("/") || href.startsWith("//") || href.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(href)) return fallback;
  return href;
}
