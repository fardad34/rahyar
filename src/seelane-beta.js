import {createClient} from '@supabase/supabase-js';

const $=id=>document.getElementById(id);
const message=text=>{$('status').textContent=text;};
let client;
const access='/.netlify/functions/seelane-access';
const callback=new URLSearchParams(location.hash.slice(1));
const emailCallback=callback.has('access_token');
const recoveryCallback=callback.get('type')==='recovery';
async function initialize(){
 const config=await fetch('/.netlify/functions/config',{cache:'no-store'}).then(response=>response.json());
 if(!config.url||!config.publishableKey)throw Error('Sign-in service unavailable.');
 client=createClient(config.url,config.publishableKey);
 const {data}=await client.auth.getSession();
 if(data.session){
  $('beta-email').value=data.session.user.email||'';
  if(recoveryCallback){
   $('beta-form').hidden=true;
   $('beta-recovery').hidden=false;
   message('Choose a new password for your Rahyar account.');
   return;
  }
  let pending;
  try{
   pending=JSON.parse(localStorage.getItem('seelane.betaEmailRedirect')||'null');
   localStorage.removeItem('seelane.betaEmailRedirect');
  }catch{}
  if(emailCallback||(pending?.expires>Date.now()&&pending.email.toLowerCase()===data.session.user.email?.toLowerCase())){
   try{await openMap(data.session);return;}catch(error){message(error.message);}
  }
  if(!$('status').textContent)message('Signed in. Open the map with your existing account.');
  await Promise.all([manage('list',{},true),manageDiagnostics()]);
 }else if(recoveryCallback||callback.has('error')){
  message('This email link expired or has already been used. Request a new link.');
 }
}
async function manage(action,params={},quiet=false){
 const {data,error}=await client.rpc('seelane_beta_manage',{action,...params});
 if(error){if(!quiet)message(error.message);return;}
 $('beta-management').hidden=false;
 if(action==='issue'){
  const file=new Blob(['SeeLane private tester invitations\n\n'+data.map((row,index)=>(index+1)+'. '+row.code).join('\n')+'\n'],{type:'text/plain'});
  const url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;link.download='seelane-private-invitations.txt';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
  await manage('list');return;
 }
 const list=$('beta-list');list.replaceChildren();
 for(const row of data){
  const item=document.createElement('li');
  item.textContent='…'+row.label+' · '+(row.revoked?'revoked':row.used?'activated':'available')+' ';
  if(!row.revoked){
   const revoke=document.createElement('button');revoke.textContent='Revoke';
   revoke.onclick=()=>manage('revoke',{invite_id:row.id}).catch(error=>message(error.message));item.append(revoke);
  }
  list.append(item);
 }
}
async function manageDiagnostics(invite_id){
 const {data,error}=await client.rpc('rahyar_manage_trip_diagnostics',invite_id?{action:'revoke',invite_id}:{action:'list'});
 if(error){if(invite_id)message(error.message);return;}
 $('beta-diagnostics').hidden=false;
 const list=$('beta-diagnostics-list');list.replaceChildren();
 for(const row of data){
  const item=document.createElement('li');
  item.textContent='…'+row.label+' · '+(row.revoked?'revoked':row.used?'activated':'available')+' ';
  if(!row.revoked){
   const revoke=document.createElement('button');revoke.textContent='Revoke';
   revoke.onclick=()=>manageDiagnostics(row.id).catch(error=>message(error.message));
   item.append(revoke);
  }
  list.append(item);
 }
}
$('beta-issue').onclick=()=>manage('issue',{amount:Number($('beta-count').value)}).catch(error=>message(error.message));
$('beta-form').onsubmit=async event=>{
 event.preventDefault();
 if(!client){message('Sign-in service unavailable.');return;}
 try{
  if(event.submitter?.value==='email'){
   const email=$('beta-email').value.trim();
   try{localStorage.setItem('seelane.betaEmailRedirect',JSON.stringify({email,expires:Date.now()+1800000}));}catch{}
   const {error}=await client.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin,shouldCreateUser:false}});
   if(error)throw error;
   message('Open the sign-in link from your email in this browser.');return;
  }
  const email=$('beta-email').value.trim();
  const password=$('beta-password').value;
  let {data}=await client.auth.getSession();
  if(password&&data.session?.user.email?.toLowerCase()!==email.toLowerCase()){
   const result=await client.auth.signInWithPassword({email,password});
   if(result.error?.code==='invalid_credentials'){
    message('Email or password is incorrect. Use the same Rahyar email as on your other device, or tap Send sign-in link.');return;
   }
   if(result.error)throw result.error;
   data=result.data;
   $('beta-password').value='';
  }
  if(!data.session||data.session.user.email?.toLowerCase()!==email.toLowerCase()){
   message('Enter your Rahyar password or use the sign-in link.');return;
  }
  const code=$('beta-code').value.trim();
  if(/^[0-9a-f]{32}$/i.test(code)){
   const state=await fetch(access,{cache:'no-store'}).then(response=>response.json());
   if(state.enabled===false){
    const enrollment=await client.rpc('rahyar_enroll_trip_diagnostics',{code});
    if(enrollment.data===true){$('beta-code').value='';location.replace('/');return;}
   }
  }
  await openMap(data.session,code);
 }catch(error){message(error.message);}
};
async function openMap(session,code=''){
 const response=await fetch(access,{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({code})});
 const output=await response.json();
 if(!output.allowed)throw Error(output.error||'Activation unsuccessful.');
 $('beta-code').value='';
 location.replace('/');
}
$('beta-recovery').onsubmit=async event=>{
 event.preventDefault();
 const submit=event.submitter;
 if(submit)submit.disabled=true;
 try{
  const {error}=await client.auth.updateUser({password:$('beta-new-password').value});
  if(error)throw error;
  $('beta-new-password').value='';
  $('beta-recovery').hidden=true;
  $('beta-form').hidden=false;
  message('Password saved.');
  const {data}=await client.auth.getSession();
  if(data.session)await openMap(data.session);
 }catch(error){message(error.message);}
 finally{if(submit)submit.disabled=false;}
};
initialize().catch(error=>message(error.message));
