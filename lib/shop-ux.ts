"use client";

/**
 * Minimum wholesale quantity per PRODUCT, summed across its options
 * (e.g. 2 red + 4 blue = 6). Must match MIN_UNITS_PER_PRODUCT in the backend.
 */
export const SHOP_MOQ = 6;
/** Units across the order that unlock free delivery — must match OrderService. */
export const FREE_DELIVERY_UNITS = 12;

/** A product can only be ordered if its total stock (all options) covers the MOQ. */
export function canOrderStock(stock: number | null | undefined): boolean {
  return (Number(stock) || 0) >= SHOP_MOQ;
}

/** Parse `variantId:qty,variantId:qty` from a checkout URL. */
export function parseVariantLines(raw: string | null): { variantId: string; quantity: number }[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((pair) => {
      const [variantId, q] = pair.split(":");
      return { variantId: (variantId || "").trim(), quantity: Math.floor(Number(q)) };
    })
    .filter((l) => l.variantId && Number.isFinite(l.quantity) && l.quantity > 0);
}

export function formatVariantLines(lines: { variantId: string; quantity: number }[]): string {
  return lines.map((l) => `${l.variantId}:${l.quantity}`).join(",");
}

type HapticImpact = "light" | "medium" | "heavy" | "rigid" | "soft";
type HapticNotice = "success" | "warning" | "error";

type TgHaptics = {
  impactOccurred?: (style: HapticImpact) => void;
  notificationOccurred?: (type: HapticNotice) => void;
  selectionChanged?: () => void;
};

function haptics(): TgHaptics | null {
  if (typeof window === "undefined") return null;
  const wa = window.Telegram?.WebApp as
    | { HapticFeedback?: TgHaptics; isVersionAtLeast?: (v: string) => boolean }
    | undefined;
  if (!wa?.HapticFeedback) return null;
  // HapticFeedback exists from Bot API 6.1; older clients log warnings.
  if (wa.isVersionAtLeast && !wa.isVersionAtLeast("6.1")) return null;
  return wa.HapticFeedback;
}

/** Telegram native haptics — silently no-ops in a normal browser. */
export const haptic = {
  tap(style: HapticImpact = "light") {
    try {
      haptics()?.impactOccurred?.(style);
    } catch {
      // ignore
    }
  },
  select() {
    try {
      haptics()?.selectionChanged?.();
    } catch {
      // ignore
    }
  },
  notify(type: HapticNotice) {
    try {
      haptics()?.notificationOccurred?.(type);
    } catch {
      // ignore
    }
  },
};
