/**
 * Concresco <-> Cognos Global Stable Coordinate URI Specification
 *
 * Canonical form:
 *   concresco://workspace/presence/<presenceId>@<versionToken>#<encodedAnchor>
 *
 * versionToken:
 *   - exact versionId (URI-encoded if needed)
 *   - adopted:<scopeId>  (resolves dynamically to the scope's adopted pointer)
 *   - head               (latest version in the presence's version chain)
 *
 * encodedAnchor (fragment):
 *   - whole
 *   - table:row:<rowKey>
 *   - table:cell:<rowKey>/<colName>
 *   - table:slice:<query>
 *   - prose:quote:<quoteHash>[:<start>-<end>]
 *   - participation:edge:<participationId>
 *   - participation:participant:<participationId>/<role>
 *   - spatiotemporal:<spec>
 */

const SCHEME_PREFIX = 'concresco://';

export function encodeVersionRef(versionRef) {
  if (!versionRef || versionRef.mode === 'head') return 'head';
  if (versionRef.mode === 'exact') {
    if (!versionRef.versionId || typeof versionRef.versionId !== 'string') {
      throw new Error('INVALID_VERSION_REF: exact mode requires versionId');
    }
    return encodeURIComponent(versionRef.versionId);
  }
  if (versionRef.mode === 'adopted') {
    if (!versionRef.scopeId || typeof versionRef.scopeId !== 'string') {
      throw new Error('INVALID_VERSION_REF: adopted mode requires scopeId');
    }
    return `adopted:${encodeURIComponent(versionRef.scopeId)}`;
  }
  throw new Error(`INVALID_VERSION_REF: unsupported mode ${String(versionRef.mode)}`);
}

export function decodeVersionRef(token) {
  if (!token || token === 'head') return { mode: 'head' };
  if (token.startsWith('adopted:')) {
    const scopeId = decodeURIComponent(token.slice('adopted:'.length));
    if (!scopeId) throw new Error('INVALID_URI: empty scopeId in adopted version ref');
    return { mode: 'adopted', scopeId };
  }
  return { mode: 'exact', versionId: decodeURIComponent(token) };
}

export function encodeLocator(locator) {
  if (!locator || locator.kind === 'whole') return 'whole';
  switch (locator.kind) {
    case 'table:row':
      return `table:row:${encodeURIComponent(locator.rowKey)}`;
    case 'table:cell':
      return `table:cell:${encodeURIComponent(locator.rowKey)}/${encodeURIComponent(locator.col)}`;
    case 'table:slice':
      return `table:slice:${encodeURIComponent(locator.query)}`;
    case 'prose:quote': {
      const base = `prose:quote:${encodeURIComponent(locator.quoteHash)}`;
      if (Number.isInteger(locator.start) && Number.isInteger(locator.end)) {
        return `${base}:${locator.start}-${locator.end}`;
      }
      return base;
    }
    case 'participation:edge':
      return `participation:edge:${encodeURIComponent(locator.participationId)}`;
    case 'participation:participant':
      return `participation:participant:${encodeURIComponent(locator.participationId)}/${encodeURIComponent(locator.role)}`;
    case 'spatiotemporal':
      return `spatiotemporal:${encodeURIComponent(locator.spec)}`;
    default:
      throw new Error(`INVALID_LOCATOR: unknown kind ${String(locator.kind)}`);
  }
}

export function decodeLocator(fragment) {
  if (!fragment || fragment === 'whole') return { kind: 'whole' };
  if (fragment.startsWith('table:row:')) {
    return { kind: 'table:row', rowKey: decodeURIComponent(fragment.slice('table:row:'.length)) };
  }
  if (fragment.startsWith('table:cell:')) {
    const rest = fragment.slice('table:cell:'.length);
    const slash = rest.indexOf('/');
    if (slash < 0) throw new Error('INVALID_URI: table:cell locator requires rowKey/col');
    return {
      kind: 'table:cell',
      rowKey: decodeURIComponent(rest.slice(0, slash)),
      col: decodeURIComponent(rest.slice(slash + 1))
    };
  }
  if (fragment.startsWith('table:slice:')) {
    return { kind: 'table:slice', query: decodeURIComponent(fragment.slice('table:slice:'.length)) };
  }
  if (fragment.startsWith('prose:quote:')) {
    const rest = fragment.slice('prose:quote:'.length);
    const rangeMatch = rest.match(/^([^:]+):(\d+)-(\d+)$/);
    if (rangeMatch) {
      return {
        kind: 'prose:quote',
        quoteHash: decodeURIComponent(rangeMatch[1]),
        start: Number(rangeMatch[2]),
        end: Number(rangeMatch[3])
      };
    }
    return { kind: 'prose:quote', quoteHash: decodeURIComponent(rest) };
  }
  if (fragment.startsWith('participation:edge:')) {
    return {
      kind: 'participation:edge',
      participationId: decodeURIComponent(fragment.slice('participation:edge:'.length))
    };
  }
  if (fragment.startsWith('participation:participant:')) {
    const rest = fragment.slice('participation:participant:'.length);
    const slash = rest.indexOf('/');
    if (slash < 0) throw new Error('INVALID_URI: participation:participant requires participationId/role');
    return {
      kind: 'participation:participant',
      participationId: decodeURIComponent(rest.slice(0, slash)),
      role: decodeURIComponent(rest.slice(slash + 1))
    };
  }
  if (fragment.startsWith('spatiotemporal:')) {
    return { kind: 'spatiotemporal', spec: decodeURIComponent(fragment.slice('spatiotemporal:'.length)) };
  }
  throw new Error(`INVALID_URI: unrecognized anchor fragment "${fragment}"`);
}

