export type IconSize = 16 | 20 | 24 | 28;

/** In a small one a thin line is too light, and the largest is the plus of the app. */
const STROKES = { 16: 2.1, 20: 1.9, 24: 1.9, 28: 2.4 };

/** The frame of every icon. */
export function Glyph({ path, size = 20 }: { path: string; size?: IconSize }) {
  const side = `${size / 16}rem`;
  return (
    <svg
      viewBox="0 0 24 24"
      style={{ width: side, height: side }}
      className="flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={STROKES[size]}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}
