import { randomUUID } from 'node:crypto';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import * as z from 'zod/v4';
import '../src/data-table.js';
import '../src/models.js';
import '../src/domain.js';
import { groups, initialRevision, WorkspaceError } from './store.js';
import { approvedPublication, encodePublication, publicationHash, validatePublication } from './publication.js';

const { validate, kinds, initialStructure, checkParts, journeys, hasSelfLoopContext } = globalThis.ConcrescoDomain;
const { computeTable } = globalThis.ConcrescoTables;
const { evaluateModelPayload, impactAnalysis, collectBridges } = globalThis.ConcrescoModels;
const isoNow = () => new Date().toISOString();
const workspaceIndexCache = new WeakMap();
const MAX_IMPACT_CACHE = 128;
const MAX_PRE_IMPORT_BACKUPS = 20;
const compareCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function journeySearchText(journey) {
  if (!journey || typeof journey !== 'object') return '';
  const parts = [journey.now, journey.open, journey.note];
  if (Array.isArray(journey.steps)) {
    for (const s of journey.steps) {
      parts.push(s.when, s.title, s.before, s.insight, s.after);
      if (Array.isArray(s.people)) for (const p of s.people) parts.push(p.name, p.action);
      if (Array.isArray(s.sources)) for (const src of s.sources) parts.push(src.label, src.locator, src.text);
    }
  }
  return parts.filter(Boolean).join('\n');
}

function isBoundedParams(params) {
  if (params === undefined) return true;
  if (!params || typeof params !== 'object' || Array.isArray(params)) return false;
  const checkDepth = (val, depth) => {
    if (depth > 6) return false;
    if (!val || typeof val !== 'object') return true;
    const keys = Object.keys(val);
    if (depth === 0 && keys.length > 64) return false;
    for (let i = 0; i < keys.length; i++) {
      if (!checkDepth(val[keys[i]], depth + 1)) return false;
    }
    return true;
  };
  if (!checkDepth(params, 0)) return false;
  try {
    return JSON.stringify(params).length <= 32_768;
  } catch {
    return false;
  }
}

export function getWorkspaceIndex(state) {
  const cacheable = Object.isFrozen(state);
  if (cacheable && workspaceIndexCache.has(state)) return workspaceIndexCache.get(state);
  const itemsById = new Map();
  const searchDocs = [];
  const repliesByTarget = new Map();
  const researchQuestions = [];
  for (const item of state.items) {
    itemsById.set(item.id, item);
    const v0 = item.versions[0];
    const reply = v0?.replyTo;
    if (reply?.itemId) {
      let arr = repliesByTarget.get(reply.itemId);
      if (!arr) { arr = []; repliesByTarget.set(reply.itemId, arr); }
      arr.push({ itemId: item.id, targetVersionId: reply.versionId, versionId: v0.id, author: v0.author, at: v0.at, stance: reply.stance, stepId: reply.stepId });
    }
    if (item.kind === 'question' && reply?.stance === '与 Agent 讨论') researchQuestions.push(item);
    const versionsSearch = new Array(item.versions.length);
    for (let i = item.versions.length - 1; i >= 0; i--) {
      const v = item.versions[i];
      versionsSearch[i] = {
        id: v.id,
        title: v.title,
        text: [item.id, item.kind, v.title, v.body, v.journey && journeySearchText(v.journey)].join('\n').toLocaleLowerCase()
      };
    }
    searchDocs.push({ id: item.id, kind: item.kind, versions: versionsSearch });
  }
  const spacesById = new Map();
  const spaceRefMaps = new Map();
  const adoptedInByItem = new Map();
  for (const space of state.spaces) {
    spacesById.set(space.id, space);
    const refMap = new Map();
    for (const ref of space.refs) {
      refMap.set(ref.itemId, ref.versionId);
      let arr = adoptedInByItem.get(ref.itemId);
      if (!arr) { arr = []; adoptedInByItem.set(ref.itemId, arr); }
      arr.push({ spaceId: space.id, versionId: ref.versionId });
    }
    spaceRefMaps.set(space.id, refMap);
  }
  const proposalsById = new Map();
  const proposalsBySpace = new Map();
  const proposalsByItem = new Map();
  const openProposals = [];
  const openProposalsBySpace = new Map();
  const openProposalsByItem = new Map();
  const candidateSearchDocs = [];
  for (const p of state.proposals) {
    proposalsById.set(p.id, p);
    let ps = proposalsBySpace.get(p.spaceId);
    if (!ps) { ps = []; proposalsBySpace.set(p.spaceId, ps); }
    ps.push(p);
    if (p.kind !== 'bundle' && p.itemId) {
      let pi = proposalsByItem.get(p.itemId);
      if (!pi) { pi = []; proposalsByItem.set(p.itemId, pi); }
      pi.push(p);
    }
    if (p.status === 'open') {
      openProposals.push(p);
      let ops = openProposalsBySpace.get(p.spaceId);
      if (!ops) { ops = []; openProposalsBySpace.set(p.spaceId, ops); }
      ops.push(p);
      if (p.kind !== 'bundle' && p.itemId) {
        let opi = openProposalsByItem.get(p.itemId);
        if (!opi) { opi = []; openProposalsByItem.set(p.itemId, opi); }
        opi.push(p);
      }
      const bundle = p.kind === 'bundle';
      const version = bundle ? null : itemsById.get(p.itemId)?.versions.find(v => v.id === p.next);
      const content = bundle ? p.bundle : version;
      candidateSearchDocs.push({
        proposal: p,
        bundle,
        version,
        haystack: [p.id, p.spaceId, p.title, p.reason, p.itemId, JSON.stringify(content)].join(' ').toLocaleLowerCase()
      });
    }
  }
  const sortedRelations = [...state.relations].sort((a, b) => compareCodeUnit(String(a.id || ''), String(b.id || '')));
  const relationsById = new Map();
  const relationsByEndpoint = new Map();
  const relationsByFramework = new Map();
  for (const r of sortedRelations) {
    relationsById.set(r.id, r);
    let rf = relationsByEndpoint.get(r.from);
    if (!rf) { rf = []; relationsByEndpoint.set(r.from, rf); }
    rf.push(r);
    if (r.to !== r.from) {
      let rt = relationsByEndpoint.get(r.to);
      if (!rt) { rt = []; relationsByEndpoint.set(r.to, rt); }
      rt.push(r);
    }
    if (r.framework !== undefined) {
      let fw = relationsByFramework.get(r.framework);
      if (!fw) { fw = []; relationsByFramework.set(r.framework, fw); }
      fw.push(r);
    }
  }
  const index = {
    itemsById, spacesById, spaceRefMaps, adoptedInByItem,
    proposalsById, proposalsBySpace, proposalsByItem,
    openProposals, openProposalsBySpace, openProposalsByItem,
    repliesByTarget, researchQuestions, searchDocs, candidateSearchDocs,
    sortedRelations, relationsById, relationsByEndpoint, relationsByFramework,
    journeysList: null,
    bridgesResult: null,
    impactCache: new Map(),
    getJourneys() {
      if (!this.journeysList) this.journeysList = journeys(state);
      return this.journeysList;
    },
    getBridges() {
      if (!this.bridgesResult) this.bridgesResult = collectBridges(state);
      return this.bridgesResult;
    },
    getImpact(itemId) {
      if (this.impactCache.has(itemId)) {
        const hit = this.impactCache.get(itemId);
        this.impactCache.delete(itemId);
        this.impactCache.set(itemId, hit);
        return hit;
      }
      const computed = impactAnalysis(state, itemId);
      this.impactCache.set(itemId, computed);
      while (this.impactCache.size > MAX_IMPACT_CACHE) {
        this.impactCache.delete(this.impactCache.keys().next().value);
      }
      return computed;
    }
  };
  if (cacheable) workspaceIndexCache.set(state, index);
  return index;
}
export const id = z.string().min(1).max(200);
export const revision = z.string().regex(/^[a-f0-9]{64}$/);
const title = z.string().trim().min(1).max(160);
const body = z.string().max(50_000);
const reason = z.string().max(3000);
const compositionInput=z.object({
  featured:z.boolean(),
  basis:z.array(z.object({itemId:id,versionId:id}).strict()).max(64),
  views:z.array(z.object({itemId:id,mode:z.enum(['part','trend','bars','model','path','compare','balance','exchange','rank'])}).strict()).max(32)
}).strict().optional();
export const epistemicInput = z.object({
  origin: z.enum(['user_input', 'external_tool', 'ai_synthesis', 'async_worker']).optional(),
  verification: z.enum(['unverified', 'externally_grounded', 'disputed', 'failed_attempt']).optional(),
  adoption: z.enum(['candidate', 'adopted', 'rejected', 'archived']).optional(),
  condition: z.string().trim().min(1).max(1000).optional()
}).strict().optional();
export function integritySummary(state) {
  return {
    items: state.items.length,
    versions: state.items.reduce((sum, i) => sum + i.versions.length, 0),
    spaces: state.spaces.length,
    relations: state.relations.length,
    proposals: state.proposals.length,
    openProposals: state.proposals.filter(p => p.status === 'open').length,
    events: state.events.length
  };
}
export const recordInput = z.object({
  composition:compositionInput,
  epistemic: epistemicInput,
  kind: z.enum(Object.keys(kinds)), title, body, spaceId: id.optional(), payload: z.unknown().optional(),
  replyTo: z.object({
    itemId: id, versionId: id, stance: z.string().trim().min(1).max(50),
    stepId:id.optional(), quote: body.optional(), start: z.number().int().nonnegative().optional()
  }).strict().optional()
}).strict();
export const revisionInput = z.object({
  composition:compositionInput,
  epistemic: epistemicInput,
  itemId: id, parent: id, title, body, note: reason.optional(), payload: z.unknown().optional()
}).strict();

