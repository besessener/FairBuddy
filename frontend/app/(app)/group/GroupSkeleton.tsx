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
          <span className="bone mb-4 block h-13 w-full rounded-control" />
          <RowsBone rows={6} />
        </>
      }
      desk={
        <DeskBone
          main={
            <>
              <TitleBone />
              <span className="bone mt-2 mb-4 block h-11 w-full rounded-control" />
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
