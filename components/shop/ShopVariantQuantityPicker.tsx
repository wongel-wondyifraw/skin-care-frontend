"use client";

import { CheckCircle2, Minus, Plus } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { haptic, SHOP_MOQ } from "@/lib/shop-ux";
import { cn } from "@/lib/utils";
import { ShopProductImage } from "./ShopProductImage";
import type { ShopProductVariant } from "./ShopProductTile";

type ShopVariantQuantityPickerProps = {
  variants: ShopProductVariant[];
  quantities: Record<string, number>;
  onChange: (variantId: string, quantity: number) => void;
  /** Variant whose photo is shown in the gallery. */
  previewId: string | null;
  onPreview: (variant: ShopProductVariant) => void;
  /** Sale-adjusted unit price for a variant. */
  unitPriceOf: (variant: ShopProductVariant) => number;
};

const TYPE_TITLES: Record<string, string> = {
  color: "Colors",
  shade: "Shades",
  size: "Sizes",
  scent: "Scents",
  type: "Types",
};

/**
 * Wholesale mix-and-match: order any quantity of each option, as long as the
 * product total reaches the minimum (e.g. 2 Red + 4 Blue = 6).
 */
export function ShopVariantQuantityPicker({
  variants,
  quantities,
  onChange,
  previewId,
  onPreview,
  unitPriceOf,
}: ShopVariantQuantityPickerProps) {
  const total = variants.reduce((sum, v) => sum + (quantities[v.id] || 0), 0);
  const metMoq = total >= SHOP_MOQ;
  const progress = Math.min(1, total / SHOP_MOQ);
  const title = TYPE_TITLES[variants[0]?.variantType ?? ""] ?? "Options";

  function step(v: ShopProductVariant, delta: number) {
    const current = quantities[v.id] || 0;
    // First tap on an empty row jumps straight to a useful amount.
    const next =
      current === 0 && delta > 0 && total === 0
        ? Math.min(SHOP_MOQ, v.stock)
        : current + delta;
    const clamped = Math.max(0, Math.min(v.stock, next));
    if (clamped === current) return;
    haptic.select();
    onChange(v.id, clamped);
    if (clamped > 0) onPreview(v);
  }

  return (
    <section
      id="product-variant-picker"
      className="variant-picker space-y-3"
      aria-label={`Choose ${title.toLowerCase()} and quantities`}
    >
      <div className="variant-picker-header space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {title} · mix &amp; match
          </p>
          <p
            className={cn(
              "flex items-center gap-1 text-[12px] font-medium transition-colors",
              metMoq ? "text-emerald-700" : "text-muted-foreground",
            )}
            aria-live="polite"
          >
            {metMoq ? (
              <CheckCircle2 className="size-3.5 animate-in zoom-in-50 duration-200" />
            ) : null}
            {metMoq
              ? `${total} units`
              : `${total} of ${SHOP_MOQ} minimum`}
          </p>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div
            className={cn(
              "h-full rounded-full transition-[width,background-color] duration-500 ease-out",
              metMoq ? "bg-emerald-600" : "bg-primary",
            )}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <p className="text-[11px] text-muted-foreground">
          Combine any options — the {SHOP_MOQ}-unit minimum counts across all of them.
        </p>
      </div>

      <ul className="variant-rows divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {variants.map((v) => {
          const qty = quantities[v.id] || 0;
          const soldOut = v.stock <= 0;
          const adj = Number(v.priceAdjustment) || 0;
          const previewing = previewId === v.id;
          return (
            <li
              key={v.id}
              className={cn(
                "variant-row flex items-center gap-3 px-3 py-2.5 transition-colors duration-200",
                qty > 0 && "bg-primary/[0.04]",
                soldOut && "opacity-50",
              )}
            >
              <button
                type="button"
                onClick={() => onPreview(v)}
                aria-label={`Preview ${v.label}`}
                className={cn(
                  "press relative size-11 shrink-0 overflow-hidden rounded-xl transition-shadow",
                  previewing
                    ? "ring-2 ring-foreground ring-offset-2 ring-offset-card"
                    : "ring-1 ring-black/10",
                )}
                style={!v.image && v.colorHex ? { backgroundColor: v.colorHex } : undefined}
              >
                {v.image ? (
                  <ShopProductImage src={v.image} alt="" sizes="44px" compact />
                ) : !v.colorHex ? (
                  <span className="flex size-full items-center justify-center bg-muted text-[11px] font-semibold text-muted-foreground">
                    {v.label.slice(0, 2).toUpperCase()}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => onPreview(v)}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate text-[14px] font-medium text-foreground">
                  {v.label}
                </span>
                <span className="block text-[11px] text-muted-foreground tabular-nums">
                  {formatMoney(unitPriceOf(v))}
                  {adj !== 0 && (
                    <span className="text-muted-foreground/80">
                      {" "}
                      ({adj > 0 ? "+" : "−"}
                      {Math.abs(adj).toLocaleString("en-US")})
                    </span>
                  )}
                  {" · "}
                  <span
                    className={cn(
                      soldOut
                        ? "text-destructive"
                        : v.stock < 15
                          ? "text-amber-700"
                          : undefined,
                    )}
                  >
                    {soldOut ? "Sold out" : `${v.stock} left`}
                  </span>
                </span>
              </button>

              <div
                className={cn(
                  "quantity-stepper flex h-9 shrink-0 items-center rounded-full border transition-colors",
                  qty > 0 ? "border-foreground/70" : "border-border",
                )}
              >
                <button
                  type="button"
                  aria-label={`Fewer ${v.label}`}
                  disabled={qty <= 0}
                  onClick={() => step(v, -1)}
                  className="press flex size-9 items-center justify-center rounded-full disabled:opacity-25"
                >
                  <Minus className="size-3.5" />
                </button>
                <span
                  key={qty}
                  className={cn(
                    "w-7 text-center text-[14px] tabular-nums animate-in fade-in zoom-in-95 duration-150",
                    qty > 0 ? "font-semibold text-foreground" : "text-muted-foreground",
                  )}
                  aria-label={`${v.label} quantity`}
                >
                  {qty}
                </span>
                <button
                  type="button"
                  aria-label={`More ${v.label}`}
                  disabled={soldOut || qty >= v.stock}
                  onClick={() => step(v, 1)}
                  className="press flex size-9 items-center justify-center rounded-full disabled:opacity-25"
                >
                  <Plus className="size-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
