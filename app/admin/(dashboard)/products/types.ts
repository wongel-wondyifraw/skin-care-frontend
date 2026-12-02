export interface Category {
  id: string;
  name: string;
}

export interface SkinType {
  id: string;
  name: string;
}

export type VariantType =
  | "color"
  | "size"
  | "shade"
  | "scent"
  | "type"
  | "custom";

export interface ProductVariant {
  id: string;
  label: string;
  variantType: VariantType;
  colorHex?: string | null;
  image?: string | null;
  assetId?: string | null;
  priceAdjustment: number;
  stock: number;
  sortOrder: number;
}

export interface Product {
  id: string;
  name: string;
  brand?: string | null;
  description: string | null;
  image: string;
  assetId?: string | null;
  categoryId?: string | null;
  category?: Category | null;
  skinTypeId?: string | null;
  skinType?: SkinType | null;
  skinTypes?: SkinType[];
  stock: number;
  price: number;
  discountPercent?: number;
  discountEndsAt?: string | null;
  hasVariants?: boolean;
  variants?: ProductVariant[];
  /** false = general merchandise (no skin types). */
  isSkincare?: boolean;
  createdAt: string;
}

export type StockFilter = "all" | "in_stock" | "low_stock" | "out_of_stock";
export type ProductTypeFilter = "all" | "skincare" | "general";
export type ViewMode = "table" | "tiles";
export type SortMode = "name" | "recent";

export type VariantFormItem = {
  id?: string;
  label: string;
  variantType: VariantType;
  colorHex: string;
  image: string | null;
  imageFile: File | null;
  priceAdjustment: string;
  stock: string;
  /** Stock when the edit form opened — the server applies only the change. */
  stockBase?: number;
};

export type ProductForm = {
  /** Skincare products get skin-type matching; general merchandise does not. */
  isSkincare: boolean;
  name: string;
  brand: string;
  description: string;
  categoryId: string;
  skinTypeIds: string[];
  stock: string;
  /** Stock when the edit form opened (products without variants). */
  stockBase?: number;
  price: string;
  hasVariants: boolean;
  variants: VariantFormItem[];
};

export const VIEW_MODE_KEY = "productsViewMode";

export function emptyForm(): ProductForm {
  return {
    isSkincare: true,
    name: "",
    brand: "",
    description: "",
    categoryId: "",
    skinTypeIds: [],
    stock: "",
    price: "",
    hasVariants: false,
    variants: [],
  };
}

export function productSkinLabels(prod: Product): string {
  if (prod.isSkincare === false) return "General merchandise";
  if (prod.skinTypes?.length) return prod.skinTypes.map((s) => s.name).join(", ");
  return prod.skinType?.name ?? "All";
}
