/**
 * A local breach list: passwords that appear at the top of every public leak and guessing dictionary, plus
 * the words people build "strong" passwords from. Nothing is sent to a third party. It is a floor, not a
 * substitute for a length minimum; replace it with the full HIBP list (loaded from a file) when the ops
 * team wants one. Compared lower-case, after the policy strips digits, symbols and a trailing year.
 */
const COMMON = `
password passw0rd p@ssw0rd p@ssword password1 password12 password123 password1234 password12345 passwort
qwerty qwerty123 qwertyuiop qwertyuiop123 qwerty12345 asdfgh asdfghjkl asdfghjkl123 zxcvbn zxcvbnm
1q2w3e4r 1q2w3e4r5t 1qaz2wsx 1qaz2wsx3edc q1w2e3r4 qazwsxedc zaq12wsx abc123 abcd1234 abcdefgh abcdefghij
letmein welcome welcome1 welcome123 admin administrator admin123 admin1234 root toor changeme changeit
iloveyou iloveyou1 monkey dragon master sunshine princess football baseball superman batman trustno1
whatever freedom shadow michael jennifer hunter secret secret123 login login123 default guest test test123
testing qazwsx 123qwe 123abc 12345678 123456789 1234567890 0987654321 87654321 11111111 00000000 99999999
iranian tehran iran persian amin amin123 kif kifpool wallet wallet123 shahid ali mohammad hossein hassan
reza mehdi fatemeh zahra maryam sara
letmein123 trustno1234 correcthorse correcthorsebatterystaple thequickbrownfox
`;

export const BREACHED = new Set(COMMON.split(/\s+/).filter(Boolean));

/** Letters only: what is left of a password once the digits and symbols people append are dropped. */
const lettersOnly = (value: string) => value.replace(/[^a-z]/g, "");

/** The substitutions people make to get past a dictionary (`@` for a, `0` for o); `1` and `!` are ambiguous. */
const leet = (value: string) =>
  value
    .replace(/[@4]/g, "a")
    .replace(/3/g, "e")
    .replace(/0/g, "o")
    .replace(/[$5]/g, "s")
    .replace(/7/g, "t");

/** The words a password may be built from, with and without common substitutions. */
export function passwordRoots(password: string): string[] {
  const lower = password.toLowerCase();
  const substituted = leet(lower);
  return [
    ...new Set([
      lettersOnly(lower),
      lettersOnly(substituted),
      lettersOnly(substituted.replace(/[1!|]/g, "i")),
      lettersOnly(substituted.replace(/[1!|]/g, "l")),
    ]),
  ].filter(Boolean);
}

export function isBreached(password: string): boolean {
  const lower = password.toLowerCase();
  return BREACHED.has(lower) || passwordRoots(password).some((root) => BREACHED.has(root));
}
