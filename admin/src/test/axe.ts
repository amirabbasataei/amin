import axe from "axe-core";
import { expect } from "vitest";

/**
 * Fails on any WCAG 2.x A/AA violation axe can detect in jsdom. Colour contrast is excluded because jsdom has
 * no layout or computed styles (the Playwright run in e2e/ checks contrast in a real browser).
 */
export async function expectNoAxeViolations(container: Element) {
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
  expect(summary).toEqual([]);
}
