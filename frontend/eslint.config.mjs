import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import playwright from "eslint-plugin-playwright";

const REACT = [
  "react",
  "react-dom",
  "react/*",
  "react-dom/*",
  "next",
  "next/*",
];
const INTERACTIONS = [
  "onClick",
  "onMouseDown",
  "onMouseUp",
  "onKeyPress",
  "onKeyDown",
  "onKeyUp",
];

const SHARED = ["lib", "hooks", "components", "features"];

/** What the files in some folders of `app/` may use of it, also with `import()`. */
const layer = (folders, used) => ({
  target: folders.map((folder) => `./app/${folder}`),
  from: "./app",
  except: used.map((path) => `./${path}`),
});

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
      complexity: ["error", 30],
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
        {
          assertFunctionNames: [
            "expectAccessible",
            "expectShares",
            "expectThiefToBeOut",
          ],
        },
      ],
      // The same journeys run on phones and on desktops, which differ in some steps.
      "playwright/no-conditional-expect": "off",
      "playwright/no-conditional-in-test": "off",
      "playwright/no-skipped-test": ["error", { allowConditional: true }],
    },
  },
  {
    files: ["app/**"],
    // This one place says how the two layouts are loaded.
    ignores: ["**/*.test.ts", "app/lib/layouts.ts"],
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          zones: [
            layer(
              ["lib/domain", "lib/payments"],
              ["lib/domain", "lib/payments", "lib/client.ts"],
            ),
            // From the bottom layer to the top.
            layer(["lib"], ["lib"]),
            layer(["hooks"], ["lib", "hooks"]),
            layer(["components"], ["lib", "hooks", "components"]),
            layer(["features"], SHARED),
            layer(["mobile"], [...SHARED, "mobile"]),
            layer(["desktop"], [...SHARED, "desktop"]),
            // The pages get the desktop part through `lib/layouts.ts`, or phones would load it.
            {
              target: [
                "(app)",
                "allow",
                "join",
                "landing",
                "login",
                "privacy",
              ].map((page) => `./app/${page}`),
              from: "./app/desktop",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["app/lib/**"],
    ignores: ["**/*.test.ts", "app/lib/layouts.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: REACT }] }],
    },
  },
  globalIgnores([
    ".next/**",
    ".stryker-tmp/**",
    "out/**",
    "next-env.d.ts",
    "playwright-report/**",
    "reports/**",
  ]),
]);
