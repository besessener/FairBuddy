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
              <div className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-4">
                {[1, 2, 3].map((card) => (
                  <span key={card} className="bone h-32 rounded-card" />
                ))}
              </div>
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
