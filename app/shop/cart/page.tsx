"use client";

import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  PartyPopper,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useShopAuth } from "@/components/shop/ShopAuthProvider";
import { useShopCart, type CartItem } from "@/components/shop/ShopCartProvider";
import { ShopBackLink } from "@/components/shop/ShopBackLink";
import { ShopCheckoutForm } from "@/components/shop/ShopCheckoutForm";
import { ShopProductImage } from "@/components/shop/ShopProductImage";
import { formatMoney } from "@/lib/format";
import { shopSalePrice } from "@/lib/shop-pricing";
import { FREE_DELIVERY_UNITS, haptic, SHOP_MOQ } from "@/lib/shop-ux";
import { cn } from "@/lib/utils";

type ProductGroup = {
  productId: string;
  name: string;
  brand?: string | null;
  image: string;
  units: number;
  lines: CartItem[];
};

function groupByProduct(items: CartItem[]): ProductGroup[] {
  const map = new Map<string, ProductGroup>();
  for (const item of items) {
    const g = map.get(item.productId) ?? {
      productId: item.productId,
      name: item.name,
      brand: item.brand,
      image: item.image,
      units: 0,
      lines: [],
    };
    g.units += item.quantity;
    g.lines.push(item);
    map.set(item.productId, g);
  }
  return [...map.values()];
}

