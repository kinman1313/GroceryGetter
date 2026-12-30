import { COOKING_SKILL_IDS, ADVENTUROUSNESS_IDS, type CookingSkill, type Adventurousness } from "@/lib/planner/cooking-prefs";
import { sqliteTable, text, integer, real, index, uniqueIndex, primaryKey } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

/* ---------------------------------- helpers --------------------------------- */
const now = () => integer("created_at").notNull().default(sql`(unixepoch() * 1000)`);
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();

/* ----------------------------------- users ---------------------------------- */
export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
    plan: text("plan", { enum: ["free", "pro"] }).notNull().default("free"),
    planSource: text("plan_source", { enum: ["none", "stripe", "sandbox", "admin"] }).notNull().default("none"),
    planRenewsAt: integer("plan_renews_at"),
    planCancelAt: integer("plan_cancel_at"),
    /** Free Pro trial for new accounts; null for accounts made before trials existed. */
    trialEndsAt: integer("trial_ends_at"),
    /** When the "your trial ends soon" email went out, so the daily job sends it once. */
    trialReminderSentAt: integer("trial_reminder_sent_at"),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    householdId: text("household_id"),
    /**
     * A try-it-first visitor: a real user and household behind a placeholder email nobody can sign in with,
     * so the whole app works for them. Signing up converts the row in place; housekeeping deletes stale ones.
     */
    isGuest: integer("is_guest", { mode: "boolean" }).notNull().default(false),
    createdAt: now(),
    lastSeenAt: integer("last_seen_at"),
    /** Set when the user has a profile photo (stored in user_avatars); also busts image caches. */
    avatarUpdatedAt: integer("avatar_updated_at"),
    /** Personal friend-referral code ("Give 2 months, get 2 months free Pro"); minted lazily for older rows. */
    referralCode: text("referral_code"),
    /** Circular week key (YYYY-MM-DD) of the last Wednesday deals digest sent, for idempotency. */
    lastDigestWeek: text("last_digest_week"),
  },
  (t) => [
    uniqueIndex("users_email_idx").on(t.email),
    uniqueIndex("users_referral_code_idx").on(t.referralCode),
    index("users_household_idx").on(t.householdId),
    index("users_guest_idx").on(t.isGuest, t.lastSeenAt),
  ],
);

export type MacroTargets = { calories: number; proteinG: number; carbsG: number; fatG: number };

export const profiles = sqliteTable("profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  zip: text("zip"),
  lat: real("lat"),
  lng: real("lng"),
  city: text("city"),
  state: text("state"),
  radiusMiles: real("radius_miles").notNull().default(5),
  householdSize: integer("household_size").notNull().default(2),
  weeklyBudgetCents: integer("weekly_budget_cents").notNull().default(12000),
  dietTags: json<string[]>("diet_tags").notNull().default(sql`'[]'`),
  allergens: json<string[]>("allergens").notNull().default(sql`'[]'`),
  dislikes: json<string[]>("dislikes").notNull().default(sql`'[]'`),
  macroTargets: json<MacroTargets>("macro_targets"),
  mealsPerDay: integer("meals_per_day").notNull().default(3),
  maxStores: integer("max_stores").notNull().default(2),
  maxPrepMinutes: integer("max_prep_minutes").notNull().default(45),
  leftoverNight: integer("leftover_night", { mode: "boolean" }).notNull().default(false),
  weekendSpecials: integer("weekend_specials", { mode: "boolean" }).notNull().default(true),
  /** When true the register total (staples included) is a hard limit; when false it is a goal and the plan may run over. */
  hardCap: integer("hard_cap", { mode: "boolean" }).notNull().default(false),
  cuisinePrefs: json<string[]>("cuisine_prefs").notNull().default(sql`'[]'`),
  cookingSkill: text("cooking_skill", { enum: COOKING_SKILL_IDS }).notNull().default("everyday"),
  adventurousness: text("adventurousness", { enum: ADVENTUROUSNESS_IDS }).notNull().default("mix"),
  excludedStoreIds: json<string[]>("excluded_store_ids").notNull().default(sql`'[]'`),
  /** Opt-in for the Wednesday morning "New Ads Are Live" weekly deals digest email. */
  weeklyDigestOptIn: integer("weekly_digest_opt_in", { mode: "boolean" }).notNull().default(true),
  onboarded: integer("onboarded", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
});

