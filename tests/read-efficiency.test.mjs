import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

const roots=['3377christmas','3377speedincreese','accesshub-android-site'];
function fixture(root){
 const source=readFileSync(new URL(`../../${root}/worker.js`,import.meta.url),'utf8');
 const start=source.indexOf('var AccessStore =');
 const constructor=source.slice(source.indexOf('  constructor(',start),source.indexOf('  prune(now)',start));
 const methods=source.slice(source.indexOf('  exactAccessLookup('),source.indexOf('  ownerAudit('));
 const denied=source.slice(source.indexOf('  accessDenied('),source.indexOf('  migrationSettings('));
 const partner=source.slice(source.indexOf('  partnerDenied('),source.indexOf('  async partnerRequest('));
 const init=source.slice(source.indexOf('function initPasskeys('),source.indexOf('__name(initPasskeys'));
 const C=new Function('DurableObject','randomToken','reply2',init+'return class extends DurableObject{'+constructor+methods+denied+partner+'}')(class{constructor(ctx,env){this.ctx=ctx;this.env=env;}},()=>crypto.randomUUID(),(status,body)=>({status,body}));
 const db=new DatabaseSync(':memory:'),queries=[];
 const sql={exec(q,...args){queries.push(q);const stmt=db.prepare(q);const rows=stmt.all(...args);return{toArray:()=>rows,one:()=>rows[0]};}};
 const ctx={storage:{sql,getAlarm:async()=>1,setAlarm:async()=>{},transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}},blockConcurrencyWhile:fn=>fn()};
 const instance=new C(ctx,{});return{source,db,queries,instance,restart:()=>new C(ctx,{})};
}
for(const root of roots){
 test(root+': upgrade preserves legacy owners and avoids ambiguous key links',t=>{
  const f=fixture(root);t.after(()=>f.db.close());
  f.db.exec("DELETE FROM read_optimizations; DROP TRIGGER activation_referral_insert; DROP TRIGGER key_counter_insert; DROP TRIGGER key_counter_update; DROP TRIGGER key_counter_delete; DROP TABLE key_counters;");
  const key='a'.repeat(64),owner='b'.repeat(64),ambiguous='c'.repeat(64),other='d'.repeat(64);
  for(const k of [key,ambiguous,'c'.repeat(12)+'e'.repeat(52)])f.db.prepare('INSERT INTO keys VALUES(?,1)').run(k);
  for(const o of [owner,other])f.db.prepare('INSERT INTO activations VALUES(?)').run(o);
  for(const [o,k] of [[owner,key],[other,ambiguous]])f.db.prepare('INSERT INTO access_users(id,activation_hash,key_ref,created,last_seen) VALUES(?,?,?,1,1)').run(o.slice(0,24),o,k.slice(0,12));
  f.db.prepare("INSERT INTO customer_details VALUES(?,'snapchat','kept.handle',7500,1,1,1)").run(owner);
  const upgraded=f.restart();assert.equal(upgraded.limits().used,3);assert.equal(upgraded.limits().issued,3);
  assert.equal(f.db.prepare('SELECT key_hash FROM key_bindings WHERE activation_hash=?').get(owner).key_hash,key);
  assert.equal(f.db.prepare('SELECT key_hash FROM key_bindings WHERE activation_hash=?').get(other),undefined);
  assert.equal(f.db.prepare('SELECT handle FROM customer_details WHERE owner=?').get(owner).handle,'kept.handle');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM referral_accounts').get().n,2);
 });
 test(root+': migrations run once; capacity counters remain exact through writes and rollback',t=>{
  const f=fixture(root);t.after(()=>f.db.close());
  const insert=f.db.prepare('INSERT INTO keys VALUES(?,?)');for(let i=0;i<1000;i++)insert.run(i.toString(16).padStart(64,'0'),i%2);
  assert.equal(f.instance.limits().used,500);assert.equal(f.instance.limits().issued,1000);
  f.db.exec("UPDATE capacity_lock SET maximum=501 WHERE id=1");assert.equal(f.instance.capacityStatus().remaining,1);
  f.db.prepare('UPDATE keys SET used=1 WHERE hash=?').run('0'.repeat(64));assert.equal(f.instance.capacityStatus().full,true);
  f.db.exec('BEGIN');f.db.prepare('DELETE FROM keys WHERE hash=?').run('0'.repeat(64));f.db.exec('ROLLBACK');assert.equal(f.instance.limits().used,501);
  f.db.prepare('DELETE FROM keys WHERE hash=?').run('0'.repeat(64));assert.equal(f.instance.limits().used,500);
  f.queries.length=0;const restarted=f.restart();assert.equal(restarted.limits().issued,999);
  assert.ok(!f.queries.some(q=>/SELECT u.activation_hash,MIN|COUNT\(\*\).*FROM keys/i.test(q)));
  f.db.prepare('INSERT INTO activations VALUES(?)').run('a'.repeat(64));assert.equal(f.db.prepare('SELECT COUNT(*) n FROM referral_accounts').get().n,1);
 });
 test(root+': exact key lookup and session pruning use indexes, not broad scans',t=>{
  const f=fixture(root);t.after(()=>f.db.close());const key='a'.repeat(64),owner='b'.repeat(64),user=owner.slice(0,24);
  f.db.prepare('INSERT INTO keys VALUES(?,1)').run(key);f.db.prepare('INSERT INTO activations VALUES(?)').run(owner);
  f.db.prepare("INSERT INTO access_users(id,activation_hash,key_ref,created,last_seen) VALUES(?,?,?,1,1)").run(user,owner,key.slice(0,12));
  f.db.prepare('INSERT INTO key_bindings VALUES(?,?)').run(owner,key);
  f.db.prepare("INSERT INTO customer_details VALUES(?,'snapchat','private.handle',0,1,1,1)").run(owner);
  f.queries.length=0;assert.equal(f.instance.exactAccessLookup(key,Date.now()).body.keys[0].id,key);
  assert.equal(f.instance.exactAccessLookup(user,Date.now()).body.users[0].socialHandle,'private.handle');
  const query=f.queries.find(q=>q.includes('FROM keys k'));
  assert.ok(f.db.prepare('EXPLAIN QUERY PLAN '+query).all(key).every(r=>!/^SCAN/.test(r.detail)),JSON.stringify(f.db.prepare('EXPLAIN QUERY PLAN '+query).all(key)));
  assert.match(f.db.prepare('EXPLAIN QUERY PLAN DELETE FROM asset_sessions WHERE expires<=?').all(0).map(x=>x.detail).join(' '),/asset_sessions_expiry/);
  assert.equal(f.instance.accessDenied(owner,Date.now()),null);
  f.db.prepare('INSERT INTO deleted_keys VALUES(?,1)').run(key);assert.equal(f.instance.accessDenied(owner,Date.now()).body.code,'REVOKED');
  f.db.prepare('DELETE FROM deleted_keys WHERE hash=?').run(key);f.db.prepare('INSERT INTO activation_expiry VALUES(?,1)').run(owner);assert.equal(f.instance.accessDenied(owner,Date.now()).body.code,'EXPIRED');
  assert.equal(f.instance.exactAccessLookup('partial',Date.now()).status,400);
 });
}
