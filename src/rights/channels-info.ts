// Marketplace and paid-ad sources of Rights, as the screens show them. The server side of each is in
// src/server/rights/channels.ts; a test keeps the two lists equal.
export interface ChannelInfo { id: string; label: string; /** Searched through Google's index of this site, not the marketplace's own search. */ viaGoogle?: string; estUsd: number }
export const CHANNEL_INFO: ChannelInfo[] = [
  { id: "google_shopping", label: "Google Shopping", estUsd: 0.002 },
  { id: "meta_ads", label: "Anúncios da Meta", estUsd: 0.0015 },
  { id: "amazon", label: "Amazon", estUsd: 0.004 },
  { id: "tiktok_shop", label: "TikTok Shop", estUsd: 0.001 },
  { id: "shopee", label: "Shopee", viaGoogle: "shopee.com.br", estUsd: 0.001 },
  { id: "mercadolivre_web", label: "Mercado Livre", viaGoogle: "mercadolivre.com.br", estUsd: 0.001 },
  { id: "aliexpress", label: "AliExpress", viaGoogle: "aliexpress.com", estUsd: 0.001 },
  { id: "temu", label: "Temu", viaGoogle: "temu.com", estUsd: 0.001 },
  { id: "shein", label: "Shein", viaGoogle: "shein.com", estUsd: 0.001 },
  { id: "alibaba", label: "Alibaba", viaGoogle: "alibaba.com", estUsd: 0.001 },
];
