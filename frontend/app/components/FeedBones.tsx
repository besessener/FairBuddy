import { SkeletonRows } from "./SkeletonRows";

/** In the place of the activity: like its rows two lines each, or one where there is room. */
export function FeedBones() {
  return (
    // The room above is that of the month.
    <div className="@container/feed pt-7">
      <div className="border-t feed:hidden">
        <SkeletonRows rows={6} />
      </div>
      <div className="hidden border-t feed:block">
        <SkeletonRows rows={10} dense />
      </div>
    </div>
  );
}
