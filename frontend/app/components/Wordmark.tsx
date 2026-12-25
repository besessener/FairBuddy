/** The wordmark of the brand: "Fair" is ruled, "Buddy" is coloured, never both on one word. One string without a space. */
export function Wordmark() {
  return (
    <span className="wordmark text-[min(1.25rem,5.5vw)]">
      <span className="wordmark-ruled border-b-2">Fair</span>
      <span className="text-wordmark">Buddy</span>
    </span>
  );
}
