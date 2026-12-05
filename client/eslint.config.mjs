import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import tseslint from "typescript-eslint";
import jsxA11y from "eslint-plugin-jsx-a11y";
import prettier from "eslint-config-prettier";

// Rules below are "warn" because the existing code still violates them. They are fixed (and
// promoted to "error") as the code is rewritten: the jsx-a11y rules were promoted in Phase 2 and
// react-hooks/use-memo in Phase 3.
// Remaining counts are recorded in the DEVELOPMENT_PLAN.md session log.
const legacyWarn = {
  "@typescript-eslint/no-non-null-assertion": "warn",
  "@typescript-eslint/no-unused-vars": "warn",
  "react-hooks/set-state-in-effect": "warn",
  "react-hooks/purity": "warn",
  "react-hooks/static-components": "warn",
};

// Colours come from the theme tokens in globals.css, never from literals in TSX.
const noHexColor = [
  {
    selector: "Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
    message: "No hex colours in TSX: add a token to @theme in globals.css and use it.",
  },
  {
    selector: "TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]",
    message: "No hex colours in TSX: add a token to @theme in globals.css and use it.",
  },
];

// Pages only compose: form controls come from components/ui.
const noRawControls = ["button", "input", "select"].map((name) => ({
  selector: `JSXOpeningElement[name.name='${name}']`,
  message: `Pages must not use a raw <${name}>: use the primitive from @/components/ui (see components/ui/README.md).`,
}));

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  ...tseslint.configs.strict.map((c) => ({ ...c, files: ["**/*.{ts,tsx}"] })),
  {
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      ...legacyWarn,
      // Promoted in Phase 3: money operations no longer build keys with useMemo.
      "react-hooks/use-memo": "error",
    },
  },
  { files: ["*.config.{js,mjs,ts}"], rules: { "import/no-anonymous-default-export": "off" } },

  // Nothing is stored in the browser (Phase 12): the session is an HttpOnly cookie and server data lives in
  // memory. `lib/legacy-storage.ts` only removes what earlier builds left behind.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        ...["localStorage", "sessionStorage", "indexedDB"].map((name) => ({
          name,
          message: "The client stores nothing in the browser (client/CLAUDE.md).",
        })),
      ],
      "no-restricted-properties": [
        "error",
        ...["localStorage", "sessionStorage", "indexedDB"].map((property) => ({
          object: "window",
          property,
          message: "The client stores nothing in the browser (client/CLAUDE.md).",
        })),
      ],
    },
  },

  // Boundaries (DEVELOPMENT_PLAN.md Phase 2).
  {
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...noRawControls, ...noHexColor],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/api/client", "@/lib/api/client/*"],
              message: "Pages call the API through feature hooks, never lib/api/client directly.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...noHexColor],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features/*", "@/lib/api", "@/lib/api/*", "@/lib/store", "@/lib/seed"],
              message:
                "components/ui are dumb primitives: no features/, API, store or seed imports.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/features/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...noHexColor] },
  },

  prettier,
  globalIgnores([".next/**", "out/**", "node_modules/**", "next-env.d.ts"]),
]);
