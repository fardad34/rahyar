'use strict';
// Deterministic retrieval only. No language model or paid inference is activated.
function savedAddressesReply(question) {
 const q=String(question||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک');
 const address=/آدرس|ادرس|نشانی|مقصد|address|place|destination/i.test(q);
 const saved=/ذخیره|سیو|دلخواه|saved|favorites?|bookmarks?/i.test(q);
 if(!address||!saved)return null;
 const fa=/[\u0600-\u06ff]/.test(q);
 return {text:fa?'چت راهیار به فهرست آدرس‌های ذخیره‌شدهٔ تو دسترسی ندارد. فهرست را از «Saved addresses» در منوی جست‌وجو باز کن.':'Ask Rahyar cannot access your saved address list. Open Saved addresses from the search menu.',
  language:fa?'fa-IR':'en',source:'saved addresses'};
}
function answer(question,context={}) {
 const savedReply=savedAddressesReply(question);
 if(savedReply)return savedReply;
 const q=String(question||'').toLowerCase();
 const fa=/[\u0600-\u06ff]/.test(q);
 if(/legal|legality|restriction|مجاز|محدودیت|légal|legalidad|zulässig/.test(q))return {text:'I cannot verify road legality for your truck from the available data. Routing uses your dimensions, but mapped restrictions may be incomplete. Follow posted signs and official restrictions.',source:'limitation'};
 if(/alternative|another route|different route|reroute|مسیر.{0,15}(جایگزین|دیگ|دیگر|جدید)|راه دیگ/i.test(q)){
  return {text:/[\u0600-\u06ff]/.test(q)?'مسیرهای جایگزین را روی نقشه جست‌وجو کنم؟':'Look for alternative routes on the map?',action:'alternatives',source:'map control'};
 }
 if(/night|شب|nuit|noche|nacht|रात/.test(q))return {text:fa?'نقشه را به حالت شب تغییر بدهم؟':'Switch to night map?',action:'night',source:'map control'};
 if(/\b3d\b|سه.?بعدی/.test(q))return {text:fa?'نمای سه‌بعدی را فعال کنم؟':'Enable 3D perspective?',action:'3d',source:'map control'};
 if(/destination|مقصد/.test(q)&&/change|switch|set|تغییر/.test(q))return {text:'Destination changes require your confirmation in the trip planner. I have not changed your destination or route.',source:'confirmation required'};
 if(/weather|temperature|هوا|météo|clima|wetter|मौसम/.test(q))return {text:context.weather||(fa?'پیش‌بینی هوای مقصد در داده‌های فعلی موجود نیست.':'Destination weather is unavailable. No forecast has been invented.'),source:context.weather?'Open-Meteo arrival forecast':'unavailable'};
 if(/border|مرز|frontière|frontera|grenze|सीमा/.test(q))return {text:context.border||'No upcoming boundary has been identified on the loaded route.',source:'loaded route and region boundaries'};
 if(/flying\s*j/.test(q))return {text:context.flyingJ||'No Flying J is identified ahead in the loaded corridor. Coverage may be incomplete.',source:'loaded facility inventory'};
 if(/weigh|inspection|باسکول|بازرسی|pesée|báscula|waage|वजन/.test(q))return {text:context.station||(fa?'ایستگاه بازرسی یا باسکول دولتی در داده‌های فعلی مسیر پیدا نشد. وضعیت فعالیت نامشخص است.':'No relevant government station is identified ahead. Operational status is Unknown.'),source:'loaded government inventory and driver observations'};
 if(/truck stop|fuel|استراحت|سوخت|relais|combustible|rast|ईंधन/.test(q))return {text:context.stops||'No relevant stops have been identified in the loaded data.',source:'loaded facility inventory'};
 return {text:fa?'در حالت داده‌های سفر پاسخی برای این سؤال ندارم. می‌توانی دربارهٔ مرز بعدی، جایگاه سوخت، باسکول، هوای مقصد یا تنظیمات نقشه بپرسی. پاسخ‌ها بر اساس داده‌های موجود سفرند.':'Trip data mode has no answer to that question. I can look up the next border, Flying J, weigh station, destination weather, or map controls from loaded trip data. A language model is not connected.',source:'data assistant'};
}
if(typeof module!=='undefined'&&module.exports)module.exports={answer};
else {window.RahyarAnswerFromTrip=answer;window.RahyarSavedAddressesReply=savedAddressesReply;}