/** Profile photos, kept out of the users row so the per-request viewer lookup stays small. */
export const userAvatars = sqliteTable("user_avatars", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  data: text("data").notNull(), // base64, already resized to 256x256 on the device
  updatedAt: integer("updated_at").notNull(),
});

/* ------------------------------- loyalty cards ------------------------------ */
/** Store loyalty cards, shared by the household. The number is encrypted at rest (AES-256-GCM). */
export const loyaltyCards = sqliteTable(
  "loyalty_cards",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    chainSlug: text("chain_slug").notNull(),
    numberEnc: text("number_enc").notNull(),
    last4: text("last4").notNull(),
    addedBy: text("added_by").notNull(),
    createdAt: now(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [uniqueIndex("loyalty_household_chain_idx").on(t.householdId, t.chainSlug)],
);

/* -------------------------------- households -------------------------------- */
export const households = sqliteTable("households", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  inviteCode: text("invite_code").notNull().unique(),
  ownerId: text("owner_id").notNull(),
  createdAt: now(),
});

export const householdMembers = sqliteTable(
  "household_members",
  {
    householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "member"] }).notNull().default("member"),
    joinedAt: integer("joined_at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.userId] })],
);

/* --------------------------------- geography -------------------------------- */
export const zipCache = sqliteTable("zip_cache", {
  zip: text("zip").primaryKey(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  city: text("city"),
  state: text("state"),
  fetchedAt: integer("fetched_at").notNull(),
});

export const stores = sqliteTable(
  "stores",
  {
    id: text("id").primaryKey(),
    chainSlug: text("chain_slug").notNull(),
    chainName: text("chain_name").notNull(),
    name: text("name").notNull(),
    address: text("address"),
    city: text("city"),
    state: text("state"),
    zip: text("zip"),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    locationPrecision: text("location_precision", { enum: ["exact", "zip_centroid"] }).notNull().default("exact"),
    source: text("source").notNull(), // osm | flipp | kroger | demo | manual
    externalId: text("external_id"),
    flippMerchantId: integer("flipp_merchant_id"),
    krogerLocationId: text("kroger_location_id"),
    loyaltyProgram: text("loyalty_program"),
    logoUrl: text("logo_url"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: now(),
    updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("stores_chain_idx").on(t.chainSlug), index("stores_geo_idx").on(t.lat, t.lng), uniqueIndex("stores_ext_idx").on(t.source, t.externalId)],
);

/* ----------------------------- canonical catalog ---------------------------- */
export type Nutrition = { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG?: number };

export const canonicalProducts = sqliteTable(
  "canonical_products",
  {
    id: text("id").primaryKey(), // slug e.g. chicken_breast
    name: text("name").notNull(),
    category: text("category").notNull(), // Produce, Meat & Seafood, Dairy & Eggs, Pantry, Frozen, Bakery, Beverages, Deli
    aisle: text("aisle").notNull(),
    baseUnit: text("base_unit", { enum: ["oz", "floz", "ct"] }).notNull(),
    typicalPackageQty: real("typical_package_qty").notNull(), // in base units
    baselinePricePerUnitMicros: integer("baseline_price_per_unit_micros").notNull(), // $ per base unit * 1e6
    nutritionPer100g: json<Nutrition>("nutrition_per_100g").notNull(),
    gramsPerBaseUnit: real("grams_per_base_unit").notNull(), // oz->28.35, ct varies, floz ~ density
    synonyms: json<string[]>("synonyms").notNull().default(sql`'[]'`),
    excludeTerms: json<string[]>("exclude_terms").notNull().default(sql`'[]'`),
    tags: json<string[]>("tags").notNull().default(sql`'[]'`), // protein, vegetarian, vegan, gluten_free, dairy, nut, etc
    pantryStaple: integer("pantry_staple", { mode: "boolean" }).notNull().default(false),
    shelfLifeDays: integer("shelf_life_days").notNull().default(7),
  },
  (t) => [index("canon_category_idx").on(t.category)],
);

/* ---------------------------------- deals ----------------------------------- */
export const circulars = sqliteTable(
  "circulars",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(), // flipp | kroger | pdf | demo
    externalId: text("external_id").notNull(),
    chainSlug: text("chain_slug").notNull(),
    chainName: text("chain_name").notNull(),
    title: text("title"),
    zip: text("zip").notNull(),
    validFrom: integer("valid_from").notNull(),
    validTo: integer("valid_to").notNull(),
    itemCount: integer("item_count").notNull().default(0),
    fetchedAt: integer("fetched_at").notNull(),
  },
  (t) => [uniqueIndex("circulars_ext_idx").on(t.source, t.externalId, t.zip), index("circulars_zip_idx").on(t.zip, t.validTo)],
);

export type DealType = "regular" | "multi" | "bogo" | "buy_x_get_y" | "per_lb" | "percent_off" | "save_amount";
export type DealConditions = {
  loyaltyRequired: boolean;
  digitalCouponRequired: boolean;
  limit: number | null;
  minQty: number | null;
  memberOnly: boolean;
  notes: string[];
};

export const deals = sqliteTable(
  "deals",
  {
    id: text("id").primaryKey(),
    circularId: text("circular_id").notNull().references(() => circulars.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    chainSlug: text("chain_slug").notNull(),
    chainName: text("chain_name").notNull(),
    zip: text("zip").notNull(),
    rawName: text("raw_name").notNull(),
    rawPriceText: text("raw_price_text"),
    prePriceText: text("pre_price_text"),
    postPriceText: text("post_price_text"),
    saleStory: text("sale_story"),
    imageUrl: text("image_url"),
    flippCategory: text("flipp_category"),
    /** The ad's fine print with the package size (Flipp item description), when the name has none. "" = looked, none found. */
    sizeText: text("size_text"),
    canonicalId: text("canonical_id").references(() => canonicalProducts.id),
    matchConfidence: real("match_confidence").notNull().default(0),
    category: text("category").notNull().default("Other"),
    dealType: text("deal_type").$type<DealType>().notNull().default("regular"),
    priceCents: integer("price_cents"), // effective price per package (or per lb when per_lb)
    originalPriceCents: integer("original_price_cents"),
    /** The store's regular package price learned from its own past prices (see src/lib/prices/history.ts), when the ad printed none. */
    historyRegularCents: integer("history_regular_cents"),
    qtyRequired: integer("qty_required").notNull().default(1),
    packageQty: real("package_qty"), // size in base unit per package
    packageUnit: text("package_unit"), // oz | floz | ct | lb(converted to oz)
    pricePerUnitMicros: integer("price_per_unit_micros"), // effective $ per base unit * 1e6
    discountPct: real("discount_pct"), // vs canonical baseline, 0..1
    dealScore: real("deal_score").notNull().default(0),
    conditions: json<DealConditions>("conditions").notNull(),
    validFrom: integer("valid_from").notNull(),
    validTo: integer("valid_to").notNull(),
    isFood: integer("is_food", { mode: "boolean" }).notNull().default(true),
    /**
     * The store's ordinary price for the item right now, not a sale (Walmart's everyday price from its API). Used to
     * price plans where the shopper buys there, never shown as a deal and never claims savings.
     */
    everyday: integer("everyday", { mode: "boolean" }).notNull().default(false),
    deadVotes: integer("dead_votes").notNull().default(0),
    soldOutVotes: integer("sold_out_votes").notNull().default(0),
    verifiedVotes: integer("verified_votes").notNull().default(0),
    status: text("status", { enum: ["active", "suspect", "dead"] }).notNull().default("active"),
    createdAt: now(),
  },
  (t) => [
    uniqueIndex("deals_ext_idx").on(t.source, t.externalId, t.zip),
    index("deals_zip_valid_idx").on(t.zip, t.validTo),
    index("deals_canon_idx").on(t.canonicalId),
    index("deals_chain_idx").on(t.chainSlug),
  ],
);

/**
 * Every real shelf or sale price we have seen, kept permanently (deals themselves are purged two weeks after their
 * ad ends). One row per ad item per ZIP per circular week. Sample (demo) ads are never recorded. This is the price
 * history that regular prices are learned from, and a dataset in its own right.
 */
export const priceObservations = sqliteTable(
  "price_observations",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(), // flipp | kroger | pdf
    externalId: text("external_id").notNull(),
    zip: text("zip").notNull(),
    region: text("region").notNull(), // first three ZIP digits
    weekKey: text("week_key").notNull(), // circular week start, YYYY-MM-DD
    chainSlug: text("chain_slug").notNull(),
    chainName: text("chain_name").notNull(),
    rawName: text("raw_name").notNull(),
    rawPriceText: text("raw_price_text"),
    canonicalId: text("canonical_id"), // null when unmatched; raw_name allows re-matching later
    matchConfidence: real("match_confidence").notNull().default(0),
    dealType: text("deal_type").notNull(),
    priceCents: integer("price_cents"), // effective price per package
    originalPriceCents: integer("original_price_cents"), // regular price the ad printed, if believable
    qtyRequired: integer("qty_required").notNull().default(1),
    packageQty: real("package_qty"),
    packageUnit: text("package_unit"),
    pricePerUnitMicros: integer("price_per_unit_micros"),
    regularPerUnitMicros: integer("regular_per_unit_micros"), // printed regular price per unit
    loyaltyRequired: integer("loyalty_required", { mode: "boolean" }).notNull().default(false),
    rejected: integer("rejected", { mode: "boolean" }).notNull().default(false), // shoppers reported the price wrong
    validFrom: integer("valid_from").notNull(),
    validTo: integer("valid_to").notNull(),
    firstSeenAt: integer("first_seen_at").notNull(),
    lastSeenAt: integer("last_seen_at").notNull(),
  },
  (t) => [
    uniqueIndex("price_obs_unique_idx").on(t.source, t.externalId, t.zip, t.weekKey),
    index("price_obs_lookup_idx").on(t.chainSlug, t.region, t.canonicalId, t.weekKey),
    index("price_obs_week_idx").on(t.weekKey),
  ],
);

/**
 * Government price benchmarks (src/lib/benchmarks), kept apart from price_observations on purpose: these are regional
 * averages, not prices a store charged, so they never feed a store's learned regular price.
 *
 * - source "bls": BLS CPI average retail price for a month, kind "average" (prices collected in stores).
 * - source "usda": USDA AMS weekly retail feature report, kind "advertised" (an average SALE price in ads).
 */
export const benchmarkPrices = sqliteTable(
  "benchmark_prices",
  {
    id: text("id").primaryKey(),
    source: text("source", { enum: ["bls", "usda"] }).notNull(),
    kind: text("kind", { enum: ["average", "advertised"] }).notNull(),
    /** BLS series ID (APU0300708111), or "usda:<slug>:<item text>" for USDA rows. */
    seriesId: text("series_id").notNull(),
    canonicalId: text("canonical_id").notNull(),
    /** BLS area code ("0000" U.S., "0300" South) or "national" for USDA. */
    region: text("region").notNull(),
    /** "2026-10" for a BLS month; the report week's end date "2026-12-12" for USDA. */
    period: text("period").notNull(),
    pricePerUnitMicros: integer("price_per_unit_micros").notNull(),
    /** The figure as published and its unit ("3.45", "per lb"), for audit. */
    rawPrice: real("raw_price").notNull(),
    rawUnit: text("raw_unit").notNull(),
    rawItem: text("raw_item").notNull(),
    /** Stores (USDA) behind the average, when published. */
    sampleSize: integer("sample_size"),
    fetchedAt: integer("fetched_at").notNull(),
  },
  (t) => [
    uniqueIndex("benchmark_unique_idx").on(t.source, t.seriesId, t.region, t.period),
    index("benchmark_lookup_idx").on(t.source, t.canonicalId, t.region, t.period),
  ],
);

export const dealVotes = sqliteTable(
  "deal_votes",
  {
    id: text("id").primaryKey(),
    dealId: text("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    vote: text("vote", { enum: ["dead", "sold_out", "verified"] }).notNull(),
    createdAt: now(),
  },
  (t) => [uniqueIndex("deal_votes_unique_idx").on(t.dealId, t.userId)],
);

/* --------------------------------- recipes ---------------------------------- */
export const recipes = sqliteTable(
  "recipes",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    cuisine: text("cuisine").notNull(),
    mealType: text("meal_type", { enum: ["breakfast", "lunch", "dinner", "snack"] }).notNull(),
    servings: integer("servings").notNull().default(4),
    prepMinutes: integer("prep_minutes").notNull(),
    cookMinutes: integer("cook_minutes").notNull(),
    instructions: json<string[]>("instructions").notNull(),
    dietTags: json<string[]>("diet_tags").notNull().default(sql`'[]'`),
    emoji: text("emoji").notNull().default("🍽️"),
    source: text("source", { enum: ["library", "ai", "user"] }).notNull().default("library"),
    createdBy: text("created_by"),
  },
  (t) => [index("recipes_meal_idx").on(t.mealType)],
);

export const recipeIngredients = sqliteTable(
  "recipe_ingredients",
  {
    id: text("id").primaryKey(),
    recipeId: text("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
    canonicalId: text("canonical_id").notNull().references(() => canonicalProducts.id),
    qty: real("qty").notNull(), // in canonical base units for the full recipe (servings)
    optional: integer("optional", { mode: "boolean" }).notNull().default(false),
    note: text("note"),
  },
  (t) => [index("ri_recipe_idx").on(t.recipeId)],
);

/* ---------------------------------- pantry ---------------------------------- */
export const pantryItems = sqliteTable(
  "pantry_items",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    canonicalId: text("canonical_id").references(() => canonicalProducts.id),
    label: text("label").notNull(),
    qty: real("qty"),
    unit: text("unit"),
    addedBy: text("added_by"),
    updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("pantry_household_idx").on(t.householdId)],
);

/* --------------------------------- meal plans -------------------------------- */
export type PlanConstraints = {
  days: number;
  mealsPerDay: number;
  householdSize: number;
  budgetCents: number;
  dietTags: string[];
  allergens: string[];
  dislikes: string[];
  macroTargets: MacroTargets | null;
  maxStores: number;
  maxPrepMinutes: number;
  radiusMiles: number;
  zip: string;
  /** One dinner a week is "leftovers night": nothing planned or bought for it. Absent on older plans. */
  leftoverNight?: boolean;
  /** Weekend dinners may run long (roasts, braises) and favour a steak or roast. Absent means on. */
  weekendSpecials?: boolean;
  /** Treat the budget as a hard limit on the amount due at the register. Absent means a soft goal. */
  hardCap?: boolean;
  /** Favorite home-cooking styles (empty = no strong preference). */
  cuisinePrefs?: string[];
  /** Kitchen comfort level controlling recipe complexity ranking. */
  cookingSkill?: CookingSkill;
  /** How tightly to stick to favorite styles vs mixing in new cuisines. */
  adventurousness?: Adventurousness;
};
export type PlanSummary = {
  totalCents: number;
  retailCents: number;
  savingsCents: number;
  savingsPct: number;
  dealCoveragePct: number;
  staplesCents: number;
  weeklyCents: number;
  macrosPerPersonPerDay: MacroTargets;
  storeIds: string[];
  storeNames: string[];
  travelMiles: number;
  /** Stores on the route whose street location is not confirmed (their miles are not in travelMiles). */
  unlocatedStoreNames?: string[];
  /** Set when the household chose a hard cap: whether the amount due at the register came in at or under it. */
  hardCap?: boolean;
  capMet?: boolean;
  explanation: string;
  tips: string[];
  aiModel: string | null;
};

export const mealPlans = sqliteTable(
  "meal_plans",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    createdBy: text("created_by").notNull(),
    weekStart: integer("week_start").notNull(),
    status: text("status", { enum: ["draft", "active", "completed", "archived"] }).notNull().default("active"),
    constraints: json<PlanConstraints>("constraints").notNull(),
    summary: json<PlanSummary>("summary").notNull(),
    listId: text("list_id"),
    createdAt: now(),
  },
  (t) => [index("plans_household_idx").on(t.householdId, t.createdAt)],
);

