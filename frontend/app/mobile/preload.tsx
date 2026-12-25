"use client";

import { useEffect } from "react";

import { loadAll, preloadLater } from "../lib/preload";

export const loadEditor = () => import("./editor/EditorScreen");
export const loadSheet = () => import("./editor/EditorSheet");
export const loadEntry = () => import("./entry/EntryScreen");
export const loadBalances = () => import("./balances/Balances");
export const loadSearch = () => import("./search/Search");
export const loadMenu = () => import("./views/MoreMenu");
export const loadSettle = () => import("../features/settle/SettlePanel");
export const loadPending = () => import("../features/home/PendingPayments");
export const loadShortSlab = () => import("./group/ShortSlab");
export const loadAsk = () => import("./empty/AskDialog");
export const loadViews = () => import("./views/ViewScreen");

const FIRST = [loadEditor, loadEntry, loadBalances];
const THEN = [
  loadSheet,
  loadShortSlab,
  loadSearch,
  loadMenu,
  loadSettle,
  loadAsk,
  loadPending,
  async () => loadAll((await loadViews()).LOADERS),
  () => import("./search/FilterSheet"),
  () => import("../features/editor/SplitItems"),
  () => import("../features/entry/History"),
];

export function usePreload(): void {
  useEffect(() => preloadLater(FIRST, THEN, 1000), []);
}
