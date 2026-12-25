/** "Fair" is ruled, "Buddy" is coloured, never both on one word. One string without a space. */
export function Wordmark({ size = "header" }: { size?: "header" | "hero" }) {
  return (
    <span className={`wordmark ${size === "hero" ? "wordmark-hero" : ""}`}>
      <span className="wordmark-ruled">Fair</span>
      <span className="wordmark-accent">Buddy</span>
    </span>
  );
}
