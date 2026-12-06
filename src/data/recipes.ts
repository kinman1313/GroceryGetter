/**
 * Recipe library. Ingredient quantities are in the canonical product's base unit
 * (oz for weight, floz for liquids, ct for count items) for the full recipe at `servings`.
 * Diet / allergen tags are derived automatically from ingredients in `deriveRecipeTags`.
 */
export type RecipeIngredientSpec = { id: string; qty: number; optional?: boolean; note?: string };
export type RecipeSpec = {
  id: string;
  name: string;
  description: string;
  cuisine: string;
  mealType: "breakfast" | "lunch" | "dinner" | "snack";
  servings: number;
  prepMinutes: number;
  cookMinutes: number;
  emoji: string;
  tags: string[]; // editorial tags: kid_friendly, comfort, meal_prep, one_pan, slow_cooker, grill
  instructions: string[];
  ingredients: RecipeIngredientSpec[];
};

const r = (
  id: string, name: string, emoji: string, cuisine: string, mealType: RecipeSpec["mealType"], prep: number, cook: number,
  description: string, tags: string[], ingredients: RecipeIngredientSpec[], instructions: string[], servings = 4,
): RecipeSpec => ({ id, name, emoji, cuisine, mealType, prepMinutes: prep, cookMinutes: cook, description, tags, ingredients, instructions, servings });

const i = (id: string, qty: number, optional = false, note?: string): RecipeIngredientSpec => ({ id, qty, optional, note });