export const mealPlanSlots = sqliteTable(
  "meal_plan_slots",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id").notNull().references(() => mealPlans.id, { onDelete: "cascade" }),
    dayIndex: integer("day_index").notNull(),
    mealType: text("meal_type").notNull(),
    recipeId: text("recipe_id").notNull().references(() => recipes.id),
    servings: integer("servings").notNull(),
    costCents: integer("cost_cents").notNull().default(0),
    retailCents: integer("retail_cents").notNull().default(0),
    dealCoveragePct: real("deal_coverage_pct").notNull().default(0),
    macros: json<MacroTargets>("macros"),
    why: text("why"),
  },
  (t) => [index("slots_plan_idx").on(t.planId, t.dayIndex)],
);

/* ------------------------------- shopping lists ----------------------------- */
export const shoppingLists = sqliteTable(
  "shopping_lists",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    planId: text("plan_id"),
    name: text("name").notNull(),
    status: text("status", { enum: ["active", "completed", "archived"] }).notNull().default("active"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: now(),
    updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("lists_household_idx").on(t.householdId, t.status)],
);

export const shoppingListItems = sqliteTable(
  "shopping_list_items",
  {
    id: text("id").primaryKey(),
    listId: text("list_id").notNull().references(() => shoppingLists.id, { onDelete: "cascade" }),
    canonicalId: text("canonical_id"),
    dealId: text("deal_id"),
    storeId: text("store_id"),
    storeName: text("store_name"),
    label: text("label").notNull(),
    detail: text("detail"), // e.g. "2 × 16 oz pkg · BOGO · with card"
    qty: real("qty").notNull().default(1), // packages to buy
    unitLabel: text("unit_label"), // "16 oz pkg"
    estPriceCents: integer("est_price_cents").notNull().default(0),
    retailPriceCents: integer("retail_price_cents").notNull().default(0),
    /** What retailPriceCents is: "store" = the regular price the store printed in this ad; "history" = learned from this store's own past prices; "typical" = estimated from our typical U.S. price. */
    retailBasis: text("retail_basis", { enum: ["store", "history", "typical"] }).notNull().default("typical"),
    category: text("category").notNull().default("Other"),
    aisle: text("aisle").notNull().default("Other"),
    checked: integer("checked", { mode: "boolean" }).notNull().default(false),
    checkedBy: text("checked_by"),
    /** Set by a cart handoff: "kroger" = added to the shopper's Kroger cart (and checked off); "kroger_missing" = not found at Kroger, still to buy. Cleared when the item is toggled by hand. */
    cartStatus: text("cart_status", { enum: ["kroger", "kroger_missing"] }),
    addedBy: text("added_by"),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("list_items_list_idx").on(t.listId)],
);

