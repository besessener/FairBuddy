import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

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
