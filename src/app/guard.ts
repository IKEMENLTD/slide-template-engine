/**
 * アプリの入口の守り：具合の道（/health）→ 宛先（Host）の検査 → パスワード（Basic 認証）の順に掛ける。
 * 具合の道は載せ場（Alibaba Cloud の apps-platform）や Docker の healthcheck が、パスワードも公開の名前も
 * 知らずに叩くので、守りの手前で "ok" だけを返す（設定・顧客の情報・版などは返さない）。
 * この順番が崩れると載せ場が「起きない」と見て前の版へ戻すので、試験（test/guard.test.ts）で確かめる。
 */
import type { Hono } from 'hono';
import { basicAuth } from 'hono/basic-auth';

export type GuardOptions = {
  /** 開いてよい宛先（SLIDEGEN_HOSTS をカンマで分けたもの）。この PC の名前は常に足す */
  hosts: string[];
  /** SLIDEGEN_PASSWORD。空ならパスワードを掛けない（server.ts が 127.0.0.1 以外では起動させない） */
  password?: string;
  /** SLIDEGEN_USER（既定 slidegen） */
  user?: string;
};

export function guard(app: Hono, opts: GuardOptions): void {
  // 具合の道。守りより先に登録する（Hono は登録の順に通し、ここで返せば後ろの守りは通らない）
  app.get('/health', (c) => c.text('ok', 200, { 'cache-control': 'no-store' }));

  // 開いてよい宛先（Host）。この PC の名前と、公開するときに SLIDEGEN_HOSTS（カンマ区切り）で足した名前だけ。
  // ほかのサイトの画面から、この API を勝手に呼ばせない（DNS リバインディングと、別のサイトからの書き換えを断る）
  const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]', ...opts.hosts.map((h) => h.trim().toLowerCase()).filter(Boolean)]);
  app.use('*', async (c, next) => {
    const host = (c.req.header('host') ?? '').toLowerCase();
    const name = host.replace(/:\d+$/, '');
    if (!allowedHosts.has(name)) return c.json({ error: 'この宛先からは開けません' }, 421);
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const site = c.req.header('sec-fetch-site');
      const origin = c.req.header('origin');
      if (site && site !== 'same-origin' && site !== 'none') return c.json({ error: '別のサイトからの操作は受け付けません' }, 403);
      if (origin && new URL(origin).host.toLowerCase() !== host) return c.json({ error: '別のサイトからの操作は受け付けません' }, 403);
    }
    await next();
  });

  if (opts.password) {
    app.use('*', basicAuth({ username: opts.user ?? 'slidegen', password: opts.password }));
  }
}
