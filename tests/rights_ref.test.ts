// 31/12/2026 (Adriano): um achado de 28/12, de busca por endereço de imagem feita antes de a imagem buscada passar a
// ser guardada, aparecia na Fila de revisão sem "sua imagem". A referência é recuperada pelo endereço gravado na busca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { refFromAddress, runReference, type RefRun } from "../src/server/rights/ref";
import type { Db } from "../src/server/agents/http";

const WS = "73033b62-616f-4a97-a2cc-4e4a09358e80";
const URL1 = "https://images.example.com/is/image/x/LU9CISS_074028_1?wid=1080&fmt=webp";
function fakeDb(runs: RefRun[], stored: Map<string, Uint8Array> = new Map()) {
  const patches: { id: string; path: unknown }[] = []; const selects: string[] = [];
  const db = {
    upload: async (path: string, bytes: Uint8Array) => { if (stored.has(path)) throw new Error("exists"); stored.set(path, bytes); },
    download: async (path: string) => { const b = stored.get(path); if (!b) throw new Error("missing"); return { bytes: b, type: "image/webp" }; },
    select: async (q: string) => { selects.push(q); return runs; },
    update: async (_t: string, filter: string, patch: { summary: { upload_path?: unknown } }) => { patches.push({ id: /id=eq\.([^&]+)/.exec(filter)![1], path: patch.summary.upload_path }); },
  } as unknown as Db;
  return { db, patches, stored, selects };
}

test("busca antiga por endereço de imagem: a imagem buscada é baixada uma vez, guardada e gravada em todas as buscas do mesmo endereço", async () => {
  const vision: RefRun = { id: "r1", source_kind: "image_url", query: URL1, summary: { counts: { similar: 15 } } };
  const lens: RefRun = { id: "r2", source_kind: "image_url", query: URL1, summary: { via: "treg" } };
  assert.ok(refFromAddress(vision));
  const { db, patches, stored, selects } = fakeDb([vision, lens]);
  let fetched = 0;
  const got = await runReference(db, WS, vision, async (u) => { fetched++; assert.equal(u, URL1); return { bytes: new Uint8Array([1, 2, 3]), type: "image/webp" }; });
  assert.deepEqual([...got!.bytes], [1, 2, 3]); assert.equal(fetched, 1);
  const [path] = [...stored.keys()];
  assert.match(path, new RegExp(`^${WS}/rights/ref-[0-9a-f]{32}\\.webp$`));
  assert.deepEqual(patches, [{ id: "r1", path }, { id: "r2", path }], "as duas buscas do mesmo clique ganham a mesma referência");
  assert.match(selects[0], new RegExp(`workspace_id=eq\\.${WS}`), "só buscas desta empresa");
  // depois de gravada, vem do arquivo guardado, sem baixar de novo
  const again = await runReference(db, WS, { ...vision, summary: { upload_path: path } }, async () => { throw new Error("não deveria baixar"); });
  assert.deepEqual([...again!.bytes], [1, 2, 3]);
});

test("referência: busca por palavras sem imagem não tem referência; arquivo de outra empresa é recusado; endereço fora do ar vira erro, não imagem vazia", async () => {
  const { db } = fakeDb([]);
  assert.equal(await runReference(db, WS, { id: "k", source_kind: "keywords", query: "osklen outlet", summary: {} }), null);
  assert.equal(refFromAddress({ source_kind: "image_url", query: "http://sem-https.example.com/a.jpg", summary: {} }), false);
  await assert.rejects(runReference(db, WS, { id: "x", source_kind: "image_url", query: URL1, summary: { upload_path: "outra-empresa/rights/ref-a.webp" } }));
  await assert.rejects(runReference(db, WS, { id: "y", source_kind: "image_url", query: URL1, summary: {} }, async () => { throw new Error("404"); }), /no longer available/);
});
