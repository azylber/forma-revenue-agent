// WhatsApp customer service window (shared by server sending rules and the inbox UI).
/** WhatsApp customer service window: free-form replies only within 24h of the customer's last message. */
export function serviceWindow(lastInboundAt: string | undefined, now: Date): { open: boolean; closesAt?: string; minutesLeft?: number } {
  if (!lastInboundAt) return { open: false };
  const closes = new Date(lastInboundAt).getTime() + 24 * 3_600_000;
  const left = Math.floor((closes - now.getTime()) / 60_000);
  return left > 0 ? { open: true, closesAt: new Date(closes).toISOString(), minutesLeft: left } : { open: false, closesAt: new Date(closes).toISOString() };
}
