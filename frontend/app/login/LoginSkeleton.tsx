/** The place of the form, so that the footer does not jump. */
export function LoginSkeleton() {
  return (
    <div aria-hidden="true" className="min-h-[34rem] space-y-6">
      <div className="bone h-8 w-32" />
      <div className="bone h-13 w-full" />
      <div className="bone h-13 w-full" />
      <div className="bone h-13 w-full" />
    </div>
  );
}