const description=z.string().min(1).max(1000);
const journeyInput=z.object({
  now:z.string().min(1).max(800),open:z.string().min(1).max(500),note:description.optional(),
  steps:z.array(z.object({
    id,when:id,title:id,before:description,insight:description,after:description,
    basis:z.enum(['documented','inferred','open']).describe('Evidence for influence: explicit link, interpretation or unresolved.'),
    parents:z.array(id).max(12).describe('IDs of earlier steps in this account that influenced this step.'),
    people:z.array(z.object({name:z.string().min(1).max(80),action:z.string().min(1).max(500)}).strict()).min(1).max(12),
    sources:z.array(z.union([
      z.object({kind:z.literal('record'),label:id,itemId:id,versionId:id}).strict(),
      z.object({kind:z.enum(['excerpt','commit','observation']),label:id,
        locator:z.string().min(1).max(500).describe('Line range, hex commit ID or observation context'),
        text:z.string().min(1).max(2000)}).strict()
    ])).min(1).max(12)
  }).strict()).min(1).max(80)
}).strict();

const bundleCompositionInput = z.object({
  featured: z.boolean(),
  basis: z.array(z.object({ itemId: id, versionId: id.optional() }).strict()).max(64),
  views: z.array(z.object({ itemId: id, mode: z.enum(['part','trend','bars','model','path','compare','balance','exchange','rank']) }).strict()).max(32)
}).strict().optional();
const bundleRecordInput = z.object({
  ref: id.optional(),
  kind: z.enum(Object.keys(kinds)),
  title,
  body,
  payload: z.unknown().optional(),
  composition: bundleCompositionInput,
  epistemic: epistemicInput
}).strict();
const bundleUpdateInput = z.object({
  itemId: id,
  base: id,
  title,
  body,
  payload: z.unknown().optional(),
  composition: bundleCompositionInput,
  epistemic: epistemicInput,
  journey: journeyInput.optional(),
  citations: z.array(z.object({
    versionId: id, stance: z.string().trim().min(1).max(50), quote: z.string().min(1).max(2000).optional()
  }).strict()).max(12).optional()
}).strict();
const bundlePlacementInput = z.object({
  partId: z.string().trim().min(1).max(120),
  partName: z.string().trim().min(1).max(120).optional(),
  partNote: z.string().max(5000).optional(),
  member: id,
  entry: z.boolean().optional()
}).strict();
const bundlePartLinkInput = z.object({
  parentPartId: z.string().trim().min(1).max(120),
  childPartId: z.string().trim().min(1).max(120)
}).strict().refine(l => l.parentPartId !== l.childPartId, { message: 'parentPartId and childPartId must differ.' });
export const relationInput = z.object({ from: id, to: id, type: z.string().trim().min(1).max(50),
  framework: z.string().trim().min(1).max(240).optional(),
  conditions: z.string().trim().min(1).max(2000).optional(),
  basis: z.string().trim().min(1).max(4000).optional(),
  // dependency:true marks this relation as a dependency edge for impact
  // analysis regardless of its (framework) type. Default direction is
  // `from` depends on `to`, matching the legacy whitelist types;
  // dependencyDirection 'to-depends-on-from' covers flow-typed relations
  // whose arrow runs opposite to the dependency.
  dependency: z.boolean().optional(),
  dependencyDirection: z.enum(['from-depends-on-to', 'to-depends-on-from']).optional()
}).strict().refine(r => r.dependencyDirection === undefined || r.dependency === true,
  { message: 'dependencyDirection requires dependency: true' });
const contextKeys = ['framework','conditions','basis','dependency','dependencyDirection'];
const sameContext = (a,b) => contextKeys.every(k => a[k] === b[k]);
const relationContext = r => Object.fromEntries(contextKeys.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
// A relation update patches only the context of an existing relation; its
// identity (id, from, to, type) never changes, so backfilling a dependency
// mark does not create a parallel duplicate edge. `set` values of null clear
// a field. Optional `base` pins the context the proposer saw (null = field
// absent); adoption fails with a conflict if it has since changed.
const relationContextPatch = z.object({
  framework: z.string().trim().min(1).max(240).nullable().optional(),
  conditions: z.string().trim().min(1).max(2000).nullable().optional(),
  basis: z.string().trim().min(1).max(4000).nullable().optional(),
  dependency: z.boolean().nullable().optional(),
  dependencyDirection: z.enum(['from-depends-on-to', 'to-depends-on-from']).nullable().optional()
}).strict();
const bundleRelationUpdateInput = z.object({
  relationId: id,
  base: relationContextPatch.optional(),
  set: relationContextPatch.refine(patch => Object.keys(patch).length > 0,
    { message: 'relation update set must change at least one context field' })
}).strict();
const bundleInput = z.object({
  records: z.array(bundleRecordInput).max(30).optional(),
  updates: z.array(bundleUpdateInput).max(10).optional(),
  relations: z.array(relationInput).max(60).optional(),
  relationUpdates: z.array(bundleRelationUpdateInput).max(60).optional(),
  placements: z.array(bundlePlacementInput).max(30).optional(),
  partLinks: z.array(bundlePartLinkInput).max(60).optional(),
  checks: z.array(z.string().trim().min(1).max(500)).max(20).optional()
}).strict();

export const proposalInput = z.object({
  spaceId: id,
  reason,
  title: title.optional(),
  itemId: id.optional(),
  base: id.optional(),
  body: body.optional(),
  composition: compositionInput,
  epistemic: epistemicInput,
  journey: journeyInput.optional(),
  payload: z.unknown().optional(),
  citations: z.array(z.object({
    versionId: id, stance: z.string().trim().min(1).max(50), quote: z.string().min(1).max(2000).optional()
  }).strict()).max(12).optional(),
  bundle: bundleInput.optional()
}).strict();
export const spaceInput = z.object({ name: z.string().trim().min(1).max(100), description: z.string().max(5000) }).strict();
export const referenceInput = z.object({ spaceId: id, itemId: id, versionId: id }).strict();
export const unreferenceInput = z.object({ spaceId: id, itemId: id }).strict();
export const calculationInput = z.object({
  itemId: id, versionId: id, operation: z.enum(['summary', 'multiplier']),
  columns: z.array(z.number().int().min(0)).min(1).max(2), spaceId: id.optional()
}).strict();
export const decisionInput = z.object({ proposalId: id, status: z.enum(['adopted', 'kept']) }).strict();
const boundedParams = z.record(z.string(), z.unknown())
  .refine(isBoundedParams, { message: 'params must have <= 64 top-level keys, depth <= 6, and serialized size <= 32 KiB.' })
  .optional();
export const evaluateModelInput = z.object({
  itemId: id,
  versionId: id,
  params: boundedParams,
  startItemId: id.optional()
}).strict();
export const saveRunInput = z.object({
  modelItemId: id,
  modelVersionId: id,
  inputRefs: z.array(z.object({ itemId: id, versionId: id }).strict()).max(12).optional(),
  params: boundedParams,
  startItemId: id.optional(),
  title: title.optional(),
  note: reason.optional(),
  spaceId: id.optional()
}).strict();

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new WorkspaceError(422, 'invalid_input', 'Check the supplied fields.', result.error.issues);
  }
  return result.data;
}

function normalized(value) {
  try {
    const state = validate(structuredClone(value));
    for (const key of groups) {
      const ids = state[key].map(entry => entry.id);
      if (ids.some(value => !value) || new Set(ids).size !== ids.length) {
        throw Error('Artifact IDs must be nonempty and unique within their collection.');
      }
    }
    return state;
  } catch (error) {
    throw new WorkspaceError(422, 'invalid_workspace', error.message);
  }
}

