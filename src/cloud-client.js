import {createClient} from '@supabase/supabase-js';
import model from './report-model.cjs';
const {stationKey,stationStatus,activeReports,pruneQueue,relevantReport}=model;
const $=id=>document.getElementById(id);
const state={client:null,user:null,isAdmin:false,reports:[],queue:[],channel:null,flushing:false,started:false,layer:null,rejections:new Map()};
const queueKey='rahyar.sharedReportQueue.v1';
function message(text){$('cloud-status').textContent=text;}
function saveQueue(){localStorage.setItem(queueKey,JSON.stringify(state.queue));}
function notify(){document.dispatchEvent(new CustomEvent('rahyar:reports'));renderReports();}
function setAdmin(value){state.isAdmin=value;window.dispatchEvent(new Event('rahyar:account-role'));}
function sessionLabel(){
 const user=state.user,meta=user?.user_metadata||{};
 $('cloud-account').textContent=user?'Signed in · '+(user.email||'Account'):'Signed out';
 $('cloud-signout').hidden=!user;$('cloud-auth').hidden=!!user&&!reauthenticate;
 profile.hidden=!user;
 if(user){
  profile.querySelector('.profile-role').textContent=state.isAdmin?'Administrator':'';
  profileName.value=meta.display_name||'';
  profilePhone.value=meta.contact_phone||'';
  profileEmail.textContent=user.email||'';
  showAvatar(meta.profile_photo);
 }
 document.body.classList.toggle('rahyar-account-signed-in',!!user);
 window.dispatchEvent(new CustomEvent('rahyar:account-state',{detail:{signedIn:!!user}}));
}

