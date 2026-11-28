import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {replacementFixture} from './key-replacement.test.mjs';
const oldHash='a'.repeat(64),hash=s=>createHash('sha256').update(s).digest('hex');
for(const root of ['3377christmas','3377speedincreese','accesshub-android-site']){
 test(root+': customer swap is atomic, authenticated and repeatable without extra keys',async t=>{
  const h=replacementFixture(root);t.after(()=>h.db.close());h.addKey({used:true});const expected=(await h.inspect()).body;
  const body={keyHash:oldHash,requestId:crypto.randomUUID(),expected};
  assert.equal((await h.request('/api/admin/customer-key-swap',body,false)).status,401);
  const [a,b]=await Promise.all([h.request('/api/admin/customer-key-swap',body),h.request('/api/admin/customer-key-swap',body)]);
  assert.equal(a.status,200);assert.deepEqual(a,b);assert.match(a.body.newKey,/^SWAP-[A-F0-9]{24}$/);
  assert.equal(h.db.prepare('SELECT COUNT(*) n FROM keys').get().n,2);
  assert.equal(h.db.prepare('SELECT COUNT(*) n FROM revoked_activations').get().n,1);
  assert.equal(h.db.prepare('SELECT COUNT(*) n FROM deleted_keys WHERE hash=?').get(oldHash).n,1);
  assert.equal(h.db.prepare('SELECT used FROM keys WHERE hash=?').get(hash(a.body.newKey)).used,0);
  assert.equal((await h.request('/api/admin/customer-key-swap',{...body,requestId:crypto.randomUUID()})).status,409);
  assert.equal((await h.request('/api/admin/customer-key-swap',{...body,keyHash:'c'.repeat(64)})).status,409);
 });
 test(root+': failed save or changed ownership leaves the old key usable and creates no replacement',async t=>{
  for(const fail of ['audit','ban','limit']){
   const h=replacementFixture(root);t.after(()=>h.db.close());h.addKey({used:true});const expected=(await h.inspect()).body;
   if(fail==='audit')h.ownerAudit=()=>{throw Error('write failed');};
   if(fail==='ban')h.beforeTransaction=()=>h.db.exec('UPDATE access_users SET banned=1');
   if(fail==='limit')h.limits=()=>({remaining:0});
   const run=()=>h.request('/api/admin/customer-key-swap',{requestId:crypto.randomUUID(),keyHash:oldHash,expected});
   if(fail==='audit')await assert.rejects(run());else assert.equal((await run()).status,409);
   assert.equal(h.db.prepare('SELECT COUNT(*) n FROM keys').get().n,1);
   assert.equal(h.db.prepare('SELECT COUNT(*) n FROM deleted_keys').get().n,0);
   assert.equal(h.db.prepare('SELECT COUNT(*) n FROM customer_key_swaps').get().n,0);
  }
 });
 test(root+': duration is preserved and deleted keys cannot be used as swap proof',async t=>{
  const h=replacementFixture(root);t.after(()=>h.db.close());h.addKey({minutes:60});const expected=(await h.inspect()).body;
  const result=await h.request('/api/admin/customer-key-swap',{requestId:crypto.randomUUID(),keyHash:oldHash,expected});
  assert.equal(result.status,200);assert.equal(h.db.prepare('SELECT minutes FROM key_lifetimes WHERE hash=?').get(hash(result.body.newKey)).minutes,60);
  assert.equal((await h.request('/api/admin/customer-key-swap',{requestId:crypto.randomUUID(),keyHash:oldHash,expected:(await h.inspect()).body})).status,409);
 });
}