export const RECIPES: RecipeSpec[] = [
  /* ------------------------------- Breakfast ------------------------------ */
  r("overnight_oats", "Berry Overnight Oats", "🫐", "American", "breakfast", 10, 0, "Oats soaked in yogurt and milk with fresh berries. Zero cooking, high fiber.", ["meal_prep", "kid_friendly"],
    [i("oats", 8), i("greek_yogurt", 12), i("milk", 16), i("berries", 8), i("honey", 1.5), i("spices", 0.05, true, "cinnamon")],
    ["Stir oats, yogurt, milk, honey and cinnamon in a container.", "Divide into 4 jars, top with berries.", "Refrigerate overnight (or at least 4 hours)."]),
  r("veggie_scramble", "Veggie Egg Scramble with Toast", "🍳", "American", "breakfast", 10, 10, "Fluffy eggs scrambled with peppers, spinach and cheese, served on whole-wheat toast.", ["quick"],
    [i("eggs", 8), i("bell_peppers", 1), i("spinach", 3), i("shredded_cheese", 3), i("bread", 5.3), i("butter", 1), i("spices", 0.05)],
    ["Dice pepper and sauté in butter 3 minutes.", "Add spinach until wilted, pour in beaten eggs, scramble gently.", "Fold in cheese, season, serve on toast."]),
  r("greek_yogurt_parfait", "Greek Yogurt Parfait", "🥣", "American", "breakfast", 5, 0, "Protein-packed yogurt layered with granola-style oats, fruit and honey.", ["quick", "kid_friendly", "meal_prep"],
    [i("greek_yogurt", 24), i("berries", 8), i("cereal", 4, false, "granola or crunchy cereal"), i("honey", 1)],
    ["Layer yogurt, fruit and cereal in cups.", "Drizzle honey on top."]),
  r("banana_pancakes", "Banana Oat Pancakes", "🥞", "American", "breakfast", 10, 15, "Blender pancakes made from oats, banana and eggs. No refined flour.", ["kid_friendly"],
    [i("oats", 6), i("bananas", 12), i("eggs", 4), i("milk", 8), i("butter", 1), i("honey", 1.5, true), i("spices", 0.05, true, "baking powder, cinnamon")],
    ["Blend oats into flour, add banana, eggs, milk, baking powder and cinnamon; blend smooth.", "Cook ¼-cup pancakes in buttered skillet 2–3 min per side.", "Serve with honey or sliced banana."]),
  r("breakfast_burritos", "Freezer Breakfast Burritos", "🌯", "Mexican", "breakfast", 15, 20, "Eggs, sausage, potatoes and cheese wrapped in tortillas. Make a batch and freeze.", ["meal_prep", "kid_friendly"],
    [i("eggs", 8), i("sausage", 8), i("potatoes", 12), i("shredded_cheese", 4), i("tortillas", 8), i("salsa", 6), i("cooking_oil", 1)],
    ["Dice and pan-fry potatoes in oil until crisp; brown sausage.", "Scramble eggs, combine everything with cheese.", "Fill tortillas, roll tight, serve with salsa (or wrap and freeze)."], 8),
  r("avocado_toast_eggs", "Avocado Toast with Fried Eggs", "🥑", "American", "breakfast", 5, 8, "Crispy toast, smashed avocado, lemon and a runny egg.", ["quick"],
    [i("bread", 5.3), i("avocados", 2), i("eggs", 4), i("lemons_limes", 1), i("spices", 0.05, false, "red pepper flakes, salt"), i("butter", 0.5)],
    ["Toast bread; mash avocado with lemon, salt and pepper flakes.", "Fry eggs in butter to taste.", "Spread avocado on toast, top with egg."]),
  r("cottage_cheese_bowl", "Savory Cottage Cheese Bowl", "🥒", "Mediterranean", "breakfast", 5, 0, "Cottage cheese with cucumber, tomato, olive oil and everything seasoning. 25 g protein.", ["quick", "meal_prep"],
    [i("cottage_cheese", 24), i("cucumbers", 1), i("tomatoes", 8), i("olive_oil", 1), i("spices", 0.05, false, "everything bagel seasoning")],
    ["Dice cucumber and tomato.", "Top cottage cheese with vegetables, drizzle oil, sprinkle seasoning."]),
  r("egg_muffins", "Spinach & Cheddar Egg Muffins", "🧁", "American", "breakfast", 10, 22, "Baked egg cups you can grab all week.", ["meal_prep", "kid_friendly"],
    [i("eggs", 12), i("spinach", 4), i("cheddar", 4), i("bell_peppers", 1), i("milk", 4), i("cooking_oil", 0.5), i("spices", 0.05)],
    ["Heat oven to 350°F; oil a 12-cup muffin tin.", "Whisk eggs with milk, salt and pepper; stir in chopped spinach, pepper and cheese.", "Fill cups ¾ full, bake 20–22 minutes until set."], 6),
  r("peanut_butter_banana_oatmeal", "Peanut Butter Banana Oatmeal", "🥜", "American", "breakfast", 5, 8, "Stovetop oats finished with peanut butter and banana.", ["quick", "kid_friendly"],
    [i("oats", 6), i("milk", 16), i("peanut_butter", 3), i("bananas", 8), i("honey", 1, true), i("spices", 0.03, true, "cinnamon")],
    ["Simmer oats in milk and 2 cups water 5–7 minutes.", "Stir in peanut butter, top with sliced banana and honey."]),
  r("smoothie_bowls", "Frozen Fruit Protein Smoothies", "🥤", "American", "breakfast", 5, 0, "Frozen fruit blended with Greek yogurt and milk.", ["quick", "kid_friendly"],
    [i("frozen_fruit", 16), i("greek_yogurt", 12), i("milk", 16), i("bananas", 8), i("honey", 1, true)],
    ["Blend everything until smooth.", "Add milk to thin if needed."]),
  r("breakfast_sandwiches", "Egg & Cheese Breakfast Sandwiches", "🥪", "American", "breakfast", 5, 12, "Diner-style sandwiches on English muffins; wrap extras for the freezer.", ["meal_prep", "kid_friendly"],
    [i("eggs", 6), i("bagels_muffins", 6), i("cheddar", 4), i("deli_ham", 6, true), i("butter", 1)],
    ["Toast muffins; fry eggs in buttered pan, folding each into a square.", "Stack egg, cheese and ham on muffins."], 6),
  r("tofu_scramble", "Southwest Tofu Scramble", "🌶️", "Mexican", "breakfast", 10, 12, "Crumbled tofu with peppers, onions, turmeric and salsa. Fully plant-based.", ["quick"],
    [i("tofu", 28), i("bell_peppers", 1), i("onions", 4), i("spinach", 3), i("salsa", 6), i("olive_oil", 1), i("spices", 0.05, false, "turmeric, cumin"), i("tortillas", 4, true)],
    ["Sauté onion and pepper in oil 4 minutes.", "Crumble in tofu with turmeric and cumin; cook 6 minutes.", "Fold in spinach and salsa; serve with tortillas."]),

  /* --------------------------------- Lunch -------------------------------- */
  r("chicken_salad_wraps", "Rotisserie Chicken Salad Wraps", "🌯", "American", "lunch", 15, 0, "Shredded rotisserie chicken, Greek yogurt dressing, grapes and celery in tortillas.", ["meal_prep", "quick"],
    [i("rotisserie_chicken", 1), i("greek_yogurt", 6), i("celery", 0.3), i("grapes", 6), i("tortillas", 4), i("lettuce", 0.5), i("condiments", 1, false, "mustard"), i("spices", 0.03)],
    ["Shred chicken; mix with yogurt, mustard, chopped celery and halved grapes.", "Season; wrap in tortillas with lettuce."]),
  r("tuna_melts", "Tuna Melts", "🐟", "American", "lunch", 10, 8, "Classic open-face tuna melts with cheddar.", ["quick", "kid_friendly"],
    [i("canned_tuna", 3), i("condiments", 2, false, "mayo"), i("celery", 0.25), i("bread", 5.3), i("cheddar", 4), i("onions", 1, true)],
    ["Mix tuna, mayo, diced celery and onion.", "Pile onto bread, top with cheese, broil 3–4 minutes."]),
  r("black_bean_quesadillas", "Black Bean & Corn Quesadillas", "🧀", "Mexican", "lunch", 10, 12, "Crispy quesadillas stuffed with beans, corn and cheese; served with salsa.", ["kid_friendly", "quick"],
    [i("canned_beans", 15), i("frozen_vegetables", 6, false, "corn"), i("shredded_cheese", 8), i("tortillas", 8), i("salsa", 8), i("cooking_oil", 1), i("spices", 0.05, false, "cumin, chili powder")],
    ["Mash half the beans with cumin and chili powder; stir in whole beans and corn.", "Fill tortillas with bean mix and cheese, fold.", "Pan-fry in a little oil 2–3 minutes per side; serve with salsa."]),
  r("turkey_club_sandwiches", "Turkey Club Sandwiches", "🥪", "American", "lunch", 10, 8, "Deli turkey, bacon, lettuce and tomato stacked on toast.", ["quick"],
    [i("deli_turkey", 12), i("bacon", 8), i("bread", 8), i("lettuce", 0.5), i("tomatoes", 8), i("condiments", 2, false, "mayo")],
    ["Cook bacon until crisp; toast bread.", "Layer turkey, bacon, lettuce and tomato with mayo."]),
  r("greek_chicken_bowls", "Greek Chicken Grain Bowls", "🥙", "Mediterranean", "lunch", 15, 20, "Lemon-oregano chicken over quinoa with cucumber, tomato, feta and tzatziki-style yogurt.", ["meal_prep"],
    [i("chicken_breast", 24), i("brown_rice_quinoa", 8), i("cucumbers", 1), i("tomatoes", 10), i("feta", 4), i("greek_yogurt", 8), i("lemons_limes", 2), i("olive_oil", 2), i("spices", 0.05, false, "oregano, garlic powder"), i("pickles_olives", 3, true, "kalamata olives")],
    ["Cook quinoa. Toss chicken with oil, lemon, oregano; grill or pan-sear 6 min per side, slice.", "Mix yogurt with lemon and garlic powder.", "Assemble bowls with quinoa, chicken, vegetables, feta, olives and yogurt sauce."]),
  r("lentil_soup", "Hearty Lentil Soup", "🍲", "Mediterranean", "lunch", 10, 40, "Lentils simmered with carrots, celery, tomatoes and cumin. Freezes beautifully.", ["meal_prep", "comfort"],
    [i("dry_beans_lentils", 12), i("carrots", 8), i("celery", 0.4), i("onions", 6), i("garlic", 1), i("canned_tomatoes", 14.5), i("chicken_broth", 48, false, "vegetable broth for vegan"), i("olive_oil", 1.5), i("spices", 0.05, false, "cumin, bay leaf"), i("spinach", 3, true)],
    ["Sauté onion, carrot, celery and garlic in oil 6 minutes.", "Add lentils, tomatoes, broth and spices; simmer 30 minutes.", "Stir in spinach; season to taste."], 6),
  r("chicken_caesar_salad", "Chicken Caesar Salad", "🥗", "American", "lunch", 10, 15, "Crisp romaine, grilled chicken, parmesan and croutons made from leftover bread.", ["quick"],
    [i("chicken_breast", 20), i("lettuce", 2), i("parmesan", 2), i("vinegar_dressing", 4, false, "Caesar dressing"), i("bread", 4), i("olive_oil", 1), i("lemons_limes", 1)],
    ["Cube bread, toss with oil, toast 10 minutes for croutons.", "Season and pan-sear chicken; slice.", "Toss romaine with dressing, lemon, parmesan, chicken and croutons."]),
  r("chickpea_salad_sandwiches", "Smashed Chickpea Salad Sandwiches", "🥙", "Mediterranean", "lunch", 10, 0, "A tuna-salad texture from chickpeas, celery, lemon and mayo.", ["quick", "meal_prep"],
    [i("canned_beans", 30, false, "chickpeas"), i("condiments", 2, false, "mayo + mustard"), i("celery", 0.3), i("onions", 1), i("lemons_limes", 1), i("bread", 8), i("lettuce", 0.3), i("spices", 0.03)],
    ["Drain and smash chickpeas with a fork.", "Mix with mayo, mustard, lemon, celery and onion; season.", "Serve on bread with lettuce."]),
  r("ham_cheese_pinwheels", "Ham & Cheese Pinwheels with Veggies", "🍥", "American", "lunch", 10, 0, "Kid-approved rolled tortillas with carrots and cucumber on the side.", ["kid_friendly", "quick", "meal_prep"],
    [i("tortillas", 4), i("deli_ham", 8), i("cream_cheese", 4), i("cheddar", 4), i("spinach", 2), i("carrots", 8), i("cucumbers", 1)],
    ["Spread cream cheese on tortillas; layer ham, cheese and spinach.", "Roll tightly and slice; serve with carrot and cucumber sticks."]),
  r("asian_chicken_lettuce_wraps", "Ginger Chicken Lettuce Wraps", "🥬", "Asian", "lunch", 10, 12, "Ground chicken stir-fried with ginger, garlic and soy, scooped into lettuce leaves.", ["quick"],
    [i("ground_chicken", 16), i("lettuce", 1), i("soy_sauce", 2), i("ginger", 1), i("garlic", 1), i("green_onions", 1), i("carrots", 4), i("cooking_oil", 1), i("rice", 6, true)],
    ["Brown chicken in oil; add grated ginger, garlic and shredded carrot.", "Stir in soy sauce and scallions.", "Spoon into lettuce cups; serve with rice if desired."]),
  r("caprese_pasta_salad", "Caprese Pasta Salad", "🍅", "Italian", "lunch", 15, 12, "Pasta tossed with tomatoes, mozzarella, basil and balsamic. Great cold.", ["meal_prep", "kid_friendly"],
    [i("pasta", 12), i("tomatoes", 12), i("mozzarella", 8), i("fresh_herbs", 1, false, "basil"), i("olive_oil", 2), i("vinegar_dressing", 1.5, false, "balsamic"), i("spices", 0.03)],
    ["Cook pasta, cool under cold water.", "Toss with halved tomatoes, cubed mozzarella, torn basil, oil, balsamic, salt and pepper."]),
  r("loaded_baked_potatoes", "Loaded Broccoli Cheddar Potatoes", "🥔", "American", "lunch", 5, 50, "Baked potatoes stuffed with broccoli, cheddar and Greek yogurt.", ["kid_friendly", "comfort"],
    [i("potatoes", 48), i("broccoli", 12), i("cheddar", 6), i("greek_yogurt", 6), i("butter", 1), i("green_onions", 1, true), i("bacon", 4, true)],
    ["Bake potatoes at 400°F for 50 minutes (or microwave 10).", "Steam broccoli; split potatoes and fill with butter, broccoli, cheese and yogurt."]),
  r("pb_banana_sandwiches", "Peanut Butter Banana Sandwiches & Fruit", "🍌", "American", "lunch", 5, 0, "The $1 lunch: PB&banana on whole wheat with an apple.", ["kid_friendly", "quick"],
    [i("bread", 8), i("peanut_butter", 6), i("bananas", 12), i("apples", 24), i("honey", 1, true)],
    ["Spread peanut butter, add banana slices and a drizzle of honey.", "Serve with apple slices."]),
  r("shrimp_tacos", "Shrimp Tacos with Cabbage Slaw", "🌮", "Mexican", "lunch", 15, 8, "Chili-lime shrimp, crunchy slaw and crema on warm tortillas.", ["quick"],
    [i("shrimp", 16), i("tortillas", 8), i("cabbage", 10), i("sour_cream", 4), i("lemons_limes", 2), i("fresh_herbs", 1, false, "cilantro"), i("spices", 0.05, false, "chili powder, cumin"), i("cooking_oil", 1), i("avocados", 1, true)],
    ["Toss shrimp with spices; sear 2 minutes per side.", "Mix sliced cabbage with lime, cilantro and a little sour cream.", "Fill warm tortillas with slaw and shrimp."]),
  r("minestrone", "Big-Batch Minestrone", "🍝", "Italian", "lunch", 15, 35, "Vegetable and bean soup with pasta — a whole week of lunches.", ["meal_prep", "comfort"],
    [i("canned_beans", 30), i("canned_tomatoes", 29), i("pasta", 6), i("carrots", 8), i("celery", 0.4), i("onions", 6), i("zucchini", 12), i("garlic", 1), i("chicken_broth", 48, false, "vegetable broth for vegan"), i("olive_oil", 1.5), i("spices", 0.05, false, "Italian seasoning"), i("parmesan", 2, true)],
    ["Sauté onion, carrot, celery, garlic in oil.", "Add tomatoes, broth, seasoning; simmer 15 min. Add zucchini, beans, pasta; cook 10 min more.", "Top with parmesan."], 6),

  /* -------------------------------- Dinner -------------------------------- */
  r("sheet_pan_chicken_veg", "Sheet-Pan Chicken Thighs & Vegetables", "🍗", "American", "dinner", 10, 35, "Crispy thighs roasted with potatoes, broccoli and carrots on one pan.", ["one_pan", "kid_friendly"],
    [i("chicken_thighs", 32), i("potatoes", 24), i("broccoli", 12), i("carrots", 8), i("olive_oil", 2), i("garlic", 1), i("lemons_limes", 1), i("spices", 0.05, false, "paprika, thyme")],
    ["Heat oven to 425°F. Toss everything with oil, garlic and spices.", "Roast 30–35 minutes, turning vegetables once.", "Finish with lemon."]),
  r("turkey_chili", "Turkey & Bean Chili", "🌶️", "American", "dinner", 10, 40, "Lean ground turkey, two kinds of beans, tomatoes and warm spices.", ["meal_prep", "comfort", "kid_friendly"],
    [i("ground_turkey", 16), i("canned_beans", 30), i("canned_tomatoes", 29), i("onions", 6), i("bell_peppers", 1), i("garlic", 1), i("spices", 0.08, false, "chili powder, cumin"), i("cooking_oil", 1), i("shredded_cheese", 3, true), i("sour_cream", 3, true)],
    ["Brown turkey with onion, pepper and garlic.", "Add spices, tomatoes, beans; simmer 30 minutes.", "Serve with cheese and sour cream."], 6),
  r("beef_tacos", "Weeknight Beef Tacos", "🌮", "Mexican", "dinner", 10, 15, "Seasoned ground beef, lettuce, tomato and cheese in warm tortillas.", ["kid_friendly", "quick"],
    [i("ground_beef", 16), i("tortillas", 10), i("shredded_cheese", 6), i("lettuce", 0.5), i("tomatoes", 8), i("salsa", 6), i("spices", 0.08, false, "taco seasoning"), i("onions", 3), i("sour_cream", 3, true)],
    ["Brown beef with onion; add taco seasoning and ½ cup water, simmer 5 min.", "Warm tortillas and build tacos."]),
  r("salmon_rice_bowls", "Honey-Soy Salmon Rice Bowls", "🍣", "Asian", "dinner", 10, 20, "Glazed salmon over rice with steamed broccoli and cucumber.", ["quick"],
    [i("salmon", 20), i("rice", 10), i("broccoli", 12), i("cucumbers", 1), i("soy_sauce", 2), i("honey", 1.5), i("garlic", 1), i("ginger", 0.5), i("green_onions", 1, true)],
    ["Cook rice. Whisk soy, honey, garlic and ginger.", "Roast salmon at 425°F for 12 min, brushing with glaze; steam broccoli.", "Serve over rice with cucumber."]),
  r("pasta_marinara_meatballs", "Spaghetti & Turkey Meatballs", "🍝", "Italian", "dinner", 20, 25, "Oven-baked turkey meatballs in marinara over spaghetti.", ["kid_friendly", "comfort"],
    [i("ground_turkey", 16), i("pasta", 16), i("pasta_sauce", 24), i("eggs", 1), i("bread", 2, false, "for crumbs"), i("parmesan", 2), i("garlic", 1), i("onions", 2), i("spices", 0.05, false, "Italian seasoning")],
    ["Mix turkey, egg, bread crumbs, parmesan, garlic, onion and seasoning; form 16 meatballs.", "Bake at 400°F for 18 minutes; simmer in sauce 5 minutes.", "Serve over spaghetti."]),
  r("stir_fry_chicken", "Chicken & Vegetable Stir-Fry", "🥡", "Asian", "dinner", 15, 12, "Chicken breast, crisp vegetables and a garlic-ginger soy sauce over rice.", ["quick"],
    [i("chicken_breast", 20), i("rice", 10), i("broccoli", 8), i("bell_peppers", 2), i("carrots", 6), i("soy_sauce", 3), i("garlic", 1), i("ginger", 0.5), i("cooking_oil", 2), i("honey", 0.5), i("spices", 0.02, true, "cornstarch")],
    ["Cook rice. Slice chicken thin; stir-fry in hot oil 4 min, remove.", "Stir-fry vegetables 4 min; add chicken, soy, honey, garlic, ginger; toss 1 min.", "Serve over rice."]),
  r("pork_chops_apples", "Pan-Seared Pork Chops with Apples & Sweet Potatoes", "🍎", "American", "dinner", 10, 30, "Seared chops with sautéed apples and roasted sweet potato wedges.", ["one_pan"],
    [i("pork_chops", 32), i("apples", 16), i("sweet_potatoes", 32), i("onions", 4), i("butter", 1.5), i("olive_oil", 1.5), i("spices", 0.05, false, "thyme, sage")],
    ["Roast sweet potato wedges in oil at 425°F for 25 minutes.", "Sear seasoned chops 4–5 min per side; rest.", "Sauté apple and onion in butter in the same pan 6 min; serve over chops."]),
  r("slow_cooker_pulled_pork", "Slow Cooker Pulled Pork Sandwiches", "🥪", "American", "dinner", 10, 480, "Pork shoulder cooked low and slow, shredded with BBQ sauce on buns with slaw.", ["slow_cooker", "meal_prep", "kid_friendly"],
    [i("pork_shoulder", 64), i("bbq_sauce", 12), i("buns", 8), i("onions", 6), i("salad_kit", 1, false, "coleslaw mix"), i("condiments", 2, false, "mayo for slaw"), i("spices", 0.08, false, "dry rub")],
    ["Rub pork with spices; place over sliced onion in slow cooker with ½ cup water; cook on low 8 hours.", "Shred, toss with BBQ sauce.", "Serve on buns with slaw (coleslaw mix + mayo)."], 8),
  r("baked_ziti", "Baked Ziti with Sausage", "🧀", "Italian", "dinner", 15, 35, "Cheesy baked pasta with Italian sausage and marinara.", ["comfort", "kid_friendly", "meal_prep"],
    [i("pasta", 16), i("sausage", 16), i("pasta_sauce", 24), i("mozzarella", 8), i("cottage_cheese", 16, false, "or ricotta"), i("parmesan", 2), i("eggs", 1), i("spinach", 3, true)],
    ["Cook pasta; brown sausage.", "Mix cottage cheese with egg and parmesan. Layer pasta, sauce, sausage, cheese mixture and mozzarella in a 9×13 dish.", "Bake at 375°F for 30 minutes."], 6),
  r("fish_tacos_baked", "Baked Fish Tacos", "🐟", "Mexican", "dinner", 15, 15, "Spice-rubbed white fish baked and served with avocado and slaw.", ["quick"],
    [i("tilapia", 20), i("tortillas", 8), i("cabbage", 10), i("avocados", 2), i("lemons_limes", 2), i("sour_cream", 4), i("fresh_herbs", 1, false, "cilantro"), i("spices", 0.05, false, "chili powder, cumin"), i("olive_oil", 1)],
    ["Rub fish with oil and spices; bake at 400°F 12 minutes, flake.", "Toss cabbage with lime and cilantro.", "Serve in tortillas with avocado and lime crema."]),
  r("veggie_fried_rice", "Egg & Vegetable Fried Rice", "🍚", "Asian", "dinner", 10, 15, "Day-old rice fried with eggs, frozen vegetables and soy sauce.", ["quick", "kid_friendly"],
    [i("rice", 12), i("eggs", 4), i("frozen_vegetables", 12, false, "peas & carrots"), i("soy_sauce", 3), i("green_onions", 1), i("garlic", 1), i("cooking_oil", 2), i("ginger", 0.5, true)],
    ["Cook rice ahead and chill.", "Scramble eggs in oil, remove. Fry garlic, ginger and vegetables; add rice and soy, toss on high heat 4 min.", "Fold in eggs and scallions."]),
  r("beef_stew", "Classic Beef Stew", "🥘", "American", "dinner", 20, 120, "Tender beef, potatoes and carrots in a rich broth.", ["comfort", "meal_prep"],
    [i("beef_stew_meat", 24), i("potatoes", 24), i("carrots", 12), i("onions", 6), i("celery", 0.4), i("garlic", 1), i("chicken_broth", 32, false, "beef broth"), i("canned_tomatoes", 6, false, "tomato paste"), i("flour", 1), i("cooking_oil", 2), i("spices", 0.05, false, "thyme, bay")],
    ["Toss beef in flour; brown in oil. Remove and sauté onion, celery, garlic.", "Add beef, broth, tomato paste and herbs; simmer covered 1 hour.", "Add potatoes and carrots; simmer 45 minutes more."], 6),
  r("chicken_fajitas", "Sheet-Pan Chicken Fajitas", "🫑", "Mexican", "dinner", 10, 20, "Chicken strips, peppers and onions roasted with fajita spice.", ["one_pan", "kid_friendly", "quick"],
    [i("chicken_breast", 24), i("bell_peppers", 3), i("onions", 8), i("tortillas", 8), i("spices", 0.08, false, "fajita seasoning"), i("cooking_oil", 2), i("lemons_limes", 2), i("sour_cream", 3, true), i("shredded_cheese", 3, true)],
    ["Slice chicken, peppers and onion; toss with oil and seasoning.", "Roast at 450°F for 18 minutes.", "Squeeze lime over; serve with warm tortillas."]),
  r("shrimp_scampi", "Shrimp Scampi Linguine", "🍤", "Italian", "dinner", 10, 15, "Garlic butter shrimp with lemon over pasta.", ["quick"],
    [i("shrimp", 16), i("pasta", 12), i("butter", 3), i("garlic", 2), i("lemons_limes", 2), i("olive_oil", 1), i("fresh_herbs", 1, false, "parsley"), i("spices", 0.03, false, "red pepper flakes"), i("parmesan", 1, true)],
    ["Cook pasta, reserve ½ cup water.", "Sauté garlic in butter and oil; add shrimp 2 min per side.", "Toss with pasta, lemon, parsley and pasta water."]),
  r("black_bean_sweet_potato_bowls", "Sweet Potato & Black Bean Bowls", "🍠", "Mexican", "dinner", 10, 30, "Roasted sweet potatoes, black beans, rice, salsa and avocado.", ["meal_prep"],
    [i("sweet_potatoes", 32), i("canned_beans", 30), i("rice", 8), i("salsa", 8), i("avocados", 2), i("lemons_limes", 1), i("olive_oil", 1.5), i("spices", 0.05, false, "cumin, chili powder"), i("fresh_herbs", 1, true, "cilantro"), i("shredded_cheese", 3, true)],
    ["Roast cubed sweet potatoes with oil and spices at 425°F 25 min.", "Warm beans; cook rice.", "Assemble bowls with salsa, avocado and lime."]),
  r("chicken_parm_baked", "Baked Chicken Parmesan", "🍗", "Italian", "dinner", 15, 25, "Crispy baked chicken cutlets with marinara and melted mozzarella over pasta.", ["kid_friendly", "comfort"],
    [i("chicken_breast", 24), i("pasta", 12), i("pasta_sauce", 24), i("mozzarella", 6), i("parmesan", 2), i("eggs", 2), i("bread", 4, false, "for crumbs"), i("spices", 0.05, false, "Italian seasoning"), i("olive_oil", 1)],
    ["Pound chicken thin; dip in egg, then crumbs mixed with parmesan and seasoning.", "Bake on oiled sheet at 425°F 18 min; top with sauce and mozzarella, bake 5 more.", "Serve over pasta with extra sauce."]),
  r("pork_stir_fry_noodles", "Garlic Pork & Cabbage Noodles", "🍜", "Asian", "dinner", 10, 15, "Ground pork, cabbage and noodles in a sweet-savory sauce.", ["quick"],
    [i("ground_pork", 16), i("pasta", 12, false, "spaghetti or egg noodles"), i("cabbage", 16), i("carrots", 6), i("soy_sauce", 3), i("garlic", 2), i("ginger", 0.5), i("honey", 1), i("green_onions", 1), i("cooking_oil", 1)],
    ["Boil noodles. Brown pork with garlic and ginger.", "Add cabbage and carrot; cook 5 min. Toss with noodles, soy, honey and scallions."]),
  r("roast_chicken_dinner", "Whole Roast Chicken with Root Vegetables", "🍗", "American", "dinner", 15, 80, "A whole bird roasted over potatoes, carrots and onions — leftovers become lunch.", ["comfort", "meal_prep"],
    [i("whole_chicken", 80), i("potatoes", 32), i("carrots", 16), i("onions", 8), i("garlic", 2), i("lemons_limes", 1), i("butter", 2), i("spices", 0.05, false, "thyme, paprika")],
    ["Pat chicken dry; rub with butter and spices, stuff with lemon and garlic.", "Roast on vegetables at 425°F 75–80 minutes until 165°F.", "Rest 10 minutes before carving."], 6),
  r("lentil_curry", "Red Lentil Coconut Curry", "🍛", "Indian", "dinner", 10, 30, "Creamy lentils simmered with tomatoes, ginger and curry spices over rice.", ["meal_prep", "comfort"],
    [i("dry_beans_lentils", 12), i("rice", 10), i("canned_tomatoes", 14.5), i("soy_sauce", 13.5, false, "canned coconut milk"), i("onions", 6), i("garlic", 2), i("ginger", 1), i("spices", 0.08, false, "curry powder, turmeric, cumin"), i("cooking_oil", 1.5), i("spinach", 4, true), i("lemons_limes", 1, true)],
    ["Sauté onion, garlic, ginger and spices in oil.", "Add lentils, tomatoes, coconut milk and 2 cups water; simmer 25 minutes.", "Stir in spinach; serve over rice with lime."]),
  r("burgers_oven_fries", "Smash Burgers with Oven Fries", "🍔", "American", "dinner", 15, 30, "Thin crispy beef patties on toasted buns with homemade oven fries.", ["kid_friendly", "comfort"],
    [i("ground_beef", 20), i("buns", 4), i("cheddar", 4), i("potatoes", 32), i("lettuce", 0.4), i("tomatoes", 6), i("onions", 3), i("condiments", 3), i("cooking_oil", 2), i("pickles_olives", 2, true)],
    ["Cut potatoes into fries, toss with oil and salt; bake at 450°F 30 minutes.", "Smash 5-oz beef balls in a hot skillet, 2 min per side, add cheese.", "Serve on toasted buns with toppings."]),
  r("baked_cod_potatoes", "Lemon Garlic Baked Cod with Green Beans", "🐠", "Mediterranean", "dinner", 10, 25, "Flaky white fish with roasted potatoes and green beans.", ["one_pan"],
    [i("cod", 20), i("potatoes", 24), i("green_beans", 12), i("lemons_limes", 2), i("garlic", 2), i("olive_oil", 2), i("butter", 1), i("spices", 0.05, false, "paprika, parsley")],
    ["Roast potato chunks with oil at 425°F 15 min.", "Add green beans and fish topped with garlic butter and lemon; roast 12 minutes more."]),
  r("chicken_tortilla_soup", "Chicken Tortilla Soup", "🍲", "Mexican", "dinner", 10, 30, "Shredded chicken, beans, corn and tomatoes with crunchy tortilla strips.", ["meal_prep", "comfort", "kid_friendly"],
    [i("chicken_breast", 16), i("canned_beans", 15), i("canned_tomatoes", 14.5), i("frozen_vegetables", 8, false, "corn"), i("chicken_broth", 48), i("onions", 4), i("garlic", 1), i("tortillas", 4), i("spices", 0.05, false, "cumin, chili powder"), i("cooking_oil", 1), i("shredded_cheese", 3, true), i("avocados", 1, true), i("lemons_limes", 1, true)],
    ["Sauté onion and garlic; add broth, tomatoes, spices and chicken; simmer 20 min, shred chicken.", "Add beans and corn; heat through.", "Top with crisped tortilla strips, cheese, avocado and lime."], 6),
  r("pesto_chicken_veg_pasta", "Creamy Tomato Chicken Pasta", "🍝", "Italian", "dinner", 10, 20, "Chicken, spinach and tomatoes in a light cream sauce.", ["quick", "kid_friendly"],
    [i("chicken_breast", 20), i("pasta", 12), i("tomatoes", 10), i("spinach", 4), i("heavy_cream", 6), i("parmesan", 2), i("garlic", 2), i("olive_oil", 1.5), i("spices", 0.05, false, "Italian seasoning")],
    ["Cook pasta. Sear cubed chicken in oil; add garlic and tomatoes 3 min.", "Add cream, parmesan and spinach; simmer 3 min.", "Toss with pasta."]),
  r("bbq_chicken_drumsticks", "BBQ Drumsticks with Corn & Potato Salad", "🍗", "American", "dinner", 15, 45, "Oven-baked drumsticks glazed in BBQ sauce with corn and a yogurt potato salad.", ["kid_friendly", "grill"],
    [i("chicken_drumsticks", 48), i("bbq_sauce", 8), i("corn_fresh", 4), i("potatoes", 32), i("greek_yogurt", 6), i("condiments", 2, false, "mustard + mayo"), i("celery", 0.3), i("spices", 0.05)],
    ["Season drumsticks; bake at 425°F 35 min, brush with BBQ sauce, bake 10 more.", "Boil potatoes, toss with yogurt, mustard, mayo, celery.", "Boil or grill corn."]),
  r("stuffed_peppers", "Turkey & Rice Stuffed Peppers", "🫑", "American", "dinner", 15, 40, "Bell peppers filled with ground turkey, rice, tomatoes and cheese.", ["meal_prep"],
    [i("bell_peppers", 4), i("ground_turkey", 16), i("rice", 6), i("canned_tomatoes", 14.5), i("onions", 4), i("garlic", 1), i("shredded_cheese", 4), i("spices", 0.05, false, "Italian seasoning"), i("cooking_oil", 1)],
    ["Cook rice. Brown turkey with onion and garlic; mix with rice, tomatoes and seasoning.", "Fill halved peppers, top with cheese; bake covered at 375°F 30 min, uncovered 10."]),
  r("egg_roll_bowls", "Egg Roll in a Bowl", "🥡", "Asian", "dinner", 10, 15, "All the egg-roll filling, none of the wrapper: pork, cabbage, carrot and ginger.", ["quick", "meal_prep"],
    [i("ground_pork", 16), i("salad_kit", 2, false, "coleslaw mix"), i("soy_sauce", 3), i("garlic", 1), i("ginger", 1), i("green_onions", 1), i("cooking_oil", 1), i("eggs", 2, true), i("rice", 8, true)],
    ["Brown pork with garlic and ginger.", "Add slaw mix and soy; cook 5 min until tender.", "Top with scallions and a fried egg; serve with rice if desired."]),
  r("tuna_pasta_bake", "Tuna Noodle Bake", "🐟", "American", "dinner", 10, 30, "Pantry-friendly pasta bake with tuna, peas and a cheesy sauce.", ["comfort", "kid_friendly"],
    [i("pasta", 12), i("canned_tuna", 3), i("frozen_vegetables", 8, false, "peas"), i("canned_soup", 1, false, "cream of mushroom"), i("milk", 8), i("cheddar", 6), i("onions", 3), i("crackers", 2, true, "topping")],
    ["Cook pasta; mix with tuna, peas, soup, milk, onion and most of the cheese.", "Top with remaining cheese and crushed crackers; bake at 375°F 25 min."]),
  r("steak_fajita_bowls", "Steak & Pepper Rice Bowls", "🥩", "Mexican", "dinner", 15, 15, "Seared steak strips with peppers and onions over cilantro-lime rice.", ["quick"],
    [i("beef_steak", 20), i("rice", 10), i("bell_peppers", 2), i("onions", 6), i("lemons_limes", 2), i("fresh_herbs", 1, false, "cilantro"), i("spices", 0.05, false, "cumin, chili powder"), i("cooking_oil", 2), i("salsa", 4, true), i("avocados", 1, true)],
    ["Cook rice; stir in lime and cilantro.", "Sear seasoned steak 3 min per side, rest and slice; sauté peppers and onions.", "Build bowls with salsa and avocado."]),
  r("sausage_peppers_pasta", "Sausage, Peppers & Onions over Pasta", "🌭", "Italian", "dinner", 10, 25, "Italian sausage simmered with peppers, onions and marinara.", ["kid_friendly", "comfort"],
    [i("sausage", 16), i("bell_peppers", 3), i("onions", 8), i("pasta_sauce", 24), i("pasta", 12), i("garlic", 1), i("olive_oil", 1), i("parmesan", 2, true)],
    ["Brown sausage; remove and slice. Sauté peppers, onion and garlic.", "Add sauce and sausage; simmer 15 min. Serve over pasta."]),
  r("chicken_broccoli_alfredo", "Chicken Broccoli Alfredo", "🥦", "Italian", "dinner", 10, 20, "A lighter alfredo built on cream cheese and parmesan.", ["kid_friendly", "comfort"],
    [i("chicken_breast", 20), i("pasta", 12), i("broccoli", 12), i("cream_cheese", 4), i("milk", 12), i("parmesan", 3), i("garlic", 2), i("butter", 1.5), i("spices", 0.03)],
    ["Cook pasta, adding broccoli for the last 3 minutes.", "Sear chicken; melt butter, garlic, cream cheese and milk into a sauce; add parmesan.", "Toss all together."]),
  r("veggie_chili", "Three-Bean Vegetarian Chili", "🌱", "American", "dinner", 10, 35, "Smoky bean chili with peppers and corn. Cheap, filling, plant-based.", ["meal_prep", "comfort"],
    [i("canned_beans", 45), i("canned_tomatoes", 29), i("onions", 6), i("bell_peppers", 2), i("frozen_vegetables", 8, false, "corn"), i("garlic", 2), i("spices", 0.08, false, "chili powder, cumin, smoked paprika"), i("olive_oil", 1.5), i("avocados", 1, true), i("tortillas", 4, true)],
    ["Sauté onion, pepper and garlic in oil.", "Add spices, tomatoes, beans and corn; simmer 25 minutes.", "Serve with avocado and warm tortillas."], 6),
  r("pork_tenderloin_roasted_veg", "Roast Pork Tenderloin with Brussels Sprouts", "🥬", "American", "dinner", 10, 30, "Juicy pork tenderloin with caramelized sprouts and sweet potato.", ["one_pan"],
    [i("pork_loin", 24), i("brussels_sprouts", 16), i("sweet_potatoes", 24), i("olive_oil", 2), i("garlic", 1), i("honey", 1), i("condiments", 1, false, "dijon"), i("spices", 0.05, false, "rosemary")],
    ["Rub pork with dijon, honey, garlic and rosemary.", "Roast with oiled sprouts and sweet potato at 425°F 25–30 min until 145°F.", "Rest, slice."]),
  r("tofu_veg_stir_fry", "Crispy Tofu Vegetable Stir-Fry", "🥢", "Asian", "dinner", 15, 15, "Golden tofu with broccoli, peppers and a garlic-ginger glaze over rice.", ["quick"],
    [i("tofu", 28), i("rice", 10), i("broccoli", 12), i("bell_peppers", 2), i("soy_sauce", 3), i("garlic", 2), i("ginger", 0.75), i("honey", 1), i("cooking_oil", 2), i("green_onions", 1, true)],
    ["Press and cube tofu; pan-fry in oil until golden, remove.", "Stir-fry vegetables 4 min; add tofu, soy, honey, garlic and ginger.", "Serve over rice."]),
  r("chicken_pot_pie_skillet", "Skillet Chicken Pot Pie", "🥧", "American", "dinner", 15, 35, "Creamy chicken and vegetables under a golden biscuit-style topping.", ["comfort", "kid_friendly"],
    [i("chicken_thighs", 20), i("frozen_vegetables", 12, false, "mixed vegetables"), i("onions", 4), i("chicken_broth", 16), i("milk", 8), i("flour", 4), i("butter", 3), i("spices", 0.05, false, "thyme"), i("eggs", 1)],
    ["Sauté onion and chicken in 2 tbsp butter; add 2 tbsp flour, broth and milk; simmer to thicken. Stir in vegetables.", "Mix remaining flour, butter, milk and egg into a quick biscuit dough; drop over filling.", "Bake at 400°F 20 minutes until golden."]),
  r("greek_meatball_pitas", "Greek Turkey Meatball Pitas", "🥙", "Mediterranean", "dinner", 15, 20, "Herbed meatballs tucked into pita with cucumber, tomato and yogurt sauce.", ["meal_prep"],
    [i("ground_turkey", 16), i("tortillas", 4, false, "pita"), i("greek_yogurt", 8), i("cucumbers", 1), i("tomatoes", 8), i("onions", 3), i("garlic", 2), i("lemons_limes", 1), i("feta", 3), i("spices", 0.05, false, "oregano, cumin"), i("olive_oil", 1)],
    ["Mix turkey with grated onion, garlic, oregano and cumin; form meatballs and bake at 425°F 15 min.", "Mix yogurt with grated cucumber, lemon and garlic.", "Stuff pitas with meatballs, tomato, feta and sauce."]),
  r("one_pot_chicken_rice", "One-Pot Chicken & Rice", "🍚", "American", "dinner", 10, 35, "Thighs browned then simmered right in seasoned rice with peas and carrots.", ["one_pan", "kid_friendly", "comfort"],
    [i("chicken_thighs", 24), i("rice", 10), i("chicken_broth", 24), i("onions", 4), i("carrots", 6), i("frozen_vegetables", 6, false, "peas"), i("garlic", 1), i("olive_oil", 1.5), i("spices", 0.05, false, "paprika, thyme")],
    ["Brown seasoned thighs in oil; remove. Sauté onion, carrot and garlic.", "Add rice and broth, nestle chicken on top; cover and simmer 20 min.", "Stir in peas, rest 5 min."]),
  r("frozen_pizza_salad_night", "Pizza & Big Salad Night", "🍕", "Italian", "dinner", 5, 20, "Upgrade a sale frozen pizza with extra veggies and serve with a crisp salad.", ["kid_friendly", "quick"],
    [i("frozen_pizza", 2), i("salad_kit", 2), i("bell_peppers", 1), i("mushrooms", 4, true), i("spinach", 2, true)],
    ["Top pizzas with sliced pepper, mushrooms and spinach; bake per package.", "Toss salad kits and serve."]),
  r("cabbage_sausage_skillet", "Smoked Sausage & Cabbage Skillet", "🥘", "American", "dinner", 10, 20, "Browned smoked sausage with sautéed cabbage, onion and potatoes.", ["one_pan", "quick"],
    [i("sausage", 14, false, "smoked sausage / kielbasa"), i("cabbage", 24), i("potatoes", 16), i("onions", 6), i("butter", 1.5), i("condiments", 1, false, "mustard"), i("spices", 0.05, false, "caraway or paprika")],
    ["Brown sliced sausage; set aside. Cook diced potato in butter 8 min.", "Add onion and cabbage; cook 8 min until tender; return sausage, stir in mustard."]),
  r("bean_cheese_burritos", "Bean & Cheese Burritos", "🌯", "Mexican", "dinner", 10, 15, "Refried-style beans, rice and cheese in big tortillas. Freezer gold.", ["kid_friendly", "meal_prep", "quick"],
    [i("canned_beans", 30), i("rice", 6), i("shredded_cheese", 8), i("tortillas", 8), i("salsa", 8), i("onions", 3), i("spices", 0.05, false, "cumin"), i("cooking_oil", 1), i("sour_cream", 3, true)],
    ["Cook rice. Mash beans with sautéed onion, cumin and a splash of water.", "Fill tortillas with beans, rice, cheese and salsa; roll and griddle seam-side down."]),
  r("shrimp_veg_sheet_pan", "Sheet-Pan Garlic Shrimp & Asparagus", "🍤", "Mediterranean", "dinner", 10, 12, "Shrimp and asparagus roasted with garlic butter, served with rice.", ["one_pan", "quick"],
    [i("shrimp", 16), i("asparagus", 16), i("rice", 8), i("butter", 2), i("garlic", 2), i("lemons_limes", 1), i("spices", 0.05, false, "paprika, parsley")],
    ["Cook rice. Toss shrimp and asparagus with melted garlic butter and spices.", "Roast at 425°F 10–12 minutes; finish with lemon."]),
  r("meatloaf_mashed", "Turkey Meatloaf with Mashed Potatoes & Green Beans", "🍖", "American", "dinner", 15, 55, "Juicy glazed meatloaf with classic sides.", ["comfort", "kid_friendly", "meal_prep"],
    [i("ground_turkey", 24), i("eggs", 1), i("bread", 3, false, "for crumbs"), i("onions", 4), i("condiments", 3, false, "ketchup glaze"), i("potatoes", 40), i("butter", 2), i("milk", 6), i("green_beans", 12), i("spices", 0.05)],
    ["Mix turkey, egg, crumbs, onion and seasoning; shape loaf, glaze with ketchup; bake at 375°F 50 min.", "Boil and mash potatoes with butter and milk.", "Steam green beans."]),
  r("chicken_wings_night", "Crispy Baked Wings with Veggie Sticks", "🍗", "American", "dinner", 10, 45, "Oven-crisped wings tossed in buffalo or BBQ with carrot and celery sticks and ranch.", ["grill", "kid_friendly"],
    [i("chicken_wings", 48), i("bbq_sauce", 6, false, "buffalo or BBQ"), i("carrots", 8), i("celery", 0.5), i("vinegar_dressing", 4, false, "ranch"), i("spices", 0.05, false, "baking powder, garlic powder"), i("potatoes", 24, true, "for oven fries")],
    ["Toss dry wings with baking powder and spices; bake on a rack at 425°F 40–45 min.", "Toss in sauce; serve with veggie sticks and ranch."]),
  r("creamy_tomato_soup_grilled_cheese", "Tomato Soup & Grilled Cheese", "🥣", "American", "dinner", 10, 25, "Blender tomato soup from canned tomatoes with crispy cheddar grilled cheese.", ["comfort", "kid_friendly"],
    [i("canned_tomatoes", 29), i("chicken_broth", 16), i("onions", 4), i("garlic", 1), i("heavy_cream", 4), i("butter", 2), i("bread", 8), i("cheddar", 8), i("spices", 0.03, false, "basil")],
    ["Sauté onion and garlic in half the butter; add tomatoes, broth, basil; simmer 15 min, blend, stir in cream.", "Griddle buttered bread with cheddar until golden."]),

  /* --------------------------------- Snacks ------------------------------- */
  r("apple_pb_snack", "Apple Slices & Peanut Butter", "🍏", "American", "snack", 3, 0, "The classic fiber + protein snack.", ["quick", "kid_friendly"],
    [i("apples", 24), i("peanut_butter", 4)], ["Slice apples, dip in peanut butter."]),
  r("hummus_veggies", "Quick Chickpea Hummus & Veggies", "🥕", "Mediterranean", "snack", 10, 0, "Blender hummus from a can of chickpeas with carrot and cucumber dippers.", ["meal_prep"],
    [i("canned_beans", 15, false, "chickpeas"), i("olive_oil", 2), i("lemons_limes", 1), i("garlic", 1), i("carrots", 8), i("cucumbers", 1), i("spices", 0.03, false, "cumin, salt")],
    ["Blend chickpeas with oil, lemon, garlic, cumin and a splash of water until smooth.", "Serve with vegetable sticks."]),
  r("yogurt_berries_snack", "Greek Yogurt with Berries", "🍓", "American", "snack", 2, 0, "15 g protein in two minutes.", ["quick", "kid_friendly"],
    [i("greek_yogurt", 20), i("berries", 8), i("honey", 1, true)], ["Top yogurt with berries and honey."]),
  r("cheese_crackers_grapes", "Cheese, Crackers & Grapes", "🧀", "American", "snack", 3, 0, "Snack-plate energy.", ["quick", "kid_friendly"],
    [i("cheddar", 4), i("crackers", 3), i("grapes", 12)], ["Slice cheese; arrange with crackers and grapes."]),
  r("hard_boiled_eggs_snack", "Hard-Boiled Eggs & Baby Carrots", "🥚", "American", "snack", 2, 12, "Make a dozen on Sunday.", ["meal_prep", "quick"],
    [i("eggs", 8), i("carrots", 8), i("spices", 0.02, false, "everything seasoning")], ["Boil eggs 10 minutes, ice bath, peel.", "Serve with carrots and seasoning."]),
  r("trail_mix", "DIY Trail Mix", "🥜", "American", "snack", 5, 0, "Nuts, cereal and a few chocolate chips — cheaper than the bag.", ["meal_prep", "kid_friendly"],
    [i("nuts", 8), i("cereal", 4), i("spices", 0.1, true, "chocolate chips")], ["Mix and portion into bags."]),
  r("banana_oat_bites", "No-Bake Banana Oat Energy Bites", "🍪", "American", "snack", 15, 0, "Oats, peanut butter, banana and honey rolled into bites.", ["meal_prep", "kid_friendly"],
    [i("oats", 8), i("peanut_butter", 6), i("bananas", 6), i("honey", 2), i("spices", 0.05, true, "cinnamon, chocolate chips")],
    ["Mash banana, mix with everything, chill 20 minutes.", "Roll into 20 bites; refrigerate."], 5),
  r("cottage_cheese_fruit", "Cottage Cheese & Pineapple", "🍍", "American", "snack", 3, 0, "Old-school and 14 g protein.", ["quick"],
    [i("cottage_cheese", 16), i("pineapple_mango", 1)], ["Dice fruit over cottage cheese."]),
];