/* ----------------------------------- trips ---------------------------------- */
export const trips = sqliteTable(
  "trips",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    listId: text("list_id").notNull(),
    planId: text("plan_id"),
    completedBy: text("completed_by").notNull(),
    totalCents: integer("total_cents").notNull(),
    retailCents: integer("retail_cents").notNull(),
    savingsCents: integer("savings_cents").notNull(),
    itemCount: integer("item_count").notNull(),
    mealCount: integer("meal_count").notNull().default(0),
    householdSize: integer("household_size").notNull().default(1),
    storeNames: json<string[]>("store_names").notNull().default(sql`'[]'`),
    shareSlug: text("share_slug").notNull().unique(),
    shareEnabled: integer("share_enabled", { mode: "boolean" }).notNull().default(true),
    /** Set when the totals came from a scanned receipt: totalCents is what was charged, tax included. */
    receiptId: text("receipt_id"),
    taxCents: integer("tax_cents"),
    completedAt: integer("completed_at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("trips_household_idx").on(t.householdId, t.completedAt)],
);

/* --------------------------------- receipts --------------------------------- */
/**
 * A scanned receipt: what it says, line by line. The photo itself is never stored (it is read in memory and dropped).
 * Kept so the household can see and delete its scans; deleting one also removes the prices it added to history.
 */
export type StoredReceiptItem = {
  raw: string; name: string; qty: number; weightLb: number | null; sizeText: string | null;
  priceCents: number; discountCents: number; isFood: boolean;
};

export const receipts = sqliteTable(
  "receipts",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id").notNull().references(() => households.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    /** The shopping list it was lined up against. */
    listId: text("list_id"),
    /** The trip it completed, once applied. */
    tripId: text("trip_id"),
    status: text("status", { enum: ["scanned", "applied"] }).notNull().default("scanned"),
    method: text("method", { enum: ["ai", "ocr", "pdf-text"] }).notNull(),
    storeName: text("store_name"),
    chainSlug: text("chain_slug"),
    chainName: text("chain_name"),
    storeZip: text("store_zip"),
    purchasedAt: integer("purchased_at"),
    subtotalCents: integer("subtotal_cents"),
    taxCents: integer("tax_cents"),
    totalCents: integer("total_cents"),
    printedSavingsCents: integer("printed_savings_cents"),
    items: json<StoredReceiptItem[]>("items").notNull().default(sql`'[]'`),
    parts: integer("parts").notNull().default(1),
    /** Prices this receipt added to price history. */
    pricesRecorded: integer("prices_recorded").notNull().default(0),
    createdAt: now(),
    updatedAt: integer("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("receipts_household_idx").on(t.householdId, t.createdAt)],
);

/* -------------------------------- monetization ------------------------------ */
export const sponsorships = sqliteTable("sponsorships", {
  id: text("id").primaryKey(),
  sponsorName: text("sponsor_name").notNull(),
  brand: text("brand").notNull(),
  canonicalId: text("canonical_id").notNull().references(() => canonicalProducts.id),
  boostWeight: real("boost_weight").notNull().default(0.15), // added to recipe score when product within price parity
  /** Retired and ignored: sponsors now need strict price parity (their own product must be the cheapest offer). */
  maxPricePremiumPct: real("max_price_premium_pct").notNull().default(0.05),
  cpmCents: integer("cpm_cents").notNull().default(0),
  startsAt: integer("starts_at").notNull(),
  endsAt: integer("ends_at").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  impressions: integer("impressions").notNull().default(0),
  createdAt: now(),
});

export const affiliateClicks = sqliteTable(
  "affiliate_clicks",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    listId: text("list_id"),
    provider: text("provider").notNull(), // instacart | walmart | kroger
    estimatedBasketCents: integer("estimated_basket_cents").notNull().default(0),
    estimatedCommissionCents: integer("estimated_commission_cents").notNull().default(0),
    createdAt: now(),
  },
  (t) => [index("aff_user_idx").on(t.userId)],
);

export const integrationTokens = sqliteTable(
  "integration_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // kroger
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token"),
    expiresAt: integer("expires_at").notNull(),
    scope: text("scope"),
    createdAt: now(),
  },
  (t) => [uniqueIndex("integration_user_provider_idx").on(t.userId, t.provider)],
);

