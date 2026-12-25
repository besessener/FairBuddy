/**
 * Apart from `preload.tsx`, because the start page needs them too. Whatever it imports has files of its own there, and
 * the group would then keep those for a time without a connection, not the ones that it asks for after a reload.
 */
export const loadEditor = () => import("./editor/EditorScreen");
export const loadSheet = () => import("./editor/EditorSheet");
