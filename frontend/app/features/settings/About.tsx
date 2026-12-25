"use client";

import { AppLink } from "../../components/AppLink";
import { Icon } from "../../components/Icon";
import { useT } from "../../hooks/i18n";
import { privacyUrl } from "../../lib/urls";
import { messages } from "./messages";
import { Row, Section } from "./Section";

const LINK =
  "-mx-4 flex min-h-14 items-center justify-between gap-3 px-4 text-body font-medium hover:bg-muted focus-visible:-outline-offset-2";

export function About() {
  const t = useT(messages);
  return (
    <Section id="about">
      <a
        href={process.env.NEXT_PUBLIC_SUPPORT_URL}
        target="_blank"
        rel="noreferrer"
        className={LINK}
      >
        <span>
          {t("support")}
          <span className="sr-only"> ({t("newTab")})</span>
        </span>
        <Icon name="forward" />
      </a>
      <AppLink href={privacyUrl()} className={LINK}>
        {t("privacyPage")}
        <Icon name="forward" />
      </AppLink>
      <Row title={t("version")} hint={process.env.NEXT_PUBLIC_VERSION} />
    </Section>
  );
}
