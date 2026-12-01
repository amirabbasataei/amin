/**
 * Bidi helpers. Identifiers (login names, IBANs, references, URLs) are left-to-right text inside
 * right-to-left Persian sentences; without isolation the punctuation around them jumps to the wrong side.
 */
const LRI = "⁦"; // left-to-right isolate
const PDI = "⁩"; // pop directional isolate

/** Wrap `text` in a left-to-right isolate so it cannot reorder the text around it. */
export function isolateLtr(text: string): string {
  return `${LRI}${text}${PDI}`;
}

/** Remove bidi control characters (isolates, embeddings, marks) from text that came from outside. */
export function stripBidi(text: string): string {
  return text.replace(/[‎‏‪-‮⁦-⁩]/g, "");
}