/* --------------------------------- operations ------------------------------- */
export const ingestionRuns = sqliteTable(
  "ingestion_runs",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    zip: text("zip").notNull(),
    trigger: text("trigger").notNull(), // cron | manual | lazy | cli
    status: text("status", { enum: ["running", "success", "partial", "failed"] }).notNull(),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at"),
    circularsSeen: integer("circulars_seen").notNull().default(0),
    itemsSeen: integer("items_seen").notNull().default(0),
    dealsUpserted: integer("deals_upserted").notNull().default(0),
    matched: integer("matched").notNull().default(0),
    error: text("error"),
    log: json<string[]>("log").notNull().default(sql`'[]'`),
  },
  (t) => [index("runs_zip_idx").on(t.zip, t.startedAt)],
);

export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id"),
    name: text("name").notNull(),
    props: json<Record<string, unknown>>("props").notNull().default(sql`'{}'`),
    createdAt: now(),
  },
  (t) => [index("events_name_idx").on(t.name, t.createdAt)],
);

export const webhookEvents = sqliteTable("webhook_events", {
  id: text("id").primaryKey(), // provider event id (idempotency)
  provider: text("provider").notNull(),
  type: text("type").notNull(),
  processedAt: integer("processed_at").notNull(),
});

/**
 * Password reset links. Only a SHA-256 of the emailed token is stored, so a database copy cannot be used to take over an account.
 * A token works once and expires an hour after it is issued.
 */
