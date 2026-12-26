import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import playwright from "eslint-plugin-playwright";

/** Folders of `app/` from the bottom layer to the top. */
const REACT = [
  "react",
  "react-dom",
  "react/*",
  "react-dom/*",
  "next",
  "next/*",
];
const SCREENS = ["**/mobile/**", "**/desktop", "**/desktop/**"];
const INTERACTIONS = [
  "onClick",
  "onMouseDown",
  "onMouseUp",
  "onKeyPress",
  "onKeyDown",
  "onKeyUp",
];
const ROUTES = ["**/(app)/**", "**/login/**", "**/join/**"];

function layer(files, forbidden, ignores = ["**/*.test.ts"]) {
  return {
    files,
    ignores,
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: forbidden }] }],
    },
  };
}

export default defineConfig([
  js.configs.recommended,
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "jsx-a11y/anchor-is-valid": [
        "error",
        { aspects: ["noHref", "invalidHref", "preferButton"] },
      ],
      "jsx-a11y/click-events-have-key-events": "error",
      "jsx-a11y/interactive-supports-focus": "error",
      "jsx-a11y/label-has-associated-control": ["error", { assert: "either" }],
      "jsx-a11y/no-autofocus": "error",
      "jsx-a11y/no-noninteractive-element-interactions": [
        "error",
        { handlers: INTERACTIONS },
      ],
      "jsx-a11y/no-static-element-interactions": [
        "error",
        { handlers: INTERACTIONS },
      ],
    },
  },
  {
    rules: {
      // A fixture of Playwright that needs no other one says so with `{}`.
      "no-empty-pattern": ["error", { allowObjectPatternsAsParameters: true }],
    },
  },
  {
    // These know the types, and so whether something is a promise.
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      // TypeScript itself knows better which names exist.
      "no-undef": "off",
      // With an untrue type nobody notices when the text is gone.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.name=/^[ct]$/] > TSAsExpression.arguments",
          message: "Give the key its true type instead of claiming one.",
        },
      ],
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": [
        "error",
        // React ignores what a handler returns; the handlers themselves show what went wrong.
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  {
    files: ["tests/**"],
    extends: [playwright.configs["flat/recommended"]],
    rules: {
      "playwright/expect-expect": [
        "error",
        { assertFunctionNames: ["expectAccessible", "expectShares"] },
      ],
      // The same journeys run on phones and on desktops, which differ in some steps.
      "playwright/no-conditional-expect": "off",
      "playwright/no-conditional-in-test": "off",
      "playwright/no-skipped-test": ["error", { allowConditional: true }],
    },
  },
  layer(
    ["app/lib/**"],
    [
      ...REACT,
      "**/hooks/**",
      "**/components/**",
      "**/features/**",
      ...SCREENS,
      ...ROUTES,
    ],
    ["**/*.test.ts", "app/lib/layouts.ts"],
  ),
  layer(
    ["app/hooks/**"],
    ["**/components/**", "**/features/**", ...SCREENS, ...ROUTES],
  ),
  layer(["app/components/**"], ["**/features/**", ...SCREENS, ...ROUTES]),
  layer(["app/features/**"], [...SCREENS, ...ROUTES]),
  layer(["app/mobile/**"], ["**/desktop", "**/desktop/**", ...ROUTES]),
  layer(["app/desktop/**"], ["**/mobile/**", ...ROUTES]),
  layer(
    ["app/(app)/**", "app/login/**", "app/join/**"],
    ["**/desktop", "**/desktop/**"],
  ),
  globalIgnores([
    ".next/**",
    ".stryker-tmp/**",
    "out/**",
    "next-env.d.ts",
    "playwright-report/**",
    "reports/**",
  ]),
]);
