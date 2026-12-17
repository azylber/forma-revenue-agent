// Rights — which images back a finding (pure, shared by the screens and the tests).
export interface EvidenceInput { asset_image_id: string | null; storage_path: string | null; image_url: string | null }
/** Which images back a finding. `originalId` is the catalog image it is compared with: the one recorded on the
 *  finding, else the one the scan that found it searched with, else the closest one by image fingerprint.
 *  An association is never invented: with none of these, the original is simply missing. */
export interface Evidence { originalId: string | null; originalFrom: "finding" | "scan" | "fingerprint" | null; found: boolean; complete: boolean; missing: ("original" | "found")[] }
export function evidenceOf(f: EvidenceInput, bestImageId: string | null, runImageId: string | null, catalog: Set<string>): Evidence {
  const pick = (id: string | null) => (id && catalog.has(id) ? id : null);
  const own = pick(f.asset_image_id), run = pick(runImageId), fp = pick(bestImageId);
  const originalId = own ?? run ?? fp;
  const found = Boolean(f.storage_path || f.image_url);
  const missing: ("original" | "found")[] = [...(originalId ? [] : ["original" as const]), ...(found ? [] : ["found" as const])];
  return { originalId, originalFrom: own ? "finding" : run ? "scan" : fp ? "fingerprint" : null, found, complete: !missing.length, missing };
}
