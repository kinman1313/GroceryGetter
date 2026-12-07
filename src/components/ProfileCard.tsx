"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Save, Trash2, UserRound } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { toAvatarDataUrl } from "@/lib/image-client";
import { Alert, Avatar, Card, Spinner } from "./ui";

export function ProfileCard({ user }: { user: { name: string; email: string; avatarUrl: string | null } }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(user.name);
  const [savedName, setSavedName] = useState(user.name);
  const [avatar, setAvatar] = useState(user.avatarUrl);
  const [busy, setBusy] = useState<"name" | "photo" | "remove" | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const fail = (e: unknown, fallback: string) => setMsg({ tone: "error", text: e instanceof ApiError || e instanceof Error ? e.message : fallback });

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setBusy("name"); setMsg(null);
    try {
      const r = await api<{ name: string }>("/api/account/profile", { method: "PUT", json: { name } });
      setName(r.name); setSavedName(r.name);
      setMsg({ tone: "success", text: "Name updated" });
      router.refresh();
    } catch (err) { fail(err, "Could not save your name"); } finally { setBusy(null); }
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy("photo"); setMsg(null);
    try {
      const dataUrl = await toAvatarDataUrl(file);
      const r = await api<{ avatarUrl: string }>("/api/account/avatar", { method: "POST", json: { dataUrl } });
      setAvatar(r.avatarUrl);
      setMsg({ tone: "success", text: "Photo updated" });
      router.refresh();
    } catch (err) { fail(err, "Could not upload that photo"); } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    setBusy("remove"); setMsg(null);
    try {
      await api("/api/account/avatar", { method: "DELETE" });
      setAvatar(null);
      setMsg({ tone: "success", text: "Photo removed" });
      router.refresh();
    } catch (err) { fail(err, "Could not remove the photo"); } finally { setBusy(null); }
  }

  const dirty = name.trim() !== savedName && name.trim().length > 0;
  return (
    <Card as="section">
      <h2 className="flex items-center gap-2 font-bold"><UserRound className="h-4 w-4 text-leaf-700" />Profile</h2>
      {msg && <Alert tone={msg.tone} className="mt-3">{msg.text}</Alert>}
      <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex flex-col items-center gap-2">
          <button type="button" className="group relative rounded-full" onClick={() => fileRef.current?.click()} disabled={busy !== null} aria-label="Change profile photo">
            <Avatar name={savedName} src={avatar} size={96} />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">{busy === "photo" ? <Spinner className="h-5 w-5" /> : <Camera className="h-5 w-5" />}</span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" data-testid="avatar-input" onChange={(e) => upload(e.target.files?.[0])} />
          <div className="flex gap-1">
            <button type="button" className="btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={busy !== null}>{busy === "photo" ? <Spinner /> : <Camera className="h-3.5 w-3.5" />}{avatar ? "Change" : "Upload photo"}</button>
            {avatar && <button type="button" className="btn-ghost btn-sm text-tomato-600" onClick={removePhoto} disabled={busy !== null}>{busy === "remove" ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}Remove</button>}
          </div>
        </div>
        <form onSubmit={saveName} className="flex-1 space-y-3">
          <div>
            <label className="label" htmlFor="profile-name">Your name</label>
            <input id="profile-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
            <p className="mt-1 text-xs text-ink-soft">Shown to people in your household and on shared lists.</p>
          </div>
          <div>
            <div className="label">Email</div>
            <div className="text-sm text-ink-soft">{user.email}</div>
          </div>
          <button className="btn-primary" disabled={!dirty || busy !== null}>{busy === "name" ? <Spinner /> : <Save className="h-4 w-4" />}Save name</button>
        </form>
      </div>
    </Card>
  );
}
