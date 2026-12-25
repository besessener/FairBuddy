import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { RootEffects } from "./components/RootEffects";
import { body, display, label } from "./fonts";
import "./globals.css";
import { bootScript } from "./lib/boot";

export const metadata: Metadata = {
  title: { default: "FairBuddy", template: "%s · FairBuddy" },
  description:
    "Split expenses with friends. Add an expense in seconds, settle up with the fewest payments.",
  applicationName: "FairBuddy",
  appleWebApp: { capable: true, title: "FairBuddy", statusBarStyle: "default" },
  formatDetection: {
    telephone: false,
    date: false,
    address: false,
    email: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f3ec" },
    { media: "(prefers-color-scheme: dark)", color: "#161813" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${label.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript() }} />
      </head>
      <body>
        <RootEffects />
        {children}
      </body>
    </html>
  );
}
