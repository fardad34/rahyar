'use strict';

// The highlighted lane follows the same branch for the sign and the drawing.
const junctionArt={
 exit:{main:'M153 325 L153 158 Q152 100 145 24',branch:'M157 192 Q212 142 246 54',route:'M165 301 L163 213 Q166 185 205 143 Q225 118 244 67'},
 fork:{main:'M146 325 L146 220 Q143 175 83 64',branch:'M146 325 L146 220 Q151 168 224 64',route:'M151 301 L151 222 Q157 169 217 75'},
 merge:{main:'M139 325 L139 65',branch:'M252 325 Q215 239 172 195 Q140 164 139 125',route:'M245 303 Q215 240 169 193 Q143 165 138 131 L138 81'},
 turn:{main:'M151 325 L151 174 M30 170H272',branch:'',route:'M155 301 L155 208 Q155 170 197 170 H252'}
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
  if(gap<100){card.hidden=true;return;}
  const height=Math.min(432,gap);
  card.style.setProperty('--junction-height',height+'px');
  card.style.setProperty('--junction-width',Math.floor(Math.min(tripSheet.getBoundingClientRect().width,height*.94))+'px');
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
   const {main,branch,route}=junctionArt[kind];
   const transform=direction==='left'?'translate(300 0) scale(-1 1)':'';
   const selected=direction==='straight'?'M153 301L153 61':direction==='unknown'?'':route;
   const roads=[main,branch].filter(Boolean);
   const paths=(color,width,dash='')=>roads.map(line=>'<path d="'+line+'" stroke="'+color+'" stroke-width="'+width+'" '+dash+'/>').join('');
   picture.innerHTML='<svg viewBox="0 0 300 325" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'+
    '<defs><linearGradient id="junction-land" x2="0" y2="1"><stop stop-color="#b9daed"/><stop offset=".36" stop-color="#8cae93"/><stop offset="1" stop-color="#446852"/></linearGradient><marker id="seelane-junction-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="2.5" markerHeight="2.5" orient="auto"><path d="M0 0L10 5 0 10 2 5Z" fill="#c7ff7b"/></marker></defs>'+
    '<rect width="300" height="325" fill="url(#junction-land)"/><path d="M0 130L46 94l32 17 48-31 44 22 48-23 82 23v50H0Z" fill="#668f78"/>'+
    '<g fill="none" stroke-linejoin="round" transform="'+transform+'">'+paths('#dce6dc',65)+paths('#273640',60)+paths('#b8c8c7',2,'stroke-dasharray="11 13"')+
    (selected?'<path d="'+selected+'" stroke="#172621" stroke-width="20" stroke-linecap="round"/><path d="'+selected+'" stroke="#c7ff7b" stroke-width="12" stroke-linecap="round" marker-end="url(#seelane-junction-arrow)"/>':'')+'</g></svg>';
  }
  card.hidden=false;
 }
 return {update};
}
