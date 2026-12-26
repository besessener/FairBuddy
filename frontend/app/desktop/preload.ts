import { preloadLater } from "../lib/preload";

// One `import()` for each: a second one elsewhere can get files of its own, which nothing kept.
export const loadEditor = () => import("./EditorPanel");
export const loadEntry = () => import("./EntryPanel");
export const loadQuickRow = () => import("./palette/QuickRow");
export const loadDraftNote = () => import("./DraftNote");
export const loadFailed = () => import("../features/entry/FailedItems");
export const loadPending = () => import("../features/home/PendingPayments");
export const loadSettleNext = () => import("../features/home/SettleNext");
export const loadGroupActions = () => import("./GroupActions");
export const loadNewGroup = () => import("../features/newGroup/NewGroupDialog");
export const loadPalette = () => import("./palette/Palette");
export const loadShortcuts = () => import("./Shortcuts");
export const loadDelete = () => import("../features/entry/DeleteEntry");
export const loadSettle = () => import("./SettleDialog");
export const loadActivity = () => import("../features/activity/ActivityFeed");
export const loadInsights = () => import("../features/insights/InsightsPanel");
export const loadRecurring = () =>
  import("../features/recurring/RecurringPanel");
export const loadSettings = () =>
  import("../features/groupSettings/GroupSettings");
export const loadInvite = () => import("../features/invite/InviteDialog");
export const loadMember = () => import("../features/member/MemberAudit");
export const loadFriend = () => import("../features/friends/FriendPanel");
export const loadFriends = () => import("../features/friends/FriendList");

/** One click or key away. */
const FIRST = [loadPalette, loadEditor, loadEntry, loadQuickRow, loadDraftNote];
const THEN = [
  loadPending,
  loadFailed,
  loadSettle,
  loadActivity,
  loadInsights,
  loadRecurring,
  loadSettings,
  loadMember,
  loadInvite,
  loadNewGroup,
  loadDelete,
  loadShortcuts,
  loadFriends,
  loadFriend,
  () => import("../features/editor/SplitItems"),
  () => import("../features/entry/History"),
  () => import("../features/entry/EntryPhoto"),
];

export const preload = () => preloadLater(FIRST, THEN, 2000);
