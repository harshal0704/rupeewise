import { parseBankCsv, type ParsedImportRow } from '../lib/expenseParser';

export interface CsvImportRequest {
  requestId: string;
  csvText: string;
  presetId: string;
}

export interface CsvImportResponse {
  requestId: string;
  ok: boolean;
  rows?: ParsedImportRow[];
  error?: string;
}

self.onmessage = (event: MessageEvent<CsvImportRequest>) => {
  const { requestId, csvText, presetId } = event.data;
  try {
    const rows = parseBankCsv(csvText, presetId);
    const response: CsvImportResponse = { requestId, ok: true, rows };
    self.postMessage(response);
  } catch (err) {
    const response: CsvImportResponse = {
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to parse CSV',
    };
    self.postMessage(response);
  }
};
