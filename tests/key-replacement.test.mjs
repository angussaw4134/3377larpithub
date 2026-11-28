import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const HASH = 'a'.repeat(64), ACTIVATION = 'b'.repeat(64), USER = ACTIVATION.slice(0, 24);
const PROTOCOL = 'accesshub-key-replacement-v1';
const digest = value => createHash('sha256').update(String(value)).digest('hex');
const roots = ['3377christmas', '3377speedincreese', 'accesshub-android-site'];
export function replacementFixture(root = '3377christmas') {
  const source = readFileSync(new URL(`../../${root}/worker.js`, import.meta.url), 'utf8');
  const methods = source.slice(source.indexOf('  replacementInspection('), source.indexOf('  accessDenied(hash, now,'));
  const partner = source.slice(source.indexOf('  partnerDenied('), source.indexOf('  async partnerRequest('));
  const authStart = source.indexOf('    if (path.startsWith("/api/admin/"))');
  const auth = source.slice(source.indexOf('      const hash = await digest2(data.token ?? "");', authStart), source.indexOf('      if (path === "/api/admin/logout")', authStart));
  const routes = source.slice(source.indexOf('      if (path === "/api/admin/customer-key-swap")'), source.indexOf('      if (path === "/api/admin/customer-details")'));
  assert.match(source, /endpoints\.add\("\/api\/admin\/key-replacement-inspect"\)/);
  const swap = source.slice(source.indexOf('  async customerKeySwap('),source.indexOf('  prune(now)'));
  const Harness = new Function('randomToken','digest2','reply2','return class {' + methods + partner + swap + '}')(()=>crypto.randomUUID().replaceAll('-','').slice(0,24),async value=>digest(value),(status,body)=>({status,body}));
  const h = new Harness(), db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE keys(hash TEXT PRIMARY KEY,used INTEGER DEFAULT 0);
    CREATE TABLE key_details(hash TEXT PRIMARY KEY,key_text TEXT,created INTEGER);
    CREATE TABLE key_lifetimes(hash TEXT PRIMARY KEY,minutes INTEGER);
    CREATE TABLE partner_keys(hash TEXT PRIMARY KEY,hub TEXT,reseller TEXT);
    CREATE TABLE partner_accounts(hub TEXT,reseller TEXT,deadline INTEGER,paused INTEGER,revision INTEGER);
    CREATE TABLE partner_replacements(hash TEXT PRIMARY KEY);
    CREATE TABLE partner_expiry(hash TEXT PRIMARY KEY,expires INTEGER);
    CREATE TABLE migration_imports(key_hash TEXT PRIMARY KEY,expires_at INTEGER);
    CREATE TABLE migration_claims(owner TEXT,replacement_hash TEXT);
    CREATE TABLE migration_outgoing(owner TEXT,state TEXT);
    CREATE TABLE migration_settings(id INTEGER PRIMARY KEY,enabled INTEGER);
    INSERT INTO migration_settings VALUES(1,0);
    CREATE TABLE key_bindings(activation_hash TEXT PRIMARY KEY,key_hash TEXT);
    CREATE TABLE access_users(id TEXT PRIMARY KEY,activation_hash TEXT,banned INTEGER);
    CREATE TABLE activations(hash TEXT PRIMARY KEY);
    CREATE TABLE activation_expiry(hash TEXT PRIMARY KEY,expires INTEGER);
    CREATE TABLE revoked_activations(hash TEXT PRIMARY KEY,revoked INTEGER);
    CREATE TABLE deleted_keys(hash TEXT PRIMARY KEY,deleted INTEGER);
    CREATE TABLE sessions(hash TEXT PRIMARY KEY,expires INTEGER);
    CREATE TABLE customer_key_swaps(request_id TEXT PRIMARY KEY,old_hash TEXT UNIQUE NOT NULL,new_hash TEXT NOT NULL,result TEXT NOT NULL,created INTEGER NOT NULL);
  `);
  h.db = db; h.writes = []; h.audit = []; h.beforeTransaction = null;
  h.sql = { exec(sql, ...args) {
    if (!/^SELECT\b/i.test(sql)) h.writes.push(sql);
    const rows = db.prepare(sql).all(...args);
    return { toArray: () => rows, one: () => rows[0] };
  } };
  h.ctx = { storage: { transactionSync(fn) {
    h.beforeTransaction?.(); h.beforeTransaction = null;
    db.exec('BEGIN');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } } };
  h.ownerAudit = (...args) => h.audit.push(args);
  h.limits = () => ({ remaining: null });
  h.env = { DEMO_ADMIN_PIN: 'fixture-only-admin' };
  const token = 'fixture-only-session';
  db.prepare('INSERT INTO sessions VALUES(?,?)').run(digest(token + '\0' + h.env.DEMO_ADMIN_PIN), Date.now() + 60000);
  const route = new Function('digest2', 'reply2', 'return async function(path,data,now){' + auth + routes + '}')(async value => digest(value), (status, body) => ({ status, body }));
  h.request = (path, data = {}, authenticated = true) => route.call(h, path, { token: authenticated ? token : 'invalid', ...data }, Date.now());
  h.inspect = () => h.request('/api/admin/key-replacement-inspect', { keyHash: HASH });
  h.remove = expected => h.request('/api/admin/delete-key', { keyId: HASH, ...(expected === undefined ? {} : { replacementExpected: expected }) });
  h.addKey = ({ used = false, created = 123, minutes = null, expires = null, linked = used } = {}) => {
    db.prepare('INSERT INTO keys VALUES(?,?)').run(HASH, Number(used));
    if (created !== null) db.prepare('INSERT INTO key_details VALUES(?,?,?)').run(HASH, 'PRIVATE_FIXTURE_KEY', created);
    if (minutes !== null) db.prepare('INSERT INTO key_lifetimes VALUES(?,?)').run(HASH, minutes);
    if (linked) {
      db.prepare('INSERT INTO key_bindings VALUES(?,?)').run(ACTIVATION, HASH);
      db.prepare('INSERT INTO access_users VALUES(?,?,0)').run(USER, ACTIVATION);
      db.prepare('INSERT INTO activations VALUES(?)').run(ACTIVATION);
      if (expires !== null) db.prepare('INSERT INTO activation_expiry VALUES(?,?)').run(ACTIVATION, expires);
    }
  };
  return h;
}

for (const root of roots) {
  test(`${root}: inspection is authenticated, read-only, exact-hash and does not return keys`, async t => {
    const h = replacementFixture(root); t.after(() => h.db.close()); h.addKey();
    assert.equal((await h.request('/api/admin/key-replacement-inspect', { keyHash: HASH }, false)).status, 401);
    assert.equal((await h.request('/api/admin/key-replacement-inspect', { keyHash: 'not-a-hash' })).status, 400);
    const result = await h.inspect();
    assert.equal(result.status, 200); assert.equal(result.body.sourceKind, 'owner');
    assert.equal(result.body.keyHash, HASH); assert.equal(result.body.protocol, PROTOCOL);
    assert.equal(JSON.stringify(result).includes('PRIVATE_FIXTURE_KEY'), false);
    assert.equal(h.writes.length, 0); assert.equal(h.audit.length, 0);
    assert.deepEqual((await h.request('/api/admin/key-replacement-inspect', { keyHash: 'f'.repeat(64) })).body, { protocol: PROTOCOL, found: false });
  });

  test(`${root}: guarded permanent deletion revokes the exact browser and reports protocol proof`, async t => {
    const h = replacementFixture(root); t.after(() => h.db.close()); h.addKey({ used: true });
    const before = (await h.inspect()).body;
    assert.equal(before.userId, USER); assert.equal(before.linkedActivations, 1); assert.equal(before.revoked, false);
    const reordered = Object.fromEntries(Object.entries(before).reverse());
    const deleted = await h.remove(reordered);
    assert.deepEqual(deleted.body, { deleted: true, replacementProtocol: PROTOCOL, keyHash: HASH });
    const after = (await h.inspect()).body;
    assert.equal(after.deleted, true); assert.equal(after.revoked, true); assert.equal(after.used, true);
    assert.equal(after.sourceKind, 'legacy'); assert.equal(after.linkedActivations, 1);
    assert.equal(h.db.prepare('SELECT COUNT(*) n FROM key_details').get().n, 0);
    assert.equal(h.audit.length, 1);
  });

  test(`${root}: unused timed keys preserve duration; active timed keys and unknown entitlements are blocked`, async t => {
    for (const [options, expectedStatus] of [
      [{ minutes: 60 }, 200],
      [{ used: true, minutes: 60, expires: Date.now() + 3600000 }, 409],
      [{ used: true, minutes: 60 }, 409],
      [{ used: true, linked: false }, 409],
      [{ created: 0 }, 409]
    ]) {
      const h = replacementFixture(root); t.after(() => h.db.close()); h.addKey(options);
      const inspected = await h.inspect();
      if (inspected.status === 409) { assert.equal(expectedStatus, 409); continue; }
      const result = await h.remove(inspected.body);
      assert.equal(result.status, expectedStatus);
      if (expectedStatus === 200) assert.equal((await h.inspect()).body.durationMinutes, 60);
      else assert.equal(h.db.prepare('SELECT COUNT(*) n FROM deleted_keys').get().n, 0);
    }
  });

  test(`${root}: partner and migration provenance cannot masquerade as owner-generated access`, async t => {
    for (const [sql, sourceKind] of [
      ["INSERT INTO partner_keys VALUES(?,'hub','reseller')", 'partner'],
      ['INSERT INTO migration_imports VALUES(?,NULL)', 'migration'],
      ["INSERT INTO migration_claims VALUES('unbound-owner',?)", 'migration']
    ]) {
      const h = replacementFixture(root); t.after(() => h.db.close()); h.addKey(); h.db.prepare(sql).run(HASH);
      const inspection = (await h.inspect()).body;
      assert.equal(inspection.sourceKind, sourceKind);
      assert.equal((await h.remove(inspection)).status, 409);
      assert.equal(h.db.prepare('SELECT COUNT(*) n FROM deleted_keys').get().n, 0);
    }
  });

  test(`${root}: changes at the deletion transaction boundary reject without partial deletion`, async t => {
    for (const mutation of [
      h => h.db.exec('UPDATE access_users SET banned=1'),
      h => h.db.exec('UPDATE migration_settings SET enabled=1'),
      h => h.db.prepare('INSERT INTO revoked_activations VALUES(?,1)').run(ACTIVATION),
      h => h.db.prepare('INSERT INTO activation_expiry VALUES(?,?)').run(ACTIVATION, Date.now() + 10000),
      h => h.db.prepare('INSERT INTO deleted_keys VALUES(?,1)').run(HASH)
    ]) {
      const h = replacementFixture(root); t.after(() => h.db.close()); h.addKey({ used: true });
      const before = (await h.inspect()).body;
      h.beforeTransaction = () => mutation(h);
      assert.equal((await h.remove(before)).status, 409);
      assert.equal(h.db.prepare('SELECT COUNT(*) n FROM key_details').get().n, 1);
      assert.equal(h.audit.length, 0);
    }
  });

  test(`${root}: malformed expected snapshots cannot bypass guard; normal admin deletion retains its behavior`, async t => {
    const h = replacementFixture(root); t.after(() => h.db.close()); h.addKey();
    const before = (await h.inspect()).body;
    for (const expected of [null, {}, { ...before, sourceKind: 'legacy' }, { ...before, extra: true }, { ...before, durationMinutes: 10 }]) {
      assert.equal((await h.remove(expected)).status, 409);
      assert.equal(h.db.prepare('SELECT COUNT(*) n FROM deleted_keys').get().n, 0);
    }
    assert.deepEqual((await h.remove()).body, { deleted: true });
  });

  test(`${root}: a source at its generation limit rejects before deleting the customer's existing key`, async t => {
    const h = replacementFixture(root); t.after(() => h.db.close()); h.addKey({ used: true });
    const snapshot = (await h.inspect()).body;
    h.limits = () => ({ remaining: 0 });
    assert.equal((await h.remove(snapshot)).status, 409);
    assert.equal(h.db.prepare('SELECT COUNT(*) n FROM deleted_keys').get().n, 0);
    assert.equal(h.db.prepare('SELECT COUNT(*) n FROM key_details').get().n, 1);
  });
}
