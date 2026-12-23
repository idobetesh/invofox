/**
 * System Alerts panel — cached in localStorage, refresh on demand only.
 */

import { API_BASE, getAuthHeaders, escapeHtml, formatDate } from './utils.js';

const CACHE_KEY = 'invofox-alerts-cache';
const SEEN_KEY = 'invofox-alerts-seen';

function severityColor(severity) {
  if (severity === 'critical') return 'var(--danger)';
  if (severity === 'warning') return 'var(--warning)';
  return 'var(--muted)';
}

function severityIcon(severity) {
  if (severity === 'critical') {
    return '<svg class="icon-inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
  }
  if (severity === 'warning') {
    return '<svg class="icon-inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>';
  }
  return '<svg class="icon-inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
}

/** Stable fingerprint for "have I seen these alerts?" */
function computeAlertSignature(data) {
  if (!data) return '';
  const actionable = (data.alerts || []).filter((a) => a.severity !== 'info');
  const parts = actionable.map((a) => `${a.id}:${a.severity}:${a.timestamp || ''}`);
  return `${data.summary?.alertCount || 0}|${parts.join(';')}`;
}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.data?.worker?.status) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(data) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        data,
        fetchedAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    console.warn('Failed to cache alerts:', err);
  }
}

function readSeenSignature() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return null;
    return JSON.parse(raw).signature ?? null;
  } catch {
    return null;
  }
}

