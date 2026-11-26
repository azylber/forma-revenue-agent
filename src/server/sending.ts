// Durable, idempotent campaign sending worker. Runs inside a background job (see supabase job_queue),
// never in a request handler. Safe to crash and re-run: each delivery row is claimed, sent at most once
// (wamid stored), and every send re-checks consent, emergency stop and budget at send time.
import type { DeliveryRecord } from "../domain/types";
import { MetaApiError } from "./whatsapp/client";

export interface SendRepo {
  /** Atomically claims up to `limit` pending rows (SELECT … FOR UPDATE SKIP LOCKED in Postgres). */
  claimPending(campaignId: string, limit: number): Promise<(DeliveryRecord & { attempts: number; wamid?: string })[]>;
  markSent(key: string, wamid: string, at: string): Promise<void>;
  markFailed(key: string, reason: string, permanent: boolean, retryAt?: string): Promise<void>;
  release(key: string, retryAt: string): Promise<void>;
  isStillEligible(customerId: string): Promise<boolean>; // consent/opt-out/suppression re-check
  workspaceState(): Promise<{ emergencyStop: boolean; campaignPaused: boolean; spentThisMonth: number; monthlyBudget: number }>;
  audit(event: string, data: Record<string, unknown>): Promise<void>;
}

export interface Transport {
  send(d: DeliveryRecord): Promise<{ wamid: string }>;
}

export type ErrorClass = { retry: boolean; permanent: boolean; pauseWorkspace?: boolean; reason: string };

/** Classifies Cloud API errors. Codes from Meta's WhatsApp error code reference. */
export function classifyError(e: unknown): ErrorClass {
  if (e instanceof MetaApiError) {
    const c = e.code ?? 0;
    if (c === 130429 || c === 131056 || c === 80007 || c === 4 || c === 131048) return { retry: true, permanent: false, reason: `Limite de envio da Meta (${c})` };
    if (c === 190 || c === 10 || c === 200) return { retry: false, permanent: true, pauseWorkspace: true, reason: "Credencial do WhatsApp inválida ou sem permissão" };
    if (c === 131050) return { retry: false, permanent: true, reason: "Cliente bloqueou mensagens de marketing" };
    if (c === 131026) return { retry: false, permanent: true, reason: "Número não pode receber a mensagem" };
    if (c === 131047) return { retry: false, permanent: true, reason: "Fora da janela de 24h" };
    if (c === 132000 || c === 132001 || c === 132015 || c === 132016) return { retry: false, permanent: true, reason: "Problema no modelo de mensagem" };
    if (e.httpStatus >= 500) return { retry: true, permanent: false, reason: `Erro temporário da Meta (${e.httpStatus})` };
    return { retry: false, permanent: true, reason: e.message };
  }
  return { retry: true, permanent: false, reason: (e as Error)?.message ?? "Erro de rede" };
}

export function backoffMs(attempt: number, rand = Math.random): number {
  const base = Math.min(15 * 60_000, 2 ** attempt * 1_000);
  return Math.round(base / 2 + rand() * (base / 2));
}

/** Simple token bucket per phone number (Cloud API throughput is per business phone number). */
export class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(private ratePerSec: number, private capacity = ratePerSec, private clock = () => Date.now()) {
    this.tokens = capacity;
    this.last = clock();
  }
  take(): number {
    const now = this.clock();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.ratePerSec);
    this.last = now;
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return 0;
    }
    return Math.ceil(((1 - this.tokens) / this.ratePerSec) * 1000);
  }
}

export interface BatchResult { sent: number; failed: number; retried: number; skipped: number; stoppedReason?: string }

export async function runSendBatch(opts: {
  campaignId: string;
  repo: SendRepo;
  transport: Transport;
  costPerMessage: number;
  maxAttempts?: number;
  batchSize?: number;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  limiter?: TokenBucket;
}): Promise<BatchResult> {
  const { repo, transport } = opts;
  const now = opts.now ?? (() => new Date());
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const maxAttempts = opts.maxAttempts ?? 5;
  const result: BatchResult = { sent: 0, failed: 0, retried: 0, skipped: 0 };

  const state = await repo.workspaceState();
  if (state.emergencyStop) return { ...result, stoppedReason: "Parada de emergência ativa" };
  if (state.campaignPaused) return { ...result, stoppedReason: "Campanha pausada" };
  let spent = state.spentThisMonth;

  const batch = await repo.claimPending(opts.campaignId, opts.batchSize ?? 50);
  for (const d of batch) {
    if (d.wamid) { result.skipped++; continue; } // already accepted by Meta in a previous run
    if (spent + opts.costPerMessage > state.monthlyBudget) {
      await repo.release(d.idempotencyKey, now().toISOString());
      await repo.audit("envio_bloqueado_orcamento", { campaignId: opts.campaignId });
      return { ...result, stoppedReason: "Orçamento mensal atingido" };
    }
    if (!(await repo.isStillEligible(d.customerId))) {
      await repo.markFailed(d.idempotencyKey, "Cliente não está mais elegível (consentimento/opt-out)", true);
      result.skipped++;
      continue;
    }
    if (opts.limiter) {
      const wait = opts.limiter.take();
      if (wait) await sleep(wait);
    }
    try {
      const { wamid } = await transport.send(d);
      await repo.markSent(d.idempotencyKey, wamid, now().toISOString());
      spent += opts.costPerMessage;
      result.sent++;
    } catch (e) {
      const cls = classifyError(e);
      if (cls.pauseWorkspace) {
        await repo.release(d.idempotencyKey, now().toISOString());
        await repo.audit("integracao_whatsapp_falhou", { campaignId: opts.campaignId, reason: cls.reason });
        return { ...result, stoppedReason: cls.reason };
      }
      if (cls.retry && d.attempts + 1 < maxAttempts) {
        await repo.release(d.idempotencyKey, new Date(now().getTime() + backoffMs(d.attempts + 1)).toISOString());
        result.retried++;
      } else {
        await repo.markFailed(d.idempotencyKey, cls.reason, true);
        result.failed++;
      }
    }
  }
  return result;
}
