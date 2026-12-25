import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startV4PreviewServer } from '../../runtime/preview-server.mjs';

const V4_DEV_DIR = process.env.CONCRESCO_V4_DIR || 'C:\\Users\\lnp\\.concresco\\workspaces\\concresco-v4-m0-dev';

test('Living Object Canvas /v4 6-act walkthrough on real migrated isolated copy', async () => {
  const testDir = mkdtempSync(join(tmpdir(), 'concresco-v4-e2e-'));
  cpSync(V4_DEV_DIR, testDir, { recursive: true });
  const srv = await startV4PreviewServer({ v4Dir: testDir, port: 0, allowIsolatedWrites: true });
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CONCRESCO_BROWSER_CHANNEL || undefined
  });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    // Act 1: First contact — loads real migrated spaces + adopted US economy dataset (usa-20261220-kw-sectors)
    await page.goto(`${srv.origin}/v4#scope=47f02455-e761-4ab6-b7eb-ce7d10b17c61&focus=usa-20261220-kw-sectors&lens=data`, { waitUntil: 'networkidle' });
    await page.waitForSelector('h1');
    const title = await page.textContent('h1');
    assert.ok(title && title.length > 0);
    await page.waitForSelector('table.data-table tbody tr');

    // Act 2: In-place inspection on a dataset row (rowKey)
    await page.click('table.data-table tbody tr.clickable-row');
    await page.waitForSelector('[data-testid="in-place-inspector"]');
    const inspText = await page.textContent('[data-testid="in-place-inspector"]');
    assert.ok(inspText.includes('table:row'));

    // Act 4: Promote anchor to independent Presence (originAnchor preserved)
    await page.click('#btn-promote-anchor');
    await page.waitForSelector('[data-testid="promoted-spark-card"]');

    // Act 3: Sandbox semantic guard blocks non-additive & stock+flow mixing
    await page.click('[data-guard-test="non-additive-share"]');
    await page.waitForSelector('[data-testid="semantic-guard-blocked"]');
    const blockedText = await page.textContent('[data-testid="semantic-guard-blocked"]');
    assert.ok(blockedText.includes('NON_ADDITIVE_AGGREGATION'));

    // Act 3: Valid cross-table join + deflate succeeds
    await page.click('[data-guard-test="join-and-deflate"]');
    await page.waitForSelector('[data-testid="semantic-guard-ok"]');

    // Act 5: Method template transfer (US Economy -> Clinic Queue) auto-quarantines violated premise
    await page.click('[data-lens="transfer"]');
    await page.waitForSelector('[data-testid="transfer-status"]');
    assert.equal((await page.textContent('[data-testid="transfer-status"]')).trim(), 'partially-quarantined');
    assert.ok((await page.textContent('[data-testid="transfer-output-price_clearing_signal"]')).includes('quarantined'));
    assert.ok((await page.textContent('[data-testid="transfer-output-net_backlog_delta"]')).includes('7'));

    // Switch to Concresco Self real migrated scope
    await page.selectOption('#scope-selector', 'scope:cc-space-self');
    await page.waitForTimeout(300);
    const selfTitle = await page.textContent('h1');
    assert.ok(selfTitle && selfTitle.length > 0);

    // Search distinguishes adopted / historical / candidate
    await page.fill('#global-search-input', '非金融企业');
    await page.click('#global-search-form button[type="submit"]');
    await page.waitForSelector('.search-hit');
    const overlayText = await page.textContent('#search-results-panel');
    assert.ok(overlayText.includes('已采用'));
    await page.click('#close-search');

    // Act 6: Save WorkingContext & reload restores exact state
    await page.click('#btn-save-ctx');
    await page.waitForTimeout(400);
    const savedUrl = page.url();
    assert.ok(savedUrl.includes('ctx='));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('h1');
    assert.ok(page.url().includes('ctx='));

    // Counterexample #7: Legacy bookmark #read=... maps cleanly into /v4
    await page.goto(`${srv.origin}/v4#read=47f02455-e761-4ab6-b7eb-ce7d10b17c61&atlas=0&ey=2025`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    assert.ok(page.url().includes('scope=47f02455-e761-4ab6-b7eb-ce7d10b17c61'));

    assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  } finally {
    await browser.close();
    await srv.close();
    rmSync(testDir, { recursive: true, force: true, maxRetries: 5 });
  }
});
