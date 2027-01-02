/**
 * Stock photos of meals the planner actually cooks. These are illustrative dish photos,
 * not customer pictures and not photos of a specific shopper's plate.
 */
export type FoodPhoto = {
  src: string;
  alt: string;
  width: number;
  height: number;
  credit: string;
  license: string;
  sourceUrl: string;
};

const W = 800;
const H = 600;

export const FOOD_PHOTOS = {
  overnight_oats: {
    src: "/food/overnight-oats.webp",
    alt: "Stock photo of overnight oats topped with blueberries",
    width: W,
    height: H,
    credit: "Daniel Torobekov",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/13689794/",
  },
  veggie_scramble: {
    src: "/food/veggie-scramble.webp",
    alt: "Stock photo of scrambled eggs with toast",
    width: W,
    height: H,
    credit: "Helen Brudna",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/healthy-breakfast-with-scrambled-eggs-and-toast-32695307/",
  },
  chicken_noodle_soup: {
    src: "/food/chicken-noodle-soup.webp",
    alt: "Stock photo of chicken noodle soup in a bowl",
    width: W,
    height: H,
    credit: "Jana Ohajdova",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/chicken-noodle-soup-10172749/",
  },
  sloppy_joes: {
    src: "/food/sloppy-joes.webp",
    alt: "Stock photo of a sloppy joe sandwich",
    width: W,
    height: H,
    credit: "Yash Maramangallam",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/6358875/",
  },
  classic_lasagna: {
    src: "/food/lasagna.webp",
    alt: "Stock photo of a slice of homemade lasagna",
    width: W,
    height: H,
    credit: "Nano Erdozain",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/delicious-homemade-lasagna-with-fresh-vegetables-29535637/",
  },
  sheet_pan_sesame_chicken_broccoli: {
    src: "/food/chicken-broccoli-bowls.webp",
    alt: "Stock photo of a chicken, broccoli, and rice bowl",
    width: W,
    height: H,
    credit: "Piotr Arnoldes",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/rice-with-broccoli-and-meat-on-white-ceramic-plate-7111533/",
  },
  sausage_peppers_pasta: {
    src: "/food/sausage-pasta.webp",
    alt: "Stock photo of fusilli pasta with sausage",
    width: W,
    height: H,
    credit: "Marlein Topciu",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/fusili-with-sausage-16010637/",
  },
  roast_chicken_dinner: {
    src: "/food/roast-chicken.webp",
    alt: "Stock photo of a whole roast chicken in a skillet",
    width: W,
    height: H,
    credit: "Claudio Schwarz",
    license: "Unsplash License",
    sourceUrl: "https://unsplash.com/photos/8b74394b95c6",
  },
  turkey_chili: {
    src: "/food/turkey-chili.webp",
    alt: "Stock photo of chili con carne with tortilla chips",
    width: W,
    height: H,
    credit: "Nadin Sh",
    license: "Pexels License",
    sourceUrl: "https://www.pexels.com/photo/14866629/",
  },
} as const satisfies Record<string, FoodPhoto>;

export type FoodPhotoId = keyof typeof FOOD_PHOTOS;

/** Sample-week dinner names mapped to the matching library recipe photo. */
export const SAMPLE_DINNER_PHOTOS: Record<string, FoodPhotoId> = {
  "Homestyle Chicken Noodle Soup": "chicken_noodle_soup",
  "Sloppy Joes with Carrot Sticks": "sloppy_joes",
  "Sheet-Pan Honey Soy Chicken & Broccoli Bowls": "sheet_pan_sesame_chicken_broccoli",
  "Classic Meat Lasagna": "classic_lasagna",
  "Sausage, Peppers & Onions over Pasta": "sausage_peppers_pasta",
  "Whole Roast Chicken with Root Vegetables": "roast_chicken_dinner",
  "Turkey & Bean Chili": "turkey_chili",
};

export function foodPhotoForRecipe(id: string): FoodPhoto | null {
  return id in FOOD_PHOTOS ? FOOD_PHOTOS[id as FoodPhotoId] : null;
}

export const FOOD_PHOTO_CREDITS = Object.values(FOOD_PHOTOS);