export const passwordResets = sqliteTable(
  "password_resets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    createdAt: now(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId, t.createdAt)],
);

/** Friend referrals ("Give 2 months, get 2 months free Pro"). Separate from household invites. */
export const referrals = sqliteTable(
  "referrals",
  {
    id: text("id").primaryKey(),
    referrerId: text("referrer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    referredUserId: text("referred_user_id").references(() => users.id, { onDelete: "set null" }),
    referredName: text("referred_name").notNull(),
    bonusDays: integer("bonus_days").notNull().default(60),
    rewardMode: text("reward_mode", { enum: ["trial_extended", "stripe_credit", "plan_extended"] })
      .notNull()
      .default("trial_extended"),
    createdAt: now(),
  },
  (t) => [
    uniqueIndex("referrals_referred_idx").on(t.referredUserId),
    index("referrals_referrer_idx").on(t.referrerId, t.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type LoyaltyCard = typeof loyaltyCards.$inferSelect;
export type Store = typeof stores.$inferSelect;
export type Deal = typeof deals.$inferSelect;
export type CanonicalProduct = typeof canonicalProducts.$inferSelect;
export type Recipe = typeof recipes.$inferSelect;
export type RecipeIngredient = typeof recipeIngredients.$inferSelect;
export type MealPlan = typeof mealPlans.$inferSelect;
export type MealPlanSlot = typeof mealPlanSlots.$inferSelect;
export type ShoppingList = typeof shoppingLists.$inferSelect;
export type ShoppingListItem = typeof shoppingListItems.$inferSelect;
export type Trip = typeof trips.$inferSelect;
export type PantryItem = typeof pantryItems.$inferSelect;
export type Household = typeof households.$inferSelect;
export type Sponsorship = typeof sponsorships.$inferSelect;
export type Receipt = typeof receipts.$inferSelect;
export type Referral = typeof referrals.$inferSelect;
