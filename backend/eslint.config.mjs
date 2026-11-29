import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "coverage/**", "test/shims/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: globals.node },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      // 5 existing uses (ledger.service.ts:58, ledger spec); warn until fixed, see DEVELOPMENT_PLAN.md session log.
      "@typescript-eslint/no-non-null-assertion": "warn",
    },
  },
  {
    // Nest uses decorator-driven DI and empty modules.
    files: ["**/*.module.ts", "test/test-routes.ts"],
    rules: { "@typescript-eslint/no-extraneous-class": "off" },
  },
  { files: ["**/*.spec.ts"], languageOptions: { globals: { ...globals.node, ...globals.jest } } },
  prettier,
);
