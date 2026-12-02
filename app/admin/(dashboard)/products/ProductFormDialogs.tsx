import { useEffect, useState } from "react";
import Image from "next/image";
import {
  Flower2,
  ImagePlus,
  Package,
  Paintbrush,
  Palette,
  PencilLine,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select as CustomSelect } from "@/components/ui/select-custom";
import ConfirmModal from "@/components/ConfirmModal";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Dispatch, FormEvent, ReactNode, SetStateAction } from "react";
import type { Product, ProductForm, SkinType, VariantFormItem, VariantType } from "./types";

type SelectOption = { value: string; label: string };

const MAX_VARIANTS = 6;

const VARIANT_TYPES: { value: VariantType; label: string; Icon: LucideIcon }[] = [
  { value: "color", label: "Color", Icon: Palette },
  { value: "shade", label: "Shade", Icon: Paintbrush },
  { value: "size", label: "Size", Icon: Ruler },
  { value: "scent", label: "Scent", Icon: Flower2 },
  { value: "type", label: "Type", Icon: Package },
  { value: "custom", label: "Custom", Icon: PencilLine },
];

const inputAreaClass =
  "flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function FormSection({
  title,
  hint,
  children,
  aside,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="product-form-section space-y-3">
      <div className="space-y-0.5">
        <div className="flex min-h-6 items-center justify-between gap-3">
          <h3 className="text-[13px] font-semibold text-foreground">{title}</h3>
          {aside}
        </div>
        {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Click-or-drop photo tile with preview. Shows the new file if one was
 * picked, otherwise the saved URL, otherwise an "Add photo" drop zone.
 */
function ImagePickerTile({
  id,
  file,
  previewUrl,
  savedUrl,
  onSelect,
  onClear,
  size = "md",
  label = "Add photo",
}: {
  id: string;
  file?: File | null;
  /** Ready-made preview (e.g. data URL) for the picked file. */
  previewUrl?: string | null;
  savedUrl?: string | null;
  onSelect: (file: File) => void;
  onClear?: () => void;
  size?: "sm" | "md";
  label?: string;
}) {
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // Object URLs must be revoked, or every re-render leaks memory.
  useEffect(() => {
    if (!file) {
      setFileUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setFileUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const localPreview = fileUrl || previewUrl || null;
  const hasImage = Boolean(localPreview || savedUrl);
  const box = size === "sm" ? "size-20" : "size-28";

  return (
    <div className={cn("image-picker-tile group relative shrink-0", box)}>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f && f.type.startsWith("image/")) onSelect(f);
        }}
        className={cn(
          "relative flex size-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border transition-colors",
          hasImage
            ? "border-border bg-muted"
            : "border-dashed border-border bg-muted/40 text-muted-foreground hover:border-primary hover:text-primary",
          dragging && "border-primary bg-primary/5",
        )}
      >
        {localPreview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={localPreview} alt="Preview" className="size-full object-cover" />
        ) : savedUrl ? (
          <Image src={savedUrl} alt="Current photo" fill className="object-cover" sizes="112px" />
        ) : (
          <>
            <ImagePlus className={size === "sm" ? "size-5" : "size-6"} strokeWidth={1.5} />
            <span className="px-1 text-center text-[10px] font-medium leading-tight">{label}</span>
          </>
        )}
        {hasImage && (
          <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
            Change
          </span>
        )}
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onSelect(f);
            e.target.value = "";
          }}
        />
      </label>
      {hasImage && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Remove photo"
          className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm hover:text-destructive"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

type ProductFormFieldsProps = {
  idPrefix: string;
  form: ProductForm;
  setForm: Dispatch<SetStateAction<ProductForm>>;
  categoryOptions: SelectOption[];
  skinTypes: SkinType[];
  imagePreview: string | null;
  currentImage?: string;
  currentName?: string;
  onImageSelect: (file: File) => void;
  requireImage?: boolean;
};

function ProductFormFields({
  idPrefix,
  form,
  setForm,
  categoryOptions,
  skinTypes,
  imagePreview,
  currentImage,
  onImageSelect,
  requireImage,
}: ProductFormFieldsProps) {
  function toggleSkinType(id: string) {
    setForm((f) => ({
      ...f,
      skinTypeIds: f.skinTypeIds.includes(id)
        ? f.skinTypeIds.filter((x) => x !== id)
        : [...f.skinTypeIds, id],
    }));
  }

  const variantStock = form.variants.reduce((sum, v) => sum + (parseInt(v.stock, 10) || 0), 0);

  return (
    <div className="product-form flex flex-col gap-6">
      {/* ── Product type ── */}
      <FormSection title="Product type">
        <div className="product-type-toggle grid grid-cols-1 gap-2 min-[420px]:grid-cols-2" role="radiogroup">
          {(
            [
              {
                value: true,
                title: "Skincare",
                desc: "Matched to skin types & face scans",
                Icon: Sparkles,
              },
              {
                value: false,
                title: "General merchandise",
                desc: "Tools, accessories, makeup & more",
                Icon: Package,
              },
            ] as const
          ).map(({ value, title, desc, Icon }) => {
            const active = form.isSkincare === value;
            return (
              <button
                key={title}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setForm((f) => ({ ...f, isSkincare: value }))}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all",
                  active
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border hover:bg-muted/50",
                )}
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg",
                    active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-foreground">{title}</span>
                  <span className="block text-[11px] leading-snug text-muted-foreground">{desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </FormSection>

      {/* ── Basics ── */}
      <FormSection title="Basics">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="flex items-center gap-3 sm:block sm:space-y-1">
            <ImagePickerTile
              id={`${idPrefix}-image`}
              previewUrl={imagePreview}
              savedUrl={currentImage}
              onSelect={onImageSelect}
              label={requireImage ? "Main photo (required)" : "Main photo"}
            />
            <p className="text-[11px] leading-snug text-muted-foreground sm:w-28 sm:text-center sm:text-[10px]">
              JPG, PNG or WebP. Auto-resized &amp; optimised.
            </p>
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-name`}>Name</Label>
              <Input
                id={`${idPrefix}-name`}
                placeholder={form.isSkincare ? "e.g. Hydrating Cleanser" : "e.g. Makeup Brush Set"}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="h-11 sm:h-9"
                required
                data-autofocus
              />
            </div>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-brand`}>
                  Brand <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id={`${idPrefix}-brand`}
                  placeholder="e.g. Medaf"
                  value={form.brand}
                  onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
                  className="h-11 sm:h-9"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <CustomSelect
                  value={form.categoryId}
                  onValueChange={(v) => setForm((f) => ({ ...f, categoryId: v }))}
                  options={categoryOptions}
                  placeholder={categoryOptions[0]?.label ?? "No categories"}
                />
              </div>
            </div>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-desc`}>
            Description <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <textarea
            id={`${idPrefix}-desc`}
            placeholder="What it is, how to use it, pack size…"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            rows={3}
            className={`${inputAreaClass} min-h-[72px] resize-y`}
          />
        </div>
      </FormSection>

      {/* ── Pricing & stock ── */}
      <FormSection
        title="Pricing & stock"
        hint={
          form.hasVariants
            ? "Stock is the sum of all variants. Variants can add or subtract from the base price."
            : "Customers order at least 6 units per product."
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-price`}>
              {form.hasVariants ? "Base price (ETB)" : "Price (ETB)"}
            </Label>
            <Input
              id={`${idPrefix}-price`}
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={form.price}
              onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
              inputMode="decimal"
              className="h-11 sm:h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-stock`}>
              Stock{" "}
              {form.hasVariants && (
                <span className="font-normal text-muted-foreground">(auto)</span>
              )}
            </Label>
            <Input
              id={`${idPrefix}-stock`}
              type="number"
              min="0"
              disabled={form.hasVariants}
              placeholder="e.g. 24"
              value={form.hasVariants ? String(variantStock) : form.stock}
              onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
              onFocus={(e) => e.currentTarget.select()}
              className={cn("h-11 sm:h-9", form.hasVariants && "cursor-not-allowed bg-muted/50")}
            />
          </div>
        </div>
      </FormSection>

      {/* ── Skin types (skincare only) ── */}
      {form.isSkincare && (
        <FormSection
          title="Skin types"
          hint="Leave empty to mark as suitable for all skin types."
        >
          {skinTypes.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No skin types yet. Add some under Categories &amp; Skin.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {skinTypes.map((st) => {
                const selected = form.skinTypeIds.includes(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => toggleSkinType(st.id)}
                    aria-pressed={selected}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      selected
                        ? "border-primary/40 bg-primary/15 font-medium text-primary"
                        : "border-border text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {st.name}
                  </button>
                );
              })}
            </div>
          )}
        </FormSection>
      )}

      <VariantSection idPrefix={idPrefix} form={form} setForm={setForm} />
    </div>
  );
}

