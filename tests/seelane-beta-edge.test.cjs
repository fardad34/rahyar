'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {default:gate}=require('../netlify/edge-functions/seelane-beta.ts');

test('public map shell loads while protected routing requires a valid installation',async()=>{
 let decision={enabled:false,allowed:false};
 let forwarded;
 const original=global.fetch;
 global.fetch=async(url,options)=>{
  assert.equal(url.pathname,'/.netlify/functions/seelane-access');
  forwarded=options.headers.cookie;
  return Response.json(decision);
 };
 const context={next:async()=>new Response('map')};
 try{
  const root='https://preview.example/';
  let result=await gate(new Request(root),context);
  assert.equal(await result.text(),'map');
  decision={enabled:true,allowed:false};
  result=await gate(new Request(root),context);
  assert.equal(result.status,200);
  assert.equal(await result.text(),'map');
  assert.equal((await gate(new Request(root+'api/route'),context)).status,403);
  decision.allowed=true;
  result=await gate(new Request(root+'api/route',{headers:{cookie:'__Host-seelane=proof'}}),context);
  assert.equal(forwarded,'__Host-seelane=proof');
  assert.equal(result.headers.get('x-seelane-beta'),'active');
  assert.equal(result.headers.get('cache-control'),'private, no-store');
 }finally{global.fetch=original;}
});
