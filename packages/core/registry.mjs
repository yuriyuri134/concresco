/**
 * Pluggable Representation & Operator Registries (Primitive 3)
 *
 * Core validators delegate to registered representation plugins instead of hardcoding
 * domain-specific types. New representations (maps, CAD, code repos, etc.) can register
 * via { type, validate, resolveAnchor, diff, evaluate, renderSpec } without touching core.
 */

import {
  DocumentPayloadSchema,
  DatasetPayloadSchema,
  MechanismPayloadSchema,
  ModelPayloadSchema,
  MethodTemplatePayloadSchema,
  ConnectorPayloadSchema,
  ErrorCodes,
  validateWithSchema
} from './schema.mjs';
import { resolveAnchor as defaultResolveAnchor, sha256Hex } from './anchor.mjs';

export function createRepresentationRegistry() {
  const plugins = new Map();

  function register(plugin) {
    if (!plugin || typeof plugin.type !== 'string' || !plugin.type) {
      throw new Error('Representation plugin requires a non-empty string type');
    }
    plugins.set(plugin.type, {
      validate: value => value,
      resolveAnchor: (version, anchor, rowFetcher) => defaultResolveAnchor(version, anchor, rowFetcher),
      diff: (a, b) => ({
        changed: sha256Hex(JSON.stringify(a ?? null)) !== sha256Hex(JSON.stringify(b ?? null))
      }),
      evaluate: () => ({ supported: false }),
      renderSpec: () => ({ defaultLens: 'read', lenses: ['read'] }),
      ...plugin
    });
  }

  function get(type) {
    const p = plugins.get(type);
    if (!p) {
      const err = new Error(`${ErrorCodes.UNKNOWN_REPRESENTATION}: "${type}" is not registered`);
      err.code = ErrorCodes.UNKNOWN_REPRESENTATION;
      throw err;
    }
    return p;
  }

  function has(type) {
    return plugins.has(type);
  }

  function list() {
    return [...plugins.keys()].map(type => ({
      type,
      renderSpec: plugins.get(type).renderSpec()
    }));
  }

  function validatePayload(payload) {
    const type = payload?.type;
    if (!type) {
      const err = new Error(`${ErrorCodes.SCHEMA_VALIDATION}: representation payload missing "type"`);
      err.code = ErrorCodes.SCHEMA_VALIDATION;
      throw err;
    }
    return get(type).validate(payload);
  }

  // Register the 6 core built-in representations
  register({
    type: 'document',
    validate: v => validateWithSchema(DocumentPayloadSchema, v, 'document'),
    diff: (a, b) => {
      const bodyChanged = (a?.body ?? '') !== (b?.body ?? '');
      const caliberChanged = (a?.caliberNote ?? '') !== (b?.caliberNote ?? '');
      return {
        changed: bodyChanged || caliberChanged,
        bodyChanged,
        caliberChanged,
        changeKind: bodyChanged ? 'structure-change' : caliberChanged ? 'caliber-prose-only-change' : 'none'
      };
    },
    renderSpec: () => ({ defaultLens: 'read', lenses: ['read', 'bitemporal', 'competing', 'flow'] })
  });

  register({
    type: 'dataset',
    validate: v => validateWithSchema(DatasetPayloadSchema, v, 'dataset'),
    diff: (a, b) => {
      const rowsHashA = sha256Hex(JSON.stringify(a?.rows ?? a?.rowChunks ?? []));
      const rowsHashB = sha256Hex(JSON.stringify(b?.rows ?? b?.rowChunks ?? []));
      const colsHashA = sha256Hex(JSON.stringify(a?.columns ?? []));
      const colsHashB = sha256Hex(JSON.stringify(b?.columns ?? []));
      const caliberChanged = (a?.caliberNote ?? '') !== (b?.caliberNote ?? '') ||
        (a?.releaseVintage ?? '') !== (b?.releaseVintage ?? '');
      const numericChanged = rowsHashA !== rowsHashB || colsHashA !== colsHashB;
      return {
        changed: numericChanged || caliberChanged,
        numericChanged,
        caliberChanged,
        changeKind: numericChanged
          ? 'numeric-data-change'
          : caliberChanged
            ? 'caliber-prose-only-change'
            : 'none'
      };
    },
    renderSpec: () => ({ defaultLens: 'data', lenses: ['data', 'bitemporal', 'flow', 'read'] })
  });

  register({
    type: 'mechanism',
    validate: v => validateWithSchema(MechanismPayloadSchema, v, 'mechanism'),
    renderSpec: () => ({ defaultLens: 'flow', lenses: ['flow', 'competing', 'read', 'bitemporal'] })
  });

  register({
    type: 'model',
    validate: v => validateWithSchema(ModelPayloadSchema, v, 'model'),
    evaluate: (payload, inputs) => ({ supported: true, modelKind: payload.modelKind, inputs }),
    renderSpec: () => ({ defaultLens: 'flow', lenses: ['flow', 'data', 'competing', 'read'] })
  });

  register({
    type: 'method-template',
    validate: v => validateWithSchema(MethodTemplatePayloadSchema, v, 'method-template'),
    renderSpec: () => ({ defaultLens: 'transfer', lenses: ['transfer', 'flow', 'read'] })
  });

  register({
    type: 'connector',
    validate: v => validateWithSchema(ConnectorPayloadSchema, v, 'connector'),
    renderSpec: () => ({ defaultLens: 'flow', lenses: ['flow', 'data', 'read'] })
  });

  return { register, get, has, list, validatePayload };
}

export function createOperatorRegistry() {
  const ops = new Map();

  function register(name, spec) {
    if (!name || typeof spec?.execute !== 'function') {
      throw new Error('Operator requires a name and execute() function');
    }
    ops.set(name, spec);
  }

  function execute(name, args) {
    const op = ops.get(name);
    if (!op) {
      const err = new Error(`${ErrorCodes.UNKNOWN_OPERATOR}: "${name}" is not registered`);
      err.code = ErrorCodes.UNKNOWN_OPERATOR;
      throw err;
    }
    return op.execute(args);
  }

  function list() {
    return [...ops.entries()].map(([name, spec]) => ({ name, description: spec.description || '' }));
  }

  return { register, execute, list };
}
