"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  BadgeCheck,
  Check,
  Minus,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useShopAuth } from "@/components/shop/ShopAuthProvider";
import { useShopCart } from "@/components/shop/ShopCartProvider";
import type { ShopProduct, ShopProductVariant } from "@/components/shop/ShopProductTile";
import { ShopPrice, ShopSaleBadge } from "@/components/shop/ShopPrice";
import { ShopBackLink } from "@/components/shop/ShopBackLink";
import { ShopProductDescription } from "@/components/shop/ShopProductDescription";
import { ShopVariantQuantityPicker } from "@/components/shop/ShopVariantQuantityPicker";
import { ShopProductImage } from "@/components/shop/ShopProductImage";
import { shopFetchCached, ShopApiError, isShopConnectionError } from "@/lib/shop-api";
import { useServiceRecoveryKey } from "@/components/ServiceStatusBanner";
import { activeDiscountPercent, shopSalePrice } from "@/lib/shop-pricing";
import { flyImageToCart } from "@/lib/fly-to-cart";
import { formatMoney } from "@/lib/format";
import {
  canOrderStock,
  formatVariantLines,
  FREE_DELIVERY_UNITS,
  haptic,
  SHOP_MOQ,
} from "@/lib/shop-ux";
import { cn } from "@/lib/utils";

type GallerySlide = { src: string; variantId: string | null };

function buildGallery(product: ShopProduct): GallerySlide[] {
  const slides: GallerySlide[] = [{ src: product.image || "", variantId: null }];
  const seen = new Set([product.image || ""]);
  for (const v of product.variants ?? []) {
    const src = v.image?.trim();
    if (src && !seen.has(src)) {
      seen.add(src);
      slides.push({ src, variantId: v.id });
    }
  }
  return slides;
}

