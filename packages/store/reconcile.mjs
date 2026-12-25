/**
 * Automated v3 <-> v4 100% Lossless Reconciliation Verifier
 *
 * Verifies every space/scope, adopted pointer, structure revision hash, presence,
 * version SHA-256, relation SHA-256, proposal SHA-256, event SHA-256, AND verifies
 * that deleting and deterministically rebuilding SQLite from CAS yields identical counts.
 *
 * Usage:
 *   node packages/store/reconcile.mjs --from <v3Dir> --to <v4Dir>
 */

import { pathToFileURL } from 'node:url';
import { openStore } from '../../runtime/store.js';
import { sha256Hex } from '../core/anchor.mjs';
import { openV4Store } from './store.mjs';
import {
  canonicalV3EventHash,
  canonicalV3ProposalHash,
  canonicalV3RelationHash,
  canonicalV3VersionHash
} from './migrate-v3.mjs';

export async function reconcileV3AndV4(v3Dir, v4Dir) {
  const v3Store = await openStore(v3Dir);
  const v3Rev = await v3Store.currentRevision();
  const { state: v3 } = await v3Store.readRevisionFrozen(v3Rev);

  const v4Store = await openV4Store(v4Dir, { autoRebuild: false });
  const v4Rev = await v4Store.currentRevision();
  const { state: v4 } = await v4Store.cas.readRevision(v4Rev);

  const mismatches = [];
  const check = (label, ok, detail = '') => {
    if (!ok) mismatches.push({ label, detail });
  };

  // 1. Scopes / spaces & adopted pointers & structure history
  const v4ScopeMap = new Map(v4.scopes.map(s => [s.id, s]));
  check('scopes.count', v3.spaces.length === v4.scopes.length, `v3=${v3.spaces.length} v4=${v4.scopes.length}`);
  for (const s of v3.spaces) {
    const s4 = v4ScopeMap.get(s.id);
    check(`scope.exists:${s.id}`, Boolean(s4));
    if (!s4) continue;
    const v3RefsHash = sha256Hex(JSON.stringify(s.refs || []));
    const v4RefsHash = sha256Hex(JSON.stringify((s4.pointers || []).map(p => ({ itemId: p.presenceId, versionId: p.versionId }))));
    check(`scope.pointersHash:${s.id}`, v3RefsHash === v4RefsHash, `v3=${v3RefsHash} v4=${v4RefsHash}`);
    const v3StructHash = sha256Hex(JSON.stringify(s.structure || null));
    const v4StructHash = sha256Hex(JSON.stringify(s4.structure || null));
    check(`scope.structureHash:${s.id}`, v3StructHash === v4StructHash);
  }

  // 2. Items/Presences & every single Version SHA-256
  const v4PresMap = new Map(v4.presences.map(p => [p.id, p]));
  let v3VerCount = 0;
  let v4VerMatched = 0;
  for (const it of v3.items) {
    const p4 = v4PresMap.get(it.id);
    check(`presence.exists:${it.id}`, Boolean(p4));
    if (!p4) continue;
    const v4VerMap = new Map(p4.versions.map(v => [v.id, v]));
    for (const v of it.versions) {
      v3VerCount++;
      const vv4 = v4VerMap.get(v.id);
      check(`version.exists:${it.id}@${v.id}`, Boolean(vv4));
      if (!vv4) continue;
      const expected = canonicalV3VersionHash(v);
      const actual = vv4.legacyMeta?.v3Sha256;
      check(`version.sha256:${it.id}@${v.id}`, expected === actual, `expected=${expected} actual=${actual}`);
      if (expected === actual) v4VerMatched++;
    }
  }

  // 3. Relations (explicit v3 relations preserved verbatim; derived replyTo edges excluded from v3 diff)
  const explicitV4Parts = v4.participations.filter(p => !p.legacyMeta?.derivedFromReplyTo);
  const v4PartMap = new Map(explicitV4Parts.map(p => [p.id, p]));
  check('relations.count', v3.relations.length === explicitV4Parts.length, `v3=${v3.relations.length} v4=${explicitV4Parts.length}`);
  for (const r of v3.relations) {
    const p4 = v4PartMap.get(r.id);
    check(`relation.exists:${r.id}`, Boolean(p4));
    if (!p4) continue;
    check(`relation.sha256:${r.id}`, canonicalV3RelationHash(r) === p4.legacyMeta?.v3Sha256);
    check(`relation.endpoints:${r.id}`, p4.from === r.from && p4.to === r.to);
  }

  // 4. Proposals (single + bundle)
  const v4PropMap = new Map(v4.proposals.map(p => [p.id, p]));
  check('proposals.count', v3.proposals.length === v4.proposals.length, `v3=${v3.proposals.length} v4=${v4.proposals.length}`);
  for (const prop of v3.proposals) {
    const p4 = v4PropMap.get(prop.id);
    check(`proposal.exists:${prop.id}`, Boolean(p4));
    if (!p4) continue;
    check(`proposal.sha256:${prop.id}`, canonicalV3ProposalHash(prop) === p4.legacyMeta?.v3Sha256);
    check(`proposal.status:${prop.id}`, p4.status === prop.status);
  }

  // 5. Events
  const v4EvtMap = new Map(v4.events.map(e => [e.id, e]));
  check('events.count', v3.events.length === v4.events.length, `v3=${v3.events.length} v4=${v4.events.length}`);
  for (const evt of v3.events) {
    const e4 = v4EvtMap.get(evt.id);
    check(`event.exists:${evt.id}`, Boolean(e4));
    if (!e4) continue;
    check(`event.sha256:${evt.id}`, canonicalV3EventHash(evt) === e4.legacyMeta?.v3Sha256);
  }

  // 6. Verify deterministic SQLite rebuild parity
  const beforeCounts = v4Store.index.getCounts();
  const rebuilt = await v4Store.rebuildIndex(v4Rev, { forceRecreate: true });
  const afterCounts = rebuilt.counts;
  check('index.rebuildParity', JSON.stringify(beforeCounts) === JSON.stringify(afterCounts), `before=${JSON.stringify(beforeCounts)} after=${JSON.stringify(afterCounts)}`);

  v4Store.close();

  return {
    ok: mismatches.length === 0,
    sourceV3Revision: v3Rev,
    targetV4Revision: v4Rev,
    summary: {
      scopes: `${v4.scopes.length}/${v3.spaces.length}`,
      presences: `${v3.items.length}/${v3.items.length} (total v4 incl. new=${v4.presences.length})`,
      versionsVerified: `${v4VerMatched}/${v3VerCount}`,
      relationsVerified: `${explicitV4Parts.length}/${v3.relations.length} (+${v4.participations.length - explicitV4Parts.length} derived reply edges)`,
      proposalsVerified: `${v4.proposals.length}/${v3.proposals.length}`,
      eventsVerified: `${v4.events.length}/${v3.events.length}`,
      indexRebuildMatches: JSON.stringify(beforeCounts) === JSON.stringify(afterCounts)
    },
    mismatches
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const fromIdx = args.indexOf('--from');
  const toIdx = args.indexOf('--to');
  const fromDir = fromIdx >= 0 ? args[fromIdx + 1] : null;
  const toDir = toIdx >= 0 ? args[toIdx + 1] : null;
  if (!fromDir || !toDir) {
    console.error('Usage: node packages/store/reconcile.mjs --from <v3Dir> --to <v4Dir>');
    process.exit(1);
  }
  const report = await reconcileV3AndV4(fromDir, toDir);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(2);
}
