import Image from "next/image";
import Link from "next/link";
import logo from "@/assets/brand/logo.png";

/** The round "Your GroceryGetter.com" crest, statically imported so Next sizes and optimizes it. */
export function BrandMark({ size = 36, className = "", priority }: { size?: number; className?: string; priority?: boolean }) {
  return (
    <Image
      src={logo}
      alt=""
      width={size}
      height={size}
      priority={priority}
      className={`shrink-0 rounded-full ring-2 ring-brass/75 shadow-sm ${className}`}
    />
  );
}

export function Brand({ href = "/", light, size = 36, tagline }: { href?: string; light?: boolean; size?: number; tagline?: boolean }) {
  return (
    <Link
      href={href}
      aria-label="GroceryGetter home"
      className={`group inline-flex items-center gap-2.5 tracking-tight ${light ? "text-on-banner" : "text-ink"}`}
    >
      <BrandMark size={size} priority className="transition group-hover:scale-[1.03]" />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[17px] font-extrabold tracking-tight">GroceryGetter</span>
        {tagline && (
          <span className={`mt-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] ${light ? "text-on-banner/75" : "text-ink-soft"}`}>
            The Inflation Buster
          </span>
        )}
      </span>
    </Link>
  );
}