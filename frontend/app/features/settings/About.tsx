"use client";

import { AppLink } from "../../components/AppLink";
import { Brand } from "../../components/Header";
import { Icon } from "../../components/Icon";
import { useResource } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { privacyUrl } from "../../lib/urls";
import { messages } from "./messages";
import { Section } from "./Section";

const LINK =
  "bleed flex min-h-15 items-center justify-between gap-3 px-(--m) py-2.5 font-medium hover:bg-wash focus-visible:-outline-offset-3";

export function About() {
  const t = useT(messages);
  // Without an account nothing is asked, and nothing is said about it.
  const { data } = useResource("access", (client, signal) =>
    client.getAccess(signal),
  );
  return (
    <Section id="about">
      <div>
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
      </div>
      <div>
        <AppLink href={privacyUrl()} className={LINK}>
          {t("privacyPage")}
          <Icon name="forward" />
        </AppLink>
      </div>
      {process.env.NEXT_PUBLIC_LEGAL_URL && (
        <div>
          <a
            href={process.env.NEXT_PUBLIC_LEGAL_URL}
            target="_blank"
            rel="noreferrer"
            className={LINK}
          >
            <span>
              {t("legal")}
              <span className="sr-only"> ({t("newTab")})</span>
            </span>
            <Icon name="forward" />
          </a>
        </div>
      )}
      <div className="py-4">
        {/* The only place of the brand in the app on a phone; a wider screen has it in the sidebar. */}
        <p className="mb-2 md:hidden">
          <Brand />
        </p>
        <p className="text-meta text-muted">
          {t("version")} {process.env.NEXT_PUBLIC_VERSION}
        </p>
        {data?.limit && (
          <p className="text-meta text-muted">
            {t("hobby", { limit: String(data.limit) })}
          </p>
        )}
      </div>
    </Section>
  );
}
