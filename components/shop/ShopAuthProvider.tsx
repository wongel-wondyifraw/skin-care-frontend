"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import {
  clearShopToken,
  getShopToken,
  shopFetchMe,
  shopLoginWithTelegramId,
  type ShopCustomer,
  ShopApiError,
  isShopConnectionError,
} from "@/lib/shop-api";
import { onServiceRecovered } from "@/lib/service-status";

export type TelegramWebAppUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
};

type TelegramContactResult = {
  responseUnsafe?: { contact?: { phone_number?: string } };
};

export type TelegramWebApp = {
  initData: string;
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  /** Bot API 6.9+: asks the user to share their phone number. */
  requestContact?: (
    callback?: (shared: boolean, result?: TelegramContactResult) => void,
  ) => void;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    query_id?: string;
    auth_date?: number;
  };
  ready: () => void;
  expand: () => void;
  close: () => void;
  BackButton?: {
    isVisible?: boolean;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  MainButton?: {
    text: string;
    setText?: (text: string) => void;
    show?: () => void;
    hide?: () => void;
    onClick?: (cb: () => void) => void;
    offClick?: (cb: () => void) => void;
    setParams?: (params: Record<string, unknown>) => void;
  };
  SecondaryButton?: {
    text: string;
    setText?: (text: string) => void;
    show?: () => void;
    hide?: () => void;
    onClick?: (cb: () => void) => void;
    offClick?: (cb: () => void) => void;
    setParams?: (params: Record<string, unknown>) => void;
  };
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  setHeaderColor?: (color: string) => void;
  themeParams?: {
    bg_color?: string;
    secondary_bg_color?: string;
  };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

type ShopAuthStatus = "loading" | "ready" | "error" | "unregistered";

/** Who is signing up — read from Telegram when the shop opens. */
export type ShopRegistrationContext = {
  telegramId: number;
  initData: string;
  user: TelegramWebAppUser | null;
};

type ShopAuthState = {
  status: ShopAuthStatus;
  customer: ShopCustomer | null;
  error: string | null;
  webApp: TelegramWebApp | null;
  retry: () => void;
};

/** Login answered 403: this Telegram account has no customer record yet. */
class NotRegisteredError extends Error {
  constructor(
    readonly registration: ShopRegistrationContext,
    readonly webApp: TelegramWebApp | null,
  ) {
    super("Not registered");
    this.name = "NotRegisteredError";
  }
}

// Loaded only for people who still need to sign up.
const ShopRegistrationWizard = dynamic(
  () =>
    import("@/components/shop/ShopRegistrationWizard").then(
      (m) => m.ShopRegistrationWizard,
    ),
  { ssr: false },
);

const ShopAuthContext = createContext<ShopAuthState | null>(null);

export function useShopAuth() {
  const ctx = useContext(ShopAuthContext);
  if (!ctx) throw new Error("useShopAuth must be used within ShopAuthProvider");
  return ctx;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hideTelegramBottomButtons(webApp: TelegramWebApp | null) {
  if (!webApp) return;
  try {
    // Only hide — passing an empty `text` makes Telegram log
    // "Bottom button text is required" on every call.
    webApp.MainButton?.hide?.();
    webApp.SecondaryButton?.hide?.();
  } catch {
    // ignore
  }
}

function prepareWebApp(webApp: TelegramWebApp | null) {
  if (!webApp) return;
  try {
    webApp.ready();
    webApp.expand();
  } catch {
    // ignore
  }
  hideTelegramBottomButtons(webApp);
}

function readTelegramUserId(webApp: TelegramWebApp | null): number | null {
  if (!webApp) return null;

  const unsafeId = Number(webApp.initDataUnsafe?.user?.id);
  if (Number.isFinite(unsafeId) && unsafeId > 0) return unsafeId;

  const raw = webApp.initData?.trim();
  if (!raw) return null;
  try {
    const params = new URLSearchParams(raw);
    const userRaw = params.get("user");
    if (!userRaw) return null;
    const user = JSON.parse(userRaw) as { id?: number };
    const id = Number(user?.id);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function readQueryTelegramId(): number | null {
  if (typeof window === "undefined") return null;
  const fromQuery = Number(
    new URLSearchParams(window.location.search).get("telegramId"),
  );
  return Number.isFinite(fromQuery) && fromQuery > 0 ? fromQuery : null;
}

/**
 * Root layout already loads telegram-web-app.js beforeInteractive.
 * Wait briefly for it; do not inject a second copy of the script.
 */
async function waitForWebApp(timeoutMs = 2500): Promise<TelegramWebApp | null> {
  if (typeof window === "undefined") return null;
  const existing = window.Telegram?.WebApp;
  if (existing) return existing;

  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const tg = window.Telegram?.WebApp;
    if (tg) return tg;
    await sleep(25);
  }
  return window.Telegram?.WebApp ?? null;
}

async function resolveTelegramId(
  webApp: TelegramWebApp | null,
): Promise<number | null> {
  const fromQuery = readQueryTelegramId();
  if (fromQuery) return fromQuery;

  if (!webApp) return null;

  try {
    prepareWebApp(webApp);
  } catch {
    // ignore
  }

  const immediate = readTelegramUserId(webApp);
  if (immediate) return immediate;

  // Short poll only — initDataUnsafe is usually ready instantly in Mini Apps
  const started = Date.now();
  while (Date.now() - started < 1500) {
    const id = readTelegramUserId(webApp);
    if (id) return id;
    await sleep(25);
  }
  return readTelegramUserId(webApp);
}

async function authenticate(): Promise<{
  customer: ShopCustomer;
  webApp: TelegramWebApp | null;
}> {
  // Prefer existing session first so catalog can start sooner on reopen
  if (getShopToken()) {
    try {
      const customer = await shopFetchMe();
      const webApp = window.Telegram?.WebApp ?? (await waitForWebApp(800));
      if (webApp) {
        prepareWebApp(webApp);
      }
      return { customer, webApp };
    } catch {
      clearShopToken();
    }
  }

  const webApp = await waitForWebApp();
  if (webApp) {
    prepareWebApp(webApp);
  }

  const telegramId = await resolveTelegramId(webApp);
  if (telegramId) {
    try {
      const customer = await shopLoginWithTelegramId(telegramId);
      return { customer, webApp };
    } catch (err) {
      if (err instanceof ShopApiError && err.status === 403) {
        throw new NotRegisteredError(
          {
            telegramId,
            initData: webApp?.initData?.trim() ?? "",
            user: webApp?.initDataUnsafe?.user ?? null,
          },
          webApp,
        );
      }
      throw err;
    }
  }

  if (!webApp) {
    throw new ShopApiError(
      "Open Products from the Medaf Telegram bot to browse the catalog.",
      401,
    );
  }

  throw new ShopApiError(
    "Could not read your Telegram user. Open Products from the bot keyboard, then try again.",
    401,
  );
}

export function ShopAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ShopAuthStatus>("loading");
  const [registration, setRegistration] =
    useState<ShopRegistrationContext | null>(null);
  const [customer, setCustomer] = useState<ShopCustomer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [webApp, setWebApp] = useState<TelegramWebApp | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Sign-in is paused until the status banner reports the API is back. */
  const waitingForConnection = useRef(false);

  useEffect(
    () =>
      onServiceRecovered(() => {
        if (!waitingForConnection.current) return;
        waitingForConnection.current = false;
        setAttempt((n) => n + 1);
      }),
    [],
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setStatus("loading");
      setError(null);
      try {
        const result = await authenticate();
        if (cancelled) return;
        setWebApp(result.webApp);
        setCustomer(result.customer);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        if (isShopConnectionError(err)) {
          // Not a sign-in problem: keep the loading screen while the global
          // banner shows "reconnecting", then sign in again automatically.
          waitingForConnection.current = true;
          setWebApp(window.Telegram?.WebApp ?? null);
          return;
        }
        clearShopToken();
        setCustomer(null);
        if (err instanceof NotRegisteredError) {
          setWebApp(err.webApp);
          setRegistration(err.registration);
          setStatus("unregistered");
          return;
        }
        setWebApp(window.Telegram?.WebApp ?? null);
        setStatus("error");
        setError(
          err instanceof Error
            ? err.message
            : "Could not sign you in from Telegram.",
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const value = useMemo<ShopAuthState>(
    () => ({
      status,
      customer,
      error,
      webApp,
      retry: () => setAttempt((n) => n + 1),
    }),
    [status, customer, error, webApp],
  );

  const handleRegistered = useCallback((registered: ShopCustomer) => {
    setCustomer(registered);
    setRegistration(null);
    setError(null);
    setStatus("ready");
  }, []);

  return (
    <ShopAuthContext.Provider value={value}>
      {status === "unregistered" && registration ? (
        <ShopRegistrationWizard
          registration={registration}
          webApp={webApp}
          onRegistered={handleRegistered}
        />
      ) : (
        children
      )}
    </ShopAuthContext.Provider>
  );
}