function requireScope(actor, scope) {
  if (!actor?.scopes.includes(scope)) {
    throw new WorkspaceError(403, 'forbidden', 'This participant needs the ' + scope + ' permission.');
  }
}

function find(entries, identifier) {
  const entry = entries.find(entry => entry.id === identifier);
  if (!entry) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
  return entry;
}

function appendEvent(state, actor, text, spaceId = null) {
  state.events.unshift({ id: randomUUID(), at: isoNow(), text, spaceId, author: actor.id });
}

function synchronizeEvents(current, next, actor) {
  const priorEvents = new Map(current.events.map(event => [event.id, event]));
  const additions = next.events.filter(event => !priorEvents.has(event.id));
  next.events = [
    ...additions.map(event => ({ ...event, author: actor.id, at: isoNow() })),
    ...current.events
  ];
}

function preserveLineage(current, next, actor) {
  const priorItems = new Map(current.items.map(entry => [entry.id, entry]));
  const nextItems = new Map(next.items.map(entry => [entry.id, entry]));
  const priorSpaces = new Map(current.spaces.map(entry => [entry.id, entry]));
  const nextSpaces = new Map(next.spaces.map(entry => [entry.id, entry]));
  for (const [key, versions, checkMeta] of [
    ['items', entry => entry.versions, (prior, replacement) => {
      if (replacement.kind !== prior.kind) {
        throw new WorkspaceError(422, 'history_rewrite', 'Existing record kind is immutable.');
      }
    }],
    ['spaces', entry => entry.structure.revisions, (prior, replacement) => {
      if (replacement.createdAt !== prior.createdAt) {
        throw new WorkspaceError(422, 'history_rewrite', 'Existing space creation timestamp is immutable.');
      }
    }]
  ]) {
    const previous = key === 'items' ? priorItems : priorSpaces;
    const updated = key === 'items' ? nextItems : nextSpaces;
    for (const entry of previous.values()) {
      const replacement = updated.get(entry.id);
      const original = versions(entry);
      if (!replacement || !same(versions(replacement).slice(0, original.length), original)) {
        throw new WorkspaceError(422, 'history_rewrite', 'Existing artifacts and version history must be retained.');
      }
      checkMeta(entry, replacement);
    }
    for (const entry of next[key]) {
      const prior = previous.get(entry.id);
      if (!prior && key === 'spaces') entry.createdAt = isoNow();
      const start = prior ? versions(prior).length : 0;
      for (const version of versions(entry).slice(start)) {
        version.author = actor.id;
        version.at = isoNow();
      }
    }
  }
  const priorRelations = new Map(current.relations.map(r => [r.id, r]));
  const nextRelations = new Map(next.relations.map(r => [r.id, r]));
  for (const relation of priorRelations.values()) {
    if (!same(nextRelations.get(relation.id), relation)) {
      throw new WorkspaceError(422, 'history_rewrite', 'Existing relation history must be retained.');
    }
  }
  for (const space of next.spaces) {
    const priorSpace = priorSpaces.get(space.id);
    const priorStructProposals = new Map((priorSpace?.structure.proposals ?? []).map(p => [p.revisionId, p]));
    const adoptedRevisions = new Set();
    for (const proposal of space.structure.proposals) {
      if (!priorStructProposals.has(proposal.revisionId)) {
        if (proposal.status !== 'open' || proposal.decidedAt !== undefined || proposal.decidedBy !== undefined) {
          throw new WorkspaceError(422, 'history_rewrite', 'New space structure proposals must start open.');
        }
      } else {
        const prior = priorStructProposals.get(proposal.revisionId);
        const { status, decidedAt, decidedBy, ...content } = proposal;
        const { status: oldStatus, decidedAt: oldAt, decidedBy: oldBy, ...priorContent } = prior;
        if (!same(content, priorContent) || (oldStatus !== 'open' && !same(proposal, prior))) {
          throw new WorkspaceError(422, 'history_rewrite', 'Existing space structure proposal history must be retained.');
        }
        if (status !== oldStatus) {
          if (oldStatus !== 'open' || !['adopted', 'kept'].includes(status)) {
            throw new WorkspaceError(422, 'history_rewrite', 'Invalid space structure proposal transition.');
          }
          proposal.decidedAt = isoNow();
          proposal.decidedBy = actor.id;
          if (status === 'adopted') adoptedRevisions.add(proposal.revisionId);
        }
        priorStructProposals.delete(proposal.revisionId);
      }
    }
    if (priorStructProposals.size) {
      throw new WorkspaceError(422, 'history_rewrite', 'Existing space structure proposals must be retained.');
    }
    if (priorSpace && space.structure.head !== priorSpace.structure.head) {
      const headRevision = space.structure.revisions.find(r => r.id === space.structure.head);
      if (!adoptedRevisions.has(space.structure.head) || headRevision?.parent !== priorSpace.structure.head) {
        throw new WorkspaceError(422, 'history_rewrite',
          'Space structure head can only advance by adopting an open proposal on the current head.');
      }
    }
  }
  const priorProposals = new Map(current.proposals.map(p => [p.id, p]));
  const adoptedRefTransitions = new Map();
  for (const proposal of next.proposals) {
    if (!priorProposals.has(proposal.id)) {
      if (proposal.status !== 'open' || proposal.decidedAt !== undefined || proposal.decidedBy !== undefined) {
        throw new WorkspaceError(422, 'history_rewrite', 'New contributions must start open.');
      }
      if (proposal.source !== undefined) {
        throw new WorkspaceError(422, 'invalid_publication', 'Verified external sources can only be created by the server import endpoint.');
      }
      const targetSpace = priorSpaces.get(proposal.spaceId) ?? nextSpaces.get(proposal.spaceId);
      if (proposal.kind === 'bundle') {
        throw new WorkspaceError(422, 'invalid_proposal', 'Bundle proposals must be submitted through the proposal endpoint.');
      }
      if (!targetSpace?.refs.some(ref => ref.itemId === proposal.itemId && ref.versionId === proposal.base)) {
        throw new WorkspaceError(409, 'proposal_base_conflict', 'The space has adopted a different version.');
      }
      proposal.author = actor.id;
      proposal.at = isoNow();
    } else {
      const prior = priorProposals.get(proposal.id);
      if (prior.kind === 'bundle') {
        if (!same(proposal, prior)) {
          throw new WorkspaceError(422, 'history_rewrite', 'Bundle proposals must be decided through the decision endpoint.');
        }
        priorProposals.delete(proposal.id);
        continue;
      }
      const { status, decidedAt, decidedBy, ...content } = proposal;
      const { status: oldStatus, decidedAt: oldAt, decidedBy: oldBy, ...priorContent } = prior;
      if (!same(content, priorContent) || (oldStatus !== 'open' && !same(proposal, prior))) {
        throw new WorkspaceError(422, 'history_rewrite', 'Existing contribution history must be retained.');
      }
      if (status !== oldStatus) {
        if (oldStatus !== 'open' || !['adopted', 'kept'].includes(status)) {
          throw new WorkspaceError(422, 'history_rewrite', 'Invalid contribution transition.');
        }
        if (status === 'adopted') {
          const priorSpace = priorSpaces.get(proposal.spaceId);
          const nextSpace = nextSpaces.get(proposal.spaceId);
          const priorRef = priorSpace?.refs.find(ref => ref.itemId === proposal.itemId);
          if (!priorRef || priorRef.versionId !== proposal.base) {
            throw new WorkspaceError(409, 'proposal_base_conflict', 'The contribution needs a new base.');
          }
          const nextRef = nextSpace?.refs.find(ref => ref.itemId === proposal.itemId);
          if (!nextRef || nextRef.versionId !== proposal.next) {
            throw new WorkspaceError(422, 'history_rewrite',
              'Adopting a contribution must update the space reference to the proposed version.');
          }
          const key = proposal.spaceId + '\0' + proposal.itemId;
          if (adoptedRefTransitions.has(key)) {
            throw new WorkspaceError(409, 'proposal_base_conflict',
              'Only one contribution per record and space can be adopted at a time.');
          }
          adoptedRefTransitions.set(key, { base: proposal.base, next: proposal.next });
        }
        proposal.decidedAt = isoNow();
        proposal.decidedBy = actor.id;
      }
      priorProposals.delete(proposal.id);
    }
  }
  if (priorProposals.size) {
    throw new WorkspaceError(422, 'history_rewrite', 'Existing contributions must be retained.');
  }
  for (const space of next.spaces) {
    const priorSpace = priorSpaces.get(space.id);
    if (!priorSpace) continue;
    const priorRefs = new Map(priorSpace.refs.map(ref => [ref.itemId, ref.versionId]));
    const nextRefs = new Map(space.refs.map(ref => [ref.itemId, ref.versionId]));
    for (const [itemId, priorVersionId] of priorRefs) {
      if (!nextRefs.has(itemId)) {
        throw new WorkspaceError(422, 'history_rewrite',
          'Removing a space reference requires the explicit unreference operation.');
      }
      const nextVersionId = nextRefs.get(itemId);
      if (nextVersionId !== priorVersionId) {
        const transition = adoptedRefTransitions.get(space.id + '\0' + itemId);
        if (!transition || transition.base !== priorVersionId || transition.next !== nextVersionId) {
          throw new WorkspaceError(422, 'history_rewrite',
            'Adopted record version can only change by adopting an open contribution on the current base.');
        }
      }
    }
    for (const [itemId, nextVersionId] of nextRefs) {
      if (!priorRefs.has(itemId)) {
        if (priorItems.has(itemId)) {
          throw new WorkspaceError(422, 'history_rewrite',
            'Linking an existing record into an existing space requires the explicit reference operation.');
        }
        const createdItem = nextItems.get(itemId);
        if (nextVersionId !== createdItem?.versions[0]?.id) {
          throw new WorkspaceError(422, 'history_rewrite',
            'New record references must point to the initial version.');
        }
      }
    }
  }
}