function markAlertsSeen(data) {
  try {
    localStorage.setItem(
      SEEN_KEY,
      JSON.stringify({
        signature: computeAlertSignature(data),
        seenAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    console.warn('Failed to save alerts seen state:', err);
  }
}

function getUnseenCount(data) {
  if (!data?.summary) return 0;
  const signature = computeAlertSignature(data);
  if (!signature || signature === readSeenSignature()) {
    return 0;
  }
  return data.summary.alertCount || 0;
}

function setTabBadge(count) {
  const btn = document.querySelector('.tab-button[data-tab="alerts"]');
  if (!btn) return;

  let badge = btn.querySelector('.tab-alert-badge');
  if (count > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'tab-alert-badge';
      btn.appendChild(badge);
    }
    badge.textContent = String(count);
    badge.style.display = 'inline-flex';
  } else if (badge) {
    badge.style.display = 'none';
  }
}

function syncBadgeFromCache() {
  const cached = readCache();
  setTabBadge(cached ? getUnseenCount(cached.data) : 0);
}

function isAlertsTabActive() {
  return document.getElementById('alerts-tab')?.classList.contains('active');
}

function renderWorkerStatus({ worker, llmStats: stats }) {
  const [label, tone] = {
    healthy: ['Healthy', 'ok'],
    unhealthy: ['Unhealthy', 'bad'],
    unknown: ['Status unknown', 'warn'],
    unconfigured: ['URL not configured', 'unknown'],
    unreachable: ['Check failed', 'bad'],
  }[worker.status];
  const cards = [
    ['Jobs scanned', stats.scannedJobs],
    ['Processed', stats.processedCount],
    ['OCR failures · 7 days', stats.ocrFailed],
    ['OCR awaiting retry · 7 days', stats.ocrRetries],
  ];
  return `
    <div class="alert-worker-card alert-worker-${tone}">
      <div class="alert-worker-header">
        <span class="alert-worker-label">Invoice worker</span>
        <span class="alert-worker-value">${label}</span>
      </div>
      <div class="alert-worker-details">
        ${worker.version ? '<div>Version <code>' + escapeHtml(worker.version) + '</code></div>' : ''}
        <div>Invoice OCR uses OpenAI. Worker health does not test the OpenAI API.</div>
        <div>${stats.openaiCount} processed jobs recorded OpenAI. ${stats.lastOpenAiAt ? 'Most recent created ' + formatDate(stats.lastOpenAiAt) : 'No OpenAI results in this sample.'}</div>
        <div>Based on up to 150 newest jobs. Failures and retries use the last update within seven days.</div>
      </div>
    </div>
    <div class="alerts-stats-row">
      ${cards
        .map(
          ([name, value]) => `<div class="alerts-stat-card">
        <span class="alerts-stat-value">${value}</span>
        <span class="alerts-stat-label">${name}</span>
      </div>`
        )
        .join('')}
    </div>`;
}

function renderAlertsList(alerts) {
  const actionable = (alerts || []).filter((a) => a.severity !== 'info');
  const info = (alerts || []).filter((a) => a.severity === 'info');

  let html = '';
  if (!actionable.length) {
    html += `
      <div class="empty-state alert-all-clear">
        <svg class="icon-inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:32px;height:32px;color:var(--success)">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
        </svg>
        <p>No critical or warning alerts in this sample.</p>
      </div>`;
  } else {
    html += `
      <div class="alerts-list">
        ${actionable
          .map(
            (a) => `
          <div class="alert-item alert-severity-${a.severity}">
            <div class="alert-item-icon" style="color:${severityColor(a.severity)}">${severityIcon(a.severity)}</div>
            <div class="alert-item-body">
              <div class="alert-item-title">${escapeHtml(a.title)}</div>
              <div class="alert-item-message">${escapeHtml(a.message)}</div>
              ${a.timestamp ? `<div class="alert-item-time">${formatDate(a.timestamp)}</div>` : ''}
            </div>
          </div>`
          )
          .join('')}
      </div>`;
  }

  if (info.length) {
    html += `
      <h4 class="alerts-subsection-title">Notes</h4>
      <div class="alerts-list">
        ${info
          .map(
            (a) => `
          <div class="alert-item alert-severity-info">
            <div class="alert-item-body">
              <div class="alert-item-title">${escapeHtml(a.title)}</div>
              <div class="alert-item-message">${escapeHtml(a.message)}</div>
            </div>
          </div>`
          )
          .join('')}
      </div>`;
  }

  return html;
}

function renderRecentLlmJobs(jobs) {
  if (!jobs.length) return '<p class="form-hint">No processed invoices in this sample.</p>';
  return `
    <table class="data-table">
      <thead>
        <tr>
          <th>When</th>
          <th>Vendor</th>
          <th>Chat</th>
          <th>LLM</th>
        </tr>
      </thead>
      <tbody>
        ${jobs
          .map(
            (j) => `
          <tr>
            <td>${formatDate(j.createdAt)}</td>
            <td>${escapeHtml(j.vendorName || '?')}</td>
            <td>${escapeHtml(j.chatTitle || j.jobId)}</td>
            <td>${escapeHtml(j.llmProvider || 'Unknown')}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

function renderAlertsData(data, { fetchedAt, fromCache = false } = {}) {
  const cacheNote = fetchedAt
    ? `<p class="alerts-cache-note">${fromCache ? 'Showing cached data' : 'Fetched'} · ${formatDate(fetchedAt)} · click <strong>Refresh</strong> to update</p>`
    : '';

  return `
    ${cacheNote}
    ${renderWorkerStatus(data)}
    <h3 class="alerts-section-title">Active alerts</h3>
    ${renderAlertsList(data.alerts || [])}
    <h3 class="alerts-section-title" style="margin-top:1.5rem">Recent invoice LLM usage</h3>
    ${renderRecentLlmJobs(data.recentLlmJobs || [])}
  `;
}

function renderEmptyPrompt() {
  return `
    <div class="empty-state">
      <p>No cached alerts yet.</p>
      <p class="form-hint">Click <strong>Refresh</strong> to fetch live data from production (Firestore + worker).</p>
    </div>`;
}

function displayCachedAlerts({ markSeen = false } = {}) {
  const container = document.getElementById('alerts-container');
  if (!container) return;

  const cached = readCache();
  if (!cached) {
    container.innerHTML = renderEmptyPrompt();
    setTabBadge(0);
    return;
  }

  container.innerHTML = renderAlertsData(cached.data, {
    fetchedAt: cached.fetchedAt,
    fromCache: true,
  });

  if (markSeen) {
    markAlertsSeen(cached.data);
    setTabBadge(0);
  } else {
    setTabBadge(getUnseenCount(cached.data));
  }
}

/** Fetch from API, cache locally, update badge if user hasn't seen yet */
export async function refreshAlerts() {
  const container = document.getElementById('alerts-container');
  if (!container) return;

  const refreshBtn = document.getElementById('refresh-alerts-btn');
  if (refreshBtn) refreshBtn.disabled = true;

  container.innerHTML = `
    <div class="loading-state">
      <div class="spinner-small"></div>
      <p>Refreshing alerts...</p>
    </div>`;

  try {
    const res = await fetch(`${API_BASE}/alerts`, getAuthHeaders());
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

    const fetchedAt = new Date().toISOString();
    writeCache(data);

    container.innerHTML = renderAlertsData(data, { fetchedAt, fromCache: false });

    if (isAlertsTabActive()) {
      markAlertsSeen(data);
      setTabBadge(0);
    } else {
      setTabBadge(getUnseenCount(data));
    }
  } catch (err) {
    const cached = readCache();
    if (cached) {
      container.innerHTML = `
        <div class="empty-state" style="color:var(--danger);margin-bottom:1rem">
          Refresh failed: ${escapeHtml(err.message)}
        </div>
        ${renderAlertsData(cached.data, { fetchedAt: cached.fetchedAt, fromCache: true })}`;
    } else {
      container.innerHTML = `
        <div class="empty-state" style="color:var(--danger)">
          Failed to load alerts: ${escapeHtml(err.message)}
        </div>`;
    }
  } finally {
    if (refreshBtn) refreshBtn.disabled = false;
  }
}

export function setupAlertsTab() {
  const refreshBtn = document.getElementById('refresh-alerts-btn');
  const alertsTabBtn = document.querySelector('.tab-button[data-tab="alerts"]');

  if (refreshBtn) {
    refreshBtn.addEventListener('click', refreshAlerts);
  }

  if (alertsTabBtn) {
    alertsTabBtn.addEventListener('click', () => {
      displayCachedAlerts({ markSeen: true });
    });
  }

  syncBadgeFromCache();

  if (isAlertsTabActive()) {
    displayCachedAlerts({ markSeen: true });
  }
}
