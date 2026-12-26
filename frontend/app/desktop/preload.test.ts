import { afterEach, beforeEach, expect, test, vi } from "vitest";

const loaded = vi.hoisted(() => [] as string[]);
const { mock } = vi.hoisted(() => ({
  mock: (name: string) => () => {
    loaded.push(name);
    return {};
  },
}));
vi.mock("./EditorPanel", mock("editor"));
vi.mock("./EntryPanel", mock("entry"));
vi.mock("./palette/QuickRow", mock("quick row"));
vi.mock("./DraftNote", mock("draft"));
vi.mock("../features/entry/FailedItems", mock("failed"));
vi.mock("../features/home/PendingPayments", mock("pending"));
vi.mock("./palette/Palette", mock("palette"));
vi.mock("./SettleDialog", mock("settle"));
vi.mock("../features/entry/DeleteEntry", mock("repeating"));
vi.mock("./Shortcuts", mock("shortcuts"));
vi.mock("../features/activity/ActivityFeed", mock("activity"));
vi.mock("../features/insights/InsightsPanel", mock("insights"));
vi.mock("../features/recurring/RecurringPanel", mock("recurring"));
vi.mock("../features/groupSettings/GroupSettings", mock("settings"));
vi.mock("../features/member/MemberAudit", mock("member"));
vi.mock("../features/invite/InviteDialog", mock("invite"));
vi.mock("../features/newGroup/NewGroupDialog", mock("new group"));
vi.mock("../features/friends/FriendPanel", mock("friend"));
vi.mock("../features/friends/FriendList", mock("friends"));
vi.mock("../features/editor/SplitItems", mock("items"));
vi.mock("../features/entry/History", mock("history"));

import { preload } from "./preload";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("everything that works offline is loaded, the editor among the first", async () => {
  preload();
  await vi.advanceTimersByTimeAsync(1999);
  expect(loaded).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  await vi.waitFor(() => expect(loaded).toHaveLength(21));
  expect(loaded.slice(0, 5).sort()).toEqual([
    "draft",
    "editor",
    "entry",
    "palette",
    "quick row",
  ]);
  expect(loaded.slice(5).sort()).toEqual([
    "activity",
    "failed",
    "friend",
    "friends",
    "history",
    "insights",
    "invite",
    "items",
    "member",
    "new group",
    "pending",
    "recurring",
    "repeating",
    "settings",
    "settle",
    "shortcuts",
  ]);
});