function migrationPlan(state, value, alreadyNormalized = false) {
  const source = alreadyNormalized ? value : normalized(value);
  const empty = groups.every(key => !state[key].length);
  const next = empty ? { ...source } : { ...state };
  const additions = {};
  const conflicts = [];
  for (const key of groups) {
    const existing = new Map(state[key].map(entry => [entry.id, entry]));
    const added = source[key].filter(entry => {
      const previous = existing.get(entry.id);
      if (!previous) return true;
      if (!same(previous, entry)) conflicts.push({ collection: key, id: entry.id });
      return false;
    });
    additions[key] = added.length;
    next[key] = [...state[key], ...added];
  }
  // Validate the merged graph, not just both inputs.
  const validated = !conflicts.length ? normalized(next) : next;
  return { next: validated, additions, conflicts, changed: empty && !same(state, validated) || Object.values(additions).some(Boolean) };
}

function materializeBundle(state, space, proposal, actor) {
  const b = proposal.bundle || {};
  const records = b.records ?? [];
  const updates = b.updates ?? [];
  const relations = b.relations ?? [];
  const relationUpdates = b.relationUpdates ?? [];
  const placements = b.placements ?? [];
  const partLinks = b.partLinks ?? [];
  const itemsById = new Map(state.items.map(i => [i.id, i]));
  const aliasMap = new Map();
  const usedAliases = new Set();
  for (const rec of records) {
    if (rec.ref !== undefined) {
      if (usedAliases.has(rec.ref)) {
        throw new WorkspaceError(422, 'invalid_bundle', 'Duplicate temporary ref in bundle: ' + rec.ref);
      }
      if (itemsById.has(rec.ref)) {
        throw new WorkspaceError(422, 'invalid_bundle', 'Temporary ref collides with existing record ID: ' + rec.ref);
      }
      usedAliases.add(rec.ref);
      const ids = { itemId: randomUUID(), versionId: randomUUID() };
      aliasMap.set(rec.ref, ids);
      aliasMap.set('ref:' + rec.ref, ids);
    }
  }
  const resolveItemId = raw => {
    const mapped = aliasMap.get(raw);
    return mapped ? mapped.itemId : raw;
  };
  const resolveVersionRef = refObj => {
    if (!refObj || typeof refObj !== 'object') return refObj;
    const mapped = aliasMap.get(refObj.itemId);
    if (mapped) {
      return { itemId: mapped.itemId, versionId: mapped.versionId };
    }
    if (!refObj.versionId) {
      throw new WorkspaceError(422, 'invalid_bundle', 'Existing record reference requires versionId: ' + refObj.itemId);
    }
    return { itemId: refObj.itemId, versionId: refObj.versionId };
  };
  const resolveComposition = comp => {
    if (!comp) return undefined;
    return {
      featured: comp.featured,
      views: comp.views.map(v => ({ itemId: resolveItemId(v.itemId), mode: v.mode })),
      basis: comp.basis.map(resolveVersionRef)
    };
  };
  const resolvePayloadRefs = rawPayload => {
    if (rawPayload === undefined) return undefined;
    const pl = structuredClone(rawPayload);
    if (pl && typeof pl === 'object') {
      if (pl.type === 'formula-model' && pl.chain) {
        if (pl.chain.source) pl.chain.source = resolveVersionRef(pl.chain.source);
        if (pl.chain.table) pl.chain.table = resolveVersionRef(pl.chain.table);
      }
      if (pl.type === 'mapping') {
        if (pl.modelRef) pl.modelRef = resolveVersionRef(pl.modelRef);
        if (pl.targetRef) pl.targetRef = resolveVersionRef(pl.targetRef);
      }
    }
    return pl;
  };
  for (const upd of updates) {
    const currentRef = space.refs.find(r => r.itemId === upd.itemId);
    if (!currentRef || currentRef.versionId !== upd.base) {
      throw new WorkspaceError(409, 'proposal_base_conflict', 'The space has adopted a different version for ' + upd.itemId + '.');
    }
  }
  const adoptedRecords = [];
  for (const rec of records) {
    const mapped = rec.ref !== undefined ? aliasMap.get(rec.ref) : { itemId: randomUUID(), versionId: randomUUID() };
    const payload = resolvePayloadRefs(rec.payload);
    const composition = resolveComposition(rec.composition);
    const epistemic = rec.epistemic ? { ...rec.epistemic, adoption: 'adopted' } : undefined;
    state.items.push({
      id: mapped.itemId,
      kind: rec.kind,
      versions: [{
        id: mapped.versionId,
        parent: null,
        title: rec.title,
        body: rec.body,
        ...(payload !== undefined ? { payload } : {}),
        ...(composition !== undefined ? { composition } : {}),
        ...(epistemic !== undefined ? { epistemic } : {}),
        author: proposal.author,
        at: proposal.at
      }]
    });
    space.refs.push({ itemId: mapped.itemId, versionId: mapped.versionId });
    adoptedRecords.push({ ...(rec.ref !== undefined ? { ref: rec.ref } : {}), itemId: mapped.itemId, versionId: mapped.versionId });
  }
  const adoptedUpdates = [];
  for (const upd of updates) {
    const item = find(state.items, upd.itemId);
    const baseVer = find(item.versions, upd.base);
    const nextId = randomUUID();
    const payload = upd.payload !== undefined ? resolvePayloadRefs(upd.payload) : baseVer.payload;
    const composition = upd.composition !== undefined ? resolveComposition(upd.composition) : baseVer.composition;
    const rawEpistemic = upd.epistemic ?? baseVer.epistemic;
    const epistemic = rawEpistemic ? { ...rawEpistemic, adoption: 'adopted' } : undefined;
    item.versions.push({
      id: nextId,
      parent: upd.base,
      title: upd.title,
      body: upd.body,
      ...(payload !== undefined ? { payload } : {}),
      ...(composition !== undefined ? { composition } : {}),
      ...(epistemic !== undefined ? { epistemic } : {}),
      ...(upd.journey ? { journey: upd.journey } : {}),
      note: proposal.reason,
      author: proposal.author,
      at: proposal.at
    });
    const spaceRef = space.refs.find(r => r.itemId === upd.itemId);
    spaceRef.versionId = nextId;
    adoptedUpdates.push({ itemId: upd.itemId, base: upd.base, next: nextId });
  }
  const relationIds = [];
  for (const rel of relations) {
    const from = resolveItemId(rel.from);
    const to = resolveItemId(rel.to);
    find(state.items, from);
    find(state.items, to);
    if (from === to && !hasSelfLoopContext(rel)) {
      throw new WorkspaceError(422, 'invalid_relation', 'Self-loop relations require non-empty conditions or basis explaining the internal cycle.');
    }
    const existing = state.relations.find(r => r.from === from && r.to === to && r.type === rel.type && sameContext(r,rel));
    if (existing) {
      relationIds.push(existing.id);
    } else {
      const relationId = randomUUID();
      state.relations.push({ id: relationId, ...rel, from, to });
      relationIds.push(relationId);
    }
  }
  const adoptedRelationUpdates = [];
  const seenRelationUpdates = new Set();
  for (const upd of relationUpdates) {
    if (seenRelationUpdates.has(upd.relationId)) {
      throw new WorkspaceError(422, 'invalid_bundle', 'Duplicate relation update in bundle: ' + upd.relationId);
    }
    seenRelationUpdates.add(upd.relationId);
    const relation = state.relations.find(r => r.id === upd.relationId);
    if (!relation) {
      throw new WorkspaceError(422, 'invalid_bundle', 'Relation update target does not exist: ' + upd.relationId);
    }
    for (const [key, expected] of Object.entries(upd.base ?? {})) {
      if ((relation[key] ?? null) !== expected) {
        throw new WorkspaceError(409, 'proposal_base_conflict',
          'Relation ' + upd.relationId + ' context field ' + key + ' has changed since the proposal base.');
      }
    }
    const before = relationContext(relation);
    for (const [key, value] of Object.entries(upd.set)) {
      if (value === null) delete relation[key];
      else relation[key] = value;
    }
    if (relation.dependencyDirection !== undefined && relation.dependency !== true) {
      throw new WorkspaceError(422, 'invalid_relation', 'dependencyDirection requires dependency: true');
    }
    if (relation.from === relation.to && !hasSelfLoopContext(relation)) {
      throw new WorkspaceError(422, 'invalid_relation', 'Self-loop relations require non-empty conditions or basis explaining the internal cycle.');
    }
    adoptedRelationUpdates.push({ relationId: relation.id, before, after: relationContext(relation) });
  }
  let structureRevisionId;
  if (placements.length || partLinks.length) {
    const head = space.structure.revisions.find(r => r.id === space.structure.head);
    const parts = structuredClone(head.parts);
    let changed = false;
    for (const pl of placements) {
      const memberId = resolveItemId(pl.member);
      find(state.items, memberId);
      if (!space.refs.some(r => r.itemId === memberId)) {
        throw new WorkspaceError(422, 'invalid_bundle', 'Structure placement member must be adopted in the target space: ' + pl.member);
      }
      let part = parts.find(pt => pt.id === pl.partId);
      if (!part) {
        if (!pl.partName || !pl.partName.trim()) {
          throw new WorkspaceError(422, 'invalid_bundle', 'New structure part requires partName: ' + pl.partId);
        }
        part = { id: pl.partId, name: pl.partName.trim(), note: pl.partNote ?? '', members: [], children: [] };
        parts.push(part);
        changed = true;
      }
      if (!part.members.includes(memberId)) {
        part.members.push(memberId);
        changed = true;
      }
      if (pl.entry === true && part.entryId !== memberId) {
        part.entryId = memberId;
        changed = true;
      }
    }
    for (const lk of partLinks) {
      const parentPart = parts.find(pt => pt.id === lk.parentPartId);
      const childPart = parts.find(pt => pt.id === lk.childPartId);
      if (!parentPart) {
        throw new WorkspaceError(422, 'invalid_bundle', 'Unknown parentPartId in partLinks: ' + lk.parentPartId);
      }
      if (!childPart) {
        throw new WorkspaceError(422, 'invalid_bundle', 'Unknown childPartId in partLinks: ' + lk.childPartId);
      }
      if (lk.parentPartId === lk.childPartId) {
        throw new WorkspaceError(422, 'invalid_bundle', 'partLinks cannot link a part to itself: ' + lk.parentPartId);
      }
      if (!parentPart.children.includes(lk.childPartId)) {
        parentPart.children.push(lk.childPartId);
        changed = true;
      }
    }
    if (changed) {
      try {
        checkParts(parts, new Set(space.refs.map(r => r.itemId)));
      } catch (error) {
        throw new WorkspaceError(422, 'invalid_bundle', error.message);
      }
      structureRevisionId = randomUUID();
      const decidedAt = isoNow();
      space.structure.revisions.push({
        id: structureRevisionId,
        parent: space.structure.head,
        parts,
        reason: '复合提案归位：' + proposal.title,
        author: proposal.author,
        at: proposal.at
      });
      space.structure.proposals.push({
        revisionId: structureRevisionId,
        status: 'adopted',
        decidedBy: actor.id,
        decidedAt
      });
      space.structure.head = structureRevisionId;
    }
  }
  return {
    records: adoptedRecords,
    updates: adoptedUpdates,
    relationIds,
    ...(adoptedRelationUpdates.length ? { relationUpdates: adoptedRelationUpdates } : {}),
    ...(structureRevisionId ? { structureRevisionId } : {})
  };
}

