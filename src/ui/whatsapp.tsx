import type { CampaignMedia, MessageTemplate } from "../domain/types";
import { Icon } from "./icons";
import { cx } from "./ui";

/** Realistic WhatsApp template preview (business-initiated message with media header, footer and buttons). */
export function WhatsAppPreview({ business, text, template, time = "11:00", className, bare, media, mediaUrl, buttons }: {
  business: string; text: string; template?: MessageTemplate; time?: string; className?: string; bare?: boolean;
  media?: CampaignMedia; mediaUrl?: string; buttons?: { type: "quick_reply" | "url"; text: string }[];
}) {
  const btns = buttons ?? template?.buttons ?? [];
  const bubbles = (
    <>
      <div className="max-w-[94%] overflow-hidden rounded-lg rounded-tl-none bg-white text-[13.5px] leading-snug text-[#111b21] shadow-sm">
        {media && (
          <div className="relative flex aspect-[16/10] items-center justify-center bg-[#dfe5e7] text-[#54656f]">
            {mediaUrl && media.type === "image" ? <img src={mediaUrl} alt="" className="h-full w-full object-cover" /> : mediaUrl && media.type === "video" ? <video src={mediaUrl} className="h-full w-full object-cover" muted /> : <Icon name={media.type === "image" ? "image" : "video"} size={30} />}
            {media.type === "video" && <span className="absolute flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white"><Icon name="play" size={18} /></span>}
          </div>
        )}
        <div className="px-2.5 pb-1.5 pt-2">
          <p className="whitespace-pre-wrap break-words">{text}</p>
          {template?.footer && <p className="mt-1.5 text-[11.5px] text-[#667781]">{template.footer}</p>}
          <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-[#667781]">{time} <Icon name="check" size={12} /></div>
        </div>
      </div>
      {btns.map((b) => (
        <div key={b.text} className="mt-1 flex max-w-[94%] items-center justify-center gap-1.5 rounded-lg bg-white py-2 text-center text-[13.5px] font-medium text-[#027eb5] shadow-sm">
          <Icon name={b.type === "url" ? "link" : "arrowLeft"} size={14} /> {b.text}
        </div>
      ))}
    </>
  );
  if (bare) return <div className={cx("text-left", className)} aria-label="Pré-visualização no WhatsApp">{bubbles}</div>;
  return (
    <div className={cx("mx-auto w-full max-w-[340px] overflow-hidden rounded-[28px] border-[6px] border-ink bg-ink shadow-xl", className)} aria-label="Pré-visualização no WhatsApp">
      <div className="flex items-center gap-2.5 bg-[#1f2c33] px-3.5 py-2.5 text-white">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-paper text-[13px] font-bold text-ink">{business[0]}</div>
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1 truncate text-[13.5px] font-medium">
            {business}
            <svg width="13" height="13" viewBox="0 0 24 24" aria-label="Conta comercial verificada"><circle cx="12" cy="12" r="10" fill="#25d366" /><path d="M7 12.5l3 3 7-7" stroke="#fff" strokeWidth="2.4" fill="none" /></svg>
          </div>
          <div className="text-[11px] text-white/60">Conta comercial</div>
        </div>
      </div>
      <div className="wa-bg min-h-[300px] px-3 py-4">
        <div className="mx-auto mb-3 w-fit rounded-md bg-white/80 px-2 py-0.5 text-[10.5px] text-ink/60">HOJE</div>
        {bubbles}
      </div>
    </div>
  );
}
