import { Firestore, Timestamp } from '@google-cloud/firestore';
import { claimJob, deleteDuplicateJob } from '../../src/services/firestore.service';
import { claimDuplicateDecision } from '../../src/services/duplicate-detection.service';

jest.mock('@google-cloud/firestore', () => ({
  ...jest.requireActual('@google-cloud/firestore'),
  Firestore: jest.fn(),
}));

const now = Date.parse('2026-12-20T12:00:00Z');
const jobRef = 'invoice_jobs/12_34';
const markerRef = 'discarded_invoice_messages/12_34';
const payload = {
  telegramFileId: 'file',
  uploaderUsername: 'user',
  uploaderFirstName: 'user',
  chatTitle: 'group',
  receivedAt: 'today',
};
const pending = { status: 'pending_decision', duplicateOfJobId: '12_10', driveFileId: 'copy' };
const tx = { get: jest.fn(), set: jest.fn(), delete: jest.fn(), update: jest.fn() };
const db = {
  collection: (name: string) => ({ doc: (id: string) => name + '/' + id }),
  runTransaction: (fn: (t: typeof tx) => unknown) => fn(tx),
};
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(now);
  (Firestore as unknown as jest.Mock).mockImplementation(() => db);
});
afterEach(() => {
  jest.restoreAllMocks();
});

it('removes only the duplicate and sets a marker with only a 24h expiry', async () => {
  tx.get.mockResolvedValueOnce({ data: () => ({ ...pending, decisionAction: 'delete_new' }) });
  await deleteDuplicateJob(12, 34, 'copy');
  expect(tx.get).toHaveBeenCalledWith(jobRef);
  expect(tx.delete).toHaveBeenCalledTimes(1);
  expect(tx.delete).toHaveBeenCalledWith(jobRef);
  expect(tx.set).toHaveBeenCalledTimes(1);
  expect(tx.set).toHaveBeenCalledWith(markerRef, {
    expiresAt: Timestamp.fromMillis(now + 86400000),
  });
  expect(tx.update).not.toHaveBeenCalled();
});

it.each([1, 0, -1])('enforces expiry even before TTL cleanup (offset %i ms)', async (offset) => {
  tx.get
    .mockResolvedValueOnce({ exists: false })
    .mockResolvedValueOnce({ exists: true, get: () => Timestamp.fromMillis(now + offset) });
  const result = await claimJob(12, 34, payload);
  expect(tx.get).toHaveBeenLastCalledWith(markerRef);
  expect(result.claimed).toBe(offset <= 0);
  expect(tx.set).toHaveBeenCalledTimes(offset <= 0 ? 1 : 0);
});

it.each([
  { status: 'processed' },
  { sheetRowId: 2 },
  { driveFileId: 'different' },
  { decisionAction: 'keep_both' },
])('refuses a changed job %j', async (change) => {
  tx.get.mockResolvedValueOnce({
    data: () => ({ ...pending, decisionAction: 'delete_new', ...change }),
  });
  await expect(deleteDuplicateJob(12, 34, 'copy')).rejects.toThrow();
  expect(tx.delete).not.toHaveBeenCalled();
  expect(tx.set).not.toHaveBeenCalled();
});

it('blocks conflicting choices while allowing deletion retries', async () => {
  tx.get.mockResolvedValueOnce({ data: () => pending });
  await claimDuplicateDecision(12, 34, 'delete_new');
  expect(tx.update).toHaveBeenCalledWith(
    jobRef,
    expect.objectContaining({ decisionAction: 'delete_new' })
  );
  const deleting = { ...pending, decisionAction: 'delete_new' };
  tx.get
    .mockResolvedValueOnce({ data: () => deleting })
    .mockResolvedValueOnce({ data: () => deleting });
  expect(await claimDuplicateDecision(12, 34, 'keep_both')).toBeNull();
  expect(await claimDuplicateDecision(12, 34, 'delete_new')).toEqual(deleting);
});
it('does not reclaim an invoice awaiting a decision', async () => {
  tx.get.mockResolvedValueOnce({ exists: true, data: () => pending });
  expect((await claimJob(12, 34, payload)).claimed).toBe(false);
  expect(tx.update).not.toHaveBeenCalled();
});
