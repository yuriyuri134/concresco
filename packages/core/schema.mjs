/**
 * Concresco v4 Formal 5-Primitive Executable Schema (Zod v4)
 *
 * Five strictly orthogonal primitives:
 *   1. Presence          — unified identity, progressive growth, immutable version chain,
 *                          bidirectional identity assertions
 *   2. Anchor            — fine-grained addressing (whole, table row/cell/slice, prose quote,
 *                          participation edge/participant, spatiotemporal) + originAnchor promotion
 *   3. Representation    — pluggable typed payloads (document, dataset, mechanism, model,
 *                          method-template, connector) + restrained declarative operators
 *   4. Participation     — N-ary reifiable relation + participationMode + 5D BoundaryContract
 *   5. Context & Ledger  — AdoptionScope, WorkingContext, 4-timestamp SurfacingItem
 *
 * Pure module: zero fs / http / UI dependencies.
 */

import * as z from 'zod/v4';

export const V4_SCHEMA_VERSION = 'concresco-v4.0';

export const ErrorCodes = Object.freeze({
  SCHEMA_VALIDATION: 'SCHEMA_VALIDATION',
  UNKNOWN_REPRESENTATION: 'UNKNOWN_REPRESENTATION',
  UNKNOWN_OPERATOR: 'UNKNOWN_OPERATOR',
  ANCHOR_NOT_FOUND: 'ANCHOR_NOT_FOUND',
  ANCHOR_DRIFTED: 'ANCHOR_DRIFTED',
  NON_ADDITIVE_AGGREGATION: 'NON_ADDITIVE_AGGREGATION',
  STOCK_FLOW_MISMATCH: 'STOCK_FLOW_MISMATCH',
  DENOMINATOR_MISMATCH: 'DENOMINATOR_MISMATCH',
  UNIT_MISMATCH: 'UNIT_MISMATCH',
  PRICE_BASIS_MISMATCH: 'PRICE_BASIS_MISMATCH',
  PREMISE_VIOLATED: 'PREMISE_VIOLATED',
  PREMISE_UNVERIFIED: 'PREMISE_UNVERIFIED',
  MISSING_PORT_BINDING: 'MISSING_PORT_BINDING',
  PSEUDO_EQUIVALENCE_BLOCKED: 'PSEUDO_EQUIVALENCE_BLOCKED',
  COUNTERFACTUAL_PROMOTION_BLOCKED: 'COUNTERFACTUAL_PROMOTION_BLOCKED',
  AI_AUTO_ADOPT_FORBIDDEN: 'AI_AUTO_ADOPT_FORBIDDEN',
  PROPOSAL_BASE_CONFLICT: 'PROPOSAL_BASE_CONFLICT',
  INVALID_BUNDLE: 'INVALID_BUNDLE',
  PARTICIPATION_NOT_FOUND: 'PARTICIPATION_NOT_FOUND',
  REVISION_CONFLICT: 'REVISION_CONFLICT',
  IMMUTABLE_HISTORY: 'IMMUTABLE_HISTORY'
});

export const ActorSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['human', 'ai', 'system']).default('human'),
  scopes: z.array(z.string()).default(['read'])
});

// ---------------------------------------------------------------------------
// Primitive 2 — Anchor
// ---------------------------------------------------------------------------

export const VersionRefSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('exact'),
    versionId: z.string().min(1)
  }),
  z.object({
    mode: z.literal('adopted'),
    scopeId: z.string().min(1)
  }),
  z.object({
    mode: z.literal('head')
  })
]);

export const LocatorSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('whole') }),
  z.object({
    kind: z.literal('table:row'),
    rowKey: z.string().min(1)
  }),
  z.object({
    kind: z.literal('table:cell'),
    rowKey: z.string().min(1),
    col: z.string().min(1)
  }),
  z.object({
    kind: z.literal('table:slice'),
    query: z.string().min(1)
  }),
  z.object({
    kind: z.literal('prose:quote'),
    quote: z.string().min(1).optional(),
    quoteHash: z.string().regex(/^[a-f0-9]{8,64}$/i),
    start: z.number().int().min(0).optional(),
    end: z.number().int().min(0).optional()
  }),
  z.object({
    kind: z.literal('participation:edge'),
    participationId: z.string().min(1)
  }),
  z.object({
    kind: z.literal('participation:participant'),
    participationId: z.string().min(1),
    role: z.string().min(1)
  }),
  z.object({
    kind: z.literal('spatiotemporal'),
    spec: z.string().min(1)
  })
]);

