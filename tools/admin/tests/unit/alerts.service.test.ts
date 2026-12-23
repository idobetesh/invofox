import type { Firestore } from '@google-cloud/firestore';
import { AlertsService } from '../../src/services/alerts.service';

const mockRequest = jest.fn();
jest.mock('google-auth-library', () => ({
  GoogleAuth: jest.fn(() => ({ getIdTokenClient: async () => ({ request: mockRequest }) })),
}));

const original = process.env.WORKER_URL;
const recent = new Date();
const old = new Date(Date.now() - 8 * 86400000);
function alerts(...jobs: Record<string, unknown>[]) {
  const query = {
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    get: async () => ({ docs: jobs.map((job, i) => ({ id: String(i), data: () => job })) }),
  };
  const service = new AlertsService({ collection: () => query } as unknown as Firestore);
  const result = service.getAlerts();
  expect(query.orderBy).toHaveBeenCalledWith('createdAt', 'desc');
  expect(query.limit).toHaveBeenCalledWith(150);
  return result;
}

beforeEach(() => {
  process.env.WORKER_URL = 'https://worker.example.com/';
  mockRequest.mockReset().mockResolvedValue({ data: { status: 'healthy', version: 'abc123' } });
});
afterEach(() => {
  if (original === undefined) {
    delete process.env.WORKER_URL;
  } else {
    process.env.WORKER_URL = original;
  }
});

test('normal worker response and consecutive OpenAI jobs produce no warnings', async () => {
  const job = { status: 'processed', llmProvider: 'openai', createdAt: recent };
  const result = await alerts(
    ...Array(6).fill(job),
    { ...job, llmProvider: 'gemini' },
    { ...job, llmProvider: undefined },
    { ...job, lastStep: 'rejected' }
  );
  expect(mockRequest).toHaveBeenCalledWith({
    url: 'https://worker.example.com/health',
    timeout: 8000,
  });
  expect(result.worker).toEqual({ status: 'healthy', version: 'abc123' });
  expect(result.alerts).toEqual([]);
  expect(result.llmStats).toMatchObject({
    scannedJobs: 9,
    processedCount: 8,
    openaiCount: 6,
    lastOpenAiAt: recent.toISOString(),
  });
});
test('legacy Gemini health and fallback metadata do not indicate current OCR failures', async () => {
  mockRequest.mockResolvedValue({ data: { status: 'healthy', gemini: { status: 'unavailable' } } });
  const result = await alerts({
    status: 'processed',
    llmProvider: 'openai',
    llmFallbackFrom: 'gemini',
    createdAt: recent,
  });
  expect(result.summary.hasIssues).toBe(false);
});
test('separates OCR failures and pending retries from other failures, using updatedAt', async () => {
  const failed = { status: 'failed', lastStep: 'llm', createdAt: old, lastError: 'private error' };
  const result = await alerts(
    { ...failed, updatedAt: recent },
    { ...failed, createdAt: recent, status: 'pending_retry' },
    failed,
    { ...failed, lastStep: 'sheets', createdAt: recent },
    { ...failed, lastStep: 'download', createdAt: recent, status: 'pending_retry' }
  );
  expect(result.llmStats).toMatchObject({
    scannedJobs: 5,
    processedCount: 0,
    ocrFailed: 1,
    ocrRetries: 1,
  });
  expect(result.alerts.map((a) => a.type)).toEqual(['ocr_failed', 'ocr_retry', 'job_failed']);
  expect(result.summary.warningCount).toBe(3);
  expect(JSON.stringify(result)).not.toContain('private error');
});
test('missing URL leaves job monitoring available without probing a provider', async () => {
  delete process.env.WORKER_URL;
  const result = await alerts();
  expect(result.worker.status).toBe('unconfigured');
  expect(result.summary.hasIssues).toBe(false);
  expect(mockRequest).not.toHaveBeenCalled();
});
test('unreachable worker still returns job findings without exposing auth errors', async () => {
  mockRequest.mockRejectedValue(new Error('sensitive credentials'));
  const data = await alerts({ status: 'failed', lastStep: 'llm', createdAt: recent });
  expect(data.summary).toMatchObject({ criticalCount: 1, warningCount: 1 });
  expect(data.worker.status).toBe('unreachable');
  expect(JSON.stringify(data)).not.toContain('sensitive');
});
test.each([
  ['unhealthy', 'unhealthy'],
  [undefined, 'unknown'],
])('worker status %s does not imply healthy OCR', async (status, expected) => {
  mockRequest.mockResolvedValue({ data: { status } });
  const result = await alerts();
  expect(result.worker.status).toBe(expected);
  expect(result.summary.hasIssues).toBe(true);
});
