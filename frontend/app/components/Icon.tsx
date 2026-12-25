import { Glyph, type IconSize } from "./Glyph";

export type IconName =
  | "plus"
  | "minus"
  | "close"
  | "back"
  | "forward"
  | "down"
  | "search"
  | "filter"
  | "more"
  | "check"
  | "copy"
  | "share"
  | "edit"
  | "duplicate"
  | "trash"
  | "undo"
  | "camera"
  | "note"
  | "repeat"
  | "calendar"
  | "groups"
  | "activity"
  | "friends"
  | "you"
  | "arrow"
  | "transfer"
  | "warning"
  | "offline"
  | "clock"
  | "pin"
  | "archive"
  | "download"
  | "upload"
  | "eye"
  | "eyeOff"
  | "qr"
  | "sidebar"
  | "refund"
  | "keypadDelete"
  | "chart"
  | "settings"
  | "tag";

const EYE =
  "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z";
const FRONT_SHEET =
  "M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2";

const PATHS: Record<IconName, string> = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  back: "M20 12H4M10 6l-6 6 6 6",
  forward: "M9 6l6 6-6 6",
  down: "M6 9l6 6 6-6",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l4.5 4.5",
  filter: "M4 7h16M7 12h10M10 17h4",
  more: "M5 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6ZM12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6ZM19 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z",
  check: "M5 12.5 9.5 17 19 7",
  copy: FRONT_SHEET,
  share:
    "M12 15V3.5M8 7.5l4-4 4 4M7 10.5H6A1.5 1.5 0 0 0 4.5 12v7A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1",
  edit: "m4 20 1-4.5L16.3 4.2a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19 4 20ZM14 6.5l3.5 3.5",
  duplicate: `${FRONT_SHEET}M14 11v6M11 14h6`,
  trash: "M4 7h16M9 7V4.5h6V7M6.3 7l.9 13h9.6l.9-13M10 11v5.5M14 11v5.5",
  undo: "M9 14 4 9l5-5M4 9h10a5.75 5.75 0 0 1 0 11.5h-3",
  camera:
    "M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5ZM12 9.8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  note: "M6 3.5h8l4 4v13H6ZM14 3.5v4h4M9 12h6M9 16h6",
  repeat:
    "m17 2.5 3 3-3 3M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3M20 13v1.5a4 4 0 0 1-4 4H4",
  calendar: "M4.5 6h15v14h-15ZM4.5 10.5h15M8.5 3.5V8M15.5 3.5V8",
  groups:
    "M4 4h6.5v6.5H4ZM13.5 4H20v6.5h-6.5ZM4 13.5h6.5V20H4ZM13.5 13.5H20V20h-6.5Z",
  activity: "M2.5 12H7l3-7.5 4 15 3-7.5h4.5",
  friends:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.6 3-5.5 6.5-5.5s6.1 1.9 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18.2 15c1.9.8 3 2.5 3.3 5",
  you: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.5-4 3.3-6 7.5-6s7 2 7.5 6",
  arrow: "M4 12h16M14 6l6 6-6 6",
  transfer: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4",
  warning: "M12 4 2.8 19.5h18.4ZM12 10v4.5M12 17v.01",
  offline:
    "M9.5 6.2A6 6 0 0 1 18 10.6a4 4 0 0 1 2.3 6M17 18.5H7A5 5 0 0 1 6.6 8.6M4 3.5l16.5 17",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM12 7.5V12l3 2",
  pin: "M8.5 4h7M9.5 4v6L6.5 13.5h11L14.5 10V4M12 13.5V20.5",
  archive: "M4 4.5h16v4.5H4ZM5.5 9v10.5h13V9M10 13h4",
  download: "M12 4v11.5M7.5 11l4.5 4.5 4.5-4.5M5 20h14",
  upload: "M12 15.5V4M7.5 8.5 12 4l4.5 4.5M5 20h14",
  eye: EYE,
  eyeOff: `${EYE}M4.5 4l15 16`,
  qr: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14v2.5h3M20 14v2.5M14 20h2.5M20 20v-.01",
  sidebar: "M4 5h16v14H4ZM9.5 5v14M16 9.5 13.5 12l2.5 2.5",
  refund:
    "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM16 12H8M11.5 8.5 8 12l3.5 3.5",
  chart: "M4 20h16M7 16.5V12M12 16.5V5M17 16.5V9",
  settings:
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM10 3h4l.6 2.6 1.9 1.1 2.6-.8 2 3.4-2 1.8v1.8l2 1.8-2 3.4-2.6-.8-1.9 1.1L14 21h-4l-.6-2.6-1.9-1.1-2.6.8-2-3.4 2-1.8v-1.8l-2-1.8 2-3.4 2.6.8 1.9-1.1Z",
  tag: "M4 4h7.5L20 12.5 12.5 20 4 11.5ZM8 8v.01",
  keypadDelete:
    "M8.5 5.5H20a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8.5L2.5 12ZM11.5 9.5l5 5M16.5 9.5l-5 5",
};

/** Always decoration: the control around it carries the name. */
export function Icon({ name, size }: { name: IconName; size?: IconSize }) {
  return <Glyph path={PATHS[name]} size={size} />;
}