function addBundleProposal(state, actor, input) {
  const space = find(state.spaces, input.spaceId);
  const b = input.bundle;
  const records = b.records ?? [];
  const updates = b.updates ?? [];
  const relations = b.relations ?? [];
  const relationUpdates = b.relationUpdates ?? [];
  const placements = b.placements ?? [];
  const partLinks = b.partLinks ?? [];
  const checks = b.checks ?? [];
  if (!records.length && !updates.length && !relations.length && !relationUpdates.length && !placements.length && !partLinks.length) {
    throw new WorkspaceError(422, 'invalid_bundle', 'A bundle proposal must include at least one record, update, relation, relation update, placement, or partLink.');
  }
  const bundleTitle = (input.title || records[0]?.title || updates[0]?.title || input.reason || '复合贡献').slice(0, 160);
  const proposal = {
    id: randomUUID(),
    kind: 'bundle',
    spaceId: space.id,
    title: bundleTitle,
    reason: input.reason,
    status: 'open',
    author: actor.id,
    at: isoNow(),
    bundle: { records, updates, relations, ...(relationUpdates.length ? { relationUpdates } : {}), placements, ...(partLinks.length ? { partLinks } : {}), ...(checks.length ? { checks } : {}) }
  };
  // Dry-run materialization and full workspace validation before saving candidate.
  const probe = structuredClone(state);
  const probeSpace = find(probe.spaces, space.id);
  materializeBundle(probe, probeSpace, proposal, actor);
  normalized(probe);
  state.proposals.push(proposal);
  appendEvent(state, actor, `提交复合贡献「${bundleTitle}」（新建 ${records.length} · 更新 ${updates.length} · 关系 ${relations.length}${relationUpdates.length ? ' · 关系更新 ' + relationUpdates.length : ''} · 归位 ${placements.length}${partLinks.length ? ' · 连边 ' + partLinks.length : ''}）`, space.id);
  return {
    id: proposal.id,
    kind: 'bundle',
    status: 'open',
    counts: { records: records.length, updates: updates.length, relations: relations.length, ...(relationUpdates.length ? { relationUpdates: relationUpdates.length } : {}), placements: placements.length, ...(partLinks.length ? { partLinks: partLinks.length } : {}), checks: checks.length }
  };
}

function addProposal(state, actor, input, source) {
  if (input.bundle !== undefined) {
    if (input.itemId !== undefined || input.base !== undefined || input.body !== undefined || input.payload !== undefined || input.composition !== undefined || input.journey !== undefined || input.citations !== undefined) {
      throw new WorkspaceError(422, 'invalid_input', 'Do not mix classic single-record proposal fields with bundle.');
    }
    return addBundleProposal(state, actor, input);
  }
  if (!input.itemId || !input.base || !input.title || input.body === undefined) {
    throw new WorkspaceError(422, 'invalid_input', 'Single-record proposal requires itemId, base, title, and body (or pass bundle).');
  }
  const item = find(state.items, input.itemId);
  const space = find(state.spaces, input.spaceId);
  if (!space.refs.some(ref => ref.itemId === item.id && ref.versionId === input.base)) {
    throw new WorkspaceError(409, 'proposal_base_conflict', 'The space has adopted a different version.');
  }
  const versionId = randomUUID();
  const proposalId = randomUUID();
  const at = isoNow();
  const epistemic = input.epistemic ? { ...input.epistemic, adoption: input.epistemic.adoption ?? 'candidate' } : undefined;
  item.versions.push({
    id: versionId, parent: input.base, title: input.title, body: input.body,
    ...(input.payload !== undefined ? { payload: input.payload } : {}),
    ...((input.composition ?? item.versions.find(v => v.id === input.base)?.composition) !== undefined
      ? { composition: input.composition ?? item.versions.find(v => v.id === input.base)?.composition }
      : {}),
    ...(epistemic && { epistemic }),
    ...(input.journey && { journey: input.journey }), note: input.reason, author: actor.id, at
  });
  state.proposals.push({
    id: proposalId, base: input.base, next: versionId, itemId: item.id, spaceId: space.id,
    reason: input.reason, ...(input.citations && { citations: input.citations }), status: 'open', author: actor.id, at, ...(source && { source })
  });
  appendEvent(state, actor, '提交对「' + input.title + '」的贡献', space.id);
  return { id: proposalId, versionId, status: 'open' };
}

