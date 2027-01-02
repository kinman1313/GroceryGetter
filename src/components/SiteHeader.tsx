import { Brand } from "./Brand";
import { MarketingNav } from "./MarketingNav";
import { getViewer } from "@/lib/auth";

export async function SiteHeader({ maxWidth = "max-w-6xl" }: { maxWidth?: string }) {
  const v = await getViewer();
  const viewer = v
    ? { href: "/app", label: v.isGuest ? "Back to my trial" : "Open app" }
    : null;

  return (
    <header className="relative z-40 border-b border-line bg-surface/85 backdrop-blur">
      <div className={`mx-auto flex ${maxWidth} items-center justify-between gap-1 px-2 py-3.5 sm:gap-3 sm:px-6`}>
        <Brand size={32} className="min-w-0 flex-1 overflow-hidden sm:[&_img]:h-9 sm:[&_img]:w-9" />
        <div className="shrink-0">
          <MarketingNav viewer={viewer} />
        </div>
      </div>
    </header>
  );
}
