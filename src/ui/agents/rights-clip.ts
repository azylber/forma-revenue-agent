// Open-source CLIP (ViT-B/32, quantized) running in the reviewer's browser via transformers.js. Loaded from a
// public CDN on first use (~90 MB of model files, cached by the browser), never on page load. Costs nothing.
// Output: cosine similarity between the found image and the closest official image (−1..1). It measures how
// alike two photos LOOK (same kind of object, angle, colours); it is a signal for a person, not proof.
const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2";
export const CLIP_MODEL = "Xenova/clip-vit-base-patch32";
type Lib = { AutoProcessor: { from_pretrained: (m: string) => Promise<(img: unknown) => Promise<unknown>> }; CLIPVisionModelWithProjection: { from_pretrained: (m: string, o: Record<string, unknown>) => Promise<(i: unknown) => Promise<{ image_embeds: { data: Float32Array } }>> }; RawImage: { fromBlob: (b: Blob) => Promise<unknown> }; env: Record<string, unknown> };
let ready: Promise<{ embed: (b: Blob) => Promise<Float32Array> }> | null = null;
const memo = new Map<string, Promise<Float32Array>>();

function load() {
  if (!ready) ready = (async () => {
    const lib = (await import(/* @vite-ignore */ LIB)) as Lib;
    lib.env.allowLocalModels = false;
    const [proc, model] = await Promise.all([lib.AutoProcessor.from_pretrained(CLIP_MODEL), lib.CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: "q8" })]);
    return {
      embed: async (b: Blob) => {
        const out = await model(await proc(await lib.RawImage.fromBlob(b)));
        const v = Float32Array.from(out.image_embeds.data); let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1;
        return v.map((x) => x / n);
      },
    };
  })().catch((e) => { ready = null; throw e; });
  return ready;
}
export async function clipEmbed(key: string, blob: () => Promise<Blob>): Promise<Float32Array> {
  if (!memo.has(key)) memo.set(key, (async () => (await load()).embed(await blob()))().catch((e) => { memo.delete(key); throw e; }));
  return memo.get(key)!;
}
export const cosine = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return Math.max(-1, Math.min(1, s)); };
