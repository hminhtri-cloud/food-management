const {test}=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const core=()=>import(pathToFileURL(path.resolve(__dirname,'../src/admin-web/core.mjs')));

test('Admin web: escape untrusted text and reject unsafe media URLs',async()=>{
  const {escape,safeUrl,slug,dishTypes}=await core();
  assert.equal(escape('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  for(const value of ['javascript:alert(1)','data:text/html,test','//evil.test/a','http://example.com/a','/uploads/../../secret'])assert.equal(safeUrl(value),'');
  assert.equal(safeUrl('/uploads/example.webp'),'/uploads/example.webp');
  assert.equal(safeUrl('https://example.com/image.png'),'https://example.com/image.png');
  assert.equal(slug('Đậu hũ sốt cà chua'),'dau-hu-sot-ca-chua');
  assert.equal(dishTypes.SNACK,'Ăn nhẹ / khai vị');assert.equal(dishTypes.DRINK,'Đồ uống');
});
test('Admin web: static shell has CSP, no cache, self-hosted assets and no API bypass',async()=>{
  const app=express();app.use('/admin',require('../src/modules/admin/webRoutes'));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  try{
    const response=await fetch(base+'/admin/'),html=await response.text();
    assert.equal(response.status,200);assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.ok(!response.headers.get('content-security-policy').includes('unsafe-inline'));
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.match(html,/lang="vi"/);assert.match(html,/type="module"/);
    for(const file of ['app.mjs','core.mjs','admin.css','mark.svg']){
      const asset=await fetch(`${base}/admin/assets/${file}`);assert.equal(asset.status,200);
      assert.equal(asset.headers.get('x-content-type-options'),'nosniff');
    }
    assert.equal((await fetch(base+'/admin/missing')).status,404);
    assert.equal((await fetch(base+'/api/admin/users')).status,404);
  }finally{await new Promise(r=>server.close(r));}
});
test('Admin web: credentials stay out of persistent browser storage and logout revokes token',async()=>{
  const {createApi}=await core();const calls=[];
  const api=createApi(async(url,options)=>{
    calls.push({url,options});
    return Response.json(url.endsWith('/login')?{user:{id:1,role:'ADMIN'},accessToken:'a',refreshToken:'r'}:{message:'OK'});
  });
  await api.login('admin@example.invalid','secret');
  await api.request('/admin/users');
  assert.equal(calls[1].options.headers.Authorization,'Bearer a');
  assert.equal(calls[1].options.credentials,'omit');
  assert.equal(calls[1].options.cache,'no-store');
  await api.logout();
  assert.equal(JSON.parse(calls[2].options.body).refreshToken,'r');
  assert.equal(calls[2].options.headers.Authorization,undefined);
  await api.request('/admin/users');
  assert.equal(calls[3].options.headers.Authorization,undefined);
});
test('Admin web: concurrent 401 responses share one refresh, then retry with new access token',async()=>{
  const {createApi}=await core();let refreshes=0;
  const api=createApi(async(url,options)=>{
    if(url.endsWith('/login'))return Response.json({user:{role:'ADMIN'},accessToken:'expired',refreshToken:'r'});
    if(url.endsWith('/refresh')){refreshes++;await new Promise(r=>setTimeout(r,20));return Response.json({accessToken:'new'});}
    return options.headers.Authorization==='Bearer new'?Response.json({users:[]}):Response.json({message:'Hết hạn'},{status:401});
  });
  await api.login('admin','password');
  await Promise.all([api.request('/admin/users'),api.request('/admin/recipes')]);
  assert.equal(refreshes,1);
});
test('Admin web: network errors are explained and mutations never auto-retried',async()=>{
  const {createApi}=await core();let calls=0;
  const api=createApi(async()=>{calls++;throw new TypeError('Failed to fetch');});
  await assert.rejects(api.request('/admin/regions',{method:'POST',body:'{}'}),/Không kết nối được máy chủ/);
  assert.equal(calls,1);
});
test('Admin web: old in-flight request cannot return another session’s data',async()=>{
  const {createApi}=await core();let resolve;
  const api=createApi(()=>new Promise(r=>{resolve=r;}));
  const request=api.request('/admin/users');api.clear();resolve(Response.json({users:['private']}));
  await assert.rejects(request,/Phiên đã thay đổi/);
});
