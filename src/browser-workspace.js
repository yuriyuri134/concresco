(function () {
  'use strict';
  let token = '';
  let authSeq = 0;
  try {
    token = sessionStorage.getItem('concresco.runtime.credential') || '';
  } catch {}
  const app = {
    enabled: location.protocol === 'http:' || location.protocol === 'https:',
    revision: null,
    busy: false,
    dirty: false
  };
  async function refreshLocalSession() {
    try {
      await fetch('/', { credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
    } catch {}
  }
  async function request(path, data, retried = false) {
    const response = await fetch('/api/v1' + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      credentials: 'same-origin',
      body: data === undefined ? undefined : JSON.stringify(data),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(30000)
    });
    if (response.status === 401 && !token && !retried) {
      await refreshLocalSession();
      return request(path, data, true);
    }
    const text = await response.text();
    let result = null;
    if (text) {
      try { result = JSON.parse(text); } catch { result = null; }
    }
    if (!response.ok) {
      throw Object.assign(Error(result?.message || `工作区请求失败（HTTP ${response.status}）。`), { status: response.status });
    }
    if (result === null) {
      throw Object.assign(Error('工作区返回了无效 JSON。'), { status: response.status });
    }
    return result;
  }
  app.read = async credential => {
    const mySeq = ++authSeq;
    const previous = token;
    if (credential !== undefined) token = credential;
    try {
      const result = await request('/workspace');
      app.revision = result.revision;
      app.dirty = false;
      try {
        if (token) sessionStorage.setItem('concresco.runtime.credential', token);
        else sessionStorage.removeItem('concresco.runtime.credential');
      } catch {}
      return result.state;
    } catch (error) {
      if (mySeq === authSeq) token = previous;
      throw error;
    }
  };
  app.save = async state => {
    const result = await request('/workspace', { revision: app.revision, data: state });
    app.revision = result.revision;
    app.dirty = false;
    return result.state;
  };
  app.createStudy = async data => {
    const result = await request('/records', { revision: app.revision, data });
    app.revision = result.revision;
    return result;
  };
  app.reviseRecord = async data => {
    const result = await request('/records/revisions', { revision: app.revision, data });
    app.revision = result.revision;
    return result;
  };
  app.evaluateModel = data => request('/models/evaluate', { data });
  app.saveRun = async data => {
    const result = await request('/models/runs', { revision: app.revision, data });
    app.revision = result.revision;
    return result;
  };
  app.agentConfig = () => request('/agent');
  app.agent = (action, data) => request('/agent/' + action, { revision: app.revision, data });
  app.proposeAnswer = async data => {
    const result = await request('/contributions', { revision: app.revision, data });
    app.revision = result.revision;
    return result;
  };
  app.impact = id => request('/impact/' + encodeURIComponent(id));
  app.bridges = () => request('/bridges');
  app.preview = data => request('/migration/preview', { data });
  app.previewLatest = () => request('/workspace');
  app.head = () => request('/revision');
  app.reference = async (spaceId, itemId, versionId) => {
    await request('/spaces/references', { revision: app.revision, data: { spaceId, itemId, versionId } });
    return app.read();
  };
  app.unreference = async (spaceId, itemId) => {
    await request('/spaces/unreference', { revision: app.revision, data: { spaceId, itemId } });
    return app.read();
  };
  app.decide = async (proposalId, status) => {
    await request('/contributions/decision', { revision: app.revision, data: { proposalId, status } });
    return app.read();
  };
  app.import = async (revision, data) => {
    await request('/migration/import', { revision, data });
    return app.read();
  };
  app.spaceChat = body => request('/agent/space-chat',body);
  globalThis.ConcrescoBrowser = app;
})();
