"use client";

import { memo } from "react";
import Link from "next/link";
import { ChevronRight, ShoppingBag, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShopPrice, ShopSaleBadge } from "@/components/shop/ShopPrice";
import { ShopProductImage } from "@/components/shop/ShopProductImage";
import { activeDiscountPercent } from "@/lib/shop-pricing";
import { flyImageToCart } from "@/lib/fly-to-cart";
import { canOrderStock, haptic } from "@/lib/shop-ux";

export type ShopProductVariant = {
  id: string;
  label: string;
  variantType: 'color' | 'size' | 'shade' | 'scent' | 'type' | 'custom';
  colorHex?: string | null;
  image?: string | null;
  priceAdjustment: number;
  stock: number;
  sortOrder: number;
};

export type ShopProduct = {
  id: string;
  name: string;
  brand?: string | null;
  description: string | null;
  image: string;
  category?: { id: string; name: string } | null;
  skinType?: { id: string; name: string } | null;
  skinTypes?: { id: string; name: string }[];
  stock: number;
  price: number;
  discountPercent?: number;
  discountEndsAt?: string | null;
  hasVariants?: boolean;
  variants?: ShopProductVariant[];
  /** false = general merchandise (no skin-type info). */
  isSkincare?: boolean;
};

type ShopProductTileProps = {
  prod: ShopProduct;
  priority?: boolean;
  /** Position in the grid — drives the staggered entrance. */
  index?: number;
  onAddToCart: (p: ShopProduct, sourceEl?: HTMLElement | null) => void;
  onOrderNow: (p: ShopProduct) => void;
};

function ShopProductTileComponent({
  prod,
  priority = false,
  index = 0,
  onAddToCart,
  onOrderNow,
}: ShopProductTileProps) {
  const hasOptions = Boolean(prod.hasVariants && prod.variants?.length);
  // MOQ is per product across options, so total stock is what matters.
  const orderable = canOrderStock(
    hasOptions
      ? (prod.variants ?? []).reduce((sum, v) => sum + Math.max(0, v.stock), 0)
      : prod.stock,
  );
  const salePct = activeDiscountPercent(prod.discountPercent, prod.discountEndsAt);
  const href = `/shop/${prod.id}`;

  return (
    <article
      className="product-tile group flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-card transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-lg animate-in fade-in slide-in-from-bottom-3 duration-500 fill-mode-both"
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
    >
      <Link
        href={href}
        className="press relative block aspect-[4/5] overflow-hidden bg-muted no-underline"
        data-product-image={prod.id}
      >
        <ShopProductImage
          src={prod.image}
          alt={prod.name}
          sizes="(max-width: 640px) 50vw, 33vw"
          priority={priority}
          imageClassName="group-hover:scale-[1.05] duration-700"
        />
        <ShopSaleBadge percent={salePct} endsAt={prod.discountEndsAt} />
        {!orderable && (
          <span className="absolute left-2 top-2 z-[1] rounded-full bg-foreground/85 px-2 py-0.5 text-[10px] font-semibold text-background backdrop-blur">
            Sold out
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-1 p-3">
        {prod.brand?.trim() && (
          <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {prod.brand.trim()}
          </p>
        )}
        <Link
          href={href}
          className="line-clamp-2 text-[13px] font-semibold leading-snug text-foreground no-underline"
        >
          {prod.name}
        </Link>
        <ShopPrice item={prod} />
        {hasOptions && prod.variants && (
          <div
            className="flex items-center gap-1 pt-0.5"
            title={`${prod.variants.length} options`}
          >
            {prod.variants.slice(0, 5).map((v) =>
              v.colorHex ? (
                <span
                  key={v.id}
                  className="size-3 shrink-0 rounded-full ring-1 ring-black/10"
                  style={{ backgroundColor: v.colorHex }}
                />
              ) : null,
            )}
            <span className="text-[10px] text-muted-foreground">
              {prod.variants.length} options
            </span>
          </div>
        )}

        <div className="mt-auto pt-2">
          {hasOptions ? (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="press h-9 w-full rounded-full text-[12px]"
            >
              <Link href={href} onClick={() => haptic.tap()}>
                {orderable ? "Choose options" : "Sold out"}
                <ChevronRight className="size-3.5" />
              </Link>
            </Button>
          ) : (
            <div className="grid grid-cols-[auto_1fr] gap-1.5">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="press size-9 rounded-full"
                disabled={!orderable}
                aria-label={`Add ${prod.name} to cart`}
                onClick={(e) => {
                  const img =
                    (e.currentTarget
                      .closest("article")
                      ?.querySelector(`[data-product-image="${prod.id}"]`) as HTMLElement | null) ??
                    e.currentTarget;
                  flyImageToCart(img, prod.image);
                  haptic.notify("success");
                  onAddToCart(prod, img);
                }}
              >
                <ShoppingCart className="size-4" strokeWidth={2.25} aria-hidden />
              </Button>
              <Button
                type="button"
                size="sm"
                className="press h-9 gap-1.5 rounded-full text-[12px]"
                disabled={!orderable}
                onClick={() => {
                  haptic.tap("medium");
                  onOrderNow(prod);
                }}
              >
                <ShoppingBag className="size-3.5" strokeWidth={2.25} aria-hidden />
                {orderable ? "Buy now" : "Sold out"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export const ShopProductTile = memo(ShopProductTileComponent);
