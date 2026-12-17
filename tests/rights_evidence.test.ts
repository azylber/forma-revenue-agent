import { test } from "node:test";
import assert from "node:assert/strict";
import { evidenceOf } from "../src/agents/rights-evidence";

const catalog = new Set(["img-a", "img-b"]);
const f = (o: Partial<{ asset_image_id: string | null; storage_path: string | null; image_url: string | null }> = {}) => ({ asset_image_id: null, storage_path: null, image_url: null, ...o });

test("ocorrência sem imagem original: evidência incompleta, nada é inventado", () => {
  const e = evidenceOf(f({ image_url: "https://x.test/a.jpg" }), null, null, catalog);
  assert.deepEqual([e.originalId, e.originalFrom, e.complete, e.missing], [null, null, false, ["original"]]);
  const none = evidenceOf(f(), null, null, catalog);
  assert.deepEqual(none.missing, ["original", "found"]);
});

test("a imagem original vem do próprio achado, depois da varredura que o encontrou, depois da impressão digital", () => {
  assert.equal(evidenceOf(f({ asset_image_id: "img-a", storage_path: "ws/rights/found-1.jpg" }), "img-b", "img-b", catalog).originalFrom, "finding");
  const old = evidenceOf(f({ image_url: "https://x.test/a.jpg" }), null, "img-b", catalog);
  assert.deepEqual([old.originalId, old.originalFrom, old.complete], ["img-b", "scan", true], "registro antigo recupera a imagem usada na varredura");
  assert.equal(evidenceOf(f({ image_url: "https://x.test/a.jpg" }), "img-a", null, catalog).originalFrom, "fingerprint");
  // imagem apagada do catálogo não conta como evidência
  assert.equal(evidenceOf(f({ asset_image_id: "apagada", image_url: "https://x.test/a.jpg" }), null, null, catalog).complete, false);
});
