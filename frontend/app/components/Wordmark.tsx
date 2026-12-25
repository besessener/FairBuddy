/** The wordmark of the brand: "Fair" is ruled, "Buddy" is coloured, never both on one word. One string without a space. */
export function Wordmark({ size = "small" }: { size?: "small" | "large" }) {
  return (
    <span
      className={`wordmark ${size === "large" ? "text-[min(2.5rem,11vw)]" : "text-[min(1.25rem,5.5vw)]"}`}
    >
      <span
        className={`wordmark-ruled ${size === "large" ? "border-b-3" : "border-b-2"}`}
      >
        Fair
      </span>
      <span className="text-wordmark">Buddy</span>
    </span>
  );
}
