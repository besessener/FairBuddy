import { readFileSync } from "node:fs";

import { exported, OUT } from "./files.mjs";

/** The pages that work without a connection. Signing in and joining need one anyway. */
const PAGES = ["", "groups/", "group/", "activity/", "friends/", "settings/"];

/** What these open is kept too: the editor, an entry, balances, search, the end of the settings. */
const OPENERS = ["group/index.html", "settings/index.html"];
/** Except for this, each known by a text of its own. */
const LATER = {
  desktop: "ledger-root",
  settling: "fairbuddy.sent",
  inviting: "Scan it with a phone camera to join.",
  "signing in": "AWSCognitoIdentityProviderService",
  "moving a trial": 'format:"fairbuddy"',
  "payment details": "A BIC has 8 or 11 letters and digits.",
  "own profile": "Your profile",
  // These two load with the page of whoever uses them, and stay from then on.
  trial: "paypal.handle",
  example: "Dinner at the harbour",
};

const read = (file) => readFileSync(OUT + file, "utf8");

/** Scripts named by the tags of a page. `nomodule` ones are for browsers that cannot run the app. */
export function scriptsOf(page) {
  return [...read(page).matchAll(/<script[^>]*>/gi)]
    .filter(([tag]) => !/\snomodule/i.test(tag))
    .map(([tag]) => /_next\/[^"]+/.exec(tag)?.[0])
    .filter(Boolean);
}

/** The files behind each `import()` in a script. */
export function importsOf(script) {
  const lists = read(script).matchAll(
    /\[(?:"static\/chunks\/[^"]+\.js",?)+\]/g,
  );
  return [...lists].map(([list]) =>
    JSON.parse(list).map((file) => `_next/${file}`),
  );
}

/**
 * What the service worker fetches at once: the pages with all they need to start, and the data
 * files that the router asks for. Everything loaded later it keeps when it is used.
 */
export function precached() {
  const groups = OPENERS.flatMap(scriptsOf)
    .flatMap(importsOf)
    .map((files) => ({ files, code: files.map(read).join() }));
  for (const [name, text] of Object.entries(LATER)) {
    if (!groups.some(({ code }) => code.includes(text))) {
      throw new Error(`Nothing contains the text for ${name}: ${text}`);
    }
  }
  const opened = groups
    .filter(
      ({ code }) => !Object.values(LATER).some((text) => code.includes(text)),
    )
    .flatMap(({ files }) => files);
  const scripts = new Set([
    ...PAGES.flatMap((page) => scriptsOf(`${page}index.html`)),
    ...opened,
  ]);
  return exported().filter((file) => {
    const page = file.replace(/[^/]*$/, "");
    const name = file.slice(page.length);
    return (
      scripts.has(file) ||
      /\.(css|woff2|webp)$/.test(name) ||
      file === "icon.svg" ||
      (PAGES.includes(page) &&
        /^index\.|^__next\.(_tree|.+__PAGE__)/.test(name))
    );
  });
}
