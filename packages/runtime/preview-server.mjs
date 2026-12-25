/**
 * Concresco v4 Living Object Canvas — Isolated Preview Server
 *
 * Serves /v4 (packages/web/) and /api/v4/* strictly from an isolated v4 workspace copy
 * (default: C:\Users\lnp\.concresco\workspaces\concresco-v4-m0-dev on 127.0.0.1:8040).
 * Never touches live concresco-self or legacy port 8011.
 */

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { once } from 'node:events';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openV4Store } from '../store/store.mjs';
import { createV4Service } from './v4-service.mjs';
import { createV4HttpHandler } from './v4-http.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = resolve(HERE, '../web');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

export async function startV4PreviewServer({
  v4Dir = process.env.CONCRESCO_V4_DIR || 'C:\\Users\\lnp\\.concresco\\workspaces\\concresco-v4-m0-dev',
  backupV3Dir = process.env.CONCRESCO_V3_BACKUP_DIR || 'C:\\Users\\lnp\\.concresco\\backups\\pre-v4-m0-20261225',
  port = Number(process.env.CONCRESCO_V4_PORT || 8040),
  allowIsolatedWrites = true
} = {}) {
  const store = await openV4Store(v4Dir, { autoRebuild: true });
  const service = createV4Service(store, { allowIsolatedWrites, backupV3Dir });
  const handleApi = createV4HttpHandler(service);

  const server = createServer(async (req, res) => {
    try {
      const actualPort = server.address().port;
      const host = (req.headers.host || '').toLowerCase();
      if (![`127.0.0.1:${actualPort}`, `localhost:${actualPort}`].includes(host)) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_host' }));
        return;
      }
      const url = new URL(req.url, `http://${host}`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');

      if (url.pathname.startsWith('/api/v4')) {
        await handleApi(req, res, url);
        return;
      }

      if (url.pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (url.pathname === '/') {
        res.writeHead(302, { Location: '/v4' });
        res.end();
        return;
      }

      // Redirect legacy /studio.html requests cleanly into /v4 mapped route
      if (url.pathname === '/studio.html') {
        const mapped = service.mapLegacyRoute('/studio.html');
        res.writeHead(302, { Location: mapped.route });
        res.end();
        return;
      }

      if (url.pathname === '/v4' || url.pathname === '/v4/') {
        const html = await readFile(join(WEB_DIR, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      if (url.pathname.startsWith('/v4/')) {
        const rel = url.pathname.slice('/v4/'.length).replace(/\.\./g, '');
        const filePath = resolve(WEB_DIR, rel);
        if (!filePath.startsWith(WEB_DIR)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        const info = await stat(filePath);
        if (!info.isFile()) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const content = await readFile(filePath);
        res.writeHead(200, { 'Content-Type': MIME_MAP[extname(filePath)] || 'application/octet-stream' });
        res.end(content);
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (err) {
      if (err?.code === 'ENOENT') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      console.error(err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'internal_error', message: err?.message }));
      }
    }
  });

  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    server,
    origin,
    store,
    service,
    close: async () => {
      await new Promise(r => server.close(r));
      store.close();
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { origin, store } = await startV4PreviewServer();
  const rev = await store.currentRevision();
  console.log(`Concresco v4 Living Object Canvas Preview: ${origin}/v4`);
  console.log(`Isolated v4 workspace: ${store.directory} (rev ${rev.slice(0, 12)})`);
}
