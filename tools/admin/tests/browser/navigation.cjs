// Run with node tests/browser/navigation.cjs from tools/admin.
// Render only the real navigation markup and styles, without admin API calls.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function testNavigation() {
  const browser = await chromium.launch(
    process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {}
  );
  try {
    const page = await browser.newPage();
    const html = fs.readFileSync('public/index.html', 'utf8');
    await page.setContent('<!doctype html><div class="container"></div>');
    await page.evaluate((source) => {
      const doc = new DOMParser().parseFromString(source, 'text/html');
      document.querySelector('.container').append(doc.querySelector('.tabs-container'));
    }, html);
    await page.addStyleTag({ path: 'public/style.css' });
    for (const width of [1600, 1440, 1280, 1024, 769, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const result = await page.locator('.tabs').evaluate((nav) => {
        const frame = nav.getBoundingClientRect();
        const items = [...nav.querySelectorAll('.tab-button')];
        return {
          count: items.length,
          rows: new Set(items.map((item) => item.offsetTop)).size,
          overflow: items
            .filter((item) => {
              const box = item.getBoundingClientRect();
              return (
                box.left < frame.left ||
                box.right > frame.right ||
                box.bottom > frame.bottom ||
                item.scrollWidth > item.clientWidth
              );
            })
            .map((item) => item.textContent.trim()),
        };
      });
      assert(result.count >= 11);
      assert.deepEqual(
        result.overflow,
        [],
        'Overflow at ' + width + 'px: ' + result.overflow.join(', ')
      );
      if (width >= 1440) assert.equal(result.rows, 1);
    }
  } finally {
    await browser.close();
  }
}
testNavigation().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
