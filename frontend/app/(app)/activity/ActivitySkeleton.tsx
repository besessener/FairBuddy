import { FeedBones } from "../../components/FeedBones";
import { DeskBone, Skeleton, TitleBone } from "../skeletons";

export function ActivitySkeleton() {
  const list = (
    <>
      <TitleBone />
      <FeedBones />
    </>
  );
  return <Skeleton phone={list} desk={<DeskBone main={list} />} />;
}
