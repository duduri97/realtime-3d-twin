import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';
const scenarios = [
  { hash: '#preset=subsurface', expectText: 'SUBSURFACE SECTION' },
  { hash: '#preset=parallel', expectText: '[평행 복도 버퍼 감지]' },
  { hash: '#preset=replay', expectText: 'INCIDENT REPLAY' },
  { hash: '#preset=reconcile', expectText: '서킷브레이커 즉시 테스트' },
];

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  for (const sc of scenarios) {
    await page.goto(`${BASE}/${sc.hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(`text=${sc.expectText}`, { timeout: 10000 });
    console.log(`PASS E2E scenario: ${sc.hash} -> found "${sc.expectText}"`);
  }

  if (pageErrors.length > 0) {
    throw new Error(`Unhandled page errors: ${pageErrors.join(' | ')}`);
  }
  console.log('ALL PLAYWRIGHT E2E SMOKE CHECKS PASSED (0 page errors)');
} finally {
  await browser.close();
}
