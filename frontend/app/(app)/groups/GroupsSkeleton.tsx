import {
  BalanceBone,
  DeskBone,
  RowsBone,
  Skeleton,
  TitleBone,
} from "../skeletons";

export function GroupsSkeleton() {
  return (
    <Skeleton
      phone={
        <>
          <BalanceBone />
          <TitleBone />
          <RowsBone rows={4} />
        </>
      }
      desk={
        <DeskBone
          main={
            <>
              <BalanceBone />
              <TitleBone />
              <RowsBone rows={5} />
            </>
          }
          side={
            <>
              <TitleBone />
              <RowsBone rows={5} />
            </>
          }
        />
      }
    />
  );
}
