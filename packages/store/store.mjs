/**
 * Unified Concresco v4 Dual-Layer Store (CAS Authority + Reconstructable SQLite/FTS5 Index)
 */

import { openCasStore, INITIAL_V4_REVISION } from './cas.mjs';
import { openSqliteIndex } from './sqlite-index.mjs';

export async function openV4Store(directory, { autoRebuild = true } = {}) {
  const cas = await openCasStore(directory);
  const index = openSqliteIndex(cas.root);

  const head = await cas.currentRevision();
  const indexed = index.getIndexedRevision();
  if (autoRebuild && (indexed !== head || !index.hasSchema())) {
    await index.rebuildFromCas(cas, head);
  }

  async function saveWorkingContext(ctx) {
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'workingContexts', [ctx], { type: 'save-working-context', id: ctx.id });
    index.upsertWorkingContext(ctx);
    index.setIndexedRevision(revision);
    return { revision, context: ctx };
  }

  async function capturePresence(presence) {
    const base = await cas.currentRevision();
    const { revision } = await cas.commitUpsert(base, 'presences', [presence], { type: 'capture-presence', id: presence.id });
    index.upsertPresence(presence);
    index.setIndexedRevision(revision);
    return { revision, presence };
  }

  return {
    directory: cas.root,
    cas,
    index,
    INITIAL_V4_REVISION,
    currentRevision: () => cas.currentRevision(),
    rebuildIndex: (rev, opts) => index.rebuildFromCas(cas, rev, opts),
    queryDatasetRows: (presenceId, versionId, opts) => index.queryDatasetRows(cas, presenceId, versionId, opts),
    saveWorkingContext,
    capturePresence,
    close: () => index.close()
  };
}