/* ------------------------------ tag derivation ------------------------------ */
export const GLUTEN_IDS = new Set(["pasta", "bread", "tortillas", "buns", "bagels_muffins", "flour", "crackers", "cereal", "soy_sauce", "frozen_pizza", "frozen_breakfast", "frozen_chicken_nuggets", "frozen_fish", "canned_soup", "granola_bars", "oats", "frozen_meals"]);
export const MEAT_TAGS = new Set(["poultry", "beef", "pork", "red_meat"]);
export const ALLERGEN_TAG_MAP: Record<string, string> = { dairy: "dairy", egg: "egg", nut: "nuts", soy: "soy", seafood: "fish" };

export function deriveRecipeTags(
  recipe: RecipeSpec,
  catalog: Record<string, { tags: string[]; id: string }>,
  macrosPerServing?: { calories: number; proteinG: number; carbsG: number; fatG: number },
): string[] {
  const req = recipe.ingredients.filter((x) => !x.optional).map((x) => catalog[x.id]).filter(Boolean);
  const has = (t: string) => req.some((c) => c.tags.includes(t));
  const hasId = (ids: Set<string>) => req.some((c) => ids.has(c.id));
  const tags = new Set(recipe.tags);
  const meat = req.some((c) => c.tags.some((t) => MEAT_TAGS.has(t)) && !c.tags.includes("vegetarian"));
  const seafood = has("seafood");
  if (!meat && !seafood) tags.add("vegetarian");
  if (!meat) tags.add("pescatarian");
  if (!meat && !seafood && !has("dairy") && !has("egg") && !req.some((c) => c.id === "honey")) tags.add("vegan");
  if (!hasId(GLUTEN_IDS)) tags.add("gluten_free");
  if (!has("dairy")) tags.add("dairy_free");
  if (!has("nut")) tags.add("nut_free");
  if (!has("soy")) tags.add("soy_free");
  if (!has("egg")) tags.add("egg_free");
  if (!seafood) tags.add("fish_free");
  if (recipe.prepMinutes + recipe.cookMinutes <= 30) tags.add("quick");
  if (macrosPerServing) {
    if (macrosPerServing.proteinG >= 28) tags.add("high_protein");
    if (macrosPerServing.carbsG <= 30) tags.add("low_carb");
  }
  return [...tags];
}

export const DIET_OPTIONS = [
  { id: "vegetarian", label: "Vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "pescatarian", label: "Pescatarian" },
  { id: "gluten_free", label: "Gluten-free" },
  { id: "dairy_free", label: "Dairy-free" },
  { id: "high_protein", label: "High protein" },
  { id: "low_carb", label: "Low carb" },
  { id: "kid_friendly", label: "Kid friendly" },
];
export const ALLERGEN_OPTIONS = [
  { id: "dairy", label: "Dairy" },
  { id: "egg", label: "Eggs" },
  { id: "nuts", label: "Peanuts / tree nuts" },
  { id: "soy", label: "Soy" },
  { id: "fish", label: "Fish / shellfish" },
  { id: "gluten", label: "Gluten / wheat" },
];
