// Customer logo: shown small at the top of their pages, next to "powered by forma.".
import { useState } from "react";
import { cx } from "../ui";

/** The customer's logo on a light chip, so dark and transparent logos stay legible on the green header. */
export function OrgLogo({ src, name, className }: { src?: string | null; name: string; className?: string }) {
  if (!src) return null;
  return (
    <span className={cx("inline-flex h-9 shrink-0 items-center rounded-lg bg-white px-2", className)} data-testid="org-logo">
      <img src={src} alt={`${name} logo`} className="max-h-6 w-auto max-w-[120px] object-contain" />
    </span>
  );
}

export const PoweredBy = ({ className }: { className?: string }) => (
  <span className={cx("whitespace-nowrap text-[11px] tracking-wide", className)}>powered by <span className="serif text-[13px] font-semibold not-italic">forma<span className="text-[#C3C9FF]">.</span></span></span>
);

const MAX_CHARS = 280_000;

/** PNG/JPEG/WebP are resized to fit 480×160 and saved as PNG; small SVGs are kept as-is. */
export async function toLogoDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error("Use PNG, JPG, WebP or SVG.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Image over 5 MB.");
  const asDataUrl = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(new Error("Could not read the file.")); r.readAsDataURL(b); });
  if (file.type === "image/svg+xml") {
    const url = await asDataUrl(file);
    if (url.length > MAX_CHARS) throw new Error("SVG too large (max ~200 KB).");
    return url;
  }
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 480 / bmp.width, 160 / bmp.height);
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * scale)); cv.height = Math.max(1, Math.round(bmp.height * scale));
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  const url = cv.toDataURL("image/png");
  if (url.length > MAX_CHARS) throw new Error("Logo too detailed; try a simpler or smaller file.");
  return url;
}

/** Upload / replace / remove, with a preview on the dark header colour. */
export function LogoField({ name, logo, onSave, labels }: {
  name: string; logo?: string; onSave: (dataUrl: string | null) => Promise<void>;
  labels: { title: string; hint: string; upload: string; replace: string; remove: string };
}) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true); setErr("");
    try { await onSave(await toLogoDataUrl(f)); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <div data-testid="logo-field">
      <h2 className="text-[15px] font-semibold">{labels.title}</h2>
      <p className="mt-1 text-[13px] text-ink/55">{labels.hint}</p>
      <div className="mt-4 flex h-16 items-center gap-3 rounded-2xl px-4" style={{ background: "#0E1014" }}>
        <span className="serif text-[22px] text-white">forma<span className="text-[#C3C9FF]">.</span></span>
        <span className="h-7 w-px bg-white/15" />
        {logo ? <OrgLogo src={logo} name={name} /> : <span className="text-[13px] text-white/60">{name}</span>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className={cx("inline-flex cursor-pointer items-center rounded-xl border border-[#d9d6cb] bg-white px-4 py-2 text-[13.5px] font-medium hover:border-[#3F4CF2]", busy && "pointer-events-none opacity-50")}>
          {logo ? labels.replace : labels.upload}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} data-testid="logo-input" />
        </label>
        {logo && <button disabled={busy} onClick={async () => { setBusy(true); try { await onSave(null); } finally { setBusy(false); } }} className="rounded-xl px-3 py-2 text-[13.5px] text-[#a33a2c] hover:bg-[#f6e4e0]">{labels.remove}</button>}
      </div>
      {err && <p className="mt-2 text-[12.5px] text-[#a33a2c]">{err}</p>}
    </div>
  );
}
