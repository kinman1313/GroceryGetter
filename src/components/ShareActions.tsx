"use client";
import { useEffect, useState } from "react";
import { Copy, Share2, Download, Check, EyeOff } from "lucide-react";
import { api } from "@/lib/client";

export function ShareActions({ slug, headline, mine, tripId }: { slug: string; headline: string; mine: boolean; tripId: string }) {
  const [copied, setCopied] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { api("/api/events", { method: "POST", json: { name: "share.viewed", props: { slug, mine } } }).catch(() => {}); }, [slug, mine]);
  const url = typeof window !== "undefined" ? `${window.location.origin}/share/${slug}` : `/share/${slug}`;
  async function copy() { await navigator.clipboard.writeText(`${headline} ${url}`); setCopied(true); setTimeout(() => setCopied(false), 1500); api("/api/events", { method: "POST", json: { name: "share.copied", props: { slug } } }).catch(() => {}); }
  async function share() { if (navigator.share) { try { await navigator.share({ title: "Receipt Flex", text: headline, url }); } catch { /* cancelled */ } } else copy(); }
  async function hide() { await api(`/api/share/${slug}`, { method: "POST", json: { tripId, enabled: false } }); setHidden(true); }
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
      <button className="btn-primary" onClick={share}><Share2 className="h-4 w-4" />Share</button>
      <button className="btn-secondary" onClick={copy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy link"}</button>
      <a className="btn-secondary" href={`/api/share/${slug}/image`} download={`receipt-flex-${slug}.png`}><Download className="h-4 w-4" />Image</a>
      {mine && !hidden && <button className="btn-ghost text-xs" onClick={hide}><EyeOff className="h-3.5 w-3.5" />Make private</button>}
      {hidden && <span className="text-xs text-ink-soft">This card is now private.</span>}
    </div>
  );
}
