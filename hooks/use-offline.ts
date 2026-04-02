import { useNetworkState } from "expo-network";

/**
 * Connectivity for offline-first UI and sync.
 * Uses expo-network (required for StudyFlow production builds).
 */
export function useOffline() {
  const state = useNetworkState();
  const isOnline =
    state.isConnected === true && state.isInternetReachable !== false;
  return {
    isOnline,
    isOffline: !isOnline,
    networkState: state,
  };
}
