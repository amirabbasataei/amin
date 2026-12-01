import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import tseslint from "typescript-eslint";
import jsxA11y from "eslint-plugin-jsx-a11y";
import prettier from "eslint-config-prettier";

// Colours come from the theme tokens (packages/fa-kit/theme.css, src/app/globals.css), never from literals.
const noHexColor = [
  {
    selector: "Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
    message: "No hex colours in TSX: add a token to @theme and use it.",
  },
  {
    selector: "TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]",
    message: "No hex colours in TSX: add a token to @theme and use it.",
  },
];

// Pages only compose: form controls come from components/ui.
const noRawControls = ["button", "input", "select", "textarea"].map((name) => ({
  selector: `JSXOpeningElement[name.name='${name}']`,
  message: `Pages must not use a raw <${name}>: use the primitive from @/components/ui.`,
}));

// No logic or data in the browser beyond display (FRONTEND_AUDIT_PLAN.md): no persistent client storage and
// no insecure randomness. UI preferences (column widths, density) may use localStorage in their own module.
const noBrowserStorage = [
  {
    selector: "MemberExpression[object.name=/^(localStorage|sessionStorage)$/]",
    message: "Do not keep data in browser storage (UI preferences only, in a dedicated module).",
  },
  {
    selector:
      "MemberExpression[object.name='window'][property.name=/^(localStorage|sessionStorage)$/]",
    message: "Do not keep data in browser storage (UI preferences only, in a dedicated module).",
  },
  {
    selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
    message: "Math.random is not secure: use crypto.getRandomValues / crypto.randomUUID.",
  },
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  ...tseslint.configs.strict.map((c) => ({ ...c, files: ["**/*.{ts,tsx}"] })),
  {
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      "no-restricted-syntax": ["error", ...noBrowserStorage],
    },
  },
  { files: ["*.config.{js,mjs,ts}"], rules: { "import/no-anonymous-default-export": "off" } },

  // Boundaries (admin/CLAUDE.md).
  {
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...noRawControls, ...noHexColor, ...noBrowserStorage],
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
      "no-restricted-syntax": ["error", ...noHexColor, ...noBrowserStorage],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features/*", "@/lib/api", "@/lib/api/*"],
              message: "components/ui are dumb primitives: no features/ or API imports.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/features/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...noHexColor, ...noBrowserStorage] },
  },
  // Tests build fixtures and may use anything.
  {
    files: ["**/*.test.{ts,tsx}", "e2e/**", "e2e-live/**", "vitest.*", "playwright*.config.ts"],
    rules: { "no-restricted-syntax": "off", "@typescript-eslint/no-non-null-assertion": "off" },
  },

  prettier,
  globalIgnores([
    ".next/**",
    "out/**",
    "node_modules/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);