export function createWorkspace(store, { publications } = {}) {
  async function write(actor, scope, base, name, change) {
    requireScope(actor, scope);
    parse(revision, base);
    const current = await store.read();
    if (current.revision !== base) throw await store.conflict();
    const { state, result, skip, alreadyNormalized } = await change(current.state);
    if (skip) return { revision: base, ...result };
    const validated = alreadyNormalized ? state : normalized(state);
    const committed = await store.commit(base, validated, { name, actor: actor.id, at: isoNow() });
    return { ...committed, ...result };
  }

  const readStoreFrozen = () => (store.readFrozen ? store.readFrozen() : store.read());
  const readRevisionStoreFrozen = rev => (store.readRevisionFrozen ? store.readRevisionFrozen(rev) : store.readRevision(rev));

  return {
    async snapshot(actor) {
      requireScope(actor, 'read');
      return store.read();
    },
    async snapshotReadOnly(actor) {
      requireScope(actor, 'read');
      return readStoreFrozen();
    },
    async snapshotBuffer(actor) {
      requireScope(actor, 'read');
      if (store.snapshotBuffer) return store.snapshotBuffer();
      const data = await readStoreFrozen();
      return { revision: data.revision, buffer: Buffer.from(JSON.stringify(data), 'utf8') };
    },
    async head(actor) {
      requireScope(actor, 'read');
      return { revision: await store.currentRevision() };
    },
    async checkpoint(actor, key) {
      requireScope(actor, 'backup');
      const snapshot = await readRevisionStoreFrozen(parse(revision, key));
      return { revision: snapshot.revision, state: snapshot.state };
    },
    async record(actor, key) {
      requireScope(actor, 'read');
      const { revision, state } = await readStoreFrozen();
      const record = getWorkspaceIndex(state).itemsById.get(parse(id, key));
      if (!record) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      return { revision, record };
    },
    async comparison(actor, key) {
      requireScope(actor, 'read');
      const { revision, state } = await readStoreFrozen();
      const idx = getWorkspaceIndex(state);
      const proposal = idx.proposalsById.get(parse(id, key));
      if (!proposal) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      const space = idx.spacesById.get(proposal.spaceId);
      if (!space) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      if (proposal.kind === 'bundle') {
        const b = proposal.bundle;
        const head = space.structure.revisions.find(r => r.id === space.structure.head);
        const refTitle = new Map((b.records ?? []).filter(r => r.ref).flatMap(r => [[r.ref, r.title], ['ref:' + r.ref, r.title]]));
        const titleOf = raw => refTitle.get(raw) || idx.itemsById.get(raw)?.versions.at(-1)?.title || raw;
        const spaceRefMap = idx.spaceRefMaps.get(space.id);
        const updates = (b.updates ?? []).map(u => {
          const item = idx.itemsById.get(u.itemId);
          const adoptedVersionId = spaceRefMap?.get(u.itemId) ?? null;
          return {
            ...u,
            baseVersion: item?.versions.find(v => v.id === u.base) ?? null,
            adoptedVersionId,
            stale: adoptedVersionId !== u.base
          };
        });
        const relations = (b.relations ?? []).map(r => ({
          ...r,
          fromTitle: titleOf(r.from),
          toTitle: titleOf(r.to)
        }));
        const relationUpdates = (b.relationUpdates ?? []).map(upd => {
          const relation = idx.relationsById.get(upd.relationId);
          return {
            ...upd,
            relation: relation ? { id: relation.id, from: relation.from, to: relation.to, type: relation.type,
              fromTitle: titleOf(relation.from), toTitle: titleOf(relation.to),
              current: relationContext(relation) } : null
          };
        });
        const placements = (b.placements ?? []).map(pl => ({
          ...pl,
          memberTitle: titleOf(pl.member),
          isNewPart: !head?.parts.some(pt => pt.id === pl.partId)
        }));
        return {
          revision,
          proposal,
          space: { id: space.id, name: space.name },
          records: b.records ?? [],
          updates,
          relations,
          relationUpdates,
          placements,
          partLinks: b.partLinks ?? [],
          checks: b.checks ?? [],
          adopted: proposal.adopted ?? null
        };
      }
      const item = idx.itemsById.get(proposal.itemId);
      if (!item) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      return {
        revision, proposal, base: find(item.versions, proposal.base), candidate: find(item.versions, proposal.next),
        adoptedVersion: idx.spaceRefMaps.get(space.id)?.get(item.id) ?? null
      };
    },
    async search(actor, query = '') {
      requireScope(actor, 'read');
      const terms = parse(z.string().max(400), query).toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
      const { state, revision } = await readStoreFrozen();
      const idx = getWorkspaceIndex(state);
      const records = [];
      for (const doc of idx.searchDocs) {
        let matched = null;
        for (let i = doc.versions.length - 1; i >= 0; i--) {
          const v = doc.versions[i];
          if (!terms.length || terms.every(term => v.text.includes(term))) {
            matched = { id: doc.id, kind: doc.kind, versionId: v.id, title: v.title };
            break;
          }
        }
        if (matched) records.push(matched);
      }
      // A local ref only has meaning inside its proposal. Never mint record IDs here.
      const candidates = [];
      for (const doc of idx.candidateSearchDocs) {
        if (terms.length && !terms.every(term => doc.haystack.includes(term))) continue;
        const p = doc.proposal;
        candidates.push({ proposalId: p.id, spaceId: p.spaceId, status: p.status,
          kind: doc.bundle ? 'bundle' : 'version', title: p.title ?? doc.version?.title,
          ...(doc.bundle ? { records: (p.bundle.records ?? []).map(({ ref, title }) => ({ ref, title })),
            updates: (p.bundle.updates ?? []).map(({ itemId, title }) => ({ itemId, title })) }
          : { itemId: p.itemId, versionId: p.next }) });
      }
      return { revision, total: records.length, records: records.slice(0, 50),
        candidateTotal: candidates.length, candidates: candidates.slice(0, 50) };
    },
    async browserSave(actor, base, nextState) {
      return write(actor, 'edit-workspace', base, 'workspace.edit', current => {
        const next = normalized(nextState);
        preserveLineage(current, next, actor);
        synchronizeEvents(current, next, actor);
        return { state: next, skip: same(current, next), alreadyNormalized: true, result: { state: next } };
      });
    },
    async createRecord(actor, base, data) {
      return write(actor, 'write', base, 'record.create', state => {
        const { kind, title, body, spaceId, payload, replyTo, composition, epistemic } = parse(recordInput, data);
        const space = spaceId ? find(state.spaces, spaceId) : null;
        const recordId = randomUUID();
        const versionId = randomUUID();
        state.items.push({
          id: recordId, kind, versions: [{
            id: versionId, parent: null, title, body,
            ...(payload !== undefined ? { payload } : {}),
            ...(composition !== undefined ? { composition } : {}),
            ...(epistemic && { epistemic }),
            ...(replyTo && { replyTo }),
            author: actor.id, at: isoNow()
          }]
        });
        if (space) space.refs.push({ itemId: recordId, versionId });
        appendEvent(state, actor, '创建记录「' + title + '」', spaceId ?? null);
        return { state, result: { id: recordId, versionId } };
      });
    },
    async reviseRecord(actor, base, data) {
      return write(actor, 'write', base, 'record.revise', state => {
        const { itemId, parent, title, body, note, payload, composition, epistemic } = parse(revisionInput, data);
        const item = find(state.items, itemId);
        const parentVer = find(item.versions, parent);
        const versionId = randomUUID();
        const nextEpistemic = epistemic ?? parentVer.epistemic;
        const nextComposition = composition ?? parentVer.composition;
        item.versions.push({
          id: versionId, parent, title, body,
          ...(nextComposition !== undefined ? { composition: nextComposition } : {}),
          ...(nextEpistemic && { epistemic: nextEpistemic }),
          ...(payload !== undefined ? { payload } : {}),
          note: note ?? '', author: actor.id, at: isoNow()
        });
        appendEvent(state, actor, '创建分支版本「' + title + '」', null);
        return { state, result: { itemId, versionId } };
      });
    },
    async createSpace(actor, base, data) {
      return write(actor, 'write', base, 'space.create', state => {
        const { name, description } = parse(spaceInput, data);
        const space = { id: randomUUID(), name, description, refs: [], view: 'cards', createdAt: isoNow() };
        space.structure = initialStructure(space);
        space.structure.revisions[0].author = actor.id;
        state.spaces.push(space);
        appendEvent(state, actor, '形成空间「' + name + '」', space.id);
        return { state, result: { id: space.id } };
      });
    },
    async reference(actor, base, data) {
      return write(actor, 'write', base, 'space.reference', state => {
        const input = parse(referenceInput, data);
        const space = find(state.spaces, input.spaceId);
        const version = find(find(state.items, input.itemId).versions, input.versionId);
        const existing = space.refs.find(ref => ref.itemId === input.itemId);
        if (existing) {
          if (existing.versionId === input.versionId) return { state, skip: true, result: input };
          throw new WorkspaceError(409, 'reference_conflict', 'The space already references a different version.');
        }
        space.refs.push({ itemId: input.itemId, versionId: input.versionId });
        appendEvent(state, actor, '引用「' + version.title + '」', space.id);
        return { state, result: input };
      });
    },
    async unreference(actor, base, data) {
      return write(actor, 'write', base, 'space.unreference', state => {
        const input = parse(unreferenceInput, data);
        const space = find(state.spaces, input.spaceId);
        const item = find(state.items, input.itemId);
        const existing = space.refs.find(ref => ref.itemId === input.itemId);
        if (!existing) throw new WorkspaceError(404, 'not_found', 'The space does not reference that record.');
        const head = space.structure.revisions.find(r => r.id === space.structure.head);
        if (head?.parts.some(p => p.members.includes(input.itemId))) {
          throw new WorkspaceError(409, 'reference_in_structure',
            'Remove the record from the space structure before unlinking it.');
        }
        space.refs = space.refs.filter(ref => ref.itemId !== input.itemId);
        const version = item.versions.find(v => v.id === existing.versionId) ?? item.versions[0];
        appendEvent(state, actor, '移出「' + version.title + '」的空间引用，保留原件', space.id);
        return { state, result: input };
      });
    },
    async createRelation(actor, base, data) {
      return write(actor, 'write', base, 'relation.create', state => {
        const { from, to, type, ...context } = parse(relationInput, data);
        find(state.items, from);
        find(state.items, to);
        if (from === to && !hasSelfLoopContext(context)) {
          throw new WorkspaceError(422, 'invalid_relation', 'Self-loop relations require non-empty conditions or basis explaining the internal cycle.');
        }
        const existing = state.relations.find(r => r.from === from && r.to === to && r.type === type && sameContext(r,context));
        if (existing) return { state, skip: true, result: { id: existing.id, from, to, type, ...context } };
        const relationId = randomUUID();
        state.relations.push({ id: relationId, from, to, type, ...context });
        appendEvent(state, actor, '建立关系「' + from + '」—' + type + '→「' + to + '」', null);
        return { state, result: { id: relationId, from, to, type, ...context } };
      });
    },
    async runCalculation(actor, base, data) {
      return write(actor, 'write', base, 'table.calculate', state => {
        const { itemId, versionId, operation, columns, spaceId } = parse(calculationInput, data);
        const item = find(state.items, itemId);
        const version = find(item.versions, versionId);
        if (version.payload?.type !== 'table') {
          throw new WorkspaceError(422, 'invalid_calculation', 'Calculation input version must be a native table.');
        }
        const space = spaceId ? find(state.spaces, spaceId) : null;
        let payload;
        try {
          payload = computeTable(version.payload, operation, columns);
        } catch (error) {
          throw new WorkspaceError(422, 'invalid_calculation', error.message);
        }
        const at = isoNow();
        payload.run = { operation, columns, engine: 'concresco-table-v1', input: { itemId, versionId }, at };
        const recordId = randomUUID();
        const resultVersionId = randomUUID();
        const relationId = randomUUID();
        const resultTitle = (operation === 'summary' ? '描述统计' : '乘数计算') + ' · ' + version.title;
        const resultBody = operation === 'summary'
          ? '对固定数据表版本计算样本数、合计、均值与极值。结果是计算产物。'
          : '教学公式 ΔY = ΔG / (1 − c)。计算产物，不是现实观测或政策预测。';
        state.items.push({
          id: recordId, kind: 'dataset',
          versions: [{ id: resultVersionId, parent: null, title: resultTitle, body: resultBody, payload, author: actor.id, at }]
        });
        if (space) space.refs.push({ itemId: recordId, versionId: resultVersionId });
        state.relations.push({ id: relationId, from: recordId, to: itemId, type: '计算依赖（确切版本见结果）' });
        appendEvent(state, actor, '计算「' + resultTitle + '」', spaceId ?? null);
        return { state, result: { id: recordId, versionId: resultVersionId, relationId, payload } };
      });
    },
    async propose(actor, base, data) {
      return write(actor, 'propose', base, 'contribution.propose', state => ({
        state, result: addProposal(state, actor, parse(proposalInput, data))
      }));
    },
    async publicArtifact(actor, proposalId) {
      requireScope(actor, 'publish');
      const { state } = await readStoreFrozen();
      const idx = getWorkspaceIndex(state);
      const proposal = idx.proposalsById.get(parse(id, proposalId));
      if (!proposal) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      if (proposal.kind === 'bundle') throw new WorkspaceError(422, 'unsupported_publication', 'The publication bridge currently accepts text proposals.');
      const item = idx.itemsById.get(proposal.itemId);
      if (!item) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      const candidate = find(item.versions, proposal.next);
      if (candidate.payload || candidate.journey) throw new WorkspaceError(422, 'unsupported_publication', 'The publication bridge currently accepts text proposals.');
      try {
        return validatePublication({
          format: 'concresco-contribution-v1', itemId: proposal.itemId, spaceId: proposal.spaceId, base: proposal.base,
          title: candidate.title, body: candidate.body, reason: proposal.reason
        });
      } catch (error) {
        throw new WorkspaceError(422, 'invalid_publication', error.message);
      }
    },
    async reviewPublication(actor, pullRequest) {
      requireScope(actor, 'read');
      const number = parse(z.string().regex(/^[1-9][0-9]{0,8}$/), pullRequest);
      if (!publications?.read) {
        throw new WorkspaceError(503, 'publication_unavailable', 'GitHub publication review is not configured.');
      }
      try {
        return await publications.read(number);
      } catch (error) {
        if (error instanceof WorkspaceError) throw error;
        throw new WorkspaceError(422, 'invalid_publication', error.message);
      }
    },
    async publishContribution(actor, data) {
      requireScope(actor, 'publish');
      const { text, digest } = parse(
        z.object({ text: z.string().min(1).max(400_000), digest: z.string().regex(/^[a-f0-9]{64}$/) }).strict(), data);
      if (!publications?.publish) {
        throw new WorkspaceError(503, 'publication_unavailable', 'GitHub publication publishing is not configured.');
      }
      let artifact;
      try {
        artifact = approvedPublication(text, digest);
      } catch (error) {
        throw new WorkspaceError(422, 'invalid_publication', error.message);
      }
      const { state } = await readStoreFrozen();
      const idx = getWorkspaceIndex(state);
      const matchesWorkspace = state.proposals.some(proposal => {
        if (proposal.kind === 'bundle') return false;
        if (proposal.itemId !== artifact.itemId || proposal.spaceId !== artifact.spaceId ||
            proposal.base !== artifact.base || proposal.reason !== artifact.reason) return false;
        const item = idx.itemsById.get(proposal.itemId);
        const candidate = item?.versions.find(version => version.id === proposal.next);
        if (!candidate || candidate.payload || candidate.journey) return false;
        return candidate.title === artifact.title && candidate.body === artifact.body;
      });
      if (!matchesWorkspace) {
        throw new WorkspaceError(422, 'invalid_publication', 'Only an existing text contribution in this workspace can be published.');
      }
      try {
        const published = await publications.publish(text, digest);
        return { ...published, authorizedBy: actor.id };
      } catch (error) {
        if (error instanceof WorkspaceError) throw error;
        throw new WorkspaceError(502, 'publication_failed', error.message);
      }
    },
    async importPublication(actor, base, data) {
      requireScope(actor, 'propose');
      parse(revision, base);
      const { pullRequest, expectedDigest } = parse(
        z.object({
          pullRequest: z.string().regex(/^[1-9][0-9]{0,8}$/),
          expectedDigest: z.string().regex(/^[a-f0-9]{64}$/).optional()
        }).strict(), data);
      if (!publications?.read) {
        throw new WorkspaceError(503, 'publication_unavailable', 'GitHub publication import is not configured.');
      }
      let verified;
      try {
        verified = await publications.read(pullRequest);
      } catch (error) {
        if (error instanceof WorkspaceError) throw error;
        throw new WorkspaceError(422, 'invalid_publication', error.message);
      }
      let artifact;
      try {
        artifact = validatePublication(verified?.artifact);
      } catch (error) {
        throw new WorkspaceError(422, 'invalid_publication', error.message);
      }
      const digest = publicationHash(encodePublication(artifact));
      if (digest !== verified.digest || (expectedDigest && expectedDigest !== digest)) {
        throw new WorkspaceError(422, 'invalid_publication', 'Public artifact digest mismatch.');
      }
      if (typeof verified.repository !== 'string' || !verified.repository ||
          typeof verified.headSha !== 'string' || !/^[a-f0-9]{40}$/.test(verified.headSha) ||
          verified.url !== 'https://github.com/' + verified.repository + '/pull/' + pullRequest) {
        throw new WorkspaceError(422, 'invalid_publication', 'GitHub pull request provenance could not be verified.');
      }
      return write(actor, 'propose', base, 'contribution.import', state => {
        const existing = state.proposals.find(proposal =>
          proposal.source?.verified === true && proposal.source?.digest === digest);
        if (existing) return { state, skip: true, result: { id: existing.id, status: existing.status } };
        return {
          state,
          result: addProposal(state, actor, artifact, {
            type: 'github-pull-request',
            verified: true,
            repository: verified.repository,
            pullRequest: Number(pullRequest),
            url: verified.url,
            digest,
            headSha: verified.headSha,
            verifiedAt: isoNow()
          })
        };
      });
    },
    async decide(actor, base, data) {
      return write(actor, 'write', base, 'contribution.decide', state => {
        const { proposalId, status } = parse(decisionInput, data);
        const p = find(state.proposals, proposalId);
        if (p.status !== 'open') throw new WorkspaceError(409, 'proposal_closed', 'The contribution has already been decided.');
        const space = find(state.spaces, p.spaceId);
        if (p.kind === 'bundle') {
          if (status === 'adopted') {
            const adopted = materializeBundle(state, space, p, actor);
            Object.assign(p, { status: 'adopted', adopted, decidedBy: actor.id, decidedAt: isoNow() });
            appendEvent(state, actor, `采用复合贡献「${p.title}」（新建 ${adopted.records.length} · 更新 ${adopted.updates.length} · 关系 ${adopted.relationIds.length}${adopted.relationUpdates ? ' · 关系更新 ' + adopted.relationUpdates.length : ''}${adopted.structureRevisionId ? ' · 更新结构' : ''}）`, space.id);
            return { state, result: { id: proposalId, status, kind: 'bundle', adopted } };
          }
          Object.assign(p, { status: 'kept', decidedBy: actor.id, decidedAt: isoNow() });
          appendEvent(state, actor, `保留复合贡献分支「${p.title}」`, space.id);
          return { state, result: { id: proposalId, status, kind: 'bundle' } };
        }
        const ref = space.refs.find(ref => ref.itemId === p.itemId);
        if (status === 'adopted') {
          if (ref?.versionId !== p.base) throw new WorkspaceError(409, 'proposal_base_conflict', 'The contribution needs a new base.');
          ref.versionId = p.next;
        }
        const candidateItem = state.items.find(i => i.id === p.itemId);
        const candidateVer = candidateItem?.versions.find(v => v.id === p.next);
        if (candidateVer?.epistemic) {
          candidateVer.epistemic = { ...candidateVer.epistemic, adoption: status === 'adopted' ? 'adopted' : 'archived' };
        }
        Object.assign(p, { status, decidedBy: actor.id, decidedAt: isoNow() });
        appendEvent(state, actor, (status === 'adopted' ? '采用' : '保留') + '贡献 ' + proposalId, space.id);
        return { state, result: { id: proposalId, status } };
      });
    },
    async migration(actor, data) {
      requireScope(actor, 'backup');
      const { revision, state } = await readStoreFrozen();
      const incoming = normalized(data);
      const { additions, conflicts } = migrationPlan(state, incoming, true);
      return { revision, additions, conflicts, integritySummary: integritySummary(state), incomingSummary: integritySummary(incoming) };
    },
    async import(actor, base, data) {
      return write(actor, 'backup', base, 'workspace.import', async state => {
        const { next, additions, conflicts, changed } = migrationPlan(state, data);
        if (conflicts.length) throw new WorkspaceError(409, 'import_conflict', 'Resolve the listed IDs before importing.', conflicts);
        let preImportBackup = null;
        if (changed && base !== initialRevision) {
          const backupDir = join(store.directory, 'pre-import-backups');
          await mkdir(backupDir, { recursive: true, mode: 0o700 });
          const stamp = isoNow().replace(/[:.]/g, '-');
          preImportBackup = join(backupDir, `pre-import-${stamp}-${base.slice(0, 8)}-${randomUUID().slice(0, 6)}.json`);
          await writeFile(preImportBackup, JSON.stringify({ revision: base, backedUpAt: isoNow(), integritySummary: integritySummary(state), state }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
          try {
            const files = (await readdir(backupDir)).filter(f => f.startsWith('pre-import-') && f.endsWith('.json')).sort();
            while (files.length > MAX_PRE_IMPORT_BACKUPS) {
              await unlink(join(backupDir, files.shift())).catch(() => {});
            }
          } catch {}
        }
        return { state: next, skip: !changed, alreadyNormalized: true, result: { additions, integritySummary: integritySummary(next), ...(preImportBackup ? { preImportBackup } : {}) } };
      });
    },
    async evaluateModel(actor, data) {
      requireScope(actor, 'read');
      const input = parse(evaluateModelInput, data);
      const { revision, state } = await readStoreFrozen();
      const item = getWorkspaceIndex(state).itemsById.get(input.itemId);
      if (!item) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      const version = find(item.versions, input.versionId);
      try {
        const evaluated = evaluateModelPayload(state, version, { params: input.params ?? {}, startItemId: input.startItemId });
        return { revision, ...evaluated };
      } catch (error) {
        throw new WorkspaceError(422, 'invalid_model_evaluation', error.message);
      }
    },
    async saveRun(actor, base, data) {
      return write(actor, 'write', base, 'model.run', state => {
        const input = parse(saveRunInput, data);
        const modelItem = find(state.items, input.modelItemId);
        const modelVersion = find(modelItem.versions, input.modelVersionId);
        const inputRefs = [...(input.inputRefs ?? [])];
        for (const r of globalThis.ConcrescoModels.chainRefs(modelVersion.payload)) {
          if(!inputRefs.some(ir=>ir.itemId===r.itemId && ir.versionId===r.versionId))
            inputRefs.push({itemId:r.itemId,versionId:r.versionId});
        }
        for (const ir of inputRefs) {
          find(find(state.items, ir.itemId).versions, ir.versionId);
        }
        const space = input.spaceId ? find(state.spaces, input.spaceId) : null;
        let evaluated;
        try {
          evaluated = evaluateModelPayload(state, modelVersion, { params: input.params ?? {}, startItemId: input.startItemId });
        } catch (error) {
          throw new WorkspaceError(422, 'invalid_model_evaluation', error.message);
        }
        const at = isoNow();
        const params = { ...(input.params ?? {}) };
        if (input.startItemId) params.startItemId = input.startItemId;
        const payload = {
          type: 'run',
          engine: evaluated.engine,
          modelRef: { itemId: modelItem.id, versionId: modelVersion.id },
          ...(inputRefs.length ? { inputRefs } : {}),
          params,
          summary: evaluated.summary,
          result: evaluated.result,
          at
        };
        const recordId = randomUUID();
        const versionId = randomUUID();
        const runTitle = (input.title || ('运行快照 · ' + modelVersion.title)).slice(0, 160);
        const runBody = [input.note?.trim(), evaluated.summary].filter(Boolean).join('\n\n');
        state.items.push({
          id: recordId,
          kind: 'research',
          versions: [{ id: versionId, parent: null, title: runTitle, body: runBody, payload, author: actor.id, at }]
        });
        if (space) space.refs.push({ itemId: recordId, versionId });
        const relationId = randomUUID();
        state.relations.push({ id: relationId, from: recordId, to: modelItem.id, type: '运行依赖' });
        appendEvent(state, actor, '保存运行快照「' + runTitle + '」', space?.id ?? null);
        return { state, result: { id: recordId, versionId, relationId, engine: evaluated.engine, summary: evaluated.summary, payload } };
      });
    },
    async impact(actor, key) {
      requireScope(actor, 'read');
      const itemId = parse(id, key);
      const { revision, state } = await readStoreFrozen();
      const idx = getWorkspaceIndex(state);
      if (!idx.itemsById.has(itemId)) throw new WorkspaceError(404, 'not_found', 'No artifact with that ID.');
      return { revision, itemId, ...idx.getImpact(itemId) };
    },
    async bridges(actor) {
      requireScope(actor, 'read');
      const { revision, state } = await readStoreFrozen();
      return { revision, ...getWorkspaceIndex(state).getBridges() };
    }
  };
}
