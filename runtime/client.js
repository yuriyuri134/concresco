export function connectWorkspace(env) {
  const origin = new URL(env.CONCRESCO_URL || 'http://127.0.0.1:8000');
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && (origin.hostname === '127.0.0.1' || origin.hostname === 'localhost'))) {
    throw Error('The workspace URL must be loopback HTTP or HTTPS.');
  }
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw Error('Supply an origin without a path or credentials.');
  }
  async function request(path, value) {
    const response = await fetch(new URL('/api/v1' + path, origin), {
      method: value === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + (env.CONCRESCO_TOKEN || ''), 'Content-Type': 'application/json' },
      body: value === undefined ? undefined : JSON.stringify(value),
      redirect: 'error',
      signal: AbortSignal.timeout(30_000)
    });
    const data = await response.json();
    if (!response.ok) {
      throw Object.assign(new Error(data.message || 'Workspace request failed.'), {
        code: data.error, status: response.status, details: data.details
      });
    }
    return data;
  }
  return {
    snapshot: () => request('/workspace'),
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
