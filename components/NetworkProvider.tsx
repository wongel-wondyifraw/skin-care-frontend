"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { isNetworkError } from "@/lib/errors";
import { invalidateApiCache } from "@/lib/api";
import {
  classifyFailure,
  getServerServiceStatus,
  getServiceStatus,
  onServiceRecovered,
  reportServiceIssue,
  reportServiceOk,
  subscribeServiceStatus,
} from "@/lib/service-status";

type NetworkContextValue = {
  offline: boolean;
  reconnecting: boolean;
  /** Increments whenever connectivity is restored — use as a fetch dependency. */
  reconnectKey: number;
  reportNetworkError: (error?: unknown) => void;
  clearNetworkError: () => void;
};

const NetworkContext = createContext<NetworkContextValue | null>(null);

/**
 * Kept for existing callers (apiFetch). The global ServiceStatusBanner now
 * shows the problem; this only makes sure a check is scheduled.
 */
export function notifyNetworkLoss() {
  if (!getServiceStatus().issue) {
    reportServiceIssue(classifyFailure(0) ?? "unreachable");
  }
}

function statusFromError(error: unknown) {
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status: unknown }).status)
      : 0;
  return classifyFailure(Number.isFinite(status) ? status : 0) ?? "unreachable";
}

/**
 * Admin connectivity context, backed by the shared service-status store:
 * pages report failures, the global banner shows them, and `reconnectKey`
 * bumps when the API is reachable again so every page reloads its data.
 */
export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const status = useSyncExternalStore(
    subscribeServiceStatus,
    getServiceStatus,
    getServerServiceStatus,
  );
  const [reconnectKey, setReconnectKey] = useState(0);

  useEffect(
    () =>
      onServiceRecovered(() => {
        invalidateApiCache();
        setReconnectKey((k) => k + 1);
      }),
    [],
  );

  const reportNetworkError = useCallback((error?: unknown) => {
    if (error !== undefined && !isNetworkError(error)) return;
    reportServiceIssue(statusFromError(error));
  }, []);

  const clearNetworkError = useCallback(() => {
    reportServiceOk();
  }, []);

  const offline = status.issue !== null;

  const value = useMemo(
    () => ({
      offline,
      reconnecting: offline,
      reconnectKey,
      reportNetworkError,
      clearNetworkError,
    }),
    [offline, reconnectKey, reportNetworkError, clearNetworkError],
  );

  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

export function useNetwork() {
  const ctx = useContext(NetworkContext);
  if (!ctx) {
    return {
      offline: false,
      reconnecting: false,
      reconnectKey: 0,
      reportNetworkError: () => {},
      clearNetworkError: () => {},
    };
  }
  return ctx;
}
