(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const audio = byId('road-audio');
  const picker = byId('media-playlist');
  const quickToggle = byId('dashboard-media-toggle');
  const previousTrack=byId('media-previous-track'),nextTrack=byId('media-next-track'),repeatTrack=byId('media-repeat-track');
  let repeatMode=0;
  const statuses = [byId('media-status'), byId('dashboard-media-status')];
  const stations = [
    ['Iran International', 'https://radio.iraninternational.app/iintl_c','https://ott.iranintl.com/images/ii-player-poster.webp'],
    ['Radio Farda', 'https://stream.radiojar.com/cp13r2cpn3quv','https://www.radiofarda.com/content/responsive/rfe/img/webapp/ico-128x128.png'],
    ['Radio Javan TV audio', 'https://rjtvhls.wns.live/hls/stream.m3u8'],
    ['کلاب نبرد اندیشه‌ها', 'https://clubhouse-mini.tail4a3417.ts.net/hls/master.m3u8'],
    ['CHUM 104.5', 'https://playerservices.streamtheworld.com/api/livestream-redirect/CHUMFMAAC_SC'],
    ['Z100 New York', 'https://stream.revma.ihrhls.com/zc1469/hls.m3u8'],
    ['KIIS FM Los Angeles', 'https://stream.revma.ihrhls.com/zc185/hls.m3u8','https://i.iheart.com/v3/re/assets.brands/5e66d16a487bc47c1a6d1669'],
    ['Kral Pop', 'https://ssldyg.radyotvonline.com/smil/smil:kralpop.smil/playlist.m3u8'],
    ['PowerTürk FM', 'https://live.powerapp.com.tr/powerturk/abr/powerturk/128/playlist.m3u8'],
    ['PowerTürk Dans', 'https://listen.powerapp.com.tr/powerturkdans/abr/powerturkdans/128/playlist.m3u8'],
    ['Nogoum FM Mix', 'https://stream.zeno.fm/0ms1g2tgr18uv','https://www.nogoumfm.net/wp-content/uploads/2019/12/logo-nogoum-1.png'],
    ['MBC FM', 'https://radio-mbcfm.mbc.net/radio-mbcfm_1.m3u8','https://assets-new.mbcmood.com/mbc-mood/channel/6adb0cd12bdd7.png'],
  ].map(([name, url, logo], index) => ({id: 'radio-' + index, name, url, logo}));
  const radio = {id: 'radio', name: 'Radio', entries: stations};

  let playlists = [{id: 'music', name: 'Music', entries: []}];
  let selectedId = 'music';
  let database, libraryKey='playlists', libraryRevision=0;
  let mediaOwner, preferenceCache={}, preferenceSync=false;
  const mediaDialogs=new Set();
  let selectedMedia;
  let fileUrl;
  let playAttempt = 0;
  let playbackTimer;
  let starting = false;
  let saveAttempt = 0;
  let playbackWanted = false, playbackRevision = 0, navigationSpeechHolds = 0, navigationResumePending = false;

  function updateAudioSession(active) {
    const session = window.navigator?.audioSession;
    try {
      if (session) {
        if (active && session.type !== 'playback') session.type = 'playback';
        else if (!active && session.type === 'playback') session.type = 'ambient';
      }
    } catch {}
  }

  function updateMediaSession() {
    const session = window.navigator?.mediaSession;
    if (!session || !selectedMedia) return;
    try {
      session.playbackState = audio.paused ? 'paused' : 'playing';
    } catch {}
  }

  function status(text) {
    for (const element of statuses) element.textContent = text;
  }

  function adjacentTrack(offset){
    if(!selectedMedia?.entry.file)return null;
    const tracks=selectedMedia.list.entries.filter(entry=>entry.file);
    return tracks[tracks.findIndex(entry=>entry.id===selectedMedia.entry.id)+offset]||null;
  }

  function refreshControls() {
    if(repeatTrack){
      repeatTrack.hidden=!selectedMedia?.entry.file;
      repeatTrack.textContent=repeatMode===1?'↻¹':'↻';
      const label=['Repeat off','Repeat this track','Repeat playlist'][repeatMode];
      repeatTrack.title=label;repeatTrack.setAttribute('aria-label',label);
      repeatTrack.setAttribute('aria-pressed',String(repeatMode!==0));
    }
    for(const [control,offset] of [[previousTrack,-1],[nextTrack,1]]){
      if(!control)continue;
      control.hidden=!selectedMedia?.entry.file;
      control.disabled=!adjacentTrack(offset);
    }
    const playing = starting || !audio.paused || ((navigationSpeechHolds > 0 || navigationResumePending) && playbackWanted);
    const action = playing ? 'Pause' : 'Play';
    quickToggle.disabled = !selectedMedia;
    quickToggle.firstElementChild.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">'+(playing?'<path d="M6 4h4v16H6zm8 0h4v16h-4z"/>':'<path d="m7 3 15 9-15 9z"/>')+'</svg>';
    byId('dashboard-media-action').textContent = action;
    quickToggle.setAttribute('aria-label', selectedMedia ? action + ' ' + selectedMedia.entry.name : 'Play');
    refreshDashboardPlayer(playing);
    for (const button of document.querySelectorAll('[data-media-id]')) {
      const active = playing && selectedMedia?.entry.id === button.dataset.mediaId;
      button.textContent = (active ? 'Pause · ' : 'Play · ') + button.dataset.mediaName;
      button.setAttribute('aria-pressed', String(active));
    }
  }

  window.rahyarStopRoadMedia=()=>{stopYoutube();pausePlayback();};
  function pausePlayback() {
    playbackWanted = false; navigationResumePending=false; ++playbackRevision;
    ++playAttempt;
    clearTimeout(playbackTimer);
    starting = false;
    audio.pause();
    updateAudioSession(false);
    updateMediaSession();
    refreshControls();
  }

  function clearMedia() {
    pausePlayback();
    audio.onerror = null;
    audio.removeAttribute('src');
    audio.load();
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    fileUrl = undefined;
    selectedMedia = undefined;
    const session = window.navigator?.mediaSession;
    if (session) {
      session.metadata = null;
      session.playbackState = 'none';
      setMediaActions(false);
    }
    status('');
    refreshControls();
  }

  function resumePlayback() {
    if (!selectedMedia) return;
    playbackWanted = true;
    updateAudioSession(true);
    const {entry} = selectedMedia;
    const attempt = ++playAttempt;
    starting = true;
    refreshControls();
    status('Loading · ' + entry.name);
    const unavailable = () => {
      if (attempt !== playAttempt) return;
      pausePlayback();
      status('Could not play ' + entry.name + '. Tap Play to retry.');
    };
    audio.onerror = unavailable;
    playbackTimer = setTimeout(unavailable, 12000);
    audio.play().then(() => {
      if (attempt !== playAttempt) return;
      clearTimeout(playbackTimer);
      starting = false;
      refreshControls();
      status(entry.name);
    }).catch(unavailable);
  }

  function togglePlayback() {
    if (!selectedMedia) return;
    if (starting || !audio.paused || ((navigationSpeechHolds > 0 || navigationResumePending) && playbackWanted)) {
      pausePlayback();
      status('Paused · ' + selectedMedia.entry.name);
    } else {
      resumePlayback();
    }
  }

  function selectMedia(list, entry) {
    stopYoutube();
    if (selectedMedia?.entry.id === entry.id) {
      togglePlayback();
      return;
    }
    clearMedia();
    selectedMedia = {list, entry};
    const session = window.navigator?.mediaSession;
    if (session) {
      if (window.MediaMetadata) session.metadata = new window.MediaMetadata({title:entry.name,artist:'Rahyar',album:list.name});
      setMediaActions(true);
    }
    fileUrl = entry.file ? URL.createObjectURL(entry.file) : undefined;
    audio.src = fileUrl || entry.url;
    resumePlayback();
  }

  // Safari can pause HTML media when speech takes audio focus. Preserve user intent,
  // not just volume, and never restart a replaced/explicitly paused/ended source.
  window.RahyarMedia = {
    wantsAudioPlayback: () => playbackWanted && !!selectedMedia,
    beginNavigationSpeech() {
      const revision=playbackRevision, source=audio.src;
      const resumeWanted=playbackWanted && !!selectedMedia && (starting || !audio.paused || navigationSpeechHolds>0 || navigationResumePending);
      ++navigationSpeechHolds;
      let finished=false;
      return () => {
        if(finished)return;finished=true;
        navigationSpeechHolds=Math.max(0,navigationSpeechHolds-1);
        if(resumeWanted && playbackWanted && revision===playbackRevision && source===audio.src)navigationResumePending=true;
        setTimeout(()=>{
          if(navigationSpeechHolds)return;
          navigationResumePending=false;
          if(!resumeWanted || !playbackWanted || revision!==playbackRevision || source!==audio.src || audio.ended || !audio.paused)return;
          // A single bounded attempt; autoplay denial needs another user gesture.
          resumePlayback();
        },150);
        refreshControls();
      };
    }
  };

  quickToggle.onclick = togglePlayback;
  if(repeatTrack)repeatTrack.onclick=()=>{
    const value=(repeatMode+1)%3;
    try{savePreference('repeatMode',value);}catch{repeatMode=value;status('Could not save the repeat setting.');}
    refreshControls();
  };
  for(const [control,offset] of [[previousTrack,-1],[nextTrack,1]]){
    if(control)control.onclick=()=>{const track=adjacentTrack(offset);if(track)selectMedia(selectedMedia.list,track);};
  }
  audio.onplay = audio.onpause = () => {
    updateMediaSession();
    refreshControls();
  };
  function setMediaActions(active) {
    const mediaSession = window.navigator?.mediaSession;
    const actions = {
      play: resumePlayback,
      pause: pausePlayback,
      stop: pausePlayback,
    };
    for (const [action, handler] of Object.entries(actions)) {
      try {
        mediaSession.setActionHandler(action, active ? () => {if (selectedMedia) handler();} : null);
      } catch {}
    }
  }
  audio.onended = () => {
    if (!selectedMedia) return;
    const {list, entry} = selectedMedia;
    const index = list.entries.findIndex(item => item.id === entry.id);
    let next=list!==radio&&index>=0&&list.entries[index+1];
    if(entry.file&&repeatMode===1)next=entry;
    else if(entry.file&&repeatMode===2&&!next)next=list.entries[0];
    if(next===entry){audio.currentTime=0;resumePlayback();}
    else if(next)selectMedia(list,next);
    else {
      pausePlayback();
      status('Playback ended · ' + entry.name);
    }
  };

  function saveLibrary() {
    const attempt = ++saveAttempt;
    const done = saved => {
      if (attempt === saveAttempt) byId('media-save-status').textContent = saved
        ? 'Saved on this device.'
        : 'Storage is unavailable. Changes are kept for this visit.';
    };
    try {
      const tx = database.transaction('library', 'readwrite');
      tx.objectStore('library').put({playlists, selectedId}, libraryKey);
      tx.oncomplete = () => done(true);
      tx.onabort = tx.onerror = () => done(false);
    } catch {
      done(false);
    }
  }

  function selectedPlaylist() {
    return playlists.find(list => list.id === selectedId) || playlists[0];
  }

  function buildList(list, editable) {
    const entries = document.createElement('ul');
    entries.className = 'media-entries';
    for (const entry of list.entries) {
      const item = document.createElement('li');
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'secondary';
      play.dataset.mediaId = entry.id;
      play.dataset.mediaName = entry.name;
      play.onclick = () => selectMedia(list, entry);
      item.append(play);
      if (editable) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'secondary';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove ' + entry.name);
        remove.onclick = () => {
          if (selectedMedia?.entry.id === entry.id) clearMedia();
          list.entries = list.entries.filter(item => item.id !== entry.id);
          updateLibrary();
        };
        item.append(remove);
      }
      entries.append(item);
    }
    return entries;
  }

  const html=(tag,text,cls)=>{
    const element=document.createElement(tag);
    if(text)element.textContent=text;
    if(cls)element.className=cls;
    return element;
  };
  const control=(label,fn,cls)=>{
    const b=html('button',label,cls||'secondary');b.type='button';b.onclick=fn;return b;
  };
  const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
  const preferenceKeys=['customRadio','podcasts','hiddenStations','youtubeLinks','repeatMode'];
  const customRadio=[],podcasts=[],youtubeLinks=[];
  const hiddenStations=new Set();
  const mediaClaimKey='rahyar.media.importOwner';
  const legacyKey=key=>'rahyar.'+key+'.v1';
  function readLocal(key,fallback) {
    try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}
  }
  function accountKey(owner) {
    return 'rahyar.media.preferences.'+(owner||'guest');
  }
  function applyPreference(key,value) {
    if(key==='repeatMode'){
      repeatMode=[0,1,2].includes(value)?value:0;
      return;
    }
    const list=Array.isArray(value)?value:[];
    if(key==='hiddenStations'){
      hiddenStations.clear();
      for(const item of list)hiddenStations.add(item);
      return;
    }
    const target={customRadio,podcasts,youtubeLinks}[key];
    target.splice(0,target.length,...(key==='youtubeLinks'?list.slice(0,3):list));
  }
  function savePreference(key,value) {
    const next={...preferenceCache,[key]:{value,pending:!!mediaOwner}};
    localStorage.setItem(accountKey(mediaOwner),JSON.stringify(next));
    preferenceCache=next;
    applyPreference(key,value);
    void syncPreferences();
  }
  async function syncPreferences() {
    const owner=mediaOwner, client=window.RahyarCloud?.client?.();
    if(!owner||!client||preferenceSync||!navigator.onLine)return;
    preferenceSync=true;
    let completed=false;
    try{
      const {data,error}=await client.from('rahyar_media_preferences').select('preference,value').eq('user_id',owner);
      if(error||owner!==mediaOwner)return;
      const remote=new Map(data.map(row=>[row.preference,row.value]));
      const next={...preferenceCache}, changes=[];
      for(const key of preferenceKeys){
        const local=next[key];
        if(local?.pending){
          let value=local.value;
          if(local.imported&&remote.has(key)){
            const existing=remote.get(key);
            if(key==='youtubeLinks'&&Array.isArray(existing)&&Array.isArray(value))value=Array.from({length:3},(_,i)=>existing[i]||value[i]||'');
            else if(Array.isArray(existing)&&Array.isArray(value)){
              const entries=new Map();
              for(const item of [...value,...existing])entries.set(item?.url||item?.id||item,item);
              value=[...entries.values()];
            }else value=existing;
          }
          changes.push({key,local,value});
        }else if(remote.has(key)){
          next[key]={value:remote.get(key)};
        }
      }
      if(changes.length){
        const {error:writeError}=await client.from('rahyar_media_preferences').upsert(
          changes.map(({key,value})=>({user_id:owner,preference:key,value})),{onConflict:'user_id,preference'});
        if(writeError||owner!==mediaOwner)return;
      }
      const updated={...preferenceCache};
      for(const key of preferenceKeys)if(!updated[key]?.pending&&next[key])updated[key]=next[key];
      for(const {key,local,value} of changes)if(updated[key]===local)updated[key]={value};
      if(JSON.stringify(updated)!==JSON.stringify(preferenceCache)){
        const redraw=preferenceKeys.some(key=>JSON.stringify(updated[key]?.value)!==JSON.stringify(preferenceCache[key]?.value));
        localStorage.setItem(accountKey(owner),JSON.stringify(updated));
        preferenceCache=updated;
        if(redraw){
          for(const key of preferenceKeys)applyPreference(key,updated[key]?.value);
          renderLibrary();
        }
      }
      completed=true;
    }catch{}finally{
      preferenceSync=false;
      if(owner!==mediaOwner||(completed&&Object.values(preferenceCache).some(entry=>entry.pending)))void syncPreferences();
    }
  }
  const mediaHeading=(name,body)=>{const section=html('section',null,'media-dashboard-section');section.append(html('h3',name),body);return section;};
  let player,artwork,trackTitle,time,clock,previous,play,next,artworkUrl,artworkFile;
  function initDashboardPlayer(){
    if(player)return;
    player=html('div',null,'media-dashboard-player');
    artwork=html('img');artwork.alt='Album cover';artwork.hidden=true;
    trackTitle=html('strong','Choose an audio source');
    time=html('input');time.type='range';time.min='0';time.step='.1';time.setAttribute('aria-label','Playback position');
    time.oninput=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number(time.value);};
    clock=html('small');
    previous=control('⏮',()=>previousTrack?.click());play=control('▶',togglePlayback,'media-play-primary');next=control('⏭',()=>nextTrack?.click());
    previous.setAttribute('aria-label','Previous track');next.setAttribute('aria-label','Next track');
    const transport=html('div',null,'media-transport');transport.append(previous,play,next);
    const playerText=html('div');playerText.append(trackTitle,time,clock,transport);player.append(artwork,playerText);
    for(const event of ['timeupdate','durationchange','emptied'])audio.addEventListener(event,updateTime);
  }
  const toTime=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  function updateTime(){
    const canSeek=Number.isFinite(audio.duration)&&audio.duration>0;
    time.disabled=!canSeek;time.max=String(canSeek?audio.duration:1);time.value=String(canSeek?audio.currentTime:0);
    clock.textContent=canSeek?toTime(audio.currentTime)+' / '+toTime(audio.duration):'';
  }
  async function loadAlbumArt(file){
    const bytes=new Uint8Array(await file.slice(0,1048576).arrayBuffer());
    const str=(from,to)=>String.fromCharCode(...bytes.subarray(from,to));
    if(str(0,3)!=='ID3'||![3,4].includes(bytes[3]))return null;
    const size=(at,sync)=>[0,1,2,3].reduce((n,i)=>n*(sync?128:256)+(bytes[at+i]||0),0);
    const end=Math.min(bytes.length,10+size(6,true));
    for(let at=10;at+10<=end;){
      const count=size(at+4,bytes[3]===4),start=at+10,stop=start+count;
      if(!count||stop>end)break;
      if(str(at,at+4)==='APIC'&&!bytes[at+9]){
        const mimeEnd=bytes.indexOf(0,start+1);
        if(mimeEnd<0||mimeEnd+3>=stop)return null;
        const type=str(start+1,mimeEnd);
        if(!['image/jpeg','image/png','image/webp'].includes(type))return null;
        const wide=bytes[start]===1||bytes[start]===2;
        let pos=mimeEnd+2;
        for(;pos<stop;pos+=wide?2:1)if(!bytes[pos]&&(!wide||!bytes[pos+1]))break;
        pos+=wide?2:1;
        return pos<stop?new Blob([bytes.subarray(pos,stop)],{type}):null;
      }
      at=stop;
    }
    return null;
  }
  function refreshDashboardPlayer(playing){
    if(!player)return;
    const entry=selectedMedia?.entry;
    trackTitle.textContent=entry?.name||'Choose an audio source';
    play.disabled=!entry;play.textContent=playing?'❚❚':'▶';play.setAttribute('aria-label',playing?'Pause':'Play');
    previous.disabled=!adjacentTrack(-1);next.disabled=!adjacentTrack(1);
    if(artworkFile!==entry?.file){
      artworkFile=entry?.file;if(artworkUrl)URL.revokeObjectURL(artworkUrl);artworkUrl=null;
      const file=artworkFile;
      if(file)loadAlbumArt(file).then(blob=>{
        if(!blob||artworkFile!==file)return;
        artworkUrl=URL.createObjectURL(blob);artwork.src=artworkUrl;artwork.hidden=false;
      }).catch(()=>{});
    }
    const cover=artworkUrl||entry?.logo;
    artwork.hidden=!cover;if(cover)artwork.src=cover;
    updateTime();
  }
  function tile(name,label,fn,src){
    const b=control('',fn,'media-visual-tile'),hero=html('span',label,'media-tile-art');
    if(src){const img=html('img');img.src=src;img.alt='';img.onerror=()=>img.remove();hero.append(img);}
    b.append(hero,html('span',name));return b;
  }
  function managedTile(card,name,remove,edit){
    const wrapper=html('div',null,'media-managed-tile');
    const actions=html('div',null,'media-tile-actions');actions.hidden=true;
    const deletion=control('×',remove);deletion.setAttribute('aria-label','Remove '+name);
    if(edit)actions.append(control('Edit playlist',edit));
    actions.append(deletion);
    wrapper.append(card,actions);
    let timer,origin,held=false;
    const cancel=()=>{clearTimeout(timer);origin=null;};
    const reveal=()=>{
      const rail=wrapper.parentElement;
      rail?.querySelectorAll('.media-tile-actions').forEach(other=>{other.hidden=other!==actions;});
      actions.hidden=false;
      held=true;
    };
    card.addEventListener('pointerdown',event=>{
      if(event.button!==0||!event.isPrimary)return;
      cancel();held=false;origin=[event.clientX,event.clientY];
      timer=setTimeout(reveal,3000);
    });
    card.addEventListener('pointermove',event=>{
      if(origin&&Math.hypot(event.clientX-origin[0],event.clientY-origin[1])>10)cancel();
    });
    for(const event of ['pointerup','pointercancel','pointerleave','lostpointercapture'])card.addEventListener(event,cancel);
    actions.addEventListener('pointerdown',()=>{held=false;});
    actions.addEventListener('keydown',()=>{held=false;});
    wrapper.addEventListener('click',event=>{
      if(held){event.preventDefault();event.stopImmediatePropagation();held=false;}
    },true);
    card.addEventListener('contextmenu',event=>{event.preventDefault();if(event.pointerType!=='touch'&&!origin)reveal();});
    card.addEventListener('keydown',event=>{
      if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){event.preventDefault();reveal();actions.firstElementChild.focus();}
    });
    return wrapper;
  }

  function deletePlaylist(list){
    if(!playlists.includes(list))return;
    if(selectedMedia?.list===list)clearMedia();
    playlists=playlists.filter(item=>item!==list);
    if(!playlists.length)playlists.push({id:'music',name:'Music',entries:[]});
    if(selectedId===list.id)selectedId=playlists[0].id;
    updateLibrary();
  }
  function deleteStation(entry){
    try{
      if(stations.includes(entry)){
        const next=[...hiddenStations,entry.id];
        savePreference('hiddenStations',next);
      }else{
        const next=customRadio.filter(item=>item!==entry);
        savePreference('customRadio',next);
      }
    }catch{status('Could not save the radio change.');return;}
    if(selectedMedia?.entry===entry)clearMedia();
    renderLibrary();
  }
  function deletePodcast(item){
    const next=podcasts.filter(entry=>entry!==item);
    try{savePreference('podcasts',next);}
    catch{status('Could not save the podcast change.');return;}
    if(selectedMedia?.entry.id?.startsWith(item.url+'#'))clearMedia();
    renderLibrary();
  }

  function formDialog(title,fields,onSubmit){
    const dialog=html('dialog',null,'nav-feature-dialog');const form=html('form');form.append(html('h2',title));
    mediaDialogs.add(dialog);dialog.addEventListener('close',()=>mediaDialogs.delete(dialog),{once:true});
    const inputs=fields.map(([label,type,required])=>{const input=html('input');input.type=type;input.required=required;input.placeholder=label;input.setAttribute('aria-label',label);form.append(input);return input;});
    const feedback=html('p');feedback.setAttribute('role','status');const save=html('button','Save','primary');save.type='submit';
    form.append(save,control('Cancel',()=>dialog.close()),feedback);
    form.onsubmit=async event=>{event.preventDefault();save.disabled=true;try{await onSubmit(inputs.map(input=>input.value.trim()));dialog.close();renderLibrary();}catch(error){feedback.textContent=error.message;}finally{save.disabled=false;}};
    dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  }
  function addStation(){
    formDialog('Add radio station',[['Station name','text',true],['HTTPS stream URL','url',true],['Logo URL (optional)','url',false]],([name,url,logo])=>{
      url=safeUrl(url);if(!name||!url)throw Error('Enter a name and an HTTPS stream URL.');
      const next=[...customRadio,{name,url,logo:safeUrl(logo),id:crypto.randomUUID()}];
      savePreference('customRadio',next);
    });
  }
  const audioExtensions='.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus,.aiff,.aif,.wma,.m4b';
  const isAudioFile=file=>file.type.startsWith('audio/')||
    audioExtensions.split(',').some(extension=>file.name.toLowerCase().endsWith(extension));
  const appleMobile=/iPad|iPhone|iPod/.test(window.navigator?.userAgent||'')||
    (window.navigator?.platform==='MacIntel'&&window.navigator.maxTouchPoints>1);
  function setupTrackPicker(input){
    input.multiple=true;
    // Files on iOS can expose an audio file as a generic document.
    if(appleMobile)input.removeAttribute('accept');
    else input.accept='audio/*,'+audioExtensions;
  }
  function createPlaylist(list){
    const dialog=html('dialog',null,'nav-feature-dialog'),form=html('form');
    mediaDialogs.add(dialog);dialog.addEventListener('close',()=>mediaDialogs.delete(dialog),{once:true});
    form.append(html('h2',list?'Edit playlist':'New playlist'));
    const name=html('input');
    name.placeholder='Playlist name';name.setAttribute('aria-label','Playlist name');name.required=true;name.value=list?.name||'';
    const tracks=html('input');tracks.type='file';
    setupTrackPicker(tracks);
    const folder=html('input');folder.type='file';folder.multiple=true;
    const tracksLabel=html('label','Choose tracks '),folderLabel=html('label','Choose folder ');
    tracksLabel.append(tracks);
    folderLabel.append(folder);
    folderLabel.hidden=!('webkitdirectory' in folder);
    if(!folderLabel.hidden)folder.setAttribute('webkitdirectory','');
    const fileKey=file=>JSON.stringify([file.webkitRelativePath||file.name,file.size,file.lastModified]);
    const selected=new Map((list?.entries||[]).map(entry=>[entry.file?fileKey(entry.file):entry.id,entry]));
    const entries=html('ul',null,'media-entries');
    const feedback=html('p');feedback.setAttribute('role','status');
    const save=html('button','Save','primary');save.type='submit';
    function renderTracks(){
      entries.replaceChildren(...[...selected].map(([key,entry])=>{
        const row=html('li');row.append(html('span',entry.name));
        const remove=control('×',()=>{selected.delete(key);renderTracks();});
        remove.setAttribute('aria-label','Remove '+entry.name);row.append(remove);return row;
      }));
      feedback.textContent=selected.size+' '+(selected.size===1?'song selected.':'songs selected.');
    }
    function addSelection(input){
      const files=Array.from(input.files||[]);
      const audioFiles=files.filter(isAudioFile);
      for(const file of audioFiles){
        const key=fileKey(file);
        if(!selected.has(key))selected.set(key,{id:crypto.randomUUID(),name:file.name,file});
      }
      if(list&&audioFiles.length)renderTracks();
      if(files.length){
        feedback.textContent=audioFiles.length
          ?selected.size+' '+(selected.size===1?'song selected.':'songs selected.')
          :'No audio files selected. Choose songs such as MP3, M4A, WAV or FLAC.';
      }
      input.value='';
    }
    tracks.onchange=()=>addSelection(tracks);
    folder.onchange=()=>addSelection(folder);
    form.append(name,tracksLabel,folderLabel);
    if(list){form.append(entries);renderTracks();}
    form.append(save,control('Cancel',()=>dialog.close()),feedback);
    dialog.append(form);
    form.onsubmit=event=>{
      event.preventDefault();
      if(!name.value.trim()||(!list&&!selected.size)){feedback.textContent='Enter a name and choose audio files.';return;}
      const tracks=[...selected.values()];
      if(list){
        if(selectedMedia?.list===list&&!tracks.includes(selectedMedia.entry))clearMedia();
        list.name=name.value.trim();list.entries=tracks;list.userManaged=true;
        selectedId=list.id;
      }else{
        selectedId=crypto.randomUUID();
        playlists.push({id:selectedId,name:name.value.trim(),entries:tracks});
      }
      dialog.close();updateLibrary();
    };
    document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  }
  function videoId(value){
    try{const u=new URL(value);if(u.protocol!=='https:')return null;
      const host=u.hostname.replace(/^(www\.|m\.)/,'');
      const id=host==='youtu.be'?u.pathname.slice(1):host==='youtube.com'?(u.searchParams.get('v')||u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]):null;
      return /^[a-zA-Z0-9_-]{11}$/.test(id||'')?id:null;
    }catch{return null;}
  }
  let hlsLibrary;
  function loadHlsLibrary(){
    if(window.Hls)return Promise.resolve(window.Hls);
    if(!hlsLibrary)hlsLibrary=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='vendor/hls.min.js?v=1.6.15';
      script.onload=()=>window.Hls?resolve(window.Hls):reject(new Error('HLS unavailable'));
      script.onerror=()=>reject(new Error('HLS unavailable'));
      document.head.append(script);
    }).catch(error=>{hlsLibrary=null;throw error;});
    return hlsLibrary;
  }
  function directVideoUrl(value){
    try{
      const url=new URL(value);
      if(url.protocol==='https:'&&!url.username&&!url.password)return url;
    }catch{}
    return null;
  }
  function directVideo(url,panel,feedback,request){
    const video=html('video');
    video.controls=true;
    video.playsInline=true;
    video.preload='metadata';
    const note=html('p');note.setAttribute('role','status');note.className='media-video-note';
    const error=text=>{if(request===youtubeRequest){feedback.textContent=text;note.textContent=text;}};
    video.onerror=()=>error('Could not play this link. Use a direct video URL and a codec supported by this device.');
    panel.cleanupVideo=()=>{
      panel.hls?.destroy();
      video.pause();video.removeAttribute('src');video.load();
    };
    const play=()=>video.play().catch(()=>{});
    if(/\.m3u8$/i.test(url.pathname)&&!video.canPlayType('application/vnd.apple.mpegurl')){
      loadHlsLibrary().then(Hls=>{
        if(request!==youtubeRequest)return;
        if(!Hls.isSupported())throw new Error('HLS unavailable');
        const hls=panel.hls=new Hls();
        hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal){hls.destroy();panel.hls=null;error('This HLS stream could not be loaded. Check the link and the source’s access settings.');}});
        hls.on(Hls.Events.MANIFEST_PARSED,play);
        hls.loadSource(url.href);hls.attachMedia(video);
      }).catch(()=>error('HLS playback is unavailable on this browser.'));
    }else{
      video.src=url.href;
      video.addEventListener('canplay',play,{once:true});
    }
    panel.append(video,note);
  }
  let youtubePlayer, youtubeRequest=0;
  let youtubePosition;
  function stopYoutube(){
    youtubeRequest++;
    if(youtubePlayer){
      window.removeEventListener('resize',youtubePlayer.reposition);
      youtubePlayer.parentElement.style.removeProperty('--nav-video-credit-shift');
    }
    youtubePlayer?.cleanupVideo?.();
    youtubePlayer?.remove();youtubePlayer=null;

  }
  function draggablePlayer(panel,handle,resize){
    const place=(x,y)=>{
      const host=panel.parentElement.getBoundingClientRect(),box=panel.getBoundingClientRect();
      const left=Math.max(0,Math.min(host.width-box.width,x));
      const sheet=byId('nav-trip-sheet')?.getBoundingClientRect();
      const barHeight=handle.parentElement.offsetHeight+2;
      const right=left+host.left+box.width;
      const overSheet=sheet?.height&&left+host.left<sheet.right&&right>sheet.left;
      // The video may extend behind the sheet; keep the controls above its edge.
      const bottom=overSheet?sheet.top-host.top-barHeight:host.height-box.height;
      const top=Math.max(0,Math.min(bottom,y));
      const parent=panel.parentElement;
      parent.style.removeProperty('--nav-video-credit-shift');
      const credits=parent.querySelector('.nav-map-credits > summary')?.getBoundingClientRect();
      const barTop=top+host.top;
      if(credits?.width&&left+host.left<credits.right&&right>credits.left&&
        barTop<credits.bottom&&barTop+barHeight>credits.top){
        parent.style.setProperty('--nav-video-credit-shift',Math.max(0,credits.bottom-barTop+4)+'px');
      }
      youtubePosition=[left,top];
      Object.assign(panel.style,{left:youtubePosition[0]+'px',top:youtubePosition[1]+'px',right:'auto',bottom:'auto'});
    };
    const setWidth=width=>{
      const host=panel.parentElement,bar=handle.parentElement;
      const max=Math.min(host.clientWidth,(host.clientHeight-bar.offsetHeight-8)*16/9,640);
      panel.style.width=Math.max(0,Math.min(max,Math.max(200,width)))+'px';
    };
    panel.reposition=()=>{
      const old=panel.getBoundingClientRect(),host=panel.parentElement.getBoundingClientRect();
      setWidth(old.width);
      place(...(youtubePosition||[old.left-host.left,old.top-host.top]));
    };
    window.addEventListener('resize',panel.reposition);
    panel.reposition();
    let sizing;
    const size=width=>{setWidth(width);place(...youtubePosition);};
    resize.onpointerdown=event=>{
      if(event.button!==0)return;
      sizing={id:event.pointerId,x:event.clientX,y:event.clientY,width:panel.offsetWidth};
      resize.setPointerCapture(event.pointerId);
    };
    resize.onpointermove=event=>{
      if(sizing?.id!==event.pointerId)return;
      const dx=event.clientX-sizing.x,dy=(event.clientY-sizing.y)*16/9;
      size(sizing.width+(Math.abs(dx)>=Math.abs(dy)?dx:dy));
    };
    resize.onlostpointercapture=()=>{sizing=null;};
    resize.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
      event.preventDefault();
      size(panel.offsetWidth+(['ArrowRight','ArrowDown'].includes(event.key)?20:-20));
    };
    let drag;
    handle.onpointerdown=event=>{
      if(event.button!==0)return;
      const panelRect=panel.getBoundingClientRect(),host=panel.parentElement.getBoundingClientRect();
      drag={id:event.pointerId,x:event.clientX-panelRect.left+host.left,y:event.clientY-panelRect.top+host.top};
      handle.setPointerCapture(event.pointerId);
    };
    handle.onpointermove=event=>{if(drag?.id===event.pointerId)place(event.clientX-drag.x,event.clientY-drag.y);};
    handle.onlostpointercapture=()=>{drag=null;};
    handle.onkeydown=event=>{
      const moves={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]};
      if(!Object.hasOwn(moves,event.key))return;
      event.preventDefault();
      const panelRect=panel.getBoundingClientRect(),host=panel.parentElement.getBoundingClientRect();
      place(panelRect.left-host.left+moves[event.key][0],panelRect.top-host.top+moves[event.key][1]);
    };
  }
  function openYoutube(id,feedback,url){
    stopYoutube();
    const request=youtubeRequest;
    pausePlayback();
    const panel=html('section',null,'nav-youtube-mini');panel.setAttribute('aria-label',url?'Video player':'YouTube player');
    const bar=html('div',null,'nav-youtube-mini-bar');
    const handle=control('⠿',()=>{});handle.classList.add('nav-youtube-drag');handle.setAttribute('aria-label',url?'Move video player':'Move YouTube player');
    const close=control('×',stopYoutube);close.setAttribute('aria-label',url?'Close video player':'Close YouTube player');
    const external=html('a',url?'Open source':'Open in YouTube');external.href=url?.href||'https://www.youtube.com/watch?v='+id;
    external.target='_blank';external.rel='noopener noreferrer';
    bar.append(handle,external,close);
    const resize=control('↘',()=>{});resize.classList.add('nav-video-resize');resize.setAttribute('aria-label','Resize video player');
    panel.append(bar);
    if(url)directVideo(url,panel,feedback,request);
    else{
      const frame=html('iframe');frame.title='YouTube player';frame.allow='autoplay; encrypted-media';
      frame.referrerPolicy='strict-origin-when-cross-origin';
      frame.src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&playsinline=1';
      panel.append(frame);
    }
    panel.append(resize);
    (byId('nav-shell')||document.body).append(panel);youtubePlayer=panel;
    draggablePlayer(panel,handle,resize);
    feedback.textContent='';
    byId('nav-media-dialog')?.close();
  }
  function youtubeSection(){
    const grid=html('div',null,'media-youtube-grid');
    const feedback=html('p');feedback.setAttribute('role','status');feedback.className='media-youtube-feedback';
    for(let i=0;i<3;i++){
      const field=html('input');field.type='url';field.placeholder=i===2?'YouTube or direct video link':'Paste link';field.value=youtubeLinks[i]||'';field.setAttribute('aria-label',i===2?'Video link 3':'YouTube link '+(i+1));
      field.onchange=()=>{const next=Array.from({length:3},(_,index)=>index===i?field.value:youtubeLinks[index]||'');try{savePreference('youtubeLinks',next);}catch{status('Could not save the video link.');}};
      const play=control('▶',()=>{
        const id=videoId(field.value),url=!id&&i===2?directVideoUrl(field.value):null;
        if(!id&&!url){feedback.textContent=i===2?'Enter a YouTube link or a direct HTTPS video URL.':'Enter a valid YouTube video link.';return;}
        openYoutube(id,feedback,url);
      });play.setAttribute('aria-label',i===2?'Play video link 3':'Play YouTube link '+(i+1));
      const cell=html('div');cell.append(field,play);grid.append(cell);
    }
    const section=mediaHeading('YouTube links',grid);section.append(feedback);return section;
  }
  async function loadPodcast(url){
    const response=await fetch(url);if(!response.ok)throw Error('This feed could not be opened.');
    const xml=new DOMParser().parseFromString(await response.text(),'application/xml');
    const channel=xml.querySelector('channel');
    if(!channel)throw Error('Enter a podcast RSS feed.');
    const entries=[...channel.querySelectorAll('item')].slice(0,100).flatMap((item,index)=>{
      const audioUrl=safeUrl(item.querySelector('enclosure')?.getAttribute('url'));
      return audioUrl?[{id:url+'#'+index,name:item.querySelector('title')?.textContent||'Episode '+(index+1),url:audioUrl}]:[];
    });
    if(!entries.length)throw Error('No playable episodes were found.');
    return {name:channel.querySelector('title')?.textContent||'Podcast',logo:safeUrl(channel.querySelector('image url')?.textContent),entries};
  }
  function openPodcast(item){
    const dialog=html('dialog',null,'nav-feature-dialog');
    mediaDialogs.add(dialog);dialog.addEventListener('close',()=>mediaDialogs.delete(dialog),{once:true});
    dialog.append(html('h2',item.name),control('Close',()=>dialog.close()));
    const list=html('div');dialog.append(list);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
    list.textContent='Loading episodes…';
    loadPodcast(item.url).then(feed=>list.replaceChildren(...feed.entries.map(entry=>control(entry.name,()=>{dialog.close();selectMedia(feed,entry);}))),()=>{list.textContent='The feed is unavailable in this browser.';});
  }
  function podcastSection(){
    const rail=html('div',null,'media-tiles');
    for(const item of podcasts)rail.append(managedTile(tile(item.name,'Podcast',()=>openPodcast(item),item.logo),item.name,()=>deletePodcast(item)));
    rail.append(tile('Add podcast','＋',()=>formDialog('Add podcast',[['Podcast RSS URL','url',true]],async ([url])=>{
      url=safeUrl(url);if(!url)throw Error('Enter an HTTPS RSS URL.');
      const revision=libraryRevision;
      const feed=await loadPodcast(url);
      if(revision!==libraryRevision)return;
      const next=[...podcasts.filter(item=>item.url!==url),{url,name:feed.name,logo:feed.logo}];
      savePreference('podcasts',next);
    })));
    return mediaHeading('Podcasts',rail);
  }
  const stationColors=['#144b7e','#db6108','#b61023','#363066','#17337d','#be1063','#f3edf5','#a21b2d','#273aa2','#c31873','#a8263c','#622242'];
  const stationTitles=['IRAN INTERNATIONAL','RADIO FARDA','RADIO JAVAN','نبرد اندیشه‌ها','CHUM 104.5','Z100','KIIS FM'];
  function renderDashboard(dashboard){
    initDashboardPlayer();
    const stationsRail=html('div',null,'media-tiles media-station-tiles');
    for(const [i,entry] of [...stations,...customRadio].entries()){
      if(hiddenStations.has(entry.id))continue;
      const card=tile(entry.name,stationTitles[i]||entry.name,()=>selectMedia(radio,entry),entry.logo);
      card.style.setProperty('--station-color',stationColors[i]||'#203858');
      stationsRail.append(managedTile(card,entry.name,()=>deleteStation(entry)));
    }
    stationsRail.append(tile('Add station','＋',addStation));
    const tracksRail=html('div',null,'media-tiles');
    for(const list of playlists.filter(p=>p.id!=='music'||p.entries.length||p.userManaged)){
      const card=tile(list.name,'♫',()=>{
        if(selectedMedia?.list===list)togglePlayback();
        else if(list.entries.length)selectMedia(list,list.entries[0]);
        else createPlaylist(list);
      });
      tracksRail.append(managedTile(card,list.name,()=>deletePlaylist(list),()=>createPlaylist(list)));
    }
    tracksRail.append(tile('New playlist','＋',()=>createPlaylist()));
    const tracks=html('div');tracks.append(player,tracksRail);
    dashboard.replaceChildren(mediaHeading('Radio',stationsRail),mediaHeading('Music on this device',tracks),youtubeSection(),podcastSection());
  }
  function renderLibrary() {
    const list = selectedPlaylist();
    picker.replaceChildren(...playlists.map(item => new Option(item.name, item.id)));
    picker.value = list.id;
    byId('media-remove-list').disabled = playlists.length === 1;
    byId('media-entries').replaceChildren(buildList(list, true));
    const dashboard = byId('dashboard-playlists');
    renderDashboard(dashboard);
    refreshControls();
  }

  function updateLibrary() {
    renderLibrary();
    saveLibrary();
  }

  function addEntries(entries) {
    const list=selectedPlaylist(),added=entries.map(entry=>({...entry,id:crypto.randomUUID()}));
    list.entries.push(...added);
    updateLibrary();
    return added;

  }

  byId('media-new-list').onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = new FormData(form).get('name').trim();
    if (!name || playlists.some(list => list.name.toLowerCase() === name.toLowerCase())) {
      byId('media-save-status').textContent = 'Choose a different playlist name.';
      return;
    }
    selectedId = crypto.randomUUID();
    playlists.push({id: selectedId, name, entries: []});
    form.reset();
    updateLibrary();
  };

  picker.onchange = () => { selectedId = picker.value; updateLibrary(); };
  byId('media-remove-list').onclick = () => {
    if (playlists.length <= 1) return;
    if (selectedMedia?.list.id === selectedId) clearMedia();
    playlists = playlists.filter(list => list.id !== selectedId);
    selectedId = playlists[0].id;
    updateLibrary();
  };
  function importAudio(event){
    const input=event.currentTarget;
    const files=Array.from(input.files).filter(isAudioFile);
    if(files.length){
      const isFolder=input.id==='media-folder';
      if(isFolder){
        files.sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,undefined,{numeric:true}));
        selectedId=crypto.randomUUID();
        playlists.push({id:selectedId,name:files[0].webkitRelativePath?.split('/')[0]||'Music folder',folder:true,entries:[]});
      }
      const added=addEntries(files.map(file=>({name:file.name,file})));
      if(!selectedMedia||isFolder)selectMedia(selectedPlaylist(),added[0]);
    }else byId('media-save-status').textContent='No audio files were found in the selection.';
    input.value='';
  }
  setupTrackPicker(byId('media-files'));
  byId('media-files').onchange=importAudio;
  const folderPicker=byId('media-folder');
  if(folderPicker){
    if('webkitdirectory' in folderPicker)folderPicker.onchange=importAudio;
    else folderPicker.closest?.('label')?.setAttribute('hidden','');
  }
  byId('media-stream-form').onsubmit = event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = data.get('name').trim();
    let url;
    try { url = new URL(data.get('stream')); } catch {}
    if (!name || url?.protocol !== 'https:' || url.username || url.password) {
      byId('media-save-status').textContent = 'Enter a name and an HTTPS audio stream.';
      return;
    }
    addEntries([{name, url: url.href}]);
    form.reset();
  };

  const stationPicker = byId('media-stations');
  stationPicker.replaceChildren(...stations.map((item, index) => new Option(item.name, String(index))));
  byId('media-add-station').onclick = () => addEntries([stations[Number(stationPicker.value)]]);

  const emptyPlaylist=()=>[{id:'music',name:'Music',entries:[]}];
  function loadAccountLibrary(owner,revision) {
    if(!database)return;
    const tx=database.transaction('library','readwrite');
    const library=tx.objectStore('library');
    const claim=library.get('importOwner');
    claim.onsuccess=()=>{
      if(revision!==libraryRevision)return;
      const legacy=!claim.result||claim.result===owner;
      const key=owner?'playlists.'+owner:legacy?'playlists':'playlists.guest';
      libraryKey=key;
      const request=library.get(key);
      request.onsuccess=()=>{
        let saved=request.result;
        if(owner&&!claim.result){
          const previous=library.get('playlists');
          previous.onsuccess=()=>{
            if(revision!==libraryRevision)return;
            saved??=previous.result;
            if(saved)library.put(saved,key);
            library.put(owner,'importOwner');
          };
        }
        tx.oncomplete=()=>{
          if(revision!==libraryRevision)return;
          if(saved?.playlists?.length){playlists=saved.playlists;selectedId=saved.selectedId;}
          renderLibrary();
        };
      };
    };
  }
  function switchMediaAccount() {
    const user=window.RahyarCloud?.user;
    const owner=user&&!user.is_anonymous?user.id:null;
    if(owner===mediaOwner)return;
    const initial=mediaOwner===undefined;
    mediaOwner=owner;
    const revision=++libraryRevision;
    if(!initial){
      for(const dialog of mediaDialogs)dialog.close();
      stopYoutube();clearMedia();
    }
    libraryKey=owner?'playlists.'+owner:'playlists.guest';
    playlists=emptyPlaylist();
    selectedId='music';
    preferenceCache=readLocal(accountKey(owner),{});
    try{
      const claimed=localStorage.getItem(mediaClaimKey);
      if(!claimed){
        for(const key of preferenceKeys)if(!Object.hasOwn(preferenceCache,key)){
          const value=readLocal(legacyKey(key),undefined);
          if(value!==undefined)preferenceCache[key]={value,pending:!!owner,imported:!!owner};
        }
        if(owner){
          const guest=readLocal(accountKey(null),{});
          for(const key of preferenceKeys)if(guest[key]&&(!preferenceCache[key]||preferenceCache[key].imported)){
            preferenceCache[key]={value:guest[key].value,pending:true,imported:true};
          }
          localStorage.setItem(accountKey(owner),JSON.stringify(preferenceCache));
          localStorage.removeItem(accountKey(null));
          localStorage.setItem(mediaClaimKey,owner);
        }
      }
    }catch{}
    for(const key of preferenceKeys)applyPreference(key,preferenceCache[key]?.value);
    renderLibrary();
    loadAccountLibrary(owner,revision);
    void syncPreferences();
  }
  async function initializeLibrary() {
    switchMediaAccount();
    window.addEventListener('rahyar:account-state',switchMediaAccount);
    window.addEventListener('online',syncPreferences);
    window.addEventListener('rahyar:account-reconnected',syncPreferences);
    document.addEventListener('click',event=>{if(event.target.closest?.('#nav-radio'))void syncPreferences();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void syncPreferences();});
    try {
      database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('rahyar.media', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('library');
        request.onsuccess = () => resolve(request.result);
        request.onerror = request.onblocked = reject;
      });
      loadAccountLibrary(mediaOwner,libraryRevision);
    } catch {
      byId('media-save-status').textContent = 'Saved playlists are unavailable in this browser.';
    } finally {
      byId('media-library').disabled = false;
    }
  }

  initializeLibrary();
})();