export const AnchorSchema = z.object({
  presenceId: z.string().min(1),
  versionRef: VersionRefSchema.default({ mode: 'head' }),
  locator: LocatorSchema.default({ kind: 'whole' })
});

export const AnchorEquivalenceSchema = z.object({
  id: z.string().min(1),
  sourceAnchor: AnchorSchema,
  targetAnchor: AnchorSchema,
  equivalenceKind: z.enum(['promoted-from', 'split-mapping', 'merged-mapping', 'alias', 'contested-match']),
  semanticPreservation: z.enum(['exact-numeric', 'unit-converted', 'conceptual', 'contested']).default('conceptual'),
  conversionFactor: z.number().finite().positive().optional(),
  basis: z.string().default(''),
  recordedAt: z.string().min(1)
});

export const LiveCalculationSpecSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  bindings: z.array(z.object({
    alias: z.string().min(1),
    anchor: AnchorSchema,
    equivalenceId: z.string().optional(),
    role: z.enum(['accounting-input', 'deflator', 'causal-factor', 'reference']).default('accounting-input')
  })).min(1),
  pipeline: z.array(z.record(z.string(), z.any())).default([]),
  description: z.string().default('')
});

export const CompetingMechanismEvalSchema = z.object({
  competingGroup: z.string().min(1),
  mechanisms: z.array(z.record(z.string(), z.any())).min(2),
  observations: z.record(z.string(), z.any()).default({})
});

// ---------------------------------------------------------------------------
// Primitive 3 — Pluggable Representation Payloads
// ---------------------------------------------------------------------------

export const BitemporalPeriodSchema = z.object({
  validPeriod: z.string().optional(),
  releaseVintage: z.string().optional()
});

export const DocumentPayloadSchema = z.object({
  type: z.literal('document'),
  body: z.string().default(''),
  format: z.enum(['markdown', 'plain', 'structured']).default('plain'),
  caliberNote: z.string().optional(),
  journey: z.any().optional(),
  composition: z.any().optional(),
  replyTo: z.any().optional(),
  extra: z.record(z.string(), z.any()).optional()
});

export const DatasetColumnSchema = z.object({
  name: z.string().min(1),
  type: z.enum(['text', 'number', 'date', 'boolean', 'json']).default('text'),
  unit: z.string().optional(),
  role: z.enum(['key', 'dimension', 'measure', 'note']).optional(),
  denominator: z.string().optional()
});

export const RowChunkRefSchema = z.object({
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  count: z.number().int().min(0),
  firstKey: z.string().optional(),
  lastKey: z.string().optional()
});

export const DatasetPayloadSchema = z.object({
  type: z.literal('dataset'),
  keyColumn: z.string().min(1),
  columns: z.array(DatasetColumnSchema).min(1),
  rowCount: z.number().int().min(0).optional(),
  rows: z.array(z.union([z.array(z.any()), z.record(z.string(), z.any())])).optional(),
  rowChunks: z.array(RowChunkRefSchema).optional(),
  unit: z.string().optional(),
  stockFlow: z.enum(['stock', 'flow', 'rate', 'ratio', 'index', 'categorical', 'mixed']).default('categorical'),
  priceBasis: z.enum(['nominal', 'real', 'quantity', 'not-applicable']).default('not-applicable'),
  denominator: z.string().optional(),
  nonAdditive: z.boolean().default(false),
  caliberNote: z.string().default(''),
  validPeriod: z.string().optional(),
  releaseVintage: z.string().optional(),
  source: z.string().optional(),
  legacyRaw: z.record(z.string(), z.any()).optional()
});

