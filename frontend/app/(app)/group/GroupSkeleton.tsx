"use client";

import { useSyncExternalStore } from "react";

import {
  EditorBones,
  GroupBones,
  SkeletonRows,
  SlabBone,
} from "../../components/SkeletonRows";
import { DeskBone, RowsBone, Skeleton, TitleBone } from "../skeletons";

const never = () => () => {};

/** The address is not known while the page is prerendered. */
function PhoneBones() {
  const isEditor = useSyncExternalStore(
    never,
    () => /[?&](new|edit)=1/.test(location.search),
    () => false,
  );
  return isEditor ? <EditorBones /> : <GroupBones />;
}

export function GroupSkeleton() {
  return (
    <Skeleton
      phone={<PhoneBones />}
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
