// Forma Rights — demo workspace. Everything here is FICTIONAL: the brand (Halden Audio), sellers, marketplaces
// (.example domains), prices and assessments. Images are local files cropped from the approved design.
const IMG = "../assets/rights/img/";

export const BRAND = { name: "Halden Audio", owner: "Halden Audio Ltda. (fictional)", officialPrice: 249 };

export const ASSETS = [
  { id: "a1", name: "Arc headphones — hero", collection: "Arc", sku: "HA-ARC-01", kind: "Product photo", src: IMG + "headphones-original.jpg", ownership: "Photographed in-house · rights held by Halden Audio" },
  { id: "a2", name: "Arc headphones — angle", collection: "Arc", sku: "HA-ARC-01", kind: "Product photo", src: IMG + "detail-angle.jpg", ownership: "Photographed in-house" },
  { id: "a3", name: "Arc packaging", collection: "Arc", sku: "HA-ARC-PKG", kind: "Packaging", src: IMG + "detail-box.jpg", ownership: "Packaging design · registered" },
  { id: "a4", name: "Arc headband detail", collection: "Arc", sku: "HA-ARC-01", kind: "Product photo", src: IMG + "detail-band.jpg", ownership: "Photographed in-house" },
  { id: "a5", name: "Halden mark", collection: "Brand", sku: "—", kind: "Trademark", src: IMG + "detail-mark.jpg", ownership: "Trademark (fictional registration no. 000000)" },
];

export const SELLERS = [
  { id: "s1", name: "SoundHub Store", domain: "bazaarly.example", status: "unknown", cases: 2, note: "Not in the authorized list" },
  { id: "s2", name: "TrendMart Deals", domain: "trendmart.example", status: "unknown", cases: 1, note: "Ad network listing" },
  { id: "s3", name: "Capa & Cia", domain: "capaecia.example", status: "unknown", cases: 1, note: "Accessories shop" },
  { id: "s4", name: "Audio Center Oficial", domain: "audiocenter.example", status: "authorized", cases: 1, note: "Authorized reseller since 2025" },
  { id: "s5", name: "PackPrint", domain: "packprint.example", status: "unknown", cases: 1, note: "Packaging printer storefront" },
];

