export type IconSize = 16 | 20 | 24;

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
      strokeWidth={size === 16 ? 2.1 : 1.9}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}
