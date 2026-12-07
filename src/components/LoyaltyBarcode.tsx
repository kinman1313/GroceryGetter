"use client";
import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { api, ApiError } from "@/lib/client";
import { Alert, Modal, Spinner } from "./ui";

/** Full-screen-friendly barcode for scanning a saved loyalty card at the register. */
export function LoyaltyBarcode({ cardId, onClose }: { cardId: string | null; onClose: () => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [loaded, setLoaded] = useState<{ id: string; card?: { number: string; chainName: string; program: string }; error?: string } | null>(null);
  const current = loaded && loaded.id === cardId ? loaded : null;
  const card = current?.card ?? null;
  const error = current?.error ?? null;

  useEffect(() => {
    if (!cardId) return;
    let live = true;
    api<{ card: { number: string; chainName: string; program: string } }>(`/api/loyalty/${cardId}`)
      .then((r) => { if (live) setLoaded({ id: cardId, card: r.card }); })
      .catch((e) => { if (live) setLoaded({ id: cardId, error: e instanceof ApiError ? e.message : "Could not load the card" }); });
    return () => { live = false; };
  }, [cardId]);

  useEffect(() => {
    if (!card || !svgRef.current || /^\d{10}$/.test(card.number)) return; // phone numbers are typed in, not scanned
    // Card numbers are validated as letters and digits, which CODE128 always encodes; the number is shown below regardless.
    try { JsBarcode(svgRef.current, card.number, { format: "CODE128", width: 2.4, height: 110, margin: 16, displayValue: true, fontSize: 18, background: "#ffffff", lineColor: "#000000" }); } catch { /* number text below still works */ }
  }, [card]);

  const isPhone = card ? /^\d{10}$/.test(card.number) : false;
  return (
    <Modal open={Boolean(cardId)} onClose={onClose} title={card ? `${card.chainName} · ${card.program}` : "Loyalty card"}>
      {error && <Alert tone="error">{error}</Alert>}
      {!card && !error && <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>}
      {card && (
        <div className="space-y-3 text-center">
          {!isPhone && <div className="overflow-x-auto rounded-xl bg-white p-2"><svg ref={svgRef} role="img" aria-label={`Barcode for ${card.number}`} className="mx-auto max-w-full" /></div>}
          <div className="font-mono text-2xl tracking-widest">{isPhone ? card.number.replace(/(\d{3})(\d{3})(\d{4})/, "($1) $2-$3") : card.number}</div>
          <p className="text-xs text-ink-soft">{isPhone ? "Most stores let you type this phone number on the card reader instead of scanning." : "Turn your screen brightness up and hold the phone flat under the scanner."}</p>
        </div>
      )}
    </Modal>
  );
}
