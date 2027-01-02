import { Brand } from "./Brand";
import { MarketingNav } from "./MarketingNav";
import { getViewer } from "@/lib/auth";

export async function SiteHeader({ maxWidth = "max-w-6xl" }: { maxWidth?: string }) {
  const v = await getViewer();
  const viewer = v
    ? { href: "/app", label: v.isGuest ? "Back to my trial" : "Open app" }
    : null;

  return (
    <header className="relative border-b border-line bg-surface/85 backdrop-blur">
      <div className={`mx-auto flex ${maxWidth} items-center justify-between gap-3 px-4 py-3.5 sm:px-6`}>
        <Brand tagline size={36} className="min-w-0 flex-1" />
        <div className="shrink-0">
          <MarketingNav viewer={viewer} />
        </div>
      </div>
    </header>
  );
}
