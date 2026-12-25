/** The one place that loads this dialog, so that it is in one file only. */
export const loadConflict = () =>
  import("./ConflictDialog").then((module) => module.ConflictDialog);
