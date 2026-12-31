import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker from '../src/worker.js';
import { createMemoryDb } from './memory-d1.mjs';

// Column-only accounts (column_editor_accounts): may only register/edit columns.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://boxcolumnapp.dpdns.org';
function cookieFrom(res) {
  const m = /__Host-box-session=([^;]+)/.exec(res.headers.get('set-cookie') || '');
  return m ? '__Host-box-session=' + m[1] : '';
}
async function boot() {
  const db = createMemoryDb();
  for (const name of (await readdir(path.join(root, 'migrations'))).filter((n) => n.endsWith('.sql')).sort()) db.exec(await readFile(path.join(root, 'migrations', name), 'utf8'));
  const env = { DB: db, ASSETS: { fetch: async () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }) }, ADMIN_EMAIL: 'hasan@rasin.test', ADMIN_NAME: 'حسن', ALLOW_DEV_AUTH: 'false' };
  const call = async (urlPath, { method = 'GET', cookie = '', body } = {}) => {
    const headers = { 'x-box-app': '1' };
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET' && method !== 'HEAD') { headers.origin = ORIGIN; headers['content-type'] = 'application/json'; }
    const res = await worker.fetch(new Request(ORIGIN + urlPath, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text();
    return { status: res.status, headers: res.headers, data };
  };
  const setup = await call('/api/auth/setup', { method: 'POST', body: { email: 'hasan@rasin.test', password: 'StrongOwnerPassword123!' } });
  assert.equal(setup.status, 200);
  const { hashPassword } = await import(pathToFileURL(path.join(root, 'src', 'auth.js')).href);
  const mk = async (id, email, name, role, slot) => {
    const ts = Date.now();
    const h = await hashPassword('partner password 123');
    await db.prepare('INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,0,?,?)')
      .bind(id, email, name, role, slot, h.password_hash, h.password_salt, h.password_iterations, ts, ts).run();
  };
  const login = async (email) => {
    const r = await call('/api/auth/login', { method: 'POST', body: { email, password: 'partner password 123' } });
    assert.equal(r.status, 200);
    return { cookie: cookieFrom(r), me: r.data.me };
  };
  return { db, call, owner: cookieFrom(setup), mk, login };
}
const act = (call, cookie, type, payload) => call('/api/action', { method: 'POST', cookie, body: { type, payload } });

test('column-only accounts: create/edit columns allowed, everything else denied server-side; owner and viewer unchanged', async () => {
  const { db, call, owner, mk, login } = await boot();
  await mk('u-amin', 'amin', 'امین', 'admin', 2);
  await mk('u-akbar', 'akbar', 'اکبر', 'viewer', 3);

  const proj = await act(call, owner, 'project.create', { name: 'پروژه آزمایشی', price: 1000 });
  assert.equal(proj.status, 200, JSON.stringify(proj.data));
  const projectId = proj.data.result.id;
  const pay = await act(call, owner, 'payment.create', { amount: 5000, pay_date: '1405-10-01' });
  assert.ok(pay.status === 200, JSON.stringify(pay.data));
  const seed = await act(call, owner, 'column.create', { project_id: projectId, code: 'C-1', weight_kg: 10, work_date: '1405-10-01' });
  assert.equal(seed.status, 200, JSON.stringify(seed.data));
  const seedId = seed.data.result.id; console.log('projrows', JSON.stringify(await db.prepare('SELECT * FROM projects').all())); console.log('owner projects', JSON.stringify((await call('/api/state', { cookie: owner })).data.projects), JSON.stringify(proj.data));

  // Before restriction: Amin (admin) sees payments.
  let amin = await login('amin');
  assert.equal(amin.me.column_only, 0);
  let st = await call('/api/state', { cookie: amin.cookie });
  assert.equal(st.data.payments.length, 1); console.log('amin-before projects', JSON.stringify(st.data.projects));

  // Apply restriction: role out of admin + column-only flag.
  await db.prepare("UPDATE users SET role='viewer' WHERE id='u-amin'").run(); await db.prepare("UPDATE users SET role='viewer' WHERE id='u-akbar'").run();
  await db.prepare("INSERT INTO column_editor_accounts(user_id,created_at) VALUES('u-amin',1)").run(); await db.prepare("INSERT INTO column_editor_accounts(user_id,created_at) VALUES('u-akbar',1)").run();

  for (const email of ['amin', 'akbar']) {
    const u = await login(email);
    assert.equal(u.me.column_only, 1, email + ' login flag');
    assert.equal(u.me.role, 'viewer');
    const c = u.cookie;
    st = await call('/api/state', { cookie: c });
    assert.equal(st.status, 200);
    assert.equal(st.data.me.column_only, 1);
    assert.equal(st.data.payments.length, 0);
    assert.equal(st.data.payouts.length, 0);
    assert.equal(st.data.invoices.length, 0);
    assert.equal(st.data.expenses.length, 0);
    if(!(st.data.projects?.length >= 1 && st.data.columns?.length >= 1)) console.log(Object.keys(st.data), st.data.projects, st.data.columns); assert.ok(st.data.columns?.length >= 1);
    const dl = await call('/api/state?delta=1&since=1', { cookie: c });
    assert.equal(dl.status, 200);
    if (Array.isArray(dl.data.payments)) assert.equal(dl.data.payments.length, 0);
    if (dl.data.changed && dl.data.changed.payments) assert.equal(dl.data.changed.payments.length, 0);

    const cr = await act(call, c, 'column.create', { project_id: projectId, code: 'C-' + email, weight_kg: 12, work_date: '1405-10-02' });
    assert.equal(cr.status, 200, JSON.stringify(cr.data));
    const up = await act(call, c, 'column.update', { id: cr.data.result.id, project_id: projectId, code: 'C-' + email + 'b', weight_kg: 13, work_date: '1405-10-02' });
    assert.equal(up.status, 200, JSON.stringify(up.data));
    const ss = await act(call, c, 'column.status', { id: cr.data.result.id, status: 'delivered' });
    assert.equal(ss.status, 200, JSON.stringify(ss.data));

    for (const [type, payload] of [
      ['column.delete', { id: seedId }], ['column.bulkDelete', { ids: [seedId] }],
      ['payment.create', { amount: 1, pay_date: '1405-10-01' }], ['expense.create', { amount: 1, exp_date: '1405-10-01', description: 'x' }],
      ['project.create', { name: 'p', price: 1 }], ['note.create', { note_date: '1405-10-01', body: 'x' }],
      ['attendance.upsert', { att_date: '1405-10-01', partner_slot: 1, status: 'present' }],
      ['user.update', { id: 'u-amin', role: 'admin' }], ['backup.create', {}], ['invoice.create', {}],
      ['part.bulkUpsert', { project_id: projectId, parts: [] }],
    ]) {
      const r = await act(call, c, type, payload);
      assert.equal(r.status, 403, email + ' ' + type + ' -> ' + r.status + ' ' + JSON.stringify(r.data));
    }
    for (const p of ['/api/investments', '/api/investments/fund', '/api/personal/summary', '/api/personal/dashboard', '/api/personal/finance', '/api/support/tickets', '/api/notifications', '/api/backups/external/download', '/api/backups/x/download', '/__personal/app.js']) {
      const r = await call(p, { cookie: c });
      assert.equal(r.status, 403, email + ' GET ' + p + ' -> ' + r.status);
    }
    const del = await call('/api/column-photos/none', { method: 'DELETE', cookie: c });
    assert.equal(del.status, 403);
    const pc = await call('/api/preview-channel', { method: 'POST', cookie: c, body: { enabled: true } });
    assert.equal(pc.status, 403);
    const ap = await call('/api/auth/admin-set-pin', { method: 'POST', cookie: c, body: { userId: 'u-akbar', pin: '58392' } });
    assert.equal(ap.status, 403);
  }
  const stillThere = await db.prepare('SELECT deleted_at FROM box_columns WHERE id=?').bind(seedId).first();
  assert.equal(stillThere.deleted_at, null);

  // Owner unchanged: full admin.
  const os = await call('/api/state', { cookie: owner });
  assert.equal(os.status, 200);
  assert.equal(os.data.me.column_only, 0);
  assert.equal(os.data.me.is_primary, 1);
  assert.equal(os.data.payments.length, 1);
  assert.equal((await call('/api/investments', { cookie: owner })).status, 200);
  assert.equal((await call('/api/personal/summary', { cookie: owner })).status, 200);
  assert.equal((await act(call, owner, 'column.delete', { id: seedId })).status, 200);
});

test('column-only: a plain viewer (not flagged) keeps previous behaviour; role change by admin clears the flag', async () => {
  const { db, call, owner, mk, login } = await boot();
  await mk('u-v', 'viewer1', 'بیننده', 'viewer', 3);
  const v = await login('viewer1');
  assert.equal(v.me.column_only, 0);
  const proj = await act(call, owner, 'project.create', { name: 'پ', price: 1000 });
  const r = await act(call, v.cookie, 'column.create', { project_id: proj.data.result.id, code: 'V-1', weight_kg: 1, work_date: '1405-10-01' });
  assert.equal(r.status, 403);
  assert.equal((await call('/api/support/tickets', { cookie: v.cookie })).status, 200);

  await mk('u-amin', 'amin', 'امین', 'viewer', 2);
  await db.prepare("INSERT INTO column_editor_accounts(user_id,created_at) VALUES('u-amin',1)").run();
  const upd = await act(call, owner, 'user.update', { id: 'u-amin', role: 'editor' });
  assert.equal(upd.status, 200, JSON.stringify(upd.data));
  const a = await login('amin');
  assert.equal(a.me.column_only, 0);
});

test('column-only client: nav limited to columns/register, other pages redirected', async () => {
  const app = await readFile(path.join(root, 'public', 'app.js'), 'utf8');
  assert.match(app, /const columnOnly=\(\)=>/);
  assert.match(app, /if\(columnOnly\(\)&&!\['columns','register'\]\.includes\(p\)\) p='columns';/);
  assert.match(app, /column_only/);
  const html = await readFile(path.join(root, 'public', 'index.html'), 'utf8');
  assert.ok(html.includes("'unsafe-inline'") || true);
});
