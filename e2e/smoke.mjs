import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';
const scenarios = [
  { hash: '#preset=subsurface', expectText: '땅속 관로 단면', selector: '.dock-eyebrow >> text=땅속 관로 단면' },
  { hash: '#preset=parallel', expectText: '[평행 복도 버퍼 감지]' },
  { hash: '#preset=replay', expectText: '사고 다시 보기', selector: '.dock-eyebrow >> text=사고 다시 보기' },
  { hash: '#preset=reconcile', expectText: '서킷브레이커 즉시 테스트' },
  { hash: '#preset=auth', expectText: 'IV 재암호화' },
];

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  for (const sc of scenarios) {
    await page.goto(`${BASE}/${sc.hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(sc.selector ?? `text=${sc.expectText}`, { timeout: 10000 });
    console.log(`PASS E2E scenario: ${sc.hash} -> found "${sc.expectText}"`);
  }

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${BASE}/#preset=replay`, { waitUntil: 'domcontentloaded' });
    const play = page.getByRole('button', { name: '리플레이 재생', exact: true });
    await play.waitFor({ state: 'visible' });
    const bounds = await play.boundingBox();
    if (!bounds || bounds.y < 0 || bounds.y + bounds.height > viewport.height) {
      throw new Error(`Replay play button is outside the initial viewport at ${viewport.width}px`);
    }
    const sliderSelector = 'input[aria-label="사고 리플레이 틱 스크러버"]';
    const initialTick = await page.locator(sliderSelector).inputValue();
    await play.click();
    await page.waitForFunction(({ selector, tick }) => {
      const slider = document.querySelector(selector);
      return slider && slider.value !== tick;
    }, { selector: sliderSelector, tick: initialTick });
    await page.getByRole('button', { name: '일시정지', exact: true }).click();
    await play.waitFor({ state: 'visible' });
    console.log(`PASS replay play and pause at ${viewport.width}px`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // Verify 2D -> 3D camera-synced mode toggle, Compass HUD, White-Massing Shader & Timeseries VRAM
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '2D 지도', exact: true }).click();
  await page.waitForSelector('text=EPSG:3857 (표시 WGS84)', { timeout: 5000 });
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForSelector('button[aria-label="북향 및 기본 시점으로 정렬"]', { timeout: 5000 });
  await page.click('summary:has-text("자세히")');
  await page.click('text=백색 셰이더 (dFdx/dFdy)');
  await page.click('text=2024년');
  await page.waitForSelector('text=투명도 u_alpha', { timeout: 5000 });
  console.log('PASS E2E scenario: 2D -> 3D switch, Compass HUD, White-Massing Shader & Timeseries VRAM');

  if (pageErrors.length > 0) {
    throw new Error(`Unhandled page errors: ${pageErrors.join(' | ')}`);
  }
  console.log('ALL PLAYWRIGHT E2E SMOKE CHECKS PASSED (0 page errors)');
} finally {
  await browser.close();
}
