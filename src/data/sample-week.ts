/**
 * Homepage illustration of a Pro week. Every block is labeled as a sample.
 * Meal names come from the recipe library. Store lines reuse the sample Chicago trip
 * from the sample receipt. This is not a live scan and not a customer result.
 */
export const SAMPLE_WEEK = {
  label: "Sample week",
  city: "Chicago",
  zip: "60614",
  household: "family of 4",
  note: "Sample only. Your plan uses this week's ads near your ZIP, your household, and your budget.",
  days: [
    { day: "Monday", breakfast: "Berry Overnight Oats", lunch: "Turkey & Bean Chili", dinner: "Homestyle Chicken Noodle Soup" },
    { day: "Tuesday", breakfast: "Veggie Egg Scramble with Toast", lunch: "Homestyle Chicken Noodle Soup", dinner: "Sloppy Joes with Carrot Sticks" },
    { day: "Wednesday", breakfast: "Greek Yogurt Parfait", lunch: "Sloppy Joes with Carrot Sticks", dinner: "Sheet-Pan Honey Soy Chicken & Broccoli Bowls" },
    { day: "Thursday", breakfast: "Berry Overnight Oats", lunch: "Sweet Potato & Black Bean Bowls", dinner: "Classic Meat Lasagna" },
    { day: "Friday", breakfast: "Banana Oat Pancakes", lunch: "Classic Meat Lasagna", dinner: "Sausage, Peppers & Onions over Pasta" },
    { day: "Saturday", breakfast: "Avocado Toast with Fried Eggs", lunch: "Black Bean & Corn Quesadillas", dinner: "Whole Roast Chicken with Root Vegetables" },
    { day: "Sunday", breakfast: "Veggie Egg Scramble with Toast", lunch: "Rotisserie Chicken Salad Wraps", dinner: "Turkey & Bean Chili" },
  ],
  stores: [
    {
      name: "Jewel-Osco",
      aisles: [
        { aisle: "Meat & Seafood", items: ["Chicken thighs 5 lb", "Ground turkey 1 lb"] },
        { aisle: "Dairy", items: ["Greek yogurt 32 oz"] },
      ],
    },
    {
      name: "ALDI",
      aisles: [
        { aisle: "Dairy", items: ["Eggs 18 ct"] },
        { aisle: "Produce", items: ["Broccoli crowns 2 lb"] },
        { aisle: "Pantry", items: ["Brown rice 2 lb"] },
      ],
    },
  ],
} as const;
