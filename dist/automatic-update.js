'use strict';
(() => {
 const release=document.querySelector('meta[name="rahyar-release"]')?.content;
 if(!release||!('serviceWorker' in navigator))return;
 let pending=false,checking=false;
 function apply(){
  if(!pending||document.hidden||!navigator.onLine||window.rahyarTripInProgress?.()||watch!==null||coords.length>1||routeBusy||
     document.querySelector('dialog[open],#nav-search-panel:not([hidden])')||document.activeElement?.matches('input,textarea,select,[contenteditable=true]'))return;
  pending=false;
  location.reload();
 }
 async function check(){
  if(checking||pending||document.hidden||!navigator.onLine){apply();return;}
  checking=true;
  try{
   const response=await fetch('/index.html?release-check='+Date.now(),{cache:'no-store'});
   if(!response.ok)return;
   const page=new DOMParser().parseFromString(await response.text(),'text/html');
   const next=page.querySelector('meta[name="rahyar-release"]')?.content;
   if(next&&next!==release){
    pending=true;
    const registration=await navigator.serviceWorker.getRegistration();
    await registration?.update().catch(()=>{});
    apply();
   }
  }catch{}finally{checking=false;}
 }
 window.rahyarCheckForUpdate=check;
 window.addEventListener('pageshow',check);
 window.addEventListener('online',check);
 document.addEventListener('visibilitychange',check);
 setInterval(check,60000);
 setInterval(apply,3000);
 void check();
})();