export const MechanismPayloadSchema = z.object({
  type: z.literal('mechanism'),
  summary: z.string().default(''),
  states: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    unit: z.string().optional(),
    initialValue: z.any().optional()
  })).default([]),
  activities: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    from: z.string().optional(),
    to: z.string().optional(),
    delay: z.string().optional(),
    rule: z.string().optional()
  })).default([]),
  feedbackLoops: z.array(z.object({
    id: z.string().min(1),
    polarity: z.enum(['reinforcing', 'balancing', 'ambiguous']),
    label: z.string().min(1),
    nodes: z.array(z.string()).default([])
  })).default([]),
  constraints: z.array(z.string()).default([]),
  competingGroup: z.string().optional(),
  falsificationCriteria: z.array(z.string()).default([])
});

export const ModelPayloadSchema = z.object({
  type: z.literal('model'),
  modelKind: z.enum(['formula-model', 'boundary-model', 'constraint-flow', 'state-machine', 'io-propagation', 'run', 'operator-pipeline']),
  title: z.string().optional(),
  unit: z.string().optional(),
  bindings: z.array(z.object({
    port: z.string().min(1),
    anchor: AnchorSchema,
    participationMode: z.string().optional()
  })).default([]),
  spec: z.record(z.string(), z.any()).default({})
});

export const MethodPortSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  direction: z.enum(['input', 'output', 'parameter']).default('input'),
  expectedType: z.enum(['dataset', 'number', 'series', 'mechanism', 'anchor', 'any']).default('any'),
  unitHint: z.string().optional(),
  stockFlowHint: z.enum(['stock', 'flow', 'rate', 'ratio', 'index', 'any']).optional(),
  required: z.boolean().default(true)
});

export const MethodPremiseSchema = z.object({
  id: z.string().min(1),
  statement: z.string().min(1),
  severity: z.enum(['hard', 'soft']).default('hard'),
  failureImpact: z.string().default(''),
  dependentOutputs: z.array(z.string()).default([])
});

export const MethodTemplatePayloadSchema = z.object({
  type: z.literal('method-template'),
  name: z.string().min(1),
  summary: z.string().default(''),
  originContext: z.string().optional(),
  ports: z.array(MethodPortSchema).min(1),
  requiredPremises: z.array(MethodPremiseSchema).default([]),
  failureBounds: z.array(z.string()).default([]),
  bodyRef: AnchorSchema.optional(),
  pipeline: z.array(z.record(z.string(), z.any())).default([])
});

export const ConnectorPayloadSchema = z.object({
  type: z.literal('connector'),
  connectorKind: z.enum(['http-api', 'local-script', 'repo-reader', 'test-runner', 'external-db']),
  endpointSpec: z.record(z.string(), z.any()).default({}),
  readOnly: z.boolean().default(true),
  status: z.enum(['stub-m0', 'active', 'disabled']).default('stub-m0')
});

export const BuiltInRepresentationPayloadSchema = z.discriminatedUnion('type', [
  DocumentPayloadSchema,
  DatasetPayloadSchema,
  MechanismPayloadSchema,
  ModelPayloadSchema,
  MethodTemplatePayloadSchema,
  ConnectorPayloadSchema
]);

// ---------------------------------------------------------------------------
// Primitive 1 — Presence & Identity Continuity
// ---------------------------------------------------------------------------

export const EpistemicSchema = z.object({
  origin: z.string().optional(),
  verification: z.string().optional(),
  adoption: z.string().optional(),
  condition: z.string().optional()
}).passthrough();

export const FourTimestampsSchema = z.object({
  validTime: z.string().optional(),
  releaseVintage: z.string().optional(),
  recordedAt: z.string().min(1),
  adoptedAt: z.string().optional()
});

export const PresenceVersionSchema = z.object({
  id: z.string().min(1),
  parent: z.string().nullable().default(null),
  // Note: title may be empty string for untitled raw capture (Counterexample #5).
  title: z.string().default(''),
  body: z.string().default(''),
  author: z.string().default('local'),
  at: z.string().min(1),
  note: z.string().optional(),
  representationType: z.string().default('document'),
  representation: z.record(z.string(), z.any()).optional(),
  validTime: z.string().optional(),
  releaseVintage: z.string().optional(),
  epistemic: EpistemicSchema.optional(),
  changeKind: z.enum(['initial', 'numeric-data-change', 'caliber-prose-only-change', 'structure-change', 'promotion', 'correction', 'legacy-import']).optional(),
  legacyMeta: z.record(z.string(), z.any()).optional()
});

