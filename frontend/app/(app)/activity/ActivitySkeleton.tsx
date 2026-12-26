import { DeskBone, RowsBone, Skeleton, TitleBone } from "../skeletons";

export function ActivitySkeleton() {
  const list = (
    <>
      <TitleBone />
      <RowsBone rows={6} />
    </>
  );
  return <Skeleton phone={list} desk={<DeskBone main={list} />} />;
}
