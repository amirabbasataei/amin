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

/**
 * A link the server sends that is meant to leave the app (an identity provider's hosted check): https only
 * (http only for localhost), without credentials in it. Anything else is `null` and not offered.
 */
export function safeExternalUrl(href: string | null | undefined): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  if (url.username || url.password) return null;
  return url.href;
}