export const IdentityAssertionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['same-as', 'split-from', 'merged-into', 'contested']),
  subjectIds: z.array(z.string().min(1)).min(1),
  objectIds: z.array(z.string().min(1)).min(1),
  effectivePeriod: z.string().optional(),
  basis: z.string().default(''),
  evidenceAnchors: z.array(AnchorSchema).default([]),
  author: z.string().default('local'),
  recordedAt: z.string().min(1),
  disputed: z.boolean().default(false)
});

export const PresenceSchema = z.object({
  id: z.string().min(1),
  // Progressive growth: legacyKind is optional hint; new raw captures need no kind or title.
  legacyKind: z.string().optional(),
  maturity: z.enum(['spark', 'observation', 'grounded', 'structured', 'operational', 'method']).default('spark'),
  originAnchor: AnchorSchema.optional(),
  createdAt: z.string().optional(),
  versions: z.array(PresenceVersionSchema).min(1),
  identityAssertionIds: z.array(z.string()).default([])
});

// ---------------------------------------------------------------------------
// Primitive 4 — Participation (N-ary Reifiable Relation) & 5D BoundaryContract
// ---------------------------------------------------------------------------

export const ParticipationModes = [
  'historical-snapshot',
  'live-claim',
  'accounting-input',
  'causal-factor',
  'counterexample',
  'method-premise',
  'attentional-context'
];

export const ParticipationModeSchema = z.enum(ParticipationModes);

export const ParticipationParticipantSchema = z.object({
  anchor: AnchorSchema,
  role: z.string().min(1)
});

export const ParticipationSchema = z.object({
  id: z.string().min(1),
  participants: z.array(ParticipationParticipantSchema).min(2),
  // Optional binary projections for backward-compatibility with v3 relations
  from: z.string().optional(),
  to: z.string().optional(),
  relationType: z.string().min(1),
  lensId: z.string().default('default'),
  polarity: z.enum(['asserted', 'absent', 'excluded']).default('asserted'),
  participationMode: ParticipationModeSchema.optional(),
  dependency: z.boolean().default(false),
  dependencyDirection: z.enum(['to-depends-on-from', 'from-depends-on-to', 'bidirectional', 'none']).default('none'),
  conditions: z.string().optional(),
  basis: z.string().optional(),
  // Opt 2 — Lazy reification: materialized ONLY when prose/versions/disputes attach to this edge
  reifiedPresenceId: z.string().optional(),
  recordedAt: z.string().optional(),
  legacyMeta: z.record(z.string(), z.any()).optional()
});

export const BoundaryContractSchema = z.object({
  // 5 orthogonal boundary dimensions (Opt 7: progressive defaults; accounting rules fire only during compute)
  attention: z.object({
    includedPresenceIds: z.array(z.string()).default([]),
    note: z.string().default('')
  }).default({ includedPresenceIds: [], note: '' }),
  composition: z.object({
    includedPartIds: z.array(z.string()).default([]),
    excludedPartIds: z.array(z.string()).default([])
  }).default({ includedPartIds: [], excludedPartIds: [] }),
  accounting: z.object({
    includedPresenceIds: z.array(z.string()).default([]),
    excludedPresenceIds: z.array(z.string()).default([]),
    targetUnit: z.string().optional(),
    stockFlowRule: z.enum(['strict', 'allow-mixed']).default('strict'),
    denominator: z.string().optional(),
    blockNonAdditive: z.boolean().default(true)
  }).default({
    includedPresenceIds: [],
    excludedPresenceIds: [],
    stockFlowRule: 'strict',
    blockNonAdditive: true
  }),
  causal: z.object({
    includedMechanismIds: z.array(z.string()).default([]),
    activeChannelIds: z.array(z.string()).default([]),
    assumptions: z.array(z.string()).default([])
  }).default({ includedMechanismIds: [], activeChannelIds: [], assumptions: [] }),
  temporal: z.object({
    validPeriod: z.string().optional(),
    releaseVintage: z.string().optional(),
    asOfRecordedAt: z.string().optional(),
    mode: z.enum(['latest-adopted', 'pinned-vintage', 'historical-cut']).default('latest-adopted')
  }).default({ mode: 'latest-adopted' })
});

