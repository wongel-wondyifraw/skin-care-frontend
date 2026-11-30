"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useShopAuth } from "@/components/shop/ShopAuthProvider";
import { ShopBackLink } from "@/components/shop/ShopBackLink";
import { ShopCheckoutForm } from "@/components/shop/ShopCheckoutForm";
import type { ShopProduct } from "@/components/shop/ShopProductTile";
import { shopFetchCached, ShopApiError } from "@/lib/shop-api";

export default function CheckoutClient() {
  const searchParams = useSearchParams();
  const productId = searchParams.get("productId") ?? "";
  const variantId = searchParams.get("variantId") ?? "";
  const qtyParam = Number(searchParams.get("qty") ?? "6");
  const quantity =
    Number.isFinite(qtyParam) && qtyParam >= 6 ? Math.floor(qtyParam) : 6;

  const { status, error: authError, retry, customer } = useShopAuth();
  const [product, setProduct] = useState<ShopProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const backHref = productId ? `/shop/${productId}` : "/shop";
  const backLabel = productId ? "Product" : "Catalog";

  useEffect(() => {
    if (status !== "ready" || !productId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const data = await shopFetchCached<ShopProduct>(
          `/shop/products/${productId}`,
          45_000,
        );
        if (!cancelled) setProduct(data);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ShopApiError
              ? err.message
              : "Failed to load product.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, productId]);

  if (status === "loading" || (status === "ready" && loading)) {
    return (
      <div className="mx-auto max-w-lg space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-24" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <Skeleton className="h-44 w-full rounded-2xl" />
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

  if (!productId || error || !product) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <ShopBackLink href="/shop" label="Catalog" />
        <div className="space-y-3 text-center">
          <p className="text-sm text-destructive">
            {error || "Choose a product to order."}
          </p>
          <Button asChild variant="outline">
            <Link href="/shop">Back to catalog</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (product.stock <= 0) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <ShopBackLink href={backHref} label={backLabel} />
        <div className="space-y-3 text-center">
          <p className="text-sm text-muted-foreground">
            This product is currently unavailable.
          </p>
          <Button asChild variant="outline">
            <Link href="/shop">Back to catalog</Link>
          </Button>
        </div>
      </div>
    );
  }

  const matchedVariant = variantId
    ? product.variants?.find((v) => v.id === variantId) ?? null
    : null;
  const effectivePrice =
    (Number(product.price) || 0) +
    (matchedVariant ? Number(matchedVariant.priceAdjustment) || 0 : 0);
  const effectiveStock = matchedVariant
    ? matchedVariant.stock
    : product.stock;
  const qty = Math.min(quantity, effectiveStock);

  return (
    <div className="mx-auto w-full max-w-lg space-y-4">
      <ShopBackLink href={backHref} label={backLabel} />
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Order</h1>
        <p className="text-xs text-muted-foreground">
          Place this item here in the shop. Use the cart for multiple products.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <ShopCheckoutForm
          lines={[
            {
              productId: product.id,
              variantId: matchedVariant?.id ?? undefined,
              name: matchedVariant
                ? `${product.name} (${matchedVariant.label})`
                : product.name,
              quantity: qty,
              price: effectivePrice,
              discountPercent: Number(product.discountPercent) || 0,
              discountEndsAt: product.discountEndsAt ?? null,
            },
          ]}
          defaultAddress={customer?.address}
          defaultLat={customer?.locationLat}
          defaultLon={customer?.locationLon}
          submitLabel="Place order"
        />
      </div>

      <Button asChild variant="ghost" className="w-full">
        <Link href="/shop/cart">Go to cart instead</Link>
      </Button>
    </div>
  );
}
