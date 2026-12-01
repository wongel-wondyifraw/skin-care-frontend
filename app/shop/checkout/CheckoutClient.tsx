"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useShopAuth } from "@/components/shop/ShopAuthProvider";
import { ShopBackLink } from "@/components/shop/ShopBackLink";
import { ShopCheckoutForm } from "@/components/shop/ShopCheckoutForm";
import type { ShopProduct } from "@/components/shop/ShopProductTile";
import { shopFetchCached, ShopApiError } from "@/lib/shop-api";
import { parseVariantLines, SHOP_MOQ } from "@/lib/shop-ux";

export default function CheckoutClient() {
  const searchParams = useSearchParams();
  const productId = searchParams.get("productId") ?? "";
  const qtyParam = Number(searchParams.get("qty") ?? String(SHOP_MOQ));
  const quantity =
    Number.isFinite(qtyParam) && qtyParam >= SHOP_MOQ ? Math.floor(qtyParam) : SHOP_MOQ;
  // Mix & match: `lines=variantId:qty,...`. Legacy links send a single
  // `variantId` + `qty`, which maps onto the same shape.
  const linesParam = searchParams.get("lines");
  const legacyVariantId = searchParams.get("variantId") ?? "";
  const requestedLines = linesParam
    ? parseVariantLines(linesParam)
    : legacyVariantId
      ? [{ variantId: legacyVariantId, quantity }]
      : [];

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

  const variants = product.variants ?? [];
  const needsVariant = Boolean(product.hasVariants && variants.length);
  const base = {
    productId: product.id,
    discountPercent: Number(product.discountPercent) || 0,
    discountEndsAt: product.discountEndsAt ?? null,
  };
  const listPrice = (adj: number) =>
    Math.max(0, (Number(product.price) || 0) + (Number(adj) || 0));

  const checkoutLines = needsVariant
    ? requestedLines.flatMap((l) => {
        const v = variants.find((x) => x.id === l.variantId);
        if (!v || v.stock <= 0) return [];
        return [
          {
            ...base,
            variantId: v.id,
            name: `${product.name} (${v.label})`,
            quantity: Math.min(l.quantity, v.stock),
            price: listPrice(v.priceAdjustment),
          },
        ];
      })
    : [
        {
          ...base,
          name: product.name,
          quantity: Math.min(quantity, product.stock),
          price: listPrice(0),
        },
      ];
  const totalUnits = checkoutLines.reduce((sum, l) => sum + l.quantity, 0);

  if (needsVariant && checkoutLines.length === 0) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <ShopBackLink href={backHref} label={backLabel} />
        <div className="space-y-3 py-10 text-center">
          <p className="text-base font-semibold">Choose your options first</p>
          <p className="text-sm text-muted-foreground">
            {product.name} comes in {variants.length} options — pick quantities for any mix of them.
          </p>
          <Button asChild>
            <Link href={`/shop/${product.id}`}>Choose options</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (totalUnits < SHOP_MOQ) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <ShopBackLink href={backHref} label={backLabel} />
        <div className="space-y-3 py-10 text-center">
          <p className="text-base font-semibold">Not enough stock for this order</p>
          <p className="text-sm text-muted-foreground">
            The minimum is {SHOP_MOQ} units per product and only {totalUnits} are available
            for your selection.
          </p>
          <Button asChild variant="outline">
            <Link href={`/shop/${product.id}`}>Adjust options</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div id="checkout-page" className="mx-auto w-full max-w-lg space-y-5 animate-in fade-in duration-300">
      <ShopBackLink href={backHref} label={backLabel} />
      <div className="checkout-header flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Checkout</h1>
        <span className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          <Lock className="size-3" />
          Secure
        </span>
      </div>

      <div className="checkout-body">
        <ShopCheckoutForm
          lines={checkoutLines}
          defaultAddress={customer?.address}
          defaultLat={customer?.locationLat}
          defaultLon={customer?.locationLon}
          submitLabel="Place order"
        />
      </div>
    </div>
  );
}
