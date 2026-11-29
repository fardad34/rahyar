'use strict';

const junctionArt={
 exit:{branch:'M140 103 Q180 57 247 28',route:'M121 105 Q171 58 235 32'},
 fork:{branch:'M121 105 Q153 60 240 27',route:'M112 105 Q151 61 228 32'},
 merge:{branch:'M250 106 Q162 72 129 39',route:'M234 105 Q155 68 126 39 L125 27'},
 turn:{branch:'M123 105 Q123 65 169 60 L249 56',route:'M112 105 Q110 66 168 56 L236 52'}
};

function createJunctionPreview(turn){
 const card=document.createElement('section');
 card.className='seelane-junction-preview';card.hidden=true;
 card.setAttribute('aria-label','Upcoming junction illustration');

 const sign=document.createElement('div');sign.className='seelane-junction-sign';
 const action=document.createElement('strong'),destination=document.createElement('span');
 sign.append(action,destination);
 const picture=document.createElement('div');picture.className='seelane-junction-art';
 card.append(sign,picture);turn.append(card);

 function update(next,tripSheet){
  if(!next||next.at-progress>650){
   card.hidden=true;return;
  }
  const type=next.speech?.type;
  const kind=({'off ramp':'exit','on ramp':'merge',fork:'fork',merge:'merge','end of road':'turn',turn:'turn'})[type]||(next.speech?.exit?'exit':null);
  if(!kind){card.hidden=true;return;}
  const gap=Math.floor(tripSheet.getBoundingClientRect().top-turn.getBoundingClientRect().bottom)-18;
  if(gap<65){card.hidden=true;return;}
  card.style.setProperty('--junction-height',Math.min(144,gap)+'px');

  const exit=next.speech?.exit;
  const heading=exit?'EXIT '+exit:({exit:'Exit',fork:'Fork',merge:'Merge',turn:'Turn'})[kind];
  if(action.textContent!==heading)action.textContent=heading;
  const name=next.destinations||next.speech?.road||next.instruction||'';
  if(destination.textContent!==name)destination.textContent=name;
  const declared=next.direction||next.speech?.modifier;
  const direction=['left','right','straight'].includes(declared)?declared:'unknown';
  const artwork=kind+':'+direction;
  if(picture.dataset.artwork!==artwork){
   picture.dataset.artwork=artwork;
   const {branch,route}=junctionArt[kind];
   const transform=direction==='left'?'translate(270 0) scale(-1 1)':'';
   const selected=direction==='straight'?'M114 105L125 27':direction==='unknown'?'':route;
   picture.innerHTML='<svg viewBox="0 0 270 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="270" height="110" fill="#afdcf0"/><path d="M0 48L54 31 100 45 157 33 228 39 270 31V110H0Z" fill="#509582"/><path d="M0 62L84 46 176 51 270 45V110H0Z" fill="#3a675d"/><g transform="'+transform+'"><path d="M65 110L112 23H145L185 110Z" fill="#1c3943" stroke="#e4f2e9" stroke-width="2"/><path d="'+branch+'" fill="none" stroke="#e4f2e9" stroke-width="28"/><path d="'+branch+'" fill="none" stroke="#314e53" stroke-width="24"/><path d="M125 102L129 28" fill="none" stroke="#dbe9e3" stroke-width="2" stroke-dasharray="7 5"/><defs><marker id="seelane-junction-arrow" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="2" markerHeight="2" orient="auto"><path d="M0 0L8 4 0 8Z" fill="#c1ff78"/></marker></defs>'+(selected?'<path d="'+selected+'" fill="none" stroke="#12343c" stroke-width="12" stroke-linecap="round"/><path d="'+selected+'" fill="none" stroke="#c1ff78" stroke-width="8" stroke-linecap="round" marker-end="url(#seelane-junction-arrow)"/>':'')+'</g></svg>';
  }
  card.hidden=false;
 }
 return {update};
}
