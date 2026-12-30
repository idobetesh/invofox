// From tools/admin run CHROME_CHANNEL=chrome node tests/browser/navigation.cjs.
// All requests are intercepted. No admin server, credentials or live APIs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '../../public');
const jobs = Array.from({ length: 22 }, (_, n) => ({
  jobId: 'demo_' + n,
  chatId: -101,
  chatTitle: 'North Studio',
  invoiceDate: '2026-03-01',
  createdAt: new Date(Date.now() - n * 15 * 3600000).toISOString(),
  totalAmount: 120 + n * 13.5,
  currency: 'ILS',
  uploaderUsername: 'Demo',
  vendorName: [
    'Atlas Printing',
    'Oak Studio',
    'Olive Market',
    'Metro Parking',
    'Forma Office',
    'Nora Coffee',
    'Bluebird Media',
  ][n % 7],
  status: n === 3 ? 'failed' : n % 6 === 0 ? 'pending_decision' : 'processed',
  driveLink: 'https://example.invalid/file',
}));
const fixtures = {
  '/api/invoice-jobs': { jobs },
  '/api/customers': { customers: [{ name: 'North Studio', chatId: -101 }] },
  '/api/health': { overall: 'healthy', services: [{ name: 'Worker', status: 'healthy' }] },
  '/api/ocr-preview': {
    configured: true,
    prompt: 'Demo OCR prompt',
    promptMeta: { version: '1.2.3', updatedAt: '2026-01-05' },
  },
  '/api/broadcasts': { broadcasts: [] },
  '/api/invite-codes': { inviteCodes: [] },
  '/api/feature-flags': { flags: [] },
  '/api/firestore/collections': { collections: ['demo'] },
  '/api/storage/buckets': { buckets: [{ name: 'demo', location: 'test' }] },
  '/api/config': {},
  '/api/invoices': { invoices: [] },
};
async function testNavigation() {
  const browser = await chromium.launch(
    process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {}
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 1480, height: 952 },
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(3500);
    const errors = [],
      writes = [],
      calls = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(0, 130));
    });
    const pending = new Map();
    function hold(url) {
      const { promise, resolve } = Promise.withResolvers();
      pending.set(url, promise);
      return () => {
        pending.delete(url);
        resolve();
      };
    }
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        p = url.pathname;
      if (req.method() !== 'GET') {
        writes.push(p);
        return route.abort();
      }
      if (url.hostname !== 'admin.test') return route.abort();
      if (p === '/admin-config.js')
        return route.fulfill({
          contentType: 'application/javascript',
          body: 'window.__ADMIN_CONFIG__={}',
        });
      if (p.startsWith('/api/')) {
        calls.push(p);
        if (pending.has(p)) await pending.get(p);
        if (p === '/api/firestore/collections/demo')
          return route.fulfill({ json: { documents: [] } });
        if (p === '/api/storage/buckets/demo/objects')
          return route.fulfill({ json: { objects: [] } });
        return route.fulfill({ json: fixtures[p] || {} });
      }
      const file = path.join(root, p === '/' ? 'index.html' : p);
      return file.startsWith(root + path.sep) && fs.existsSync(file)
        ? route.fulfill({ path: file })
        : route.abort();
    });
    const shot = async (name) => {
      if (!process.env.SCREEN_DIR) return;
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(process.env.SCREEN_DIR, name + '.png') });
    };
    const link = (id) => page.locator('.admin-nav [data-tab="' + id + '"]');
    const select = async (id) => {
      await link(id).click();
      await page.waitForSelector('#' + id + '-tab.active');
    };
    const fits = async (label) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(overflow <= 1, label + ' overflow ' + overflow);
    };
    await page.goto('http://admin.test/');
    await page.waitForSelector('#receipts-tab.active');
    assert.equal(await page.locator('.admin-nav a').count(), 12);
    assert.equal(await page.frameLocator('iframe').locator('.admin-sidebar').count(), 0);
    await shot('documents');
    const generator = page.frameLocator('iframe');
    await generator.locator('[data-type="invoice"]').click();
    await generator.locator('#inv_customerName').fill('Test name');
    const previewHeader = generator.locator('.preview-content .items-table thead').first();
    assert.equal(
      await previewHeader.evaluate((el) => getComputedStyle(el).position, undefined, {
        timeout: 3500,
      }),
      'sticky'
    );
    await select('reports');
    await page.waitForSelector('#report-customer-select-updated');
    await select('receipts');
    assert.equal(await generator.locator('#inv_customerName').inputValue(), 'Test name');
    for (const id of [
      'overview',
      'customers',
      'alerts',
      'reports',
      'invites',
      'firestore',
      'storage',
      'invoice-jobs',
    ]) {
      await select(id);
      if (id === 'overview') {
        const release = hold('/api/health');
        await page.click('#refresh-overview');
        const cards = page.locator('#status-snapshot .skeleton-cards');
        await cards.waitFor();
        assert.match(await cards.evaluate((el) => getComputedStyle(el).maskImage), /cards\.svg/);
        await shot('rounded-overview');
        release();
        await cards.waitFor({ state: 'detached' });
      }
      await fits(id);
    }
    assert(calls.includes('/api/invite-codes'));
    assert.equal(await page.evaluate(() => location.hash), '#invoices');
    for (const [tab, field, container, url] of [
      ['firestore', 'collection', 'documents', '/api/firestore/collections/demo'],
      ['storage', 'bucket', 'objects', '/api/storage/buckets/demo/objects'],
    ]) {
      await select(tab);
      const release = hold(url);
      await page.selectOption('#' + field + '-select', 'demo');
      await page.click('#load-' + field + '-btn');
      const placeholder = page.locator('#' + container + '-container .skeleton');
      await placeholder.waitFor();
      assert(await page.isHidden('#loading-overlay'));
      await shot(tab + '-loading');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await placeholder.evaluate((el) => getComputedStyle(el).animationName), 'none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await select('invoice-jobs');
      release();
      await placeholder.waitFor({ state: 'detached' });
      assert.equal(
        await page
          .locator('#' + tab + '-tab .controls')
          .first()
          .evaluate((el) => el.inert),
        false
      );
    }
    await page.reload();
    await page.waitForSelector('#invoice-jobs-tab.active');
    assert(!calls.includes('/api/invoice-jobs'));
    const releaseJobs = hold('/api/invoice-jobs');
    await page.click('#load-invoice-jobs-btn');
    await page.waitForSelector('#invoice-jobs-container .skeleton');
    await shot('invoice-loading');
    releaseJobs();
    const rows = page.locator('.invoice-jobs-table tbody tr');
    await rows.first().waitFor();
    assert.equal(await rows.count(), 15);
    const stamp = page.locator('#invoice-jobs-container-updated');
    assert.equal(await stamp.innerText(), 'Last updated just now');
    const fetched = await stamp.getAttribute('datetime');
    assert(await stamp.getAttribute('title'));
    await shot('invoices');
    const scroller = page.locator('#invoice-jobs-container .table-scroll');
    await scroller.evaluate((el) => {
      el.scrollTop = 240;
    });
    assert(
      await scroller.evaluate(
        (el) =>
          el.scrollTop > 0 &&
          Math.abs(
            el.getBoundingClientRect().top - el.querySelector('thead').getBoundingClientRect().top
          ) < 2
      )
    );
    await scroller.evaluate((el) => {
      el.scrollTop = 0;
    });
    const reads = calls.filter((p) => p === '/api/invoice-jobs').length;
    await stamp.evaluate((el) => {
      el.dateTime = new Date(Date.now() - 125000).toISOString();
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await stamp.innerText(), 'Last updated 2 minutes ago');
    assert.equal(calls.filter((p) => p === '/api/invoice-jobs').length, reads);
    await stamp.evaluate((el, value) => {
      el.dateTime = value;
      document.dispatchEvent(new Event('visibilitychange'));
    }, fetched);
    await page.check('#job-details');
    await page.click('[data-sort="totalAmount"]');
    assert.equal(await rows.first().getAttribute('data-job-id'), 'demo_21');
    await page.uncheck('#job-details');
    await page.selectOption('#job-period', '7');
    assert.equal(await rows.count(), 12);
    assert.equal(await stamp.getAttribute('datetime'), fetched);
    await page.selectOption('#job-period', '');
    assert.equal(calls.filter((url) => url === '/api/invoice-jobs').length, 1);
    await rows.first().locator('.vendor-name').click();
    await page.waitForSelector('#invoice-edit-modal.show');
    await page.locator('#invoice-edit-modal .btn-ghost').last().click();
    await page.click('[data-page="1"]');
    assert.equal(await rows.count(), 7);
    await page.selectOption('#job-status', 'failed');
    assert.equal(await rows.count(), 1);
    await page.selectOption('#job-status', '');
    await page.fill('#invoice-jobs-search', 'Atlas');
    assert.equal(await rows.count(), 4);
    await page.locator('.edit-invoice-btn').first().click();
    await page.waitForSelector('#invoice-edit-modal.show');
    await page.evaluate(() => window.closeInvoiceEditModal());
    await page.keyboard.press('Control+k');
    await page.fill('#page-search input', 'reports');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#reports-tab.active');
    await page.goBack();
    await page.waitForSelector('#invoice-jobs-tab.active');
    assert.equal(await rows.count(), 4);
    await page.keyboard.press('Meta+k');
    await page.fill('#page-search input', 'demo_7');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#invoice-edit-modal.show');
    assert.equal(await page.inputValue('#edit-job-id'), 'demo_7');
    await page.evaluate(() => window.closeInvoiceEditModal());
    await page.keyboard.press('Control+k');
    await page.fill('#page-search input', 'North Studio');
    await page.keyboard.press('Enter');
    assert.equal(await page.inputValue('#invoice-jobs-chatid'), '-101');
    assert.equal(calls.filter((url) => url === '/api/invoice-jobs').length, 1);
    await page.click('#load-invoice-jobs-btn');
    await rows.first().waitFor();
    await page.click('#nav-toggle');
    await page.waitForSelector('body.compact-nav');
    assert((await page.locator('.admin-sidebar').boundingBox()).width < 90);
    await page.click('#theme-toggle');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    assert.equal(await generator.locator('html').getAttribute('data-theme'), 'light');
    await shot('compact-light');
    await page.click('#nav-toggle');
    await page.click('#theme-toggle');
    for (const width of [1600, 1440, 1280, 1024, 851, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      await fits('invoices ' + width);
      if (width <= 850) await page.click('#nav-toggle');
      await page.waitForSelector('.admin-nav a');
      assert(
        await page
          .locator('.admin-nav a')
          .evaluateAll((links) => links.every((a) => a.scrollWidth <= a.clientWidth))
      );
      if (width <= 850) await page.keyboard.press('Escape');
    }
    for (const route of [
      '/#overview',
      '/#customers',
      '/#invites',
      '/#reports',
      '/#storage',
      '/#firestore',
      '/#alerts',
      '/flags.html',
      '/ocr.html',
      '/notifications.html',
      '/document-generator.html',
    ]) {
      await page.goto('http://admin.test' + route);
      await page.waitForSelector('.admin-bar');
      await page.waitForTimeout(100);
      await fits(route);
      if (!route.includes('#')) {
        await page.setViewportSize({ width: 1440, height: 900 });
        if (route === '/ocr.html') {
          assert.equal(await page.inputValue('#prompt'), 'Demo OCR prompt');
          const originalLabel = 'Worker default v1.2.3 · Updated 2026-01-05';
          assert.equal(await page.innerText('#mode'), originalLabel);
          await page.fill('#prompt', 'Edited prompt');
          assert.equal(
            await page.innerText('#mode'),
            'Temporary edit based on v1.2.3 · Updated 2026-01-05'
          );
          await page.click('#reset');
          assert.equal(await page.innerText('#mode'), originalLabel);
          assert.equal(await page.inputValue('#prompt'), 'Demo OCR prompt');
          await page.mouse.move(0, 0);
          const hint = () =>
            page.locator('#drop-zone').evaluate((el) => getComputedStyle(el).animationName);
          assert.equal(await hint(), 'upload-hint');
          const icon = page.locator('#drop-zone .upload-icon');
          const lift = () => icon.evaluate((el) => getComputedStyle(el).animationName);
          assert.equal(await lift(), 'upload-lift');
          await page.emulateMedia({ reducedMotion: 'reduce' });
          assert.equal(await lift(), 'none');
          assert.equal(await hint(), 'none');
          await page.emulateMedia({ reducedMotion: 'no-preference' });
          await page.setInputFiles('#file', {
            name: 'test.png',
            mimeType: 'text/html',
            buffer: Buffer.from('<h1>invalid image</h1>'),
          });
          assert(await page.isEnabled('#run'));
          assert.equal(await page.innerText('#documents span.doc-thumb'), 'PNG');
          assert(await icon.isHidden());
          assert.equal(await hint(), 'none');
          const preview = {
            decision: 'Accepted',
            pages: 1,
            usage: { totalTokens: 27320, costUSD: 0.004143 },
            extraction: {
              is_invoice: true,
              vendor_name: 'רב-קו',
              invoice_number: 'DEMO-008',
              invoice_date: '2026-12-30',
              category: 'Transport',
              confidence: 0.9,
              subtotal: 169.49,
              vat_amount: 30.51,
              total_amount: 200,
              currency: 'ILS',
            },
          };
          preview.modelExtraction = { ...preview.extraction, subtotal: 200, total_amount: 230.51 };
          preview.extraction.chargeVerified = true;
          assert.equal(await page.locator('#documents button').count(), 1);
          const requests = [];
          const response = Promise.withResolvers();
          await page.route('http://admin.test/api/ocr-preview', async (route) => {
            if (route.request().method() !== 'POST') return route.fallback();
            requests.push(route.request().postDataJSON().file);
            await response.promise;
            return route.fulfill({ json: preview });
          });
          await page.click('#run');
          const skeleton = page.locator('#result-loading .skeleton');
          await skeleton.waitFor();
          assert.equal(await page.innerText('#summary'), 'Running extraction…');
          const label = await page.locator('#summary').boundingBox();
          assert((await skeleton.boundingBox()).y >= label.y + label.height + 12);
          await shot('ocr-loading');
          response.resolve();
          await page.waitForSelector('#results');
          assert(await skeleton.isHidden());
          assert(await page.isHidden('#summary'));
          assert.equal(await page.innerText('#tokens'), '27,320');
          assert.equal(await page.innerText('#cost'), '$0.004143');
          assert.equal(await page.getAttribute('#with-worker', 'aria-pressed'), 'true');
          assert.equal(await page.innerText('.total del'), '230.51 ILS');
          assert.equal(await page.innerText('.total bdi'), '200.00 ILS');
          assert.equal(await page.locator('#fields del').count(), 2);
          await shot('ocr-results');
          await page.click('#json summary');
          assert.deepEqual(JSON.parse(await page.innerText('#output')), preview.extraction);
          await page.click('#model-only');
          assert(await page.isHidden('#decision'));
          assert.equal(await page.innerText('.total dd'), '230.51 ILS');
          assert.equal(await page.locator('#fields del').count(), 0);
          assert.deepEqual(JSON.parse(await page.innerText('#output')), preview.modelExtraction);
          await page.click('#with-worker');
          assert.equal(requests.length, 1);
          assert.equal(await page.innerText('.total bdi'), '200.00 ILS');
          await page.setViewportSize({ width: 375, height: 820 });
          await fits('OCR result');
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.click('#model-only');
          preview.decision = 'Needs review';
          preview.extraction.vat_amount = 0;
          await page.click('#run');
          await page.waitForSelector('#decision[data-state="Needs review"]');
          assert((await page.innerText('#fields')).includes('0.00 ILS'));
          preview.decision = 'Rejected';
          preview.extraction = { is_invoice: false, rejection_reason: '<sample>' };
          preview.modelExtraction = preview.extraction;
          await page.click('#run');
          await page.waitForSelector('#decision[data-state="Rejected"]');
          assert((await page.innerText('#fields')).includes('<sample>'));
          await page.click('#clear');
          assert(await page.isHidden('#results'));
          assert.equal(await page.textContent('#output'), '');
          assert.equal(await page.locator('#documents button').count(), 0);
          const before = requests.length;
          await page.locator('#drop-zone').evaluate((zone) => {
            const transfer = new DataTransfer();
            transfer.items.add(
              new File(['demo'], 'Simplebooking.pdf', { type: 'application/pdf' })
            );
            const sample = document.createElement('canvas');
            sample.getContext('2d').fillRect(0, 0, sample.width, sample.height);
            const png = atob(sample.toDataURL().split(',')[1]);
            transfer.items.add(
              new File([Uint8Array.from(png, (c) => c.charCodeAt(0))], 'receipt.png', {
                type: 'image/png',
              })
            );
            zone.dispatchEvent(
              new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true })
            );
          });
          const cards = page.locator('#documents button');
          assert.equal(await cards.count(), 2);
          assert.equal(await cards.first().getAttribute('aria-pressed'), 'true');
          await page.waitForSelector('#documents canvas');
          await shot('ocr-files');
          await cards.last().click();
          assert.equal(requests.length, before);
          await page.click('#run');
          await page.waitForSelector('#results');
          assert.equal(requests.length, before + 1);
          assert(requests.at(-1).startsWith('iVBOR'));
          await cards.first().click();
          assert(await page.isHidden('#results'));
          await page.click('#clear');
          assert.equal(await hint(), 'upload-hint');
          assert(await page.isDisabled('#run'));
        }
        if (route === '/notifications.html') {
          await page.fill('#msg-input', 'Mock preview');
          await page.waitForFunction(() =>
            document.getElementById('preview-chat').textContent.includes('Mock preview')
          );
        }
        await shot(route.slice(1, -5));
        assert.equal(await page.locator('.admin-nav [aria-current]').count(), 1);
        await page.setViewportSize({ width: 320, height: 850 });
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
    console.log('Admin navigation, invoice controls, theme and responsive layouts passed');
  } finally {
    await browser.close();
  }
}
testNavigation().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
