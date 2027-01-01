'use strict';
const {randomBytes}=require('node:crypto');

module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY;
 if(!base||!key)return res.status(503).json({error:'Account service unavailable'});
 const method=req.method;
 if(!['GET','POST'].includes(method))return res.status(405).json({error:'Method unavailable'});
 try{
  const activating=method==='POST';
  const token=req.headers.authorization;
  if(activating&&!/^Bearer [\w.-]+$/i.test(token||''))return res.status(401).json({error:'Sign in with a verified email first.'});
  const cookieProof=(req.headers.cookie||'').match(/(?:^|;\s*)__Host-seelane=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
  let code='';
  if(activating){
   code=String(JSON.parse(req.body||'{}').code||'').trim().toLowerCase();
   if(code&&!/^[a-f0-9]{32}$/.test(code))return res.status(400).json({error:'Check the invitation code.'});
  }
  const requestAccess=async proof=>{
   const upstream=await fetch(base+'/rest/v1/rpc/seelane_beta_'+(activating?'enter':'check'),{
    method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(activating?{Authorization:token}:{})},
    body:JSON.stringify(activating?{proof,code}:{proof}),signal:AbortSignal.timeout(7000)
   });
   if(!upstream.ok)throw Error('Access verification unavailable');
   return upstream.json();
  };
  if(!activating)return res.status(200).json(await requestAccess(cookieProof));
  if(cookieProof&&await requestAccess(cookieProof)===true)return res.status(200).json({allowed:true});
  const proof=randomBytes(32).toString('hex');
  if(await requestAccess(proof)!==true){
   if(!code){
    // Some verified administrators originally entered through a tester invitation.
    const role=await fetch(base+'/rest/v1/rpc/rahyar_claim_admin',{
     method:'POST',headers:{apikey:key,Authorization:token,'Content-Type':'application/json'},
     body:'{}',signal:AbortSignal.timeout(7000)
    });
    if(role.ok&&await role.json()===true)return res.status(200).json({allowed:true,verifiedAdministrator:true});
    if(role.status===401)return res.status(401).json({error:'Your sign-in expired. Sign in again.'});
    if(!role.ok)throw Error('Administrator verification unavailable');
   }
   return res.status(403).json({error:'This account cannot open the beta here. Tester accounts work on their first activated browser only.'});
  }
  res.setHeader('Set-Cookie','__Host-seelane='+proof+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=315360000');
  return res.status(200).json({allowed:true});
 }catch{return res.status(503).json({error:'Access verification unavailable.'});}
};
