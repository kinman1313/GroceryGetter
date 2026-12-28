import type { DealConditions, DealType, MacroTargets, Nutrition, PlanConstraints } from "@/db/schema";

export type PlanCatalogItem = {
  id: string; name: string; category: string; aisle: string; baseUnit: "oz" | "floz" | "ct"; typicalPackageQty: number;
  baselinePricePerUnitMicros: number; nutritionPer100g: Nutrition; gramsPerBaseUnit: number; tags: string[]; pantryStaple: boolean;
};
export type PlanCatalog = Record<string, PlanCatalogItem>;

export type PlanDeal = {
  id: string; source: string; chainSlug: string; chainName: string; canonicalId: string; rawName: string; dealType: DealType;
  priceCents: number | null; packageQty: number | null; packageUnit: string | null; pricePerUnitMicros: number; discountPct: number;
  qtyRequired: number; conditions: DealConditions; matchConfidence: number; imageUrl: string | null; status: "active" | "suspect" | "dead";
  /** The store's own regular price for the same item, from the ad ("reg. $3.99"), when it printed one. */
  originalPriceCents?: number | null;
  /** Regular package price learned from the store's own past prices, when the ad printed none. */
  historyRegularCents?: number | null;
  /**
   * The store's ordinary current price, not a sale (Walmart's everyday price). It prices the plan where the shopper
   * buys there but is never called a deal and never claims savings.
   */
  everyday?: boolean;
};

/** Where a line's regular price comes from: the store's own ad, or our typical U.S. price (an estimate). */
export type RetailBasis = "store" | "history" | "typical";

export type PlanStore = { id: string; chainSlug: string; chainName: string; name: string; distanceMiles: number; loyaltyProgram: string | null; locationPrecision: "exact" | "zip_centroid"; source: string };

export type PlanRecipe = {
  id: string; name: string; emoji: string; description: string; cuisine: string; mealType: "breakfast" | "lunch" | "dinner" | "snack";
  servings: number; prepMinutes: number; cookMinutes: number; dietTags: string[]; instructions: string[];
  ingredients: { canonicalId: string; qty: number; optional: boolean; note: string | null }[];
};

export type PantryStock = Record<string, number>; // canonicalId -> qty in base units (Infinity = plenty)

export type PlanSponsorship = { id: string; brand: string; sponsorName: string; canonicalId: string; boostWeight: number };

export type PlanInput = {
  constraints: PlanConstraints;
  catalog: PlanCatalog;
  recipes: PlanRecipe[];
  deals: PlanDeal[];
  stores: PlanStore[];
  pantry: PantryStock;
  sponsorships: PlanSponsorship[];
  /** Recipe ids the user rejected in this session ("swap"), excluded from the plan. */
  excludeRecipeIds?: string[];
  /** Pin specific slots (day/meal -> recipe) so regenerate keeps what the user liked. */
  pinned?: { dayIndex: number; mealType: string; recipeId: string }[];
  /** Recipes on recent plans (e.g. last week): still allowed, but the planner prefers fresh ones. */
  recentRecipeIds?: string[];
  seed?: number;
};

export type Offer = { pricePerUnitMicros: number; deal: PlanDeal | null; store: PlanStore | null; isDeal: boolean; sponsored: PlanSponsorship | null };
export type PriceIndex = Record<string, Offer>;

export type PlannedSlot = {
  dayIndex: number; mealType: string; recipe: PlanRecipe; servings: number; costCents: number; retailCents: number; dealCoveragePct: number;
  macrosPerServing: MacroTargets; why: string;
};

export type ListLine = {
  canonicalId: string; label: string; detail: string; qty: number; unitLabel: string; estPriceCents: number; retailPriceCents: number;
  /** Whether retailPriceCents is the store's own regular price or an estimate from the typical price. */
  retailBasis: RetailBasis;
  category: string; aisle: string; storeId: string | null; storeName: string; dealId: string | null; sortOrder: number; fromPantry: boolean;
  /** Long-lived pantry staple (oil, spices, rice): bought this week but used over many weeks. */
  isStaple: boolean;
  /** Share of the purchased quantity this plan actually consumes (0..1). */
  usedFraction: number;
  /** Sponsorship shown on this line because the sponsor's own product is the cheapest offer, if any. */
  sponsorshipId: string | null;
  /** Quantity this line buys, in the product's base unit (oz / fl oz / count). Not stored; used to check the list against the recipes. */
  baseQty?: number;
};

export type PlanResult = {
  slots: PlannedSlot[];
  list: ListLine[];
  stores: PlanStore[];
  totalCents: number; retailCents: number; savingsCents: number; savingsPct: number; dealCoveragePct: number;
  /** Part of totalCents spent on multi-week staples (shown separately so the weekly budget stays honest). */
  staplesCents: number;
  /** Budget-relevant cost: perishables in full plus the share of staples this week consumes. */
  weeklyCents: number;
  macrosPerPersonPerDay: MacroTargets;
  /** Round-trip miles to stores with a confirmed location. Stores known only by ZIP are listed in unlocatedStoreNames, never counted as 0 miles. */
  travelMiles: number; unlocatedStoreNames: string[]; budgetCents: number; overBudget: boolean;
  /** The household chose a hard cap on the register total, and whether this plan came in at or under it. Always true when the cap is off. */
  hardCap: boolean; capMet: boolean;
  explanation: string; tips: string[]; aiModel: string | null;
  candidatesBySlot: Record<string, string[]>; // "day:meal" -> alternative recipe ids
  objective: number;
};
