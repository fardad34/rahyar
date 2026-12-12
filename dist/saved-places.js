'use strict';

const savedPlacesKey = 'rahyar.savedPlaces';
let savedPlaces = [];
let placeToSave = null;
let editingSavedPlace = null;
let savedAddressSearch = 0;

function refreshSavedPlaces() {
  const picker = $('saved-places');
  picker.replaceChildren(new Option(savedPlaces.length ? 'Choose a saved place' : 'No saved places yet', ''),
    ...savedPlaces.map(place => new Option(place.label, place.label)));
  $('remove-saved-place').disabled = true;
  const manage=$('manage-saved-places');
  manage.replaceChildren(new Option('＋ New address',''),...savedPlaces.map(place=>new Option(place.label,place.label)));
  $('delete-saved-address').disabled=true;
}

function openSavePlace(place) {
  editingSavedPlace=null;
  savedAddressSearch++;
  $('manage-saved-places').value='';
  $('delete-saved-address').disabled=true;
  $('save-place-shortcut').value='';
  placeToSave = place;
  $('saved-place-name').value = '';
  $('save-place-address').value = place?.addressLabel || place?.name || '';
  $('save-place-matches').replaceChildren();
  $('save-place-status').textContent = '';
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
  $('saved-map-labels').onclick=()=>{closeAppDialog($('save-place-dialog'));window.RahyarMapPlaces?.list();};
  manage.onchange=()=>{
    savedAddressSearch++;
    editingSavedPlace=savedPlaces.find(item=>item.label===manage.value)||null;
    placeToSave=editingSavedPlace?.place||null;
    $('saved-place-name').value=editingSavedPlace?.label||'';
    $('save-place-shortcut').value=editingSavedPlace?.shortcut??
      (['home','work'].includes(editingSavedPlace?.label.toLowerCase())?editingSavedPlace.label.toLowerCase():'');
    $('delete-saved-address').disabled=!editingSavedPlace;
    address.value=placeToSave?.addressLabel||placeToSave?.name||'';
    matches.replaceChildren();
    $('save-place-status').textContent='';
  };
  $('delete-saved-address').onclick=()=>{
    if(!manage.value||!confirm('Delete the saved address '+manage.value+'?'))return;
    if(writeSavedPlaces(savedPlaces.filter(item=>item.label!==manage.value),$('save-place-status'))){
      manage.onchange();$('save-place-status').textContent='Saved address deleted.';
    }
  };
  address.oninput=()=>{savedAddressSearch++;placeToSave=null;matches.replaceChildren();};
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
        const candidates=await lookupOnlinePlaces(query);
        if(revision!==savedAddressSearch||!$('save-place-dialog').open)return;
        matches.replaceChildren(...candidates.filter(place=>!place.postalMismatch&&!place.matchNote?.includes('not confirmed')).map(place=>{
          const option=document.createElement('button');option.type='button';option.className='secondary';option.textContent=place.providerAddress||place.addressLabel||[place.name,place.locality,place.regionLabel].filter(Boolean).join(', ');
          option.onclick=()=>{placeToSave=place;address.value=option.textContent;matches.replaceChildren();status.textContent='Address selected. Tap Save.';};return option;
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
    closeAppDialog($('save-place-dialog'));
    $('saved-places-status').textContent = 'Saved ' + label + ' on this device.';
  };
}

function writeSavedPlaces(places, status) {
  try { localStorage.setItem(savedPlacesKey, JSON.stringify(places)); }
  catch { status.textContent = 'This device could not save the change.'; return false; }
  savedPlaces = places;
  refreshSavedPlaces();
  document.dispatchEvent(new Event('rahyar:saved-addresses'));
  $('use-saved-place').disabled = true;
  return true;
}