// classification: copyright | counterfeit | trademark | authorized | insufficient
export const CASES = [
  {
    id: "c1", priority: "high", status: "to_review", type: "counterfeit", title: "Potential counterfeit",
    subtitle: "Similar product and branding found in a marketplace listing.",
    asset: "a1", listing: IMG + "headphones-listing.jpg",
    evidence: [IMG + "headphones-listing.jpg", IMG + "detail-angle.jpg", IMG + "detail-box.jpg", IMG + "detail-band.jpg", IMG + "detail-mark.jpg"],
    marketplace: "Bazaarly", seller: "s1", price: 59.9, url: "https://bazaarly.example/item/88231904",
    discovered: "2026-11-26T09:14:00-03:00",
    summary: "Same product design, branding and visual identity. Not an authorized seller and significant price difference from the official store.",
    assessment: { label: "Suspected counterfeit", confidence: "Moderate", reasons: ["Product silhouette, earcup finish and the double-slash mark match the protected design.", "Seller is not on the authorized list.", "Listed at US$ 59.90 vs US$ 249 official price (−76%)."], caveats: ["The listing photo is a different photograph, so perceptual hashes give a weak match — design similarity was judged visually.", "A physical test purchase would be needed to confirm a counterfeit."] },
    next: "Request a test purchase or more evidence before preparing a marketplace report.",
    timeline: [["2026-11-26T09:14", "Listing discovered (demo scan)"], ["2026-11-26T09:15", "Fingerprints computed and compared"], ["2026-11-26T09:16", "Seller checked against authorized list: not found"]],
  },
  {
    id: "c2", priority: "high", status: "to_review", type: "copyright", title: "Potential copyright infringement",
    subtitle: "Your product photograph reused in a third-party ad.",
    asset: "a1", listing: IMG + "listing-photo-reuse.jpg", evidence: [IMG + "listing-photo-reuse.jpg"],
    marketplace: "TrendMart ads", seller: "s2", price: 149.0, url: "https://trendmart.example/p/arc-wireless",
    discovered: "2026-11-25T18:02:00-03:00",
    summary: "The ad uses your Arc hero photograph, cropped and recoloured with a discount banner. The seller is not authorized.",
    assessment: { label: "Potential copyright infringement", confidence: "High", reasons: ["Near-copy of the protected photograph: crop, colour shift and an added banner.", "Seller is not on the authorized list."], caveats: ["Using the photo does not by itself mean the product is counterfeit.", "Confirm no license was granted (e.g. to an agency)."] },
    next: "Approve for enforcement preparation if no license exists.",
    timeline: [["2026-11-25T18:02", "Ad discovered (demo scan)"], ["2026-11-25T18:03", "Near-copy detected by perceptual hash"]],
  },
  {
    id: "c3", priority: "medium", status: "investigating", type: "trademark", title: "Potential trademark misuse",
    subtitle: "The Halden mark appears on third-party accessories.",
    asset: "a5", listing: IMG + "listing-mark.jpg", evidence: [IMG + "listing-mark.jpg"],
    marketplace: "Capa & Cia store", seller: "s3", price: 19.9, url: "https://capaecia.example/earpads-arc",
    discovered: "2026-11-24T11:40:00-03:00", reviewer: "Marina (legal)",
    summary: "Earpad covers carry a mark that closely resembles the Halden double-slash mark, mirrored and slightly rotated.",
    assessment: { label: "Potential trademark misuse", confidence: "Moderate", reasons: ["Mark shape closely resembles the registered mark."], caveats: ["Compatible-accessory descriptions can be lawful; the mark itself is the issue to verify."] },
    next: "Legal review of the mark usage.",
    timeline: [["2026-11-24T11:40", "Listing discovered (demo scan)"], ["2026-11-24T15:10", "Assigned to Marina (legal)"]],
  },
  {
    id: "c4", priority: "medium", status: "investigating", type: "copyright", title: "Packaging image reused",
    subtitle: "Your packaging photo appears on a printer's storefront.",
    asset: "a3", listing: IMG + "listing-box.jpg", evidence: [IMG + "listing-box.jpg"],
    marketplace: "PackPrint", seller: "s5", price: null, url: "https://packprint.example/portfolio/arc-box",
    discovered: "2026-11-22T08:30:00-03:00",
    summary: "The packaging photograph is used as a portfolio example by a printing company.",
    assessment: { label: "Insufficient evidence", confidence: "Low", reasons: ["Near-copy of the packaging photo."], caveats: ["The printer may have produced the real packaging and have permission to show it."] },
    next: "Ask the supplier team whether PackPrint is a known vendor.",
    timeline: [["2026-11-22T08:30", "Image found (demo scan)"]],
  },
  {
    id: "c5", priority: "low", status: "enforcement", type: "copyright", title: "Product photo on unauthorized store",
    subtitle: "Evidence package approved; takedown draft awaiting submission.",
    asset: "a1", listing: IMG + "listing-photo-reuse.jpg", evidence: [IMG + "listing-photo-reuse.jpg"],
    marketplace: "Bazaarly", seller: "s1", price: 64.9, url: "https://bazaarly.example/item/88114420",
    discovered: "2026-11-18T10:05:00-03:00", reviewer: "Marina (legal)",
    summary: "Same reused photograph as another case from this seller.",
    assessment: { label: "Potential copyright infringement", confidence: "High", reasons: ["Near-copy of the protected photograph."], caveats: [] },
    next: "Submit the approved notice through the marketplace's own reporting form.",
    timeline: [["2026-11-18T10:05", "Listing discovered (demo scan)"], ["2026-11-19T09:00", "Approved for enforcement preparation by Marina (legal)"]],
  },
  {
    id: "c6", priority: "low", status: "resolved", type: "authorized", title: "Authorized reseller",
    subtitle: "Match confirmed as an authorized seller.",
    asset: "a1", listing: IMG + "headphones-original.jpg", evidence: [IMG + "headphones-original.jpg"],
    marketplace: "Audio Center", seller: "s4", price: 249, url: "https://audiocenter.example/halden-arc",
    discovered: "2026-11-15T14:20:00-03:00",
    summary: "Identical photograph used by an authorized reseller at the official price.",
    assessment: { label: "Authorized use", confidence: "High", reasons: ["Seller is on the authorized list.", "Official price."], caveats: [] },
    next: "No action.",
    timeline: [["2026-11-15T14:20", "Listing discovered (demo scan)"], ["2026-11-15T14:30", "Seller marked as authorized"]],
  },
];

export const STATUS = { to_review: "To review", investigating: "Investigating", enforcement: "Enforcement", resolved: "Resolved", dismissed: "Dismissed" };
export const REVIEWERS = ["Unassigned", "Marina (legal)", "Rafael (brand)", "Forma analyst"];

export const SOURCES = [
  { id: "web", name: "Reverse image search (Google Cloud Vision Web Detection)", state: "Planned · not connected" },
  { id: "mkt", name: "Official marketplace APIs", state: "Planned · not connected" },
  { id: "apify", name: "Licensed crawling provider (e.g. Apify)", state: "Under evaluation" },
  { id: "manual", name: "Manual URL submission", state: "Available in this demo" },
];
