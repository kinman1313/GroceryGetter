"use client";
import { useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { Alert, Spinner } from "./ui";

export function UnsubscribeControl({ token, initialOptIn }: { token: string; initialOptIn: boolean }) {
  const [optIn, setOptIn] = useState(initialOptIn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    const next = !optIn;
    try {
      await api("/api/email/unsubscribe", {
        method: "POST",
        json: { token, action: next ? "resubscribe" : "unsubscribe" },
      });
      setOptIn(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not update preference");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-sm leading-relaxed text-ink-soft">
        {optIn
          ? "You're subscribed to the Wednesday morning weekly deals digest again."
          : "You won't receive the Wednesday morning weekly deals email anymore. Important account emails (like password resets) are unaffected."}
      </p>
      <button type="button" onClick={toggle} disabled={busy} className={optIn ? "btn-secondary" : "btn-primary"}>
        {busy ? <Spinner /> : optIn ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        {optIn ? "Unsubscribe again" : "Turn Wednesday emails back on"}
      </button>
    </div>
  );
}