export default function ShopProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : "";
  const { status, error: authError, retry } = useShopAuth();
  const recoveryKey = useServiceRecoveryKey();
  const { addItem } = useShopCart();
  const [product, setProduct] = useState<ShopProduct | null>(null);
  /** Option whose photo / price is being previewed. */
  const [previewVariant, setPreviewVariant] = useState<ShopProductVariant | null>(null);
  /** Products without options: a single quantity. */
  const [quantity, setQuantity] = useState(SHOP_MOQ);
  /** Products with options: quantity per option (mix & match). */
  const [variantQty, setVariantQty] = useState<Record<string, number>>({});
  const [activeSlide, setActiveSlide] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const galleryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status !== "ready" || !id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    let waiting = false;
    (async () => {
      try {
        const data = await shopFetchCached<ShopProduct>(`/shop/products/${id}`, 45_000);
        if (cancelled) return;
        setProduct(data);
        const variants = data.variants ?? [];
        // Pre-fill the first option that can cover the minimum on its own,
        // so single-option buyers can tap "Buy now" straight away.
        const starter =
          variants.find((v) => v.stock >= SHOP_MOQ) ??
          variants.find((v) => v.stock > 0) ??
          variants[0] ??
          null;
        setPreviewVariant(starter);
        setVariantQty(
          starter && starter.stock >= SHOP_MOQ ? { [starter.id]: SHOP_MOQ } : {},
        );
        setQuantity(SHOP_MOQ);
      } catch (err) {
        if (cancelled) return;
        if (isShopConnectionError(err)) {
          // Keep the skeleton; the status banner reloads this on reconnect.
          waiting = true;
          return;
        }
        setError(err instanceof ShopApiError ? err.message : "Failed to load product.");
      } finally {
        if (!cancelled && !waiting) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, id, reloadKey, recoveryKey]);

  const gallery = useMemo(() => (product ? buildGallery(product) : []), [product]);
  const variants = useMemo(() => product?.variants ?? [], [product]);
  const hasVariants = Boolean(product?.hasVariants && variants.length);

  const scrollToSlide = useCallback((index: number) => {
    const el = galleryRef.current;
    if (!el) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
  }, []);

  // Previewing an option brings its photo into view (if it has one).
  useEffect(() => {
    if (!previewVariant) return;
    const idx = gallery.findIndex((s) => s.variantId === previewVariant.id);
    if (idx >= 0) scrollToSlide(idx);
  }, [previewVariant, gallery, scrollToSlide]);

  /** List price (before sale) for an option — what the cart stores. */
  const listPriceOf = useCallback(
    (v: ShopProductVariant | null) =>
      product
        ? Math.max(
            0,
            (Number(product.price) || 0) + (v ? Number(v.priceAdjustment) || 0 : 0),
          )
        : 0,
    [product],
  );
  /** Sale-adjusted unit price for an option. */
  const unitPriceOf = useCallback(
    (v: ShopProductVariant | null) =>
      shopSalePrice({
        price: listPriceOf(v),
        discountPercent: product?.discountPercent,
        discountEndsAt: product?.discountEndsAt,
      }),
    [listPriceOf, product],
  );

  const totalStock = hasVariants
    ? variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
    : (product?.stock ?? 0);
  const productOrderable = canOrderStock(totalStock);
  const maxQty = Math.max(SHOP_MOQ, product?.stock ?? 0);

  const selectedLines = hasVariants
    ? variants
        .filter((v) => (variantQty[v.id] || 0) > 0)
        .map((v) => ({ variant: v, quantity: variantQty[v.id] }))
    : [];
  const totalUnits = hasVariants
    ? selectedLines.reduce((sum, l) => sum + l.quantity, 0)
    : quantity;
  const readyToBuy = productOrderable && totalUnits >= SHOP_MOQ;
  const lineTotal = hasVariants
    ? selectedLines.reduce((sum, l) => sum + unitPriceOf(l.variant) * l.quantity, 0)
    : unitPriceOf(null) * quantity;
  const displayImage = gallery[activeSlide]?.src || product?.image || "";

  function onGalleryScroll() {
    const el = galleryRef.current;
    if (!el || !el.clientWidth) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeSlide) setActiveSlide(idx);
  }

  function changeQty(next: number) {
    const clamped = Math.min(Math.max(next, SHOP_MOQ), maxQty);
    if (clamped !== quantity) haptic.select();
    setQuantity(clamped);
  }

  function handleAddToCart() {
    if (!product || !readyToBuy) return;
    const img = document.querySelector<HTMLElement>(`[data-detail-image="${product.id}"]`);
    flyImageToCart(img, displayImage);
    const base = {
      productId: product.id,
      name: product.name,
      brand: product.brand,
      discountPercent: Number(product.discountPercent) || 0,
      discountEndsAt: product.discountEndsAt ?? null,
    };
    if (hasVariants) {
      for (const { variant, quantity: q } of selectedLines) {
        addItem(
          {
            ...base,
            variantId: variant.id,
            variantLabel: variant.label,
            variantType: variant.variantType,
            colorHex: variant.colorHex ?? null,
            image: variant.image || product.image,
            price: listPriceOf(variant),
            stock: variant.stock,
          },
          q,
        );
      }
    } else {
      addItem(
        { ...base, image: product.image, price: listPriceOf(null), stock: product.stock },
        quantity,
      );
    }
    haptic.notify("success");
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1600);
  }

  function handleBuyNow() {
    if (!product || !readyToBuy) return;
    haptic.tap("medium");
    const q = new URLSearchParams({ productId: product.id });
    if (hasVariants) {
      q.set(
        "lines",
        formatVariantLines(
          selectedLines.map((l) => ({ variantId: l.variant.id, quantity: l.quantity })),
        ),
      );
    } else {
      q.set("qty", String(quantity));
    }
    router.push(`/shop/checkout?${q.toString()}`);
  }

  if (status === "loading" || (status === "ready" && loading)) {
    return (
      <div id="product-detail-loading" className="mx-auto max-w-lg space-y-4" aria-busy="true">
        <Skeleton className="aspect-[4/5] w-full rounded-3xl" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center space-y-3">
        <h1 className="text-lg font-semibold">Sign in required</h1>
        <p className="text-sm text-muted-foreground">{authError}</p>
        <Button type="button" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-md space-y-3 py-16 text-center">
        <p className="text-base font-semibold">We couldn’t load this product</p>
        <p className="text-sm text-muted-foreground">{error || "It may have been removed."}</p>
        <div className="flex justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
          <Button asChild>
            <Link href="/shop">Back to catalog</Link>
          </Button>
        </div>
      </div>
    );
  }

  const salePct = activeDiscountPercent(product.discountPercent, product.discountEndsAt);
  const isSkincare = product.isSkincare !== false;
  const skins = !isSkincare
    ? []
    : product.skinTypes?.length
      ? product.skinTypes.map((s) => s.name)
      : product.skinType?.name
        ? [product.skinType.name]
        : [];
  const quickPicks = [6, 12, 24].filter((n) => n <= (product.stock ?? 0));
  const unitsToFree = Math.max(0, FREE_DELIVERY_UNITS - totalUnits);
  const headlineItem = {
    price: listPriceOf(hasVariants ? previewVariant : null),
    discountPercent: product.discountPercent,
    discountEndsAt: product.discountEndsAt,
  };

  return (
    <div id="product-detail" className="relative mx-auto w-full max-w-lg">
      <div className="space-y-5 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]">
        <ShopBackLink href="/shop" label="Catalog" />

        {/* ── Gallery ── */}
        <section
          id="product-gallery"
          className="product-gallery relative -mx-3 sm:mx-0 animate-in fade-in duration-500"
        >
          <div
            ref={galleryRef}
            onScroll={onGalleryScroll}
            className="snap-gallery no-scrollbar flex overflow-x-auto sm:rounded-3xl"
            data-detail-image={product.id}
          >
            {gallery.map((slide, i) => (
              <div
                key={slide.src || i}
                className="gallery-slide relative aspect-[4/5] w-full shrink-0 bg-muted"
              >
                <ShopProductImage
                  src={slide.src}
                  alt={i === 0 ? product.name : `${product.name} — option ${i}`}
                  sizes="(max-width: 640px) 100vw, 512px"
                  priority={i === 0}
                />
              </div>
            ))}
          </div>

          <ShopSaleBadge
            percent={salePct}
            endsAt={product.discountEndsAt}
            className="right-3 top-3 rounded-xl sm:right-3"
          />
          {!productOrderable && (
            <span className="absolute left-3 top-3 z-[1] rounded-full bg-foreground/85 px-3 py-1 text-[11px] font-semibold text-background backdrop-blur">
              {totalStock <= 0 ? "Sold out" : "Low stock"}
            </span>
          )}

          {gallery.length > 1 && (
            <div className="gallery-dots absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
              {gallery.map((slide, i) => (
                <button
                  key={slide.src || i}
                  type="button"
                  aria-label={`Show image ${i + 1}`}
                  onClick={() => scrollToSlide(i)}
                  className={cn(
                    "h-1.5 rounded-full bg-white/90 shadow transition-all duration-300",
                    i === activeSlide ? "w-5" : "w-1.5 opacity-60",
                  )}
                />
              ))}
            </div>
          )}
        </section>

        {gallery.length > 1 && (
          <div id="product-thumbnails" className="no-scrollbar -mt-2 flex gap-2 overflow-x-auto">
            {gallery.map((slide, i) => (
              <button
                key={slide.src || i}
                type="button"
                aria-label={`Show image ${i + 1}`}
                onClick={() => scrollToSlide(i)}
                className={cn(
                  "press relative size-14 shrink-0 overflow-hidden rounded-xl bg-muted transition-all",
                  i === activeSlide
                    ? "ring-2 ring-foreground ring-offset-2 ring-offset-background"
                    : "opacity-70 hover:opacity-100",
                )}
              >
                <ShopProductImage src={slide.src} alt="" sizes="56px" compact />
              </button>
            ))}
          </div>
        )}

        {/* ── Title & price ── */}
        <section
          id="product-info"
          className="product-info space-y-2 animate-in fade-in slide-in-from-bottom-2 duration-500 fill-mode-both [animation-delay:80ms]"
        >
          {product.brand?.trim() && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              {product.brand.trim()}
            </p>
          )}
          <h1 className="text-[1.6rem] font-semibold leading-tight tracking-tight text-balance">
            {product.name}
          </h1>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <ShopPrice item={headlineItem} size="md" />
            <span className="text-xs text-muted-foreground">
              per unit{hasVariants && previewVariant ? ` · ${previewVariant.label}` : ""}
            </span>
          </div>
          {(product.category?.name || skins.length > 0) && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {product.category?.name && (
                <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-secondary-foreground">
                  {product.category.name}
                </span>
              )}
              {skins.map((s) => (
                <span
                  key={s}
                  className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground"
                >
                  {s === "All" ? "All skin types" : `${s} skin`}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* ── Options & quantity ── */}
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-500 fill-mode-both [animation-delay:160ms]">
          {hasVariants ? (
            <ShopVariantQuantityPicker
              variants={variants}
              quantities={variantQty}
              onChange={(variantId, q) =>
                setVariantQty((prev) => ({ ...prev, [variantId]: q }))
              }
              previewId={previewVariant?.id ?? null}
              onPreview={setPreviewVariant}
              unitPriceOf={unitPriceOf}
            />
          ) : (
            <section id="product-quantity" className="product-quantity space-y-3">
              <div className="flex items-baseline justify-between">
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Quantity
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Wholesale · min {SHOP_MOQ} units
                </p>
              </div>

              {productOrderable ? (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="quantity-stepper flex h-11 items-center rounded-full border border-border bg-card">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      disabled={quantity <= SHOP_MOQ}
                      onClick={() => changeQty(quantity - 1)}
                      className="press flex size-11 items-center justify-center rounded-full text-foreground disabled:opacity-30"
                    >
                      <Minus className="size-4" />
                    </button>
                    <span
                      key={quantity}
                      className="w-10 text-center text-[15px] font-semibold tabular-nums animate-in fade-in zoom-in-95 duration-150"
                      aria-live="polite"
                    >
                      {quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={quantity >= maxQty}
                      onClick={() => changeQty(quantity + 1)}
                      className="press flex size-11 items-center justify-center rounded-full text-foreground disabled:opacity-30"
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>
                  {quickPicks.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => changeQty(n)}
                      className={cn(
                        "press h-9 rounded-full border px-3.5 text-[12px] font-medium transition-colors",
                        quantity === n
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl bg-muted px-3 py-2.5 text-[13px] text-muted-foreground">
                  {totalStock <= 0
                    ? "This product is sold out."
                    : `Only ${totalStock} left — below the ${SHOP_MOQ}-unit minimum.`}{" "}
                  Ask support for restock dates.
                </p>
              )}
            </section>
          )}

          {productOrderable && totalUnits > 0 && (
            <p
              className={cn(
                "mt-3 flex items-center gap-1.5 text-[12px] transition-colors",
                unitsToFree === 0 ? "text-emerald-700" : "text-muted-foreground",
              )}
            >
              <Truck className="size-3.5 shrink-0" />
              {unitsToFree === 0
                ? "This order qualifies for free delivery"
                : `Add ${unitsToFree} more unit${unitsToFree === 1 ? "" : "s"} for free delivery`}
            </p>
          )}
        </div>

        {/* ── Assurance ── */}
        <ul
          id="product-perks"
          className="product-perks divide-y divide-border rounded-2xl border border-border bg-card text-[13px]"
        >
          <li className="flex items-center gap-3 px-4 py-3">
            <Wallet className="size-4 shrink-0 text-primary" />
            <span>
              <span className="font-semibold">Pay 50% now</span>
              <span className="text-muted-foreground"> · balance on delivery</span>
            </span>
          </li>
          <li className="flex items-center gap-3 px-4 py-3">
            <Truck className="size-4 shrink-0 text-primary" />
            <span>
              <span className="font-semibold">Delivered in 3–5 days</span>
              <span className="text-muted-foreground"> · or free store pickup</span>
            </span>
          </li>
          <li className="flex items-center gap-3 px-4 py-3">
            <BadgeCheck className="size-4 shrink-0 text-primary" />
            <span>
              <span className="font-semibold">Payments verified instantly</span>
              <span className="text-muted-foreground"> · CBE &amp; Telebirr</span>
            </span>
          </li>
        </ul>

        {product.description?.trim() && (
          <section id="product-description" className="product-description space-y-2">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              About this product
            </h2>
            <ShopProductDescription text={product.description} />
          </section>
        )}
      </div>

      {/* ── Sticky purchase bar ── */}
      <div
        id="product-action-bar"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 animate-in slide-in-from-bottom-4 fade-in duration-500"
      >
        <div className="pointer-events-auto border-t border-border/70 bg-background/90 backdrop-blur-xl">
          <div className="mx-auto flex max-w-lg items-center gap-2 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:px-4">
            <div className="mr-auto min-w-0 pl-1">
              <p className="text-[11px] leading-none text-muted-foreground">
                {!productOrderable
                  ? "Unavailable"
                  : totalUnits < SHOP_MOQ
                    ? `${SHOP_MOQ - totalUnits} more to reach ${SHOP_MOQ}`
                    : `${totalUnits} units`}
              </p>
              <p
                key={lineTotal}
                className="mt-1 truncate text-[17px] font-bold leading-none tabular-nums text-foreground animate-in fade-in duration-200"
              >
                {productOrderable && totalUnits > 0 ? formatMoney(lineTotal) : "—"}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className={cn(
                "press size-12 shrink-0 rounded-full transition-colors",
                added && "border-emerald-600 bg-emerald-50 text-emerald-700",
              )}
              disabled={!readyToBuy}
              onClick={handleAddToCart}
              aria-label={added ? "Added to cart" : "Add to cart"}
            >
              {added ? (
                <Check className="size-5 animate-in zoom-in-50 duration-200" strokeWidth={2.5} />
              ) : (
                <ShoppingCart className="size-5" strokeWidth={2} />
              )}
            </Button>
            <Button
              type="button"
              className="press h-12 shrink-0 gap-2 rounded-full px-6 text-[15px] font-semibold"
              disabled={!readyToBuy}
              onClick={handleBuyNow}
            >
              <ShoppingBag className="size-4" strokeWidth={2.25} />
              Buy now
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
