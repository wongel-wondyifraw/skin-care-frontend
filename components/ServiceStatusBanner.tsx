"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, CloudOff, Loader2, RotateCw, ServerCrash, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { API_BASE_URL } from "@/lib/api";
import {
  SERVICE_ISSUE_COPY,
  checkServiceNow,
  configureServiceHealthUrl,
  getServerServiceStatus,
  getServiceStatus,
  onServiceRecovered,
  subscribeServiceStatus,
  type ServiceIssue,
} from "@/lib/service-status";

configureServiceHealthUrl(API_BASE_URL);

const ICONS: Record<ServiceIssue, typeof WifiOff> = {
  offline: WifiOff,
  unreachable: CloudOff,
  busy: ServerCrash,
};

const TONE: Record<ServiceIssue, string> = {
  offline: "bg-muted text-muted-foreground",
  unreachable: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
  busy: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
};

export function useServiceStatus() {
  return useSyncExternalStore(
    subscribeServiceStatus,
    getServiceStatus,
    getServerServiceStatus,
  );
}

/** Increments each time the API is reachable again — use as an effect dependency. */
export function useServiceRecoveryKey() {
  const [key, setKey] = useState(0);
  useEffect(() => onServiceRecovered(() => setKey((k) => k + 1)), []);
  return key;
}

function useSecondsUntil(target: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [target]);
  if (!target) return null;
  return Math.max(0, Math.ceil((target - now) / 1000));
}

/**
 * One floating banner for the whole app (admin console + Telegram shop).
 * Slides in when the API can't be reached, retries on its own, and turns
 * green for a moment when the connection is back.
 */
export function ServiceStatusBanner() {
  const status = useServiceStatus();
  const seconds = useSecondsUntil(status.nextCheckAt);

  if (!status.issue && !status.recovered) return null;

  return (
    <div
      id="service-status-banner"
      className="pointer-events-none fixed inset-x-0 z-[100] flex justify-center px-3"
      style={{ top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
    >
      {status.issue ? (
        <IssueCard
          issue={status.issue}
          checking={status.checking}
          seconds={seconds}
        />
      ) : (
        <div
          role="status"
          aria-live="polite"
          className="service-status-recovered pointer-events-auto flex items-center gap-2 rounded-full border border-emerald-500/30 bg-card px-4 py-2 text-sm font-medium text-emerald-700 shadow-lg animate-in fade-in zoom-in-95 duration-300 dark:text-emerald-400"
        >
          <CheckCircle2 className="size-4 animate-in zoom-in-50 duration-300" />
          <span>Back online</span>
        </div>
      )}
    </div>
  );
}

function IssueCard({
  issue,
  checking,
  seconds,
}: {
  issue: ServiceIssue;
  checking: boolean;
  seconds: number | null;
}) {
  const Icon = ICONS[issue];
  const copy = SERVICE_ISSUE_COPY[issue];

  return (
    <div
      role="status"
      aria-live="polite"
      className="service-status-card pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card/95 shadow-lg backdrop-blur animate-in fade-in slide-in-from-top-2 duration-300"
    >
      <div className="flex items-start gap-3 p-3 pr-2.5">
        <div
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full",
            TONE[issue],
          )}
        >
          <Icon className="size-[18px] animate-pulse" />
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-sm font-semibold leading-tight text-foreground">
            {copy.title}
          </p>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            {copy.detail}
          </p>
        </div>
        <button
          type="button"
          onClick={checkServiceNow}
          disabled={checking}
          className="press flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-70"
        >
          {checking ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              Checking
            </>
          ) : (
            <>
              <RotateCw className="size-3.5" />
              {seconds !== null && seconds > 0 ? `Retry · ${seconds}s` : "Retry"}
            </>
          )}
        </button>
      </div>
      {/* Same shimmer used by the shop's image loaders, as a live progress line */}
      <div className="shop-shimmer h-[3px] w-full" aria-hidden />
    </div>
  );
}
