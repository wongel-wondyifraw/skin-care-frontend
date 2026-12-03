/**
 * App-wide connection status shared by the admin console and the shop.
 *
 * Any request that can't reach the API (offline, server down, database full)
 * reports here instead of printing raw errors like "Failed to fetch". The
 * <ServiceStatusBanner /> shows the state, probes /health with a back-off,
 * and announces recovery so screens can reload their data.
 */

export type ServiceIssue = "offline" | "unreachable" | "busy";

export type ServiceStatus = {
  issue: ServiceIssue | null;
  /** True for a short moment after recovering (shows "Back online"). */
  recovered: boolean;
  /** When the next automatic check runs (ms epoch), while an issue is open. */
  nextCheckAt: number | null;
  checking: boolean;
};

const IDLE: ServiceStatus = {
  issue: null,
  recovered: false,
  nextCheckAt: null,
  checking: false,
};

const RETRY_DELAYS_MS = [3_000, 5_000, 8_000, 13_000, 20_000, 30_000];
const RECOVERED_VISIBLE_MS = 2_500;

let state: ServiceStatus = IDLE;
let attempt = 0;
/** When the last recovery happened: a quick relapse keeps the longer back-off. */
let lastRecoveredAt = 0;
let checkTimer: ReturnType<typeof setTimeout> | null = null;
let recoveredTimer: ReturnType<typeof setTimeout> | null = null;
let windowListenersBound = false;
let healthUrl = "/health";

const listeners = new Set<() => void>();
const recoveryListeners = new Set<() => void>();

function emit(next: ServiceStatus) {
  state = next;
  for (const l of listeners) l();
}

export function subscribeServiceStatus(listener: () => void) {
  bindWindowListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getServiceStatus(): ServiceStatus {
  return state;
}

export function getServerServiceStatus(): ServiceStatus {
  return IDLE;
}

/** Runs `listener` every time the connection comes back. */
export function onServiceRecovered(listener: () => void) {
  recoveryListeners.add(listener);
  return () => {
    recoveryListeners.delete(listener);
  };
}

/** Where to probe. Set once from the API base URL (…/api → …/health). */
export function configureServiceHealthUrl(apiBaseUrl: string) {
  const origin = apiBaseUrl.replace(/\/api\/?$/, "");
  healthUrl = `${origin}/health`;
}

/** Classify a failed request; null means it's a normal (non-connection) error. */
export function classifyFailure(status?: number): ServiceIssue | null {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "offline";
  if (status === undefined || status === 0) return "unreachable";
  if (status === 502 || status === 503 || status === 504) return "busy";
  return null;
}

export function reportServiceIssue(issue: ServiceIssue) {
  if (typeof window === "undefined") return;
  if (recoveredTimer) {
    clearTimeout(recoveredTimer);
    recoveredTimer = null;
  }
  // Offline wins over other states; otherwise keep the most recent cause.
  const nextIssue =
    state.issue === "offline" && issue !== "offline" && !navigator.onLine
      ? "offline"
      : issue;
  if (state.issue && checkTimer) {
    if (state.issue !== nextIssue) emit({ ...state, issue: nextIssue, recovered: false });
    return;
  }
  // If it broke again right after recovering, don't restart at 3s:
  // that would loop "Back online" -> reload -> fail every few seconds.
  if (Date.now() - lastRecoveredAt > 15_000) attempt = 0;
  else attempt = Math.min(attempt + 1, RETRY_DELAYS_MS.length - 1);
  scheduleCheck(nextIssue);
}

/** A request succeeded: if we were showing a problem, it's over. */
export function reportServiceOk() {
  if (!state.issue) return;
  recover();
}

/** "Retry now" button. */
export function checkServiceNow() {
  if (!state.issue) return;
  if (checkTimer) clearTimeout(checkTimer);
  checkTimer = null;
  void runCheck();
}

function scheduleCheck(issue: ServiceIssue) {
  const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
  if (checkTimer) clearTimeout(checkTimer);
  checkTimer = setTimeout(() => {
    checkTimer = null;
    void runCheck();
  }, delay);
  emit({ issue, recovered: false, nextCheckAt: Date.now() + delay, checking: false });
}

async function runCheck() {
  const issue = state.issue;
  if (!issue) return;
  if (!navigator.onLine) {
    attempt += 1;
    scheduleCheck("offline");
    return;
  }
  emit({ ...state, checking: true, nextCheckAt: null });
  let ok = false;
  let failure: ServiceIssue = "unreachable";
  try {
    const res = await fetch(healthUrl, { cache: "no-store" });
    ok = res.ok;
    if (!ok) failure = classifyFailure(res.status) ?? "busy";
  } catch {
    failure = classifyFailure(0) ?? "unreachable";
  }
  if (!state.issue) return; // a real request already recovered meanwhile
  if (ok) {
    recover();
    return;
  }
  attempt += 1;
  scheduleCheck(failure);
}

function recover() {
  if (checkTimer) clearTimeout(checkTimer);
  checkTimer = null;
  lastRecoveredAt = Date.now();
  emit({ issue: null, recovered: true, nextCheckAt: null, checking: false });
  for (const l of recoveryListeners) {
    try {
      l();
    } catch {
      // a screen's reload must never break the others
    }
  }
  if (recoveredTimer) clearTimeout(recoveredTimer);
  recoveredTimer = setTimeout(() => {
    recoveredTimer = null;
    if (!state.issue) emit(IDLE);
  }, RECOVERED_VISIBLE_MS);
}

function bindWindowListeners() {
  if (windowListenersBound || typeof window === "undefined") return;
  windowListenersBound = true;
  window.addEventListener("offline", () => reportServiceIssue("offline"));
  window.addEventListener("online", () => {
    if (state.issue) checkServiceNow();
  });
  if (!navigator.onLine) reportServiceIssue("offline");
}

export const SERVICE_ISSUE_COPY: Record<
  ServiceIssue,
  { title: string; detail: string }
> = {
  offline: {
    title: "You're offline",
    detail: "Check your internet connection. We'll reconnect automatically.",
  },
  unreachable: {
    title: "Can't reach the server",
    detail: "We'll keep trying in the background. Your work is safe.",
  },
  busy: {
    title: "The server is busy",
    detail: "It's temporarily unavailable. Retrying automatically.",
  },
};

/** Short inline message for forms/screens hit by a connection problem. */
export function connectionErrorMessage(issue: ServiceIssue | null): string {
  if (issue === "offline") return "You're offline. Check your connection and try again.";
  if (issue === "busy") return "The server is busy right now. Please try again in a moment.";
  return "Can't reach the server right now. Please try again in a moment.";
}
