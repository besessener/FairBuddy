import type { Metadata } from "next";

import { PageTitle } from "../components/PageTitle";
import { PageFooter } from "../components/PageFooter";
import { PlainPage } from "../components/PlainPage";
import type { Language } from "../lib/i18n/core";
import { CONTACT, SECTIONS, TITLE } from "./text";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What FairBuddy stores, who can see it and how to delete it.",
};

const LANGUAGES: Language[] = ["en", "de"];

export default function Privacy() {
  return (
    <PlainPage>
      <PageTitle {...TITLE} />
      {LANGUAGES.map((language) => (
        <article key={language} data-words={language} lang={language}>
          <h1 className="text-title-lg">{TITLE[language]}</h1>
          {SECTIONS[language].map(({ title, text }) => (
            <section key={title}>
              <h2 className="mt-8 text-title">{title}</h2>
              {text.map((paragraph) => (
                <p key={paragraph} className="mt-2 text-body">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
          <h2 className="mt-8 text-title">{CONTACT[language].title}</h2>
          <p className="text-body">
            <a
              href={process.env.NEXT_PUBLIC_SUPPORT_URL}
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              {CONTACT[language].link}
            </a>
          </p>
        </article>
      ))}
      <PageFooter privacy={false} />
    </PlainPage>
  );
}
