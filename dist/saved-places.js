'use strict';

let savedPlaces = [];
let placeToSave = null;
let editingSavedPlace = null;
let selectedSavedPlace = null;
let savedAddressSearch = 0;
let addressMatches = new Map();

function savedAddressLabel(place) {
  return place.providerAddress || place.addressLabel || place.name;
}

function savedShortcut(key) {
  return savedPlaces.find(item => item.label.trim().toLowerCase() === key);
}

function orderedSavedAddresses() {
  const shortcuts = [savedShortcut('home'), savedShortcut('work')].filter(Boolean);
  return [...shortcuts, ...savedPlaces.filter(item => !shortcuts.includes(item))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, {sensitivity:'base', numeric:true}))];
}

function savedAddressIcon(name) {
  const icons = {
    close:'M6 6l12 12M6 18L18 6',
    next:'m9 5 7 7-7 7',
    back:'m15 5-7 7 7 7',
    home:'m3 11 9-8 9 8M5 10v11h5v-7h4v7h5V10',
    work:'M3 7h18v14H3zm5 0V3h8v4M3 13h18m-11-2v4h4v-4',
    pin:'M20 9c0 6-8 13-8 13S4 15 4 9a8 8 0 1 1 16 0M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    navigate:'m3 10 18-7-7 18-3-8z'
  };
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
}

function refreshSavedPlaces() {
  const items = orderedSavedAddresses();
  $('saved-places').replaceChildren(new Option(items.length ? 'Choose a saved place' : 'No saved places yet', ''),
    ...items.map(item => new Option(item.label, item.label)));
  $('use-saved-place').disabled = true;
  $('remove-saved-place').disabled = true;
  $('save-place-list').replaceChildren(...items.map(item=>{
    const button = document.createElement('button');
    button.type = 'button';
    const key = item === savedShortcut('home') ? 'home' : item === savedShortcut('work') ? 'work' : 'pin';
    button.innerHTML = savedAddressIcon(key)+'<span><strong></strong><small></small></span>'+savedAddressIcon('next');
    button.querySelector('strong').textContent = item.label;
    button.querySelector('small').textContent = savedAddressLabel(item.place);
    button.onclick = () => showSavedAddress('detail', item);
    return RahyarAddressSharing.row(item,button);
  }));
  RahyarAddressSharing.refreshActions();
  refreshSavedAddressStatus();
}

let savedAddressStatus = 'guest';

function refreshSavedAddressStatus(status = savedAddressStatus) {
  savedAddressStatus = status;
  const empty = $('saved-address-empty');
  const action = $('saved-address-account-action');
  empty.hidden = Boolean(savedPlaces.length) && status !== 'retry';
  empty.textContent = {
    guest: 'Sign in to see the addresses saved to your Rahyar account.',
    offline: 'Connect to the internet to sync saved addresses.',
    loading: 'Loading your saved addresses…',
    retry: 'Saved addresses could not sync. Try again.',
    ready: 'No saved addresses yet.'
  }[status];
  action.hidden = status !== 'guest' && status !== 'retry';
  action.textContent = status === 'guest' ? 'Open account' : 'Retry sync';
}

function showSavedAddress(view, item = null, place = null) {
  savedAddressSearch++;
  addressMatches = new Map();
  $('save-address-submit').disabled = false;
  $('save-place-matches').replaceChildren();
  $('save-place-matches').hidden=true;
  $('save-place-status').textContent = '';
  const detail = view === 'detail';
  const form = view === 'form';
  $('saved-list-panel').hidden = view !== 'list';
  $('save-place-form').hidden = !form;
  $('saved-address-detail').hidden = !detail;
  $('saved-address-back').hidden = !detail;
  $('saved-list-tab').parentElement.hidden = detail;
  $('saved-list-tab').setAttribute('aria-selected', String(view === 'list'));
  $('saved-form-tab').setAttribute('aria-selected', String(form));
  $('save-place-title').textContent = detail ? item.label : 'Saved addresses';
  if (detail) {
    selectedSavedPlace = item;
    const location = $('saved-address-location');
    location.innerHTML = savedAddressIcon('pin')+'<span></span>';
    location.querySelector('span').textContent = savedAddressLabel(item.place);
    $('saved-address-navigate').focus();
  }
  if (form) {
    editingSavedPlace = item;
    placeToSave = item?.place || place;
    $('saved-place-name').value = item?.label || '';
    $('save-place-address').value = placeToSave ? savedAddressLabel(placeToSave) : '';
    $('save-place-phone').value = item?.phone || '';
  }
}

function openSavePlace(place, item = null) {
  showSavedAddress(place || item ? 'form' : 'list', item, place);
  openAppDialog($('save-place-dialog'));
  void RahyarAddressSync.refresh();
}

