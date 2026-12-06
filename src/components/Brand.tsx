import Link from "next/link";
import { ShoppingBasket } from "lucide-react";

export function Brand({ href = "/", light }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2 font-bold tracking-tight ${light ? "text-white" : "text-ink"}`}>
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-leaf-600 text-white"><ShoppingBasket className="h-4.5 w-4.5" /></span>
      <span>GroceryGetter</span>
    </Link>
  );
}
