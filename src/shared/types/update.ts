export type UpdateStatus =
  /** Development builds and builds that are not signed cannot update. */
  | { state: "unavailable" }
  | { state: "idle" }
  | { state: "checking" }
  | { state: "downloading" }
  | { state: "upToDate" }
  | { state: "ready"; releaseName: string }
  | { state: "failed"; message: string };