function initSavedPlaces() {
  RahyarAddressSharing.setup();
  $('saved-address-account-action').onclick = () => {
    if(savedAddressStatus === 'guest'){
      closeAppDialog($('save-place-dialog'));
      $('open-account').click();
      return;
    }
    void RahyarAddressSync.refresh();
  };
  let addressOwner=window.RahyarCloud?.user?.id;
  RahyarAddressSync.init(items=>{
    const account=window.RahyarCloud?.user?.id;
    RahyarAddressSharing.account(account);
    if(account!==addressOwner){
      addressOwner=account;
      if($('save-place-dialog').open)showSavedAddress('list');
    }
    savedPlaces=items;
    refreshSavedPlaces();
    document.dispatchEvent(new Event('rahyar:saved-addresses'));
  },refreshSavedAddressStatus);
  $('saved-places').onchange = () => {
    $('use-saved-place').disabled = !$('saved-places').value;
    $('remove-saved-place').disabled = !$('saved-places').value;
  };
  $('use-saved-place').onclick = () => {
    const item = savedPlaces.find(place => place.label === $('saved-places').value);
    if (!item) return;
    setPlaceSearchMode('destination');
    setSearchedDestination(item.place, false);
  };
  $('remove-saved-place').onclick = () => {
    const next = savedPlaces.filter(place => place.label !== $('saved-places').value);
    if (writeSavedPlaces(next, $('saved-places-status'))) $('saved-places-status').textContent = 'Saved place removed.';
  };
  $('save-current-destination').onclick = () => openSavePlace(dest);
  const dialog = $('save-place-dialog');
  const close = $('close-save-place');
  close.innerHTML = savedAddressIcon('close');
  close.onclick = () => closeAppDialog(dialog);
  dialog.addEventListener('close', () => {savedAddressSearch++;});
  $('saved-address-back').innerHTML = savedAddressIcon('back');
  $('saved-address-back').onclick = () => {showSavedAddress('list');$('saved-list-tab').focus();};
  $('saved-list-tab').onclick = () => showSavedAddress('list');
  $('saved-form-tab').onclick = () => {if ($('save-place-form').hidden) showSavedAddress('form');};
  $('saved-address-edit').onclick = () => {showSavedAddress('form', selectedSavedPlace);$('saved-place-name').focus();};
  const navigate = $('saved-address-navigate');
  navigate.insertAdjacentHTML('afterbegin',savedAddressIcon('navigate'));
  navigate.onclick = () => {
    const place = selectedSavedPlace?.place;
    if (!place) return;
    closeAppDialog(dialog);
    setPlaceSearchMode('destination');
    setSearchedDestination(place, true);
  };

  const address = $('save-place-address');
  const matches=$('save-place-matches');
  address.oninput = () => {
    placeToSave=null;
    matches.hidden=true;
    addressMatches.clear();
    $('save-place-status').textContent='';
  };
  matches.onchange=()=>{
    placeToSave=addressMatches.get(matches.value)||null;
    if(placeToSave){
      address.value=savedAddressLabel(placeToSave);
      matches.hidden=true;
      $('save-place-status').textContent='Matching address selected. Tap Save address.';
    }
  };
  $('save-place-form').onsubmit = async event => {
    event.preventDefault();
    const label = $('saved-place-name').value.trim();
    const query = address.value.trim();
    const phone = $('save-place-phone').value.trim();
    const status = $('save-place-status');
    const submit = $('save-address-submit');
    if (submit.disabled) return;
    if (!label || !query) {status.textContent = 'Enter a name and address.';return;}
    const edited=editingSavedPlace;
    const existing=edited?.id?savedPlaces.find(item=>item.id===edited.id):edited;
    let place = placeToSave;
    if (!place) {
      const revision = ++savedAddressSearch;
      submit.disabled = true;
      status.textContent = 'Checking address…';
      try {
        const candidates = await lookupOnlinePlaces(query, suggestionLocation(), true);
        if (revision !== savedAddressSearch || !dialog.open || $('save-place-form').hidden) return;
        if (query !== address.value.trim()) {status.textContent = '';return;}
        addressMatches = new Map(candidates.filter(candidate => !candidate.matchNote?.includes('not confirmed')).map(candidate => [savedAddressLabel(candidate), candidate]));
        place = [...addressMatches].find(([text]) => searchKey(text) === searchKey(query))?.[1];
        if (!place && addressMatches.size === 1) {
          const candidate=addressMatches.values().next().value;
          if(!candidate.postalMismatch)place=candidate;
        }
        if (!place) {
          matches.replaceChildren(new Option('Select the matching address',''),...[...addressMatches.keys()].map(text=>new Option(text,text)));
          matches.hidden=!addressMatches.size;
          status.textContent = addressMatches.size ? [...addressMatches.values()].some(candidate=>candidate.postalMismatch)
            ?'The map lists a different postal code. Review the match before saving.'
            :'Choose a matching address or enter the full street address and postal code.' :
            'Address not found. Check the street address and postal code.';
          (matches.hidden?address:matches).focus();
          return;
        }
      } catch {
        if (revision === savedAddressSearch && dialog.open) status.textContent = 'Address lookup unavailable. Try again.';
        return;
      } finally {
        if (revision === savedAddressSearch) submit.disabled = false;
      }
      if (label !== $('saved-place-name').value.trim() || phone !== $('save-place-phone').value.trim()) {
        placeToSave = place;status.textContent = 'Address checked. Tap Save address.';return;
      }
    }
    const current=existing?.id?savedPlaces.find(item=>item.id===existing.id):existing;
    if(edited&&!current){status.textContent='This address was removed on another device.';return;}
    const normalizedLabel = label.toLowerCase();
    if (current?.label.trim().toLowerCase() !== normalizedLabel &&
        savedPlaces.some(item => item !== current && item.label.trim().toLowerCase() === normalizedLabel)) {
      status.textContent = 'An address with this name already exists.';return;
    }
    const entry = {...current,label,place,phone};
    const next = current ? savedPlaces.map(item => item === current ? entry : item) : [...savedPlaces, entry];
    if (!writeSavedPlaces(next, status)) return;
    showSavedAddress('list');
    $('saved-list-tab').focus();
    $('saved-places-status').textContent = 'Saved '+label+'.';
  };
}

function writeSavedPlaces(places, status) {
  if (places.some(({label,place}) => !label || typeof place?.name !== 'string' ||
    !Array.isArray(place.coord) || place.coord.length !== 2 || !place.coord.every(Number.isFinite))) {
    status.textContent = 'Choose a valid address before saving.';return false;
  }
  try {RahyarAddressSync.save(places);}
  catch {status.textContent = 'This device could not save the change.';return false;}
  return true;
}
