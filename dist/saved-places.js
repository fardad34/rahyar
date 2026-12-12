'use strict';

const savedPlacesKey = 'rahyar.savedPlaces';
let savedPlaces = [];
let placeToSave = null;
let editingSavedPlace = null;
let savedAddressSearch = 0;

function savedShortcut(key){
  return savedPlaces.find(item=>(item.shortcut??item.label.toLowerCase())===key);
}
function renderSavedAddressEditor(){
  const list=$('save-place-list');
  list.replaceChildren(...savedPlaces.map(item=>{
    const button=document.createElement('button');
    button.type='button';button.className='secondary';
    const shortcut=['home','work'].find(key=>savedShortcut(key)===item);
    const icon=shortcut&&window.RahyarIcon?.(shortcut);
    if(icon)button.innerHTML=icon;
    button.append(document.createTextNode(item.label));
    const address=item.place.providerAddress||item.place.addressLabel||item.place.name;
    if(address!==item.label){
      const detail=document.createElement('small');
      detail.textContent=address;button.append(detail);
    }
    button.onclick=()=>{
      const picker=$('manage-saved-places');
      picker.value=item.label;picker.onchange();
    };
    return button;
  }));
  $('saved-address-empty').hidden=Boolean(savedPlaces.length);
}
function refreshSavedPlaces() {
  const picker = $('saved-places');
  picker.replaceChildren(new Option(savedPlaces.length ? 'Choose a saved place' : 'No saved places yet', ''),
    ...savedPlaces.map(place => new Option(place.label, place.label)));
  $('remove-saved-place').disabled = true;
  const manage=$('manage-saved-places');
  manage.replaceChildren(new Option('＋ New address',''),...savedPlaces.map(place=>new Option(place.label,place.label)));
  $('delete-saved-address').disabled=true;
  renderSavedAddressEditor();
}

function openSavePlace(place) {
  editingSavedPlace=null;
  savedAddressSearch++;
  $('manage-saved-places').value='';
  $('delete-saved-address').disabled=true;
  $('save-place-shortcut').value='';
  for(const choice of document.querySelectorAll('[data-save-shortcut]'))choice.setAttribute('aria-pressed',String(choice.dataset.saveShortcut===''));
  $('save-use-selected').hidden=!dest;
  placeToSave = place;
  $('saved-place-name').value = '';
  $('save-place-address').value = place?.providerAddress || place?.addressLabel || place?.name || '';
  $('save-place-matches').replaceChildren();
  $('save-place-status').textContent = '';
  if(window.RahyarIcon){
    for(const choice of document.querySelectorAll('[data-save-shortcut]')){
      const key=choice.dataset.saveShortcut;
      if(key&&!choice.querySelector('svg'))choice.insertAdjacentHTML('afterbegin',window.RahyarIcon(key));
    }
  }
  renderSavedAddressEditor();
  $('save-address-submit').textContent=place?'Save address':'Find address';
  openAppDialog($('save-place-dialog'));
}

