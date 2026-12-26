"use client";

import {
  type ReactNode,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
} from "react";

import { useT } from "../hooks/i18n";
import { pushHost } from "../lib/host";
import { common } from "../lib/i18n/messages";
import { pushLayer } from "../lib/navigate";
import { IconButton } from "./IconButton";

const SIZES = {
  /** The whole screen on a phone. */
  sheet: "raised sheet w-full max-w-none md:max-w-120",
  /** For a question or a field or two: as high as its content. */
  ask: "raised sheet ask w-full max-w-none md:max-w-120",
  // Only its lower edge moves when the content changes, so what is pressed stays under the mouse.
  wide: "raised sheet w-full max-w-none md:mt-[min(12vh,6rem)] md:max-h-[calc(100dvh-min(12vh,6rem)-1rem)] md:max-w-3xl",
  full: "h-dvh max-h-none w-full max-w-none bg-ground text-ink",
};

const CONTROLS =
  "input:not([type=radio]), input:checked, select, textarea, button, a[href]";

/** The first control of the content: closing is never what somebody opened the dialog for. */
function focusFirst(dialog: HTMLElement): void {
  const target =
    dialog.querySelector<HTMLElement>("[data-focus-first]") ??
    dialog.querySelector<HTMLElement>(`[data-dialog-body] :is(${CONTROLS})`) ??
    dialog.querySelector<HTMLElement>(`footer :is(${CONTROLS})`);
  target?.focus();
}

/** Escape, backdrop, button and browser Back all end in `onClose`. */
export function Dialog({
  title,
  onClose,
  onBack,
  isStep = false,
  footer,
  size = "sheet",
  theme,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Arrow left of the title: the content is swapped, there is never a second dialog. */
  onBack?: () => void;
  /** The content is a step that `onBack` leads out of, and so does every other way of closing. */
  isStep?: boolean;
  /** Touches the edges: a `Slab`, and above it what else there is, with the margin `px-(--m)`. */
  footer?: ReactNode;
  size?: keyof typeof SIZES;
  /** Overrides the theme of the page, for a QR code on white. */
  theme?: "light";
  children: ReactNode;
}) {
  const t = useT(common);
  const heading = useId();
  const ref = useRef<HTMLDialogElement>(null);

  const leave = async () => {
    const dialog = ref.current;
    if (!dialog || "closing" in dialog.dataset) return;
    if (isStep) {
      if (!dialog.open) dialog.showModal();
      return onBack?.();
    }
    dialog.dataset.closing = "";
    await Promise.allSettled(
      dialog.getAnimations().map((animation) => animation.finished),
    );
    onClose();
    // The owner may keep the dialog open.
    setTimeout(() => delete dialog.dataset.closing, 300);
  };
  const onLeave = useEffectEvent(leave);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    let pressed: EventTarget | null = null;
    const onPress = (event: Event) => {
      pressed = event.target;
    };
    // Selecting text can end outside; only a whole click on the backdrop closes.
    const onClick = (event: Event) => {
      if (event.target === dialog && pressed === dialog) void onLeave();
    };
    const onCancel = (event: Event) => {
      if (event.target !== dialog) return;
      event.preventDefault();
      void onLeave();
    };
    // The browser may close without asking when Escape is pressed twice.
    const onNativeClose = () => {
      if (!dialog.open) void onLeave();
    };

    dialog.showModal();
    const removeHost = pushHost(dialog);
    dialog.addEventListener("pointerdown", onPress);
    dialog.addEventListener("click", onClick);
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onNativeClose);

    return () => {
      dialog.removeEventListener("pointerdown", onPress);
      dialog.removeEventListener("click", onClick);
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onNativeClose);
      removeHost();
      // Before the element leaves the page, or the focus would not return to the opener.
      dialog.close();
    };
  }, []);

  // Going back in the browser takes the layer away, also when it leads only out of a step.
  useLayoutEffect(() => {
    focusFirst(ref.current!);
    return pushLayer(() => void onLeave());
  }, [isStep]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      data-theme={theme}
      className={`flex-col overflow-hidden p-0 open:flex ${SIZES[size]}`}
    >
      <header className="flex min-h-14 flex-none items-start gap-1 px-[calc(var(--m)-0.75rem)] pt-1">
        {onBack && (
          <IconButton
            icon="back"
            label={t("back")}
            onClick={onBack}
            className="mt-1"
          />
        )}
        <h2
          id={heading}
          className={`min-w-0 flex-1 py-3.5 text-head ${onBack ? "" : "pl-3"}`}
        >
          {title}
        </h2>
        <IconButton
          icon="close"
          label={t("close")}
          onClick={leave}
          className="mt-1"
        />
      </header>
      <div
        key={String(isStep)} // from the top again
        data-dialog-body
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-(--m) pt-2 pb-6"
      >
        {children}
      </div>
      {footer && <footer className="foot flex-none">{footer}</footer>}
    </dialog>
  );
}
