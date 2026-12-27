/** Tells password managers whose password it is. */
export function HiddenEmail({ email }: { email: string }) {
  return (
    <input
      type="text"
      name="username"
      autoComplete="username"
      value={email}
      readOnly
      hidden
    />
  );
}
