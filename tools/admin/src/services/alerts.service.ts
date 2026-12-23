/**
 * System alerts for the admin portal
 * Aggregates worker liveness + recent issues from Firestore
 */

import { Firestore } from '@google-cloud/firestore';
import { GoogleAuth } from 'google-auth-library';
import { INVOICE_JOBS_COLLECTION } from '../../../../shared/collections';
import { toMillis } from '../utils/timestamp';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface SystemAlert {
  id: string;
  severity: AlertSeverity;
  type: string;
  title: string;
  message: string;
  timestamp: string | null;
  metadata?: Record<string, unknown>;
}

const JOB_SCAN_LIMIT = 150;
const LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

type WorkerStatus = 'unconfigured' | 'unreachable' | 'unknown' | 'unhealthy' | 'healthy';

async function checkWorker(url: string): Promise<{ status: WorkerStatus; version: string | null }> {
  if (!url) {
    return { status: 'unconfigured', version: null };
  }
  try {
    const client = await new GoogleAuth().getIdTokenClient(url);
    const { data } = await client.request<{ status?: string; version?: string }>({
      url: url + '/health',
      timeout: 8000,
    });
    const status = data?.status === 'healthy' ? 'healthy' : data?.status ? 'unhealthy' : 'unknown';
    return { status, version: typeof data?.version === 'string' ? data.version : null };
  } catch {
    return { status: 'unreachable', version: null };
  }
}

export class AlertsService {
  constructor(private firestore: Firestore) {}

  async getAlerts() {
    const workerUrl = process.env.WORKER_URL?.trim().replace(/\/$/, '') || '';
    const [worker, snapshot] = await Promise.all([
      checkWorker(workerUrl),
      this.firestore
        .collection(INVOICE_JOBS_COLLECTION)
        .orderBy('createdAt', 'desc')
        .limit(JOB_SCAN_LIMIT)
        .get(),
    ]);
    const now = Date.now();
    const timestamp = new Date(now).toISOString();
    const alerts: SystemAlert[] = [];
    const recentLlmJobs: Array<{
      jobId: string;
      vendorName: string | null;
      chatTitle: string;
      llmProvider: string | null;
      createdAt: string | null;
    }> = [];
    const llmStats = {
      scannedJobs: snapshot.docs.length,
      processedCount: 0,
      openaiCount: 0,
      ocrFailed: 0,
      ocrRetries: 0,
      lastOpenAiAt: null as string | null,
    };

    if (worker.status === 'unconfigured') {
      alerts.push({
        id: 'worker-url-missing',
        severity: 'info',
        type: 'worker_url_missing',
        title: 'Worker URL not configured',
        message: 'Set WORKER_URL in tools/admin/.env to check worker availability.',
        timestamp: null,
      });
    } else if (worker.status !== 'healthy') {
      const unreachable = worker.status === 'unreachable';
      alerts.push({
        id: 'worker-' + worker.status,
        severity: worker.status === 'unknown' ? 'warning' : 'critical',
        type: 'worker_' + worker.status,
        title: unreachable ? 'Worker health check failed' : 'Worker did not report healthy status',
        message: unreachable
          ? 'Check WORKER_URL, network connectivity and Cloud Run invoker permissions.'
          : 'Check the worker health response and deployment logs.',
        timestamp: null,
      });
    }

    for (const doc of snapshot.docs) {
      const job = doc.data();
      const created = toMillis(job.createdAt);
      const createdAt = created > 0 ? new Date(created).toISOString() : null;
      if (job.status === 'processed' && job.lastStep !== 'rejected') {
        llmStats.processedCount++;
        if (job.llmProvider === 'openai') {
          llmStats.openaiCount++;
          llmStats.lastOpenAiAt ??= createdAt;
        }
        if (recentLlmJobs.length < 15) {
          recentLlmJobs.push({
            jobId: doc.id,
            vendorName: job.vendorName ?? null,
            chatTitle: job.chatTitle || '',
            llmProvider: job.llmProvider ?? null,
            createdAt,
          });
        }
      }

      // The worker records the stage on both retry and terminal failure.
      // The stage alone cannot establish an OpenAI outage.
      const updated = toMillis(job.updatedAt) || created;
      if (!updated || updated < now - LOOKBACK_MS) {
        continue;
      }
      const ocr = job.lastStep === 'llm';
      const retry = job.status === 'pending_retry';
      if (job.status !== 'failed' && !(ocr && retry)) {
        continue;
      }
      if (ocr) {
        if (retry) {
          llmStats.ocrRetries++;
        } else {
          llmStats.ocrFailed++;
        }
      }
      alerts.push({
        id: (retry ? 'retry-' : 'failed-') + doc.id,
        severity: 'warning',
        type: retry ? 'ocr_retry' : ocr ? 'ocr_failed' : 'job_failed',
        title: retry
          ? 'Invoice OCR awaiting retry'
          : ocr
            ? 'Invoice OCR step failed'
            : 'Invoice processing failed',
        message:
          'Job ' +
          doc.id +
          ' · Step ' +
          (job.lastStep || 'unknown') +
          '. Check worker logs for details.',
        timestamp: new Date(updated).toISOString(),
        metadata: { jobId: doc.id, lastStep: job.lastStep },
      });
    }
    const criticalCount = alerts.filter((a) => a.severity === 'critical').length;
    const warningCount = alerts.filter((a) => a.severity === 'warning').length;
    const alertCount = criticalCount + warningCount;
    return {
      summary: { alertCount, criticalCount, warningCount, hasIssues: alertCount > 0 },
      worker,
      llmStats,
      alerts,
      recentLlmJobs,
      timestamp,
    };
  }
}
