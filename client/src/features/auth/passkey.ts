/**
 * Passkey با WebAuthn مرورگر.
 * در این نسخه‌ی بدون بک‌اند، فقط تأیید اثرانگشت یا چهره روی همین دستگاه انجام می‌شود.
 * در نسخه‌ی واقعی چالش را سرور می‌سازد و امضا را سرور بررسی می‌کند.
 */
const challenge = () => crypto.getRandomValues(new Uint8Array(32));
const toB64 = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function createPasskey(userId: string, name: string): Promise<string> {
  if (!window.PublicKeyCredential) throw new Error("unsupported");
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: challenge(),
      rp: { name: "امین" },
      user: { id: new TextEncoder().encode(userId), name: userId, displayName: name },
      pubKeyCredParams: [
        { alg: -7, type: "public-key" },
        { alg: -257, type: "public-key" },
      ],
      authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  return toB64(cred.rawId);
}

export async function signInPasskey(id: string): Promise<void> {
  if (!window.PublicKeyCredential) throw new Error("unsupported");
  const res = await navigator.credentials.get({
    publicKey: {
      challenge: challenge(),
      allowCredentials: [{ id: fromB64(id), type: "public-key" }],
      userVerification: "required",
      timeout: 60000,
    },
  });
  if (!res) throw new Error("cancelled");
}

export function passkeyError(e: unknown): string {
  const n = e instanceof Error ? e.name + e.message : "";
  if (n.includes("unsupported")) return "این مرورگر یا دستگاه از اثرانگشت پشتیبانی نمی‌کند.";
  if (n.includes("NotAllowed") || n.includes("cancelled"))
    return "تأیید انجام نشد. دوباره امتحان کنید.";
  return "اثرانگشت در دسترس نیست. با شماره‌ی موبایل وارد شوید.";
}
