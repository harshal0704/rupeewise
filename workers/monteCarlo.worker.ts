import { runMonteCarlo, type MonteCarloParams, type MonteCarloResult } from '../lib/simulationMath';
import {
  runRealRupeeSorrStress,
  type SorrStressInput,
  type SorrStressResult,
} from '../lib/realRupeeEngine';

export type MonteCarloWorkerRequest =
  | { requestId: string; kind?: 'monte_carlo'; params: MonteCarloParams }
  | { requestId: string; kind: 'sorr'; sorrInput: SorrStressInput };

export interface MonteCarloWorkerResponse {
  requestId: string;
  ok: boolean;
  result?: MonteCarloResult;
  sorrResult?: SorrStressResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<MonteCarloWorkerRequest>) => {
  const data = event.data;
  try {
    if (data.kind === 'sorr') {
      const sorrResult = runRealRupeeSorrStress(data.sorrInput);
      const response: MonteCarloWorkerResponse = { requestId: data.requestId, ok: true, sorrResult };
      self.postMessage(response);
      return;
    }
    const result = runMonteCarlo(data.params);
    const response: MonteCarloWorkerResponse = { requestId: data.requestId, ok: true, result };
    self.postMessage(response);
  } catch (err) {
    const response: MonteCarloWorkerResponse = {
      requestId: data.requestId,
      ok: false,
      error: err instanceof Error ? err.message : 'Simulation failed',
    };
    self.postMessage(response);
  }
};
