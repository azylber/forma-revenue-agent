// Revenue attribution: an order counts for a campaign only if the customer received the message
// and ordered within the attribution window (last-touch). Everything else stays unattributed.
import type { DeliveryRecord, Order } from "./types";

export const ATTRIBUTION_WINDOW_DAYS = 7;

export function attributeOrders(orders: Order[], deliveries: DeliveryRecord[], windowDays = ATTRIBUTION_WINDOW_DAYS): Map<string, string> {
  const byCustomer = new Map<string, DeliveryRecord[]>();
  for (const d of deliveries) {
    if (!d.sentAt || (d.status !== "entregue" && d.status !== "lida")) continue;
    const l = byCustomer.get(d.customerId);
    if (l) l.push(d);
    else byCustomer.set(d.customerId, [d]);
  }
  const result = new Map<string, string>(); // orderId -> campaignId
  for (const o of orders) {
    const ds = byCustomer.get(o.customerId);
    if (!ds) continue;
    const orderTime = new Date(o.date.length === 10 ? o.date + "T23:59:59Z" : o.date).getTime();
    let best: DeliveryRecord | undefined;
    for (const d of ds) {
      const t = new Date(d.sentAt!).getTime();
      if (t <= orderTime && orderTime - t <= windowDays * 86_400_000 && (!best || t > new Date(best.sentAt!).getTime())) best = d;
    }
    if (best) result.set(o.id, best.campaignId);
  }
  return result;
}
