'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const handler=require('../api/seelane-access');

test('verified administrator can enter on another device while an ordinary tester remains restricted',async()=>{
 const originalFetch=global.fetch;
 const names=['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'];
 const originalEnv=names.map(name=>process.env[name]);
 process.env.SUPABASE_URL='https://test.example';
 process.env.SUPABASE_PUBLISHABLE_KEY='test-key';
 let isAdmin=true;
 const calls=[];
 global.fetch=async(url,options)=>{
  calls.push([new URL(url).pathname,options.headers.Authorization]);
  return {ok:true,json:async()=>url.endsWith('/rahyar_claim_admin')&&isAdmin};
 };
 const invoke=async body=>{
  const res={headers:{},setHeader(key,value){this.headers[key]=value;},
   status(code){this.code=code;return this;},json(value){this.body=value;}};
  await handler({method:'POST',headers:{authorization:'Bearer test-token'},body:JSON.stringify(body)},res);
  return res;
 };
 try{
  const admin=await invoke({});
  assert.equal(admin.code,200);
  assert.equal(admin.body.allowed,true);
  assert.equal(admin.headers['Set-Cookie'],undefined);
  assert.deepEqual(calls.map(([url,authorization])=>[url.split('/').at(-1),authorization]),
   [['seelane_beta_enter','Bearer test-token'],['rahyar_claim_admin','Bearer test-token']]);
  isAdmin=false;
  assert.equal((await invoke({})).code,403);
  calls.length=0;
  assert.equal((await invoke({code:'1'.repeat(32)})).code,403);
  assert.equal(calls.length,1);
 }finally{
  global.fetch=originalFetch;
  names.forEach((name,i)=>{if(originalEnv[i]===undefined)delete process.env[name];else process.env[name]=originalEnv[i];});
 }
});
