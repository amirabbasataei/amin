import { readFileSync } from "node:fs";

/**
 * The development API writes `one-time code for +98...: 123456` lines to a log (`LIVE_SMS_LOG`); the live
 * browser checks read the codes from there, as a person would read their phone.
 */
export const SMS_LOG = process.env.LIVE_SMS_LOG;

const codes = (e164: string): string[] => {
  const log = SMS_LOG ? readFileSync(SMS_LOG, "utf8") : "";
  return [...log.matchAll(new RegExp(`one-time code for \\${e164}: (\\d{6})`, "g"))].map(
    (m) => m[1] ?? "",
  );
};

export const codeCount = (e164: string): number => codes(e164).length;

/** The newest code sent to the number, once there are more than `after` of them. */
export async function nextCode(e164: string, after = 0): Promise<string> {
  for (let i = 0; i < 100; i++) {
    const all = codes(e164);
    const last = all.at(-1);
    if (all.length > after && last) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no new one-time code for ${e164} in ${SMS_LOG ?? "(LIVE_SMS_LOG is not set)"}`);
}
