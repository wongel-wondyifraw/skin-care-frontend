"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Truck,
  Store,
  MapPin,
  UploadCloud,
  Check,
  CheckCircle2,
  AlertCircle,
  Copy,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Loader2,
  LocateFixed,
  Lock,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/format";
import { FREE_DELIVERY_UNITS, haptic } from "@/lib/shop-ux";
import {
  shopCreateOrders,
  shopFetchDeliveryFee,
  shopFetchPickupLocations,
  shopFetchPaymentInfo,
  shopUploadReceipt,
  shopReverseGeocode,
  ShopApiError,
  type FulfilmentType,
  type PickupLocation,
  type PaymentInfo,
  type ShopOrder,
} from "@/lib/shop-api";
import { shopSalePrice } from "@/lib/shop-pricing";
import { cn } from "@/lib/utils";
import { LocationSearch, type LocationSuggestion } from "@/components/location/LocationSearch";
import { useToast } from "@/components/ToastProvider";

const DeliveryRouteMap = dynamic(
  () =>
    import("@/components/location/DeliveryRouteMap").then(
      (m) => m.DeliveryRouteMap,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-40 animate-pulse rounded-xl bg-muted/60" />
    ),
  },
);

const LocationPinMap = dynamic(
  () =>
    import("@/components/location/LocationPinMap").then(
      (m) => m.LocationPinMap,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-40 animate-pulse rounded-xl bg-muted/60" />
    ),
  },
);

type CheckoutLine = {
  productId: string;
  variantId?: string | null;
  name: string;
  quantity: number;
  price: number;
  discountPercent?: number;
  discountEndsAt?: string | null;
};

type ShopCheckoutFormProps = {
  lines: CheckoutLine[];
  defaultAddress?: string | null;
  defaultLat?: number | null;
  defaultLon?: number | null;
  onSuccess?: () => void;
  submitLabel?: string;
  /** Hide the collapsible line-item summary (e.g. the cart already lists items). */
  hideLineItems?: boolean;
  /** When set, payment is disabled and this explains why (e.g. MOQ not met). */
  blockedReason?: string | null;
};

