import {
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
  useId,
} from "react";

import { Icon, type IconName } from "./Icon";
import { Spinner } from "./Spinner";

/** A row that opens or starts something. All of it is the target, out to the margins of the page or the dialog. */
export function ActionRow({
  title,
  hint,
  value,
  mark,
  icon = "forward",
  danger = false,
  busy = false,
  ...rest
}: {
  title: ReactNode;
  /** Small below the title. */
  hint?: ReactNode;
  /** What is chosen now. */
  value?: ReactNode;
  mark?: ReactNode;
  icon?: IconName;
  danger?: boolean;
  /** Shows that it is running. */
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title">) {
  const id = useId();
  return (
    <div>
      <div className="focus-box bleed relative flex min-h-15 items-center gap-3 px-(--m) py-2.5 hover:bg-wash has-aria-disabled:text-muted has-focus-visible:-outline-offset-3">
        {mark}
        <div className="min-w-0 flex-1">
          {/* Covers the row, but is called only what it does. As high as a finger by itself, without moving the text. */}
          <button
            type="button"
            aria-describedby={hint ? id : undefined}
            {...rest}
            aria-busy={busy || undefined}
            className={`-my-3 flex w-full flex-wrap items-baseline justify-between gap-x-3 py-3 text-left outline-none after:absolute after:inset-0 aria-disabled:cursor-not-allowed ${danger ? "not-aria-disabled:text-error" : ""}`}
          >
            <span className="font-medium wrap-anywhere">{title}</span>{" "}
            {value && <span>{value}</span>}
          </button>
          {hint && (
            <p id={id} className="text-meta wrap-anywhere text-muted">
              {hint}
            </p>
          )}
        </div>
        {busy ? <Spinner /> : <Icon name={icon} />}
      </div>
    </div>
  );
}
