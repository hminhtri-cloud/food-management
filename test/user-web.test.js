const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=import('../src/user-web/core.mjs');
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
test('User Web: all untrusted HTML is escaped',async()=>{
  const {esc}=await core;assert.equal(esc('<img src=x onerror="bad">&\''),'&lt;img src=x onerror=&quot;bad&quot;&gt;&amp;&#39;');
});
test('User Web: source/image URLs reject active content and credential-bearing hosts',async()=>{
  const {safeUrl}=await core;
  for(const value of ['javascript:alert(1)','data:text/html,bad','//evil.test','https://a:b@evil.test','http://evil.test'])assert.equal(safeUrl(value),'');
  assert.equal(safeUrl('/uploads/abc-123'),'/uploads/abc-123');assert.equal(safeUrl('https://example.org/a'),'https://example.org/a');
});
test('User Web: expiry arithmetic crosses leap days without UTC drift',async()=>{
  const {addDays}=await core;assert.equal(addDays('2028-02-28',1),'2028-02-29');assert.equal(addDays('2026-12-31',1),'2027-01-01');assert.equal(addDays('2026-12-14',-2),'2026-12-12');
});
test('User Web: API uses same-origin USER auth, never sends cookies',async()=>{
  const {createApi}=await core;const calls=[];
  const api=createApi(async(path,o)=>{calls.push([path,o]);return json(path.endsWith('/login')?{user:{id:1,role:'USER'},accessToken:'access-test',refreshToken:'refresh-test'}:{ok:true});});
  await api.login('user@example.invalid','not-a-real-password');await api.request('/fridge');
  assert.equal(calls[0][0],'/api/auth/login');assert.equal(calls[1][1].headers.Authorization,'Bearer access-test');assert.equal(calls[1][1].credentials,'omit');
});
test('User Web: concurrent expired GETs share one token refresh',async()=>{
  const {createApi}=await core;let refreshes=0;
  const api=createApi(async(path,o)=>{
    if(path.endsWith('/login'))return json({user:{role:'USER'},accessToken:'old',refreshToken:'refresh'});
    if(path.endsWith('/refresh')){refreshes++;await new Promise(r=>setImmediate(r));return json({accessToken:'new'});}
    return o.headers.Authorization==='Bearer new'?json({ok:true}):json({message:'expired'},401);
  });
  await api.login('demo','demo');await Promise.all([api.request('/fridge'),api.request('/units')]);assert.equal(refreshes,1);
});
test('User Web: ADMIN response is not accepted as a USER session',async()=>{
  const {createApi}=await core;const api=createApi(async()=>json({user:{role:'ADMIN'},accessToken:'unused'}));
  await assert.rejects(api.login('admin','demo'),e=>e.status===403);
});
test('User Web: ambiguous writes reuse the exact body and idempotency key',async()=>{
  const {intent}=await core;const send=intent('/cooking-sessions'),calls=[];
  const api={request:async(path,o)=>{calls.push(o);if(calls.length===1)throw Object.assign(Error('network'),{status:0});return {ok:true};}};
  await assert.rejects(send(api,{recipeId:1,allowMissing:true}));
  assert.throws(()=>send(api,{recipeId:2,allowMissing:true}),/chưa rõ kết quả/);
  await send(api,{recipeId:1,allowMissing:true});
  assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key']);assert.equal(calls[0].body,calls[1].body);
});
test('User Web: definite validation failures allow correcting the draft',async()=>{
  const {intent}=await core;const send=intent('/ai/import');let n=0;
  const api={request:async()=>{if(!n++)throw Object.assign(Error('validation'),{status:400});return {ok:true};}};
  await assert.rejects(send(api,{items:[]}));assert.deepEqual(await send(api,{items:[{ingredientId:1,quantity:2}]}),{ok:true});
});
test('User Web: pagination retrieves all pages instead of truncating a week',async()=>{
  const {allPages}=await core;const calls=[];
  const rows=await allPages({request:async path=>{calls.push(path);return{plans:[calls.length],pagination:{totalPages:3}};}},'/meal-plans?from=2026-12-14','plans');
  assert.deepEqual(rows,[1,2,3]);assert.match(calls[2],/page=3&limit=100/);
});
