import js from "@eslint/js";
import tseslint from "typescript-eslint";

// Limits count every line (no skipBlankLines/skipComments): a 400-line file is 400 lines.
const limits = {
  complexity: ["error", 10],
  "max-lines": ["error", { max: 400 }],
};

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/build/**", "**/.expo/**", "**/coverage/**", "docs/architecture/**"] },
  { files: ["**/*.mjs"], extends: [js.configs.recommended], rules: limits, languageOptions: { globals: { process: "readonly", console: "readonly", URL: "readonly" } } },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommended],
    rules: { ...limits, "@typescript-eslint/no-explicit-any": "error" },
  },
);
