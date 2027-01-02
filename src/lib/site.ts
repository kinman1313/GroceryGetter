/** Shared public-site facts. Keep marketing copy honest against pricing, terms, and the planner. */

export const SITE_NAME = "GroceryGetter";
export const SITE_TITLE = "GroceryGetter: Budget Meal Plans From Local Grocery Sales";
export const SITE_DESCRIPTION =
  "See this week's grocery deals near your US ZIP, then turn them into a 7-day meal plan and aisle-by-aisle shopping list. Deals and a shared list are free; meal plans are Pro.";

/** Calendar year in UTC so every footer matches, including around New Year's in US time zones. */
export const COPYRIGHT_YEAR = new Date().getUTCFullYear();

export const SETUP_TIME_CLAIM = "about two minutes";

/** Outcome-focused guest CTA used on the homepage ZIP form and marketing header. */
export const HERO_CTA = "Show deals near me";

export const MEAL_CATEGORIES = [
  { slug: "breakfast", mealType: "breakfast" as const, label: "Breakfasts", title: "Budget Breakfast Recipes" },
  { slug: "lunch", mealType: "lunch" as const, label: "Lunches", title: "Budget Lunch Recipes" },
  { slug: "dinner", mealType: "dinner" as const, label: "Dinners", title: "Budget Dinner Recipes" },
  { slug: "snack", mealType: "snack" as const, label: "Snacks", title: "Budget Snack Recipes" },
] as const;

export const DIET_CATEGORIES = [
  { slug: "vegetarian", tag: "vegetarian", label: "Vegetarian" },
  { slug: "vegan", tag: "vegan", label: "Vegan" },
  { slug: "high-protein", tag: "high_protein", label: "High protein" },
  { slug: "gluten-free", tag: "gluten_free", label: "Gluten-free" },
  { slug: "dairy-free", tag: "dairy_free", label: "Dairy-free" },
  { slug: "kid-friendly", tag: "kid_friendly", label: "Kid-friendly" },
] as const;

export const FEATURED_RECIPE_IDS = [
  "overnight_oats",
  "veggie_scramble",
  "chicken_noodle_soup",
  "sloppy_joes",
  "classic_lasagna",
  "sheet_pan_sesame_chicken_broccoli",
] as const;
