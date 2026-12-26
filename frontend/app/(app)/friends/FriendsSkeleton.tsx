import { DeskBone, RowsBone, Skeleton, TitleBone } from "../skeletons";

export function FriendsSkeleton() {
  const list = (
    <>
      <TitleBone />
      <RowsBone rows={6} />
    </>
  );
  return <Skeleton phone={list} desk={<DeskBone main={list} />} />;
}
