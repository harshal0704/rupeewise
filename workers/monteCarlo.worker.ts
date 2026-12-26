import { runMonteCarlo, type MonteCarloParams, type MonteCarloResult } from '../lib/simulationMath';

export interface MonteCarloWorkerRequest {
  requestId: string;
  params: MonteCarloParams;
}

export interface MonteCarloWorkerResponse {
  requestId: string;
  ok: boolean;
  result?: MonteCarloResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<MonteCarloWorkerRequest>) => {
  const { requestId, params } = event.data;
  try {
    const result = runMonteCarlo(params);
    const response: MonteCarloWorkerResponse = { requestId, ok: true, result };
    self.postMessage(response);
  } catch (err) {
    const response: MonteCarloWorkerResponse = {
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : 'Monte Carlo simulation failed',
    };
    self.postMessage(response);
  }
};
