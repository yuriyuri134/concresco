/**
 * Thin HTTP Adapter for Concresco v4 (/api/v4/*)
 * 100% delegates to createV4Service().
 */

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  let len = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    len += chunk.length;
    if (len > maxBytes) {
      const err = new Error('Request body too large');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

export function createV4HttpHandler(service, { resolveActor = null } = {}) {
  return async function handleV4Api(req, res, url) {
    const path = url.pathname.slice('/api/v4'.length) || '/';
    const qp = url.searchParams;

    try {
      if (req.method === 'GET') {
        if (path === '/health') return sendJson(res, 200, await service.health());
        if (path === '/scopes') return sendJson(res, 200, { scopes: await service.listScopes() });
        if (path.startsWith('/scopes/')) {
          const rest = path.slice('/scopes/'.length);
          const parts = rest.split('/');
          const id = decodeURIComponent(parts[0]);
          const sub = parts[1] || '';
          if (sub === 'atlas') {
            const atlas = await service.getScopeAtlas(id);
            if (!atlas) return sendJson(res, 404, { error: 'not_found', message: `Scope not found: ${id}` });
            return sendJson(res, 200, atlas);
          }
          if (sub === 'since') {
            return sendJson(res, 200, await service.getSinceLastVisit({ scopeId: id, sinceAt: qp.get('at') || null }));
          }
          const data = await service.getScope(id);
          if (!data) return sendJson(res, 404, { error: 'not_found', message: `Scope not found: ${id}` });
          return sendJson(res, 200, data);
        }
        if (path === '/search') {
          const statesParam = qp.get('states');
          return sendJson(res, 200, await service.search({
            q: qp.get('q') ?? '',
            scopeId: qp.get('scope') || null,
            states: statesParam ? statesParam.split(',').filter(Boolean) : null,
            includeCells: qp.get('cells') !== '0',
            limit: qp.get('limit'),
            offset: qp.get('offset')
          }));
        }
        if (path === '/presences') {
          return sendJson(res, 200, await service.listPresences({
            scopeId: qp.get('scope') || null,
            representation: qp.get('representation') || null,
            legacyKind: qp.get('kind') || null,
            limit: qp.get('limit'),
            offset: qp.get('offset')
          }));
        }
        if (path.startsWith('/presences/')) {
          const rest = path.slice('/presences/'.length);
          const parts = rest.split('/');
          const id = decodeURIComponent(parts[0]);
          const sub = parts[1] || '';

          if (!sub) {
            const p = await service.getPresence(id, {
              scopeId: qp.get('scope') || null,
              versionId: qp.get('version') || null,
              rowLimit: qp.get('rowLimit'),
              rowOffset: qp.get('rowOffset')
            });
            if (!p) return sendJson(res, 404, { error: 'not_found', message: `Presence not found: ${id}` });
            return sendJson(res, 200, p);
          }
          if (sub === 'rows') {
            const versionId = qp.get('version');
            const detail = versionId ? null : await service.getPresence(id, { scopeId: qp.get('scope') || null, rowLimit: 1 });
            const resolvedVer = versionId || detail?.activeVersion?.id;
            if (!resolvedVer) return sendJson(res, 404, { error: 'not_found', message: `Version not found for ${id}` });
            const rows = await service.queryRows(id, resolvedVer, {
              rowKey: qp.get('rowKey'),
              filterText: qp.get('filter'),
              offset: qp.get('offset'),
              limit: qp.get('limit')
            });
            if (!rows) return sendJson(res, 404, { error: 'not_found', message: `Dataset rows not found for ${id}@${resolvedVer}` });
            return sendJson(res, 200, rows);
          }
          if (sub === 'graph') {
            return sendJson(res, 200, await service.getGraph(id, {
              depth: qp.get('depth'),
              maxNodes: qp.get('maxNodes'),
              lensId: qp.get('lens') || null
            }));
          }
          if (sub === 'impact') {
            return sendJson(res, 200, await service.getImpact(id, {
              changeType: qp.get('changeType') || 'numeric-data-change'
            }));
          }
          if (sub === 'lineage') {
            return sendJson(res, 200, await service.getLineage(id));
          }
        }
        if (path === '/surfacing') {
          return sendJson(res, 200, await service.getSurfacing({
            scopeId: qp.get('scope') || null,
            focusPresenceId: qp.get('focus') || null
          }));
        }
        if (path === '/proposals') {
          return sendJson(res, 200, {
            proposals: await service.getProposals({
              scopeId: qp.get('scope') || null,
              status: qp.get('status') || null,
              limit: qp.get('limit')
            })
          });
        }
        if (path === '/bitemporal') {
          return sendJson(res, 200, {
            items: await service.queryBitemporal({
              scopeId: qp.get('scope') || null,
              validAt: qp.get('validAt') || null,
              releaseVintage: qp.get('releaseVintage') || null,
              limit: qp.get('limit'),
              offset: qp.get('offset')
            })
          });
        }
        if (path === '/fixtures') {
          return sendJson(res, 200, { fixtures: await service.listFixtures() });
        }
        if (path.startsWith('/fixtures/')) {
          const name = decodeURIComponent(path.slice('/fixtures/'.length));
          const fx = await service.getFixture(name);
          if (!fx) return sendJson(res, 404, { error: 'not_found', message: `Fixture not found: ${name}` });
          return sendJson(res, 200, fx);
        }
        if (path === '/route-map') {
          return sendJson(res, 200, await service.mapLegacyRoute(qp.get('raw') || ''));
        }
        if (path === '/equivalences') {
          return sendJson(res, 200, { equivalences: await service.listEquivalences(qp.get('presenceId') || null) });
        }
        if (path === '/contexts') {
          return sendJson(res, 200, { contexts: await service.listWorkingContexts(qp.get('scope') || null) });
        }
        if (path.startsWith('/contexts/')) {
          const id = decodeURIComponent(path.slice('/contexts/'.length));
          const ctx = await service.getWorkingContext(id);
          if (!ctx) return sendJson(res, 404, { error: 'not_found', message: `Context not found: ${id}` });
          return sendJson(res, 200, ctx);
        }
      }

      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        if (path.startsWith('/presences/') && path.endsWith('/rows')) {
          const id = decodeURIComponent(path.slice('/presences/'.length, -'/rows'.length));
          const resPatch = await service.patchDatasetRows(id, body.baseVersionId, body);
          return sendJson(res, 200, resPatch);
        }
      }

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const actorOverride = resolveActor ? resolveActor(req) : null;
        if (path === '/sandbox/evaluate') return sendJson(res, 200, await service.evaluateSandbox(body));
        if (path === '/sandbox/reset') return sendJson(res, 200, await service.resetIsolatedWorkspace());
        if (path === '/compute/table-op') return sendJson(res, 200, await service.runLiveTableOperator(body));
        if (path === '/compute/live-model') return sendJson(res, 200, await service.evaluateLiveModel(body));
        if (path === '/compute/competing-mechanisms') return sendJson(res, 200, await service.compareCompetingMechanisms(body));
        if (path === '/compute/method-template') return sendJson(res, 200, await service.evaluateMethodTemplate(body));
        if (path === '/contexts') return sendJson(res, 201, await service.saveWorkingContext(body));
        if (path.startsWith('/contexts/') && path.endsWith('/promote')) {
          const id = decodeURIComponent(path.slice('/contexts/'.length, -'/promote'.length));
          return sendJson(res, 201, await service.promoteWorkingContext({
            ...body,
            ...(actorOverride ? { actor: actorOverride } : {}),
            contextId: id
          }));
        }
        if (path === '/sandbox/capture') return sendJson(res, 201, await service.capturePresence(body));
        if (path === '/presences') return sendJson(res, 201, await service.createPresence(body));
        if (path.startsWith('/presences/') && path.endsWith('/run')) {
          const id = decodeURIComponent(path.slice('/presences/'.length, -'/run'.length));
          return sendJson(res, 200, await service.runPresenceModel(id, body));
        }
        if (path.startsWith('/presences/') && path.endsWith('/runs')) {
          const id = decodeURIComponent(path.slice('/presences/'.length, -'/runs'.length));
          return sendJson(res, 201, await service.saveModelRunSnapshot({ ...body, presenceId: id }));
        }
        if (path.startsWith('/presences/') && path.endsWith('/revisions')) {
          const id = decodeURIComponent(path.slice('/presences/'.length, -'/revisions'.length));
          return sendJson(res, 201, await service.revisePresence(id, {
            ...body,
            ...(actorOverride ? { actor: actorOverride } : {})
          }));
        }
        if (path === '/anchors/promote') return sendJson(res, 201, await service.promoteAnchor(body));
        if (path === '/anchors/resolve') return sendJson(res, 200, await service.resolveAnchor(body));
        if (path === '/equivalences') return sendJson(res, 201, await service.addAnchorEquivalence(body));
        if (path === '/participations') return sendJson(res, 201, await service.createParticipation(body));
        if (path.startsWith('/participations/') && path.endsWith('/reify')) {
          const id = decodeURIComponent(path.slice('/participations/'.length, -'/reify'.length));
          return sendJson(res, 201, await service.reifyParticipation(id, body));
        }
        if (path === '/identity-assertions') return sendJson(res, 201, await service.addIdentityAssertion(body));
        if (path === '/proposals') return sendJson(res, 201, await service.createProposal(body));
        if (path.startsWith('/proposals/') && path.endsWith('/decide')) {
          const id = decodeURIComponent(path.slice('/proposals/'.length, -'/decide'.length));
          return sendJson(res, 200, await service.decideProposal(id, {
            ...body,
            ...(actorOverride ? { actor: actorOverride } : {})
          }));
        }
        if (path.startsWith('/surfacing/') && path.endsWith('/status')) {
          const id = decodeURIComponent(path.slice('/surfacing/'.length, -'/status'.length));
          return sendJson(res, 200, await service.updateSurfacingStatus(id, body));
        }
      }

      return sendJson(res, 404, { error: 'not_found', message: `Unknown v4 endpoint: ${req.method} ${url.pathname}` });
    } catch (err) {
      const status = err?.status || 500;
      return sendJson(res, status, { error: err?.code || 'internal_error', message: err?.message || 'Unexpected v4 error' });
    }
  };
}
