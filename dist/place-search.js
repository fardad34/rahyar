'use strict';
function looksLikeAddress(q){return /\d|,|\b(ave|avenue|street|st|road|rd|blvd|drive|dr|highway|hwy)\b/i.test(q)}
function canadianPostal(text){return (String(text).toUpperCase().match(/\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b/)||[])[0]?.replace(/\s/g,'')||''}
const esriCountryCodes = new Map(Object.entries(supportedGeocodingCountries).map(([iso2,iso3]) => [iso3,iso2]));

function parseAddressCandidates(data,query){
  const number=(query.match(/^\s*(\d+[A-Za-z]?)\b/)||[])[1],requestedPostal=canadianPostal(query);
  return (data.candidates||[]).filter(c=>esriCountryCodes.has(c.attributes?.Country)&&c.score>=85&&Number.isFinite(c.location?.x)&&Number.isFinite(c.location?.y)).filter(c=>!number||(['PointAddress','StreetAddress','Subaddress','PointAddressInt'].includes(c.attributes?.Addr_type)&&(String(c.attributes.AddNum||'').toLowerCase()===number.toLowerCase()||String(c.address).toLowerCase().startsWith(number.toLowerCase()+' ')))).map(c=>{
    const isPoi=c.attributes.Addr_type==='POI',isLocality=c.attributes.Addr_type==='Locality';
    const placeName=c.attributes.PlaceName||c.address;
    const label=isPoi?[placeName,c.attributes.Place_addr].filter(Boolean).join(' · '):c.attributes.Match_addr||c.address,postal=canadianPostal(label),mismatch=!!requestedPostal&&!!postal&&requestedPostal!==postal;
    const name=isPoi||isLocality?placeName:label.split(',')[0];return {name,en:name,addressLabel:looksLikeAddress(query)?query:label,providerAddress:label,locality:c.attributes.City||'',coord:[c.location.x,c.location.y],country:esriCountryCodes.get(c.attributes.Country),regionLabel:c.attributes.Region||'',isAddress:!isPoi&&!isLocality,matchNote:isPoi||isLocality?'':c.attributes.Addr_type==='PointAddress'?'Address point — verify entrance':'Address match — verify entrance',postalMismatch:mismatch};
  });
}
function parsePhotonPlaces(data,query){
  const numbered=/^\s*\d+\b/.test(query);
  return (data.features||[]).filter(f=>supportsCountry(f.properties?.countrycode?.toUpperCase())&&f.geometry?.coordinates?.every(Number.isFinite)).map(f=>{
    const p=f.properties,street=p.street||(/street/.test(p.type||'')?p.name:''),name=[p.housenumber,street].filter(Boolean).join(' ')||p.name||p.city||p.postcode;
    const label=[name,p.city,p.state,p.postcode,p.country].filter(Boolean).filter((v,i,a)=>!i||v!==a[i-1]).join(', ');
    return {name,en:name,addressLabel:looksLikeAddress(query)?label:null,coord:f.geometry.coordinates,country:p.countrycode.toUpperCase(),providerAddress:label,locality:p.city||p.town||p.village||'',regionLabel:p.state||'',isAddress:!!street,matchNote:numbered&&!p.housenumber?'Street only — house number not confirmed':''};
  });
}
function localFacilityMatches(query,facilities) {
  const normalize=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\bwassi\b/g,'wasi').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const tokens=normalize(query).split(/\s+/).filter(Boolean);
  if(!tokens.length||tokens.join('').length<3)return [];
  return facilities.filter(f=>f.kind!=='scale'&&tokens.every(token=>normalize(f.name).includes(token))).slice(0,12).map(f=>({...f,en:f.name,regionLabel:f.region||'',matchNote:(f.direction?f.direction+' · ':'')+'Inventory point; verify signed entrance. Operating status is not supplied by this inventory.'}));
}
function tomtomPlacesKey(){
 if(typeof window==='undefined')return '';
 const settings=window.RahyarRoutingSettings;
 return settings?.getProvider()==='tomtom'?settings.getTomTomKey():'';
}
async function lookupTomTomPlaces(query,key,near){
 const params=new URLSearchParams({key,limit:'10',countrySet:Object.keys(supportedGeocodingCountries).join(',')});
 if(near){params.set('lon',near[0]);params.set('lat',near[1]);}
 const response=await getJSON('https://api.tomtom.com/search/2/search/'+encodeURIComponent(query)+'.json?'+params,{},12000);
 return (response.results||[]).flatMap(({address,position,poi,type})=>{
  if(!address||!Number.isFinite(position?.lon)||!Number.isFinite(position?.lat))return [];
  const isAddress=type==='Point Address'||type==='Address Range',name=poi?.name||
    [address.streetNumber,address.streetName].filter(Boolean).join(' ')||address.municipality||address.freeformAddress;
  if(!name)return [];
  return [{name,en:name,coord:[position.lon,position.lat],country:address.countryCode,locality:address.municipality,
   regionLabel:address.countrySubdivision,addressLabel:address.freeformAddress,isAddress,
   matchNote:looksLikeAddress(query)&&!isAddress&&!poi?'Street only — house number not confirmed':''}];
 });
}
async function searchPlaces(){
  if(mapPinLookupPending)return;
  if(pendingMapPin){
    const pin=pendingMapPin;
    setPlaceSearchMode('destination');
    setSearchedDestination(pin);
    return;
  }
  clearTimeout(placeSuggestionTimer);
  const q=$('query').value.trim(),id=++requestId;if(searchKey(q).length<2){$('search-status').textContent='Enter a city, street address or postal code.';return}
  if(placeSearchMode==='watch'&&looksLikeAddress(q)){$('search-status').textContent='Enter a city name for the watchlist.';return}
  $('search').disabled=true;$('results').replaceChildren();$('search-status').textContent='Searching places…';
  try{
    const tomtom=tomtomPlacesKey();
    if(!tomtom&&!looksLikeAddress(q)){let catalog=[];
      try{catalog=await loadCatalog()}catch{}if(id!==requestId)return;
      const local=localCityMatches(q,catalog);
      if(local.length){showCityResults(local);
        $('search-status').textContent=integer(local.length)+' results. Select a match.';
        return}}
    if(!tomtom&&placeSearchMode!=='watch'&&typeof window!=='undefined'){if(!window.RAHYAR_FACILITY_CATALOG&&window.loadFacilityCatalog)try{await window.loadFacilityCatalog();}catch{}if(id!==requestId)return;const facilities=localFacilityMatches(q,window.RAHYAR_FACILITY_CATALOG?.facilities||[]);
      if(facilities.length){showCityResults(facilities);
        $('search-status').textContent=facilities.length+' inventory matches. Verify travel direction and signed entrance; operating status is separate.';
        return;}}
    const matches=await lookupOnlinePlaces(q);
    if(id!==requestId)return;
    showCityResults(matches);
    $('search-status').textContent=matches.length?'Check the address before selecting.':'No matching place found. Check the address or try a nearby street. Online search may be unavailable.';
  }catch(error){
    if(id===requestId)$('search-status').textContent=error.status===401||error.status===403?'TomTom Search API refused the key. Check its permissions.':'TomTom destination search unavailable.';
  }finally{if(id===requestId)$('search').disabled=false}
}

