import { HomeBones, SlabBone } from "../../components/SkeletonRows";
import { DeskBone, RowsBone, Skeleton, TitleBone } from "../skeletons";

export function GroupsSkeleton() {
  return (
    <Skeleton
      phone={<HomeBones />}
      desk={
        <DeskBone
          main={
            <>
              <TitleBone />
              <RowsBone rows={4} />
            </>
          }
          side={
            <>
              <SlabBone height="h-44" />
              <TitleBone />
              <RowsBone rows={5} />
            </>
          }
        />
      }
    />
  );
}
