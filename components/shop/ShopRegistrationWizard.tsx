"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  BadgeCheck,
  Check,
  ClipboardCheck,
  Loader2,
  LocateFixed,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  LocationSearch,
  type LocationSuggestion,
} from "@/components/location/LocationSearch";
import {
  shopFetchTelegramProfile,
  shopRegister,
  shopReverseGeocode,
  ShopApiError,
  type ShopCustomer,
  type TelegramProfile,
} from "@/lib/shop-api";
import { haptic } from "@/lib/shop-ux";
import { cn } from "@/lib/utils";
import type {
  ShopRegistrationContext,
  TelegramWebApp,
} from "@/components/shop/ShopAuthProvider";

const LocationPinMap = dynamic(
  () =>
    import("@/components/location/LocationPinMap").then(
      (m) => m.LocationPinMap,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-[190px] w-full animate-pulse rounded-xl bg-muted" />
    ),
  },
);

type StepKey = "details" | "contact" | "location" | "review";

const STEPS: {
  key: StepKey;
  label: string;
  title: string;
  subtitle: string;
  icon: typeof UserRound;
}[] = [
  {
    key: "details",
    label: "Details",
    title: "Tell us about you",
    subtitle: "We use your name on orders and invoices.",
    icon: UserRound,
  },
  {
    key: "contact",
    label: "Contact",
    title: "How can we reach you?",
    subtitle: "We call this number to confirm orders and deliveries.",
    icon: Phone,
  },
  {
    key: "location",
    label: "Location",
    title: "Where do we deliver?",
    subtitle: "Pin your shop or home so delivery fees are accurate.",
    icon: MapPin,
  },
  {
    key: "review",
    label: "Review",
    title: "Review and confirm",
    subtitle: "Check your details before creating your account.",
    icon: ClipboardCheck,
  },
];

type FormState = {
  fullName: string;
  username: string;
  usernameStatus: UsernameStatus;
  phone: string;
  phoneVerified: boolean;
  address: string;
  lat: number | null;
  lon: number | null;
};

/** idle: not asked yet; none: account has no @username; error: lookup failed */
type UsernameStatus = "idle" | "loading" | "shared" | "none" | "error";

type Errors = Partial<Record<"fullName" | "username" | "phone" | "address", string>>;

