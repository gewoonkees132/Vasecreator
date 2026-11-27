// Throwaway spike: a Room Durable Object (SQLite-backed, hibernating WebSockets).
import { DurableObject } from 'cloudflare:workers';
import { computePreview } from '../../../v2/core/engine.js';
import layerPatterns from '../../../v2/library/layer-patterns.json';
import presets from '../../../v2/library/presets.json';
import { makeCase } from './cases.js';

const library = { layerPatterns: layerPatterns.patterns };

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/ws')) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (url.pathname.endsWith('/check')) {
      const name = url.searchParams.get('case');
      const design = makeCase(name, presets.presets);
      if (!design) return Response.json({ error: 'case must be preset, tall or extreme' }, { status: 400 });
      const r = computePreview(design, { library });
      return Response.json({ case: name, pointCount: r.pointCount, computeMs: r.computeMs });
    }
    return new Response('not found', { status: 404 });
  }

  async webSocketMessage(ws, message) {
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
    const sql = this.ctx.storage.sql;
    sql.exec('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', 'last', text);
    const prev = Number(sql.exec("SELECT v FROM kv WHERE k = 'count'").toArray()[0]?.v ?? 0);
    const count = prev + 1;
    sql.exec('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', 'count', String(count));
    const out = JSON.stringify({ count, text });
    for (const s of this.ctx.getWebSockets()) s.send(out);
  }

  async webSocketClose(ws, code, reason) {
    ws.close(code, reason);
  }
}

export default {
  async fetch(request, env) {
    const m = new URL(request.url).pathname.match(/^\/room\/([\w-]{1,64})\/(ws|check)$/);
    if (!m) return new Response('vasecreator ground check', { status: 404 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(request);
  },
};