export function ShopCheckoutForm({
  lines,
  defaultAddress = "",
  defaultLat,
  defaultLon,
  onSuccess,
  hideLineItems = false,
  blockedReason = null,
}: ShopCheckoutFormProps) {
  const router = useRouter();
  const { toast } = useToast();

  // Fulfilment state
  const [fulfilmentType, setFulfilmentType] =
    useState<FulfilmentType>("delivery");
  const [address, setAddress] = useState(defaultAddress ?? "");
  // The address editor (search + map) starts closed; it opens on tap, or
  // automatically if the customer tries to pay without a delivery location.
  const [isEditingAddress, setIsEditingAddress] = useState(false);
  const [customerLat, setCustomerLat] = useState<number | undefined>(defaultLat ?? undefined);
  const [customerLon, setCustomerLon] = useState<number | undefined>(defaultLon ?? undefined);
  const [deliveryFee, setDeliveryFee] = useState<number>(0);
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<
    number | undefined
  >();
  const [deliveryBandLabel, setDeliveryBandLabel] = useState<string | null>(
    null,
  );
  const [deliveryNotes, setDeliveryNotes] = useState<string | null>(null);
  const [calculatingFee, setCalculatingFee] = useState(false);
  const [outOfBounds, setOutOfBounds] = useState(false);

  // Pickup locations state
  const [pickupLocations, setPickupLocations] = useState<PickupLocation[]>([]);
  const [selectedPickupId, setSelectedPickupId] = useState<string>("");
  const [loadingPickups, setLoadingPickups] = useState(false);

  // Payment details state
  const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"bank" | "telebirr" | null>(
    null,
  );
  const [paymentEvidenceText, setPaymentEvidenceText] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidencePreview, setEvidencePreview] = useState<string | null>(null);
  const [copiedBank, setCopiedBank] = useState(false);
  const [copiedTelebirr, setCopiedTelebirr] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationSubtitle, setLocationSubtitle] = useState<string | null>(null);

  const [summaryOpen, setSummaryOpen] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [orderCompleted, setOrderCompleted] = useState(false);
  const [createdOrders, setCreatedOrders] = useState<ShopOrder[]>([]);
  /** idle → verifying (API in flight) → confirmed (short success beat) → completed page */
  const [verifyPhase, setVerifyPhase] = useState<
    "idle" | "verifying" | "confirmed"
  >("idle");
  const [verifyHint, setVerifyHint] = useState(
    "Checking your payment with the bank…",
  );

  // Load payment info & pickup locations on mount
  useEffect(() => {
    shopFetchPaymentInfo()
      .then((data) => setPaymentInfo(data))
      .catch(() => {});

    setLoadingPickups(true);
    shopFetchPickupLocations()
      .then((locs) => {
        setPickupLocations(locs);
        if (locs.length > 0) {
          setSelectedPickupId(locs[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPickups(false));
  }, []);

  // Sync default address when provided
  useEffect(() => {
    if (defaultAddress && defaultAddress.trim() && defaultLat && defaultLon) {
      setAddress(defaultAddress.trim());
      setCustomerLat(defaultLat);
      setCustomerLon(defaultLon);
    }
  }, [defaultAddress, defaultLat, defaultLon]);

  // Recalculate delivery fee when address changes
  useEffect(() => {
    if (fulfilmentType !== "delivery") {
      setDeliveryFee(0);
      setDeliveryDistanceKm(undefined);
      setDeliveryBandLabel(null);
      setOutOfBounds(false);
      return;
    }

    if (!customerLat || !customerLon) {
      setDeliveryFee(0);
      setDeliveryDistanceKm(undefined);
      setDeliveryBandLabel(null);
      setOutOfBounds(false);
      return;
    }

    const timer = setTimeout(() => {
      setCalculatingFee(true);
      shopFetchDeliveryFee(customerLat, customerLon)
        .then((res) => {
          setDeliveryFee(Number(res.fee) || 0);
          setDeliveryDistanceKm(res.distanceKm);
          setDeliveryBandLabel(res.bandLabel ?? null);
          setOutOfBounds(!res.withinRadius);
          if (res.originDescription) {
            setDeliveryNotes(res.originDescription);
          }
        })
        .catch(() => {
          setDeliveryFee(0);
          setDeliveryBandLabel(null);
          setOutOfBounds(true);
        })
        .finally(() => setCalculatingFee(false));
    }, 400);

    return () => clearTimeout(timer);
  }, [customerLat, customerLon, fulfilmentType]);

  // Handle screenshot upload preview
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setEvidenceFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setEvidencePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  }

  function clearEvidenceFile() {
    setEvidenceFile(null);
    setEvidencePreview(null);
  }

  // Copy helpers
  function copyToClipboard(text: string, type: "bank" | "telebirr") {
    void navigator.clipboard?.writeText(text).catch(() => {});
    if (type === "bank") {
      setCopiedBank(true);
      setTimeout(() => setCopiedBank(false), 2000);
    } else {
      setCopiedTelebirr(true);
      setTimeout(() => setCopiedTelebirr(false), 2000);
    }
  }

  const subtotal = lines.reduce(
    (sum, line) => sum + shopSalePrice(line) * line.quantity,
    0,
  );
  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0);
  const isFreeDelivery = totalUnits >= FREE_DELIVERY_UNITS;
  const activeDeliveryFee =
    fulfilmentType === "pickup" || isFreeDelivery ? 0 : deliveryFee;
  const grandTotal = subtotal + activeDeliveryFee;
  const advanceAmount = Math.round(grandTotal * 0.5 * 100) / 100;
  const remainingAmount = grandTotal - advanceAmount;

  const expMin = new Date();
  expMin.setDate(expMin.getDate() + 3);
  const expMax = new Date();
  expMax.setDate(expMax.getDate() + 5);
  const shortDate = (d: Date) =>
    d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const expectedRange = `${shortDate(expMin)} – ${shortDate(expMax)}`;
  const formattedExpectedDate = `3–5 days (${expMin.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  })} – ${expMax.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  })})`;

  // Rotate status hints while Verify.ET is running
  useEffect(() => {
    if (verifyPhase !== "verifying") return;
    const hints = [
      "Checking your payment with the bank…",
      "Confirming transaction details…",
      "Matching amount and account…",
      "Almost done — finalizing verification…",
    ];
    let i = 0;
    setVerifyHint(hints[0]);
    const id = setInterval(() => {
      i = (i + 1) % hints.length;
      setVerifyHint(hints[i]);
    }, 2800);
    return () => clearInterval(id);
  }, [verifyPhase]);

  async function handleMyLocation() {
    if (!navigator.geolocation) {
      toast({
        title: "Location unavailable",
        description: "Geolocation is not supported on this device.",
        variant: "error",
      });
      return;
    }
    setLocating(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 60_000,
        });
      });
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      setCustomerLat(lat);
      setCustomerLon(lon);
      setAddress("Your location");
      setLocationSubtitle(null);
      setIsEditingAddress(true);
      try {
        const rev = await shopReverseGeocode(lat, lon);
        if (rev?.displayName) {
          setLocationSubtitle(
            rev.displayName.split(",").slice(0, 2).join(",").trim(),
          );
        }
      } catch {
        // label stays "Your location"
      }
    } catch {
      toast({
        title: "Location access",
        description:
          "Could not read your location. Allow location access or search instead.",
        variant: "error",
      });
    } finally {
      setLocating(false);
    }
  }


  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!lines.length) return;
    if (blockedReason) {
      toast({ title: "Almost there", description: blockedReason, variant: "error" });
      return;
    }

    if (fulfilmentType === "delivery" && (!customerLat || !customerLon)) {
      toast({
        title: "Delivery location",
        description:
          "Please search and select your delivery location to continue.",
        variant: "error",
      });
      setIsEditingAddress(true);
      return;
    }

    if (fulfilmentType === "delivery" && outOfBounds) {
      toast({
        title: "Outside delivery area",
        description:
          "This location is outside our delivery area. Please choose Store Pickup or a closer address.",
        variant: "error",
      });
      return;
    }

    if (fulfilmentType === "pickup" && !selectedPickupId) {
      toast({
        title: "Pickup location",
        description: "Please select a pickup location.",
        variant: "error",
      });
      return;
    }

    if (!paymentMethod) {
      toast({
        title: "Payment method",
        description: "Select CBE Bank or Telebirr first.",
        variant: "error",
      });
      return;
    }

    const evidenceUrlOrText = paymentEvidenceText.trim();
    if (!evidenceFile && !evidenceUrlOrText) {
      toast({
        title: "Payment evidence",
        description:
          "Paste your transaction number or upload a receipt screenshot so we can verify payment.",
        variant: "error",
      });
      return;
    }

    setSubmitting(true);
    setVerifyPhase("verifying");

    try {
      let evidencePayload = evidenceUrlOrText;

      if (evidenceFile) {
        evidencePayload = await shopUploadReceipt(evidenceFile);
      }

      const orders = await shopCreateOrders({
        items: lines.map((line) => ({
          productId: line.productId,
          variantId: line.variantId || undefined,
          quantity: line.quantity,
        })),
        deliveryAddress:
          fulfilmentType === "delivery" ? address.trim() : undefined,
        deliveryLat:
          fulfilmentType === "delivery" ? customerLat : undefined,
        deliveryLon:
          fulfilmentType === "delivery" ? customerLon : undefined,
        deliveryDistanceKm:
          fulfilmentType === "delivery" ? deliveryDistanceKm : undefined,
        fulfilmentType,
        pickupLocationId:
          fulfilmentType === "pickup" ? selectedPickupId : undefined,
        deliveryFee: activeDeliveryFee,
        paymentMethod,
        paymentEvidence: evidencePayload,
      });

      setCreatedOrders(orders);

      // Spot-only: backend only returns orders when payment is already verified
      const first = orders[0];
      if (
        !first ||
        first.status !== "confirmed" ||
        (first.verifyEtStatus &&
          first.verifyEtStatus !== "verified" &&
          first.verifyEtStatus !== "skipped")
      ) {
        throw new ShopApiError(
          "Payment was not verified. No order was placed. Please try again.",
          400,
        );
      }

      haptic.notify("success");
      setVerifyPhase("confirmed");
      setOrderCompleted(true);
      onSuccess?.();
    } catch (err) {
      setVerifyPhase("idle");
      haptic.notify("error");
      toast({
        title: "Order failed",
        description:
          err instanceof ShopApiError
            ? err.message
            : "Could not place your order. Please try again.",
        variant: "error",
        durationMs: 6000,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (verifyPhase === "verifying" || verifyPhase === "confirmed") {
    const isDone = verifyPhase === "confirmed";
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-6 shadow-xs animate-in fade-in zoom-in-95 duration-300">
        <div className="relative mx-auto size-20">
          {/* Soft pulse ring while verifying */}
          {!isDone && (
            <>
              <span className="absolute inset-0 rounded-full bg-primary/15 animate-ping" />
              <span className="absolute inset-1 rounded-full border-2 border-primary/25 animate-pulse" />
            </>
          )}
          <div
            className={cn(
              "relative size-20 rounded-full flex items-center justify-center transition-all duration-500",
              isDone
                ? "bg-green-500/15 text-green-600 scale-105"
                : "bg-primary/10 text-primary",
            )}
          >
            {isDone ? (
              <CheckCircle2 className="size-10 animate-in zoom-in-50 duration-400" />
            ) : (
              <Loader2 className="size-10 animate-spin" />
            )}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-lg font-bold tracking-tight text-foreground">
            {isDone ? "Payment confirmed" : "Verifying payment"}
          </h3>
          <p
            key={isDone ? "done" : verifyHint}
            className="text-xs text-muted-foreground max-w-xs mx-auto animate-in fade-in slide-in-from-bottom-1 duration-300"
          >
            {isDone
              ? "Your advance was verified. Preparing your order…"
              : verifyHint}
          </p>
        </div>

        {/* Progress steps */}
        <div className="flex items-center justify-center gap-2 pt-1">
          <span
            className={cn(
              "h-1.5 w-10 rounded-full transition-colors duration-300",
              "bg-primary",
            )}
          />
          <span
            className={cn(
              "h-1.5 w-10 rounded-full transition-colors duration-500",
              isDone ? "bg-primary" : "bg-muted animate-pulse",
            )}
          />
          <span
            className={cn(
              "h-1.5 w-10 rounded-full transition-colors duration-500",
              isDone ? "bg-green-500" : "bg-muted",
            )}
          />
        </div>
      </div>
    );
  }

  if (orderCompleted) {
    const firstOrder = createdOrders[0];
    const verifyStatus = firstOrder?.verifyEtStatus;
    const isFullyVerified =
      firstOrder?.status === "confirmed" || verifyStatus === "verified";

    const titleText = isFullyVerified
      ? "Payment Verified! Order Confirmed"
      : "Order Placed — Verifying Payment";
    const subtitleText = isFullyVerified
      ? "Your advance payment was verified automatically. We are preparing your order!"
      : "Your order is in. We're still confirming payment with the bank — you'll be notified on Telegram when it's done.";

    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center space-y-5 shadow-xs animate-in fade-in slide-in-from-bottom-2 duration-400">
        <div className="relative mx-auto size-16">
          {isFullyVerified ? (
            <>
              <span className="absolute inset-0 rounded-full bg-green-500/20 animate-ping [animation-iteration-count:1] [animation-duration:900ms]" />
              <div className="relative size-16 rounded-full flex items-center justify-center text-green-500 bg-green-500/10 animate-in zoom-in-50 duration-400">
                <CheckCircle2 className="size-9" />
              </div>
            </>
          ) : (
            <div className="relative size-16 rounded-full flex items-center justify-center text-primary bg-primary/10">
              <Loader2 className="size-9 animate-spin" />
            </div>
          )}
        </div>
        <div className="space-y-1">
          <h3 className="text-xl font-bold tracking-tight text-foreground">
            {titleText}
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {subtitleText}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-muted/30 p-4 text-left text-xs space-y-2.5 animate-in fade-in duration-500 delay-150">
          <div className="flex justify-between items-center text-muted-foreground">
            <span>Fulfilment Method</span>
            <span className="font-semibold text-foreground capitalize">
              {fulfilmentType === "delivery" ? "Doorstep Delivery" : "Store Pickup"}
            </span>
          </div>
          <div className="flex justify-between items-center text-muted-foreground">
            <span>Expected Date</span>
            <span className="font-semibold text-primary">
              {formattedExpectedDate}
            </span>
          </div>
          <div className="flex justify-between items-center text-muted-foreground">
            <span>
              {isFullyVerified ? "50% Advance Verified" : "50% Advance Submitted"}
            </span>
            <span className="font-semibold text-foreground">
              {formatMoney(advanceAmount)}
            </span>
          </div>
          <div className="flex justify-between items-center text-muted-foreground border-t border-border pt-2">
            <span>Remaining Balance Due</span>
            <span className="font-semibold text-foreground">
              {formatMoney(remainingAmount)}
            </span>
          </div>
        </div>

        <Button
          onClick={() => router.push("/shop/orders")}
          className="w-full h-11 rounded-xl"
        >
          View My Orders
        </Button>
      </div>
    );
  }

  if (!lines.length) {
    return (
      <p className="text-sm text-muted-foreground">Nothing in cart to order.</p>
    );
  }

  const needsLocation =
    fulfilmentType === "delivery" && (!customerLat || !customerLon);
  const deliveryFeeLabel =
    fulfilmentType === "pickup" || isFreeDelivery
      ? "Free"
      : needsLocation
        ? "Add location"
        : calculatingFee
          ? "Calculating…"
          : outOfBounds
            ? "Not available"
            : activeDeliveryFee === 0
              ? "Free"
              : formatMoney(activeDeliveryFee);
  const showFreeNudge =
    fulfilmentType === "delivery" &&
    !isFreeDelivery &&
    !needsLocation &&
    !calculatingFee &&
    !outOfBounds &&
    deliveryFee > 0;
  const addressTitle =
    address === "Your location" ? locationSubtitle || "Pinned location" : address;
  const deliveryMeta = [
    `Arrives ${expectedRange}`,
    deliveryDistanceKm != null ? `${deliveryDistanceKm.toFixed(1)} km` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  function pickLocation(lat: number, lon: number) {
    setCustomerLat(lat);
    setCustomerLon(lon);
    setAddress("Your location");
    setLocationSubtitle(null);
    void shopReverseGeocode(lat, lon)
      .then((rev) => {
        if (rev?.displayName) {
          setLocationSubtitle(
            rev.displayName.split(",").slice(0, 2).join(",").trim(),
          );
        }
      })
      .catch(() => {});
  }

  const methods = [
    {
      key: "bank" as const,
      name: "CBE Bank Transfer",
      logo: "/cbe.png",
      accent: "#6b1d7d",
      accountLabel: "Account number",
      accountValue: paymentInfo?.bankAccount?.accountNumber || "1000XXXXXXXX",
      holder: paymentInfo?.bankAccount?.accountName || "Medaf Skin Care",
      sub: paymentInfo?.bankAccount?.bankName || "Commercial Bank of Ethiopia",
      copied: copiedBank,
    },
    {
      key: "telebirr" as const,
      name: "Telebirr",
      logo: "/telebirr.png",
      accent: "#0072bc",
      accountLabel: "Phone number",
      accountValue: paymentInfo?.telebirr?.phoneNumber || "09XXXXXXXX",
      holder: paymentInfo?.telebirr?.accountName || "Medaf Skin Care",
      sub: "Mobile wallet",
      copied: copiedTelebirr,
    },
  ];

  return (
    <form
      id="checkout-form"
      onSubmit={handleSubmit}
      className="checkout-form space-y-7 pb-[calc(7rem+env(safe-area-inset-bottom,0px))]"
    >
      {/* ── Order summary (collapsible) ── */}
      {!hideLineItems && (
        <section id="checkout-summary" className="checkout-summary rounded-2xl bg-muted/70">
          <button
            type="button"
            onClick={() => setSummaryOpen((o) => !o)}
            aria-expanded={summaryOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
          >
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
              {summaryOpen ? "Hide" : "Show"} order summary
              <ChevronDown
                className={cn(
                  "size-4 text-muted-foreground transition-transform duration-300",
                  summaryOpen && "rotate-180",
                )}
              />
            </span>
            <span className="text-[15px] font-bold tabular-nums">
              {formatMoney(grandTotal)}
            </span>
          </button>
          <div
            className={cn(
              "grid transition-[grid-template-rows] duration-300 ease-out",
              summaryOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <ul className="divide-y divide-border/60 overflow-hidden px-4">
              {lines.map((line) => {
                const unit = shopSalePrice(line);
                return (
                  <li
                    key={`${line.productId}-${line.variantId ?? "base"}`}
                    className="flex items-start justify-between gap-3 py-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground line-clamp-2">
                        {line.name}
                      </p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground tabular-nums">
                        {line.quantity} × {formatMoney(unit)}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatMoney(unit * line.quantity)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      {/* ── Step 1: Delivery ── */}
      <section id="checkout-delivery" className="checkout-step space-y-3">
        <StepHeading number={1} title="Delivery" />

        <div
          className="fulfilment-toggle grid grid-cols-2 rounded-full bg-muted p-1"
          role="radiogroup"
        >
          {(
            [
              { key: "delivery", label: "Delivery", Icon: Truck },
              { key: "pickup", label: "Pickup · Free", Icon: Store },
            ] as const
          ).map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={fulfilmentType === key}
              onClick={() => {
                haptic.select();
                setFulfilmentType(key);
              }}
              className={cn(
                "press flex h-10 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium transition-all duration-200",
                fulfilmentType === key
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>

        {fulfilmentType === "delivery" ? (
          <div
            key="delivery"
            className="space-y-3 animate-in fade-in slide-in-from-bottom-1 duration-300"
          >
            {!isEditingAddress ? (
              <button
                id="delivery-address-row"
                type="button"
                onClick={() => {
                  haptic.tap();
                  setIsEditingAddress(true);
                }}
                className={cn(
                  "press flex w-full items-center gap-3 rounded-2xl border bg-card p-3.5 text-left transition-colors hover:border-foreground/30",
                  needsLocation ? "border-dashed border-primary/50" : "border-border",
                )}
              >
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full",
                    needsLocation ? "bg-primary/10 text-primary" : "bg-muted text-foreground",
                  )}
                >
                  <MapPin className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] text-muted-foreground">
                    {needsLocation ? "Delivery location" : "Deliver to"}
                  </span>
                  <span className="mt-0.5 block text-[13px] font-medium leading-snug text-foreground line-clamp-2">
                    {needsLocation
                      ? address.trim() && address !== "Your location"
                        ? address
                        : "Add your delivery location"
                      : addressTitle}
                  </span>
                  {needsLocation && (
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      Pin it on the map to see the delivery fee
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center text-[12px] font-semibold text-primary">
                  {needsLocation ? "Add" : "Change"}
                  <ChevronRight className="size-4" />
                </span>
              </button>
            ) : (
              <div className="address-editor space-y-2.5 rounded-2xl border border-border bg-card p-3.5 animate-in fade-in duration-300">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-foreground">
                    Where should we deliver?
                  </p>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 rounded-full px-2.5 text-[12px] text-primary"
                      disabled={locating}
                      onClick={() => void handleMyLocation()}
                    >
                      <LocateFixed className={cn("size-3.5", locating && "animate-spin")} />
                      {locating ? "Locating…" : "Use my location"}
                    </Button>
                    <button
                      type="button"
                      aria-label="Close address editor"
                      onClick={() => setIsEditingAddress(false)}
                      className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>

                <LocationSearch
                  defaultValue={address === "Your location" ? "" : address}
                  placeholder="Search street, area or landmark"
                  onSelect={(loc: LocationSuggestion) => {
                    setAddress(loc.display_name);
                    setLocationSubtitle(null);
                    setCustomerLat(parseFloat(loc.lat));
                    setCustomerLon(parseFloat(loc.lon));
                  }}
                />

                {customerLat && customerLon ? (
                  <DeliveryRouteMap
                    customerLat={customerLat}
                    customerLon={customerLon}
                    heightClass="h-[170px] md:h-[260px]"
                    onPick={pickLocation}
                  />
                ) : (
                  <LocationPinMap
                    heightClass="h-[170px] md:h-[260px]"
                    label="Delivery"
                    onPick={pickLocation}
                  />
                )}

                {customerLat && customerLon && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="min-w-0 text-[12px] text-muted-foreground line-clamp-1">
                      {addressTitle}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      className="press h-8 shrink-0 rounded-full px-4 text-[12px]"
                      onClick={() => {
                        haptic.tap();
                        setIsEditingAddress(false);
                      }}
                    >
                      <Check className="size-3.5" />
                      Confirm
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 px-1 text-[12px]">
              <span className="text-muted-foreground">{deliveryMeta}</span>
              {/* The address row above already prompts for a location. */}
              {!(needsLocation && deliveryFeeLabel === "Add location") && (
                <span
                  className={cn(
                    "shrink-0 font-semibold tabular-nums",
                    outOfBounds && !needsLocation ? "text-destructive" : "text-foreground",
                  )}
                >
                  {deliveryFeeLabel}
                </span>
              )}
            </div>
            {outOfBounds && !needsLocation && (
              <p className="flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                We don’t deliver to this location yet. Choose a closer address or switch to free pickup.
              </p>
            )}
            {showFreeNudge && (
              <p className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-800">
                <Truck className="size-3.5 shrink-0" />
                Add {FREE_DELIVERY_UNITS - totalUnits} more unit
                {FREE_DELIVERY_UNITS - totalUnits === 1 ? "" : "s"} to get free delivery
              </p>
            )}
            {deliveryNotes && !needsLocation && (
              <p className="px-1 text-[11px] text-muted-foreground">{deliveryNotes}</p>
            )}
          </div>
        ) : (
          <div
            key="pickup"
            className="space-y-2 animate-in fade-in slide-in-from-bottom-1 duration-300"
            role="radiogroup"
          >
            {loadingPickups ? (
              <Skeleton className="h-16 w-full rounded-2xl" />
            ) : pickupLocations.length === 0 ? (
              <p className="rounded-2xl border border-border bg-card p-3.5 text-[13px] text-foreground">
                Medaf Store — Bole Road, Addis Ababa
              </p>
            ) : (
              pickupLocations.map((loc) => {
                const isSelected = selectedPickupId === loc.id;
                return (
                  <button
                    type="button"
                    key={loc.id}
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      haptic.select();
                      setSelectedPickupId(loc.id);
                    }}
                    className={cn(
                      "press flex w-full items-start gap-3 rounded-2xl border bg-card p-3.5 text-left transition-colors",
                      isSelected ? "border-foreground" : "border-border",
                    )}
                  >
                    <RadioDot checked={isSelected} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-foreground">
                        {loc.name}
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">
                        {loc.description?.trim() || "Store pickup"}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
            <p className="px-1 text-[12px] text-muted-foreground">
              Ready for pickup {expectedRange}
            </p>
          </div>
        )}
      </section>

      {/* ── Step 2: Payment ── */}
      <section id="checkout-payment" className="checkout-step space-y-3">
        <StepHeading number={2} title="Pay 50% advance" />
        <p className="-mt-1 text-[12px] leading-relaxed text-muted-foreground">
          Transfer{" "}
          <span className="font-semibold text-foreground">{formatMoney(advanceAmount)}</span>{" "}
          now and we verify it with the bank instantly. The rest is paid on{" "}
          {fulfilmentType === "pickup" ? "pickup" : "delivery"}.
        </p>

        <div
          className="payment-methods divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card"
          role="radiogroup"
        >
          {methods.map((m) => {
            const selected = paymentMethod === m.key;
            return (
              <div key={m.key} className="payment-method">
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    haptic.select();
                    setPaymentMethod(m.key);
                  }}
                  className="flex w-full items-center gap-3 p-3.5 text-left"
                >
                  <RadioDot checked={selected} />
                  <span className="relative size-8 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-white">
                    <Image src={m.logo} alt="" fill sizes="32px" className="object-contain p-0.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold" style={{ color: m.accent }}>
                      {m.name}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">{m.sub}</span>
                  </span>
                </button>

                <div
                  className={cn(
                    "grid transition-[grid-template-rows] duration-300 ease-out",
                    selected ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="space-y-3 border-t border-border/60 bg-muted/40 p-3.5">
                      <div className="flex items-center justify-between gap-3 rounded-xl bg-card px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-[11px] text-muted-foreground">{m.accountLabel}</p>
                          <p className="font-mono text-[15px] font-bold tracking-wide text-foreground">
                            {m.accountValue}
                          </p>
                          <p className="text-[11px] text-muted-foreground">{m.holder}</p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="press h-8 shrink-0 gap-1 rounded-full px-3 text-[12px]"
                          onClick={() => {
                            haptic.tap();
                            copyToClipboard(m.accountValue, m.key);
                          }}
                        >
                          {m.copied ? (
                            <Check className="size-3.5 text-emerald-600 animate-in zoom-in-50" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                          {m.copied ? "Copied" : "Copy"}
                        </Button>
                      </div>

                      {selected && (
                        <div className="space-y-3">
                          <label className="block space-y-1.5">
                            <span className="text-[12px] font-medium text-foreground">
                              Transaction ID
                            </span>
                            <input
                              type="text"
                              autoComplete="off"
                              value={paymentEvidenceText}
                              onChange={(e) => setPaymentEvidenceText(e.target.value)}
                              placeholder={
                                m.key === "bank" ? "e.g. FT24…" : "Telebirr transaction number"
                              }
                              className="h-11 w-full rounded-xl border border-border bg-card px-3 text-[14px] outline-none transition-shadow focus-visible:border-foreground focus-visible:ring-2 focus-visible:ring-ring/20"
                            />
                          </label>

                          {evidencePreview ? (
                            <div className="flex items-center gap-3 rounded-xl bg-card p-2 animate-in fade-in duration-300">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={evidencePreview}
                                alt="Receipt preview"
                                className="size-12 rounded-lg object-cover"
                              />
                              <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">
                                {evidenceFile?.name}
                              </span>
                              <button
                                type="button"
                                onClick={clearEvidenceFile}
                                className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
                                aria-label="Remove receipt"
                              >
                                <X className="size-4" />
                              </button>
                            </div>
                          ) : (
                            <label className="flex cursor-pointer items-center justify-center gap-1.5 py-1 text-[12px] font-medium text-primary">
                              <UploadCloud className="size-4" />
                              Or upload a receipt screenshot
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleFileChange}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        Use a new transfer made for this order. Receipts older than 48 hours are rejected.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── Totals ── */}
      <section id="checkout-totals" className="checkout-totals space-y-2 text-[13px]">
        <div className="flex justify-between text-muted-foreground">
          <span>Subtotal · {totalUnits} units</span>
          <span className="tabular-nums">{formatMoney(subtotal)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Delivery</span>
          <span className="tabular-nums">{deliveryFeeLabel}</span>
        </div>
        <div className="flex justify-between border-t border-border pt-2 text-[15px] font-bold text-foreground">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(grandTotal)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Due now (50%)</span>
          <span className="tabular-nums font-semibold text-foreground">
            {formatMoney(advanceAmount)}
          </span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Due on {fulfilmentType === "pickup" ? "pickup" : "delivery"}</span>
          <span className="tabular-nums">{formatMoney(remainingAmount)}</span>
        </div>
      </section>

      {/* ── Sticky pay bar ── */}
      <div
        id="checkout-pay-bar"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 animate-in slide-in-from-bottom-4 fade-in duration-500"
      >
        <div className="pointer-events-auto border-t border-border/70 bg-background/90 backdrop-blur-xl">
          <div className="mx-auto max-w-lg px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:px-4">
            <Button
              type="submit"
              className="press h-12 w-full gap-2 rounded-full text-[15px] font-semibold"
              disabled={submitting || Boolean(blockedReason)}
            >
              {submitting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Lock className="size-4" />
              )}
              {submitting ? "Verifying payment…" : `Pay ${formatMoney(advanceAmount)} now`}
            </Button>
            {blockedReason ? (
              <p className="mt-1.5 flex items-center justify-center gap-1 text-center text-[11px] font-medium text-amber-700">
                <AlertCircle className="size-3 shrink-0" />
                {blockedReason}
              </p>
            ) : (
              <p className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
                <ShieldCheck className="size-3" />
                Secure checkout · Order total {formatMoney(grandTotal)}
              </p>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}

function StepHeading({ number, title }: { number: number; title: string }) {
  return (
    <h2 className="checkout-step-heading flex items-center gap-2.5 text-[15px] font-semibold text-foreground">
      <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-[12px] font-bold text-background">
        {number}
      </span>
      {title}
    </h2>
  );
}

function RadioDot({ checked }: { checked: boolean }) {
  return (
    <span
      className={cn(
        "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200",
        checked ? "border-foreground" : "border-muted-foreground/40",
      )}
      aria-hidden
    >
      <span
        className={cn(
          "size-2 rounded-full bg-foreground transition-transform duration-200",
          checked ? "scale-100" : "scale-0",
        )}
      />
    </span>
  );
}
