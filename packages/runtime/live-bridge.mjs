/**
 * Bidirectional Live v3 <-> v4 Bridge
 *
 * Bridges the canonical v3 workspace (`concresco-self`) and its companion v4 dual-layer
 * store (`concresco-self.v4`) inside `runtime/server.js` so that:
 *   - All existing v3 MCP/ChatGPT/Gemini/AI Studio/legacy clients continue uninterrupted
 *   - Every v3 revision is automatically synced into v4 while preserving ALL v4-native
 *     artifacts (WorkingContexts, AnchorEquivalences, IdentityAssertions, zero-title
 *     sparks, promoted anchors, reified participations, saved model run snapshots)
 *   - Human-gated proposal adjudication & v3 record revisions from /v4 write straight
 *     through to canonical v3, keeping all clients 100% consistent.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { allScopes } from '../../runtime/access.js';
import { ErrorCodes } from '../core/schema.mjs';
import { openV4Store } from '../store/store.mjs';
import { INITIAL_V4_REVISION } from '../store/cas.mjs';
import { transformV3StateToV4 } from '../store/migrate-v3.mjs';
import { createV4Service } from './v4-service.mjs';

function makeError(status, code, message, details = undefined) {
  const err = new Error(`${code}: ${message}`);
  err.status = status;
  err.code = code;
  if (details !== undefined) err.details = details;
  return err;
}

function assertHumanAdoptActor(actor, action = 'adopt') {
  if (!actor || actor.role === 'ai' || !Array.isArray(actor.scopes) || !actor.scopes.includes('adopt')) {
    throw makeError(
      403,
      ErrorCodes.AI_AUTO_ADOPT_FORBIDDEN,
      `AI or unauthorized actor cannot ${action}; human adjudicator with "adopt" scope is required.`,
      { actorId: actor?.id || 'unknown', role: actor?.role || 'unknown' }
    );
  }
}

function mergeV4NativeState(migrated, existing) {
  if (!existing) return migrated;

  const v3PresenceIds = new Set((migrated.presences || []).map(p => p.id));
  const v4OnlyPresences = (existing.presences || []).filter(p => !v3PresenceIds.has(p.id));
  const v4OnlyPresenceIds = new Set(v4OnlyPresences.map(p => p.id));

  // Preserve v4-only scope pointers that point to preserved v4-only presences (e.g. saved run snapshots)
  const existingScopesById = new Map((existing.scopes || []).map(s => [s.id, s]));
  const mergedScopes = (migrated.scopes || []).map(sc => {
    const oldSc = existingScopesById.get(sc.id);
    if (!oldSc) return sc;
    const seenPtrs = new Set((sc.pointers || []).map(p => `${p.presenceId}@${p.versionId}`));
    const extraPtrs = (oldSc.pointers || []).filter(p =>
      v4OnlyPresenceIds.has(p.presenceId) && !seenPtrs.has(`${p.presenceId}@${p.versionId}`)
    );
    return extraPtrs.length > 0 ? { ...sc, pointers: [...(sc.pointers || []), ...extraPtrs] } : sc;
  });

  // Preserve reifiedPresenceId on migrated participations + keep v4-only participations
  const existingPartById = new Map((existing.participations || []).map(p => [p.id, p]));
  const v3PartIds = new Set((migrated.participations || []).map(p => p.id));
  const mergedParts = (migrated.participations || []).map(part => {
    const old = existingPartById.get(part.id);
    if (old?.reifiedPresenceId && !part.reifiedPresenceId) {
      return { ...part, reifiedPresenceId: old.reifiedPresenceId };
    }
    return part;
  });
  const v4OnlyParts = (existing.participations || []).filter(p => !v3PartIds.has(p.id));

  // Preserve v4-only proposals
  const v3PropIds = new Set((migrated.proposals || []).map(p => p.id));
  const v4OnlyProposals = (existing.proposals || []).filter(p => !v3PropIds.has(p.id));

  return {
    ...migrated,
    scopes: mergedScopes,
    presences: [...(migrated.presences || []), ...v4OnlyPresences],
    participations: [...mergedParts, ...v4OnlyParts],
    proposals: [...(migrated.proposals || []), ...v4OnlyProposals],
    workingContexts: existing.workingContexts || [],
    anchorEquivalences: existing.anchorEquivalences || [],
    identityAssertions: existing.identityAssertions || []
  };
}

export async function createLiveV4Bridge({
  v3Store,
  workspace,
  directory,
  v4Directory = `${resolve(directory)}.v4`,
  browserActor = '本地参与者'
} = {}) {
  const v4Dir = resolve(v4Directory);
  const syncMarkerPath = join(v4Dir, 'v3-sync.json');
  const v4Store = await openV4Store(v4Dir, { autoRebuild: true });
  const baseService = createV4Service(v4Store, {
    allowIsolatedWrites: true,
    backupV3Dir: null,
    isLiveWorkspace: true
  });

  let lastSyncedV3Rev = null;
  if (existsSync(syncMarkerPath)) {
    try {
      const marker = JSON.parse(readFileSync(syncMarkerPath, 'utf8'));
      if (typeof marker?.v3Revision === 'string') {
        lastSyncedV3Rev = marker.v3Revision;
      }
    } catch {}
  }

  let syncPromise = null;
  let closed = false;

  async function runSyncOnce() {
    if (closed) return null;
    const curV3Rev = await v3Store.currentRevision();
    const curV4Rev = await v4Store.currentRevision();
    if (lastSyncedV3Rev === curV3Rev && curV4Rev !== INITIAL_V4_REVISION) {
      return curV4Rev;
    }

    const { state: v3State } = await v3Store.readRevisionFrozen(curV3Rev);
    const migrated = transformV3StateToV4(v3State, curV3Rev);
    let existing = null;
    if (curV4Rev !== INITIAL_V4_REVISION) {
      const read = await v4Store.cas.readRevision(curV4Rev);
      existing = read.state;
    }
    const merged = mergeV4NativeState(migrated, existing);
    const { revision: nextV4Rev } = await v4Store.cas.commit(curV4Rev, merged, {
      type: 'v3-live-sync',
      sourceV3Revision: curV3Rev
    });
    await v4Store.rebuildIndex(nextV4Rev, { forceRecreate: true });
    lastSyncedV3Rev = curV3Rev;
    try {
      writeFileSync(syncMarkerPath, JSON.stringify({
        v3Revision: curV3Rev,
        v4Revision: nextV4Rev,
        syncedAt: new Date().toISOString()
      }, null, 2), 'utf8');
    } catch {}
    return nextV4Rev;
  }

  async function ensureSynced() {
    if (closed) return null;
    const curV3Rev = await v3Store.currentRevision();
    const curV4Rev = await v4Store.currentRevision();
    if (lastSyncedV3Rev === curV3Rev && curV4Rev !== INITIAL_V4_REVISION) {
      return curV4Rev;
    }
    if (!syncPromise) {
      syncPromise = (async () => {
        try {
          return await runSyncOnce();
        } finally {
          syncPromise = null;
        }
      })();
    }
    return syncPromise;
  }

  async function decideProposalLive(proposalId, input = {}) {
    await ensureSynced();
    assertHumanAdoptActor(input.actor, 'decide/adopt proposals');
    const curV3Rev = await v3Store.currentRevision();
    const { state: v3State } = await v3Store.readRevisionFrozen(curV3Rev);
    const existsInV3 = (v3State.proposals || []).some(p => p.id === proposalId);

    if (existsInV3) {
      const v3Actor = { id: input.actor.id || browserActor, scopes: allScopes };
      const status = input.decision === 'kept' ? 'kept' : 'adopted';
      const decided = await workspace.decide(v3Actor, curV3Rev, {
        proposalId,
        status
      });
      await ensureSynced();
      const updated = baseService.getProposals({ limit: 200 }).find(p => p.id === proposalId) || {
        id: proposalId,
        status
      };
      return {
        revision: decided.revision,
        v3Revision: decided.revision,
        proposal: updated
      };
    }

    return baseService.decideProposal(proposalId, input);
  }

  async function revisePresenceLive(presenceId, input = {}) {
    await ensureSynced();
    const hasTitle = typeof input.title === 'string' && input.title.trim().length > 0;
    if (hasTitle) {
      const curV3Rev = await v3Store.currentRevision();
      const { state: v3State } = await v3Store.readRevisionFrozen(curV3Rev);
      const item = (v3State.items || []).find(it => it.id === presenceId);
      if (item) {
        const parentVer = item.versions.find(v => v.id === input.parentVersionId) || item.versions[item.versions.length - 1];
        const v3Actor = { id: input.actor?.id || input.author || browserActor, scopes: allScopes };
        const res = await workspace.reviseRecord(v3Actor, curV3Rev, {
          itemId: presenceId,
          parent: parentVer.id,
          title: input.title,
          body: input.body !== undefined ? input.body : parentVer.body,
          ...(input.note ? { note: input.note } : {})
        });
        await ensureSynced();
        const detail = baseService.getPresence(presenceId);
        return {
          revision: res.revision,
          presence: detail?.presence || null,
          version: detail?.activeVersion || null
        };
      }
    }
    return baseService.revisePresence(presenceId, input);
  }

  const service = new Proxy(baseService, {
    get(target, prop, receiver) {
      if (prop === 'decideProposal') return decideProposalLive;
      if (prop === 'revisePresence') return revisePresenceLive;
      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== 'function') return val;
      return async (...args) => {
        await ensureSynced();
        return val.apply(target, args);
      };
    }
  });

  function close() {
    if (closed) return;
    closed = true;
    try {
      v4Store.close();
    } catch {}
  }

  return {
    service,
    v4Store,
    v4Directory: v4Dir,
    ensureSynced,
    close
  };
}
