import Link from "next/link";
import { ArrowRight, Check, MapPin, Receipt, Sparkles, Users, Scale, RefreshCw } from "lucide-react";
import { Brand, BrandMark } from "@/components/Brand";
import { ThemeToggle } from "@/components/Theme";
import { getViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

const STEPS = [
  { icon: MapPin, title: "Tell us where and who", body: "ZIP code, household size, weekly budget, diet and macro targets. Two minutes, once." },
  { icon: RefreshCw, title: "We read every circular", body: "Every Tuesday night we pull the new weekly ads from every grocer within 5 miles and normalize each item to price per ounce, with BOGO and multi-buy math done for you." },
  { icon: Sparkles, title: "A menu built on the discounts", body: "A 7-day plan that only uses items 20%+ below their usual price, scored against your macros, with your pantry remembered." },
  { icon: Receipt, title: "Shop the list, flex the receipt", body: "An aisle-by-aisle list per store, shared live with your household. Finish the trip and share your savings card." },
];

export default async function Landing() {
  const v = await getViewer();
  return (
    <main>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Brand />
        <nav className="flex items-center gap-2 text-sm">
          <ThemeToggle />
          <Link href="/pricing" className="btn-ghost">Pricing</Link>
          {v ? <Link href="/app" className="btn-primary">Open app<ArrowRight className="h-4 w-4" /></Link> : <><Link href="/login" className="btn-ghost">Sign in</Link><Link href="/signup" className="btn-primary">Start free</Link></>}
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:py-20">
        <div className="fade-up">
          <BrandMark size={128} className="mb-5 shadow-lg shadow-leaf-900/20" />
          <span className="badge-green">The Inflation Buster</span>
          <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Eat for your macros. Pay the discount price. Every week.</h1>
          <p className="mt-5 max-w-xl text-lg text-ink-soft">GroceryGetter scans every weekly circular within 5 miles of you, finds what&apos;s actually cheap this week, and turns it into a 7-day meal plan and a store-by-store shopping list your whole household can check off together.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={v ? "/app" : "/signup"} className="btn-primary btn-lg">See this week&apos;s deals near me<ArrowRight className="h-4 w-4" /></Link>
            <Link href="/pricing" className="btn-secondary btn-lg">How Pro works</Link>
          </div>
          <ul className="mt-8 grid gap-2 text-sm text-ink-soft sm:grid-cols-2">
            {["Free: all deals near you, unit prices, shared list", "Pro: AI meal plan + macros + aisle list, 4 weeks free, then $5/mo", "No app to install, works on any phone", "Refreshes Tuesday night, before Wednesday ads"].map((t) => <li key={t} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" />{t}</li>)}
          </ul>
        </div>
        <ReceiptDemo />
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-2xl font-bold">How it works</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <div key={s.title} className="relative">
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-leaf-50 text-leaf-700"><s.icon className="h-5 w-5" /></div>
                <div className="text-xs font-bold text-ink-soft">STEP {i + 1}</div>
                <h3 className="mt-1 font-bold">{s.title}</h3>
                <p className="mt-2 text-sm text-ink-soft">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:px-6 md:grid-cols-3">
        <Feature icon={Scale} title="Real unit prices, not sticker prices" body="“2 for $5” on 10.5 oz and “$3.49” on 16 oz get compared the only way that matters: cents per ounce vs the item's normal price. Loyalty-card and digital-coupon conditions are flagged, limits respected." />
        <Feature icon={Users} title="One list, whole household" body="Invite your partner or roommates with a code. Check-offs sync live, so nobody buys the chicken twice. Pantry memory keeps staples you already own off the list." />
        <Feature icon={Receipt} title="Receipt Flex" body="Finish a trip and get a shareable card: “I bought 7 days of groceries for a family of 4 for $71.58.” Honest numbers, pulled straight from your list." />
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="card banner flex flex-col items-center gap-4 p-10 text-center">
          <h2 className="text-2xl font-bold">Your first plan takes about a minute.</h2>
          <p className="max-w-lg text-on-banner/80">We&apos;ll scan the ads in your ZIP the moment you sign up. Your first 4 weeks of Pro meal plans are on us, no card needed. Deals and the shared list are free forever.</p>
          <Link href={v ? "/app" : "/signup"} className="btn-banner btn-lg">Get started<ArrowRight className="h-4 w-4" /></Link>
        </div>
      </section>
      <footer className="border-t border-line py-8 text-center text-xs text-ink-soft">© {new Date().getFullYear()} GroceryGetter · Prices come from retailers&apos; published weekly ads and can change in store. · <Link href="/pricing" className="underline">Pricing</Link> · <Link href="/privacy" className="underline">Privacy</Link> · <Link href="/terms" className="underline">Terms</Link></footer>
    </main>
  );
}

function Feature({ icon: Icon, title, body }: { icon: typeof Scale; title: string; body: string }) {
  return (
    <div className="card p-6">
      <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-citrus-100 text-citrus-600"><Icon className="h-5 w-5" /></div>
      <h3 className="font-bold">{title}</h3>
      <p className="mt-2 text-sm text-ink-soft">{body}</p>
    </div>
  );
}

function ReceiptDemo() {
  const lines = [
    ["Chicken thighs, 5 lb family pack", "Jewel-Osco", "$4.95", "-45%"],
    ["Eggs, 18 ct", "ALDI", "$2.19", "-38%"],
    ["Broccoli crowns, 2 lb", "Tony's Fresh", "$1.78", "-41%"],
    ["Brown rice, 2 lb", "Meijer", "$2.29", "-30%"],
    ["Greek yogurt, 32 oz", "Jewel-Osco", "$3.99", "-33%"],
    ["Ground turkey, 1 lb · BOGO", "Mariano's", "$2.75", "-50%"],
  ];
  return (
    <div className="receipt fade-up mx-auto w-full max-w-md" style={{ animationDelay: "120ms" }}>
      <div className="flex items-center justify-between text-xs text-ink-soft"><span>RECEIPT FLEX · WEEK OF DEC 3</span><span>CHICAGO 60614</span></div>
      <div className="mt-3 text-2xl font-bold leading-tight">I bought 7 days of groceries for a family of 4 for <span className="text-leaf-700">$71.58</span>.</div>
      <div className="mt-4 space-y-1.5 border-t border-dashed border-line pt-3 text-sm">
        {lines.map(([n, s, p, d]) => <div key={n} className="flex items-baseline gap-2"><span className="flex-1 truncate">{n}<span className="ml-1 text-xs text-ink-soft">· {s}</span></span><span className="badge-green">{d}</span><span className="w-14 text-right tabular-nums">{p}</span></div>)}
        <div className="text-center text-xs text-ink-soft">+ 23 more items</div>
      </div>
      <div className="mt-3 flex justify-between border-t border-dashed border-line pt-3 text-sm"><span>Shelf price</span><span className="tabular-nums line-through">$118.40</span></div>
      <div className="flex justify-between text-sm font-bold"><span>Saved</span><span className="tabular-nums text-leaf-700">$46.82 (40%)</span></div>
      <div className="mt-3 text-center text-[10px] uppercase tracking-widest text-ink-soft">grocerygetter · 2 stores · 1.8 mi</div>
    </div>
  );
}
