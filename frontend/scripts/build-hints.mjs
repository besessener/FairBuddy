// Tells the browser in the head of a page what the scripts would ask for only after they have started: the data of this
// visit, and the screen of this address. So all of it loads at the same time.
import { readFileSync, writeFileSync } from "node:fs";

import { OUT } from "./files.mjs";
import { importsOf, scriptsOf } from "./precache.mjs";

const PAGES = ["groups/", "group/", "activity/", "friends/", "settings/"];
/** An export of the module behind each `import()`. */
const DATA = {
  trial: "createTrialApi",
  example: "demoOptions",
  api: "createHttpApi",
  session: "createCognito",
  desktop: "GroupDesk",
};
const SCREENS = {
  edit: "EditorScreen",
  settle: "SettlePanel",
  entry: "EntryScreen",
  balances: "Balances",
  view: "ViewScreen",
};

const read = (file) => readFileSync(OUT + file, "utf8");
const base = new URL(process.env.PAGES_BASE_URL || "http://localhost/").pathname
  .replace(/\/$/, "")
  .concat("/_next/static/chunks/");
const origins = [
  process.env.NEXT_PUBLIC_AUTH_URL,
  process.env.NEXT_PUBLIC_API_URL,
]
  .filter(Boolean)
  .map((url) => new URL(url).origin);

/** What the `import()` of the module with this export loads on top of the page. */
function filesOf(page, name) {
  const scripts = scriptsOf(page);
  const lists = scripts
    .flatMap(importsOf)
    .map((files) => files.filter((file) => !scripts.includes(file)))
    .filter((files) => files.some((file) => read(file).includes(`"${name}",`)))
    .toSorted((a, b) => a.length - b.length);
  if (!lists[0]) throw new Error(`${page} has no import() for ${name}`);
  return lists[0].map((file) => file.split("/").at(-1));
}

/* global document, localStorage, sessionStorage, location, matchMedia */
/** Runs in the page. The conditions are those of `lib/data/app.ts`, `lib/layouts.ts` and `GroupScreen.tsx`. */
function start(files, folder, origins) {
  const add = (link) => {
    document.head.append(Object.assign(document.createElement("link"), link));
  };
  const load = (part) => {
    for (const file of files[part] || [])
      add({
        rel: "preload",
        as: "script",
        // After the scripts of the page itself.
        fetchPriority: "low",
        href: folder + file,
      });
  };
  const query = location.search;
  const has = (names) => new RegExp(`[?&](${names})=`).test(query);
  try {
    const isDemo =
      /\bdemo=1/.test(query) || sessionStorage.getItem("fairbuddy.demo");
    const isUser = localStorage.getItem("fairbuddy.session");
    if (isDemo) load("example");
    if (!isDemo && isUser) {
      for (const href of origins)
        add({ rel: "preconnect", crossOrigin: "", href });
      load("session");
      load("api");
    } else if (isDemo || localStorage.getItem("fairbuddy.mode")) load("trial");
  } catch {
    // Storage is blocked.
  }
  if (matchMedia("(min-width:64rem)").matches) load("desktop");
  else if (has("new|edit")) load("edit");
  else if (has("settle")) load("settle");
  else if (has("e")) load("entry");
  else if (/view=balances/.test(query)) load("balances");
  else if (has("view")) load("view");
}

for (const page of PAGES.map((page) => `${page}index.html`)) {
  const parts = page === "group/index.html" ? { ...DATA, ...SCREENS } : DATA;
  const files = Object.fromEntries(
    Object.entries(parts).map(([part, name]) => [part, filesOf(page, name)]),
  );
  const args = [files, base, origins].map((arg) => JSON.stringify(arg));
  const code = `(${start})(${args})`
    .replace(/^ *\/[/*].*$/gm, "")
    .replace(/\s+/g, " ");
  const html = read(page);
  if (!html.includes("</head>")) throw new Error(`No </head> in ${page}`);
  writeFileSync(
    OUT + page,
    html.replace("</head>", () => `<script>${code}</script></head>`),
  );
}