function initSavedPlaces() {
  try {
    const stored = JSON.parse(localStorage.getItem(savedPlacesKey));
    if (Array.isArray(stored)) savedPlaces = stored.filter(item => typeof item?.label === 'string' &&
      typeof item.place?.name === 'string' && item.place.coord?.length === 2 && item.place.coord.every(Number.isFinite));
  } catch {}
  refreshSavedPlaces();
  $('saved-places').onchange = () => {
    const disabled = !$('saved-places').value;
    $('use-saved-place').disabled = disabled;
    $('remove-saved-place').disabled = disabled;
  };
  $('use-saved-place').onclick = () => {
    const item = savedPlaces.find(place => place.label === $('saved-places').value);
    if (!item) return;
    setPlaceSearchMode('destination');
    setSearchedDestination(item.place, false);
  };
  $('remove-saved-place').onclick = () => {
    const next = savedPlaces.filter(place => place.label !== $('saved-places').value);
    if (!writeSavedPlaces(next, $('saved-places-status'))) return;
    $('saved-places-status').textContent = 'Saved place removed.';
  };
  $('save-current-destination').onclick = () => openSavePlace(dest);
  $('close-save-place').onclick = () => closeAppDialog($('save-place-dialog'));
  const manage=$('manage-saved-places'),address=$('save-place-address'),matches=$('save-place-matches'),form=$('save-place-form');
  const shortcuts=[...document.querySelectorAll('[data-save-shortcut]')];
  const shortcutField=$('save-place-shortcut');
  const syncShortcut=()=>shortcuts.forEach(choice=>choice.setAttribute('aria-pressed',String(choice.dataset.saveShortcut===shortcutField.value)));
  shortcuts.forEach(choice=>{
    const key=choice.dataset.saveShortcut;
    if(key&&window.RahyarIcon)choice.insertAdjacentHTML('afterbegin',window.RahyarIcon(key));
    choice.onclick=()=>{shortcutField.value=key;syncShortcut();};
  });
  $('save-use-selected').onclick=()=>{
    if(!dest)return;
    savedAddressSearch++;
    placeToSave=dest;address.value=dest.providerAddress||dest.addressLabel||dest.name;
    matches.replaceChildren();
    $('save-address-submit').textContent='Save address';
    $('save-place-status').textContent='Current destination selected.';
  };
  $('saved-map-labels').onclick=()=>{closeAppDialog($('save-place-dialog'));window.RahyarMapPlaces?.list();};
  manage.onchange=()=>{
    savedAddressSearch++;
    editingSavedPlace=savedPlaces.find(item=>item.label===manage.value)||null;
    placeToSave=editingSavedPlace?.place||null;
    $('saved-place-name').value=editingSavedPlace?.label||'';
    $('save-place-shortcut').value=editingSavedPlace?.shortcut??
      (['home','work'].includes(editingSavedPlace?.label.toLowerCase())?editingSavedPlace.label.toLowerCase():'');
    syncShortcut();
    $('delete-saved-address').disabled=!editingSavedPlace;
    address.value=placeToSave?.providerAddress||placeToSave?.addressLabel||placeToSave?.name||'';
    $('save-address-submit').textContent=placeToSave?'Save address':'Find address';
    matches.replaceChildren();
    $('save-place-status').textContent='';
  };
  $('delete-saved-address').onclick=()=>{
    if(!manage.value||!confirm('Delete the saved address '+manage.value+'?'))return;
    if(writeSavedPlaces(savedPlaces.filter(item=>item.label!==manage.value),$('save-place-status'))){
      manage.onchange();$('save-place-status').textContent='Saved address deleted.';
    }
  };
  address.oninput=()=>{savedAddressSearch++;placeToSave=null;matches.replaceChildren();$('save-address-submit').textContent='Find address';$('save-place-status').textContent='';};
  form.onsubmit = async event => {
    event.preventDefault();
    const label = $('saved-place-name').value.trim() || address.value.trim();
    const query=address.value.trim();
    if (!label || !query) return;
    if(!placeToSave){
      const status=$('save-place-status'),submit=form.querySelector('[type=submit]');
      const revision=++savedAddressSearch;
      submit.disabled=true;status.textContent='Finding the address…';
      try{
        const candidates=await lookupOnlinePlaces(query,suggestionLocation(),true);
        if(revision!==savedAddressSearch||!$('save-place-dialog').open)return;
        matches.replaceChildren(...candidates.filter(place=>!place.postalMismatch&&!place.matchNote?.includes('not confirmed')).map(place=>{
          const option=document.createElement('button');option.type='button';option.className='secondary';option.textContent=place.providerAddress||place.addressLabel||[place.name,place.locality,place.regionLabel].filter(Boolean).join(', ');
          option.onclick=()=>{placeToSave=place;address.value=option.textContent;matches.replaceChildren();status.textContent='Address selected. Tap Save address.';submit.textContent='Save address';};return option;
        }));
        status.textContent=matches.childElementCount?'Choose the matching address.':'No confirmed address found.';
      }catch{status.textContent='Address search unavailable. Check the selected provider and try again.';}
      finally{submit.disabled=false;}
      return;
    }
    const shortcut=$('save-place-shortcut').value;
    const others=savedPlaces.filter(item=>item!==editingSavedPlace);
    const duplicate=others.some(item=>item.label.toLowerCase()===label.toLowerCase());
    if(duplicate){$('save-place-status').textContent='This label is already in use.';return;}
    const reassigned=shortcut && others.find(item=>(item.shortcut??item.label.toLowerCase())===shortcut);
    if(reassigned&&!confirm('Replace the '+shortcut+' shortcut?'))return;
    const entry={label,place:placeToSave,shortcut};
    const next=savedPlaces.map(item=>item===editingSavedPlace?entry:item===reassigned?{...item,shortcut:''}:item);
    if(!editingSavedPlace)next.push(entry);
    if(!writeSavedPlaces(next,$('save-place-status')))return;
    manage.value=label;manage.onchange();
    const confirmation='Saved '+label+' on this device.';
    $('save-place-status').textContent=confirmation;
    $('saved-places-status').textContent=confirmation;
  };
}

function writeSavedPlaces(places, status) {
  if(places.some(({label,place})=>!label||typeof place?.name!=='string'||!Array.isArray(place.coord)||place.coord.length!==2||!place.coord.every(Number.isFinite))){
    status.textContent='Choose a valid address before saving.';return false;
  }
  try { localStorage.setItem(savedPlacesKey, JSON.stringify(places)); }
  catch { status.textContent = 'This device could not save the change.'; return false; }
  savedPlaces = places;
  refreshSavedPlaces();
  document.dispatchEvent(new Event('rahyar:saved-addresses'));
  $('use-saved-place').disabled = true;
  return true;
}