// ---------------------------------------------------------------------------
// Primitive 5 — AdoptionScope, WorkingContext & Surfacing Ledger
// ---------------------------------------------------------------------------

export const AdoptionPointerSchema = z.object({
  presenceId: z.string().min(1),
  versionId: z.string().min(1),
  adoptedAt: z.string().optional(),
  adoptedBy: z.string().optional()
});

export const AdoptionScopeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  defaultView: z.string().default('flow'),
  createdAt: z.string().min(1),
  pointers: z.array(AdoptionPointerSchema).default([]),
  structure: z.object({
    head: z.string().nullable().default(null),
    revisions: z.array(z.any()).default([])
  }).default({ head: null, revisions: [] }),
  legacyMeta: z.record(z.string(), z.any()).optional()
});

export const PathStepSchema = z.object({
  presenceId: z.string().min(1),
  label: z.string().default(''),
  lens: z.string().optional(),
  enteredAt: z.string().optional()
});

export const LocalTraceSchema = z.object({
  id: z.string().min(1),
  nodePresenceId: z.string().min(1),
  kind: z.enum(['sandbox-change', 'question', 'counterexample', 'promoted-anchor', 'boundary-flip']),
  summary: z.string().min(1),
  createdAt: z.string().min(1)
});

export const WorkingContextSchema = z.object({
  id: z.string().min(1),
  name: z.string().default('未命名工作境'),
  question: z.string().default(''),
  mode: z.enum(['adopted', 'sandbox', 'snapshot', 'compare']).default('adopted'),
  scopeId: z.string().optional(),
  focusAnchor: AnchorSchema.optional(),
  selectedAnchors: z.array(AnchorSchema).default([]),
  boundary: BoundaryContractSchema.default({}),
  activeLens: z.enum(['flow', 'read', 'data', 'bitemporal', 'competing', 'transfer']).default('flow'),
  sandboxOverrides: z.record(z.string(), z.any()).default({}),
  pathStack: z.array(PathStepSchema).max(20).default([]),
  traces: z.array(LocalTraceSchema).default([]),
  compareWithContextId: z.string().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
});

export const SurfacingItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum([
    'correction',
    'counterexample',
    'evidence-extension',
    'mechanism-extension',
    'competing-proposal',
    'upstream-invalidated',
    'expired-debt'
  ]),
  obligation: z.enum(['blocking', 'action-needed', 'informational']),
  priority: z.number().int().min(0).max(100),
  title: z.string().min(1),
  summary: z.string().default(''),
  scopeId: z.string().optional(),
  targetPresenceId: z.string().optional(),
  sourceAnchor: AnchorSchema.optional(),
  status: z.enum(['open', 'acknowledged', 'resolved', 'superseded']).default('open'),
  producer: z.string().default('system'),
  adjudicator: z.string().nullable().default(null),
  validTime: z.string().optional(),
  releaseVintage: z.string().optional(),
  recordedAt: z.string().min(1),
  adoptedAt: z.string().optional()
});

export const ProposalSchema = z.object({
  id: z.string().min(1),
  scopeId: z.string().optional(),
  itemId: z.string().optional(),
  kind: z.string().default('single'),
  title: z.string().optional(),
  base: z.string().optional(),
  next: z.string().optional(),
  reason: z.string().default(''),
  status: z.string().default('open'),
  author: z.string().default('unknown'),
  at: z.string().min(1),
  decidedBy: z.string().optional(),
  decidedAt: z.string().optional(),
  citations: z.any().optional(),
  bundle: z.any().optional(),
  adopted: z.any().optional(),
  legacyMeta: z.record(z.string(), z.any()).optional()
});

export const EventSchema = z.object({
  id: z.string().min(1),
  at: z.string().min(1),
  text: z.string().default(''),
  scopeId: z.string().optional(),
  author: z.string().default('system'),
  legacyMeta: z.record(z.string(), z.any()).optional()
});

export function validateWithSchema(schema, value, label = 'value') {
  const result = schema.safeParse(value);
  if (!result.success) {
    const err = new Error(`${ErrorCodes.SCHEMA_VALIDATION}: invalid ${label}: ${result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    err.code = ErrorCodes.SCHEMA_VALIDATION;
    err.issues = result.error.issues;
    throw err;
  }
  return result.data;
}
