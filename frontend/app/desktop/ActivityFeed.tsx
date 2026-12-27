"use client";

import dynamic from "next/dynamic";

import { FeedBones } from "../components/FeedBones";
import { loadActivity } from "./preload";

/** The activity, loaded where a desktop shows it. */
export const ActivityFeed = dynamic(
  () => loadActivity().then((module) => module.ActivityFeed),
  { ssr: false, loading: FeedBones },
);
