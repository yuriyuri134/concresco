const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) deepFreeze(value[i]);
  } else {
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) deepFreeze(value[keys[i]]);
  }
  return value;
}

export function connectWorkspace(env) {
  const origin = new URL(env.CONCRESCO_URL || 'http://127.0.0.1:8000');
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && (origin.hostname === '127.0.0.1' || origin.hostname === 'localhost'))) {
    throw Error('The workspace URL must be loopback HTTP or HTTPS.');
  }
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw Error('Supply an origin without a path or credentials.');
  }
  let cachedSnapshot = null;
  async function request(path, value) {
    const headers = { Authorization: 'Bearer ' + (env.CONCRESCO_TOKEN || '') };
    if (value !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL('/api/v1' + path, origin), {
      method: value === undefined ? 'GET' : 'POST',
      headers,
      body: value === undefined ? undefined : JSON.stringify(value),
      redirect: 'error',
      signal: AbortSignal.timeout(30_000)
    });
    const contentLength = Number(response.headers.get('content-length'));
    if (contentLength > MAX_RESPONSE_BYTES) {
      throw Object.assign(new Error('Workspace response exceeds size limit.'), { status: response.status });
    }
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw Object.assign(new Error('Workspace response exceeds size limit.'), { status: response.status });
    }
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = null; }
    }
    if (!response.ok) {
      throw Object.assign(new Error(data?.message || `Workspace request failed (HTTP ${response.status}).`), {
        code: data?.error || 'http_error', status: response.status, details: data?.details
      });
    }
    if (data === null) throw Object.assign(new Error('Workspace returned invalid JSON.'), { status: response.status });
    return data;
  }
  async function snapshotReadOnly() {
    const { revision } = await request('/revision');
    if (cachedSnapshot && cachedSnapshot.revision === revision) return cachedSnapshot;
    const snap = await request('/workspace');
    deepFreeze(snap);
    cachedSnapshot = snap;
    return snap;
  }
  return {
    head: () => request('/revision'),
    snapshot: () => request('/workspace'),
    snapshotReadOnly,
    search: (query = '') => request('/records?q=' + encodeURIComponent(query)),
    record: id => request('/records/' + encodeURIComponent(id)),
    comparison: id => request('/contributions/' + encodeURIComponent(id)),
    createRecord: (revision, data) => request('/records', { revision, data }),
    reviseRecord: (revision, data) => request('/records/revisions', { revision, data }),
    createSpace: (revision, data) => request('/spaces', { revision, data }),
    reference: (revision, data) => request('/spaces/references', { revision, data }),
    unreference: (revision, data) => request('/spaces/unreference', { revision, data }),
    createRelation: (revision, data) => request('/relations', { revision, data }),
    runCalculation: (revision, data) => request('/calculations', { revision, data }),
    evaluateModel: data => request('/models/evaluate', { data }),
    saveRun: (revision, data) => request('/models/runs', { revision, data }),
    impact: id => request('/impact/' + encodeURIComponent(id)),
    bridges: () => request('/bridges'),
    propose: (revision, data) => request('/contributions', { revision, data }),
    decide: (revision, data) => request('/contributions/decision', { revision, data }),
    publicArtifact: id => request('/contributions/public/' + encodeURIComponent(id)),
    reviewPublication: number => request('/contributions/remote/' + encodeURIComponent(number)),
    publishPublication: data => request('/contributions/publish', { data }),
    importPublication: (revision, data) => request('/contributions/import', { revision, data }),
    migration: data => request('/migration/preview', { data }),
    import: (revision, data) => request('/migration/import', { revision, data }),
    checkpoint: revision => request('/checkpoints/' + encodeURIComponent(revision))
  };
}