async function fetchReports(){
 if(!state.user||!state.client||reauthenticate||!navigator.onLine)return;
 let q=state.client.from('rahyar_road_reports').select('*').gt('expires_at',new Date().toISOString()).order('observed_at',{ascending:false}).limit(500);
 const context=window.rahyarReportContext?.()||{};
 if(context.bounds){const b=context.bounds;q=q.gte('latitude',b.south).lte('latitude',b.north).gte('longitude',b.west).lte('longitude',b.east);}
 const {data,error}=await q;
 if(error){reportsInterrupted=true;message('Shared reports unavailable. Cached observations expire normally; retrying.');return;}
 state.reports=data;message(data.length===500?'Showing 500 most recent reports in this area. Narrow the map for more.':'Shared reports connected · '+state.queue.length+' queued');notify();
}
async function connectReports(){
 if(!window.rahyarMapFirst)try{
  const pending=JSON.parse(localStorage.getItem('seelane.betaEmailRedirect')||'null');
  if(state.user&&pending?.expires>Date.now()&&state.user.email?.toLowerCase()===pending.email.toLowerCase()){
   location.replace('/beta.html');return;
  }
 }catch{}
 if(state.user){
  const user=state.user,phone=user.user_metadata?.contact_phone;
  if(typeof phone==='string'&&/^\+[1-9][0-9]{7,14}$/.test(phone)){
   await state.client.from('rahyar_trip_contacts').upsert({user_id:user.id,phone});
  }else if(user.user_metadata?.contact_phone===undefined){
   const {data}=await state.client.from('rahyar_trip_contacts').select('phone').eq('user_id',user.id).maybeSingle();
   if(state.user?.id===user.id&&data?.phone&&!profilePhone.value)profilePhone.value=data.phone;
  }
  const {data:admin,error}=await state.client.rpc('rahyar_claim_admin');
  if(state.user?.id!==user.id)return;
  if(error)reportsInterrupted=true;
  if(!error){setAdmin(admin===true);profile.querySelector('.profile-role').textContent=admin===true?'Administrator':'Driver account';}
 }
 document.dispatchEvent(new CustomEvent('rahyar:auth'));
 if(state.channel){await state.client.removeChannel(state.channel);state.channel=null;}
 if(!state.user){
  state.reports=[];
  if($('cloud-status').textContent.trim()==='Connecting…')message('');
  notify();return;
 }
 state.channel=state.client.channel('rahyar-road-reports').on('postgres_changes',{event:'*',schema:'public',table:'rahyar_road_reports'},()=>fetchReports()).subscribe(status=>{
  if(status==='SUBSCRIBED')fetchReports();
  else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')message('Live updates interrupted; checking every 30 seconds.');
 });
 const language=localStorage.getItem('rahyar.uiLanguage')||'en';
 await state.client.from('rahyar_profiles').upsert({user_id:state.user.id,language:['en','fr','fa','hi','es','de'].includes(language)?language:'en'},{onConflict:'user_id'});
 await fetchReports();await flush();
}
async function flush(){
 if(state.flushing||!state.user||!state.client||reauthenticate||!navigator.onLine)return;
 state.flushing=true;
 try{
  const pending=pruneQueue(state.queue,state.user.id);
  const other=state.queue.filter(r=>r.owner!==state.user.id);
  state.queue=[...other,...pending];saveQueue();
  for(const row of [...pending]){
   const {error}=await state.client.from('rahyar_road_reports').insert(row.payload);
   if(error){
    if(['22023','42501','23514','23503','23502'].includes(error.code)){
     state.queue=state.queue.filter(r=>r!==row);state.rejections.set(row.payload.client_id,error.message);saveQueue();message('Report rejected: '+error.message);continue;
    }
    message('Report queued for retry: '+(error.code==='P0001'?'Submission limit reached.': 'Connection unavailable.'));break;
   }
   state.queue=state.queue.filter(r=>r!==row);saveQueue();message('Report shared with other drivers.');
  }
  await fetchReports();
 }finally{state.flushing=false;}
}
async function submit(payload){
 if(!state.user){$('cloud-panel').open=true;$('cloud-email').focus();throw Error('Sign in before sharing. Navigation works without an account.');}
 if(!Number.isFinite(payload.latitude)||!Number.isFinite(payload.longitude)||!Number.isFinite(payload.accuracy_m)||payload.accuracy_m>100)throw Error('A precise GPS fix is required.');
 if(state.queue.filter(r=>r.owner===state.user.id).length>=40)throw Error('Offline queue is full. Reconnect before submitting more reports.');
 const row={owner:state.user.id,payload:{...payload,client_id:crypto.randomUUID(),observed_at:new Date().toISOString()}};
 state.queue.push(row);
 try{saveQueue();}catch{state.queue.pop();throw Error('Storage unavailable. Report was not queued.');}
 message(navigator.onLine?'Sharing report…':'Saved offline; will share after reconnection.');await flush();
 if(state.rejections.has(row.payload.client_id)){const error=state.rejections.get(row.payload.client_id);state.rejections.delete(row.payload.client_id);throw Error(error);}
 return {queued:state.queue.some(r=>r.payload.client_id===row.payload.client_id)};
}
function currentReports(){return activeReports(state.reports);}
function relevantRows(){
 const c=window.rahyarReportContext?.()||{};
 return currentReports().filter(r=>relevantReport(r,c));
}
function reportLabel(r){return ({police:'Police',closed:'Road Closed',construction:'Construction',weigh:'Weigh Station'})[r.category];}
function renderReports(){
 const box=$('shared-report-list');if(!box)return;
 box.replaceChildren();
 const rows=relevantRows().slice(0,60);
 if(!rows.length){const p=document.createElement('p');p.textContent=state.user?'No fresh relevant reports. Station status remains Unknown.':'Sign in to view reports from other drivers.';box.append(p);}
 for(const r of rows){
  const item=document.createElement('li'),text=document.createElement('span'),flag=document.createElement('button');
  text.textContent=reportLabel(r)+(r.status?' · '+r.status+' (driver observation, not official)':'')+' · Driver '+r.user_id.slice(0,8)+' · '+new Date(r.observed_at).toLocaleTimeString()+' · expires '+new Date(r.expires_at).toLocaleTimeString();
  flag.type='button';flag.className='secondary';flag.textContent='Flag incorrect';flag.onclick=async()=>{const {error}=await state.client.from('rahyar_report_flags').insert({report_id:r.id,reason:'incorrect'});message(error?'Could not flag report (or already flagged).':'Flag recorded for moderator review.');};
  item.append(text,flag);box.append(item);
 }
 window.rahyarRenderReportMarkers?.(rows);
}
let sessionRevision=0, sessionChanges=Promise.resolve(), recovery, retryAdmission=false, reportsInterrupted=false, reauthenticate=false, signInPending=false;
const admissionKey='rahyar.admittedAccount.v1',localAccountKey=admissionKey+'.profile',signedOutKey=admissionKey+'.signedOut';
function signedOutOnDevice(){
 try{return localStorage.getItem(signedOutKey)==='true';}catch{return false;}
}
function setSignedOutOnDevice(value){
 try{if(value)localStorage.setItem(signedOutKey,'true');else localStorage.removeItem(signedOutKey);}catch{}
}
function admittedAccount(){
 try{return localStorage.getItem(admissionKey);}catch{return null;}
}
function rememberAdmission(id,user){
 try{
  if(id){
   localStorage.setItem(admissionKey,id);
   if(user)localStorage.setItem(localAccountKey,JSON.stringify({id,email:user.email}));
  }else{
   localStorage.removeItem(admissionKey);
   localStorage.removeItem(localAccountKey);
  }
 }catch{}
}
function restoreLocalAccount(){
 if(!window.rahyarMapFirst||!admittedAccount()||state.user||signedOutOnDevice())return;
 try{
  const user=JSON.parse(localStorage.getItem(localAccountKey)||'null');
  if(user?.id!==admittedAccount())return;
  state.user=user;
  retryAdmission=true;reportsInterrupted=true;
  sessionLabel();
 }catch{}
}
function queueSession(session,event){
 const revision=++sessionRevision;
 sessionChanges=sessionChanges.catch(()=>{}).then(()=>applySession(session,event,revision));
 return sessionChanges;
}
async function applySession(session,event,revision){
 if(revision!==sessionRevision)return;
 const user=session?.user&&!session.user.is_anonymous?session.user:null;
 if(!user&&event!=='EXPLICIT_SIGN_OUT'&&state.user&&admittedAccount()===state.user.id){
  // A missing cloud session can require fresh credentials; retain device-local travel state.
  reauthenticate=true;
  sessionLabel();
  message('Reconnect your account to use online services. Your saved trip is still available.');
  return;
 }
 const changed=(state.user?.id||null)!==(user?.id||null);
 const awaitingAdmission=retryAdmission||reauthenticate;
 if(changed&&state.user){
  state.user=null;setAdmin(false);sessionLabel();
 }
 if(window.rahyarMapFirst&&user&&(changed||retryAdmission||reauthenticate)){
  let denied=false;
  try{
   const response=await fetch('/.netlify/functions/seelane-access',{
    method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
    body:'{}',signal:AbortSignal.timeout(10000)
   });
   const access=await response.json();
   if(revision!==sessionRevision)return;
   denied=response.status===403||(response.ok&&access.allowed===false);
   if(!response.ok||access.allowed!==true)throw Error(access.error||'Account access unavailable.');
   retryAdmission=false;
   rememberAdmission(user.id,user);
  }catch(error){
   if(revision!==sessionRevision)return;
   retryAdmission=!denied;
   if(denied){
    rememberAdmission(null);reauthenticate=false;
    if(state.user){state.user=null;setAdmin(false);sessionLabel();}
    message(error.message);return;
   }
   message('Account connection interrupted. Retrying automatically.');
   if(admittedAccount()!==user.id)return;
  }
 }
 if(revision!==sessionRevision)return;
 if(!user){retryAdmission=false;rememberAdmission(null);}
 const recovered=awaitingAdmission&&!!user&&!retryAdmission;
 if(recovered||!user)reauthenticate=false;
 state.user=user;
 if(changed||recovered||event==='USER_UPDATED'||event==='INITIAL_SESSION'||event==='EXPLICIT_SIGN_OUT')sessionLabel();
 if(changed||recovered||event==='INITIAL_SESSION')void reconnectReports();
}
async function reconnectReports(){
 if(!navigator.onLine){reportsInterrupted=true;return;}
 reportsInterrupted=false;
 try{await connectReports();}
 catch{reportsInterrupted=true;}
}
async function accountFetch(input,options){
 const response=await fetch(input,options);
 const url=new URL(input instanceof Request?input.url:input);
 if(url.pathname.endsWith('/auth/v1/token')&&url.searchParams.get('grant_type')==='refresh_token'&&
  (response.status===408||response.status===429||response.status>=500)){
  // The auth SDK retains the saved session on retryable transport failures.
  throw new TypeError('Account refresh temporarily unavailable');
 }
 return response;
}
function recoverAccount(){
 if(recovery||signInPending||!state.started||!navigator.onLine)return recovery;
 recovery=(async()=>{
  if(!state.client){
   const response=await fetch('/api/config',{signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('Backend configuration unavailable');
   const config=await response.json();
   state.client=createClient(config.url,config.publishableKey,{global:{fetch:accountFetch},auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
   state.client.auth.onAuthStateChange((event,session)=>{
    if(event!=='INITIAL_SESSION'&&!signedOutOnDevice()&&!(event==='SIGNED_IN'&&signInPending))setTimeout(()=>queueSession(session,event).catch(()=>message('Account connection interrupted. Retrying automatically.')),0);
   });
  }
  if(signedOutOnDevice()){
   await state.client.auth.signOut({scope:'local'}).catch(()=>{});
   return;
  }
  const revision=sessionRevision;
  const {data,error}=await state.client.auth.getSession();
  if(error)throw error;
  if(revision===sessionRevision)await queueSession(data.session,'RECOVERY');
  if(state.user&&!reauthenticate){
   window.dispatchEvent(new Event('rahyar:account-reconnected'));
   if(reportsInterrupted)void reconnectReports();
  }
 })().catch(()=>message('Account connection interrupted. Retrying automatically.')).finally(()=>{recovery=null;});
 return recovery;
}
function init(){
 if(state.started)return;
 state.started=true;
 try{state.queue=JSON.parse(localStorage.getItem(queueKey)||'[]');}catch{}
 if(!Array.isArray(state.queue))state.queue=[];
 restoreLocalAccount();
 return recoverAccount();
}
const profile=document.createElement('form');
profile.id='rahyar-profile';profile.hidden=true;
profile.innerHTML='<div class="profile-heading"><span class="profile-avatar" role="img" aria-label="Profile photo">●</span><div><strong>Your profile</strong><div class="profile-email"></div><div class="profile-role"></div></div></div><label>Display name <input name="displayName" maxlength="60" autocomplete="name"></label><label>Phone (optional) <input name="phone" type="tel" maxlength="18" autocomplete="tel" placeholder="+1"></label><label>Profile photo <input name="photo" type="file" accept="image/*"></label><button class="primary" type="submit">Save profile</button><p role="status"></p>';
$('cloud-account').after(profile);
const profileName=profile.elements.displayName,profilePhone=profile.elements.phone,profilePhoto=profile.elements.photo;
const profileAvatar=profile.querySelector('.profile-avatar'),profileEmail=profile.querySelector('.profile-email');
function showAvatar(value){
 profileAvatar.replaceChildren();
 if(typeof value!=='string'||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,18000}$/.test(value)){
  profileAvatar.textContent=(state.user?.user_metadata?.display_name||state.user?.email||'•').slice(0,1).toUpperCase();return;
 }
 const img=document.createElement('img');img.alt='';img.src=value;profileAvatar.append(img);
}
async function prepareAvatar(file){
 if(file.size>12*1024*1024)throw Error('Choose a photo smaller than 12 MB.');
 const address=URL.createObjectURL(file);
 try{
  const img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('This image could not be opened.'));img.src=address;});
  const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;
  const size=Math.min(img.naturalWidth,img.naturalHeight),ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,96,96);
  ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,96,96);
  return canvas.toDataURL('image/jpeg',.72);
 }finally{URL.revokeObjectURL(address);}
}
profile.onsubmit=async event=>{
 event.preventDefault();
 if(!state.client||!state.user)return;
 const button=profile.querySelector('button'),status=profile.querySelector('[role=status]');
 const phone=profilePhone.value.trim();
 if(phone&&!/^\+[1-9][0-9]{7,14}$/.test(phone)){status.textContent='Enter a phone number in international format, e.g. +1…';return;}
 button.disabled=true;
 try{
  const data={display_name:profileName.value.trim(),contact_phone:phone||null};
  if(profilePhoto.files[0])data.profile_photo=await prepareAvatar(profilePhoto.files[0]);
  const {data:updated,error}=await state.client.auth.updateUser({data});
  if(error)throw error;
  state.user=updated.user||state.user;profilePhoto.value='';sessionLabel();
  status.textContent='Profile saved.';
 }catch(error){status.textContent=error.message||'Profile could not be saved.';}
 finally{button.disabled=false;}
};
const authForm=$('cloud-auth'),emailField=$('cloud-email'),passwordField=$('cloud-password');
if(window.rahyarMapFirst){
 const notice=$('cloud-status').previousElementSibling;
 notice.textContent=notice.textContent.replace('navigation still works signed out.','sign in to use navigation and saved addresses.');
}
const passwordLabel=passwordField.closest('label');
const authActions=document.createElement('div');authActions.id='cloud-auth-actions';
const [signIn,signUp]=authForm.querySelectorAll('button[type="submit"]');
const passwordMode=document.createElement('button');passwordMode.type='button';passwordMode.className='secondary';
const emailLink=document.createElement('button');emailLink.type='submit';emailLink.className='primary';emailLink.value='email-link';emailLink.textContent='Email me a sign-in link';
authActions.append(signIn,signUp);authForm.append(emailLink,authActions,passwordMode);
function showPasswordMode(enabled){
 passwordLabel.hidden=!enabled;passwordField.disabled=!enabled;
 authActions.hidden=!enabled;emailLink.hidden=enabled;
 passwordMode.textContent=enabled?'Use an email link':'Use a password';
}
passwordMode.onclick=()=>showPasswordMode(passwordField.disabled);
showPasswordMode(true);
const callbackParams=new URLSearchParams(location.hash.slice(1));
const callbackError=callbackParams.get('error_description')||new URLSearchParams(location.search).get('error_description');
if(callbackError)message('Email sign-in failed. Request a new link or use your password.');
if(callbackParams.has('access_token')||new URLSearchParams(location.search).has('code'))setSignedOutOnDevice(false);
authForm.onsubmit=async event=>{
 event.preventDefault();
 if(signInPending)return;
 if(!navigator.onLine){message('Internet is unavailable. Sign in when connected.');return;}
 const connecting=recovery||(!state.client?recoverAccount():null);
 const email=emailField.value.trim(),password=passwordField.value;
 const redirect=location.origin+'/';
 const action=event.submitter?.value||(passwordField.disabled?'email-link':'signin');
 signInPending=true;
 for(const button of [signIn,signUp,emailLink])button.disabled=true;
 try{
  await connecting;
  if(!state.client){message('Account service is reconnecting. Try again shortly.');return;}
  if(action==='email-link'){
   const {error}=await state.client.auth.signInWithOtp({email,options:{shouldCreateUser:true,emailRedirectTo:redirect}});
   message(error?error.message:'Check your email and open the latest sign-in link on this device.');return;
  }
  const signup=action==='signup';
  const {data,error}=signup?await state.client.auth.signUp({email,password,options:{emailRedirectTo:redirect}}):await state.client.auth.signInWithPassword({email,password});
  if(error){message(error.message);return;}
  passwordField.value='';
  if(!data.session){message('Confirm your email, then return to Rahyar and sign in.');return;}
  setSignedOutOnDevice(false);
  message(window.rahyarMapFirst?'Opening your account…':'Signed in.');
  await queueSession(data.session,'SIGNED_IN');
 }catch{message('Could not reach the account service. Try signing in again.');}
 finally{
  signInPending=false;
  for(const button of [signIn,signUp,emailLink])button.disabled=false;
 }
};
$('cloud-signout').onclick=async()=>{
 setSignedOutOnDevice(true);
 if(state.client)await state.client.auth.signOut({scope:'local'}).catch(()=>{});
 await queueSession(null,'EXPLICIT_SIGN_OUT');
 state.reports=[];profilePhoto.value='';message('Signed out.');notify();
};
window.addEventListener('storage',event=>{
 if((event.key===admissionKey&&event.newValue===null)||(event.key===signedOutKey&&event.newValue==='true'))void queueSession(null,'EXPLICIT_SIGN_OUT');
});
$('shared-retry').onclick=async()=>{await flush();await fetchReports();};
window.addEventListener('offline',()=>{reportsInterrupted=true;if(state.user)message('Offline. Your account and saved data remain available on this device.');});
window.addEventListener('online',()=>void recoverAccount());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void recoverAccount();});
setInterval(()=>{
 if(!state.started||document.hidden||!navigator.onLine)return;
 if(!state.client||!state.user||retryAdmission||reauthenticate||reportsInterrupted)void recoverAccount();
 if(state.user&&!reauthenticate){void flush();notify();}
},30000);
window.RahyarCloud={init,submit,refresh:fetchReports,stationKey,stationStatus:(station,heading)=>stationStatus(state.reports,stationKey(station),heading),get user(){return state.user;},get isAdmin(){return state.isAdmin;},get reports(){return currentReports();},get queueLength(){return state.queue.length;},client:()=>state.client};
if(!document.body.classList.contains('notice-required'))init();
else new MutationObserver((_,observer)=>{if(!document.body.classList.contains('notice-required')){observer.disconnect();init();}}).observe(document.body,{attributes:true,attributeFilter:['class']});
