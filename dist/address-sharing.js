'use strict';

const RahyarAddressSharing = (() => {
  const prefix='#addresses=';
  let selection=new Set();
  let previousOwner;
  const key=item=>item.id||JSON.stringify([item.label,item.place.coord]);
  function itemButton(label, action){
    const control=document.createElement('button');
    control.type='button';control.className='secondary';control.textContent=label;control.onclick=action;
    return control;
  }
  function dialog(title){
    const panel=document.createElement('dialog');
    panel.className='nav-feature-dialog';
    const heading=document.createElement('h2');heading.textContent=title;
    panel.append(heading);
    panel.addEventListener('close',()=>panel.remove(),{once:true});
    document.body.append(panel);
    return panel;
  }
  function encode(items){
    const rows=items.map(item=>[item.label.slice(0,120),savedAddressLabel(item.place).slice(0,300),item.place.coord]);
    const links=[];
    let batch=[];
    const make=values=>new URL('.',location.href).href+prefix+encodeURIComponent(JSON.stringify(values));
    for(const row of rows){
      if(batch.length&&make([...batch,row]).length>6000){links.push(make(batch));batch=[];}
      batch.push(row);
    }
    if(batch.length)links.push(make(batch));
    return links;
  }
  function decode(hash){
    if(!hash.startsWith(prefix)||hash.length>6200)return [];
    try{
      const rows=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));
      if(!Array.isArray(rows))return [];
      return rows.flatMap(row=>{
        if(!Array.isArray(row)||row.length!==3)return [];
        const [label,address,coord]=row;
        if(typeof label!=='string'||!label.trim()||label.length>120||typeof address!=='string'||!address.trim()||address.length>300||
           !Array.isArray(coord)||coord.length!==2||!coord.every(Number.isFinite)||Math.abs(coord[0])>180||Math.abs(coord[1])>90)return [];
        return [{label:label.trim(),place:{name:address.trim(),addressLabel:address.trim(),coord}}];
      });
    }catch{return [];}
  }
  function selected(){
    return savedPlaces.filter(item=>selection.has(key(item)));
  }
  function share(){
    const items=selected();
    if(!items.length)return;
    const links=encode(items);
    const text=links.join('\n');
    async function copy(){
      const panel=dialog('Share addresses');
      const value=document.createElement('textarea');value.readOnly=true;value.value=text;value.setAttribute('aria-label','Rahyar address links');
      const status=document.createElement('p');status.setAttribute('role','status');
      panel.append(value,itemButton('Copy link'+(links.length>1?'s':''),async()=>{
        try{await navigator.clipboard.writeText(text);status.textContent='Copied.';}
        catch{value.focus();value.select();status.textContent='Copy the selected text.';}
      }),itemButton('Close',()=>panel.close()),status);
      panel.showModal();
    }
    if(navigator.share){
      const data=links.length===1?{title:'Shared Rahyar addresses',url:links[0]}:{title:'Shared Rahyar addresses',text};
      navigator.share(data).catch(error=>{if(error.name!=='AbortError')void copy();});
    }else void copy();
  }
  function removeSelected(){
    const items=selected();
    if(!items.length)return;
    const count=items.length;
    const prompt=count===1?'Delete “'+items[0].label+'” from saved addresses?':'Delete '+count+' selected addresses?';
    if(!window.confirm(prompt))return;
    const status=$('delete-saved-addresses-status');
    if(!writeSavedPlaces(savedPlaces.filter(item=>!selection.has(key(item))),status))return;
    status.textContent=count===1?'Address deleted.':count+' addresses deleted.';
  }
  function refreshActions(){
    const items=selected();
    selection=new Set(items.map(key));
    const count=items.length;
    $('share-saved-addresses').disabled=!count;
    $('delete-saved-addresses').disabled=!count;
    $('share-address-google').hidden=count!==1;
  }
  function setup(){
    const bar=document.createElement('div');bar.className='saved-address-share-bar';
    const send=itemButton('Share selected',share);send.id='share-saved-addresses';
    const remove=itemButton('Delete selected',removeSelected);remove.id='delete-saved-addresses';
    const status=document.createElement('p');status.id='delete-saved-addresses-status';
    status.setAttribute('role','status');
    const google=itemButton('Open in Google Maps',()=>{
      const [item]=selected();if(!item)return;
      const [longitude,latitude]=item.place.coord;
      const url=new URL('https://www.google.com/maps/search/');
      url.searchParams.set('api','1');url.searchParams.set('query',latitude+','+longitude);
      window.open(url.href,'_blank','noopener');
    });
    google.id='share-address-google';
    bar.append(send,remove,google);
    $('save-place-list').before(bar,status);
    window.addEventListener('rahyar:account-state',checkIncoming);
    window.addEventListener('hashchange',checkIncoming);
    refreshActions();
  }
  let incoming;
  function checkIncoming(){
    if(!location.hash.startsWith(prefix)||!window.RahyarCloud?.user||incoming?.open)return;
    const items=decode(location.hash);
    if(!items.length)return;
    const owner=window.RahyarCloud.user.id;
    incoming=dialog('Shared addresses');
    const panel=incoming;
    const checks=items.map(item=>{
      const label=document.createElement('label');label.className='saved-address-import-row';
      const check=document.createElement('input');check.type='checkbox';check.checked=true;
      label.append(check,document.createTextNode(item.label+' · '+savedAddressLabel(item.place)));
      panel.append(label);
      return check;
    });
    const status=document.createElement('p');status.setAttribute('role','status');
    function finish(){
      history.replaceState(history.state,'',location.pathname+location.search);
      panel.close();
    }
    panel.append(itemButton('Save selected',()=>{
      if(window.RahyarCloud?.user?.id!==owner){panel.close();return;}
      const next=[...savedPlaces];let inserted=0;
      for(const [i,item] of items.entries()){
        if(!checks[i].checked)continue;
        if(next.some(old=>old.label.toLowerCase()===item.label.toLowerCase()&&old.place.coord.join(',')===item.place.coord.join(',')))continue;
        const used=new Set(next.map(old=>old.label.toLowerCase()));
        let label=item.label;
        for(let suffix=2;used.has(label.toLowerCase())||['home','work'].includes(label.toLowerCase());suffix++)label=item.label+' ('+suffix+')';
        next.push({...item,label});inserted++;
      }
      if(!checks.some(check=>check.checked)){status.textContent='Select at least one address.';return;}
      if(inserted&&!writeSavedPlaces(next,status))return;
      finish();
      openSavePlace(null);
    }),itemButton('Cancel',finish),status);
    panel.showModal();
  }
  function row(item,button){
    const wrapper=document.createElement('div');wrapper.className='saved-address-share-row';
    const check=document.createElement('input');check.type='checkbox';check.checked=selection.has(key(item));
    check.setAttribute('aria-label','Select '+item.label);
    check.onchange=()=>{
      $('delete-saved-addresses-status').textContent='';
      if(check.checked)selection.add(key(item));else selection.delete(key(item));
      refreshActions();
    };
    wrapper.append(check,button);
    return wrapper;
  }
  function account(owner){
    if(owner!==previousOwner){selection=new Set();previousOwner=owner;$('delete-saved-addresses-status').textContent='';}
  }
  return {setup,row,account,refreshActions};
})();
