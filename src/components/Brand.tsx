import Image from "next/image";
import Link from "next/link";
import logo from "@/assets/brand/logo.png";

/** The round "Your GroceryGetter.com" badge, statically imported so Next sizes and optimizes it. */
export function BrandMark({ size = 36, className = "", priority }: { size?: number; className?: string; priority?: boolean }) {
  return <Image src={logo} alt="" width={size} height={size} priority={priority} className={`shrink-0 rounded-full ${className}`} />;
}

export function Brand({ href = "/", light, size = 36 }: { href?: string; light?: boolean; size?: number }) {
  return (
    <Link href={href} aria-label="GroceryGetter home" className={`inline-flex items-center gap-2.5 font-bold tracking-tight ${light ? "text-white" : "text-ink"}`}>
      <BrandMark size={size} priority />
      <span>GroceryGetter</span>
    </Link>
  );
}
