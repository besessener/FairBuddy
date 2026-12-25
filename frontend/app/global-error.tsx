"use client";

import { Crash } from "./components/Crash";
import { RootEffects } from "./components/RootEffects";
import { body, display, label } from "./fonts";
import "./globals.css";

/** Takes the place of the root layout when that itself crashed. */
export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${label.variable}`}
      suppressHydrationWarning
    >
      <head>
        <title>FairBuddy</title>
      </head>
      <body>
        <RootEffects />
        <main className="grid min-h-dvh place-items-center">
          <Crash page error={error} />
        </main>
      </body>
    </html>
  );
}