async function lookupOnlinePlaces(q,near,suggestions=false){
    const tomtom=tomtomPlacesKey();if(tomtom)return lookupTomTomPlaces(q,tomtom,near);
    let matches=[];
    if(suggestions||looksLikeAddress(q))try{const params=new URLSearchParams({SingleLine:q,f:'json',sourceCountry:Object.values(supportedGeocodingCountries).join(','),maxLocations:'6',outFields:'Match_addr,Addr_type,Country,City,Region,Postal,AddNum,PlaceName,Place_addr',forStorage:'false'});
      if(near)params.set('location',near.join(','));
      matches=parseAddressCandidates(await getJSON('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?'+params,{},12000),q)}catch{}
    if(!matches.length)try{
      const params=new URLSearchParams({q,limit:'12',lang:'en'});
      if(near){params.set('lon',near[0]);params.set('lat',near[1]);}
      for(const code of Object.keys(supportedGeocodingCountries))params.append('countrycode',code);
      matches=parsePhotonPlaces(await getJSON('https://photon.komoot.io/api/?'+params,{},10000),q);
    }catch{}
    return matches;
}

let placeSuggestionTimer;
let placeSuggestionFlight=null;
function suggestionLocation(){
  return lastPos&&gpsTime&&Date.now()-gpsTime<300000?lastPos:null;
}
function schedulePlaceSuggestions(event){
  if(event.isComposing)return;
  clearTimeout(placeSuggestionTimer);
  const input=$('query'),query=input.value.trim(),revision=++requestId,mode=placeSearchMode;
  $('search').disabled=false;
  $('results').replaceChildren();
  $('search-status').textContent='';
  if(query.length<3||(mode==='watch'&&looksLikeAddress(query))||pendingMapPin)return;
  const near=suggestionLocation();
  placeSuggestionTimer=setTimeout(async()=>{
    if(revision!==requestId)return;
    if(placeSuggestionFlight){placeSuggestionFlight.finally(()=>{if(revision===requestId)schedulePlaceSuggestions({});});return;}
    const matches=placeSuggestionFlight=lookupOnlinePlaces(query,near,mode!=='watch').catch(()=>[]);
    const places=await matches;
    placeSuggestionFlight=null;
    if(revision!==requestId||query!==input.value.trim()||mode!==placeSearchMode||$('nav-search-panel')?.hidden)return;
    const valid=places.filter(place=>typeof place.name==='string'&&place.name&&(mode!=='watch'||(!place.isAddress&&!place.addressLabel))&&!place.postalMismatch&&!place.matchNote?.includes('not confirmed'));
    const exact=place=>Number(searchKey(place.name||'')===searchKey(query));
    valid.sort((a,b)=>exact(b)-exact(a)||(near?hav(near,a.coord)-hav(near,b.coord):0));
    if(!valid.length)return;
    showCityResults(valid.slice(0,6),true);
    $('search-status').textContent='Suggested places';
  },350);
}
