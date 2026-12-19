import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;

// Keep browser-only storage out of the server and initial hydration render.
export function useBrowserReady() {
  return useSyncExternalStore(subscribe, browserSnapshot, serverSnapshot);
}