export function formatConcrescoUri(anchor, workspaceName = 'workspace') {
  if (!anchor || typeof anchor.presenceId !== 'string' || !anchor.presenceId) {
    throw new Error('INVALID_ANCHOR: presenceId is required');
  }
  const ws = encodeURIComponent(workspaceName || 'workspace');
  const pid = encodeURIComponent(anchor.presenceId);
  const ver = encodeVersionRef(anchor.versionRef);
  const frag = encodeLocator(anchor.locator);
  return `${SCHEME_PREFIX}${ws}/presence/${pid}@${ver}#${frag}`;
}

export function parseConcrescoUri(uri) {
  if (typeof uri !== 'string' || !uri.startsWith(SCHEME_PREFIX)) {
    throw new Error(`INVALID_URI: must start with ${SCHEME_PREFIX}`);
  }
  const withoutScheme = uri.slice(SCHEME_PREFIX.length);
  const hashIdx = withoutScheme.indexOf('#');
  const pathPart = hashIdx >= 0 ? withoutScheme.slice(0, hashIdx) : withoutScheme;
  const fragment = hashIdx >= 0 ? withoutScheme.slice(hashIdx + 1) : 'whole';

  const m = pathPart.match(/^([^/]+)\/presence\/([^@]+)(?:@(.+))?$/);
  if (!m) {
    throw new Error(`INVALID_URI: expected concresco://<workspace>/presence/<id>[@<ver>][#<anchor>], got "${uri}"`);
  }
  const workspace = decodeURIComponent(m[1]);
  const presenceId = decodeURIComponent(m[2]);
  const versionRef = decodeVersionRef(m[3] || 'head');
  const locator = decodeLocator(fragment);

  return {
    workspace,
    anchor: {
      presenceId,
      versionRef,
      locator
    }
  };
}

/**
 * Bug #3 Fix: Decoded UTF-8 URI display without ugly %E9%9D%9E... percent-encoding.
 */
export function formatDecodedConcrescoUri(anchor, workspaceName = 'workspace') {
  try {
    return decodeURIComponent(formatConcrescoUri(anchor, workspaceName));
  } catch {
    return formatConcrescoUri(anchor, workspaceName);
  }
}

/**
 * Bug #3 Fix: Natural human-readable anchor breadcrumb label for UI surfaces.
 * Example: "金融体系与货币信用 · 量级表与入口 › 非金融企业债务 › 对象"
 */
export function formatHumanAnchorLabel(anchor, { titleLookup = null, fallbackTitle = null, relationType = null } = {}) {
  if (!anchor) return '';
  const pid = anchor.presenceId;
  const resolvedTitle = (typeof titleLookup === 'function' ? titleLookup(pid) : titleLookup?.[pid]) || fallbackTitle || pid;
  const loc = anchor.locator || { kind: 'whole' };
  switch (loc.kind) {
    case 'whole':
      return resolvedTitle;
    case 'table:row':
      return `${resolvedTitle} › ${loc.rowKey}`;
    case 'table:cell':
      return `${resolvedTitle} › ${loc.rowKey} › ${loc.col}`;
    case 'table:slice':
      return `${resolvedTitle} › 切片(${loc.query})`;
    case 'prose:quote':
      return `${resolvedTitle} › 引文片段`;
    case 'participation:edge':
      return `${resolvedTitle} › 关系(${relationType || loc.participationId})`;
    case 'participation:participant':
      return `${resolvedTitle} › 参与方(${loc.role})`;
    case 'spatiotemporal':
      return `${resolvedTitle} › 时空(${loc.spec})`;
    default:
      return resolvedTitle;
  }
}

