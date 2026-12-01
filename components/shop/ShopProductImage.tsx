"use client";

import { useState } from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

type ShopProductImageProps = {
  src?: string | null;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** Classes for the <img> itself (e.g. hover zoom). */
  imageClassName?: string;
  /** Compact fallback for thumbnails (icon only, no caption). */
  compact?: boolean;
  /** "plain" = gradient only — for images that sit under overlaid text. */
  fallback?: "default" | "plain";
};

/**
 * Product image with a shimmer while loading, a soft fade-in when ready,
 * and a branded fallback when the image is missing or fails to load —
 * never an empty grey box. Fills its (relative) parent.
 */
export function ShopProductImage({
  src,
  alt,
  sizes,
  priority = false,
  className,
  imageClassName,
  compact = false,
  fallback = "default",
}: ShopProductImageProps) {
  const cleanSrc = src?.trim() || "";
  // Track which src failed / loaded so a src change resets state without an effect.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const broken = !cleanSrc || failedSrc === cleanSrc;
  const loaded = loadedSrc === cleanSrc;

  return (
    <div
      className={cn("shop-product-image absolute inset-0 overflow-hidden", className)}
    >
      {!broken && !loaded && (
        <div className="shop-shimmer absolute inset-0" aria-hidden />
      )}

      {broken ? (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[oklch(0.96_0.02_85)] to-[oklch(0.92_0.03_85)] text-[oklch(0.55_0.06_85)]"
          role="img"
          aria-label={alt}
        >
          {fallback === "default" && (
            <ImageOff className={compact ? "size-4" : "size-7"} strokeWidth={1.5} />
          )}
          {!compact && fallback === "default" && (
            <span className="px-3 text-center text-[11px] font-medium tracking-wide">
              Image coming soon
            </span>
          )}
        </div>
      ) : (
        <Image
          key={cleanSrc}
          src={cleanSrc}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          onLoad={() => setLoadedSrc(cleanSrc)}
          onError={() => setFailedSrc(cleanSrc)}
          className={cn(
            "object-cover transition-[opacity,transform] duration-500 ease-out",
            loaded ? "opacity-100" : "opacity-0",
            imageClassName,
          )}
        />
      )}
    </div>
  );
}
