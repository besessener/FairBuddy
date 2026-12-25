import {
  GroupBones,
  SkeletonRows,
  SlabBone,
} from "../../components/SkeletonRows";
import { DeskBone, RowsBone, Skeleton, TitleBone } from "../skeletons";

export function GroupSkeleton() {
  return (
    <Skeleton
      phone={<GroupBones />}
      desk={
        <DeskBone
          main={
            <>
              <TitleBone />
              <span className="bone mt-6 mb-16 block h-11 w-full" />
              <SkeletonRows rows={12} dense />
            </>
          }
          side={
            <>
              <SlabBone height="h-37" />
              <TitleBone />
              <RowsBone rows={4} />
            </>
          }
        />
      }
    />
  );
}