function emptyVariant(variantType: VariantType = "color"): VariantFormItem {
  return {
    label: "",
    variantType,
    colorHex: "",
    image: null,
    imageFile: null,
    priceAdjustment: "",
    stock: "",
  };
}

function VariantSection({
  idPrefix,
  form,
  setForm,
}: {
  idPrefix: string;
  form: ProductForm;
  setForm: Dispatch<SetStateAction<ProductForm>>;
}) {
  function setHasVariants(checked: boolean) {
    setForm((f) => {
      if (!checked || f.variants.length > 0) return { ...f, hasVariants: checked };
      // Keep any stock already typed for the product: it moves to option 1.
      const typed = parseInt(f.stock, 10);
      const first = emptyVariant();
      if (Number.isFinite(typed) && typed > 0) first.stock = String(typed);
      return { ...f, hasVariants: true, variants: [first] };
    });
  }

  function addVariant() {
    if (form.variants.length >= MAX_VARIANTS) return;
    setForm((f) => ({
      ...f,
      // New rows inherit the previous row's type — variants are usually uniform.
      variants: [...f.variants, emptyVariant(f.variants.at(-1)?.variantType ?? "color")],
    }));
  }

  function removeVariant(index: number) {
    setForm((f) => ({ ...f, variants: f.variants.filter((_, i) => i !== index) }));
  }

  function updateVariant(index: number, patch: Partial<VariantFormItem>) {
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    }));
  }

  const totalVariantStock = form.variants.reduce(
    (sum, v) => sum + (parseInt(v.stock, 10) || 0),
    0,
  );

  return (
    <FormSection
      title="Variants"
      hint="Colors, sizes, shades… each with its own photo, stock and price. Customers can mix them to reach the 6-unit minimum."
      aside={
        <label className="flex shrink-0 cursor-pointer items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {form.hasVariants ? `${form.variants.length}/${MAX_VARIANTS}` : "Off"}
          </span>
          <button
            id={`${idPrefix}-hasVariants`}
            type="button"
            role="switch"
            aria-checked={form.hasVariants}
            aria-label="This product has variants"
            onClick={() => setHasVariants(!form.hasVariants)}
            className={cn(
              "relative h-5 w-9 rounded-full transition-colors",
              form.hasVariants ? "bg-primary" : "bg-muted-foreground/30",
            )}
          >
            <span
              className={cn(
                "absolute left-0 top-0.5 size-4 rounded-full bg-white shadow transition-transform",
                form.hasVariants ? "translate-x-4" : "translate-x-0.5",
              )}
            />
          </button>
        </label>
      }
    >
      {form.hasVariants && (
        <div className="space-y-2.5">
          {form.variants.map((variant, index) => {
            const isColorOrShade =
              variant.variantType === "color" || variant.variantType === "shade";
            return (
              <div
                key={index}
                className="variant-card space-y-3 rounded-xl border border-border bg-muted/20 p-3 animate-in fade-in slide-in-from-top-1 duration-200"
              >
                <div className="flex items-start gap-3">
                  <ImagePickerTile
                    id={`${idPrefix}-variant-${index}-image`}
                    size="sm"
                    file={variant.imageFile}
                    savedUrl={variant.image}
                    onSelect={(file) => updateVariant(index, { imageFile: file })}
                    onClear={() => updateVariant(index, { imageFile: null, image: null })}
                    label="Photo"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Variant {index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeVariant(index)}
                        aria-label={`Remove variant ${index + 1}`}
                        className="ml-auto -mr-1 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:size-8"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <Input
                      aria-label={`Variant ${index + 1} name`}
                      placeholder={
                        variant.variantType === "size" ? "e.g. 100 ml" : "e.g. Rose Pink"
                      }
                      value={variant.label}
                      onChange={(e) => updateVariant(index, { label: e.target.value })}
                      className="h-11 sm:h-9"
                      required
                    />
                  </div>
                </div>

                {/* One swipeable row of type chips on phones; wraps on desktop */}
                <div
                  className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
                  role="radiogroup"
                  aria-label="Variant type"
                >
                  {VARIANT_TYPES.map(({ value, label, Icon }) => {
                    const active = variant.variantType === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => updateVariant(index, { variantType: value })}
                        className={cn(
                          "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors sm:h-7 sm:px-2.5 sm:text-[11px]",
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Icon className="size-3.5 sm:size-3" />
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div
                  className={cn(
                    "grid gap-2",
                    isColorOrShade ? "grid-cols-[auto_1fr_1fr]" : "grid-cols-2",
                  )}
                >
                  {isColorOrShade && (
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Swatch</Label>
                      <input
                        type="color"
                        aria-label="Swatch color"
                        value={variant.colorHex || "#c9a27e"}
                        onChange={(e) => updateVariant(index, { colorHex: e.target.value })}
                        className="h-11 w-12 cursor-pointer rounded-md border border-border bg-transparent p-1 sm:h-9"
                      />
                    </div>
                  )}
                  <div className="min-w-0 space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Price ± ETB</Label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      placeholder="0"
                      value={variant.priceAdjustment}
                      onChange={(e) => updateVariant(index, { priceAdjustment: e.target.value })}
                      className="h-11 sm:h-9"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Stock (units)</Label>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      placeholder="e.g. 24"
                      aria-label={`Variant ${index + 1} stock`}
                      value={variant.stock}
                      onChange={(e) => updateVariant(index, { stock: e.target.value })}
                      onFocus={(e) => e.currentTarget.select()}
                      className="h-11 sm:h-9"
                      required
                    />
                  </div>
                </div>
                {variant.stock.trim() !== "" && (parseInt(variant.stock, 10) || 0) <= 0 && (
                  <p className="variant-stock-warning text-[11px] font-medium text-amber-600 dark:text-amber-400">
                    0 in stock: this option shows as sold out in the shop.
                  </p>
                )}
              </div>
            );
          })}

          <div className="flex items-center justify-between pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addVariant}
              disabled={form.variants.length >= MAX_VARIANTS}
              className="h-10 gap-1 text-xs sm:h-8"
            >
              <Plus className="size-3.5" />
              Add variant
            </Button>
            <p className="text-right text-xs text-muted-foreground">
              Total stock: <strong className="text-foreground">{totalVariantStock}</strong> units
              {totalVariantStock < 6 && (
                <span className="block text-[11px] text-amber-600 dark:text-amber-400">
                  Customers need 6+ units to order
                </span>
              )}
            </p>
          </div>
        </div>
      )}
    </FormSection>
  );
}

/**
 * Product editor container: a centred dialog on desktop, a full-screen sheet
 * on phones. Header and action bar stay pinned; only the form body scrolls.
 */
function ProductEditorShell({
  open,
  onClose,
  title,
  onSubmit,
  busy,
  submitLabel,
  busyLabel,
  error,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  onSubmit: (e: FormEvent) => void;
  busy: boolean;
  submitLabel: string;
  busyLabel: string;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent
        className={cn(
          "product-editor flex flex-col gap-0 overflow-hidden p-0",
          "sm:max-h-[92vh] sm:max-w-2xl",
          // Phones: full-screen sheet that slides up
          "max-sm:inset-0 max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:w-full max-sm:max-w-none",
          "max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0",
          "max-sm:data-[state=open]:slide-in-from-bottom-10",
        )}
      >
        <DialogHeader className="product-editor-header shrink-0 border-b border-border px-4 py-3.5 pr-12 text-left sm:px-6">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div
            data-dialog-body
            className="product-editor-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6"
          >
            {children}
          </div>
          <div className="product-editor-actions shrink-0 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:px-6">
            {error && (
              <p
                className="mb-2.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive animate-in fade-in duration-200"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="flex gap-2 sm:justify-end">
              <Button
                variant="outline"
                type="button"
                onClick={onClose}
                className="h-11 flex-1 sm:h-9 sm:flex-none"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy}
                className="h-11 flex-[2] sm:h-9 sm:flex-none sm:px-5"
              >
                {busy ? busyLabel : submitLabel}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type ProductFormDialogsProps = {
  skinTypes: SkinType[];
  formCategoryOptions: SelectOption[];
  modalOpen: boolean;
  onCloseCreate: () => void;
  form: ProductForm;
  setForm: Dispatch<SetStateAction<ProductForm>>;
  imagePreview: string | null;
  onCreateImageSelect: (file: File) => void;
  formError: string | null;
  busy: boolean;
  onCreate: (e: FormEvent) => void;
  editTarget: Product | null;
  onCloseEdit: () => void;
  editForm: ProductForm;
  setEditForm: Dispatch<SetStateAction<ProductForm>>;
  editImagePreview: string | null;
  onEditImageSelect: (file: File) => void;
  editError: string | null;
  editBusy: boolean;
  onEdit: (e: FormEvent) => void;
  restockTarget: Product | null;
  onCloseRestock: () => void;
  restockQty: string;
  onRestockQtyChange: (value: string) => void;
  restockVariantId: string;
  onRestockVariantChange: (value: string) => void;
  restockError: string | null;
  restockBusy: boolean;
  onRestock: (e: FormEvent) => void;
  deleteTarget: Product | null;
  deletingId: string | null;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
};

export function ProductFormDialogs({
  skinTypes,
  formCategoryOptions,
  modalOpen,
  onCloseCreate,
  form,
  setForm,
  imagePreview,
  onCreateImageSelect,
  formError,
  busy,
  onCreate,
  editTarget,
  onCloseEdit,
  editForm,
  setEditForm,
  editImagePreview,
  onEditImageSelect,
  editError,
  editBusy,
  onEdit,
  restockTarget,
  onCloseRestock,
  restockQty,
  onRestockQtyChange,
  restockVariantId,
  onRestockVariantChange,
  restockError,
  restockBusy,
  onRestock,
  deleteTarget,
  deletingId,
  onConfirmDelete,
  onCancelDelete,
}: ProductFormDialogsProps) {
  return (
    <>
      <ProductEditorShell
        open={modalOpen}
        onClose={onCloseCreate}
        title="Create product"
        onSubmit={onCreate}
        busy={busy}
        submitLabel="Save product"
        busyLabel="Saving…"
        error={formError}
      >
        <ProductFormFields
          idPrefix="create"
          form={form}
          setForm={setForm}
          categoryOptions={formCategoryOptions}
          skinTypes={skinTypes}
          imagePreview={imagePreview}
          onImageSelect={onCreateImageSelect}
          requireImage
        />
      </ProductEditorShell>

      <ProductEditorShell
        open={!!editTarget}
        onClose={onCloseEdit}
        title="Edit product"
        onSubmit={onEdit}
        busy={editBusy}
        submitLabel="Save changes"
        busyLabel="Updating…"
        error={editError}
      >
        {editTarget && (
          <ProductFormFields
            idPrefix="edit"
            form={editForm}
            setForm={setEditForm}
            categoryOptions={formCategoryOptions}
            skinTypes={skinTypes}
            imagePreview={editImagePreview}
            currentImage={editTarget.image}
            currentName={editTarget.name}
            onImageSelect={onEditImageSelect}
          />
        )}
      </ProductEditorShell>

      <Dialog
        open={!!restockTarget}
        onOpenChange={(v) => {
          if (!v) onCloseRestock();
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Restock {restockTarget?.name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={onRestock} className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Current total stock:{" "}
              <span className="font-medium text-foreground">{restockTarget?.stock ?? 0}</span>
            </p>

            {restockTarget?.hasVariants &&
              restockTarget?.variants &&
              restockTarget.variants.length > 0 && (
                <div className="space-y-1.5">
                  <Label>Select variant to restock</Label>
                  <div className="flex flex-col gap-1.5 rounded-lg border border-border p-2 max-h-44 overflow-y-auto">
                    {restockTarget.variants.map((v) => (
                      <label
                        key={v.id}
                        className={`flex items-center justify-between rounded-md p-2 text-xs cursor-pointer border transition-colors ${
                          restockVariantId === v.id
                            ? "border-primary bg-primary/10 text-primary font-medium"
                            : "border-border/60 hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="restock-variant"
                            checked={restockVariantId === v.id}
                            onChange={() => onRestockVariantChange(v.id)}
                            className="size-3.5"
                          />
                          {v.colorHex && (
                            <span
                              className="size-3 rounded-full border border-black/10 shrink-0"
                              style={{ backgroundColor: v.colorHex }}
                            />
                          )}
                          <span>{v.label}</span>
                        </div>
                        <span className="text-muted-foreground font-mono">
                          {v.stock} in stock
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

            <div className="space-y-1.5">
              <Label htmlFor="restock-qty">Quantity to add</Label>
              <Input
                id="restock-qty"
                type="number"
                min="1"
                value={restockQty}
                onChange={(e) => onRestockQtyChange(e.target.value)}
                required
                data-autofocus
              />
            </div>
            {restockError && (
              <p className="text-sm text-destructive" role="alert">
                {restockError}
              </p>
            )}
            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={onCloseRestock}>
                Cancel
              </Button>
              <Button type="submit" disabled={restockBusy}>
                {restockBusy ? "Updating…" : "Add Stock"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete Product"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? This action cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        busy={!!deletingId}
        onConfirm={onConfirmDelete}
        onCancel={onCancelDelete}
      />
    </>
  );
}
