import { CATALOG_RECIPES } from "@/lib/public-recipes";
import {
  filterCatalog,
  paginateCatalog,
  parseCatalogQuery,
  type CatalogLock,
} from "@/lib/recipe-catalog";

export function loadCatalogPage(
  searchParams: Record<string, string | string[] | undefined>,
  lock: CatalogLock = {},
) {
  const query = parseCatalogQuery(searchParams, lock);
  const filtered = filterCatalog(CATALOG_RECIPES, query);
  const page = paginateCatalog(filtered, query.page);
  return {
    query: { ...query, page: page.page },
    recipes: page.recipes,
    total: page.total,
    pageCount: page.pageCount,
    libraryCount: CATALOG_RECIPES.length,
    lock,
  };
}
