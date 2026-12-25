import { preloadLater } from "../lib/preload";

// One `import()` for each: a second one elsewhere can get files of its own, which nothing kept.
export const loadEditor = () => import("./EditorPanel");
export const loadEntry = () => import("./EntryPanel");
export const loadQuickRow = () => import("./palette/QuickRow");
export const loadDraftRow = () => import("./DraftRow");
export const loadFailed = () => import("../features/entry/FailedItems");
export const loadPending = () => import("../features/home/PendingPayments");
export const loadPalette = () => import("./palette/Palette");
export const loadSettle = () => import("./SettleDialog");
export const loadActivity = () => import("../features/activity/ActivityFeed");
export const loadInsights = () => import("../features/insights/InsightsPanel");
export const loadRecurring = () =>
  import("../features/recurring/RecurringPanel");
export const loadSettings = () =>
  import("../features/groupSettings/GroupSettings");
export const loadMember = () => import("../features/member/MemberAudit");
export const loadFriend = () => import("../features/friends/FriendPanel");
export const loadFriends = () => import("../features/friends/FriendList");

/** One click or key away. */
const FIRST = [loadPalette, loadEditor, loadEntry, loadQuickRow, loadDraftRow];
const THEN = [
  loadPending,
  loadFailed,
  loadSettle,
  loadActivity,
  loadInsights,
  loadRecurring,
  loadSettings,
  loadMember,
  loadFriends,
  loadFriend,
  () => import("../features/editor/SplitItems"),
  () => import("../features/entry/History"),
];

export const preload = () => preloadLater(FIRST, THEN, 2000);
