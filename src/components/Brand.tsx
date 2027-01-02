import Image from "next/image";
import Link from "next/link";
import logo from "@/assets/brand/logo.png";

/** The round "Your GroceryGetter.com" crest, statically imported so Next sizes and optimizes it. */
export function BrandMark({ size = 40, className = "", priority }: { size?: number; className?: string; priority?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-surface p-[2px] ring-2 ring-brass/85 shadow-[var(--shadow-crest)] ${className}`}
    >
      <Image
        src={logo}
        alt=""
        width={size}
        height={size}
        priority={priority}
        className="rounded-full"
      />
    </span>
  );
}

export function Brand({
  href = "/",
  light,
  size = 42,
  tagline,
  className = "",
}: {
  href?: string;
  light?: boolean;
  size?: number;
  tagline?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="GroceryGetter home"
      className={`group inline-flex min-w-0 items-center gap-1.5 tracking-tight sm:gap-3 ${light ? "text-on-banner" : "text-ink"} ${className}`}
    >
      <BrandMark size={size} priority className="transition duration-200 group-hover:scale-[1.04] group-hover:-rotate-2" />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="truncate font-display text-[16px] font-extrabold tracking-tight min-[375px]:text-[17px] sm:text-[19px]">GroceryGetter</span>
        {tagline && (
          <span
            className={`mt-1 hidden whitespace-nowrap font-mono text-[9.5px] font-bold uppercase tracking-[0.15em] sm:block ${
              light ? "text-on-banner/80" : "text-citrus-600"
            }`}
          >
            The Inflation Buster
          </span>
        )}
      </span>
    </Link>
  );
}

/** Hero crest lockup for Auth & signature landing surfaces so shoppers always feel the brand craft. */
export function BrandCrest({
  href = "/",
  subtitle = "The Inflation Buster · Weekly Circular Ledger",
  size = 84,
}: {
  href?: string;
  subtitle?: string;
  size?: number;
}) {
  return (
    <Link href={href} aria-label="GroceryGetter home" className="group inline-flex flex-col items-center text-center">
      <div className="relative flex items-center justify-center p-2">
        <span className="crest-halo pointer-events-none absolute -inset-4 rounded-full" aria-hidden />
        <BrandMark
          size={size}
          priority
          className="relative p-[3px] ring-[3px] ring-brass transition duration-300 group-hover:scale-[1.04] group-hover:-rotate-2"
        />
      </div>
      <span className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-ink">
        GroceryGetter
      </span>
      <span className="mt-1 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-citrus-600">
        <span className="h-[1px] w-4 bg-brass/70" aria-hidden />
        {subtitle}
        <span className="h-[1px] w-4 bg-brass/70" aria-hidden />
      </span>
    </Link>
  );
}