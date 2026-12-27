import { parseBankCsv, type ParsedImportRow } from '../lib/expenseParser';
import { runMonteCarlo, type MonteCarloParams, type MonteCarloResult } from '../lib/simulationMath';
import {
  runRealRupeeSorrStress,
  type SorrStressInput,
  type SorrStressResult,
} from '../lib/realRupeeEngine';

let csvWorker: Worker | null = null;
let mcWorker: Worker | null = null;
let reqSeq = 0;

function nextReqId(): string {
  reqSeq += 1;
  return `rw-w-${reqSeq}`;
}

function canUseWorkers(): boolean {
  return typeof window !== 'undefined' && typeof Worker !== 'undefined';
}

/**
 * Offload large HDFC/ICICI/SBI/Axis/Kotak bank CSV parsing off the main thread.
 * Falls back synchronously in Node/Vitest or environments without Web Workers.
 */
export async function parseBankCsvAsync(
  csvText: string,
  presetId: string
): Promise<ParsedImportRow[]> {
  if (!canUseWorkers() || csvText.length < 4096) {
    return parseBankCsv(csvText, presetId);
  }
  try {
    if (!csvWorker) {
      csvWorker = new Worker(new URL('../workers/csvImport.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
    const worker = csvWorker;
    const requestId = nextReqId();
    return await new Promise<ParsedImportRow[]>((resolve, reject) => {
      const onMessage = (e: MessageEvent<{ requestId: string; ok: boolean; rows?: ParsedImportRow[]; error?: string }>) => {
        if (e.data?.requestId !== requestId) return;
        worker.removeEventListener('message', onMessage);
        if (e.data.ok && e.data.rows) resolve(e.data.rows);
        else reject(new Error(e.data.error ?? 'CSV parse failed'));
      };
      worker.addEventListener('message', onMessage);
      worker.postMessage({ requestId, csvText, presetId });
    });
  } catch {
    return parseBankCsv(csvText, presetId);
  }
}

/**
 * Offload heavy multi-thousand-path Monte Carlo runs to keep UI dragging at 60 FPS.
 * Falls back to main-thread execution in Node/Vitest or small path counts.
 */
export async function runMonteCarloAsync(
  params: MonteCarloParams
): Promise<MonteCarloResult> {
  if (!canUseWorkers() || (params.paths ?? 1000) < 500) {
    return runMonteCarlo(params);
  }
  try {
    if (!mcWorker) {
      mcWorker = new Worker(new URL('../workers/monteCarlo.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
    const worker = mcWorker;
    const requestId = nextReqId();
    return await new Promise<MonteCarloResult>((resolve, reject) => {
      const onMessage = (e: MessageEvent<{ requestId: string; ok: boolean; result?: MonteCarloResult; error?: string }>) => {
        if (e.data?.requestId !== requestId) return;
        worker.removeEventListener('message', onMessage);
        if (e.data.ok && e.data.result) resolve(e.data.result);
        else reject(new Error(e.data.error ?? 'Monte Carlo failed'));
      };
      worker.addEventListener('message', onMessage);
      worker.postMessage({ requestId, kind: 'monte_carlo', params });
    });
  } catch {
    return runMonteCarlo(params);
  }
}

/**
 * Offload multi-basket Indian CPI & SORR stress testing to keep sliders at 60 FPS.
 */
export async function runRealRupeeSorrAsync(
  sorrInput: SorrStressInput
): Promise<SorrStressResult> {
  if (!canUseWorkers() || (sorrInput.paths ?? 1000) < 500) {
    return runRealRupeeSorrStress(sorrInput);
  }
  try {
    if (!mcWorker) {
      mcWorker = new Worker(new URL('../workers/monteCarlo.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
    const worker = mcWorker;
    const requestId = nextReqId();
    return await new Promise<SorrStressResult>((resolve, reject) => {
      const onMessage = (e: MessageEvent<{ requestId: string; ok: boolean; sorrResult?: SorrStressResult; error?: string }>) => {
        if (e.data?.requestId !== requestId) return;
        worker.removeEventListener('message', onMessage);
        if (e.data.ok && e.data.sorrResult) resolve(e.data.sorrResult);
        else reject(new Error(e.data.error ?? 'SORR stress run failed'));
      };
      worker.addEventListener('message', onMessage);
      worker.postMessage({ requestId, kind: 'sorr', sorrInput });
    });
  } catch {
    return runRealRupeeSorrStress(sorrInput);
  }
}
