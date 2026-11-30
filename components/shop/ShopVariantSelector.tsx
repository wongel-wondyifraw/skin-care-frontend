"use client";

import { useMemo } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Money } from "@/components/Money";
import type { ShopProductVariant } from "./ShopProductTile";

type ShopVariantSelectorProps = {
  variants: ShopProductVariant[];
  selectedVariant: ShopProductVariant | null;
  onSelect: (variant: ShopProductVariant) => void;
  basePrice: number;
};

export function ShopVariantSelector({
  variants,
  selectedVariant,
  onSelect,
  basePrice,
}: ShopVariantSelectorProps) {
  if (!variants || variants.length === 0) {
    return null;
  }

  // Determine dominant variant type for header title
  const primaryType = variants[0]?.variantType || "option";
  const typeTitle =
    primaryType === "color"
      ? "Select Color"
      : primaryType === "shade"
        ? "Select Shade"
        : primaryType === "size"
          ? "Select Size"
          : primaryType === "scent"
            ? "Select Scent"
            : "Select Option";

  return (
    <div
      id="product-variant-selector"
      className="space-y-3 rounded-2xl border border-border/70 bg-card/60 p-3.5 backdrop-blur-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-foreground/80">
          {typeTitle}
        </p>
        {selectedVariant && (
          <span className="text-[12px] font-medium text-foreground">
            {selectedVariant.label}
          </span>
        )}
      </div>

      {/* Variant items list */}
      <div className="flex flex-wrap items-center gap-2">
        {variants.map((v) => {
          const isSelected = selectedVariant?.id === v.id;
          const isOutOfStock = v.stock <= 0;
          const isColorType =
            (v.variantType === "color" || v.variantType === "shade") &&
            Boolean(v.colorHex);

          if (isColorType && v.colorHex) {
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelect(v)}
                disabled={isOutOfStock}
                aria-pressed={isSelected}
                aria-label={`${v.label}${isOutOfStock ? " - Out of stock" : ""}`}
                className={`group relative flex size-9 items-center justify-center rounded-full transition-all duration-150 ${
                  isSelected
                    ? "ring-2 ring-primary ring-offset-2 ring-offset-background scale-105"
                    : "ring-1 ring-border/80 hover:scale-105"
                } ${isOutOfStock ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}
                style={{ backgroundColor: v.colorHex }}
              >
                {isSelected && (
                  <Check
                    className={`size-4 drop-shadow-xs ${
                      // Contrast check helper: simple heuristic for white checkmark
                      v.colorHex.toLowerCase() === "#ffffff" ||
                      v.colorHex.toLowerCase() === "#fff"
                        ? "text-black"
                        : "text-white"
                    }`}
                    strokeWidth={2.75}
                  />
                )}
                {isOutOfStock && (
                  <span className="absolute inset-x-0 h-0.5 rotate-45 bg-destructive/90 rounded-full" />
                )}
              </button>
            );
          }

          // Non-color pills (e.g. Size, Scent, Custom)
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelect(v)}
              disabled={isOutOfStock}
              aria-pressed={isSelected}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all ${
                isSelected
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-card text-foreground hover:bg-muted/80"
              } ${isOutOfStock ? "opacity-40 cursor-not-allowed line-through" : "cursor-pointer"}`}
            >
              <span>{v.label}</span>
              {v.priceAdjustment !== 0 && (
                <span
                  className={`text-[10px] ${
                    isSelected ? "text-primary-foreground/90" : "text-muted-foreground"
                  }`}
                >
                  {v.priceAdjustment > 0
                    ? `(+ETB ${v.priceAdjustment})`
                    : `(-ETB ${Math.abs(v.priceAdjustment)})`}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected variant details bar */}
      {selectedVariant && (
        <div className="flex items-center justify-between border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-foreground">
              {selectedVariant.label}
            </span>
            {selectedVariant.stock <= 0 ? (
              <Badge variant="destructive" className="h-4 px-1.5 text-[9px]">
                Out of stock
              </Badge>
            ) : selectedVariant.stock < 10 ? (
              <span className="text-amber-600 dark:text-amber-400">
                Only {selectedVariant.stock} left
              </span>
            ) : (
              <span className="text-emerald-600 dark:text-emerald-400">
                In stock ({selectedVariant.stock})
              </span>
            )}
          </div>
          {selectedVariant.priceAdjustment !== 0 && (
            <div className="flex items-center gap-1">
              <span>Unit:</span>
              <Money
                amount={Math.max(
                  0,
                  basePrice + Number(selectedVariant.priceAdjustment),
                )}
                size="xs"
                className="font-semibold text-foreground"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

