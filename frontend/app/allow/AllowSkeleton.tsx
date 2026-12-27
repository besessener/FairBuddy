export function AllowSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="bone h-8 w-56" />
      <div className="bone h-14 w-full" />
      <div className="bone h-14 w-full" />
    </div>
  );
}