export default function ShopCartPage() {
  const { status, error: authError, retry, customer } = useShopAuth();
  const { items, setQuantity, removeItem, clear, subtotal, moqShortfalls } = useShopCart();

  if (status === "loading") {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4" aria-busy="true">
        <Skeleton className="h-7 w-28" />
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="flex gap-3 rounded-2xl border border-border bg-card p-3">
            <Skeleton className="size-16 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2 py-0.5">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
              <Skeleton className="h-8 w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center space-y-3">
        <h1 className="text-base font-semibold text-foreground">Sign in required</h1>
        <p className="text-xs text-muted-foreground">{authError}</p>
        <Button type="button" onClick={retry} size="sm">
          Try again
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <ShopBackLink href="/shop" label="Catalog" />
        <div
          id="cart-empty"
          className="space-y-4 py-14 text-center animate-in fade-in slide-in-from-bottom-2 duration-500"
        >
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <ShoppingBag className="size-7" strokeWidth={1.5} />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-foreground">Your cart is empty</h1>
            <p className="mx-auto max-w-xs text-sm text-muted-foreground">
              Add products from the catalog. Mix any options — {SHOP_MOQ} units minimum per product.
            </p>
          </div>
          <Button asChild className="press rounded-full px-6">
            <Link href="/shop">Browse products</Link>
          </Button>
        </div>
      </div>
    );
  }

  const groups = groupByProduct(items);
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const freeDelivery = totalUnits >= FREE_DELIVERY_UNITS;
  const unitsToFree = Math.max(0, FREE_DELIVERY_UNITS - totalUnits);
  const blockedReason =
    moqShortfalls.length === 0
      ? null
      : moqShortfalls.length === 1
        ? `Add ${moqShortfalls[0].missing} more of ${moqShortfalls[0].name} to reach ${SHOP_MOQ}.`
        : `${moqShortfalls.length} products are below the ${SHOP_MOQ}-unit minimum.`;

  return (
    <div id="cart-page" className="mx-auto w-full max-w-lg space-y-5">
      <ShopBackLink href="/shop" label="Catalog" />

      <div className="cart-header flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Cart</h1>
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {totalUnits} units · {formatMoney(subtotal)}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={clear}
          className="h-8 gap-1 text-xs text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
          Clear
        </Button>
      </div>

      {/* Free-delivery progress */}
      <div
        id="cart-free-delivery"
        className={cn(
          "space-y-2 rounded-2xl px-4 py-3 text-[13px] transition-colors duration-500",
          freeDelivery ? "bg-emerald-500/10 text-emerald-800" : "bg-muted/70 text-foreground",
        )}
      >
        <p className="flex items-center gap-2 font-medium">
          {freeDelivery ? (
            <PartyPopper className="size-4 shrink-0 animate-in zoom-in-50 duration-300" />
          ) : (
            <Truck className="size-4 shrink-0" />
          )}
          {freeDelivery
            ? "You’ve unlocked free delivery"
            : `Add ${unitsToFree} more unit${unitsToFree === 1 ? "" : "s"} for free delivery`}
        </p>
        <div className="h-1 overflow-hidden rounded-full bg-black/10" aria-hidden>
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-700 ease-out",
              freeDelivery ? "bg-emerald-600" : "bg-primary",
            )}
            style={{ width: `${Math.min(1, totalUnits / FREE_DELIVERY_UNITS) * 100}%` }}
          />
        </div>
      </div>

      {/* Items grouped by product */}
      <ul id="cart-items" className="space-y-3">
        {groups.map((g, gi) => {
          const short = Math.max(0, SHOP_MOQ - g.units);
          return (
            <li
              key={g.productId}
              className="cart-product overflow-hidden rounded-2xl border border-border bg-card animate-in fade-in slide-in-from-bottom-2 duration-400 fill-mode-both"
              style={{ animationDelay: `${Math.min(gi, 6) * 50}ms` }}
            >
              <div className="flex items-center gap-3 p-3">
                <Link
                  href={`/shop/${g.productId}`}
                  className="press relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted"
                >
                  <ShopProductImage src={g.image} alt={g.name} sizes="64px" compact />
                </Link>
                <div className="min-w-0 flex-1">
                  {g.brand?.trim() && (
                    <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      {g.brand.trim()}
                    </p>
                  )}
                  <Link
                    href={`/shop/${g.productId}`}
                    className="line-clamp-2 text-[14px] font-semibold leading-snug text-foreground no-underline"
                  >
                    {g.name}
                  </Link>
                  <p
                    className={cn(
                      "mt-0.5 flex items-center gap-1 text-[11px] font-medium",
                      short ? "text-amber-700" : "text-emerald-700",
                    )}
                  >
                    {short ? (
                      <AlertCircle className="size-3 shrink-0" />
                    ) : (
                      <CheckCircle2 className="size-3 shrink-0" />
                    )}
                    {short
                      ? `${g.units} of ${SHOP_MOQ} — add ${short} more (any option)`
                      : `${g.units} units`}
                  </p>
                </div>
              </div>

              <ul className="divide-y divide-border/70 border-t border-border/70">
                {g.lines.map((item) => {
                  const unit = shopSalePrice(item);
                  return (
                    <li
                      key={`${item.productId}-${item.variantId || "base"}`}
                      className="cart-line flex items-center gap-3 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-[13px] font-medium text-foreground">
                          {item.colorHex && (
                            <span
                              className="size-3 shrink-0 rounded-full ring-1 ring-black/10"
                              style={{ backgroundColor: item.colorHex }}
                            />
                          )}
                          {item.variantLabel || "Standard"}
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {formatMoney(unit)} · {formatMoney(unit * item.quantity)}
                        </p>
                      </div>
                      <div className="quantity-stepper flex h-9 shrink-0 items-center rounded-full border border-border">
                        <button
                          type="button"
                          aria-label={
                            item.quantity <= 1 ? `Remove ${item.variantLabel || item.name}` : "Decrease quantity"
                          }
                          onClick={() => {
                            haptic.select();
                            if (item.quantity <= 1) removeItem(item.productId, item.variantId);
                            else setQuantity(item.productId, item.quantity - 1, item.variantId);
                          }}
                          className="press flex size-9 items-center justify-center rounded-full text-foreground"
                        >
                          {item.quantity <= 1 ? (
                            <Trash2 className="size-3.5 text-destructive" />
                          ) : (
                            <Minus className="size-3.5" />
                          )}
                        </button>
                        <span
                          key={item.quantity}
                          className="w-7 text-center text-[14px] font-semibold tabular-nums animate-in fade-in zoom-in-95 duration-150"
                        >
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={item.quantity >= item.stock}
                          onClick={() => {
                            haptic.select();
                            setQuantity(item.productId, item.quantity + 1, item.variantId);
                          }}
                          className="press flex size-9 items-center justify-center rounded-full text-foreground disabled:opacity-25"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>

      {/* Checkout */}
      <div id="cart-checkout" className="cart-checkout space-y-4 border-t border-border pt-6">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">Checkout</h2>
        <ShopCheckoutForm
          hideLineItems
          blockedReason={blockedReason}
          lines={items.map((item) => ({
            productId: item.productId,
            variantId: item.variantId || undefined,
            name: item.variantLabel ? `${item.name} (${item.variantLabel})` : item.name,
            quantity: item.quantity,
            price: item.price,
            discountPercent: item.discountPercent,
            discountEndsAt: item.discountEndsAt,
          }))}
          defaultAddress={customer?.address}
          defaultLat={customer?.locationLat}
          defaultLon={customer?.locationLon}
          onSuccess={clear}
          submitLabel="Place order for cart"
        />
      </div>
    </div>
  );
}
