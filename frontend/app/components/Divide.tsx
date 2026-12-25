const SIZES = { small: "size-8", large: "size-14" };

/** The ÷ of FairBuddy. `settle` lets its two dots come to rest once. */
export function Divide({
  size = "large",
  settle = false,
}: {
  size?: keyof typeof SIZES;
  settle?: boolean;
}) {
  const dot = settle ? "settle-dot" : "";
  return (
    <svg
      viewBox="0 0 32 32"
      className={`${SIZES[size]} flex-none`}
      fill="currentColor"
      aria-hidden="true"
    >
      <circle
        cx="16"
        cy="7"
        r="3.5"
        className={dot}
        style={{ "--settle-from": "-7px" } as React.CSSProperties}
      />
      <rect x="4" y="14.25" width="24" height="3.5" rx="0.5" />
      <circle
        cx="16"
        cy="25"
        r="3.5"
        className={dot}
        style={{ "--settle-from": "7px" } as React.CSSProperties}
      />
    </svg>
  );
}
