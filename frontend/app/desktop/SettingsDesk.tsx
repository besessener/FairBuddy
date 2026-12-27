"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { PageBar } from "../components/PageBar";
import { SkeletonRows } from "../components/SkeletonRows";
import { SECTIONS, type Section } from "../features/settings/sections";
import { useT } from "../hooks/i18n";
import { views } from "../lib/i18n/messages";
import { Desk } from "./Desk";
import { messages } from "./messages";

const SettingsSections = dynamic(
  () =>
    import("../features/settings/SettingsSections").then(
      (module) => module.SettingsSections,
    ),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);

interface Shown {
  id: Section;
  title: string;
}

/** Sections that are there, by their headings: without an account some are missing. */
function useSections(): { shown: Shown[]; current: Section | undefined } {
  const [state, setState] = useState<{ shown: Shown[]; current?: Section }>({
    shown: [],
  });
  useEffect(() => {
    const main = document.getElementById("main")!;
    const find = (id: string) => document.getElementById(id);
    const update = () => {
      const shown = SECTIONS.flatMap((id) => {
        const title = find(id)?.querySelector("h2")?.textContent;
        return title ? [{ id, title }] : [];
      });
      // The last heading that has reached the upper part; at the very end the last section.
      const atEnd =
        scrollY > 0 &&
        innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      const current = (
        atEnd
          ? shown.at(-1)
          : (scrollY > 0 &&
              shown.findLast(
                ({ id }) =>
                  find(id)!.getBoundingClientRect().top < innerHeight / 4,
              )) ||
            shown[0]
      )?.id;
      const titles = (shown: Shown[]) => shown.map(({ title }) => title).join();
      setState((before) =>
        before.current === current && titles(before.shown) === titles(shown)
          ? before
          : { shown, current },
      );
    };
    const observer = new MutationObserver(update);
    // With the text: another language changes the headings.
    observer.observe(main, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      removeEventListener("scroll", update);
    };
  }, []);
  return { shown: state.shown, current: state.current };
}

export function SettingsDesk() {
  const t = useT(messages);
  const v = useT(views);
  const { shown, current } = useSections();
  return (
    <Desk>
      <PageBar title={v("settings")} />
      <div className="flex gap-10">
        <nav aria-label={t("sections")} className="w-52 flex-none">
          <ul className="sticky top-4 -ml-3.75">
            {shown.map(({ id, title }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  aria-current={id === current ? "true" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    const section = document.getElementById(id);
                    section?.scrollIntoView({ block: "start" });
                    const heading = section?.querySelector("h2");
                    if (heading) heading.tabIndex = -1;
                    heading?.focus({ preventScroll: true });
                  }}
                  className={`flex min-h-9 items-center border-l-3 px-3 hover:bg-wash pointer-coarse:min-h-11 ${id === current ? "border-ink font-bold" : "border-transparent"}`}
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="max-w-176 min-w-0 flex-1 [&_section]:scroll-mt-6">
          <SettingsSections />
        </div>
      </div>
    </Desk>
  );
}
