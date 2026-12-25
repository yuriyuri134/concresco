import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { openV4Store } from '../../store/store.mjs';
import { createV4Service } from '../../runtime/v4-service.mjs';
import { createV4HttpHandler } from '../../runtime/v4-http.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WEB_ROOT = resolve(HERE, '..');
const SOURCE_V4_DIR = 'C:\\Users\\lnp\\.concresco\\workspaces\\concresco-v4-m0-dev';
const BACKUP_V3_DIR = 'C:\\Users\\lnp\\.concresco\\backups\\pre-v4-m0-20261225';

const US_SCOPE_ID = '47f02455-e761-4ab6-b7eb-ce7d10b17c61';
const AUTO_MODEL_ID = '1f93300e-7b78-467b-925a-1e4bea9d8966';
const ELEC_BORDER_ID = 'a331b4ee-770d-4133-ab62-aee1d25efc11';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const FORBIDDEN_PRIMARY_JARGON = [
  '第一幕',
  '第三幕',
  'fts5-trigram',
  'live-claim',
  'competing-proposal',
  'action-needed'
];

async function startTempServer(workspaceDir) {
  const v4Store = await openV4Store(workspaceDir, { ensureSchema: true });
  const service = createV4Service(v4Store, { allowIsolatedWrites: true, backupV3Dir: BACKUP_V3_DIR });
  const api = createV4HttpHandler(service);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/v4')) {
      return api(req, res, url);
    }
    if (url.pathname === '/v4' || url.pathname === '/v4/' || url.pathname === '/') {
      const html = readFileSync(join(WEB_ROOT, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }
    if (url.pathname.startsWith('/v4/')) {
      const rel = url.pathname.slice('/v4/'.length);
      const file = resolve(WEB_ROOT, rel);
      if (file.startsWith(WEB_ROOT) && existsSync(file)) {
        res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
        return res.end(readFileSync(file));
      }
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const addr = server.address();
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    async close() {
      await new Promise(r => server.close(r));
      v4Store.close();
    }
  };
}

test('M2 Living Object Canvas cold-start real Chrome E2E', { skip: !existsSync(SOURCE_V4_DIR) }, async () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'concresco-m2-browser-'));
  const workDir = join(tmpDir, 'ws');
  cpSync(SOURCE_V4_DIR, workDir, { recursive: true });

  const { baseUrl, close } = await startTempServer(workDir);
  const channel = process.env.CONCRESCO_BROWSER_CHANNEL || undefined;
  const browser = await chromium.launch({ channel, headless: true });

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    // 1) Open US Economy Macro Structural Atlas & verify zero dev jargon on primary surfaces
    await page.goto(`${baseUrl}/v4/#scope=${US_SCOPE_ID}&view=overview&lens=flow`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.atlas-svg-wrap svg');
    const primaryText = await page.evaluate(() => {
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll('details.tech-details').forEach(d => d.remove());
      return clone.innerText;
    });
    for (const term of FORBIDDEN_PRIMARY_JARGON) {
      assert.ok(!primaryText.includes(term), `Forbidden dev jargon "${term}" leaked onto primary surface`);
    }
    assert.ok((await page.locator('.subsystem-card').count()) >= 10, 'Expected real subsystem atlas cards');

    // 2) Open GPT's real Auto Inventory Formula Model (1f93300e), tweak slider, save snapshot, verify trace pins back on Macro Atlas!
    await page.goto(`${baseUrl}/v4/#scope=${US_SCOPE_ID}&focus=${AUTO_MODEL_ID}&lens=model`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="formula-studio"]');
    assert.ok((await page.locator('.chart-box svg rect').count()) >= 4, 'Expected live SVG bar chart for auto inventory model');
    const firstSlider = page.locator('[data-formula-input]').first();
    const maxAttr = await firstSlider.getAttribute('max');
    await firstSlider.fill(String(maxAttr));
    await firstSlider.dispatchEvent('input');
    await page.waitForSelector('.kpi-card.changed');
    await page.click('#btn-save-run-snapshot');
    await page.waitForSelector('.toast:not(.hidden)');

    // Zoom back to overview -> local experiment trace must stay visibly pinned!
    await page.click('#btn-go-overview');
    await page.waitForSelector('[data-testid="macro-trace-pin"]');
    assert.ok((await page.locator('[data-testid="macro-trace-pin"]').count()) >= 1, 'Expected pinned local trace on macro atlas');

    // 3) Open 51-state Electricity Boundary Model (a331b4ee), toggle entity chips & verify live recalculation
    await page.goto(`${baseUrl}/v4/#scope=${US_SCOPE_ID}&focus=${ELEC_BORDER_ID}&lens=model`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="boundary-studio"]');
    const beforeBoundaryText = await page.locator('[data-testid="boundary-studio"]').innerText();
    const caChip = page.locator('[data-toggle-entity]').filter({ hasText: /加利福尼亚|California|加州/i }).first();
    if ((await caChip.count()) > 0) {
      await caChip.click();
    } else {
      await page.locator('[data-toggle-entity]').first().click();
    }
    await page.waitForFunction(prev => {
      const el = document.querySelector('[data-testid="boundary-studio"]');
      return el && el.innerText !== prev;
    }, beforeBoundaryText);

    // 4) Switch to Concresco Self, check scope-aware search ("非金融企业") & zero %E9 raw URI
    await page.goto(`${baseUrl}/v4/#scope=cc-space-self&view=overview&lens=flow`, { waitUntil: 'networkidle' });
    await page.fill('#global-search-input', '非金融企业');
    await page.press('#global-search-input', 'Enter');
    await page.waitForSelector('.search-hit');
    const searchText = await page.locator('#search-results-panel').innerText();
    assert.ok(searchText.includes('采用于：') || searchText.includes('当前空间已采用'), 'Search results should show owning scope');
    assert.ok(!searchText.includes('%E9'), 'Search results must not leak raw percent-encoded URIs');
    await page.click('#close-search');

    // 5) Real human adjudication inside isolated copy (adopt first open proposal on cc-space-self if present)
    await page.click('[data-drawer-tab="surfacing"]');
    const adoptBtn = page.locator('[data-decide-prop][data-decision="adopted"]').first();
    if ((await adoptBtn.count()) > 0) {
      const beforeSurfacing = await page.locator('[data-testid="surfacing-card"]').count();
      await adoptBtn.click();
      await page.waitForFunction(prev => document.querySelectorAll('[data-testid="surfacing-card"]').length < prev, beforeSurfacing);
    }

    // 6) Zero-title margin spark -> inline progressive revision keeping original history
    await page.click('[data-drawer-tab="capture"]');
    await page.fill('#quick-capture-text', '如果先把口径分开，这个反例还会成立吗？');
    await page.click('#quick-capture-form button[type="submit"]');
    await page.waitForSelector('[data-testid="spark-card"]');
    await page.click('[data-toggle-revise]');
    await page.fill('[data-rev-title]', '口径分离后的反例核查');
    await page.click('[data-submit-revise]');
    await page.waitForFunction(() => {
      const c = document.querySelector('[data-testid="spark-card"]');
      return c && c.innerText.includes('第 2 版') && c.innerText.includes('口径分离后的反例核查');
    });

    // 7) 3-tier Transfer Lab + Counterfactual Promotion Block
    await page.click('#btn-open-transfer');
    await page.waitForSelector('[data-testid="transfer-studio"]');
    assert.ok((await page.locator('[data-testid="transfer-output-price_clearing_signal"]').innerText()).includes('已隔离'));
    await page.click('[data-transfer-mode="counterfactual-override"]');
    await page.waitForSelector('#btn-try-promote-cf');
    await page.click('#btn-try-promote-cf');
    await page.waitForSelector('[data-testid="cf-promo-blocked"]');
    const cfBlockedText = await page.locator('[data-testid="cf-promo-blocked"]').innerText();
    assert.match(cfBlockedText, /COUNTERFACTUAL|反事实/i, `Expected counterfactual guard error, got: ${cfBlockedText}`);

    // 8) Save WorkingContext & reload preserves state; legacy #read= and #record= bookmarks map cleanly
    await page.click('#btn-save-ctx');
    await page.waitForFunction(() => location.hash.includes('ctx='));
    const savedUrl = page.url();
    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(page.url().includes('ctx='), `Expected ctx= preserved after reload, got ${page.url()} (was ${savedUrl})`);
    await page.goto(`${baseUrl}/v4/#read=${US_SCOPE_ID}&focus=usa-20261220-kw-net`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => location.hash.includes('focus=usa-20261220-kw-net'));
    await page.goto(`${baseUrl}/v4/#record=usa-20261220-kw-border`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => location.hash.includes('focus=usa-20261220-kw-border'));

    assert.deepEqual(errors, [], `Browser console/page errors: ${errors.join('; ')}`);
  } finally {
    await browser.close();
    await close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
