import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import tseslint from "typescript-eslint";
import jsxA11y from "eslint-plugin-jsx-a11y";
import prettier from "eslint-config-prettier";

// Rules below are "warn" because Phase 0 may not change behaviour. The existing code violates
// them; they are fixed (and promoted to "error") in Phases 1-3 as the code is rewritten.
// Counts as of Phase 0 are recorded in the DEVELOPMENT_PLAN.md session log.
const legacyWarn = {
  "@typescript-eslint/no-non-null-assertion": "warn",
  "@typescript-eslint/no-unused-vars": "warn",
  "react-hooks/use-memo": "warn",
  "react-hooks/set-state-in-effect": "warn",
  "react-hooks/purity": "warn",
  "react-hooks/static-components": "warn",
  "jsx-a11y/no-autofocus": "warn",
  "jsx-a11y/label-has-associated-control": "warn",
  "jsx-a11y/click-events-have-key-events": "warn",
  "jsx-a11y/no-static-element-interactions": "warn",
  "jsx-a11y/no-noninteractive-element-interactions": "warn",
  "jsx-a11y/interactive-supports-focus": "warn",
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  ...tseslint.configs.strict.map((c) => ({ ...c, files: ["**/*.{ts,tsx}"] })),
  { rules: { ...jsxA11y.flatConfigs.recommended.rules, ...legacyWarn } },
  { files: ["*.config.{js,mjs,ts}"], rules: { "import/no-anonymous-default-export": "off" } },
  prettier,
  globalIgnores([".next/**", "out/**", "node_modules/**", "next-env.d.ts"]),
]);
