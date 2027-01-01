'use strict';
(() => {
 if(window.rahyarMapFirst)return;
 if(!['.netlify.app','.workers.dev','.preview.chatgpt.site'].some(domain=>location.hostname.endsWith(domain)))return;
 let checking=false;
 async function check(){
  if(checking||document.hidden||!navigator.onLine)return;
  checking=true;
  try{
   const result=await fetch('/.netlify/functions/seelane-access',{cache:'no-store'});
   if(!result.ok)return;
   const access=await result.json();
   if(access.enabled===true&&access.allowed===false)location.replace('/beta.html');
  }catch{}finally{checking=false;}
 }
 check();
 window.addEventListener('online',check);
 document.addEventListener('visibilitychange',check);
 setInterval(check,60000);
})();
