"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, FileUp, ScanLine } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { toReceiptUpload } from "@/lib/image-client";
import { Alert, Modal, Spinner, cn } from "./ui";

type Variant = "fab" | "primary" | "secondary" | "hero";

/**
 * One tap to scan a receipt: the button opens the phone's camera straight away (capture="environment"); the photo is
 * shrunk on the device, uploaded, read, and the result page opens. No form, no review step before the upload.
 * `receiptId` adds another photo to a scan already made (the bottom half of a long receipt).
 */
export function ReceiptScanner({
  variant = "primary",
  receiptId,
  label,
  className,
  showUpload = false,
}: {
  variant?: Variant;
  receiptId?: string;
  label?: string;
  className?: string;
  showUpload?: boolean;
}) {
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function go(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, 4);
    if (!files.length) return;
    setError(null);
    setBusy("Getting the photo ready…");
    try {
      const prepared = [];
      for (const f of files) prepared.push(await toReceiptUpload(f));
      setBusy(receiptId ? "Adding the rest of your receipt…" : "Reading your receipt… this takes about 10–20 seconds");
      const r = await api<{ id: string; url: string }>("/api/receipts", {
        method: "POST",
        json: { files: prepared, receiptId: receiptId ?? null },
      });
      setBusy("Lining it up with your list…");
      router.push(r.url);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Couldn't read that receipt. Try again.");
      setBusy(null);
    } finally {
      if (camera.current) camera.current.value = "";
      if (upload.current) upload.current.value = "";
    }
  }

  const text = label ?? (receiptId ? "Add another photo" : "Scan receipt");
  const open = () => camera.current?.click();

  return (
    <>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => go(e.target.files)}
        data-testid="receipt-camera"
      />
      <input
        ref={upload}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => go(e.target.files)}
        data-testid="receipt-upload"
      />

      {variant === "fab" ? (
        <button
          type="button"
          onClick={open}
          aria-label="Scan a receipt"
          title="Scan a receipt"
          className={cn(
            "grid h-14 w-14 cursor-pointer place-items-center rounded-full border-2 border-brass bg-leaf-600 text-on-accent shadow-lg shadow-wood-dark/35 transition hover:bg-leaf-700 active:scale-95",
            className,
          )}
        >
          <Camera className="h-6 w-6" />
        </button>
      ) : variant === "hero" ? (
        <div className={cn("mx-auto flex max-w-md flex-col items-center gap-3", className)}>
          <button type="button" onClick={open} className="btn-accent btn-lg w-full py-3.5">
            <Camera className="h-5 w-5" />
            {text}
          </button>
          <button type="button" onClick={() => upload.current?.click()} className="btn-secondary btn-sm w-full sm:w-auto">
            <FileUp className="h-4 w-4" />
            Upload a photo or e-receipt PDF
          </button>
        </div>
      ) : (
        <span className={cn("inline-flex flex-wrap items-center gap-2", className)}>
          <button type="button" onClick={open} className={variant === "primary" ? "btn-primary" : "btn-secondary"}>
            <Camera className="h-4 w-4" />
            {text}
          </button>
          {showUpload && (
            <button type="button" onClick={() => upload.current?.click()} className="btn-ghost btn-sm">
              <FileUp className="h-4 w-4" />
              Upload PDF or photo
            </button>
          )}
        </span>
      )}

      <Modal
        open={Boolean(busy || error)}
        onClose={() => {
          if (!busy) setError(null);
        }}
        title={error ? "Couldn't read that one" : "Reading Register Tape"}
      >
        {busy && (
          <div className="ticket-edge space-y-3 p-4">
            <div className="flex items-center gap-3 text-sm font-semibold text-ink">
              <Spinner className="h-5 w-5 shrink-0 text-leaf-600" />
              <span>{busy}</span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] text-ink-soft">
              <ScanLine className="h-3.5 w-3.5 text-citrus-600" />
              <span>Matching lines against your shopping list &amp; store circulars</span>
            </div>
          </div>
        )}
        {error && (
          <>
            <Alert tone="error">{error}</Alert>
            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              Tips: lay the receipt flat in good light, fill the frame, and take a long receipt in two photos (top and bottom).
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setError(null);
                  open();
                }}
              >
                <Camera className="h-4 w-4" />Try again
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setError(null);
                  upload.current?.click();
                }}
              >
                <FileUp className="h-4 w-4" />Upload instead
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}