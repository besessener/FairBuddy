import {
  BalanceBone,
  DeskBone,
  RowsBone,
  Skeleton,
  TitleBone,
} from "../skeletons";

export function GroupSkeleton() {
  return (
    <Skeleton
      phone={
        <>
          <TitleBone />
          <BalanceBone />
          <RowsBone rows={6} />
        </>
      }
      desk={
        <DeskBone
          main={
            <>
              <TitleBone />
              <span className="bone mt-2 mb-4 block h-11 w-full" />
              <RowsBone rows={9} />
            </>
          }
          side={
            <>
              <BalanceBone />
              <RowsBone rows={4} />
            </>
          }
        />
      }
    />
  );
}
