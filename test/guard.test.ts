/**
 * 入口の守り（src/app/guard.ts）：具合の道 /health はパスワードと宛先の検査の手前で "ok" だけを返し、
 * ほかの道は今までどおり宛先（421）とパスワード（401）で断る。両側を確かめる。
 */
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { guard } from '../src/app/guard.js';

function makeApp() {
  const app = new Hono();
  guard(app, { hosts: ['slidegen-studio.apps.ikemen.ltd'], password: 'test-only-password', user: 'slidegen' });
  app.get('/api/state', (c) => c.json({ secret: 'settings' }));
  return app;
}
const auth = `Basic ${Buffer.from('slidegen:test-only-password').toString('base64')}`;
const req = (app: Hono, p: string, headers: Record<string, string>, method = 'GET') => app.request(`http://x${p}`, { method, headers });

describe('具合の道 /health', () => {
  it('パスワード無し・知らない宛先でも 200 で "ok" だけを返す', async () => {
    const app = makeApp();
    for (const host of ['127.0.0.1:8080', 'unknown.example.com', '172.17.0.5:8080']) {
      const r = await req(app, '/health', { host });
      expect(r.status, host).toBe(200);
      expect(await r.text()).toBe('ok');
      expect(r.headers.get('www-authenticate')).toBeNull();
    }
  });

  it('HEAD でも 200（本文なし）', async () => {
    const r = await req(makeApp(), '/health', { host: 'unknown.example.com' }, 'HEAD');
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('');
  });

  it('ほかの道は今までどおり断る（知らない宛先は 421、パスワード無しは 401、正しければ通る）', async () => {
    const app = makeApp();
    expect((await req(app, '/api/state', { host: 'unknown.example.com', authorization: auth })).status).toBe(421);
    expect((await req(app, '/api/state', { host: 'slidegen-studio.apps.ikemen.ltd' })).status).toBe(401);
    expect((await req(app, '/health/x', { host: 'slidegen-studio.apps.ikemen.ltd' })).status).toBe(401);
    const ok = await req(app, '/api/state', { host: 'slidegen-studio.apps.ikemen.ltd', authorization: auth });
    expect(ok.status).toBe(200);
  });

  it('POST /health は守りの手前で通さない（GET・HEAD だけ）', async () => {
    const r = await req(makeApp(), '/health', { host: 'unknown.example.com' }, 'POST');
    expect(r.status).toBe(421);
  });
});
