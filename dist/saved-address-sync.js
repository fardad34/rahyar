'use strict';

const RahyarAddressSync = (() => {
  const legacyKey = 'rahyar.savedPlaces';
  const claimKey = legacyKey + '.importOwner';
  const claimOwner=()=>{try{return localStorage.getItem(claimKey);}catch{return null;}};
  let current = null, render, renderStatus;
  const read = (key,fallback) => {
    try {return JSON.parse(localStorage.getItem(key)) ?? fallback;}
    catch {return fallback;}
  };
  const owner = () => {
    const user = window.RahyarCloud?.user;
    return user && !user.is_anonymous ? user.id : null;
  };
  const publish = state => {
    if(current===state)render(state.items);
  };
  const persist = (state,items,pending,imported=state.imported) => {
    localStorage.setItem(state.key,JSON.stringify({items,pending,imported}));
    Object.assign(state,{items,pending,imported});
  };
  const validItems = items => Array.isArray(items) ? items.filter(item =>
    typeof item?.label==='string' && typeof item.place?.name==='string' &&
    item.place.coord?.length===2 && Array.isArray(item.place.coord) && item.place.coord.every(Number.isFinite)) : [];
  async function legacyId(item) {
    const identity=JSON.stringify([item.label.trim().toLowerCase(),String(item.place.providerAddress||item.place.addressLabel||item.place.name).trim().toLowerCase(),item.place.coord.map(value=>value.toFixed(5)),item.phone||'']);
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
    const hex=Array.from(new Uint8Array(hash).slice(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }
  async function importLegacy(state) {
    if(state.imported)return;
    const claimed=claimOwner();
    if(claimed&&claimed!==state.owner){
      persist(state,state.items,state.pending,true);
      return;
    }
    const legacy=validItems(read(legacyKey,[]));
    if(!legacy.length){persist(state,state.items,state.pending,true);return;}
    localStorage.setItem(claimKey,state.owner);
    const entries=await Promise.all(legacy.map(async item=>({...item,id:await legacyId(item)})));
    if(current!==state||owner()!==state.owner)return;
    const items=new Map(state.items.map(item=>[item.id,item]));
    const pending={...state.pending};
    for(const item of entries){
      if(items.has(item.id)||pending[item.id])continue;
      items.set(item.id,item);
      pending[item.id]={address:item,importOnly:true};
    }
    persist(state,[...items.values()],pending,true);
    publish(state);
  }
  async function sync() {
    const state=current;
    const client=window.RahyarCloud?.client();
    if(!state?.owner)return;
    if(!navigator.onLine){renderStatus('offline');return;}
    if(!client){renderStatus('retry');return;}
    if(state.busy){state.again=true;return;}
    state.busy=true;
    state.again=false;
    if(!state.loaded)renderStatus('loading');
    const active=()=>current===state&&owner()===state.owner;
    try {
      await importLegacy(state);
      if(!active())return;
      const sent={...state.pending};
      for(const importOnly of [true,false]){
        const batch=Object.entries(sent).filter(([,value])=>value.importOnly===importOnly);
        for(let i=0;i<batch.length;i+=100){
          if(!active())return;
          const rows=batch.slice(i,i+100).map(([id,{address}])=>({user_id:state.owner,id,address}));
          const {error}=await client.from('rahyar_saved_addresses').upsert(rows,{onConflict:'user_id,id',ignoreDuplicates:importOnly});
          if(error)throw error;
        }
      }
      const merged=new Map();
      let after;
      for(;;){
        if(!active())return;
        let request=client.from('rahyar_saved_addresses').select('id,address').eq('user_id',state.owner).order('id').limit(500);
        if(after)request=request.gt('id',after);
        const {data,error}=await request;
        if(error)throw error;
        for(const row of data)if(validItems([row.address]).length)merged.set(row.id,{...row.address,id:row.id});
        if(data.length<500)break;
        after=data.at(-1).id;
      }
      if(!active())return;
      const pending={...state.pending};
      for(const [id,value] of Object.entries(pending)){
        if(sent[id]===value){delete pending[id];continue;}
        if(value.address)merged.set(id,value.address);
        else merged.delete(id);
      }
      persist(state,[...merged.values()],pending);
      state.loaded=true;
      renderStatus('ready');
      if(JSON.stringify(state.lastPublished)!==JSON.stringify(state.items)){
        state.lastPublished=state.items;
        publish(state);
      }
    }catch {
      if(active())renderStatus('retry');
      if(active()&&Object.keys(state.pending).length){
        const status=document.getElementById('saved-places-status');
        if(status)status.textContent='Saved locally. Account sync will retry.';
      }
    }finally{
      state.busy=false;
      if(active()&&state.again)void sync();
    }
  }
  function switchAccount() {
    const user=owner();
    if(current?.owner===user){void sync();return;}
    const key=user?legacyKey+'.account.'+user:claimOwner()?legacyKey+'.guest':legacyKey;
    const cached=user?read(key,{}):{};
    const items=user?validItems(cached.items):validItems(read(key,[]));
    current={owner:user,key,items,pending:cached.pending||{},imported:cached.imported===true,lastPublished:items};
    publish(current);
    renderStatus(user?'loading':'guest');
    void sync();
  }
  return {
    init(onChange,onStatus){
      render=onChange;
      renderStatus=onStatus;
      switchAccount();
      window.addEventListener('rahyar:account-state',switchAccount);
      window.addEventListener('online',switchAccount);
      window.addEventListener('rahyar:account-reconnected',switchAccount);
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)switchAccount();});
      setInterval(()=>{if(!document.hidden)void sync();},15000);
    },
    refresh:sync,
    save(items){
      const state=current;
      if(!state.owner){
        localStorage.setItem(state.key,JSON.stringify(items));
        state.items=items;publish(state);return;
      }
      const before=new Map(state.items.map(item=>[item.id,item]));
      const pending={...state.pending};
      const next=items.map(item=>item.id?item:{...item,id:crypto.randomUUID()});
      for(const item of next){
        if(before.get(item.id)!==item)pending[item.id]={address:item,importOnly:false};
        before.delete(item.id);
      }
      for(const id of before.keys())pending[id]={address:null,importOnly:false};
      persist(state,next,pending);
      state.lastPublished=next;
      publish(state);
      void sync();
    }
  };
})();
