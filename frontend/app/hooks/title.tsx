"use client";

import { useEffect } from "react";

export function useTitle(title: string): void {
  useEffect(() => {
    const wanted = `${title} · FairBuddy`;
    const keep = () => {
      if (document.title !== wanted) document.title = wanted;
    };
    keep();
    // Next puts the English title of the prerendered page into the head, sometimes after this.
    const observer = new MutationObserver(keep);
    observer.observe(document.head, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [title]);
}
