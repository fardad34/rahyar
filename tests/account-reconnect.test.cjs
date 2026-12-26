'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync('src/cloud-client.js','utf8');
const sessionSource=source.slice(source.indexOf('let sessionRevision='),source.indexOf('const profile='));

test('temporary admission failure retries, while a confirmed sign-out clears access',async()=>{
 const storage=new Map();
 let available=false;
 const user={id:'driver'};
 const session={user,access_token:'fixture'};
 const state={user:null,started:true,client:{auth:{getSession:async()=>({data:{session}})}}};
 const context={
  state,URL,Request,AbortSignal,Event,navigator:{onLine:true},
  window:{rahyarMapFirst:true,dispatchEvent(){}},
  localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  fetch:async()=>({ok:available,status:available?200:503,json:async()=>({allowed:available})}),
  setAdmin(){},sessionLabel(){},connectReports:async()=>{},message(){}
 };
 vm.createContext(context);
 vm.runInContext(sessionSource,context);
 await context.queueSession(session,'SIGNED_IN');
 assert.equal(state.user,null);
 available=true;
 await context.recoverAccount();
 assert.equal(state.user,user);
 state.client.auth.getSession=async()=>({data:{session:null},error:new Error('Temporary network error')});
 await context.recoverAccount();
 assert.equal(state.user,user);
 await context.queueSession(null,'SIGNED_OUT');
 assert.equal(state.user,user);
 // A new app page can open its previously approved local account with no connection.
 state.user=null;
 context.navigator.onLine=false;
 context.restoreLocalAccount();
 assert.equal(state.user.id,user.id);
 await context.queueSession(null,'EXPLICIT_SIGN_OUT');
 assert.equal(state.user,null);
 assert.equal(storage.size,0);
});

test('only temporary token refresh HTTP failures are handled as transport errors',async()=>{
 let status=503;
 const context={URL,Request,fetch:async()=>({status})};
 vm.createContext(context);
 vm.runInContext(sessionSource,context);
 const endpoint='https://example.test/auth/v1/token?grant_type=refresh_token';
 await assert.rejects(context.accountFetch(endpoint),/temporarily unavailable/);
 status=429;
 await assert.rejects(context.accountFetch(endpoint),/temporarily unavailable/);
 status=400;
 assert.equal((await context.accountFetch(endpoint)).status,400);
 status=503;
 assert.equal((await context.accountFetch('https://example.test/rest/v1/reports')).status,503);
});