/** Accepts 09…, 07…, 9…, 2519…, +2519… and other international numbers. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("251") && digits.length === 12) return `+${digits}`;
  if (digits.length === 10 && /^0[79]/.test(digits)) return `+251${digits.slice(1)}`;
  if (digits.length === 9 && /^[79]/.test(digits)) return `+251${digits}`;
  if (trimmed.startsWith("+") && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

function formatPhoneDisplay(phone: string): string {
  const m = phone.match(/^\+251(\d)(\d{2})(\d{3})(\d{3})$/);
  return m ? `+251 ${m[1]}${m[2]} ${m[3]} ${m[4]}` : phone;
}

function supportsContactRequest(webApp: TelegramWebApp | null): boolean {
  if (!webApp?.requestContact) return false;
  try {
    return webApp.isVersionAtLeast ? webApp.isVersionAtLeast("6.9") : true;
  } catch {
    return false;
  }
}

type Props = {
  registration: ShopRegistrationContext;
  webApp: TelegramWebApp | null;
  onRegistered: (customer: ShopCustomer) => void;
};

export function ShopRegistrationWizard({
  registration,
  webApp,
  onRegistered,
}: Props) {
  const tgUser = registration.user;
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [form, setForm] = useState<FormState>(() => ({
    fullName: [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(" ").trim(),
    // Shared from the Telegram account with one tap (like the phone number).
    username: "",
    usernameStatus: "idle",
    phone: "",
    phoneVerified: false,
    address: "",
    lat: null,
    lon: null,
  }));
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [requestingContact, setRequestingContact] = useState(false);
  const profileRef = useRef<Promise<TelegramProfile | null> | null>(null);

  // The keyboard "Register" button doesn't hand Telegram profile data to the
  // page, so ask the bot (which reads it from Telegram) once, then cache it.
  const loadProfile = useCallback(() => {
    if (!profileRef.current) {
      profileRef.current = shopFetchTelegramProfile(registration.telegramId).catch(
        () => null,
      );
    }
    return profileRef.current;
  }, [registration.telegramId]);

  // Prefill the name from Telegram when the page didn't receive it.
  useEffect(() => {
    if (tgUser?.first_name) return;
    let cancelled = false;
    void loadProfile().then((profile) => {
      if (cancelled || !profile?.available) return;
      const name = [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim();
      if (name) setForm((f) => (f.fullName.trim() ? f : { ...f, fullName: name }));
    });
    return () => {
      cancelled = true;
    };
  }, [tgUser?.first_name, loadProfile]);
  const [created, setCreated] = useState<ShopCustomer | null>(null);
  // Address text we filled in ourselves (so a new pin can replace it).
  const autoAddressRef = useRef<string>("");
  const topRef = useRef<HTMLDivElement>(null);

  const canShareContact = supportsContactRequest(webApp);
  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  const update = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }, []);

  // ── validation ────────────────────────────────────────────────
  const validateStep = useCallback(
    (index: number): Errors => {
      const next: Errors = {};
      const key = STEPS[index].key;
      if (key === "details") {
        if (form.fullName.trim().length < 2) {
          next.fullName = "Enter your full name (at least 2 characters).";
        }
      }
      if (key === "contact" && !normalizePhone(form.phone)) {
        next.phone = "Enter a valid phone number, e.g. 0911 234 567.";
      }
      if (key === "location" && form.address.trim().length < 5) {
        next.address = "Add your area, street or a nearby landmark.";
      }
      return next;
    },
    [form],
  );

  const goTo = useCallback(
    (index: number) => {
      setDirection(index >= step ? 1 : -1);
      setStep(Math.max(0, Math.min(STEPS.length - 1, index)));
      setSubmitError(null);
      topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    },
    [step],
  );

  const goBack = useCallback(() => {
    haptic.tap();
    goTo(step - 1);
  }, [goTo, step]);

  // ── Telegram native Back button mirrors the wizard ────────────
  useEffect(() => {
    const back = webApp?.BackButton;
    if (!back || created) return;
    if (step === 0) {
      back.hide();
      return;
    }
    back.show();
    back.onClick(goBack);
    return () => {
      back.offClick(goBack);
    };
  }, [webApp, step, goBack, created]);

  useEffect(() => {
    if (!webApp?.BackButton) return;
    const back = webApp.BackButton;
    return () => back.hide();
  }, [webApp]);

  // ── actions ───────────────────────────────────────────────────
  async function handleSubmit() {
    for (let i = 0; i < STEPS.length - 1; i++) {
      const errs = validateStep(i);
      if (Object.keys(errs).length) {
        setErrors(errs);
        haptic.notify("error");
        goTo(i);
        return;
      }
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const username =
        form.usernameStatus === "shared" ? form.username.trim().replace(/^@/, "") : "";
      const customer = await shopRegister({
        telegramId: registration.telegramId,
        initData: registration.initData || undefined,
        fullName: form.fullName.trim(),
        telegramUsername: username || undefined,
        phone: normalizePhone(form.phone) ?? form.phone.trim(),
        address: form.address.trim(),
        ...(form.lat != null && form.lon != null
          ? { locationLat: form.lat, locationLon: form.lon }
          : {}),
      });
      haptic.notify("success");
      setCreated(customer);
    } catch (err) {
      haptic.notify("error");
      setSubmitError(
        err instanceof ShopApiError
          ? err.message
          : "We couldn't create your account. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleContinue() {
    if (isLast) {
      void handleSubmit();
      return;
    }
    const errs = validateStep(step);
    if (Object.keys(errs).length) {
      setErrors(errs);
      haptic.notify("error");
      return;
    }
    haptic.tap();
    if (STEPS[step].key === "contact") {
      const normalized = normalizePhone(form.phone);
      if (normalized) update("phone", normalized);
    }
    goTo(step + 1);
  }

  async function handleShareUsername() {
    if (form.usernameStatus === "loading" || form.usernameStatus === "shared") return;
    haptic.tap();
    const fromPage = tgUser?.username?.replace(/^@/, "");
    if (fromPage) {
      setForm((f) => ({ ...f, username: fromPage, usernameStatus: "shared" }));
      haptic.notify("success");
      return;
    }
    if (form.usernameStatus === "error") profileRef.current = null; // retry
    setForm((f) => ({ ...f, usernameStatus: "loading" }));
    const profile = await loadProfile();
    if (!profile?.available) {
      setForm((f) => ({ ...f, usernameStatus: "error" }));
      haptic.notify("error");
      return;
    }
    const shared = profile.username;
    if (shared) {
      setForm((f) => ({ ...f, username: shared, usernameStatus: "shared" }));
      haptic.notify("success");
    } else {
      setForm((f) => ({ ...f, username: "", usernameStatus: "none" }));
      haptic.notify("warning");
    }
  }

  function handleShareContact() {
    if (!webApp?.requestContact) return;
    haptic.tap();
    setRequestingContact(true);
    try {
      webApp.requestContact((shared, result) => {
        setRequestingContact(false);
        const raw = result?.responseUnsafe?.contact?.phone_number;
        if (shared && raw) {
          const normalized = normalizePhone(raw.startsWith("+") ? raw : `+${raw}`);
          setForm((f) => ({
            ...f,
            phone: normalized ?? raw,
            phoneVerified: true,
          }));
          setErrors((e) => ({ ...e, phone: undefined }));
          haptic.notify("success");
        } else if (shared) {
          // Shared, but this Telegram version hides the number from the app.
          setErrors((e) => ({
            ...e,
            phone: "Thanks! Please also type your number below.",
          }));
        }
      });
    } catch {
      setRequestingContact(false);
    }
  }

  const applyPin = useCallback(
    async (lat: number, lon: number, label?: string) => {
      setForm((f) => ({ ...f, lat, lon }));
      setErrors((e) => ({ ...e, address: undefined }));
      if (label) {
        setForm((f) => {
          if (f.address.trim() && f.address !== autoAddressRef.current) return f;
          autoAddressRef.current = label;
          return { ...f, address: label };
        });
        return;
      }
      setLocationNote("Finding the address…");
      try {
        const rev = await shopReverseGeocode(lat, lon);
        const raw = rev?.displayName?.trim() ?? "";
        // "Your location" is the API's fallback when no address was found.
        const name =
          raw && raw.toLowerCase() !== "your location"
            ? raw.split(",").slice(0, 3).join(",").trim()
            : "";
        if (!name) {
          setLocationNote("Pinned. Add your area or a landmark below.");
          return;
        }
        setForm((f) => {
          if (f.address.trim() && f.address !== autoAddressRef.current) return f;
          autoAddressRef.current = name;
          return { ...f, address: name };
        });
        setLocationNote(null);
      } catch {
        setLocationNote("Pinned. Add your area or a landmark below.");
      }
    },
    [],
  );

  async function handleMyLocation() {
    if (!navigator.geolocation) {
      setLocationNote("Location isn't available on this device — search instead.");
      return;
    }
    haptic.tap();
    setLocating(true);
    setLocationNote(null);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15_000,
          maximumAge: 60_000,
        });
      });
      await applyPin(pos.coords.latitude, pos.coords.longitude);
      haptic.notify("success");
    } catch {
      setLocationNote("We couldn't read your location. Allow access, or search instead.");
    } finally {
      setLocating(false);
    }
  }

  const reviewRows = useMemo(
    () => [
      {
        id: "review-details",
        stepIndex: 0,
        icon: UserRound,
        title: "Your details",
        lines: [
          form.fullName.trim() || "—",
          form.usernameStatus === "shared" && form.username
            ? `@${form.username}`
            : form.usernameStatus === "none"
              ? "No Telegram username on this account"
              : "Telegram username not shared",
        ],
      },
      {
        id: "review-contact",
        stepIndex: 1,
        icon: Phone,
        title: "Phone",
        lines: [formatPhoneDisplay(normalizePhone(form.phone) ?? form.phone) || "—"],
        verified: form.phoneVerified,
      },
      {
        id: "review-location",
        stepIndex: 2,
        icon: MapPin,
        title: "Delivery location",
        lines: [
          form.address.trim() || "—",
          form.lat != null && form.lon != null ? "Pinned on map" : "Not pinned on map",
        ],
      },
    ],
    [form],
  );

  // ── success screen ────────────────────────────────────────────
  if (created) {
    const first = created.fullName.trim().split(/\s+/)[0] || created.fullName;
    return (
      <div
        id="registration-success"
        className="registration-success flex min-h-dvh flex-col items-center justify-center bg-background px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] text-center"
      >
        <div className="relative mb-6 animate-in zoom-in-50 fade-in duration-500">
          <span className="absolute inset-0 animate-ping rounded-full bg-primary/20 [animation-iteration-count:2]" />
          <span className="relative flex size-20 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30">
            <Check className="size-10" strokeWidth={2.5} />
          </span>
        </div>
        <h1 className="animate-in fade-in slide-in-from-bottom-2 text-2xl font-semibold tracking-tight text-foreground delay-150 duration-500 fill-mode-both">
          You&apos;re all set, {first}!
        </h1>
        <p className="mt-2 max-w-xs animate-in fade-in slide-in-from-bottom-2 text-[14px] leading-relaxed text-muted-foreground delay-200 duration-500 fill-mode-both">
          Your Medaf Wholesale account is ready. The &ldquo;Order Now&rdquo; button is
          now available in the chat too.
        </p>
        <Button
          id="registration-start-shopping"
          size="lg"
          className="press mt-8 h-12 w-full max-w-xs animate-in fade-in slide-in-from-bottom-2 gap-2 rounded-full text-[15px] delay-300 duration-500 fill-mode-both"
          onClick={() => {
            haptic.tap();
            onRegistered(created);
          }}
        >
          <ShoppingBag className="size-4" />
          Start shopping
        </Button>
      </div>
    );
  }

  const StepIcon = current.icon;

  return (
    <div
      id="registration-wizard"
      ref={topRef}
      className="registration-wizard flex min-h-dvh flex-col bg-background pt-[env(safe-area-inset-top)]"
    >
      {/* Brand + progress */}
      <header className="registration-header sticky top-0 z-20 border-b border-border/60 bg-background/95 px-4 pb-3 pt-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex w-full max-w-md items-center justify-between">
          <div className="flex items-center gap-2">
            <Image
              src="/medaf-wholesale-badge.png"
              alt=""
              width={32}
              height={32}
              className="size-8 rounded-full shadow-sm"
              priority
            />
            <span className="text-[15px] font-semibold tracking-tight text-foreground">
              Medaf <span className="text-primary">Wholesale</span>
            </span>
          </div>
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            Step {step + 1} of {STEPS.length}
          </span>
        </div>

        <ol
          id="registration-stepper"
          className="registration-stepper mx-auto mt-3 grid w-full max-w-md grid-cols-4 gap-1.5"
          aria-label="Registration progress"
        >
          {STEPS.map((s, i) => {
            const done = i < step;
            const active = i === step;
            return (
              <li key={s.key} className="stepper-item flex flex-col gap-1.5">
                <button
                  type="button"
                  disabled={i > step}
                  onClick={() => i < step && goTo(i)}
                  aria-current={active ? "step" : undefined}
                  className="group flex flex-col gap-1.5 text-left disabled:cursor-default"
                >
                  <span className="relative h-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className={cn(
                        "absolute inset-y-0 left-0 rounded-full bg-primary transition-all duration-500 ease-out",
                        done ? "w-full" : active ? "w-1/2" : "w-0",
                      )}
                    />
                  </span>
                  <span
                    className={cn(
                      "flex items-center gap-1 text-[11px] font-medium transition-colors",
                      active
                        ? "text-foreground"
                        : done
                          ? "text-primary"
                          : "text-muted-foreground/70",
                    )}
                  >
                    {done && <Check className="size-3" strokeWidth={3} />}
                    {s.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </header>

      <main className="registration-body mx-auto w-full max-w-md flex-1 px-4 pb-32 pt-5">
        {/* Step heading */}
        <div
          key={`head-${current.key}`}
          className={cn(
            "step-heading mb-5 flex items-start gap-3 animate-in fade-in duration-300",
            direction === 1 ? "slide-in-from-right-3" : "slide-in-from-left-3",
          )}
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <StepIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[19px] font-semibold leading-tight tracking-tight text-foreground">
              {current.title}
            </h1>
            <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
              {current.subtitle}
            </p>
          </div>
        </div>

        <div
          key={`body-${current.key}`}
          className={cn(
            "step-body space-y-4 animate-in fade-in duration-300",
            direction === 1 ? "slide-in-from-right-4" : "slide-in-from-left-4",
          )}
        >
          {current.key === "details" && (
            <section id="step-details" className="step-details space-y-4">
              <Field
                id="reg-full-name"
                label="Full name"
                error={errors.fullName}
              >
                <Input
                  id="reg-full-name"
                  value={form.fullName}
                  onChange={(e) => update("fullName", e.target.value)}
                  placeholder="e.g. Hanna Tesfaye"
                  autoComplete="name"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  aria-invalid={Boolean(errors.fullName)}
                  className="h-12 rounded-xl text-[15px]"
                  onKeyDown={(e) => e.key === "Enter" && handleContinue()}
                />
              </Field>

              <div id="reg-username-share" className="form-field space-y-1.5">
                <p className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  Telegram username
                  <span className="text-[11px] font-normal text-muted-foreground">Optional</span>
                </p>
                <button
                  id="reg-share-username"
                  type="button"
                  onClick={() => void handleShareUsername()}
                  disabled={form.usernameStatus === "loading"}
                  aria-live="polite"
                  className={cn(
                    "press flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors",
                    form.usernameStatus === "shared"
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : form.usernameStatus === "none"
                        ? "border-border bg-muted/40"
                        : "border-sky-500/30 bg-sky-500/5 hover:border-sky-500/60",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-full text-white",
                      form.usernameStatus === "shared"
                        ? "bg-emerald-500"
                        : form.usernameStatus === "none"
                          ? "bg-muted-foreground/50"
                          : "bg-gradient-to-br from-sky-400 to-sky-600",
                    )}
                  >
                    {form.usernameStatus === "loading" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : form.usernameStatus === "shared" ? (
                      <Check className="size-5" strokeWidth={2.5} />
                    ) : (
                      <AtSign className="size-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-foreground">
                      {form.usernameStatus === "shared"
                        ? `@${form.username}`
                        : form.usernameStatus === "none"
                          ? "No username on your Telegram account"
                          : form.usernameStatus === "loading"
                            ? "Getting your username…"
                            : "Share my Telegram username"}
                    </span>
                    <span className="mt-0.5 block text-[12px] text-muted-foreground">
                      {form.usernameStatus === "shared"
                        ? "Shared from your Telegram account"
                        : form.usernameStatus === "none"
                          ? "That is fine, you can continue without one."
                          : "One tap, lets our team message you about orders"}
                    </span>
                  </span>
                  {form.usernameStatus === "shared" ? (
                    <BadgeCheck className="size-5 shrink-0 text-emerald-500" />
                  ) : form.usernameStatus === "idle" || form.usernameStatus === "error" ? (
                    <ArrowRight className="size-4 shrink-0 text-sky-600" />
                  ) : null}
                </button>
                {form.usernameStatus === "error" && (
                  <p className="text-[12px] text-destructive animate-in fade-in">
                    Could not reach Telegram. Tap to try again, or continue without it.
                  </p>
                )}
              </div>
            </section>
          )}

          {current.key === "contact" && (
            <section id="step-contact" className="step-contact space-y-4">
              {canShareContact && (
                <button
                  id="reg-share-contact"
                  type="button"
                  onClick={handleShareContact}
                  disabled={requestingContact}
                  className={cn(
                    "press flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors",
                    form.phoneVerified
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : "border-primary/30 bg-primary/5 hover:border-primary/60",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-full",
                      form.phoneVerified
                        ? "bg-emerald-500 text-white"
                        : "bg-primary text-primary-foreground",
                    )}
                  >
                    {requestingContact ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : form.phoneVerified ? (
                      <Check className="size-5" strokeWidth={2.5} />
                    ) : (
                      <Smartphone className="size-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-foreground">
                      {form.phoneVerified
                        ? "Number shared from Telegram"
                        : "Share my Telegram number"}
                    </span>
                    <span className="mt-0.5 block text-[12px] text-muted-foreground">
                      {form.phoneVerified
                        ? formatPhoneDisplay(form.phone)
                        : "Fastest — one tap, no typing"}
                    </span>
                  </span>
                  {!form.phoneVerified && <ArrowRight className="size-4 text-primary" />}
                </button>
              )}

              {canShareContact && (
                <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  or type it
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}

              <Field
                id="reg-phone"
                label="Phone number"
                hint="Ethiopian numbers can start with 09, 07 or +251."
                error={errors.phone}
              >
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="reg-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={(e) => {
                      const value = e.target.value;
                      setForm((f) => ({ ...f, phone: value, phoneVerified: false }));
                      setErrors((er) => ({ ...er, phone: undefined }));
                    }}
                    placeholder="09XX XXX XXX"
                    enterKeyHint="next"
                    aria-invalid={Boolean(errors.phone)}
                    className="h-12 rounded-xl pl-9 text-[15px] tracking-wide"
                    onKeyDown={(e) => e.key === "Enter" && handleContinue()}
                  />
                </div>
              </Field>

              <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-[12px] leading-snug text-muted-foreground">
                <ShieldCheck className="mt-px size-4 shrink-0 text-foreground/70" />
                Your number is only used for order and delivery updates.
              </p>
            </section>
          )}

          {current.key === "location" && (
            <section id="step-location" className="step-location space-y-3.5">
              <Button
                id="reg-use-location"
                type="button"
                variant="outline"
                onClick={() => void handleMyLocation()}
                disabled={locating}
                className="press h-12 w-full gap-2 rounded-xl text-[14px]"
              >
                {locating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <LocateFixed className="size-4 text-primary" />
                )}
                {locating ? "Finding you…" : "Use my current location"}
              </Button>

              <LocationSearch
                placeholder="Search area, street or landmark"
                onSelect={(loc: LocationSuggestion) => {
                  haptic.select();
                  const label = loc.display_name.split(",").slice(0, 3).join(",").trim();
                  void applyPin(parseFloat(loc.lat), parseFloat(loc.lon), label);
                }}
              />

              <div className="location-map overflow-hidden rounded-xl border border-border">
                <LocationPinMap
                  lat={form.lat}
                  lon={form.lon}
                  label="Delivery"
                  heightClass="h-[190px]"
                  onPick={(lat, lon) => {
                    haptic.select();
                    void applyPin(lat, lon);
                  }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {locationNote ??
                  (form.lat != null
                    ? "Pinned. Tap the map to move the pin."
                    : "Tap the map to drop a pin at your location.")}
              </p>

              <Field
                id="reg-address"
                label="Address details"
                hint="Area, street, building or a nearby landmark."
                error={errors.address}
              >
                <textarea
                  id="reg-address"
                  value={form.address}
                  onChange={(e) => update("address", e.target.value)}
                  rows={2}
                  placeholder="e.g. Bole, near Edna Mall, 2nd floor"
                  aria-invalid={Boolean(errors.address)}
                  className="w-full resize-none rounded-xl border border-input bg-transparent px-3 py-2.5 text-[15px] shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20"
                />
              </Field>
            </section>
          )}

          {current.key === "review" && (
            <section id="step-review" className="step-review space-y-3">
              <div className="review-card divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {reviewRows.map((row) => {
                  const RowIcon = row.icon;
                  return (
                    <div key={row.id} id={row.id} className="review-row flex items-start gap-3 p-3.5">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
                        <RowIcon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          {row.title}
                          {"verified" in row && row.verified && (
                            <BadgeCheck className="size-3.5 text-emerald-500" />
                          )}
                        </p>
                        <p className="mt-0.5 break-words text-[14px] font-medium leading-snug text-foreground">
                          {row.lines[0]}
                        </p>
                        {row.lines[1] && (
                          <p className="mt-0.5 text-[12px] text-muted-foreground">{row.lines[1]}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          haptic.tap();
                          goTo(row.stepIndex);
                        }}
                        className="flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold text-primary hover:bg-primary/10"
                        aria-label={`Edit ${row.title}`}
                      >
                        <Pencil className="size-3.5" />
                        Edit
                      </button>
                    </div>
                  );
                })}
              </div>

              <p className="px-1 text-[12px] leading-relaxed text-muted-foreground">
                By creating an account you agree that Medaf Wholesale may contact you
                about your orders and deliveries.
              </p>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-[13px] text-destructive animate-in fade-in"
                >
                  {submitError}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      {/* Sticky actions */}
      <footer className="registration-actions fixed inset-x-0 bottom-0 z-20 border-t border-border/60 bg-background/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex w-full max-w-md items-center gap-2.5">
          {step > 0 && (
            <Button
              id="registration-back"
              type="button"
              variant="outline"
              onClick={goBack}
              disabled={submitting}
              className="press h-12 w-12 shrink-0 rounded-full p-0"
              aria-label="Back"
            >
              <ArrowLeft className="size-5" />
            </Button>
          )}
          <Button
            id="registration-continue"
            type="button"
            onClick={handleContinue}
            disabled={submitting}
            className="press h-12 flex-1 gap-2 rounded-full text-[15px] font-semibold"
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : isLast ? (
              <Check className="size-4" strokeWidth={2.5} />
            ) : null}
            {submitting ? "Creating account…" : isLast ? "Create account" : "Continue"}
            {!isLast && !submitting && <ArrowRight className="size-4" />}
          </Button>
        </div>
      </footer>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  optional,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="form-field space-y-1.5">
      <Label htmlFor={id} className="text-[13px] font-medium text-foreground">
        {label}
        {optional && (
          <span className="text-[11px] font-normal text-muted-foreground">Optional</span>
        )}
      </Label>
      {children}
      {error ? (
        <p className="text-[12px] text-destructive animate-in fade-in slide-in-from-top-1">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
