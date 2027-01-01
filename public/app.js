/* module 01-core.js — loaded only as part of the concatenated app.js */
window.__booted=true;
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// v34: explicit Persian digits + Persian thousands separator (U+066C) so output never depends on locale data.
const FA_DIGITS='۰۱۲۳۴۵۶۷۸۹';
const faNum=s=>String(s??'').replace(/[0-9]/g,d=>FA_DIGITS[+d]).replace(/[٠-٩]/g,d=>FA_DIGITS['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]);
function groupDigits(intPart){return intPart.replace(/\B(?=(\d{3})+(?!\d))/g,'\u066C');}
function fmtNum(n,maxFrac=3){
  let v=Number(n||0); if(!Number.isFinite(v)) v=0;
  const neg=v<0; v=Math.abs(v);
  let [ip,fp]=v.toFixed(maxFrac).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'').split('.');
  if(ip==='') ip='0';
  const out=groupDigits(ip)+(fp?'\u066B'+fp:'');
  return (neg&&/[1-9]/.test(out)?'\u2212':'')+faNum(out);
}
const fmt=n=>fmtNum(n,3);
const kg=g=>fmtNum((Number(g)||0)/1000,3);
const faDigits=s=>String(s??'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const normalizeCode=s=>faDigits(s).replace(/ي/g,'ی').replace(/ك/g,'ک').trim().replace(/\s+/g,' ').toUpperCase();
function num(s){
  if(typeof s==='number') return s;
  let t=faDigits(s).replace(/\u2212/g,'-').replace(/[\u00A0\u200C\u200F\u202A-\u202E\s]/g,'').replace(/\u066B/g,'.').replace(/\u066C/g,',');
  if(!t) return 0;
  const commas=(t.match(/,/g)||[]).length;
  if(commas>1||(commas===1&&t.includes('.'))){
    t=t.replace(/,/g,'');
  }else if(commas===1){
    if(/^[+-]?0,\d+$/.test(t)) t=t.replace(',','.');
    else if(/^[+-]?\d{1,3},\d{3}$/.test(t)) t=t.replace(',','');
    else t=t.replace(',','.');
  }
  return Number(t);
}
let S=null, page='home', reportMonth='', calMonth='', search='', filters={}, offlineMode=false;
// Refresh/reopen route restore: the APK and the installed PWA open at '/'
// (no hash), so the current page is also kept in localStorage and restored
// before the first render. Only the route name is stored — never any
// personal/investment data — and owner/admin routes are re-checked against
// the signed-in user after load (rasinGuardRouteForUser).
const RASIN_ROUTE_KEY='rasinCurrentRoute';
const RASIN_MAIN_PAGES=['home','register','columns','projects','report','calendar','expenses','attendance','invoices','payments','notes','compare','settings','support'];
function rasinValidRoute(h){
  h=String(h||''); if(!h.startsWith('#')||h.length<2||h.length>140) return '';
  const p=h.slice(1);
  if(RASIN_MAIN_PAGES.includes(p)||p==='personal'||p==='investments'||p==='my-investments') return h;
  if(/^personal\/person\/[^/\s]+$/.test(p)) return h;
  if(/^investments\/partner\/[123]$/.test(p)) return h;
  if(/^investment\/[^/\s]+$/.test(p)) return h;
  return '';
}
function rasinSaveRoute(h){
  try{ const v=rasinValidRoute(String(h||'').startsWith('#')?h:'#'+h); if(v) localStorage.setItem(RASIN_ROUTE_KEY,v); }catch{}
}
function rasinClearRoute(){ try{ localStorage.removeItem(RASIN_ROUTE_KEY); }catch{} }
window.__rasinSaveRoute=rasinSaveRoute;
window.__rasinClearRoute=rasinClearRoute;
function rasinGuardRouteForUser(){
  try{
    const h=rasinValidRoute(location.hash||'');
    let bad=false;
    if(h==='#personal'||h.indexOf('#personal/')===0||h==='#my-investments'){ if(!isPrimaryMe()) bad=true; }
    else if(h==='#investments'||h.indexOf('#investments/')===0||h.indexOf('#investment/')===0){ if(!isAdmin()) bad=true; }
    if(bad){
      rasinSaveRoute('#home');
      try{ history.replaceState(null,'','#home'); }catch{}
      page='home';
    }
  }catch{}
}
let rasinRouteRestored=false;
try{
  const _curHash=String(location.hash||'');
  if(rasinValidRoute(_curHash)) rasinSaveRoute(_curHash);
  else{
    let _stored=''; try{ _stored=rasinValidRoute(localStorage.getItem(RASIN_ROUTE_KEY)||''); }catch{}
    if(_stored){ try{ history.replaceState(null,'',_stored); }catch{ location.hash=_stored; } rasinRouteRestored=true; }
  }
  try{ const _navT=((performance.getEntriesByType&&performance.getEntriesByType('navigation')[0])||{}).type; if(_navT==='reload') rasinRouteRestored=true; }catch{}
  if(rasinRouteRestored) document.documentElement.classList.add('rs-route-restored');
}catch{}
try{const _hp=String(location.hash||'').slice(1).split('?')[0];if(RASIN_MAIN_PAGES.includes(_hp))page=_hp;}catch{}
// Preview channel: the Worker injects these meta tags ONLY into the HTML it
// serves to an admin session that turned the preview channel on. Every other
// request has no tags and stays on the stable shell and stable version.
const PREVIEW_META=(()=>{try{const c=document.querySelector('meta[name="rasin-channel"]');const v=document.querySelector('meta[name="rasin-preview-version"]');return (c&&c.content==='preview'&&v&&v.content)?{channel:'preview',version:String(v.content)}:{channel:'stable',version:''};}catch{return {channel:'stable',version:''};}})();
const IS_PREVIEW_SHELL=PREVIEW_META.channel==='preview';
let expFilters={q:'',month:'',payer:'',project:''}, editingExpenseId=null;
let payFilters={month:'',invoice:'',partner:'',kind:'',payoutMonth:''}, editingPaymentId=null;
let attFilters={month:'',partner:'',status:''}, attDayDate='', attSaveChain=Promise.resolve(), quickRegisterDate='';
// Offline support: the last successfully loaded state is kept on this phone
// so the app still opens when the server is unreachable, and new columns
// recorded offline wait in a queue that is sent automatically (with the
// same idempotency key, so a retry can never create a duplicate) as soon
// as the connection works again. First login on a phone still needs
// internet. Cached state is cleared on logout and when the server says
// the session is no longer valid.
// v41: offline queue and cached state live in IndexedDB (localStorage is only the
// one-time migration source and the fallback if IndexedDB cannot be opened).
const OFFLINE_STATE_KEY='rasin_offline_state_v1', OFFLINE_QUEUE_KEY='rasin_offline_queue_v1', OFFLINE_FAILED_KEY='rasin_offline_failed_v1', OFFLINE_IDMAP_KEY='rasin_offline_idmap_v1', PHOTO_QUEUE_KEY='rasin_photo_queue_v1';
const OFFLINE_KV_KEYS=[OFFLINE_STATE_KEY,OFFLINE_QUEUE_KEY,OFFLINE_FAILED_KEY,OFFLINE_IDMAP_KEY,PHOTO_QUEUE_KEY];
const LEGACY_KEYS={boxOfflineState:OFFLINE_STATE_KEY,boxOfflineQueue:OFFLINE_QUEUE_KEY,boxOfflineFailed:OFFLINE_FAILED_KEY};
let offlineSavedAt=null;
let lastStateSyncAt=null;
let storageWarnAt=0;
const memKV=Object.create(null);
let idbReady=false, idbHandle=null;
function safeSetStorage(key,val){
  try{ localStorage.setItem(key,val); return true; }
  catch(e){ warnStorage(e); return false; }
}
function warnStorage(e){
  const t=Date.now();
  if(t-storageWarnAt>20000){
    storageWarnAt=t;
    const quota=!!e&&(e.name==='QuotaExceededError'||e.name==='NS_ERROR_DOM_QUOTA_REACHED'||e.code===22||e.code===1014);
    const msg=quota?'حافظه مرورگر پر شده و امکان ذخیره آفلاین نیست. لطفاً به اینترنت وصل شوید تا تغییرات همگام شوند و برنامه را نبندید.'
                   :'ذخیره اطلاعات روی این مرورگر ممکن نشد. اگر آفلاین ثبت می‌کنید، قبل از بستن برنامه به اینترنت وصل شوید.';
    try{ if(typeof toast==='function'&&document.getElementById('toast')) toast(msg,'error'); else console.warn(msg); }catch{}
  }
}
function idbOpen(){
  return new Promise((resolve,reject)=>{
    if(!('indexedDB' in window)) return reject(new Error('no idb'));
    const req=indexedDB.open('rasin-offline',1);
    req.onupgradeneeded=()=>{ const db=req.result; if(!db.objectStoreNames.contains('kv')) db.createObjectStore('kv'); };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error('idb'));
  });
}
function idbGet(db,key){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('kv','readonly');
    const r=tx.objectStore('kv').get(key);
    r.onsuccess=()=>resolve(r.result===undefined?null:r.result);
    r.onerror=()=>reject(r.error);
  });
}
function idbPut(db,key,val){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('kv','readwrite');
    tx.objectStore('kv').put(val,key);
    tx.oncomplete=()=>resolve(true);
    tx.onerror=()=>reject(tx.error||new Error('idb put'));
    tx.onabort=()=>reject(tx.error||new Error('idb abort'));
  });
}
function idbDel(db,key){
  return new Promise(resolve=>{
    try{
      const tx=db.transaction('kv','readwrite');
      tx.objectStore('kv').delete(key);
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>resolve();
      tx.onabort=()=>resolve();
    }catch{ resolve(); }
  });
}
async function bootStorage(){
  try{
    for(const [oldK,newK] of Object.entries(LEGACY_KEYS)){
      const v=localStorage.getItem(oldK);
      if(v!==null && localStorage.getItem(newK)===null){
        try{ localStorage.setItem(newK,v); localStorage.removeItem(oldK); }catch{}
      } else if(v!==null){
        try{ localStorage.removeItem(oldK); }catch{}
      }
    }
  }catch{}
  try{ idbHandle=await idbOpen(); idbReady=true; }
  catch(e){ idbReady=false; console.warn('IndexedDB unavailable', e); }
  for(const k of OFFLINE_KV_KEYS){
    let val=null, canRemoveLS=false;
    if(idbReady){ try{ val=await idbGet(idbHandle,k); if(val!=null) canRemoveLS=true; }catch{ val=null; } }
    if(val==null){
      try{ val=localStorage.getItem(k); }catch{ val=null; }
      if(val!=null && idbReady){
        try{ await idbPut(idbHandle,k,val); canRemoveLS=true; }catch{ canRemoveLS=false; }
      }
    }
    if(val!=null) memKV[k]=String(val);
    if(idbReady && canRemoveLS){ try{ localStorage.removeItem(k); }catch{} }
  }
}
function writeKV(key,val){
  const text=String(val);
  if(idbReady&&idbHandle){
    memKV[key]=text;
    idbPut(idbHandle,key,text).catch(e=>{
      if(!safeSetStorage(key,text)) warnStorage(e);
    });
    return true;
  }
  if(!safeSetStorage(key,text)) return false;
  memKV[key]=text;
  return true;
}
// Queue writes must not report success until the bytes are actually committed.
async function writeKVCommitted(key,val){
  const text=String(val);
  const had=Object.prototype.hasOwnProperty.call(memKV,key);
  const prev=had?memKV[key]:undefined;
  memKV[key]=text;
  try{
    if(idbReady&&idbHandle){
      try{ await idbPut(idbHandle,key,text); return true; }
      catch(e){
        if(safeSetStorage(key,text)) return true;
        if(had) memKV[key]=prev; else delete memKV[key];
        warnStorage(e);
        return false;
      }
    }
    if(!safeSetStorage(key,text)){
      if(had) memKV[key]=prev; else delete memKV[key];
      return false;
    }
    return true;
  }catch(e){
    if(had) memKV[key]=prev; else delete memKV[key];
    warnStorage(e);
    return false;
  }
}
function deleteKV(key){
  delete memKV[key];
  try{ localStorage.removeItem(key); }catch{}
  if(idbReady&&idbHandle) idbDel(idbHandle,key);
}
// Native offline replay (APK 3.4): inside the Android shell the page mirrors
// its current queues into app-private native storage after every queue write.
// NativeSyncJob (JobScheduler, network constraint) replays that mirror with
// the same payloads and Idempotency-Key values when connectivity returns,
// even if the WebView process was killed. IndexedDB stays authoritative: on
// the next load the page applies the native outcomes (sent keys removed,
// failures parked, new ids mapped), clears them, and mirrors again. The PWA
// service-worker path is untouched and remains the fallback.
function nativeSyncBridge(){
  try{ return (window.RasinNative&&typeof window.RasinNative.mirrorSync==='function')?window.RasinNative:null; }catch{ return null; }
}
function mirrorQueuesToNative(){
  const b=nativeSyncBridge(); if(!b||!S||!S.me||!S.me.email) return;
  try{
    b.mirrorSync(JSON.stringify({
      owner:S.me.email,
      ops:offlineQueue().filter(i=>i.owner===S.me.email),
      photos:photoQueue().filter(i=>i.owner===S.me.email),
      idMap:offlineIdMap()
    }));
  }catch{}
}
function reconcileNativeSyncOutcomes(){
  const b=nativeSyncBridge(); if(!b||!S||!S.me||!S.me.email||typeof b.nativeSyncOutcomes!=='function') return;
  let outcome=null;
  try{ outcome=JSON.parse(b.nativeSyncOutcomes()||'{}'); }catch{ return; }
  if(!outcome||typeof outcome!=='object') return;
  const sentOps=new Set(outcome.sentOpKeys||[]);
  const sentPhotos=new Set(outcome.sentPhotoKeys||[]);
  const failedOps=Array.isArray(outcome.failedOps)?outcome.failedOps:[];
  const failedPhotos=Array.isArray(outcome.failedPhotos)?outcome.failedPhotos:[];
  const incomingMap=(outcome.idMap&&typeof outcome.idMap==='object'&&!Array.isArray(outcome.idMap))?outcome.idMap:{};
  if(!sentOps.size&&!sentPhotos.size&&!failedOps.length&&!failedPhotos.length&&!Object.keys(incomingMap).length) return;
  const me=S.me.email;
  saveOfflineIdMap({...offlineIdMap(),...incomingMap});
  if(sentOps.size||failedOps.length){
    const failedKeys=new Set(failedOps.map(f=>f&&f.item?f.item.key:null).filter(Boolean));
    saveOfflineQueue(offlineQueue().filter(i=>i.owner!==me||(!sentOps.has(i.key)&&!failedKeys.has(i.key))));
  }
  if(sentPhotos.size||failedPhotos.length){
    const failedKeys=new Set(failedPhotos.map(f=>f&&f.item?(f.item.idempotencyKey||f.item.key):null).filter(Boolean));
    savePhotoQueue(photoQueue().filter(i=>i.owner!==me||(!sentPhotos.has(i.idempotencyKey||i.key)&&!failedKeys.has(i.idempotencyKey||i.key))));
  }
  if(failedOps.length||failedPhotos.length){
    const failed=offlineFailed();
    const park=(item,error,status,isPhoto)=>{
      const key=item&&(item.key||item.idempotencyKey);
      if(!key||failed.some(f=>(f.key||f.idempotencyKey)===key)) return;
      const clean={...item}; delete clean._attempts;
      failed.unshift({...clean,kind:isPhoto?'photo':'op',actionLabel:isPhoto?'آپلود عکس':offlineActionLabel(clean.type||''),summary:isPhoto?'':offlinePayloadSummary(clean),error:error||'ارسال نشد',status:status||0,failedAt:Date.now()});
    };
    for(const f of failedOps) if(f&&f.item) park(f.item,f.error,f.status,false);
    for(const f of failedPhotos) if(f&&f.item) park(f.item,f.error,f.status,true);
    saveOfflineFailed(failed);
  }
  try{ if(typeof b.clearNativeSyncOutcomes==='function') b.clearNativeSyncOutcomes(); }catch{}
  mirrorQueuesToNative();
}
const readJSON=(k,f)=>{
  try{
    const raw=(k in memKV)?memKV[k]:localStorage.getItem(k);
    if(raw==null||raw==='') return f;
    const v=JSON.parse(raw);
    return v??f;
  }catch{return f;}
};
const offlineQueue=()=>{const q=readJSON(OFFLINE_QUEUE_KEY,[]);return Array.isArray(q)?q:[];};
const saveOfflineQueue=q=>{const r=writeKV(OFFLINE_QUEUE_KEY,JSON.stringify(q));mirrorQueuesToNative();return r;};
const offlineFailed=()=>{const q=readJSON(OFFLINE_FAILED_KEY,[]);return Array.isArray(q)?q:[];};
const saveOfflineFailed=list=>writeKV(OFFLINE_FAILED_KEY,JSON.stringify(list));
const offlineIdMap=()=>{const m=readJSON(OFFLINE_IDMAP_KEY,{});return m&&typeof m==='object'&&!Array.isArray(m)?m:{};};
const saveOfflineIdMap=m=>{const r=writeKV(OFFLINE_IDMAP_KEY,JSON.stringify(m));mirrorQueuesToNative();return r;};
const photoQueue=()=>{const q=readJSON(PHOTO_QUEUE_KEY,[]);return Array.isArray(q)?q:[];};
const savePhotoQueue=q=>{const r=writeKV(PHOTO_QUEUE_KEY,JSON.stringify(q));mirrorQueuesToNative();return r;};
// Column photos are queued durably (IndexedDB) BEFORE any upload attempt, so
// closing the app or a failed upload never silently loses them. An item is
// removed only after the server confirms the photo row was stored.
async function queueColumnPhotos(columnId,photos){
  const items=photos.map(ph=>{const key=ph.idempotencyKey||ph.key||crypto.randomUUID();ph.idempotencyKey=key;ph.key=key;return {key,idempotencyKey:key,columnId,mimeType:ph.mimeType,dataBase64:ph.dataBase64,name:ph.name||'photo.jpg',owner:S.me.email,queuedAt:Date.now()};});
  const q=[...photoQueue(),...items];
  if(!(await writeKVCommitted(PHOTO_QUEUE_KEY,JSON.stringify(q)))) return null;
  if(typeof mirrorQueuesToNative==='function') mirrorQueuesToNative();
  requestBackgroundSync();
  return items;
}
let flushingPhotos=false;
async function flushPhotoQueue(){
  if(flushingPhotos||!S||offlineMode||navigator.onLine===false) return {uploaded:0,remaining:photoQueue().filter(i=>i.owner===S?.me?.email).length};
  flushingPhotos=true;
  if(typeof reconcileNativeSyncOutcomes==='function') reconcileNativeSyncOutcomes();
  let uploaded=0;
  try{
    const idMap=offlineIdMap();
    for(const item of photoQueue().filter(i=>i.owner===S.me.email)){
      const columnId=idMap[item.columnId]||item.columnId;
      if(isLocalId(columnId)) continue; // column not synced yet; retry after syncQueue
      try{
        await uploadColumnPhoto(columnId,item);
        savePhotoQueue(photoQueue().filter(i=>i.key!==item.key));
        uploaded++;
      }catch(e){ /* stays queued; retried on next load/online */ }
    }
  }finally{ flushingPhotos=false; }
  if(uploaded) await load();
  if(S&&myPhotoQueue().length&&!offlineMode) scheduleSyncRetry();
  return {uploaded,remaining:photoQueue().filter(i=>i.owner===S.me.email).length};
}
const myPendingQueue=()=>S?offlineQueue().filter(i=>i.owner===S.me.email):[];
const myFailedQueue=()=>S?offlineFailed().filter(i=>!i.owner||i.owner===S.me.email):[];
const myPhotoQueue=()=>S?photoQueue().filter(i=>i.owner===S.me.email):[];
const OFFLINE_CACHE_TTL_MS=48*60*60*1000;
// Actions that can be recorded offline and replayed later (idempotent thanks to idempotency-key).
const OFFLINE_QUEUEABLE=new Set(['column.create','column.update','column.status','expense.create','expense.update','attendance.upsert','note.create','note.update','phase.create','priority.create','project.create','project.update','payment.create','payment.delete','payout.create']);
const ACTION_STALL_MS=8000;
const ONLINE_ONLY_MSG='این عملیات نیاز به اینترنت دارد';
const isLocalId=id=>typeof id==='string'&&id.startsWith('local-');
const newLocalId=()=>'local-'+crypto.randomUUID();
function isRetryableOfflineStatus(status){
  return status===0||status===401||status===408||status===429||status>=500;
}
function offlineActionLabel(type){
  const labels={'column.create':'ثبت ستون','column.update':'ویرایش ستون','column.status':'تغییر وضعیت ستون','expense.create':'ثبت هزینه','expense.update':'ویرایش هزینه','attendance.upsert':'ثبت حضور و غیاب','note.create':'ثبت یادداشت','note.update':'ویرایش یادداشت','phase.create':'افزودن فاز','priority.create':'افزودن اولویت','project.create':'ساخت پروژه','project.update':'ویرایش پروژه','payment.create':'ثبت دریافتی','payment.delete':'حذف دریافتی','payout.create':'ثبت پرداخت سهم/مساعده','ticket.create':'ثبت تیکت پشتیبانی'};
  return labels[type]||type||'عملیات آفلاین';
}
function offlinePayloadSummary(item){
  const p=item?.payload||{};
  const parts=[];
  if(p.code)parts.push('کد '+p.code);
  if(p.name)parts.push(p.name);
  if(p.description)parts.push(p.description);
  if(p.subject)parts.push(p.subject);
  if(p.body)parts.push(String(p.body).slice(0,40));
  if(p.amount!==undefined&&p.amount!=='')parts.push(fmt(p.amount)+' تومان');
  if(p.weight_kg!==undefined&&p.weight_kg!=='')parts.push(p.weight_kg+' کیلو');
  const d=p.work_date||p.exp_date||p.att_date||p.note_date||p.pay_date;
  if(d)parts.push(datePlain(d));
  return parts.join(' • ');
}
let cacheStateTimer=null, cacheStateIsIdle=false;
function cancelCacheStateTimer(){
  if(cacheStateTimer==null) return;
  if(cacheStateIsIdle && window.cancelIdleCallback){ try{ cancelIdleCallback(cacheStateTimer); }catch{} }
  else clearTimeout(cacheStateTimer);
  cacheStateTimer=null; cacheStateIsIdle=false;
}
function sanitizeStateForOffline(d){
  if(!d||typeof d!=='object') return d;
  const out={...d,backups:[],events:[]};
  delete out.activeSessions;
  return out;
}
function cacheState(d){
  // Stringifying the whole state synchronously froze the first paint after
  // every load; defer it to idle time. The in-memory state is already live.
  cancelCacheStateTimer();
  const snap=sanitizeStateForOffline(d);
  const cursorStamp=lastStateSyncAt;
  const write=()=>{ cacheStateTimer=null; cacheStateIsIdle=false; if(!writeKV(OFFLINE_STATE_KEY,JSON.stringify({savedAt:Date.now(),state:snap,stateCursor:cursorStamp}))) warnStorage(); };
  if(window.requestIdleCallback){ cacheStateIsIdle=true; cacheStateTimer=requestIdleCallback(write,{timeout:2000}); }
  else{ cacheStateIsIdle=false; cacheStateTimer=setTimeout(write,0); }
}
const STATE_ARRAYS=['users','archivedProjects','projects','project_parts','phases','priorities','columns','payments','payouts','expenses','attendance','notes','invoices','invoiceColumns','backups','events'];
// A cached snapshot must have every list the pages iterate, otherwise rendering
// throws and the app stays stuck on the loading screen.
function normalizeState(st){
  if(!st||typeof st!=='object'||!st.me||typeof st.me!=='object')return null;
  for(const k of STATE_ARRAYS){ if(!Array.isArray(st[k])) st[k]=[]; }
  if(!st.summary||typeof st.summary!=='object') st.summary={totalAmount:0,totalGrams:0,shares:[0,0,0]};
  if(!Array.isArray(st.summary.shares)) st.summary.shares=[0,0,0];
  return st;
}
function cachedState(){
  const c=readJSON(OFFLINE_STATE_KEY,null);
  if(!c||typeof c!=='object') return null;
  const savedAt=Number(c.savedAt||0);
  if(!savedAt || (Date.now()-savedAt)>OFFLINE_CACHE_TTL_MS){ clearCachedState(); return null; }
  const st=normalizeState(c.state);
  return st?{...c,state:st}:null;
}
function clearCachedState(){ cancelCacheStateTimer(); deleteKV(OFFLINE_STATE_KEY); }
const STATE_DELTA_SKEW_MS=2*60*1000, STATE_DELTA_LIMIT=500;
function stateDeltaSort(rows,keys){
  return [...rows].sort((a,b)=>{ for(const k of keys){ const av=a?.[k],bv=b?.[k]; if(av===bv)continue; if(av==null)return 1; if(bv==null)return -1; return av<bv?1:-1; } return 0; });
}
// Merge an opt-in delta payload (changed/deleted rows + full sections) onto a
// previous server state. Returns null on any shape doubt; caller falls back
// to the plain full /api/state load. Column photos are always rebuilt from
// the full metadata list because photo deletions have no tombstone.
function applyStateDelta(prev,d){
  if(!prev||typeof prev!=='object'||!d||d.delta!==true) return null;
  const out={...prev};
  for(const k of ['me','users','push','previewChannel','summary']) if(d[k]!==undefined) out[k]=d[k];
  if(d.activeSessions!==undefined) out.activeSessions=d.activeSessions; else delete out.activeSessions;
  if(d.externalBackup!==undefined) out.externalBackup=d.externalBackup; else delete out.externalBackup;
  if(d.backupHealth!==undefined) out.backupHealth=d.backupHealth; else delete out.backupHealth;
  const full=d.full||{};
  for(const k of ['projects','archivedProjects','project_parts','phases','priorities','invoiceColumns','backups','events']) if(Array.isArray(full[k])) out[k]=full[k];
  const changed=d.changed||{}, deleted=d.deleted||{};
  const mergeRows=(key,sortKeys)=>{
    const del=new Set(Array.isArray(deleted[key])?deleted[key]:[]);
    const byId=new Map();
    for(const r of (Array.isArray(out[key])?out[key]:[])) if(r&&r.id!==undefined&&!del.has(r.id)) byId.set(r.id,r);
    for(const r of (Array.isArray(changed[key])?changed[key]:[])) if(r&&r.id!==undefined) byId.set(r.id,r);
    out[key]=stateDeltaSort([...byId.values()],sortKeys);
  };
  mergeRows('payments',['pay_date','created_at']);
  mergeRows('payouts',['pay_date','created_at']);
  mergeRows('expenses',['exp_date','created_at']);
  mergeRows('attendance',['att_date']);
  mergeRows('notes',['note_date','created_at']);
  mergeRows('invoices',['created_at']);
  const delCols=new Set(Array.isArray(deleted.columns)?deleted.columns:[]);
  const colById=new Map();
  for(const c of (Array.isArray(out.columns)?out.columns:[])) if(c&&c.id!==undefined&&!delCols.has(c.id)) colById.set(c.id,c);
  for(const c of (Array.isArray(changed.columns)?changed.columns:[])){ if(!c||c.id===undefined)continue; const prevCol=colById.get(c.id); colById.set(c.id,{...c,photos:prevCol&&Array.isArray(prevCol.photos)?prevCol.photos:[]}); }
  if(Array.isArray(full.columnPhotos)){
    const photosByCol=new Map();
    for(const ph of full.columnPhotos){ if(!ph||!ph.id)continue; const item={id:ph.id,url:'/api/column-photos/'+ph.id,mimeType:ph.mime_type,sizeBytes:Number(ph.size_bytes||0),createdAt:ph.created_at}; const arr=photosByCol.get(ph.column_id)||[]; arr.push(item); photosByCol.set(ph.column_id,arr); }
    for(const c of colById.values()) c.photos=photosByCol.get(c.id)||[];
  }
  out.columns=stateDeltaSort([...colById.values()],['work_date','created_at']);
  return normalizeState(out);
}
function notifySwClearUserCaches(){
  try{
    if(navigator.serviceWorker&&navigator.serviceWorker.controller){
      navigator.serviceWorker.controller.postMessage({type:'CLEAR_USER_CACHES'});
    }
  }catch{}
}
function clearOfflineAuthData(){
  // Explicit logout / expired session: remove cached data of this account from the device.
  // The local-id map is kept while items are still queued: their creates may
  // already be on the server, and dependents can only resolve after re-login.
  clearCachedState();
  if(!offlineQueue().length) deleteKV(OFFLINE_IDMAP_KEY);
  try{localStorage.removeItem('lastColumn');}catch{}
  notifySwClearUserCaches();
}
async function queueOfflineItem(type,payload,key,localId){
  const q=offlineQueue();
  const item={key:key||crypto.randomUUID(),type,payload,owner:S.me.email,queuedAt:Date.now()};
  if(localId)item.localId=localId;
  q.push(item);
  if(!(await writeKVCommitted(OFFLINE_QUEUE_KEY,JSON.stringify(q)))) return null;
  if(typeof mirrorQueuesToNative==='function') mirrorQueuesToNative();
  requestBackgroundSync();
  return item;
}
// Ask the browser to wake the service worker when connectivity returns, so
// queued items also sync when the app window is already closed (installed
// PWA). Feature-detected: Android WebView may have no SyncManager at all, in
// which case this is a no-op and the page resume triggers remain the path.
async function requestBackgroundSync(){
  try{
    if(!('serviceWorker' in navigator)) return;
    const reg=await navigator.serviceWorker.getRegistration('/');
    if(!reg) return;
    if('sync' in reg){ try{ await reg.sync.register('rasin-offline-sync'); }catch{} }
    if('periodicSync' in reg){
      try{
        const st=navigator.permissions?await navigator.permissions.query({name:'periodic-background-sync'}):null;
        if(!st||st.state==='granted') await reg.periodicSync.register('rasin-offline-periodic',{minInterval:12*60*60*1000});
      }catch{}
    }
  }catch{}
}
function queueColumn(payload){ return queueOfflineItem('column.create',payload); }
const pendingBadge=x=>x&&x._pending?' <span class="badge badge-pending">⏳ در صف ارسال</span>':'';
function resolveLocalId(id,map){ let n=0; while(isLocalId(id)&&map[id]&&n++<10) id=map[id]; return id; }
function resolvePayloadIds(p,map){
  const out={...p};
  for(const k of ['id','project_id','phase_id','priority_id','invoice_id']) if(isLocalId(out[k])) out[k]=resolveLocalId(out[k],map);
  return out;
}
function recalcSummary(){
  if(!S||!Array.isArray(S.columns))return;
  const total=S.columns.reduce((s,c)=>s+Number(c.amount||0),0);
  S.summary={...(S.summary||{}),totalAmount:total,totalGrams:S.columns.reduce((s,c)=>s+Number(c.weight_grams||0),0),shares:splitShares(total)};
}
const monthOfDate=d=>String(d||'').slice(0,7);
function localAmount(weightKg,price){
  const grams=Math.round(Number(weightKg||0)*1000);
  return {grams,amount:Math.round(grams*Number(price||0)/1000)};
}
// Applies one queued action to the in-memory state so the user sees it immediately.
function applyOptimistic(type,p,localId){
  if(!S)return;
  const t=Date.now();
  const id=localId||newLocalId();
  switch(type){
    case 'column.create':{
      const proj=S.projects.find(x=>x.id===p.project_id);
      const price=Number(proj?.price_per_kg||0);
      const {grams,amount}=localAmount(p.weight_kg,price);
      S.columns.unshift({id,project_id:p.project_id,phase_id:p.phase_id||null,priority_id:p.priority_id||null,code:String(p.code||'').trim(),code_norm:normalizeCode(p.code),weight_grams:grams,price_per_kg:price,amount,work_date:p.work_date,work_month:monthOfDate(p.work_date),status:p.status||'assembled',note:p.note||'',created_by:S.me.email,created_at:t,updated_at:t,_pending:true});
      recalcSummary(); break;
    }
    case 'column.update':{
      const c=S.columns.find(x=>x.id===p.id); if(!c)break;
      const proj=S.projects.find(x=>x.id===p.project_id);
      const price=(p.project_id!==c.project_id&&proj)?Number(proj.price_per_kg):Number(c.price_per_kg||proj?.price_per_kg||0);
      const {grams,amount}=localAmount(p.weight_kg,price);
      Object.assign(c,{project_id:p.project_id,phase_id:p.phase_id||null,priority_id:p.priority_id||null,code:String(p.code||'').trim(),code_norm:normalizeCode(p.code),weight_grams:grams,price_per_kg:price,amount,work_date:p.work_date,work_month:monthOfDate(p.work_date),status:p.status||c.status||'assembled',note:p.note??c.note??'',_pending:true});
      recalcSummary(); break;
    }
    case 'column.status':{ const c=S.columns.find(x=>x.id===p.id); if(c){c.status=p.status;c._pending=true;} break; }
    case 'expense.create':
      S.expenses.unshift({id,exp_date:p.exp_date,exp_month:monthOfDate(p.exp_date),description:p.description||'',amount:Number(p.amount||0),payer:p.payer||'shared',project_id:p.project_id||null,note:p.note||'',created_by:S.me.email,created_at:t,_pending:true}); break;
    case 'expense.update':{ const e=S.expenses.find(x=>x.id===p.id); if(e)Object.assign(e,{exp_date:p.exp_date,exp_month:monthOfDate(p.exp_date),description:p.description||'',amount:Number(p.amount||0),payer:p.payer||'shared',project_id:p.project_id||null,note:p.note||'',_pending:true}); break; }
    case 'attendance.upsert':{
      const slot=Number(p.partner_slot);
      const a=S.attendance.find(x=>x.att_date===p.att_date&&Number(x.partner_slot)===slot);
      if(a)Object.assign(a,{status:p.status,note:p.note||'',_pending:true});
      else S.attendance.unshift({id,att_date:p.att_date,att_month:monthOfDate(p.att_date),partner_slot:slot,status:p.status,note:p.note||'',created_by:S.me.email,created_at:t,_pending:true});
      break;
    }
    case 'note.create':
      S.notes.unshift({id,note_date:p.note_date,note_month:monthOfDate(p.note_date),body:p.body||'',created_by:S.me.email,created_at:t,_pending:true}); break;
    case 'note.update':{ const n=S.notes.find(x=>x.id===p.id); if(n)Object.assign(n,{note_date:p.note_date,note_month:monthOfDate(p.note_date),body:p.body||'',_pending:true}); break; }
    case 'phase.create':
      S.phases.push({id,project_id:p.project_id,name:p.name||'',expected_count:p.expected_count||null,sort_order:Number(p.sort_order||0),created_at:t,_pending:true}); break;
    case 'priority.create':{
      const ph=S.phases.find(x=>x.id===p.phase_id);
      S.priorities.push({id,project_id:ph?.project_id||p.project_id||null,phase_id:p.phase_id,name:p.name||'',expected_count:p.expected_count||null,sort_order:0,created_at:t,_pending:true}); break;
    }
    case 'project.create':
      S.projects.push({id,name:p.name||'',price_per_kg:Number(p.price||0),archived:0,created_at:t,_pending:true}); break;
    case 'project.update':{ const pr=S.projects.find(x=>x.id===p.id); if(pr)Object.assign(pr,{name:p.name||pr.name,price_per_kg:Number(p.price||pr.price_per_kg),_pending:true}); break; }
    case 'payment.create':
      S.payments.unshift({id,amount:Number(p.amount||0),pay_date:p.pay_date,pay_month:monthOfDate(p.pay_date),invoice_id:p.invoice_id||null,note:p.note||'',created_by:S.me.email,created_at:t,_pending:true}); break;
    case 'payment.delete':
      S.payments=S.payments.filter(x=>x.id!==p.id); break;
    case 'payout.create':
      S.payouts.unshift({id,partner_slot:Number(p.partner_slot),kind:p.kind==='advance'?'advance':'payout',amount:Number(p.amount||0),pay_date:p.pay_date,pay_month:monthOfDate(p.pay_date),note:p.note||'',created_by:S.me.email,created_at:t,_pending:true}); break;
  }
}
// Rebuilds the displayed state = cached server snapshot + this user's pending queue.
function rebuildOfflineView(){
  const c=cachedState();
  if(!c||!S)return;
  if(c.state.me?.email!==S.me.email)return;
  S=JSON.parse(JSON.stringify(c.state));
  for(const item of myPendingQueue()) applyOptimistic(item.type,item.payload,item.localId);
}
function enterOfflineFromCache(){
  const c=cachedState();
  if(!c)return false;
  S=c.state; offlineMode=true; offlineSavedAt=c.savedAt||null;
  try{ rebuildOfflineView(); }catch{}
  reportMonth=reportMonth||thisMonth(); calMonth=calMonth||thisMonth();
  try{ render(); }
  catch(e){ console.error('offline render failed',e); S=null; offlineMode=false; clearCachedState(); return false; }
  return true;
}
// v20: show the last saved data immediately while the server is contacted, so a
// slow connection never leaves the app on the loading spinner.
let showingCachedWhileLoading=false;
function showCachedWhileLoading(){
  if(S)return;
  const c=cachedState();
  if(!c)return;
  S=c.state; offlineSavedAt=c.savedAt||null;
  try{ rebuildOfflineView(); reportMonth=reportMonth||thisMonth(); calMonth=calMonth||thisMonth(); render(); showingCachedWhileLoading=true; }
  catch(e){ console.error('cached render failed',e); S=null; showingCachedWhileLoading=false; }
}
let syncing=false;
async function syncQueue(){
  if(syncing||!S)return;
  if(typeof reconcileNativeSyncOutcomes==='function') reconcileNativeSyncOutcomes();
  let q=offlineQueue().filter(i=>i.owner===S.me.email);
  if(!q.length)return;
  syncing=true;
  let sent=0, failedCount=0, needsAuthReload=false;
  const idMap=offlineIdMap();
  try{
  for(const item of [...q]){
    const isTicket=item.type==='ticket.create';
    const payload=resolvePayloadIds(item.payload||{},idMap);
    const unresolved=Object.values(payload).some(isLocalId);
    let r;
    if(unresolved){
      // Depends on an offline-created item that the server rejected earlier.
      q=q.filter(i=>i.key!==item.key);
      saveOfflineQueue([...offlineQueue().filter(i=>i.owner!==S.me.email),...q]);
      const failed=offlineFailed();
      failed.unshift({...item,actionLabel:offlineActionLabel(item.type),summary:offlinePayloadSummary(item),error:'به موردی وابسته است که سرور نپذیرفت',status:409,failedAt:Date.now()});
      saveOfflineFailed(failed); failedCount++;
      continue;
    }
    try{
      r=isTicket
        ? await fetchTimeout('/api/support/tickets',{method:'POST',headers:{'content-type':'application/json','idempotency-key':item.key,'x-box-app':'1'},body:JSON.stringify({...payload,idempotencyKey:item.key}),cache:'no-store'},30000)
        : await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':item.key,'x-box-app':'1'},body:JSON.stringify({type:item.type,payload}),cache:'no-store'},30000);
    }
    catch{ break; } // network error: retryable, keep queued
    if(r.status===409){
      // Same key already being processed by an earlier (stalled) attempt:
      // keep queued and retry shortly instead of parking as failed.
      let d409=null; try{ d409=await r.clone().json(); }catch{}
      if(d409&&(d409.code==='IDEMPOTENCY_PENDING'||/در حال انجام/.test(d409.error||''))){ syncRetryDelayOverride=5000; break; }
    }
    if(isRetryableOfflineStatus(r.status)){
      if(r.status===401)needsAuthReload=true;
      if(r.status>=500){
        const att=(Number(item._attempts)||0)+1;
        if(att>=OFFLINE_SERVER_FAIL_LIMIT){
          let d500={}; try{d500=await r.json();}catch{}
          q=q.filter(i=>i.key!==item.key);
          saveOfflineQueue([...offlineQueue().filter(i=>i.owner!==S.me.email),...q]);
          const failed=offlineFailed();
          const errMsg=d500?.error||('خطای سرور ('+r.status+')');
          const {_attempts,...failItem}=item;
          failed.unshift({...failItem,actionLabel:offlineActionLabel(item.type),summary:offlinePayloadSummary(item),error:errMsg,status:r.status,failedAt:Date.now()});
          saveOfflineFailed(failed);
          failedCount++;
          toast(`${offlineActionLabel(item.type)} ارسال نشد: ${errMsg}`,'error');
          continue;
        }
        item._attempts=att;
        saveOfflineQueue([...offlineQueue().filter(i=>i.owner!==S.me.email),...q]);
      }
      break; // transient/auth error: keep in queue for retry
    }
    let d; try{d=await r.json();}catch{ break; } // malformed/non-JSON response: keep queued
    q=q.filter(i=>i.key!==item.key);
    saveOfflineQueue([...offlineQueue().filter(i=>i.owner!==S.me.email),...q]);
    if(r.ok){
      sent++;
      const realId=d?.result?.id;
      if(item.localId&&realId){ idMap[item.localId]=realId; saveOfflineIdMap(idMap); }
    }
    else{
      const failed=offlineFailed();
      const errMsg=d?.error||('خطای درخواست ('+r.status+')');
      failed.unshift({...item,actionLabel:offlineActionLabel(item.type),summary:offlinePayloadSummary(item),error:errMsg,status:r.status,failedAt:Date.now()});
      saveOfflineFailed(failed);
      failedCount++;
      toast(`${offlineActionLabel(item.type)} ارسال نشد: ${errMsg}`,'error');
    }
  }
  }finally{ syncing=false; }
  if(needsAuthReload){ await load(); return; }
  if(sent){ syncRetryAttempts=0; clearSyncRetry(); toast(`${fmt(sent)} تغییر آفلاین همگام‌سازی شد`,'success'); await load(); await flushPhotoQueue(); return; }
  if(failedCount){ rebuildOfflineView(); render(); }
  if(myPendingQueue().length) scheduleSyncRetry();
}
let syncRetryTimer=null, syncRetryAttempts=0, syncRetryDelayOverride=null;
const OFFLINE_SERVER_FAIL_LIMIT=5;
function clearSyncRetry(){ if(syncRetryTimer!=null){ clearTimeout(syncRetryTimer); syncRetryTimer=null; } }
// After a retryable failure (network drop, timeout, 5xx) nothing else would
// re-trigger the queue while the page stays open, so schedule the next
// attempt with backoff. Resume triggers (visibility/focus/pageshow) cover
// the case where the page was frozen or closed meanwhile.
function scheduleSyncRetry(){
  if(syncRetryTimer!=null||!S) return;
  if(!myPendingQueue().length&&!myPhotoQueue().length) return;
  // A 409-pending retry comes back quickly (5s): the earlier attempt is
  // still inside the server's 60s pending window and will finish on its own,
  // so waiting the full 30s base backoff only delayed the replay.
  const delay=syncRetryDelayOverride!=null?syncRetryDelayOverride:Math.min(30000*Math.pow(2,syncRetryAttempts),300000);
  syncRetryDelayOverride=null;
  syncRetryAttempts++;
  syncRetryTimer=setTimeout(()=>{ syncRetryTimer=null; return retryPendingSync(); },delay);
  requestBackgroundSync();
}
async function retryPendingSync(){
  if(!S||document.hidden||navigator.onLine===false||syncing) return;
  if(offlineMode){ await load(); }
  else{ await syncQueue(); if(!offlineMode&&myPhotoQueue().length) await flushPhotoQueue(); }
  if(myPendingQueue().length||myPhotoQueue().length) scheduleSyncRetry();
}
window.retryOfflineSync=async()=>{
  if(syncing)return;
  toast('در حال همگام‌سازی…','info');
  await load();
  if(!offlineMode && myPhotoQueue().length) await flushPhotoQueue();
};
window.retryFailedItem=async key=>{
  const allFailed=offlineFailed();
  const item=allFailed.find(i=>i.key===key||i.idempotencyKey===key);
  if(!item||!S)return;
  saveOfflineFailed(allFailed.filter(i=>i!==item));
  if(item.kind==='photo'||item.dataBase64){
    const pk=item.idempotencyKey||item.key||crypto.randomUUID();
    const pq=photoQueue();
    pq.push({key:pk,idempotencyKey:pk,columnId:item.columnId,mimeType:item.mimeType,dataBase64:item.dataBase64,name:item.name||'photo.jpg',owner:item.owner||S.me.email,queuedAt:Date.now()});
    savePhotoQueue(pq);
    toast('به صف ارسال برگشت؛ در حال تلاش مجدد…','info');
    render();
    if(!offlineMode)await flushPhotoQueue();
    return;
  }
  const q=offlineQueue();
  const nextItem={key:item.key||crypto.randomUUID(),type:item.type,payload:item.payload,owner:item.owner||S.me.email,queuedAt:Date.now()};
  if(item.localId) nextItem.localId=item.localId;
  q.push(nextItem);
  saveOfflineQueue(q);
  toast('به صف ارسال برگشت؛ در حال تلاش مجدد…','info');
  render();
  if(!offlineMode)await syncQueue();
};
window.deleteFailedItem=key=>{
  saveOfflineFailed(offlineFailed().filter(i=>i.key!==key));
  toast('مورد خطادار حذف شد','success');
  render();
};
window.clearAllFailedItems=async()=>{
  if(!S||!await showConfirmModal({title:'حذف خطاهای صف',message:'همه خطاهای صف آفلاین حذف شوند؟',confirmText:'حذف',danger:true}))return;
  saveOfflineFailed(offlineFailed().filter(i=>i.owner&&i.owner!==S.me.email));
  toast('همه خطاهای صف آفلاین حذف شدند','success');
  render();
};
/* module 02-calendar.js — loaded only as part of the concatenated app.js */
function todayJalali(){
  const parts=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get=t=>faDigits(parts.find(p=>p.type===t)?.value||'').replace(/\D/g,'');
  return get('year').padStart(4,'0')+'-'+get('month').padStart(2,'0')+'-'+get('day').padStart(2,'0');
}
const thisMonth=()=>todayJalali().slice(0,7);
const JALALI_MONTHS=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const JALALI_WEEKDAYS_SHORT=['ش','ی','د','س','چ','پ','ج'];
const JALALI_WEEKDAYS_FULL=['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
function jalCal(jy){
  const breaks=[-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178];
  const gy=jy+621; let leapJ=-14, jp=breaks[0], jump=0;
  for(let i=1;i<breaks.length;i++){
    const jm=breaks[i]; jump=jm-jp;
    if(jy<jm) break;
    leapJ=leapJ+Math.floor(jump/33)*8+Math.floor((jump%33)/4); jp=jm;
  }
  let n=jy-jp;
  leapJ=leapJ+Math.floor(n/33)*8+Math.floor(((n%33)+3)/4);
  if(jump%33===4&&jump-n===4) leapJ+=1;
  const leapG=Math.floor(gy/4)-Math.floor((Math.floor(gy/100)+1)*3/4)-150;
  const march=20+leapJ-leapG;
  if(jump-n<6) n=n-jump+Math.floor((jump+4)/33)*33;
  let leap=(((n+1)%33)-1)%4; if(leap===-1) leap=4;
  return {leap,gy,march};
}
function isLeapJalali(jy){return jalCal(jy).leap===0;}
function jalaliMonthLength(jy,jm){return jm<=6?31:jm<=11?30:(isLeapJalali(jy)?30:29);}
const _idiv=(a,b)=>Math.trunc(a/b);
function jalaliToJdn(jy,jm,jd){
  const r=jalCal(jy);
  const gJdn=_idiv((r.gy+100100)*1461,4)+_idiv(153*0+2,5)+r.march-34840408-_idiv(_idiv(r.gy+100100,100)*3,4)+752;
  return gJdn+(jm-1)*31-_idiv(jm,7)*(jm-7)+jd-1;
}
function jdnToGregorian(jdn){
  let j=4*jdn+139361631;
  j=j+_idiv(_idiv(4*jdn+183187720,146097)*3,4)*4-3908;
  const i=_idiv(j%1461,4)*5+308;
  const gd=_idiv(i%153,5)+1;
  const gm=(_idiv(i,153)%12)+1;
  const gy=_idiv(j,1461)-100100+_idiv(8-gm,6);
  return [gy,gm,gd];
}
function jalaliToGregorian(jy,jm,jd){return jdnToGregorian(jalaliToJdn(jy,jm,jd));}
function jalaliWeekday(jy,jm,jd){
  const [gy,gm,gd]=jalaliToGregorian(jy,jm,jd);
  return (new Date(Date.UTC(gy,gm-1,gd)).getUTCDay()+1)%7;
}
function gregorianToJdn(gy,gm,gd){
  let d=_idiv((gy+_idiv(gm-8,6)+100100)*1461,4)+_idiv(153*((gm+9)%12)+2,5)+gd-34840408;
  d=d-_idiv(_idiv(gy+100100+_idiv(gm-8,6),100)*3,4)+752;
  return d;
}
function jdnToJalali(jdn){
  const [gy]=jdnToGregorian(jdn);
  let jy=gy-621;
  const r=jalCal(jy);
  const jdn1f=gregorianToJdn(gy,3,r.march);
  let k=jdn-jdn1f;
  if(k>=0){
    if(k<=185){const jm=1+_idiv(k,31), jd=(k%31)+1; return [jy,jm,jd];}
    k-=186;
  }else{
    jy-=1; k+=179;
    if(r.leap===1) k+=1;
  }
  const jm=7+_idiv(k,30), jd=(k%30)+1;
  return [jy,jm,jd];
}
function gregorianToJalali(gy,gm,gd){return jdnToJalali(gregorianToJdn(gy,gm,gd));}
function formatJalaliDate(y,m,d){return String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');}
function formatJalaliYM(y,m){return String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0');}
function parseJalaliDate(v){
  const s=faDigits(String(v||'')).trim().replace(/\//g,'-');
  const m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if(!m) return null;
  const y=+m[1], mo=+m[2], d=+m[3];
  if(y<1300||y>1500||mo<1||mo>12) return null;
  const maxD=jalaliMonthLength(y,mo);
  if(d<1||d>maxD) return null;
  return {y,m:mo,d};
}
function jalaliWeekdayName(v){
  const p=parseJalaliDate(v);
  if(!p) return '';
  return JALALI_WEEKDAYS_FULL[jalaliWeekday(p.y,p.m,p.d)]||'';
}
function parseJalaliYM(v){
  const s=faDigits(String(v||'')).trim().replace(/\//g,'-');
  const m=/^(\d{4})-(\d{1,2})$/.exec(s);
  if(!m) return null;
  const y=+m[1], mo=+m[2];
  if(y<1300||y>1500||mo<1||mo>12) return null;
  return {y,m:mo};
}
let jpState=null;
function getJpModalRoot(){
  let el=$('#jpModalRoot');
  if(!el){el=document.createElement('div');el.id='jpModalRoot';document.body.appendChild(el);}
  return el;
}
window.closeJpModal=()=>{
  jpState=null;
  const el=$('#jpModalRoot'); if(el) el.innerHTML='';
  if(!$('#modalRoot')?.innerHTML) document.body.classList.remove('modal-open');
};
function openJpModal(html){
  const root=getJpModalRoot();
  root.innerHTML=`<div class="modal-backdrop jp-modal" data-ui="click:closeJpModal" data-ui-bind="self"><div class="modal-sheet" role="dialog" aria-modal="true"><div class="sheet-handle no-print" aria-hidden="true"></div>${html}</div></div>`;
  document.body.classList.add('modal-open');
}
function jpApplyValue(val){
  if(!jpState||!jpState.input) return;
  const inp=jpState.input;
  inp.value=dateInputVal(val);
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  inp.dispatchEvent(new Event('change',{bubbles:true}));
  closeJpModal();
}
function renderJalaliPicker(){
  if(!jpState) return;
  const st=jpState;
  const todayStr=todayJalali();
  const todayParts=parseJalaliDate(todayStr)||{y:1405,m:9,d:1};
  const minY=Math.min(1395,st.viewY-5,todayParts.y-10);
  const maxY=Math.max(1420,st.viewY+5,todayParts.y+10);
  const yearOpts=[];
  for(let yy=minY;yy<=maxY;yy++) yearOpts.push(`<option value="${yy}" ${yy===st.viewY?'selected':''}>${faNum(yy)}</option>`);
  let body='';
  if(st.view==='months'){
    const selYm=st.selectedYM||'';
    const curYm=todayStr.slice(0,7);
    body=`<div class="jp-head">
      <button type="button" class="jp-nav" aria-label="سال قبل" data-ui="click:jpNavYear" data-ui-args="[-1]">›</button>
      <div class="jp-year-wrap">
        <select class="jp-year-sel" aria-label="انتخاب سال شمسی" data-ui="change:jpSetYear" data-ui-bind="value">${yearOpts.join('')}</select>
      </div>
      <button type="button" class="jp-nav" aria-label="سال بعد" data-ui="click:jpNavYear" data-ui-args="[1]">‹</button>
    </div>
    <div class="jp-months">${JALALI_MONTHS.map((name,idx)=>{
      const mo=idx+1;
      const ym=formatJalaliYM(st.viewY,mo);
      const isTodayM=ym===curYm;
      const cls=[ym===selYm?'selected':'',isTodayM?'today':''].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-ui="click:jpPickMonth" data-ui-args="[${mo}]"${isTodayM?` aria-label="${name} — امروز"`:''}>${name}${isTodayM?'<span class="jp-today-tag">امروز</span><span class="jp-today-dot" aria-hidden="true"></span>':''}</button>`;
    }).join('')}</div>
    <div class="jp-foot">
      <button type="button" class="primary" data-ui="click:jpPickToday">${st.mode==='month'?'این ماه':'امروز'}</button>
      ${st.clearable?`<button type="button" class="danger" data-ui="click:jpClear">پاک کردن</button>`:''}
      <button type="button" data-ui="click:closeJpModal">بستن</button>
    </div>`;
  }else{
    const days=jalaliMonthLength(st.viewY,st.viewM);
    const offset=jalaliWeekday(st.viewY,st.viewM,1);
    const cells=[];
    for(let i=0;i<offset;i++) cells.push('<span class="jp-empty" aria-hidden="true"></span>');
    for(let d=1;d<=days;d++){
      const iso=formatJalaliDate(st.viewY,st.viewM,d);
      const isFri=((offset+d-1)%7)===6;
      const isToday=iso===todayStr;
      const cls=['jp-day',isFri?'fri':'',isToday?'today':'',iso===st.selectedDate?'selected':''].filter(Boolean).join(' ');
      const dayAria=faNum(d)+' '+JALALI_MONTHS[st.viewM-1]+' '+faNum(st.viewY)+(isToday?' — امروز ('+jalaliWeekdayName(iso)+')':'')+(iso===st.selectedDate?' — انتخاب‌شده':'');
      cells.push(`<button type="button" class="${cls}" data-ui="click:jpPickDay" data-ui-args="[${d}]" aria-label="${dayAria}">${fmt(d)}${isToday?'<span class="jp-today-dot" aria-hidden="true"></span><span class="jp-today-tag">امروز</span>':''}</button>`);
    }
    body=`<div class="jp-head">
      <button type="button" class="jp-nav" aria-label="ماه قبل" data-ui="click:jpNavMonth" data-ui-args="[-1]">›</button>
      <div class="jp-title-group">
        <button type="button" class="jp-title" data-ui="click:jpToggleView" title="انتخاب سریع ماه و سال">${JALALI_MONTHS[st.viewM-1]} ▾</button>
        <select class="jp-year-sel" aria-label="انتخاب سال شمسی" data-ui="change:jpSetYear" data-ui-bind="value">${yearOpts.join('')}</select>
      </div>
      <button type="button" class="jp-nav" aria-label="ماه بعد" data-ui="click:jpNavMonth" data-ui-args="[1]">‹</button>
    </div>
    <div class="jp-wds">${JALALI_WEEKDAYS_SHORT.map((w,idx)=>`<div class="${idx===6?'fri':''}">${w}</div>`).join('')}</div>
    <div class="jp-grid">${cells.join('')}</div>
    <div class="jp-foot">
      <button type="button" class="primary" data-ui="click:jpPickToday">امروز</button>
      ${st.clearable?`<button type="button" class="danger" data-ui="click:jpClear">پاک کردن</button>`:''}
      <button type="button" data-ui="click:closeJpModal">بستن</button>
    </div>`;
  }
  openJpModal(`<div class="jp-wrap">${body}</div>`);
}
window.openJalaliPicker=(inputEl,opts={})=>{
  if(!inputEl) return;
  const mode=opts.mode==='month'?'month':'date';
  const clearable=!!opts.clearable;
  const todayStr=todayJalali();
  const todayP=parseJalaliDate(todayStr)||{y:1405,m:9,d:1};
  const parsedDate=mode==='date'?parseJalaliDate(inputEl.value):null;
  const parsedYm=mode==='month'?parseJalaliYM(inputEl.value):null;
  const initY=parsedDate?parsedDate.y:(parsedYm?parsedYm.y:todayP.y);
  const initM=parsedDate?parsedDate.m:(parsedYm?parsedYm.m:todayP.m);
  jpState={
    input:inputEl,
    mode,
    clearable,
    view:mode==='month'?'months':'days',
    viewY:initY,
    viewM:initM,
    selectedDate:parsedDate?formatJalaliDate(parsedDate.y,parsedDate.m,parsedDate.d):'',
    selectedYM:parsedYm?formatJalaliYM(parsedYm.y,parsedYm.m):(parsedDate?formatJalaliYM(parsedDate.y,parsedDate.m):'')
  };
  renderJalaliPicker();
};
window.jpNavMonth=delta=>{
  if(!jpState) return;
  const total=(jpState.viewY*12+(jpState.viewM-1))+delta;
  jpState.viewY=Math.floor(total/12);
  jpState.viewM=((total%12)+12)%12+1;
  renderJalaliPicker();
};
window.jpNavYear=delta=>{
  if(!jpState) return;
  jpState.viewY=Math.max(1300,Math.min(1500,jpState.viewY+delta));
  renderJalaliPicker();
};
window.jpSetYear=y=>{
  if(!jpState) return;
  const ny=Number(y);
  if(ny>=1300&&ny<=1500){jpState.viewY=ny;renderJalaliPicker();}
};
window.jpToggleView=()=>{
  if(!jpState) return;
  jpState.view=jpState.view==='months'?'days':'months';
  renderJalaliPicker();
};
window.jpPickDay=d=>{
  if(!jpState) return;
  jpApplyValue(formatJalaliDate(jpState.viewY,jpState.viewM,d));
};
window.jpPickMonth=mo=>{
  if(!jpState) return;
  if(jpState.mode==='month'){
    jpApplyValue(formatJalaliYM(jpState.viewY,mo));
  }else{
    jpState.viewM=mo;
    jpState.view='days';
    renderJalaliPicker();
  }
};
window.jpPickToday=()=>{
  if(!jpState) return;
  jpApplyValue(jpState.mode==='month'?thisMonth():todayJalali());
};
window.jpClear=()=>{
  if(!jpState) return;
  jpApplyValue('');
};
function datePickBtn(mode='date',clearable=false){
  const label=mode==='month'?'انتخاب ماه شمسی':'انتخاب تاریخ از تقویم';
  return `<button type="button" class="date-pick-btn" aria-label="${label}" title="${label}" data-ui="click:uiOpenJp" data-ui-bind="el" data-ui-args="${esc(JSON.stringify([mode,clearable?'true':'false']))}">${svgIcon('calendar','btn-ic')}</button>`;
}
function getModalRoot(){
  let el=$('#modalRoot');
  if(!el){el=document.createElement('div');el.id='modalRoot';document.body.appendChild(el);}
  return el;
}
window.closeModal=()=>{
  if(jpState){ closeJpModal(); return; }
  lightboxState=null;
  const jp=$('#jpModalRoot'); if(jp) jp.innerHTML='';
  const el=$('#modalRoot'); if(el) el.innerHTML='';
  document.body.classList.remove('modal-open','printing-invoice');
};
function openModal(html,extraClass=''){
  const root=getModalRoot();
  const handle=extraClass.includes('lightbox-modal')?'':'<div class="sheet-handle no-print" aria-hidden="true"></div>';
  root.innerHTML=`<div class="modal-backdrop ${extraClass}" data-ui="click:closeModal" data-ui-bind="self"><div class="modal-sheet" role="dialog" aria-modal="true">${handle}${html}</div></div>`;
  document.body.classList.add('modal-open');
  if(extraClass.includes('invoice-modal')) document.body.classList.add('printing-invoice');
}
let pendingColumnPhotos=[], lightboxState=null, quickPhotoTargetId=null;
let editingColumnId=null, regFormDirty=false;
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeModal();return;}
  if(lightboxState){
    if(e.key==='ArrowLeft') stepPhotoLightbox(1);
    else if(e.key==='ArrowRight') stepPhotoLightbox(-1);
  }
});
function readFileAsDataUrl(file){
  return new Promise((resolve,reject)=>{
    const r=new FileReader();
    r.onload=()=>resolve(String(r.result||''));
    r.onerror=()=>reject(new Error('خواندن فایل عکس ناموفق بود'));
    r.readAsDataURL(file);
  });
}
function loadImageFromSrc(src){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(new Error('فایل انتخاب‌شده یک تصویر معتبر نیست'));
    img.src=src;
  });
}
async function compressColumnPhoto(file){
  if(!file) throw new Error('فایلی انتخاب نشد');
  const origDataUrl=await readFileAsDataUrl(file);
  const img=await loadImageFromSrc(origDataUrl);
  const maxSide=1280;
  let w=img.naturalWidth||img.width||0, h=img.naturalHeight||img.height||0;
  if(!w||!h) throw new Error('ابعاد تصویر معتبر نیست یا فرمت این عکس در مرورگر باز نمی‌شود؛ آن را JPG بگیرید');
  const allowedOrig=['image/jpeg','image/png','image/webp'].includes((file.type||'').toLowerCase());
  if(allowedOrig && file.size<=180*1024 && Math.max(w,h)<=maxSide){
    const idx=origDataUrl.indexOf(',');
    return {mimeType:file.type.toLowerCase(),dataBase64:idx>=0?origDataUrl.slice(idx+1):origDataUrl,previewUrl:origDataUrl,sizeBytes:file.size,name:file.name||'photo.jpg',idempotencyKey:crypto.randomUUID()};
  }
  let targetW=w,targetH=h;
  if(targetW>maxSide||targetH>maxSide){
    if(targetW>=targetH){targetH=Math.max(1,Math.round(targetH*maxSide/targetW));targetW=maxSide;}
    else{targetW=Math.max(1,Math.round(targetW*maxSide/targetH));targetH=maxSide;}
  }
  const qualities=[0.78,0.68,0.58,0.5,0.42,0.36];
  let outUrl='',b64='',estBytes=0,rounds=0;
  for(let pass=0;pass<8;pass++){
    for(const q of qualities){
      const canvas=document.createElement('canvas');
      canvas.width=targetW;canvas.height=targetH;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#ffffff';ctx.fillRect(0,0,targetW,targetH);
      ctx.drawImage(img,0,0,targetW,targetH);
      outUrl=canvas.toDataURL('image/jpeg',q);
      b64=outUrl.slice(outUrl.indexOf(',')+1);
      estBytes=Math.floor(b64.length*0.75);
      rounds++;
      if(estBytes<=850*1024) return {mimeType:'image/jpeg',dataBase64:b64,previewUrl:outUrl,sizeBytes:estBytes,name:file.name||'photo.jpg',idempotencyKey:crypto.randomUUID()};
    }
    targetW=Math.max(320,Math.round(targetW*0.8));targetH=Math.max(320,Math.round(targetH*0.8));
  }
  throw new Error('فشرده‌سازی عکس به حجم مجاز نرسید؛ عکس را از نظر اندازه کوچک‌تر یا در فرمت JPG ذخیره کنید');
}
async function uploadColumnPhoto(columnId,photo){
  const key=photo.idempotencyKey||photo.key||crypto.randomUUID();
  photo.idempotencyKey=key; if(!photo.key)photo.key=key;
  const r=await fetchTimeout('/api/columns/'+encodeURIComponent(columnId)+'/photos',{
    method:'POST',
    headers:{'content-type':'application/json','idempotency-key':key,'x-box-app':'1'},
    body:JSON.stringify({mimeType:photo.mimeType,dataBase64:photo.dataBase64,idempotencyKey:key}),
    cache:'no-store'
  },45000);
  let d; try{d=await r.json();}catch{d={};}
  if(!r.ok) throw new Error(d.error||'آپلود عکس ناموفق بود');
  if(!d.photo||!d.photo.id) throw new Error('سرور ذخیره عکس را تأیید نکرد');
  return d.photo;
}
async function deleteColumnPhotoApi(photoId){
  const r=await fetchTimeout('/api/column-photos/'+encodeURIComponent(photoId),{
    method:'DELETE',
    headers:{'x-box-app':'1'},
    cache:'no-store'
  },20000);
  let d; try{d=await r.json();}catch{d={};}
  if(!r.ok) throw new Error(d.error||'حذف عکس ناموفق بود');
  return d;
}
function renderFormPhotoPreviews(editId){
  const box=$('#colPhotoPreviews');
  if(!box)return;
  const col=editId?S.columns.find(x=>x.id===editId):null;
  const existing=Array.isArray(col?.photos)?col.photos:[];
  const parts=[];
  existing.forEach((ph,idx)=>{
    parts.push(`<div class="photo-preview-item"><img src="${esc(ph.url)}" alt="عکس ستون" loading="lazy" decoding="async" data-ui="click:openPhotoLightbox" data-ui-args="${esc(JSON.stringify([editId, idx]))}">${isAdmin()?`<button type="button" class="photo-preview-del" title="حذف عکس" data-ui="click:deleteExistingFormPhoto" data-ui-args="${esc(JSON.stringify([editId, ph.id]))}">&times;</button>`:''}</div>`);
  });
  if(!editId){
    pendingColumnPhotos.forEach((ph,idx)=>{
      parts.push(`<div class="photo-preview-item"><img src="${ph.previewUrl}" alt="پیش‌نمایش عکس" loading="lazy" decoding="async"><button type="button" class="photo-preview-del" title="حذف" data-ui="click:removePendingColumnPhoto" data-ui-args="[${idx}]">&times;</button></div>`);
    });
  }
  box.innerHTML=parts.join('');
}
window.removePendingColumnPhoto=idx=>{
  pendingColumnPhotos.splice(idx,1);
  renderFormPhotoPreviews(null);
};
window.deleteExistingFormPhoto=async(colId,photoId)=>{
  if(!await showConfirmModal({title:'حذف عکس',message:'این عکس حذف شود؟',confirmText:'حذف',danger:true}))return;
  try{
    await deleteColumnPhotoApi(photoId);
    const col=S.columns.find(x=>x.id===colId);
    if(col&&Array.isArray(col.photos)) col.photos=col.photos.filter(p=>p.id!==photoId);
    renderFormPhotoPreviews(colId);
    toast('عکس حذف شد','success');
  }catch(e){toast(e.message||'حذف عکس ناموفق بود','error');}
};
async function handleColumnPhotoFiles(files,editId){
  const list=Array.from(files||[]).filter(f=>f&&(!f.type||f.type.startsWith('image/')));
  if(!list.length)return;
  toast(list.length>1?'در حال آماده‌سازی عکس‌ها…':'در حال آماده‌سازی عکس…');
  let uploaded=0;
  for(const f of list){
    try{
      const compressed=await compressColumnPhoto(f);
      if(editId){
        if(offlineMode||navigator.onLine===false){
          if(await queueColumnPhotos(editId,[compressed])) toast('عکس در صف ارسال ماند و با اتصال اینترنت خودش ارسال می‌شود');
          else toast('ذخیره عکس روی گوشی ممکن نشد؛ برنامه را نبندید و دوباره تلاش کنید','error');
          continue;
        }
        let saved;
        try{ saved=await uploadColumnPhoto(editId,compressed); }
        catch(e){ if(await queueColumnPhotos(editId,[compressed])) toast('آپلود عکس انجام نشد؛ در صف ارسال ماند و با اتصال اینترنت خودش ارسال می‌شود','error'); else toast(e.message||'خطا در پردازش عکس','error'); continue; }
        const col=S.columns.find(x=>x.id===editId);
        if(col){ if(!Array.isArray(col.photos))col.photos=[]; col.photos.push(saved); }
        uploaded++;
        renderFormPhotoPreviews(editId);
      }else{
        pendingColumnPhotos.push(compressed);
        renderFormPhotoPreviews(null);
      }
    }catch(e){
      toast(e.message||'خطا در پردازش عکس','error');
    }
  }
  if(editId&&uploaded){
    toast(uploaded>1?(fmt(uploaded)+' عکس ذخیره شد'):'عکس ستون ذخیره شد','success');
  }else if(!editId&&pendingColumnPhotos.length){
    toast('عکس برای ثبت همراه ستون آماده شد','success');
  }
}
async function handleQuickColumnPhotoFiles(target,files){
  const list=Array.from(files||[]).filter(f=>f&&(!f.type||f.type.startsWith('image/')));
  if(!target||!list.length)return;
  closeModal();
  toast(list.length>1?'در حال آپلود عکس‌ها…':'در حال آپلود عکس…');
  let ok=0;
  for(const f of list){
    try{
      const compressed=await compressColumnPhoto(f);
      if(offlineMode||navigator.onLine===false){
        if(await queueColumnPhotos(target,[compressed])) toast('عکس در صف ارسال ماند و با اتصال اینترنت خودش ارسال می‌شود');
        else toast('ذخیره عکس روی گوشی ممکن نشد؛ برنامه را نبندید و دوباره تلاش کنید','error');
        continue;
      }
      let saved;
      try{ saved=await uploadColumnPhoto(target,compressed); }
      catch(e){ if(await queueColumnPhotos(target,[compressed])) toast('آپلود عکس انجام نشد؛ در صف ارسال ماند و با اتصال اینترنت خودش ارسال می‌شود','error'); else toast(e.message||'آپلود عکس ناموفق بود','error'); continue; }
      const col=S.columns.find(x=>x.id===target);
      if(col){ if(!Array.isArray(col.photos))col.photos=[]; col.photos.push(saved); }
      ok++;
    }catch(e){toast(e.message||'آپلود عکس ناموفق بود','error');}
  }
  if(ok){
    toast(ok>1?(fmt(ok)+' عکس اضافه شد'):'عکس به ستون اضافه شد','success');
    updateColumnsList();
  }
}
window.quickAddColumnPhoto=colId=>{
  quickPhotoTargetId=colId;
  const col=S.columns.find(x=>x.id===colId);
  const codeLabel=col?.code?('ستون '+esc(col.code)):'افزودن عکس ستون';
  openModal(`
    <div class="photo-chooser-head">
      <div class="photo-chooser-title">افزودن عکس — ${codeLabel}</div>
      <button type="button" class="jp-close" data-ui="click:closeModal" aria-label="بستن">✕</button>
    </div>
    <div class="photo-chooser-actions">
      <label class="photo-pick-btn camera-primary" id="quickBtnTakePhoto">${svgIcon('camera','ui-ic')}${isAndroidWebViewApp()?'دوربین (در این نسخه گالری باز می‌شود)':'عکس گرفتن با دوربین'}<input type="file" id="quickTakePhotoInput" class="sr-file-input" accept="image/*" capture="environment"></label>
      <label class="photo-pick-btn" id="quickBtnGalleryPhoto">${svgIcon('image','ui-ic')}انتخاب از گالری<input type="file" id="quickGalleryPhotoInput" class="sr-file-input" accept="image/*" multiple></label>
      <button type="button" style="width:100%" data-ui="click:closeModal">انصراف</button>
    </div>
    ${cameraWebViewHintHtml()}
  `,'photo-chooser-modal');
  const takeInp=$('#quickTakePhotoInput'), galInp=$('#quickGalleryPhotoInput');
  if(takeInp) takeInp.onchange=async()=>{const files=Array.from(takeInp.files||[]);takeInp.value='';await handleQuickColumnPhotoFiles(quickPhotoTargetId,files);};
  if(galInp) galInp.onchange=async()=>{const files=Array.from(galInp.files||[]);galInp.value='';await handleQuickColumnPhotoFiles(quickPhotoTargetId,files);};
};
function renderPhotoLightbox(){
  if(!lightboxState)return;
  const col=S.columns.find(x=>x.id===lightboxState.columnId);
  const photos=Array.isArray(col?.photos)?col.photos:[];
  if(!photos.length){closeModal();return;}
  if(lightboxState.index<0) lightboxState.index=photos.length-1;
  if(lightboxState.index>=photos.length) lightboxState.index=0;
  const idx=lightboxState.index;
  const ph=photos[idx];
  const code=col?.code||'ستون';
  const dlName='column-'+String(code).replace(/[^a-zA-Z0-9_-]/g,'_')+'-'+(idx+1)+'.jpg';
  openModal(`
    <div class="lightbox-head">
      <div class="lightbox-title">ستون ${esc(code)} — عکس ${fmt(idx+1)} از ${fmt(photos.length)}</div>
      <button type="button" class="lightbox-close" data-ui="click:closeModal" aria-label="بستن">✕</button>
    </div>
    <div class="lightbox-stage">
      ${photos.length>1?`<button type="button" class="lightbox-nav prev" data-ui="click:stepPhotoLightbox" data-ui-args="[-1]" aria-label="قبلی">‹</button>`:''}
      <img src="${esc(ph.url)}" alt="عکس ستون ${esc(code)}" decoding="async">
      ${photos.length>1?`<button type="button" class="lightbox-nav next" data-ui="click:stepPhotoLightbox" data-ui-args="[1]" aria-label="بعدی">›</button>`:''}
    </div>
    <div class="lightbox-actions">
      <a class="btn primary" href="${esc(ph.url)}" download="${esc(dlName)}">دانلود عکس</a>
      ${isAdmin()?`<button type="button" class="danger" data-ui="click:deletePhotoFromLightbox" data-ui-args="${esc(JSON.stringify([lightboxState.columnId, ph.id]))}">حذف عکس</button>`:''}
    </div>
  `,'lightbox-modal');
}
window.openPhotoLightbox=(columnId,startIndex=0)=>{
  lightboxState={columnId,index:Number(startIndex)||0};
  renderPhotoLightbox();
};
window.stepPhotoLightbox=delta=>{
  if(!lightboxState)return;
  lightboxState.index+=delta;
  renderPhotoLightbox();
};
window.deletePhotoFromLightbox=async(columnId,photoId)=>{
  if(!await showConfirmModal({title:'حذف عکس',message:'این عکس حذف شود؟',confirmText:'حذف',danger:true}))return;
  try{
    await deleteColumnPhotoApi(photoId);
    const col=S.columns.find(x=>x.id===columnId);
    if(col&&Array.isArray(col.photos)) col.photos=col.photos.filter(p=>p.id!==photoId);
    toast('عکس حذف شد','success');
    updateColumnsList();
    renderFormPhotoPreviews(columnId);
    if(col&&col.photos&&col.photos.length) renderPhotoLightbox();
    else closeModal();
  }catch(e){toast(e.message||'حذف عکس ناموفق بود','error');}
};
const partnerName=slot=>{const u=S.users.find(x=>x.partner_slot===slot);return u?.display_name||('شریک '+faNum(slot));};
const findProject=id=>(S.projects||[]).find(p=>p.id===id)||(S.archivedProjects||[]).find(p=>p.id===id)||null;
const projectName=id=>findProject(id)?.name||'—';
const phaseName=id=>S.phases.find(p=>p.id===id)?.name||'بدون فاز';
const priorityName=id=>S.priorities.find(p=>p.id===id)?.name||'بدون اولویت';
function payerLabel(p){if(p==='shared')return 'مشترک';if(p==='company')return 'شرکت';const m=/^partner([123])$/.exec(String(p||''));return m?partnerName(Number(m[1])):String(p||'—');}
const columnOnly=()=>!!(S&&S.me&&Number(S.me.column_only)===1);
const canEdit=()=>['admin','editor'].includes(S.me.role)||columnOnly();
const isAdmin=()=>S.me.role==='admin';
let toastTimer=null;
function rsPrefersReducedMotion(){try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);}catch{return false;}}
function rsHaptic(kind='light'){
  if(rsPrefersReducedMotion())return;
  if(document.body&&document.body.classList.contains('pv-on'))return;
  try{
    if(window.RasinNative&&typeof window.RasinNative.haptic==='function'){window.RasinNative.haptic(kind);return;}
    if(navigator&&typeof navigator.vibrate==='function'){
      const p=kind==='success'?[10,20,12]:kind==='error'?[18,28,18]:8;
      navigator.vibrate(p);
    }
  }catch{}
}
let _rsViewEnterTimer=null;
function triggerViewEnter(){
  if(rsPrefersReducedMotion())return;
  if(document.body&&document.body.classList.contains('pv-on'))return;
  const el=$('#app');
  if(!el)return;
  el.classList.remove('rs-view-enter');
  void el.offsetWidth;
  el.classList.add('rs-view-enter');
  clearTimeout(_rsViewEnterTimer);
  _rsViewEnterTimer=setTimeout(()=>{try{el.classList.remove('rs-view-enter');}catch{}},210);
}
if(typeof document!=='undefined'&&!window.__rsHapticBound){
  window.__rsHapticBound=true;
  document.addEventListener('click',e=>{
    const hit=e.target&&e.target.closest?e.target.closest('#bottomNav button,button.primary,.btn.primary,.menu-card,.chip,.rd-pill,.rd-icon-btn'):null;
    if(hit&&!hit.disabled)rsHaptic('light');
  },{passive:true});
}
function toast(msg,type='info'){
  const t=$('#toast');
  t.textContent=msg;
  const base=type==='success'?'toast-success':type==='error'?'toast-error':'toast-info';
  t.className=rsPrefersReducedMotion()?base:(base+' rs-toast-in');
  t.style.display='block';
  if(type==='success'||type==='error')rsHaptic(type);
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{t.style.display='none';t.classList.remove('rs-toast-in');},type==='error'?5000:3500);
  if(window.__pvHooks&&window.__pvHooks.onToast)try{window.__pvHooks.onToast(msg,type);}catch{}
}
const STATUS={assembled:'مونتاژ شد',delivered:'تحویل شد',approved:'شرکت تأیید کرد'};
const statusBadge=st=>`<span class="badge badge-${esc(st)}">${esc(STATUS[st]||st)}</span>`;
// v37: unified, helpful empty state (icon + title + hint + optional direct action).
const EMPTY_ICONS={
  inbox:'<path d="M4 13h4l2 3h4l2-3h4"/><path d="M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Z"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'
};
function emptyState(msg,opts={}){
  const title=opts.title||msg||'';
  const icon=EMPTY_ICONS[opts.icon]||EMPTY_ICONS.inbox;
  const EMPTY_ACT={
  'clearColumnFilters()':['clearColumnFilters','[]'],
  "go('register')":['go','["register"]'],
  'closeModal();triggerImportFile()':['uiCloseAndImport','[]'],
  'clearExpFilters()':['clearExpFilters','[]'],
  'clearAttFilters()':['clearAttFilters','[]']
};
const cta=(()=>{
  if(!(opts.actionLabel&&opts.actionFn)) return '';
  const hit=EMPTY_ACT[opts.actionFn];
  if(!hit) return '';
  return `<button type="button" class="${opts.primary?'primary ':''}empty-cta" data-ui="click:${hit[0]}" data-ui-args="${esc(hit[1])}">${esc(opts.actionLabel)}</button>`;
})();
  return `<div class="card empty-state empty-state-box" role="status"><div class="empty-ic-wrap" aria-hidden="true"><svg class="empty-ic" viewBox="0 0 24 24">${icon}</svg></div><h2 class="empty-title">${esc(title)}</h2>${opts.desc?`<p class="empty-desc">${esc(opts.desc)}</p>`:''}${cta}</div>`;
}
async function fetchTimeout(url,opts={},ms=20000){
  const ctl=new AbortController();
  const timer=setTimeout(()=>ctl.abort(),ms);
  try{ return await fetch(url,{...opts,signal:ctl.signal}); }
  catch(e){
    if(e.name==='AbortError') throw Object.assign(new Error('اینترنت خیلی کند است؛ دوباره تلاش کن.'),{network:true});
    throw Object.assign(new Error('ارتباط با سرور برقرار نشد؛ اینترنت را چک کن و دوباره تلاش کن.'),{network:true});
  } finally{ clearTimeout(timer); }
}
async function authPost(path,body){
  const r=await fetchTimeout(path,{method:'POST',headers:{'content-type':'application/json','x-box-app':'1'},body:JSON.stringify(body),cache:'no-store'});
  let d; try{d=await r.json();}catch{d={};}
  if(!r.ok) throw new Error(d.error||'خطا رخ داد');
  return d;
}
const loginProgress=(()=>{
  let timer=null, pct=0, bar=null, fill=null;
  function ensure(){
    if(bar && document.body.contains(bar)) return;
    bar=document.createElement('div');
    bar.id='loginProgressBar';
    bar.style.cssText='position:fixed;left:0;right:0;bottom:env(safe-area-inset-bottom,0);height:6px;z-index:99999;pointer-events:none;background:rgba(255,122,26,0.16);overflow:hidden;display:none;';
    fill=document.createElement('div');
    fill.id='loginProgressFill';
    fill.style.cssText='position:absolute;top:0;bottom:0;inset-inline-start:0;width:0%;background:var(--accent,#ff7a1a);transition:width 0.22s ease-out;';
    bar.appendChild(fill);
    document.body.appendChild(bar);
  }
  function clear(){
    if(timer){ clearInterval(timer); timer=null; }
  }
  return {
    start(){
      clear();
      ensure();
      pct=15;
      bar.style.display='block';
      fill.style.transition='none';
      fill.style.width='0%';
      void fill.offsetWidth;
      fill.style.transition='width 0.22s ease-out';
      fill.style.width=pct+'%';
      timer=setInterval(()=>{
        pct=Math.min(88, pct+Math.max(1.5,(88-pct)*0.16));
        if(fill) fill.style.width=pct.toFixed(1)+'%';
      }, 180);
    },
    complete(){
      clear();
      ensure();
      bar.style.display='block';
      fill.style.transition='width 0.18s ease-out';
      fill.style.width='100%';
      return new Promise(res=>setTimeout(res, 250));
    },
    reset(){
      clear();
      if(fill){ fill.style.transition='none'; fill.style.width='0%'; }
      if(bar) bar.style.display='none';
      pct=0;
    }
  };
})();
function authScreen(setup,adminEmail='',mode='pin'){
  loginProgress.reset();
  $('#bottomNav').innerHTML='';
  if(!setup&&mode==='pin'){
    $('#app').innerHTML=header('ورود به اپ','رصین سازه')+`<main>
    <form class="card" id="pinAuthForm" style="max-width:520px;margin:24px auto">
      <h2>خوش آمدی</h2>
      <label for="authUsername">نام کاربری یا ایمیل</label>
      <input id="authUsername" name="username" dir="ltr" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="نام کاربری یا ایمیل (مثل hasan)" required value="${esc(localStorage.getItem('rasin_username')||'')}">
      <label for="authPin">پین پنج‌رقمی</label>
      <input id="authPin" name="pin" dir="ltr" type="password" inputmode="numeric" autocomplete="current-password" pattern="[0-9۰-۹]{5}" maxlength="5" placeholder="•••••" required>
      <p class="muted">پین نداری یا فراموشش کرده‌ای؟ با روش قبلی وارد شو و از تنظیمات پین بساز، یا از مدیر بخواه برایت پین تعیین کند.</p>
      <p id="authError" style="color:var(--danger-text);font-weight:700"></p>
      <button class="primary" style="width:100%;min-height:58px">ورود</button>
      <button type="button" id="legacyLoginBtn" style="width:100%;margin-top:10px;min-height:52px">ورود با نام کاربری و رمز (روش قبلی)</button>
    </form>
    <div style="max-width:520px;margin:0 auto">${pwaInstallCard(true)}</div>
    </main>`;
    $('#legacyLoginBtn').onclick=()=>authScreen(false,'','legacy');
    $('#pinAuthForm').onsubmit=async e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(e.target).entries());
      const btn=e.target.querySelector('button.primary'); btn.disabled=true;
      $('#authError').textContent=''; loginProgress.start();
      try{
        await authPost('/api/auth/login-pin',{username:String(data.username||'').trim(),pin:faDigits(data.pin)});
        try{localStorage.setItem('rasin_username',String(data.username||'').trim());}catch(_){}
        await loginProgress.complete(); page='home'; rasinSaveRoute('#home'); try{history.replaceState(null,'','#home');}catch{} await load(); loginProgress.reset();
      }catch(err){ loginProgress.reset(); $('#authError').textContent=err.message; btn.disabled=false; }
    };
    return;
  }
  $('#app').innerHTML=header(setup?'ساخت حساب مدیر':'ورود به اپ','رصین سازه')+`<main>
    <form class="card" id="authForm" style="max-width:520px;margin:24px auto">
      <h2>${setup?'حسن، رمز مدیر را انتخاب کن':'خوش آمدی'}</h2>
      ${setup?`<p>این صفحه فقط همین یک بار برای ساخت حساب مدیر اصلی است. ایمیل خودت را وارد کن و یک رمز تازه برای همین اپ انتخاب کن.</p>
      <p class="muted">رمز را برای هیچ‌کس، حتی لوتوس، نفرست و جایی امن یادداشت کن.</p>`:''}
      <label for="authEmail">نام کاربری یا ایمیل</label>
      <input id="authEmail" name="email" dir="ltr" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="نام کاربری یا ایمیل (مثل hasan)" required value="${esc(adminEmail)}">
      <label for="authPassword">${setup?'رمز تازه اپ':'رمز'}</label>
      <input id="authPassword" name="password" type="password" dir="ltr" autocomplete="${setup?'new-password':'current-password'}" ${setup?'minlength="10" ':''}required>
      ${setup?`<label for="authPassword2">تکرار رمز تازه</label><input id="authPassword2" name="password2" type="password" dir="ltr" autocomplete="new-password" minlength="10" required>
      <p class="muted">دست‌کم ۱۰ نویسه باشد.</p>`:''}
      <p id="authError" style="color:var(--danger-text);font-weight:700"></p>
      <button class="primary" style="width:100%;min-height:58px">${setup?'ساخت حساب و ورود':'ورود'}</button>
      ${setup?'':'<button type="button" id="backToPinBtn" style="width:100%;margin-top:10px;min-height:52px">ورود با نام کاربری و پین</button>'}
    </form>
    <div style="max-width:520px;margin:0 auto">${pwaInstallCard(true)}</div>
  </main>`;
  const btp=$('#backToPinBtn'); if(btp)btp.onclick=()=>authScreen(false,'','pin');
  $('#authForm').onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.target).entries());
    const btn=e.target.querySelector('button'); btn.disabled=true;
    $('#authError').textContent='';
    loginProgress.start();
    try{
      if(setup && data.password!==data.password2) throw new Error('رمز و تکرارش یکی نیست');
      await authPost(setup?'/api/auth/setup':'/api/auth/login',{email:data.email,password:data.password});
      await loginProgress.complete();
      page='home'; rasinSaveRoute('#home'); try{history.replaceState(null,'','#home');}catch{} await load();
      loginProgress.reset();
    }catch(err){ loginProgress.reset(); $('#authError').textContent=err.message; btn.disabled=false; }
  };
}
function changePasswordScreen(){
  $('#bottomNav').innerHTML='';
  $('#app').innerHTML=header('تغییر رمز موقت')+`<main>
    <form class="card" id="changePasswordForm" style="max-width:520px;margin:24px auto">
      <p>برای ادامه، رمز موقتی را که مدیر داده به یک رمز تازه و شخصی عوض کن.</p>
      <label for="pwChangeCurrent">رمز موقت فعلی</label><input id="pwChangeCurrent" name="currentPassword" type="password" dir="ltr" autocomplete="current-password" required>
      <label for="pwChangeNew">رمز تازه</label><input id="pwChangeNew" name="newPassword" type="password" dir="ltr" autocomplete="new-password" minlength="8" required>
      <label for="pwChangeNew2">تکرار رمز تازه</label><input id="pwChangeNew2" name="newPassword2" type="password" dir="ltr" autocomplete="new-password" minlength="8" required>
      <p id="authError" style="color:var(--danger-text);font-weight:700"></p>
      <button class="primary" style="width:100%;min-height:58px">ذخیره رمز تازه</button>
      <button type="button" style="width:100%;margin-top:10px" data-ui="click:logout">خروج</button>
    </form></main>`;
  $('#changePasswordForm').onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.target).entries());
    const btn=e.target.querySelector('button.primary'); btn.disabled=true;
    try{
      if(data.newPassword!==data.newPassword2) throw new Error('رمز تازه و تکرارش یکی نیست');
      await authPost('/api/auth/change-password',{currentPassword:data.currentPassword,newPassword:data.newPassword});
      toast('رمز عوض شد','success'); page='home'; rasinSaveRoute('#home'); try{history.replaceState(null,'','#home');}catch{} await load();
    }catch(err){ $('#authError').textContent=err.message; btn.disabled=false; }
  };
}
window.logout=async()=>{
  if(navigator.onLine===false){ toast(ONLINE_ONLY_MSG+' (برای خروج باید اینترنت وصل باشد)','error'); return; }
  const pend=myPendingQueue().length;
  const failedN=myFailedQueue().length;
  const photoN=myPhotoQueue().length;
  if(pend||failedN||photoN){
    const parts=[];
    if(pend)parts.push(fmt(pend)+' تغییر هنوز همگام‌سازی نشده');
    if(failedN)parts.push(fmt(failedN)+' تغییر ناموفق (همگام‌نشده)');
    if(photoN)parts.push(fmt(photoN)+' عکس در صف آپلود');
    if(!await showConfirmModal({title:'خروج از حساب',message:parts.join(' و ')+' است. با خروج، این موارد از گوشی پاک می‌شود. خارج می‌شوی؟',confirmText:'خروج',danger:true}))return;
  }
  try{ await authPost('/api/auth/logout',{}); }catch(e){ toast(ONLINE_ONLY_MSG,'error'); return; }
  try{ if(window.__rasinPersonal&&window.__rasinPersonal.cleanup) window.__rasinPersonal.cleanup(); }catch(e){}
  // Shared-device safety: drop cached data and this user's pending/failed offline items.
  const meEmail=S?.me?.email;
  clearOfflineAuthData();
  if(meEmail){ saveOfflineQueue(offlineQueue().filter(i=>i.owner!==meEmail)); saveOfflineFailed(offlineFailed().filter(i=>i.owner&&i.owner!==meEmail)); savePhotoQueue(photoQueue().filter(i=>i.owner!==meEmail)); if(!offlineQueue().length) deleteKV(OFFLINE_IDMAP_KEY); }
  offlineMode=false; offlineSavedAt=null;
  supportTicketsList=null; supportTicketsError='';
  if(window.__rasinInvestments&&window.__rasinInvestments.cleanupOnLogout)try{window.__rasinInvestments.cleanupOnLogout();}catch{}
  if(window.__rasinOwnerUI&&window.__rasinOwnerUI.cleanup)try{window.__rasinOwnerUI.cleanup();}catch{}
  rasinClearRoute();
  if(IS_PREVIEW_SHELL){ S=null; try{delete document.documentElement.dataset.ownerLayout;}catch{} await dropShellCaches(); location.replace('/?t='+Date.now()); return; }
  S=null; page='home'; try{history.replaceState(null,'','#home');}catch{} try{delete document.documentElement.dataset.ownerLayout;}catch{} document.body.classList.remove('rd'); await load();
};
function loadErrorScreen(msg){
  $('#bottomNav').innerHTML='';
  $('#app').innerHTML=`<main><div class="card" style="text-align:center;margin-top:40px"><h1>اتصال برقرار نشد</h1><p>${esc(msg)}</p><p class="muted">اطلاعاتت سر جاش است؛ فقط اینترنت به سرور نرسید.</p><button class="primary" style="width:100%;min-height:56px" data-ui="click:load">${IS_PREVIEW_SHELL?'تلاش مجدد':'دوباره تلاش کن'}</button></div></main>`;
  if(window.__pvHooks&&window.__pvHooks.onLoadError)try{window.__pvHooks.onLoadError(msg);}catch{}
}
/* module 03-pages.js — loaded only as part of the concatenated app.js */
async function load(attempt=0){
  let r;
  if(navigator.onLine===false&&cachedState()){ enterOfflineFromCache(); return; }
  if(attempt===0) showCachedWhileLoading();
  const cachedSnap=cachedState();
  const haveCached=!!cachedSnap;
  // With cached data already on screen there is no reason to wait long for the server.
  const stateTimeout=haveCached?8000:20000;
  const maxRetry=haveCached?0:1;
  const fetchStartedAt=Date.now();
  let usedDelta=false;
  const deltaCursor=cachedSnap?Number(cachedSnap.stateCursor||0):0;
  if(attempt===0&&cachedSnap&&cachedSnap.state&&deltaCursor>0){
    try{
      const since=Math.max(0,Math.floor(deltaCursor)-STATE_DELTA_SKEW_MS);
      const dr=await fetchTimeout('/api/state?delta=1&since='+since+'&limit='+STATE_DELTA_LIMIT,{cache:'no-store'},stateTimeout);
      let dd=null; try{dd=await dr.json();}catch{}
      if(dr.ok&&dd&&dd.delta===true){
        const merged=applyStateDelta(cachedSnap.state,dd);
        if(merged){ S=merged; usedDelta=true; lastStateSyncAt=Number(dd.serverTime)||Date.now(); }
      }
      // deltaFallback / non-delta / merge failure: fall through to the full load below.
    }catch(e){ /* delta attempt failed: the full fetch below reports it the same way */ }
  }
  if(!usedDelta){
  try{ r=await fetchTimeout('/api/state',{cache:'no-store'},stateTimeout); }
  catch(e){
    if(attempt<maxRetry){ await new Promise(res=>setTimeout(res,2000)); return load(attempt+1); }
    if(showingCachedWhileLoading&&S){ offlineMode=true; showingCachedWhileLoading=false; try{render();}catch{} return; }
    if(enterOfflineFromCache())return;
    loadErrorScreen(e.message); return;
  }
  let d; try{d=await r.json();}catch{
    if(attempt<maxRetry){ await new Promise(res=>setTimeout(res,2000)); return load(attempt+1); }
    if(showingCachedWhileLoading&&S){ offlineMode=true; showingCachedWhileLoading=false; try{render();}catch{} return; }
    if(enterOfflineFromCache())return;
    loadErrorScreen('پاسخ سرور کامل نرسید.'); return;
  }
  if(!r.ok){
    if(d.code==='PASSWORD_CHANGE_REQUIRED'){changePasswordScreen();return;}
    if(r.status===401){
      clearOfflineAuthData();
      offlineMode=false; showingCachedWhileLoading=false; S=null;
      if(d.setupRequired!==undefined){ authScreen(!!d.setupRequired,d.adminEmail||''); return; }
      let st={setupRequired:false};
      try{ st=await (await fetchTimeout('/api/auth/status',{cache:'no-store'},15000)).json(); }catch{}
      if(st.me?.must_change_password){changePasswordScreen();return;}
      authScreen(!!st.setupRequired,st.adminEmail||'');
      return;
    }
    $('#app').innerHTML=`<main><div class="card"><h1>دسترسی ممکن نیست</h1><p>${esc(d.error||'خطا')}</p><button class="primary" style="width:100%;min-height:52px" data-ui="click:load">دوباره تلاش کن</button></div></main>`;return;
  }
  S=normalizeState(d)||d;
  lastStateSyncAt=fetchStartedAt;
  }
  showingCachedWhileLoading=false; offlineMode=false;
  rasinGuardRouteForUser();
  if(typeof reconcileNativeSyncOutcomes==='function') reconcileNativeSyncOutcomes();
  if(typeof mirrorQueuesToNative==='function') mirrorQueuesToNative();
  cacheState(S); offlineSavedAt=Date.now();
  if(myPendingQueue().length) rebuildOfflineView(); // show not-yet-synced changes on top of fresh server data
  reportMonth=reportMonth||thisMonth(); calMonth=calMonth||thisMonth();
  let regDraft=null;
  if(page==='register'){ const f=$('#columnForm'); const code=f?.querySelector('[name="code"]')?.value||''; const w=f?.querySelector('[name="weight_kg"]')?.value||'';
    if(code||w) regDraft={project_id:$('#colProject')?.value||'',phase_id:$('#colPhase')?.value||'',priority_id:$('#colPriority')?.value||'',code,weight_kg:w,work_date:f.querySelector('[name="work_date"]')?.value||'',status:$('#colStatus')?.value||'assembled'}; }
  render();
  if(regDraft){ const f=$('#columnForm'); if(f){ const set=(sel,v)=>{const el=f.querySelector(sel); if(el&&v!==undefined&&v!=='')el.value=v;};
    set('#colProject',regDraft.project_id); set('[name="code"]',regDraft.code); set('[name="weight_kg"]',regDraft.weight_kg); set('[name="work_date"]',regDraft.work_date); set('#colStatus',regDraft.status);
    f.querySelector('[name="weight_kg"]')?.dispatchEvent(new Event('input',{bubbles:true})); renderFormPhotoPreviews(null); } }
  syncQueue().then(()=>flushPhotoQueue());
  syncPushSubscription();
}
const SUCCESS_MESSAGES={'part.bulkUpsert':'قطعات در فهرست آماده ذخیره شد','part.delete':'قطعه از فهرست حذف شد','part.clearProject':'فهرست قطعات پروژه پاک شد','part.moveColumnsToParts':'ستون‌ها به فهرست قطعات منتقل شدند','column.create':'ستون ثبت شد','column.update':'ویرایش ستون ذخیره شد','column.status':'وضعیت ستون عوض شد','column.delete':'ستون حذف شد','project.create':'پروژه ساخته شد','project.update':'پروژه ذخیره شد','project.archive':'وضعیت بایگانی پروژه تغییر کرد','phase.create':'فاز اضافه شد','phase.delete':'فاز حذف شد','priority.create':'اولویت اضافه شد','priority.bulk':'اولویت‌ها ساخته شدند','priority.delete':'اولویت حذف شد','expense.create':'هزینه ثبت شد','expense.update':'ویرایش هزینه ذخیره شد','expense.delete':'هزینه حذف شد','attendance.upsert':'حضور ثبت شد','attendance.delete':'ثبت حضور حذف شد','note.create':'یادداشت ثبت شد','note.delete':'یادداشت حذف شد','invoice.create':'صورت‌وضعیت ساخته شد','invoice.status':'وضعیت صورت‌وضعیت عوض شد','invoice.delete':'صورت‌وضعیت حذف شد','payment.create':'دریافتی شرکت ثبت شد','payment.update':'ویرایش دریافتی ذخیره شد','payment.delete':'دریافتی حذف شد','payout.update':'پرداخت ویرایش شد','payout.delete':'پرداخت حذف شد','user.create':'شخص اضافه شد و رمز موقت ساخته شد','user.update':'دسترسی ذخیره شد','user.resetPassword':'رمز موقت تازه ساخته شد','backup.create':'پشتیبان ساخته شد','backup.restore':'پشتیبان بازیابی شد','backup.externalRun':'پشتیبان بیرونی ذخیره شد','backup.r2Run':'پشتیبان بیرونی ذخیره شد'};
function successMessage(type,payload={},result=null){if(type==='payout.create')return payload.kind==='advance'?'مساعده ثبت شد':'پرداخت سهم ثبت شد';if(type==='session.revokeAll'){const n=Number(result?.revoked||0);return n?fmt(n)+' نشست دیگر باطل شد (نشست این دستگاه فعال ماند)':'نشست فعال دیگری برای ابطال نبود';}if(type==='session.revokeUser'){const n=Number(result?.revoked||0);return n?fmt(n)+' نشست این کاربر باطل شد':'نشست فعال دیگری برای این کاربر نبود';}return SUCCESS_MESSAGES[type]||'ثبت شد';}
let actionBusy=false;
async function action(type,payload={},opts={}){
  if(actionBusy){toast('درخواست قبلی هنوز در حال انجام است','error');return;}
  if(type==='column.create'){
    const code=normalizeCode(payload.code);
    const dup=S.columns.some(c=>c.project_id===payload.project_id&&normalizeCode(c.code)===code)
      ||offlineQueue().some(i=>i.payload.project_id===payload.project_id&&normalizeCode(i.payload.code)===code);
    if(dup){toast('این کد قبلاً در همین پروژه ثبت شده است','error');throw new Error('duplicate code');}
  }
  if(offlineMode||navigator.onLine===false){
    if(OFFLINE_QUEUEABLE.has(type)) return await queueOfflineAction(type,payload);
    toast(ONLINE_ONLY_MSG,'error');
    throw new Error('offline');
  }
  actionBusy=true;
  try{
    let r;
    const key=crypto.randomUUID();
    try{
      const fp=fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key,'x-box-app':'1'},body:JSON.stringify({type,payload})},30000).then(resp=>({resp})).catch(err=>({err}));
      let raced=await Promise.race([fp,new Promise(res=>setTimeout(()=>res(null),ACTION_STALL_MS))]);
      if(raced===null){
        if(OFFLINE_QUEUEABLE.has(type)){
          // Network stalls (workshop wifi without upstream): queue now with
          // the same key instead of freezing on submitting for 30s. A late
          // response is deduped server-side by this idempotency key.
          offlineMode=true;
          return await queueOfflineAction(type,payload,key);
        }
        raced=await fp;
      }
      if(raced.err) throw raced.err;
      r=raced.resp;
    }
    catch(e){
      if(OFFLINE_QUEUEABLE.has(type)){
        // Same idempotency key is kept in the queue: if the request actually
        // reached the server before the connection dropped, the retry is
        // recognised and no duplicate record is created.
        offlineMode=true;
        return await queueOfflineAction(type,payload,key);
      }
      toast(ONLINE_ONLY_MSG+'؛ '+e.message,'error'); throw e;
    }
    let d; try{d=await r.json();}catch{toast('پاسخ سرور کامل نرسید؛ صفحه را تازه کن و چک کن ثبت شده یا نه.','error');throw new Error('bad response');}
    if(!r.ok){toast(d.error||'خطا رخ داد','error');if(r.status===401||d.code==='PASSWORD_CHANGE_REQUIRED')await load();throw new Error(d.error);}
    if(type==='expense.update'||type==='expense.delete')editingExpenseId=null;if(type==='payment.update'||type==='payment.delete')editingPaymentId=null;if(!opts.suppressSuccessToast)toast(successMessage(type,payload,d.result),'success');
    // Refresh in the background: the record is already saved server-side, so
    // the form must free up (and the next entry must be allowed) immediately
    // instead of waiting for the full state reload on slow connections.
    load().catch(()=>{});
    return d.result;
  } finally {
    actionBusy=false;
  }
}
// Records an action locally and queues it for automatic sync.
async function queueOfflineAction(type,payload,key){
  const createsNew=['column.create','expense.create','note.create','phase.create','priority.create','project.create','payment.create','payout.create'].includes(type);
  const localId=createsNew?newLocalId():null;
  const item=await queueOfflineItem(type,payload,key,localId);
  if(!item){
    toast('ذخیره آفلاین نشد. تا وقتی اینترنت وصل شود برنامه را نبند.','error');
    return {queued:false};
  }
  applyOptimistic(type,payload,localId);
  toast('آفلاین ذخیره شد: '+offlineActionLabel(type)+' — وقتی اینترنت وصل شد خودش ارسال می‌شود');
  render();
  return {queued:true,id:localId||payload.id};
}
window.changeStatus=(type,payload)=>{action(type,payload).catch(()=>render());};
function splitShares(total){const sign=total<0?-1:1,a=Math.abs(total),b=Math.floor(a/3),r=a%3;return[0,1,2].map(i=>sign*(b+(i<r?1:0)));}
function sums(cols){return{count:cols.length,grams:cols.reduce((s,c)=>s+c.weight_grams,0),amount:cols.reduce((s,c)=>s+c.amount,0)};}
// میانگین روزانه: مبلغ (تومان) و وزن (گرم) ستون‌ها بر اساس تاریخ ثبت جلالی.
// دو مبنا جدا حساب می‌شود تا عدد گمراه‌کننده نباشد: روزهای کاری دارای ثبت
// و روزهای تقویمی بازه. محاسبه سبک و فقط از state موجود است.
function dailyAverageStats(cols,calendarDays){
  const byDay=new Map(); let amount=0,grams=0,count=0;
  for(const c of (Array.isArray(cols)?cols:[])){
    const day=String(c&&c.work_date||'').trim(); if(!day) continue;
    const a=Number(c.amount)||0, g=Number(c.weight_grams)||0;
    amount+=a; grams+=g; count++;
    const cur=byDay.get(day)||{day,amount:0,grams:0,count:0};
    cur.amount+=a; cur.grams+=g; cur.count++; byDay.set(day,cur);
  }
  const days=[...byDay.values()].sort((a,b)=>a.day.localeCompare(b.day));
  const workDays=days.length;
  const calDays=Number(calendarDays)>0?Number(calendarDays):workDays;
  const best=days.reduce((top,d)=>!top||d.amount>top.amount||(d.amount===top.amount&&d.grams>top.grams)?d:top,null);
  return {count,amount,grams,workDays,calendarDays:calDays,days,best,
    avgWorkAmount:workDays?amount/workDays:0,avgWorkGrams:workDays?grams/workDays:0,
    avgCalAmount:calDays?amount/calDays:0,avgCalGrams:calDays?grams/calDays:0};
}
function millionToman(n){return fmtNum((Number(n)||0)/1000000,2);}
function tonText(grams){return fmtNum((Number(grams)||0)/1000000,2);}
function monthElapsedDays(ym){
  const p=parseJalaliYM(ym); if(!p) return 0;
  const cur=thisMonth();
  if(ym>cur) return 0;
  if(ym===cur) return Number(todayJalali().slice(8,10))||1;
  return jalaliMonthLength(p.y,p.m);
}
function dailyAvgLine(label,st,calLabel){
  if(!st.workDays) return `<div class="daily-avg-row"><span>${label}</span><span class="muted">ثبتی نیست</span></div>`;
  return `<div class="daily-avg-row"><span>${label}<br><small class="muted">${fmt(st.workDays)} روز کاری</small></span><span class="daily-avg-vals"><b>${millionToman(st.avgWorkAmount)} میلیون تومان</b> / روز کاری<br><b>${tonText(st.avgWorkGrams)} تن</b> / روز کاری${calLabel?`<br><small class="muted">${calLabel}: ${millionToman(st.avgCalAmount)} میلیون تومان • ${tonText(st.avgCalGrams)} تن</small>`:''}</span></div>`;
}
function dailyAverageHomeCard(){
  const tm=thisMonth(), lm=shiftMonth(tm,-1);
  const cur=dailyAverageStats(S.columns.filter(c=>c.work_month===tm),monthElapsedDays(tm));
  const prev=dailyAverageStats(S.columns.filter(c=>c.work_month===lm),monthElapsedDays(lm));
  const all=dailyAverageStats(S.columns,0);
  if(redesignOn()){
    const pct=prev.avgWorkAmount?Math.round((cur.avgWorkAmount/prev.avgWorkAmount-1)*100):null;
    return `<div class="card rd-hero"><div class="rd-hero-label">میانگین روزانه ، این ماه</div>
      <div class="rd-hero-value">${millionToman(cur.avgWorkAmount)} میلیون تومان</div>
      ${pct!==null?`<span class="rd-hero-badge">${fmt(Math.abs(pct))}٪ ${pct>=0?'بیشتر':'کمتر'} از ماه گذشته</span>`:''}
      <div class="rd-hero-foot"><span class="rd-hero-ton">${tonText(cur.avgWorkGrams)} تن در روز</span><span class="muted">${fmt(cur.workDays)} روز کاری</span></div>
    </div>`;
  }
  return `<div class="card daily-avg-card"><div class="row"><h2 style="margin:0">میانگین روزانه</h2><button class="fixed" data-ui="click:go" data-ui-args="[&quot;report&quot;]">گزارش</button></div>
    ${dailyAvgLine('این ماه',cur,'میانگین تقویمی تا امروز')}
    ${dailyAvgLine('ماه گذشته',prev,'میانگین تقویمی ماه')}
    ${dailyAvgLine('کل دوره',all,'')}
  </div>`;
}
function dailyAverageReportCard(cols,ym){
  const st=dailyAverageStats(cols,monthElapsedDays(ym));
  if(!st.workDays) return `<div class="card daily-avg-card"><h2>میانگین روزانه</h2><p class="muted">در این ماه ستونی ثبت نشده است.</p></div>`;
  const max=Math.max(1,...st.days.map(d=>d.amount));
  const bars=st.days.map(d=>`<div class="daily-bar" title="${esc(datePlain(d.day))} — ${fmt(d.amount)} تومان • ${tonText(d.grams)} تن"><span class="${st.best&&d.day===st.best.day?'best':''}" style="height:${Math.max(4,Math.round(d.amount/max*100))}%"></span><small>${fmt(Number(d.day.slice(8,10)))}</small></div>`).join('');
  return `<div class="card daily-avg-card"><h2>میانگین روزانه ${dateHtml(ym)}</h2>
    ${dailyAvgLine('روزهای کاری دارای ثبت',st,'')}
    <div class="daily-avg-row"><span>میانگین تقویمی<br><small class="muted">${fmt(st.calendarDays)} روز از ماه</small></span><span class="daily-avg-vals"><b>${millionToman(st.avgCalAmount)} میلیون تومان</b> / روز<br><b>${tonText(st.avgCalGrams)} تن</b> / روز</span></div>
    ${st.best?`<p>بهترین روز: <b>${dateHtml(st.best.day)}</b> — ${millionToman(st.best.amount)} میلیون تومان • ${tonText(st.best.grams)} تن • ${fmt(st.best.count)} ستون</p>`:''}
    <div class="daily-bars" role="img" aria-label="نمودار مبلغ روزانه ماه">${bars}</div>
    <p class="muted" style="font-size:12px;margin:6px 0 0">ارتفاع هر ستون مبلغ همان روز است؛ عدد زیر ستون، روز ماه شمسی است.</p>
  </div>`;
}

const SVG_ICONS={
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/>',
  register:'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  columns:'<rect x="4" y="4" width="6" height="16" rx="1.5"/><rect x="14" y="4" width="6" height="16" rx="1.5"/>',
  report:'<path d="M4 20h16"/><path d="M7 16v-5M12 16V7M17 16v-8"/>',
  payments:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  attendance:'<circle cx="9" cy="8" r="3.5"/><path d="M3 19c0-3 2.5-5 6-5s6 2 6 5"/><path d="m16 11 2 2 4-4"/>',
  notes:'<path d="M6 3h12a2 2 0 0 1 2 2v14l-4-3H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 8h8M8 12h5"/>',
  invoices:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  expenses:'<path d="M4 7h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"/><path d="M4 7l2-3h12l2 3"/><path d="M9 13h6"/>',
  projects:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
  compare:'<path d="M4 18V8m5 10V5m6 13v-7m5 7V9"/>',
  support:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>',
  print:'<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  moon:'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  auto:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  more:'<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  upload:'<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download:'<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  checkSquare:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  xClose:'<path d="M6 6l12 12M18 6 6 18"/>',
  checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
  camera:'<path d="M4 8h3l2-3h6l2 3h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="14" r="3.5"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/>',
  trash:'<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14"/><path d="M10 11v6M14 11v6"/>',
  wifi:'<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
  wifiOff:'<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M5 13a10 10 0 0 1 5.2-2.6"/><path d="M14.8 10.6A10 10 0 0 1 19 13"/><circle cx="12" cy="19.5" r=".8" fill="currentColor"/>',
  signal:'<path d="M5 20v-3"/><path d="M10 20v-6"/><path d="M15 20V9"/><path d="M20 20V5"/>',
  refresh:'<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
  clipboard:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5A1.5 1.5 0 0 1 10.5 1h3A1.5 1.5 0 0 1 15 2.5V4"/><path d="M9 11h6M9 15h4"/>',
  pkg:'<path d="M12 2 3 7v10l9 5 9-5V7l-9-5Z"/><path d="M3 7l9 5 9-5"/><path d="M12 12v10"/>',
  alert:'<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><circle cx="12" cy="17" r=".8" fill="currentColor"/>',
  sparkle:'<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1Z"/>'
,wallet:'<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M4 10v8a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1"/><circle cx="16.5" cy="14.5" r="1" fill="currentColor" stroke="none"/>',trendingUp:'<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'};
function svgIcon(name,cls=''){return `<svg${cls?` class="${cls}"`:''} viewBox="0 0 24 24" aria-hidden="true">${SVG_ICONS[name]||SVG_ICONS.home}</svg>`;}
function brandEmblemSvg(){
  return '<img class="inv-logo" src="/icon-192.png" alt="" aria-hidden="true" decoding="async">';
}
let _navSig='';
// Redesign: released to every signed-in user (v77).
const RD_KEY='rasinRedesignPrimary';
function redesignAllowed(){return !!(typeof S!=='undefined'&&S&&S.me);}
function redesignOn(){try{return redesignAllowed()&&localStorage.getItem(RD_KEY)!=='0';}catch{return redesignAllowed();}}
window.toggleRedesign=()=>{if(!redesignAllowed())return;const next=redesignOn()?'0':'1';try{localStorage.setItem(RD_KEY,next);}catch{}render();toast(next==='1'?'ظاهر تازه فعال شد':'ظاهر قبلی فعال شد','info');};
function redesignCard(){
  if(!redesignAllowed())return '';
  const on=redesignOn();
  return `<div class="card"><h2>ظاهر تازه برنامه</h2>
    <p class="muted" style="margin:0 0 10px;font-size:14px">ظاهر تازه برای همه فعال است. اگر بخواهید می‌توانید روی همین گوشی به ظاهر قبلی برگردید.</p>
    <button type="button" class="${on?'':'primary'}" style="width:100%;min-height:52px" data-ui="click:toggleRedesign" aria-pressed="${on?'true':'false'}">${on?'خاموش‌کردن ظاهر تازه':'روشن‌کردن ظاهر تازه'}</button>
  </div>`;
}
// Admin preview channel: server-side and per session. While the switch is on,
// the Worker serves the preview shell files and preview version only to THIS
// admin session; every other user and session stays on the stable version.
function previewChannelCard(){
  if(!isAdmin())return '';
  const pv=S&&S.previewChannel;
  if(!pv||!pv.available)return '';
  const on=!!pv.enabled;
  return `<div class="card" id="previewChannelCard"><h2>کانال نسخه آزمایشی</h2>
    <p class="muted" style="margin:0 0 10px;font-size:14px">${on?'الان نسخه آزمایشی فقط برای نشست همین دستگاه شما فعال است؛ بقیه کاربران همان نسخه پایدار را می‌بینند. با خاموش کردن کلید، بی‌درنگ به نسخه پایدار برمی‌گردید.':'تا وقتی این کلید خاموش است همه کاربران همان نسخه پایدار را می‌بینند. با روشن کردن آن، فایل‌ها و نسخه آزمایشی فقط برای نشست همین حساب مدیر نمایش داده می‌شود.'}</p>
    <div class="preview-toggle-row">
      <span id="previewChannelLabel"><b>نمایش نسخه آزمایشی</b><br><small class="muted">${on?'روشن — نسخه آزمایشی':'خاموش — نسخه پایدار'}</small></span>
      <button type="button" role="switch" aria-checked="${on?'true':'false'}" aria-labelledby="previewChannelLabel" class="preview-switch${on?' on':''}" data-ui="click:togglePreviewChannel">${on?'روشن':'خاموش'}</button>
    </div>
  </div>`;
}
async function dropShellCaches(){
  try{ if(window.caches&&caches.keys){ const keys=await caches.keys(); await Promise.all(keys.filter(k=>k.indexOf('box-shell-')===0).map(k=>caches.delete(k))); } }catch{}
}
async function switchShellChannel(channel){
  try{ if(navigator.serviceWorker&&navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({type:'PREVIEW_MODE',enabled:channel==='preview'}); }catch{}
  await dropShellCaches();
  try{ sessionStorage.removeItem('rasinUpdateAppliedTo'); }catch{}
  const u=new URL(location.href);
  u.search='';
  u.searchParams.set('channel',channel);
  u.searchParams.set('t',String(Date.now()));
  location.replace(u.toString());
}
window.togglePreviewChannel=async()=>{
  if(!isAdmin())return;
  const pv=S&&S.previewChannel;
  if(!pv||!pv.available)return;
  const next=!pv.enabled;
  const btn=document.querySelector('#previewChannelCard [role="switch"]');
  if(btn)btn.disabled=true;
  try{
    const r=await authPost('/api/preview-channel',{enabled:next});
    if(S&&r.preview)S.previewChannel=r.preview;
    toast(next?'نسخه آزمایشی روشن شد؛ صفحه بازنشانی می‌شود…':'در حال برگشت به نسخه پایدار…','info');
    await switchShellChannel(next?'preview':'stable');
  }catch(err){
    toast(err.message||'تغییر کانال آزمایشی ممکن نشد','error');
    if(btn)btn.disabled=false;
  }
};
function nav(){
  if(columnOnly()){
    const el=$('#bottomNav');
    const items=[['columns','ستون‌ها'],['register','ثبت']];
    const sig='column-only';
    if(sig!==_navSig||!el.children.length){
      _navSig=sig;
      el.innerHTML=items.map(([id,label])=>`<button data-nav-id="${id}" data-ui="click:go" data-ui-args="${esc(JSON.stringify([id]))}">${svgIcon(id,'nav-ic')}<span>${label}</span></button>`).join('')+`<button data-nav-id="logout" data-ui="click:logout">${svgIcon('xClose','nav-ic')}<span>خروج</span></button>`;
    }
    el.querySelectorAll('button[data-nav-id]').forEach(b=>{
      const on=b.dataset.navId===page;
      b.classList.toggle('active',on);
      if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    });
    return;
  }
  const rd=redesignOn();
  const items=rd?[['home','خانه'],['columns','ستون‌ها']]:[['home','خانه']];
  if(canEdit()) items.push(['register','ثبت']);
  if(rd) items.push(['report','گزارش'],['payments','دریافتی‌ها']);
  else items.push(['columns','ستون‌ها'],['report','گزارش'],['payments','دریافتی‌ها']);
  const sig=items.map(x=>x[0]).join(',')+(rd?'|rd':'');
  const el=$('#bottomNav');
  if(sig!==_navSig||!el.children.length){
    _navSig=sig;
    el.innerHTML=items.map(([id,label])=>`<button data-nav-id="${id}" data-ui="click:go" data-ui-args="${esc(JSON.stringify([id]))}">${svgIcon(id,'nav-ic')}<span>${label}</span></button>`).join('');
  }
  el.querySelectorAll('button[data-nav-id]').forEach(b=>{
    const secOpen=document.documentElement.classList.contains('pl-section-open')||document.documentElement.classList.contains('inv-section-open')||document.body.classList.contains('pl-section-open')||document.body.classList.contains('inv-section-open');
    const on=!secOpen&&b.dataset.navId===page;
    b.classList.toggle('active',on);
    if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
}
let _settingsTab='security';
window.setSettingsTab=(tab)=>{
  _settingsTab=tab;
  document.querySelectorAll('[data-settings-panel]').forEach(p=>{p.hidden=p.dataset.settingsPanel!==tab;});
  document.querySelectorAll('[data-settings-tab-btn]').forEach(b=>{const on=b.dataset.settingsTabBtn===tab;b.classList.toggle('active',on);b.setAttribute('aria-selected',on?'true':'false');});
};
window.openPersonalSection=()=>{
  if(!isPrimaryMe())return;
  if(window.__rasinPersonal&&window.__rasinPersonal.openMain){window.__rasinPersonal.openMain(true);return;}
  rasinSaveRoute('#personal');
  if(location.hash!=='#personal'){try{history.pushState(null,'','#personal');}catch{} location.hash='#personal';}
};
window.openInvestmentsSection=()=>{
  if(!isAdmin())return;
  if(window.__rasinInvestments&&window.__rasinInvestments.openList){window.__rasinInvestments.openList(true);return;}
  rasinSaveRoute('#investments');
  if(location.hash!=='#investments'){try{history.pushState(null,'','#investments');}catch{} location.hash='#investments';}
};
window.openOwnerPortfolio=()=>{
  if(!isPrimaryMe())return;
  if(window.__rasinOwnerUI&&window.__rasinOwnerUI.openPortfolio){window.__rasinOwnerUI.openPortfolio(true);return;}
  rasinSaveRoute('#my-investments');
  if(location.hash!=='#my-investments'){try{history.pushState(null,'','#my-investments');}catch{} location.hash='#my-investments';}
};
window.go=(p,push=true)=>{
  if(columnOnly()&&!['columns','register'].includes(p)) p='columns';
  editingColumnId=null; if(p==='register')regFormDirty=false;
  if(p!=='register')pendingColumnPhotos=[];
  page=p;
  rasinSaveRoute('#'+p);
  if(push&&window.history&&history.pushState&&location.hash!=='#'+p){
    try{history.pushState({page:p},'','#'+p);}catch{}
  }
  render();
  triggerViewEnter();
  try{window.scrollTo({top:0,left:0,behavior:'instant'});}catch{window.scrollTo(0,0);}
  if(p==='support'&&!offlineMode)loadSupportTickets();
};
window.addEventListener('popstate',e=>{
  const m=$('#modalRoot');
  if(m&&m.innerHTML){closeModal();return;}
  if(S)go(e.state?.page||'home',false);
});
window.addEventListener('hashchange',()=>{ if(rasinValidRoute(location.hash||'')) rasinSaveRoute(location.hash); });
const THEME_KEY='rasinTheme';
const _themeMql=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
function getThemePref(){
  try{const v=localStorage.getItem(THEME_KEY);return (v==='light'||v==='dark'||v==='auto')?v:'light';}catch{return 'light';}
}
function resolveTheme(pref){
  if(pref==='dark')return 'dark';
  if(pref==='auto')return (_themeMql&&_themeMql.matches)?'dark':'light';
  return 'light';
}
function syncThemeControls(pref,resolved){
  const isDark=resolved==='dark';
  document.querySelectorAll('.theme-toggle-btn').forEach(btn=>{
    btn.innerHTML=svgIcon(isDark?'sun':'moon');
    const lbl=isDark?'تغییر به حالت روز':'تغییر به حالت شب';
    btn.setAttribute('aria-label',lbl);
    btn.setAttribute('title',lbl);
  });
  document.querySelectorAll('.theme-seg button[data-theme-opt]').forEach(btn=>{
    btn.classList.toggle('active',btn.dataset.themeOpt===pref);
    btn.setAttribute('aria-pressed',btn.dataset.themeOpt===pref?'true':'false');
  });
}
function applyTheme(pref,persist=false){
  const p=(pref==='light'||pref==='dark'||pref==='auto')?pref:'light';
  if(persist){try{localStorage.setItem(THEME_KEY,p);}catch{}}
  const resolved=resolveTheme(p);
  document.documentElement.dataset.theme=resolved;
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute('content',resolved==='dark'?'#0b1120':'#f8fafc');
  syncThemeControls(p,resolved);
  return resolved;
}
window.setThemePref=pref=>{
  applyTheme(pref,true);
  toast(pref==='dark'?'حالت شب فعال شد':pref==='light'?'حالت روز فعال شد':'حالت خودکار سیستم فعال شد','info');
};
window.toggleQuickTheme=()=>{
  const cur=document.documentElement.dataset.theme==='dark'?'dark':'light';
  applyTheme(cur==='dark'?'light':'dark',true);
};
if(_themeMql){
  const onSysTheme=()=>{if(getThemePref()==='auto')applyTheme('auto',false);};
  if(_themeMql.addEventListener)_themeMql.addEventListener('change',onSysTheme);
  else if(_themeMql.addListener)_themeMql.addListener(onSysTheme);
}
applyTheme(getThemePref(),false);
function renderThemeCard(){
  const pref=getThemePref();
  const opts=[['light','روشن','sun'],['dark','تیره','moon'],['auto','خودکار سیستم','auto']];
  return `<div class="card"><h2>ظاهر برنامه (حالت شب)</h2>
    <p class="muted" style="margin:0 0 10px;font-size:14px">برای کار در نور کم یا کارگاه می‌توانید حالت تیره یا خودکار سیستم را انتخاب کنید. چاپ و PDF صورت‌وضعیت همیشه سفید و رسمی می‌ماند.</p>
    <div class="theme-seg" role="group" aria-label="انتخاب تم برنامه">
      ${opts.map(([id,label,ic])=>`<button type="button" data-theme-opt="${id}" class="${pref===id?'active':''}" aria-pressed="${pref===id?'true':'false'}" data-ui="click:setThemePref" data-ui-args="${esc(JSON.stringify([id]))}">${svgIcon(ic)}<span>${label}</span></button>`).join('')}
    </div>
  </div>`;
}
function header(title,sub=''){
  const isDark=document.documentElement.dataset.theme==='dark';
  const lbl=isDark?'تغییر به حالت روز':'تغییر به حالت شب';
  const pvBadge=IS_PREVIEW_SHELL?'<span class="preview-channel-badge no-print" title="فقط برای مدیر — نسخه آزمایشی">نسخه آزمایشی</span>':'';
  return `<header><div class="header-row"><div><h1>${esc(title)}${pvBadge}</h1>${sub?`<p>${esc(sub)}</p>`:''}</div><button type="button" class="theme-toggle-btn no-print" data-ui="click:toggleQuickTheme" aria-label="${lbl}" title="${lbl}">${svgIcon(isDark?'sun':'moon')}</button></div></header>`;
}
function failedItemsHtml(failed){
  if(!failed.length)return '';
  return `<div class="failed-box">
    <div class="row" style="margin-bottom:8px"><b style="color:var(--danger-text)">خطاهای صف آفلاین (${fmt(failed.length)})</b><button class="fixed danger" style="min-height:40px;padding:6px 12px" data-ui="click:clearAllFailedItems">حذف همه خطاها</button></div>
    ${failed.map(f=>`<div class="failed-item">
      <div style="flex:1"><b>${esc(f.actionLabel||offlineActionLabel(f.type))}</b>${(f.summary||offlinePayloadSummary(f))?' — '+esc(f.summary||offlinePayloadSummary(f)):''}<br>
      <span style="color:var(--danger-text);font-size:14px">${esc(f.error||'خطای نامشخص')}</span><br>
      <span class="muted" style="font-size:13px">${dateTimeHtml(new Date(f.failedAt||f.queuedAt||Date.now()))}</span></div>
      <div class="fixed" style="display:flex;gap:6px"><button style="min-height:40px;padding:6px 12px" data-ui="click:retryFailedItem" data-ui-args="${esc(JSON.stringify([f.key]))}">تلاش مجدد</button><button class="danger" style="min-height:40px;padding:6px 12px" data-ui="click:deleteFailedItem" data-ui-args="${esc(JSON.stringify([f.key]))}">حذف</button></div>
    </div>`).join('')}
  </div>`;
}
function offlineSavedLabel(){
  if(!offlineSavedAt)return '';
  try{ return faDateTime(new Date(offlineSavedAt)); }catch{ return ''; }
}
function offlineBanner(){
  const pending=myPendingQueue();
  const failed=myFailedQueue();
  const photos=myPhotoQueue();
  if(!offlineMode&&!pending.length&&!failed.length&&!photos.length){
    return `<div class="offline-bar online-bar online-signal no-print" role="status" dir="rtl" aria-label="آنلاین — وصل به سرور و همه‌چیز همگام است" title="آنلاین — وصل به سرور و همه‌چیز همگام است"><span class="online-signal-icon" aria-hidden="true">${svgIcon('signal','ui-ic')}</span></div>`;
  }
  const lines=[];
  if(offlineMode){ const when=offlineSavedLabel(); lines.push('حالت آفلاین — نمایش آخرین داده‌های ذخیره‌شده'+(when?' ('+esc('\u2066'+when+'\u2069')+')':'')); }
  if(pending.length)lines.push(fmt(pending.length)+' تغییر در صف همگام‌سازی');
  if(photos.length)lines.push(fmt(photos.length)+' عکس در صف آپلود');
  if(failed.length)lines.push(fmt(failed.length)+' تغییر آفلاین با خطا متوقف شده است');
  const showSync=pending.length>0||photos.length>0||(!offlineMode&&failed.length>0)||(offlineMode&&navigator.onLine!==false);
  return `<div class="offline-bar no-print" role="status" dir="rtl">
    <div class="offline-bar-text">${offlineMode?svgIcon('wifiOff','ui-ic'):svgIcon('refresh','ui-ic')}<b>${lines.join(' • ')}</b>${offlineMode?'<br><span>ثبت‌ها و ویرایش‌های کارگاه روی گوشی ذخیره می‌شود و بعد از وصل شدن اینترنت خودش ارسال می‌شود.</span>':''}</div>
    ${showSync?`<button class="primary offline-bar-btn" data-ui="click:retryOfflineSync">همگام‌سازی الان</button>`:''}
    ${failed.length?`<div class="offline-bar-failed">${failedItemsHtml(failed)}</div>`:''}
  </div>`;
}
function offlineQueueCard(){
  const pending=myPendingQueue();
  const failed=myFailedQueue();
  const photos=myPhotoQueue();
  if(!pending.length&&!failed.length&&!photos.length)return '';
  return `<div class="card"><h2>صف همگام‌سازی آفلاین</h2>
    <div class="row"><span>در انتظار ارسال: <b>${fmt(pending.length)} تغییر${photos.length?' و '+fmt(photos.length)+' عکس':''}</b></span><button class="fixed primary" data-ui="click:retryOfflineSync">همگام‌سازی مجدد</button></div>
    ${failedItemsHtml(failed)}
  </div>`;
}
let lastRenderedHtml='',lastRenderedPage='',lastRenderedMain=null,lastRenderSwapped=true;
function regFormPreserveNeeded(){
  try{
    if(!document.querySelector('#columnForm')) return false;
    if(editingColumnId!=null) return true;
    return page==='register'&&(regFormDirty||pendingColumnPhotos.length>0);
  }catch{ return false; }
}
function render(){
  syncOwnerLayout();
  if(S&&columnOnly()&&!['columns','register'].includes(page)) page='columns';
  document.body.classList.toggle('rd',redesignOn());
  nav();
  const pages={home:homePage,register:registerPage,columns:columnsPage,projects:projectsPage,report:reportPage,calendar:calendarPage,expenses:expensesPage,attendance:attendancePage,invoices:invoicesPage,payments:paymentsPage,notes:notesPage,compare:comparePage,settings:settingsPage,support:supportPage};
  if(window.__pvHooks&&window.__pvHooks.tryPartialRender&&window.__pvHooks.tryPartialRender(page,pages)){ lastRenderedHtml='';lastRenderedPage='';lastRenderedMain=null; if(window.__pvHooks.onAfterRender)try{window.__pvHooks.onAfterRender(page,true);}catch{} return; }
  const appEl=$('#app');
  const nextHtml=offlineBanner()+(pages[page]||homePage)();
  // Re-rendering identical HTML only made the personal button (and the whole
  // page) blink on phones when load()/sync triggers fired. Skip the DOM swap.
  if(appEl&&nextHtml===lastRenderedHtml&&page===lastRenderedPage&&lastRenderedMain&&appEl.querySelector('main')===lastRenderedMain){
    if(window.__pvHooks&&window.__pvHooks.onAfterRender)try{window.__pvHooks.onAfterRender(page,false);}catch{}
    if(window.__rasinOwnerUI&&window.__rasinOwnerUI.onAfterRender&&isPrimaryMe()){try{if(!appEl.querySelector('[data-or-panel]')&&(page==='payments'||page==='report'||page==='columns'))window.__rasinOwnerUI.onAfterRender(page);}catch{}}
    return;
  }
  // A background load/sync must never wipe the column form the user is
  // filling (edit form opened over another page, or a dirty create form):
  // keep the live DOM node (values, photos, focus, scroll) and let the
  // submit/navigation path re-render when the entry is done.
  if(regFormPreserveNeeded()){ lastRenderSwapped=false; if(window.__pvHooks&&window.__pvHooks.onAfterRender)try{window.__pvHooks.onAfterRender(page,false);}catch{} return; }
  // Detach the personal home card so the very same node survives this render
  // instead of being destroyed and recreated (visible flicker).
  let preservedPersonalCard=null;
  try{ const pc=appEl&&appEl.querySelector('[data-pl-home-card="1"]'); if(pc&&isPrimaryMe()){ preservedPersonalCard=pc; pc.remove(); } }catch{}
  lastRenderSwapped=true;
  appEl.innerHTML=nextHtml;
  lastRenderedHtml=nextHtml; lastRenderedPage=page; lastRenderedMain=appEl.querySelector('main');
  if(preservedPersonalCard&&page==='home'&&isPrimaryMe()){
    try{
      const fresh=appEl.querySelector('[data-pl-home-card="1"]');
      if(fresh&&fresh.parentNode) fresh.replaceWith(preservedPersonalCard);
      else{ const lux=appEl.querySelector('.owner-lux-actions'); const grid=appEl.querySelector('.home-tools-grid'); if(lux) lux.appendChild(preservedPersonalCard); else if(grid) grid.appendChild(preservedPersonalCard); }
    }catch{}
  }
  bindForms();
  bindSupportForm();
  if(page==='columns'){ bindColSelectBar(); bindColChecks(); }
  if(page==='settings')refreshPushState();
  if(window.__pvHooks&&window.__pvHooks.onAfterRender)try{window.__pvHooks.onAfterRender(page,false);}catch{}
  if(window.__rasinOwnerUI&&window.__rasinOwnerUI.onAfterRender&&isPrimaryMe())try{window.__rasinOwnerUI.onAfterRender(page);}catch{}
}
window.addEventListener('online',()=>{ if(offlineMode||offlineQueue().length||photoQueue().length){ toast('اینترنت وصل شد؛ در حال همگام‌سازی…'); load().then(()=>flushPhotoQueue()); } });
let resumeSyncInFlight=false;
async function resumePendingSync(){
  if(resumeSyncInFlight||!S||document.hidden||navigator.onLine===false) return;
  if(typeof nativeSyncBridge==='function'){ try{ const b=nativeSyncBridge(); if(b&&typeof b.nativeSyncPing==='function') b.nativeSyncPing(); }catch{} }
  if(!offlineMode&&!myPendingQueue().length&&!myPhotoQueue().length) return;
  resumeSyncInFlight=true;
  try{
    await load();
    if(!offlineMode&&myPhotoQueue().length) await flushPhotoQueue();
    if(myPendingQueue().length||myPhotoQueue().length) scheduleSyncRetry();
  }finally{ resumeSyncInFlight=false; }
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) resumePendingSync(); });
window.addEventListener('focus',()=>resumePendingSync());
window.addEventListener('pageshow',()=>resumePendingSync());
window.addEventListener('offline',()=>{ if(S&&!offlineMode){ offlineMode=true; render(); } });
const markColumnFormDirty=e=>{ try{ if(e.target&&e.target.closest&&e.target.closest('#columnForm')) regFormDirty=true; }catch{} };
document.addEventListener('input',markColumnFormDirty);
// Some browsers fire only 'change' for <select>/date controls: the same
// dirty flag must be set there too or a background render erases the choice.
document.addEventListener('change',markColumnFormDirty);
function attendanceTodayCard(){
  const today=todayJalali();
  const labels={present:'حاضر',absent:'غایب',half:'نیم‌روز'};
  const rows=[1,2,3].map(slot=>{const a=S.attendance.find(x=>x.att_date===today&&Number(x.partner_slot)===slot);const st=a?.note==='__day_off__'?'تعطیل':(a?labels[a.status]||a.status:'ثبت نشده');return {name:partnerName(slot),st,present:a&&a.status==='present'};});
  const allPresent=rows.every(r=>r.present);
  return `<div class="card rd-attendance"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">حضور امروز</h2>${allPresent?'<span class="rd-hero-badge">هر سه حاضر</span>':''}</div>
    <div class="rd-attendance-row">${rows.map(r=>`<div class="rd-person"><span class="rd-avatar${r.present?' on':''}">${esc(String(r.name).slice(0,1))}</span><b>${esc(r.name)}</b><small class="muted">${esc(r.st)}</small></div>`).join('')}</div>
  </div>`;
}
function isPrimaryMe(){try{return !!(S&&S.me&&isAdmin()&&Number(S.me.is_primary)===1);}catch{return false;}}
function syncOwnerLayout(){try{if(isPrimaryMe())document.documentElement.dataset.ownerLayout='bento';else delete document.documentElement.dataset.ownerLayout;}catch{}}
function ownerColShapeSvg(){
  return '<svg class="owner-col-shape-svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false">'
    +'<polygon class="ocs-top" points="18,22 46,22 58,10 30,10"/>'
    +'<polygon class="ocs-side" points="46,22 46,50 58,38 58,10"/>'
    +'<path class="ocs-front" fill-rule="evenodd" d="M18 22h28v28H18z M25 29h14v14H25z"/>'
    +'<polygon class="ocs-sheen" points="18,22 26,22 26,50 18,50"/>'
    +'<rect class="ocs-hole" x="25" y="29" width="14" height="14"/>'
    +'</svg>';
}
function ownerColShapeTile(cls){
  if(!isPrimaryMe())return '';
  return '<span class="owner-col-shape '+(cls||'owner-col-shape-card')+'" aria-hidden="true">'+ownerColShapeSvg()+'</span>';
}
function primaryPinReminderCard(){
  if(!isPrimaryMe()||S.me.has_pin)return '';
  return `<div class="card pin-reminder-card" data-pin-reminder="1"><h2>پین مدیر اصلی تنظیم نشده است</h2><p class="muted" style="margin:0 0 10px">برای امنیت حسابت یک پین پنج‌رقمی بساز تا ورود با نام کاربری و پین فعال شود.</p><button class="primary" style="width:100%" data-ui="click:go" data-ui-args="${esc(JSON.stringify(['settings']))}">رفتن به تنظیمات و ساخت پین</button></div>`;
}
function homeStatusCard(){
  const pending=myPendingQueue(), failed=myFailedQueue(), photos=myPhotoQueue();
  const showSync=pending.length>0||photos.length>0||(!offlineMode&&failed.length>0)||(offlineMode&&navigator.onLine!==false);
  let syncText;
  if(offlineMode){const when=offlineSavedLabel(); syncText='آفلاین — آخرین داده ذخیره‌شده'+(when?' ('+when+')':'');}
  else if(pending.length||photos.length) syncText=fmt(pending.length)+' تغییر'+(photos.length?' و '+fmt(photos.length)+' عکس':'')+' در صف همگام‌سازی';
  else syncText='متصل و همگام';
  if(failed.length)syncText+=' • '+fmt(failed.length)+' خطای همگام‌سازی';
  const ext=S.externalBackup, bks=S.backups||[];
  let backupText='—';
  if(ext&&ext.last_success_at)backupText='بیرونی موفق: '+dateTimeHtml(new Date(ext.last_success_at))+(ext.last_size?' — '+fmt(ext.last_size)+' بایت':'');
  else if(bks.length&&bks[0].created_at)backupText='داخلی: '+dateTimeHtml(new Date(bks[0].created_at));
  else if(isAdmin())backupText='هنوز پشتیبان موفقی ثبت نشده است';
  return `<div class="card home-status-card" data-home-status="1"><h2>وضعیت برنامه</h2>
    <div class="dash-row"><span>همگام‌سازی</span><b>${esc(syncText)}</b></div>
    <div class="dash-row"><span>آخرین پشتیبان</span><b>${backupText}</b></div>
    ${showSync?`<button class="primary" style="width:100%;margin-top:10px" data-ui="click:retryOfflineSync">همگام‌سازی الان</button>`:''}
  </div>`;
}
function homePage(){
  const today=todayJalali(), tm=thisMonth();
  const d=sums(S.columns.filter(c=>c.work_date===today)), m=sums(S.columns.filter(c=>c.work_month===tm));
  // v35: shortcuts that already exist in #bottomNav (ثبت، ستون‌ها، گزارش، دریافتی‌ها) are not repeated here.
  const navIds=new Set(['home','columns','report','payments']); if(canEdit()) navIds.add('register');
  const toolCards=[['calendar','تقویم'],['attendance','حضور و غیاب'],['notes','یادداشت روزانه'],['invoices','صورت‌وضعیت ماهانه'],['expenses','هزینه‌ها'],['projects','پروژه، فاز و اولویت'],['compare','مقایسه پروژه‌ها'],['support','پشتیبانی'],['settings',isAdmin()?'تنظیمات و پشتیبان':'حساب کاربری']].filter(([id])=>!navIds.has(id));
  const renderMenuCard=([id,label])=>`<button class="menu-card" data-ui="click:go" data-ui-args="${esc(JSON.stringify([id]))}"><span class="menu-ic">${svgIcon(id)}</span><span>${label}</span></button>`;
  const ownerBento=isPrimaryMe();
  const sectionCards=[
    isPrimaryMe()&&!ownerBento?`<button class="menu-card pl-home-card" data-pl-home-card="1" data-section-entry="personal" data-ui="click:openPersonalSection" aria-label="حساب شخصی"><span class="menu-ic">${svgIcon('wallet')}</span><span>حساب شخصی</span></button>`:'',
    isAdmin()&&!ownerBento?`<button class="menu-card" data-section-entry="investments" data-ui="click:openInvestmentsSection" aria-label="سرمایه‌گذاری تیم"><span class="menu-ic">${svgIcon('trendingUp')}</span><span>سرمایه‌گذاری تیم</span></button>`:''
  ].join('');

  const totalAmount=Number(S.summary.totalAmount||0), received=S.payments.reduce((sum,p)=>sum+Number(p.amount||0),0), debt=totalAmount-received;
  return header(ownerBento?'داشبورد مالک':'رصین سازه',ownerBento?'کارگاه ساختمانی':'مونتاژ باکس ستون')+`<main${ownerBento?' class="owner-bento-home"':''}>
    <div class="card row"><div>وارد شده با <b>${esc(S.me.display_name||S.me.username||S.me.email)}</b><br><span class="muted" dir="ltr">${esc(S.me.username&&S.me.username!==S.me.email?S.me.username+' • '+S.me.email:S.me.email)}</span></div><button class="fixed" data-ui="click:logout">خروج</button></div>
    ${homeStatusCard()}
    ${primaryPinReminderCard()}
    ${pwaInstallCard(false)}
    ${pushHomeCard()}
    <div class="grid">
      <div class="card kpi-card"><div class="kpi-label">امروز</div><div class="kpi-value">${fmt(d.count)} <small>ستون</small></div><div class="kpi-sub"><span class="kpi-unit">${kg(d.grams)} کیلو</span><span class="kpi-unit">${fmt(d.amount)} تومان</span></div></div>
      <div class="card kpi-card"><div class="kpi-label">این ماه</div><div class="kpi-value">${fmt(m.count)} <small>ستون</small></div><div class="kpi-sub"><span class="kpi-unit">${kg(m.grams)} کیلو</span><span class="kpi-unit">${fmt(m.amount)} تومان</span></div></div>
    </div>
    ${dailyAverageHomeCard()}
    ${redesignOn()?attendanceTodayCard():''}
    <div class="card dark-card"><h2>داشبورد</h2>
      <div class="dash-row"><span>جمع کل کار</span><b>${fmt(totalAmount)} تومان</b></div>
      <div class="dash-row"><span class="muted">${fmt(S.columns.length)} ستون • ${kg(S.summary.totalGrams)} کیلو</span><span></span></div>
      <div class="dash-row"><span>دریافتی شرکت</span><b>${fmt(received)} تومان</b></div>
      <div class="dash-row" style="margin-top:8px;padding-top:10px;border-top:1px solid rgba(255,255,255,.18)"><span><b>مانده طلب از شرکت</b></span><b style="font-size:20px">${moneyHtml(debt)}</b></div>
      ${debt<0?`<div class="muted" style="font-size:12px;margin-top:4px">شرکت بیشتر از کل کار پرداخت کرده است</div>`:''}
      <h3 style="margin:14px 0 6px">سهم هر شریک از کل کار</h3>
      ${S.summary.shares.map((v,i)=>`<div class="dash-row"><span>${esc(partnerName(i+1))}</span><b>${fmt(v)} تومان</b></div>`).join('')}
    </div>
    ${ownerBento?`<div class="owner-lux-actions" role="group" aria-label="حساب شخصی و سرمایه‌گذاری تیم">
      <button type="button" class="owner-lux-btn owner-lux-personal pl-home-card" data-pl-home-card="1" data-section-entry="personal" data-ui="click:openPersonalSection" aria-label="حساب شخصی من — فقط مالک">${svgIcon('wallet')}<span>حساب شخصی من</span><span class="owner-lux-chip">${svgIcon('lock')}<span>فقط مالک</span></span></button>
      <button type="button" class="owner-lux-btn owner-lux-invest" data-section-entry="investments" data-ui="click:openInvestmentsSection" aria-label="سرمایه‌گذاری تیم — مشترک بین ادمین‌ها">${svgIcon('trendingUp')}<span>سرمایه‌گذاری تیم</span><span class="owner-lux-chip">${svgIcon('users')}<span>مشترک ادمین‌ها</span></span></button>
    </div>`:''}
    <div class="card"><h2 style="margin:0 0 4px">وضعیت ستون‌ها</h2>${renderStatusStackBar(S.columns)}</div>
    ${canEdit()?`<button class="primary${ownerBento?' owner-hero-register':''}" style="width:100%;min-height:64px;font-size:20px;margin-bottom:14px" data-ui="click:go" data-ui-args="[&quot;register&quot;]">ثبت ستون جدید</button>`:''}
    <div class="section-title">ابزارها</div>
    <div class="home-tools-grid${ownerBento?' owner-bento-tools':''}">${toolCards.map(renderMenuCard).join('')}${sectionCards}</div>
  </main>`;
}
function options(list,value='',label=x=>x.name){return list.map(x=>`<option value="${x.id}" ${x.id===value?'selected':''}>${esc(label(x))}</option>`).join('');}
function registerPage(edit=null,draft=null){
  const last=JSON.parse(localStorage.getItem('lastColumn')||'{}');
  const pid=draft?draft.project_id:(edit?edit.project_id:(last.project_id||S.projects[0]?.id||''));
  const colProjects=(()=>{
    const list=[...(S.projects||[])];
    if(pid && !list.some(p=>p.id===pid)){
      const arch=(S.archivedProjects||[]).find(p=>p.id===pid);
      list.unshift({id:pid,name:(arch?.name||'پروژه بایگانی‌شده')+' (بایگانی‌شده)',price_per_kg:arch?.price_per_kg??edit?.price_per_kg??0,archived:1});
    }
    return list;
  })();
  const phases=S.phases.filter(p=>p.project_id===pid);
  const phid=draft?draft.phase_id:(edit?(edit.phase_id||''):(last.phase_id||''));
  const prios=S.priorities.filter(p=>p.phase_id===phid);
  const prid=draft?draft.priority_id:(edit?(edit.priority_id||''):(last.priority_id||''));
  const codeVal=draft?draft.code:(edit?.code||'');
  const weightVal=draft?draft.weight_kg:(edit?edit.weight_grams/1000:'');
  const dateVal=draft?draft.work_date:(edit?edit.work_date:(quickRegisterDate||last.work_date||todayJalali()));
  const statusVal=draft?draft.status:(edit?.status||'assembled');
  return header(edit?'ویرایش ستون':'ثبت ستون')+`<main>${!edit?partsQuickCardHtml():''}<form class="card" data-action="${edit?'column.update':'column.create'}" id="columnForm">
    ${edit?`<input type="hidden" name="id" value="${edit.id}">`:''}
    ${isPrimaryMe()?`<div class="owner-col-preview">${ownerColShapeTile('owner-col-shape-lg')}<div class="owner-col-preview-text"><span class="owner-col-preview-code" id="ownerColShapeCode" dir="ltr">${esc(codeVal||'ستون جدید')}</span></div></div>`:''}
    <label for="colProject">پروژه</label><select name="project_id" id="colProject">${options(colProjects,pid)}</select>
    <div class="field-head"><label for="colPhase">فاز</label>${isAdmin()?'<button type="button" class="inline-add-btn" id="toggleAddPhase">+ فاز جدید</button>':''}</div>
    <select name="phase_id" id="colPhase"><option value="">بدون فاز</option>${options(phases,phid)}</select>
    ${isAdmin()?`<div id="addPhaseBox" class="inline-add-box" hidden>
      <input type="text" id="newPhaseName" placeholder="نام فاز جدید (مثلاً فاز ۱)" autocomplete="off">
      <div class="row">
        <button type="button" class="primary" id="saveNewPhase">ثبت فاز</button>
        <button type="button" id="cancelNewPhase">انصراف</button>
      </div>
    </div>`:''}
    <div class="field-head"><label for="colPriority">اولویت</label>${isAdmin()?'<button type="button" class="inline-add-btn" id="toggleAddPriority">+ اولویت جدید</button>':''}</div>
    <select name="priority_id" id="colPriority"><option value="">بدون اولویت</option>${options(prios,prid)}</select>
    ${isAdmin()?`<div id="addPriorityBox" class="inline-add-box" hidden>
      <input type="text" id="newPriorityName" placeholder="نام اولویت جدید (مثلاً اولویت ۴)" autocomplete="off">
      <div class="row">
        <button type="button" class="primary" id="saveNewPriority">ثبت اولویت</button>
        <button type="button" id="cancelNewPriority">انصراف</button>
      </div>
    </div>`:''}
    <label for="colCode">کد ستون</label>
    <div class="ac-wrap" id="codeAcWrap">
      <input id="colCode" name="code" dir="ltr" required value="${esc(codeVal)}" autocomplete="off" autocapitalize="characters" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="codeAcList" aria-label="کد ستون">
      <div id="codeAcList" class="ac-list" role="listbox" aria-label="پیشنهاد قطعات پروژه" hidden></div>
      <div id="codeAcMatched" class="ac-matched-chip" role="status" aria-live="polite" hidden></div>
      <input type="hidden" name="note" id="colNote" value="${esc(edit?.note||'')}" data-orig="${edit?'1':'0'}">
    </div>
    <label for="colWeight">وزن (کیلوگرم)</label><input id="colWeight" name="weight_kg" inputmode="decimal" required value="${esc(weightVal)}">
    <label for="colWorkDate">تاریخ شمسی</label><div class="date-field"><input id="colWorkDate" name="work_date" dir="ltr" required value="${esc(dateInputVal(dateVal))}" placeholder="۱۴۰۵-۰۹-۲۷">${datePickBtn('date',false)}</div>
    <label for="colStatus">وضعیت</label><select id="colStatus" name="status">
      ${[['assembled','مونتاژ شد'],['delivered','تحویل شد'],['approved','شرکت تأیید کرد']].map(([v,l])=>`<option value="${v}" ${statusVal===v?'selected':''}>${l}</option>`).join('')}
    </select>
    <div class="photo-section">
      <div class="photo-section-head"><label>عکس‌های ستون (اختیاری)</label><small class="muted">${edit?'بلافاصله ذخیره می‌شود':'همراه ستون ثبت می‌شود'}</small></div>
      <div class="photo-pick-row">
        <label class="photo-pick-btn camera-primary" id="btnTakePhoto">${svgIcon('camera','ui-ic')}${isAndroidWebViewApp()?'دوربین (در این نسخه گالری باز می‌شود)':'عکس گرفتن با دوربین'}<input type="file" id="inputTakePhoto" class="sr-file-input" accept="image/*" capture="environment"></label>
        <label class="photo-pick-btn" id="btnGalleryPhoto">${svgIcon('image','ui-ic')}انتخاب از گالری<input type="file" id="inputGalleryPhoto" class="sr-file-input" accept="image/*" multiple></label>
      </div>
      ${cameraWebViewHintHtml()}
      <div id="colPhotoPreviews" class="photo-preview-grid"></div>
    </div>
    ${redesignOn()?`<div class="rd-sticky-submit"><div><small class="muted">مبلغ این ستون</small><b id="liveAmount">—</b></div><button type="submit" class="primary">${edit?'ذخیره ویرایش':'ثبت ستون'}</button></div>`:`<div class="card" style="background:var(--accent-soft);border-color:var(--accent-border)"><span class="muted">مبلغ تقریبی: </span><b id="liveAmount">—</b></div>
    <button type="submit" class="primary" style="width:100%">${edit?'ذخیره ویرایش':'ثبت ستون'}</button>`}
    ${edit?'<button type="button" style="width:100%;margin-top:8px" data-ui="click:go" data-ui-args="[&quot;columns&quot;]">انصراف</button>':''}
  </form></main>`;
}
window.editColumn=id=>{const c=S.columns.find(x=>x.id===id);editingColumnId=id;regFormDirty=false;$('#app').innerHTML=offlineBanner()+registerPage(c);bindForms();window.scrollTo(0,0);};
function filteredColumns(){
  const q=normalizeCode(search);
  const fm=faDigits(filters.month||'').trim().replace(/\//g,'-');
  return S.columns.filter(c=>(!q||normalizeCode(c.code).includes(q))&&(!filters.project||c.project_id===filters.project)&&(!filters.phase||c.phase_id===filters.phase)&&(!filters.priority||c.priority_id===filters.priority)&&(!fm||c.work_month===fm)&&(!filters.status||c.status===filters.status));
}
let colSelectMode=false, colSelected=new Set(), colBulkState=null;
let colRenderLimit=60;
window.showMoreColumns=()=>{colRenderLimit+=60;const el=$('#columnsList');if(el){el.innerHTML=renderColumnsList();bindColChecks();}};
function renderColumnsList(){
  const allCols=filteredColumns(), status=STATUS, s=sums(allCols);
  const cols=allCols.slice(0,colRenderLimit);
  const summary=allCols.length?`<div class="card" style="padding:12px 14px;margin-bottom:12px"><div class="muted" style="font-size:13.5px">${fmt(s.count)} ستون • ${kg(s.grams)} کیلو • ${fmt(s.amount)} تومان</div>${renderStatusStackBar(cols,{compact:true})}</div>`:'';
  if(!allCols.length){
    if(activeColumnFilterCount()) return emptyState('',{icon:'search',title:'ستونی با این فیلترها پیدا نشد',desc:'عبارت جستجو یا فیلترها را تغییر بده یا پاک کن.',actionLabel:'پاک کردن فیلترها',actionFn:'clearColumnFilters()'});
    if(!S.columns.length) return canEdit()
      ? emptyState('',{title:'هنوز ستونی ثبت نشده است',desc:'اولین ستون را ثبت کن تا اینجا نمایش داده شود.',actionLabel:'+ ثبت اولین ستون',actionFn:"go('register')",primary:true})
      : emptyState('',{title:'هنوز ستونی ثبت نشده است'});
    return emptyState('',{icon:'search',title:'ستونی پیدا نشد'});
  }
  const editable=canEdit(), admin=isAdmin();
  const tableRows=cols.map(c=>{
    const photos=Array.isArray(c.photos)?c.photos:[];
    const photoCell=photos.length?`<div class="col-photo-strip" style="margin:0">${photos.slice(0,2).map((ph,idx)=>`<img class="col-photo-thumb" src="${esc(ph.url)}" alt="عکس ستون" loading="lazy" decoding="async" decoding="async" data-ui="click:openPhotoLightbox" data-ui-args="${esc(JSON.stringify([c.id, idx]))}">`).join('')}${photos.length>2?`<button type="button" class="col-photo-more" data-ui="click:openPhotoLightbox" data-ui-args="${esc(JSON.stringify([c.id, 2]))}">+${fmt(photos.length-2)}</button>`:''}</div>`:'<span class="muted">—</span>';
    const actCell=editable?`<td><div class="col-table-actions no-print"><button data-ui="click:editColumn" data-ui-args="${esc(JSON.stringify([c.id]))}">ویرایش</button><button type="button" class="col-photo-add-btn" title="افزودن عکس" aria-label="افزودن عکس" data-ui="click:quickAddColumnPhoto" data-ui-args="${esc(JSON.stringify([c.id]))}">${svgIcon('camera','ui-ic solo')}</button><select aria-label="تغییر وضعیت ستون ${esc(c.code)}" data-ui="change:uiColumnStatus" data-ui-bind="value" data-ui-args="${esc(JSON.stringify([c.id]))}">${Object.entries(status).map(([v,l])=>`<option value="${v}" ${c.status===v?'selected':''}>${l}</option>`).join('')}</select>${admin?`<button class="danger" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['column.delete', c.id, 'این ستون حذف شود؟']))}">حذف</button>`:''}</div></td>`:'';
    const selOn=isAdmin()&&colSelectMode&&colSelected.has(String(c.id));
    return `<tr class="${selOn?'col-selected':''}">
      ${isAdmin()&&colSelectMode?`<td class="col-sel-cell no-print">${colCheckHtml(c)}</td>`:''}
      <td><span class="code">${esc(c.code)}</span> ${pendingBadge(c)}</td>
      <td>${statusBadge(c.status)}</td>
      <td>${esc(projectName(c.project_id))}<div class="muted" style="font-size:12px">${esc(phaseName(c.phase_id))} • ${esc(priorityName(c.priority_id))}</div></td>
      <td dir="ltr">${dateWithWeekdayHtml(c.work_date)}</td>
      <td>${kg(c.weight_grams)} کیلو<div class="muted" style="font-size:12px">فی ${fmt(c.price_per_kg)}</div></td>
      <td><b style="color:var(--accent-text)">${fmt(c.amount)}</b></td>
      <td>${photoCell}</td>
      ${actCell}
    </tr>`;
  }).join('');
  const isMobileCols=window.matchMedia&&window.matchMedia('(max-width:640px)').matches;
  const desktopTable=isMobileCols?'':`<div class="col-table-wrap"><table class="col-table">
    <thead><tr>${isAdmin()&&colSelectMode?'<th class="col-sel-cell no-print">انتخاب</th>':''}<th>کد ستون</th><th>وضعیت</th><th>پروژه / فاز / اولویت</th><th>تاریخ</th><th>وزن و نرخ</th><th>مبلغ (تومان)</th><th>عکس‌ها</th>${editable?'<th class="no-print">عملیات</th>':''}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table></div>`;

  const mobileCards=!isMobileCols?'':`<div class="col-cards-mobile">${cols.map(c=>{
    const photos=Array.isArray(c.photos)?c.photos:[];
    const leadThumb=photos.length?`<img class="col-card-lead-thumb" src="${esc(photos[0].url)}" alt="عکس ستون" loading="lazy" decoding="async" data-ui="click:openPhotoLightbox" data-ui-args="${esc(JSON.stringify([c.id, 0]))}">`:(isPrimaryMe()?ownerColShapeTile('owner-col-shape-card'):'');
    const extraStrip=photos.length>1?`<div class="col-photo-strip">${photos.slice(0,4).map((ph,idx)=>`<img class="col-photo-thumb" src="${esc(ph.url)}" alt="عکس ستون" loading="lazy" data-ui="click:openPhotoLightbox" data-ui-args="${esc(JSON.stringify([c.id, idx]))}">`).join('')}${photos.length>4?`<button type="button" class="col-photo-more" data-ui="click:openPhotoLightbox" data-ui-args="${esc(JSON.stringify([c.id, 4]))}">+${fmt(photos.length-4)}</button>`:''}</div>`:'';
    const selOn=isAdmin()&&colSelectMode&&colSelected.has(String(c.id));
    return `<div class="card col-card${selOn?' col-selected':''}${isAdmin()&&colSelectMode?' col-card-selecting':''}">
      <div class="col-card-head">
        <div class="col-card-ident">
          ${colCheckHtml(c)}
          ${leadThumb}
          <div class="col-card-code-wrap"><span class="code">${esc(c.code)}</span>${statusBadge(c.status)}${pendingBadge(c)}</div>
        </div>
        <div class="col-card-amount-wrap">
          <div class="col-card-amount">${fmt(c.amount)} تومان</div>
          <div class="col-card-date" dir="ltr">${dateWithWeekdayHtml(c.work_date)}</div>
        </div>
      </div>
      <div class="col-card-meta-grid spec-grid">
        <div class="col-meta-item spec-item"><span class="col-meta-label spec-k">پروژه / فاز</span><span class="col-meta-val spec-v">${esc(projectName(c.project_id))} • ${esc(phaseName(c.phase_id))}</span></div>
        <div class="col-meta-item spec-item"><span class="col-meta-label spec-k">اولویت</span><span class="col-meta-val spec-v">${esc(priorityName(c.priority_id))}</span></div>
        <div class="col-meta-item spec-item"><span class="col-meta-label spec-k">وزن و نرخ واحد</span><span class="col-meta-val spec-v">${kg(c.weight_grams)} کیلو • فی ${fmt(c.price_per_kg)} تومان</span></div>
        <div class="col-meta-item spec-item"><span class="col-meta-label spec-k">تاریخ ثبت</span><span class="col-meta-val spec-v" dir="ltr">${dateWithWeekdayHtml(c.work_date)}</span></div>
      </div>
      ${extraStrip}
      ${editable?`<div class="col-card-actions no-print">
        <button data-ui="click:editColumn" data-ui-args="${esc(JSON.stringify([c.id]))}">ویرایش</button>
        <button type="button" class="col-photo-add-btn" title="افزودن عکس" aria-label="افزودن عکس" data-ui="click:quickAddColumnPhoto" data-ui-args="${esc(JSON.stringify([c.id]))}">${svgIcon('camera','ui-ic solo')}</button>
        <select aria-label="تغییر وضعیت ستون ${esc(c.code)}" data-ui="change:uiColumnStatus" data-ui-bind="value" data-ui-args="${esc(JSON.stringify([c.id]))}">${Object.entries(status).map(([v,l])=>`<option value="${v}" ${c.status===v?'selected':''}>${l}</option>`).join('')}</select>
        ${admin?`<button class="danger fixed" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['column.delete', c.id, 'این ستون حذف شود؟']))}">حذف</button>`:''}
      </div>`:''}
    </div>`;
  }).join('')}</div>`;

  const moreBtn=allCols.length>cols.length?`<button type="button" class="primary" style="width:100%;margin:4px 0 14px" data-ui="click:showMoreColumns">نمایش ستون‌های بیشتر (${fmt(cols.length)} از ${fmt(allCols.length)})</button>`:'';
  return summary + desktopTable + mobileCards + moreBtn;
}
if(window.matchMedia){const _colMq=window.matchMedia('(max-width:640px)');const _colMqFn=()=>{if(page==='columns'&&S)window.updateColumnsList();};if(_colMq.addEventListener)_colMq.addEventListener('change',_colMqFn);else if(_colMq.addListener)_colMq.addListener(_colMqFn);}
window.updateColumnsList=()=>{colRenderLimit=60;const el=$('#columnsList');if(el){el.innerHTML=renderColumnsList();bindColChecks();}updateColSelectBar();const ab=$('#colsActiveBar');if(ab)ab.innerHTML=renderColsActiveBar();};
// v37: active-filter status bar (only when a search/filter is active).
function activeColumnFilterCount(){
  const f=filters||{};
  return [String(search||'').trim(),f.project,f.status,f.month,f.phase,f.priority].filter(Boolean).length;
}
function renderColsActiveBar(){
  const n=activeColumnFilterCount(); if(!n) return '';
  return `<div class="cols-active-bar" role="status" aria-live="polite"><span>نمایش <b>${fmt(filteredColumns().length)}</b> ستون (${fmt(n)} فیلتر فعال)</span><button type="button" class="cols-reset-chip" data-ui="click:clearColumnFilters">پاک کردن فیلترها</button></div>`;
}

function colSelectableIds(){ return filteredColumns().map(c=>String(c.id)); }
function colSelectedCols(){ const ids=colSelected; return filteredColumns().filter(c=>ids.has(String(c.id))); }
function renderColSelectBar(){
  if(!isAdmin()||!colSelectMode) return '';
  const vis=colSelectableIds();
  const sel=colSelectedCols();
  return '<div class="col-select-bar no-print">'
    +'<div class="col-select-actions">'
      +'<button type="button" class="fixed" id="btnColSelAll"'+(vis.length?'':' disabled')+'>انتخاب همه ('+fmt(vis.length)+')</button>'
      +'<button type="button" class="fixed" id="btnColSelNone"'+(sel.length?'':' disabled')+'>لغو همه</button>'
    +'</div>'
    +'<div class="col-select-foot">'
      +'<span class="badge badge-approved" id="colSelCount">'+fmt(sel.length)+' انتخاب‌شده</span>'
      +'<button type="button" class="danger col-bulk-del-btn" id="btnColBulkDelete"'+(sel.length?'':' disabled')+'>'+svgIcon('trash','ui-ic')+'حذف '+fmt(sel.length)+' ستون</button>'
    +'</div>'
    +'<div class="muted" style="font-size:12px">ستون‌هایی که در صورت‌وضعیت فعال هستند حذف نمی‌شوند.</div>'
  +'</div>';
}
function updateColSelectBar(){ const el=$('#colSelectBar'); if(el){ el.innerHTML=renderColSelectBar(); bindColSelectBar(); } }
function bindColSelectBar(){
  const a=$('#btnColSelAll'); if(a) a.addEventListener('click',()=>{ colSelectableIds().forEach(id=>colSelected.add(id)); updateColumnsList(); });
  const n=$('#btnColSelNone'); if(n) n.addEventListener('click',()=>{ colSelected=new Set(); updateColumnsList(); });
  const d=$('#btnColBulkDelete'); if(d) d.addEventListener('click',openColBulkDeleteModal);
  const t=$('#btnColSelectMode'); if(t) t.addEventListener('click',()=>{ colSelectMode=!colSelectMode; colSelected=new Set(); render(); });
}
function bindColChecks(){
  document.querySelectorAll('#columnsList input.col-sel-check').forEach(inp=>{
    inp.addEventListener('click',e=>e.stopPropagation());
    inp.addEventListener('change',()=>{
      const id=String(inp.dataset.cid);
      if(inp.checked) colSelected.add(id); else colSelected.delete(id);
      document.querySelectorAll('#columnsList input.col-sel-check').forEach(o=>{ if(String(o.dataset.cid)===id){ o.checked=inp.checked; const row=o.closest('tr,.col-card'); if(row) row.classList.toggle('col-selected',inp.checked); } });
      updateColSelectBar();
    });
  });
}
function colCheckHtml(c){
  if(!isAdmin()||!colSelectMode) return '';
  const on=colSelected.has(String(c.id));
  return '<label class="col-sel-label no-print" title="انتخاب ستون"><input type="checkbox" class="col-sel-check" data-cid="'+esc(String(c.id))+'"'+(on?' checked':'')+' aria-label="انتخاب ستون '+esc(c.code)+'"></label>';
}
function renderColBulkModal(){
  const st=colBulkState; if(!st) return;
  const html='<div class="row" style="margin-bottom:6px;align-items:flex-start"><div style="min-width:0;flex:1"><h2 style="margin:0">'+svgIcon('trash','ui-ic')+'حذف گروهی ستون‌ها</h2></div></div>'
    +'<div class="revert-ask"><b>'+fmt(st.ids.length)+' ستون</b> حذف می‌شود. این کار قابل بازگشت از داخل برنامه نیست.'+(st.photos?'<br>'+fmt(st.photos)+' عکس ضمیمه این ستون‌ها هم حذف می‌شود.':'')+'<br><span style="font-size:12.5px">ستون‌هایی که در صورت‌وضعیت فعال هستند حذف نمی‌شوند و باقی می‌مانند.</span></div>'
    +'<div class="revert-error" id="colBulkError" role="alert" hidden></div>'
    +'<div class="row" style="margin-top:12px">'
      +'<button type="button" class="danger" id="btnColBulkYes"'+(st.running?' disabled':'')+'>'+(st.running?'در حال حذف...':'بله، حذف کن')+'</button>'
      +'<button type="button" class="fixed" id="btnColBulkNo"'+(st.running?' disabled':'')+'>انصراف</button>'
    +'</div>';
  openModal(html,'col-bulk-modal');
  const y=document.getElementById('btnColBulkYes'); if(y) y.addEventListener('click',runColBulkDelete);
  const n=document.getElementById('btnColBulkNo'); if(n) n.addEventListener('click',()=>{ if(colBulkState&&!colBulkState.running){ colBulkState=null; closeModal(); } });
}
function openColBulkDeleteModal(){
  if(!isAdmin()) return;
  const sel=colSelectedCols();
  if(!sel.length){ toast('هیچ ستونی انتخاب نشده است','error'); return; }
  colBulkState={ids:sel.map(c=>String(c.id)),photos:sel.reduce((s,c)=>s+(Array.isArray(c.photos)?c.photos.length:0),0),running:false};
  renderColBulkModal();
}
function colBulkError(msg){ const el=document.getElementById('colBulkError'); if(!el) return; el.textContent=msg||''; el.hidden=!msg; }
async function runColBulkDelete(){
  const st=colBulkState; if(!st||st.running) return;
  if(offlineMode||navigator.onLine===false){ colBulkError('برای حذف باید به اینترنت وصل باشید؛ بعد از وصل شدن دوباره تلاش کنید.'); return; }
  st.running=true; colBulkError(''); renderColBulkModal();
  let res;
  try{
    const r=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID(),'x-box-app':'1'},body:JSON.stringify({type:'column.bulkDelete',payload:{ids:st.ids}})},60000);
    let d=null; try{ d=await r.json(); }catch{}
    if(!r.ok||!d||d.ok===false) throw new Error((d&&d.error)||('خطای سرور ('+r.status+')'));
    res=d.result||{};
  }catch(err){
    st.running=false; renderColBulkModal();
    colBulkError('حذف انجام نشد: '+((err&&err.message)||'خطای ناشناخته'));
    return;
  }
  st.running=false; colBulkState=null; closeModal();
  colSelectMode=false; colSelected=new Set();
  try{ await load(); }catch{}
  render();
  const del=Number(res&&res.deleted||0), sk=Number(res&&res.skipped||0);
  if(!del) toast(sk?'هیچ ستونی حذف نشد؛ '+fmt(sk)+' ستون در صورت‌وضعیت فعال است':'هیچ ستونی حذف نشد','error');
  else toast(fmt(del)+' ستون حذف شد'+(sk?' • '+fmt(sk)+' ستون (در صورت‌وضعیت فعال) حذف نشد':''),'success');
}
function columnsPage(){
  const status=STATUS;
  return header('ستون‌ها')+`<main>
  <div class="card no-print cols-filter-card">
    <div class="cols-toolbar">
      <input type="search" class="cols-search" aria-label="جستجوی کد ستون یا یادداشت" value="${esc(search)}" data-ui="input:uiColSearch" data-ui-bind="value" placeholder="جستجوی کد ستون...">
      <button type="button" class="cols-more-btn" aria-label="عملیات بیشتر" aria-haspopup="dialog" data-ui="click:openColsActionsSheet">${svgIcon('more','btn-ic')}</button>
    </div>
    <div class="cols-filter-grid">
      <select aria-label="فیلتر پروژه" data-ui="change:uiColProject" data-ui-bind="value"><option value="">همه پروژه‌ها</option>${options(S.projects,filters.project||'')}</select>
      <select aria-label="فیلتر وضعیت" data-ui="change:uiColStatus" data-ui-bind="value"><option value="">همه وضعیت‌ها</option>${Object.entries(status).map(([v,l])=>`<option value="${v}" ${filters.status===v?'selected':''}>${l}</option>`).join('')}</select>
      <div class="date-field date-field-compact cols-filter-month"><input dir="ltr" aria-label="فیلتر ماه" placeholder="۱۴۰۵-۰۹" value="${esc(dateInputVal(filters.month||''))}" data-ui="change:uiColMonth" data-ui-bind="el">${datePickBtn('month',true)}</div>
    </div>
    <div id="colsActiveBar">${renderColsActiveBar()}</div>
  </div>
  <div id="colSelectBar">${renderColSelectBar()}</div>
  <div id="columnsList">${renderColumnsList()}</div></main>`;
}
// v35: secondary column actions live in a «⋯» bottom sheet. Same guards as the old button row.
window.openColsActionsSheet=()=>{
  const partsCount=(S.project_parts||[]).length;
  const item=(icon,label,fn,badge='')=>'<button type="button" class="sheet-item" data-ui="click:colsActionRun" data-ui-args="'+esc(JSON.stringify([fn]))+'">'+svgIcon(icon,'sheet-ic')+'<span>'+label+'</span>'+badge+'</button>';
  let items='';
  if(canEdit()&&!columnOnly()) items+=item('list','فهرست قطعات پروژه','parts','<span class="sheet-badge">'+fmt(partsCount)+'</span>');
  if(canEdit()&&!columnOnly()) items+=item('upload','ورود لیست قطعات از فایل','import');
  items+=item('download','خروجی CSV (اکسل)','csv');
  if(isAdmin()) items+=item('checkSquare',colSelectMode?'پایان انتخاب گروهی':'انتخاب و حذف گروهی','select');
  if(isAdmin()&&S.columns.some(c=>c.status==='assembled')) items+=item('undo','انتقال ستون‌های مونتاژ به فهرست قطعات','revert');
  const html='<div class="row cols-sheet-head"><h2 style="margin:0">گزینه‌های ستون‌ها</h2><button type="button" class="fixed cols-sheet-close" data-ui="click:closeModal" aria-label="بستن">'+svgIcon('xClose','sheet-ic')+'</button></div>'
    +'<div class="action-sheet-list">'+items+'</div>';
  openModal(html,'cols-actions-modal');
};
window.colsActionRun=kind=>{
  closeModal();
  if(kind==='parts'){ if(canEdit()) openPartsCatalogModal(); return; }
  if(kind==='import'){ if(canEdit()) triggerImportFile(); return; }
  if(kind==='csv'){ downloadCsv(); return; }
  if(kind==='select'){ if(!isAdmin()) return; colSelectMode=!colSelectMode; colSelected=new Set(); render(); return; }
  if(kind==='revert'){ if(isAdmin()) openRevertModal(); return; }
};
window.clearColumnFilters=()=>{search='';filters={};render();};
window.confirmAction=async(type,id,msg)=>{const del=String(type).endsWith('.delete');if(await showConfirmModal({title:del?'تأیید حذف':'تأیید',message:msg,confirmText:del?'حذف':'تأیید',danger:del}))action(type,{id});};
window.payRemaining=async(slot,amount)=>{if(await showConfirmModal({title:'ثبت پرداخت مانده',message:`مانده سهم ${partnerName(slot)} (${fmt(amount)} تومان) کامل پرداخت‌شده ثبت شود؟`,confirmText:'ثبت پرداخت'}))action('payout.create',{partner_slot:slot,kind:'payout',amount,pay_date:todayJalali()});};
function progress(done,total){if(!total)return'';const p=Math.min(100,Math.round(done/total*100));return `<div class="progress"><i style="width:${p}%"></i></div><small>${fmt(done)} از ${fmt(total)} • باقی ${fmt(Math.max(0,total-done))} • ${fmt(p)}٪</small>`;}
function projectsPage(){
  return header('پروژه‌ها')+`<main>
  ${isAdmin()?`<form class="card" data-action="project.create"><h2>پروژه جدید</h2><input name="name" placeholder="نام پروژه" required><input name="price" inputmode="numeric" placeholder="قیمت هر کیلو (تومان)" required><button class="primary">افزودن پروژه</button></form>`:''}
  ${S.projects.map(p=>{
    const pcols=S.columns.filter(c=>c.project_id===p.id), s=sums(pcols);
    return `<div class="card"><h2>${esc(p.name)}${pendingBadge(p)}</h2><p>هر کیلو ${fmt(p.price_per_kg)} تومان • ${fmt(s.count)} ستون • ${kg(s.grams)} کیلو • ${fmt(s.amount)} تومان</p>
    ${isAdmin()?`<form data-action="project.update" class="row"><input type="hidden" name="id" value="${p.id}"><input name="name" value="${esc(p.name)}"><input name="price" value="${p.price_per_kg}"><button class="fixed">ذخیره</button></form><button type="button" data-ui="click:archiveProject" data-ui-args="${esc(JSON.stringify([p.id]))}">بایگانی پروژه</button>
    <form data-action="phase.create" class="row"><input type="hidden" name="project_id" value="${p.id}"><input name="name" placeholder="نام فاز جدید" required><input name="expected_count" inputmode="numeric" placeholder="تعداد کل اختیاری"><button class="fixed">افزودن فاز</button></form>`:''}
    ${S.phases.filter(ph=>ph.project_id===p.id).map(ph=>{
      const phcols=pcols.filter(c=>c.phase_id===ph.id);
      return `<div class="card" style="background:var(--surface-soft)"><h2>${esc(ph.name)}${pendingBadge(ph)}</h2>${progress(phcols.length,ph.expected_count)}
      ${isAdmin()?`<button type="button" class="fixed" data-ui="click:openPhaseEdit" data-ui-args="${esc(JSON.stringify([ph.id]))}">ویرایش فاز</button>`:''}${isAdmin()?`<div class="row"><form data-action="priority.create" class="row"><input type="hidden" name="phase_id" value="${ph.id}"><input name="name" placeholder="نام اولویت" required><input name="expected_count" placeholder="تعداد کل اختیاری"><button class="fixed">افزودن اولویت</button></form></div>
      <form data-action="priority.bulk" class="row"><input type="hidden" name="phase_id" value="${ph.id}"><input name="start" value="1"><input name="count" placeholder="چند اولویت؟"><input name="expected_count" placeholder="ستون هر اولویت"><button class="fixed">ساخت سریع</button></form>
      <button class="danger" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['phase.delete', ph.id, 'این فاز حذف شود؟']))}">حذف فاز</button>`:''}
      ${S.priorities.filter(pr=>pr.phase_id===ph.id).map(pr=>{const c=phcols.filter(x=>x.priority_id===pr.id);return `<div style="border-top:1px solid var(--border);padding:10px 0"><b>${esc(pr.name)}${pendingBadge(pr)}</b> — ${fmt(c.length)} ستون ${progress(c.length,pr.expected_count)}
        ${isAdmin()?`<button class="fixed" data-ui="click:openPriorityEdit" data-ui-args="${esc(JSON.stringify([pr.id]))}">ویرایش</button><button class="danger" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['priority.delete', pr.id, 'این اولویت حذف شود؟']))}">حذف</button>`:''}</div>`;}).join('')||'<p class="muted">هنوز اولویتی ساخته نشده.</p>'}
      </div>`;
    }).join('')}
    </div>`;
  }).join('')||emptyState('هنوز پروژه‌ای ساخته نشده است.',isAdmin()?{desc:'اولین پروژه را از فرم همین صفحه بساز.'}:{})}</main>`;
}
function normalizeYM(v){const s=faDigits(v||'').trim().replace(/\//g,'-');const m=/^(\d{4})-(\d{1,2})$/.exec(s);if(!m)return null;const y=+m[1],mo=+m[2];if(y<1300||y>1500||mo<1||mo>12)return null;return y+'-'+String(mo).padStart(2,'0');}
window.setMonthInput=v=>{const n=normalizeYM(v);if(!n){toast('فرمت ماه معتبر نیست (مثلاً '+datePlain('1405-09')+')','error');render();return;}reportMonth=calMonth=n;render();};
function monthNav(month,setter){return `<div class="row no-print month-nav"><button type="button" data-ui="click:uiShiftNamed" data-ui-args="${esc(JSON.stringify([setter,-1]))}">ماه قبل</button><div class="date-field date-field-compact"><input dir="ltr" value="${esc(dateInputVal(month))}" data-ui="change:setMonthInput" data-ui-bind="value">${datePickBtn('month',false)}</div><button type="button" data-ui="click:uiShiftNamed" data-ui-args="${esc(JSON.stringify([setter,1]))}">ماه بعد</button></div>`;}
window.shiftReport=d=>{reportMonth=shiftMonth(reportMonth,d);render();};
window.shiftCal=d=>{calMonth=shiftMonth(calMonth,d);render();};
function shiftMonth(ym,d){const n=normalizeYM(ym)||thisMonth();const[y,m]=n.split('-').map(Number);const total=(y*12+(m-1))+d;const ny=Math.floor(total/12);const nm=((total%12)+12)%12+1;return ny+'-'+String(nm).padStart(2,'0');}

let reportChartMode='finance', compareChartMetric='amount', importPreviewState=null;
function fmtCompact(n,unit=''){
  const v=Number(n)||0;
  if(v===0) return '۰';
  if(unit==='kg'){
    if(v>=1000) return faOut((v/1000).toFixed(v>=10000?0:1).replace(/\.0$/,''))+'ت';
    return faOut(Math.round(v))+'ک';
  }
  if(v>=1e9) return faOut((v/1e9).toFixed(1).replace(/\.0$/,''))+'میلیارد';
  if(v>=1e6) return faOut((v/1e6).toFixed(v>=1e7?0:1).replace(/\.0$/,''))+'م';
  if(v>=1e3) return faOut(Math.round(v/1e3))+'ه';
  return faOut(Math.round(v));
}
function faOut(v){
  return faNum(v).replace(/\./g,'\u066B');
}
// v34: Jalali date/month display helpers. Stored/API values stay ASCII; only the visible text is Persian + direction-isolated.
const faDate=v=>faNum(String(v??''));
function dateHtml(v){const s=String(v??'').trim();return s?'<bdi dir="ltr" class="num-ltr">'+esc(faDate(s))+'</bdi>':'';}
function dateWithWeekdayHtml(v){
  const s=String(v??'').trim();
  if(!s) return '';
  const wd=jalaliWeekdayName(s);
  const d=dateHtml(s);
  if(!wd) return d;
  return '<bdi class="col-date-full"><span class="col-date-wd">'+esc(wd)+'</span> '+d+'</bdi>';
}
function datePlain(v){const s=String(v??'').trim();return s?'\u2066'+faDate(s)+'\u2069':'';}
const dateInputVal=v=>faDate(v);
// Locale date-times (timestamps): Persian digits, Persian separators, isolated LTR.
function faDateTime(d){
  let t;
  try{ t=d.toLocaleString('fa-IR'); }catch{ t=String(d); }
  t=faNum(t).replace(/([۰-۹]),(?=[۰-۹])/g,'$1\u066C').replace(/,/g,'،');
  return t;
}
function dateTimeHtml(d){return '<bdi dir="ltr" class="num-ltr">'+esc(faDateTime(d))+'</bdi>';}
// Last visit (primary owner only; server omits the field for everyone else).
function lastSeenText(ts){
  const t=Number(ts||0); if(!t) return 'هنوز ثبت نشده';
  const diff=Date.now()-t, min=Math.floor(diff/60000);
  if(diff<60000) return 'همین حالا';
  if(min<60) return faNum(min)+' دقیقه پیش';
  const hours=Math.floor(min/60);
  if(hours<24 && new Date(t).toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'})===new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'})) return faNum(hours)+' ساعت پیش';
  let time='',date='';
  try{ time=new Date(t).toLocaleTimeString('fa-IR',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit'}); }catch{}
  try{ date=new Date(t).toLocaleDateString('fa-IR',{timeZone:'Asia/Tehran'}); }catch{}
  const yesterday=new Date(Date.now()-86400000).toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'});
  if(new Date(t).toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'})===yesterday) return 'دیروز '+faNum(time);
  return faNum(date)+'، ساعت '+faNum(time);
}
function jalaliShortMonth(ym){
  const m=Number(String(ym||'').split('-')[1]||0);
  return JALALI_MONTHS[m-1]||ym;
}
function renderStatusStackBar(cols,opts={}){
  const list=Array.isArray(cols)?cols:[];
  const total=list.length;
  if(!total) return '<p class="muted" style="margin:6px 0 0">هنوز ستونی ثبت نشده است.</p>';
  let assembled=0, delivered=0, approved=0;
  for(const c of list){
    if(c.status==='approved') approved++;
    else if(c.status==='delivered') delivered++;
    else assembled++;
  }
  const pct=n=>Math.round((n/total)*100);
  const seg=(cls,n)=>n>0?`<div class="stack-seg ${cls}" style="width:${(n/total*100).toFixed(2)}%" title="${fmt(n)}"></div>`:'';
  return `<div class="stack-bar${opts.compact?' compact':''}" role="img" aria-label="تفکیک وضعیت ستون‌ها">${seg('stack-assembled',assembled)}${seg('stack-delivered',delivered)}${seg('stack-approved',approved)}</div>
  <div class="chart-legend">
    <span><i class="legend-dot" style="background:#ff7a1a"></i>مونتاژ: <b>${fmt(assembled)}</b> (${fmt(pct(assembled))}٪)</span>
    <span><i class="legend-dot" style="background:#f9a825"></i>تحویل: <b>${fmt(delivered)}</b> (${fmt(pct(delivered))}٪)</span>
    <span><i class="legend-dot" style="background:#1b7a43"></i>تأییدشده: <b>${fmt(approved)}</b> (${fmt(pct(approved))}٪)</span>
  </div>`;
}
window.setReportChartMode=m=>{reportChartMode=m==='production'?'production':'finance';render();};
window.setReportMonth=ym=>{if(ym){reportMonth=ym;render();}};
window.setCompareChartMetric=m=>{compareChartMetric=m==='weight'?'weight':'amount';render();};
function renderSixMonthTrendChart(activeMonth,mode){
  const months=Array.from({length:6},(_,i)=>shiftMonth(activeMonth,i-5));
  const series=months.map(m=>{
    const cols=S.columns.filter(c=>c.work_month===m);
    const s=sums(cols);
    const paid=S.payments.filter(p=>(p.pay_month||monthOfDate(p.pay_date))===m).reduce((a,p)=>a+Number(p.amount||0),0);
    const exp=S.expenses.filter(e=>(e.exp_month||monthOfDate(e.exp_date))===m).reduce((a,e)=>a+Number(e.amount||0),0);
    return {m,label:jalaliShortMonth(m),count:s.count,kg:s.grams/1000,grams:s.grams,amount:s.amount,paid,exp};
  });
  const isProd=mode==='production';
  const hasAny=series.some(x=>isProd?(x.kg>0||x.count>0):(x.amount>0||x.paid>0||x.exp>0));
  const rawMax=Math.max(0,...series.map(x=>isProd?x.kg:Math.max(x.amount,x.paid)));
  // Unit: production = kg; finance = million toman when values are large, otherwise toman.
  const inMillions=!isProd&&rawMax>=1e6;
  const unitLabel=isProd?'کیلوگرم':(inMillions?'میلیون تومان':'تومان');
  const toggle=`<div class="chart-head-row"><h2>روند ۶ ماه اخیر</h2><div class="chart-toggle no-print"><button type="button" class="${mode==='finance'?'active':''}" data-ui="click:setReportChartMode" data-ui-args="[&quot;finance&quot;]">مالی</button><button type="button" class="${mode==='production'?'active':''}" data-ui="click:setReportChartMode" data-ui-args="[&quot;production&quot;]">تولید</button></div></div>`
    +`<div class="chart-unit-row"><span class="chart-unit-pill">واحد: ${unitLabel}</span><span class="chart-unit-hint muted">برای انتخاب ماه روی میله بزنید</span></div>`;
  if(!hasAny){
    return toggle+'<p class="muted" style="margin:6px 0 0">در ۶ ماه اخیر داده‌ای برای نمایش نمودار ثبت نشده است.</p>';
  }
  const axisVal=v=>isProd?fmtNum(v,1):(inMillions?fmtNum(v/1e6,1):fmt(v));
  const W=320, H=156, topPad=24, bottomY=126, chartH=bottomY-topPad;
  const plotL=8, plotR=262; // right side reserved for axis labels (SVG is drawn LTR; in RTL the visual right = start)
  const maxVal=Math.max(1e-9,rawMax);
  const guide=(f,label)=>{
    const y=bottomY-chartH*f;
    return `<line x1="${plotL}" y1="${y.toFixed(1)}" x2="${plotR}" y2="${y.toFixed(1)}" stroke="var(--border-input)" stroke-width="1" stroke-dasharray="3 3"/>`
      +`<text x="${W-4}" y="${(f===0?y-3:y+3.5).toFixed(1)}" text-anchor="end" font-size="13" font-weight="600" fill="var(--muted)">${label}</text>`;
  };
  const guides=guide(1,axisVal(maxVal))+guide(0.5,axisVal(maxVal/2))+guide(0,'۰');
  const slotW=(plotR-plotL-4)/6;
  const zeroBar=(x,w)=>`<rect class="chart-zero-bar" x="${x.toFixed(1)}" y="${(bottomY-3).toFixed(1)}" width="${w}" height="3" rx="1.5"/>`;
  const bars=series.map((x,idx)=>{
    const cx=plotL+2+slotW*idx+slotW/2;
    const isAct=x.m===activeMonth;
    const monthText=`<text x="${cx.toFixed(1)}" y="144" text-anchor="middle" font-size="13" font-weight="${isAct?'800':'500'}" fill="${isAct?'var(--text)':'var(--muted)'}">${esc(x.label)}</text>`;
    if(isProd){
      const bh=x.kg>0?Math.max(5,(x.kg/maxVal)*chartH):0;
      const by=bottomY-bh;
      const fill=isAct?'var(--accent)':'var(--chart-bar-muted)';
      const bar=x.kg>0?`<rect x="${(cx-12).toFixed(1)}" y="${by.toFixed(1)}" width="24" height="${bh.toFixed(1)}" rx="6" fill="${fill}"/>`:zeroBar(cx-12,24);
      const val=isAct&&x.kg>0?`<text x="${cx.toFixed(1)}" y="${Math.max(12,by-6).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="800" fill="var(--accent-text)">${fmtNum(x.kg,3)}</text>`:'';
      return `<g class="svg-bar-group" data-ui="click:setReportMonth" data-ui-args="${esc(JSON.stringify([x.m]))}">
        <title>${esc(x.label)} (${datePlain(x.m)}): ${kg(x.grams)} کیلوگرم • ${fmt(x.count)} ستون</title>
        <rect x="${(cx-slotW/2).toFixed(1)}" y="0" width="${slotW.toFixed(1)}" height="${H}" fill="transparent"/>
        ${bar}${val}${monthText}
      </g>`;
    }
    const bh1=x.amount>0?Math.max(5,(x.amount/maxVal)*chartH):0;
    const bh2=x.paid>0?Math.max(5,(x.paid/maxVal)*chartH):0;
    const by1=bottomY-bh1, by2=bottomY-bh2;
    const fill1=isAct?'var(--accent)':'var(--chart-accent-muted)';
    const fill2=isAct?'var(--chart-ok)':'var(--chart-ok-muted)';
    const b1=x.amount>0?`<rect x="${(cx-13).toFixed(1)}" y="${by1.toFixed(1)}" width="12" height="${bh1.toFixed(1)}" rx="4" fill="${fill1}"/>`:zeroBar(cx-13,12);
    const b2=x.paid>0?`<rect x="${(cx+1).toFixed(1)}" y="${by2.toFixed(1)}" width="12" height="${bh2.toFixed(1)}" rx="4" fill="${fill2}"/>`:zeroBar(cx+1,12);
    // v35: each bar of the selected month gets its own value (کارکرد and دریافتی), so the taller bar is never mislabeled.
    const lab=(v,by,lx,color)=>isAct&&v>0?`<text x="${lx.toFixed(1)}" y="${Math.max(11,by-5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="800" fill="${color}">${axisVal(v)}</text>`:'';
    return `<g class="svg-bar-group" data-ui="click:setReportMonth" data-ui-args="${esc(JSON.stringify([x.m]))}">
      <title>${esc(x.label)} (${datePlain(x.m)}): کارکرد ${fmt(x.amount)} • دریافتی ${fmt(x.paid)} • هزینه ${fmt(x.exp)} تومان</title>
      <rect x="${(cx-slotW/2).toFixed(1)}" y="0" width="${slotW.toFixed(1)}" height="${H}" fill="transparent"/>
      ${b1}${b2}${lab(x.amount,by1,cx-7,'var(--accent-text)')}${lab(x.paid,by2,cx+7,'var(--chart-ok)')}${monthText}
    </g>`;
  }).join('');
  const legend=isProd
    ?`<div class="chart-legend"><span><i class="legend-dot" style="background:var(--accent)"></i>ماه انتخاب‌شده (کیلوگرم)</span><span><i class="legend-dot" style="background:var(--chart-bar-muted)"></i>ماه‌های دیگر</span><span><i class="legend-dot chart-zero-dot"></i>بدون ثبت</span></div>`
    :`<div class="chart-legend"><span><i class="legend-dot" style="background:var(--accent)"></i>کارکرد (مبلغ ستون‌ها)</span><span><i class="legend-dot" style="background:var(--chart-ok)"></i>دریافتی شرکت</span><span><i class="legend-dot chart-zero-dot"></i>بدون ثبت</span></div>`;
  const act=series.find(x=>x.m===activeMonth)||series[series.length-1];
  const summary=isProd
    ?`<span>${esc(act.label)} <span class="muted">(${dateHtml(act.m)})</span></span><span>${fmtNum(act.kg,3)} کیلوگرم • ${fmt(act.count)} ستون</span>`
    :`<span>${esc(act.label)} <span class="muted">(${dateHtml(act.m)})</span></span><span>کارکرد: ${fmt(act.amount)} • دریافتی: ${fmt(act.paid)} تومان</span>`;
  return toggle+`<div class="svg-chart-wrap"><svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="نمودار روند ۶ ماه اخیر، واحد ${unitLabel}">${guides}<line x1="${plotL}" y1="${bottomY}" x2="${plotR}" y2="${bottomY}" stroke="var(--border-input)" stroke-width="1.2"/>${bars}</svg></div>`+legend
    +`<div class="chart-active-summary" role="status">${summary}</div>`;
}
function renderProjectComparisonChart(rows,metric){
  const toggle=`<div class="chart-head-row"><h2>نمودار مقایسه پروژه‌ها</h2><div class="chart-toggle"><button type="button" class="${metric==='amount'?'active':''}" data-ui="click:setCompareChartMetric" data-ui-args="[&quot;amount&quot;]">درآمد</button><button type="button" class="${metric==='weight'?'active':''}" data-ui="click:setCompareChartMetric" data-ui-args="[&quot;weight&quot;]">وزن</button></div></div>`;
  const sorted=[...rows].sort((a,b)=>metric==='weight'?(b.s.grams-a.s.grams):(b.s.amount-a.s.amount));
  const maxVal=Math.max(0,...sorted.map(r=>metric==='weight'?r.s.grams:r.s.amount));
  if(!sorted.length||maxVal<=0){
    return `<div class="card">${toggle}<p class="muted" style="margin:6px 0 0">هنوز ستونی برای رسم نمودار مقایسه پروژه‌ها ثبت نشده است.</p></div>`;
  }
  const palette=['','c-dark','c-blue','c-green','c-amber'];
  const items=sorted.map((r,i)=>{
    const v=metric==='weight'?r.s.grams:r.s.amount;
    const pct=v>0?Math.max(3,(v/maxVal)*100):0;
    const labelVal=metric==='weight'?`${kg(r.s.grams)} کیلو (${fmt(r.s.count)} ستون)`:`${fmt(r.s.amount)} تومان`;
    const cls=palette[i%palette.length];
    return `<div><div class="chart-row-head"><span class="chart-row-name">${esc(r.p.name)}</span><b>${labelVal}</b></div><div class="chart-track"><div class="chart-fill ${cls}" style="width:${pct.toFixed(1)}%"></div></div></div>`;
  }).join('');
  return `<div class="card">${toggle}<div class="chart-list">${items}</div></div>`;
}
// v35: negative amounts stay LTR-isolated so the minus sign never jumps in RTL.
function moneyHtml(n){return (Number(n)<0?'<bdi dir="ltr" class="num-ltr">':'')+fmt(n)+' تومان'+(Number(n)<0?'</bdi>':'');}
// v35: compact attendance table instead of three repeated prose lines.
function attendanceSummaryHtml(month){
  const rows=[1,2,3].map(slot=>{const a=S.attendance.filter(x=>x.att_month===month&&x.partner_slot===slot);return {name:partnerName(slot),absent:a.filter(x=>x.status==='absent'&&x.note!=='__day_off__').length,half:a.filter(x=>x.status==='half').length};});
  const head='<h3 class="att-summary-title">حضور و غیاب شرکا در این ماه</h3>';
  if(rows.every(r=>!r.absent&&!r.half)) return '<div class="att-summary">'+head+'<div class="att-all-ok">'+svgIcon('checkCircle','sheet-ic')+'<span>حضور کامل همه شرکا در این ماه</span></div></div>';
  return '<div class="att-summary">'+head+'<table class="compact-table"><thead><tr><th>شریک</th><th class="num">غیبت</th><th class="num">نیم‌روز</th></tr></thead><tbody>'
    +rows.map(r=>'<tr><td>'+esc(r.name)+'</td><td class="num">'+fmt(r.absent)+'</td><td class="num">'+fmt(r.half)+'</td></tr>').join('')
    +'</tbody></table></div>';
}
function reportPage(){
  const cols=S.columns.filter(c=>c.work_month===reportMonth), s=sums(cols), shares=splitShares(s.amount);
  const ex=S.expenses.filter(e=>(e.exp_month||monthOfDate(e.exp_date))===reportMonth);
  const pay=S.payments.filter(p=>(p.pay_month||monthOfDate(p.pay_date))===reportMonth);
  return header('گزارش ماهانه')+`<main><div class="card${redesignOn()?' rd-report-hero':''}">${monthNav(reportMonth,'shiftReport')}
  <h2>گزارش ${dateHtml(reportMonth)}</h2><div class="big">${fmt(s.amount)} تومان</div>
  <p>${fmt(s.count)} ستون • ${kg(s.grams)} کیلو</p>
  ${renderStatusStackBar(cols,{compact:true})}
  <div style="margin-top:10px">${shares.map((v,i)=>`<p>${esc(partnerName(i+1))}: <b>${moneyHtml(v)}</b></p>`).join('')}</div>
  <p>دریافتی شرکت در ماه: <b>${moneyHtml(pay.reduce((a,p)=>a+Number(p.amount||0),0))}</b></p>
  <p>هزینه‌های ماه: ${fmt(ex.reduce((a,e)=>a+e.amount,0))} تومان <span class="muted">(بدون اثر بر سهم)</span></p>
  ${attendanceSummaryHtml(reportMonth)}
  <div class="row no-print report-actions" style="margin-top:12px"><button class="primary btn-with-ic" data-ui="click:openMonthlyStatementPrint" data-ui-args="${esc(JSON.stringify([reportMonth]))}">${svgIcon('print','btn-ic')}<span>چاپ / ذخیره PDF رسمی</span></button><button data-ui="click:downloadReportCsv">خروجی CSV (اکسل)</button><button data-ui="click:copyReport">متن آماده ارسال</button></div>
  </div>
  ${dailyAverageReportCard(cols,reportMonth)}
  <div class="card">${renderSixMonthTrendChart(reportMonth,reportChartMode)}</div>
  ${bestMoneyLineChart()}
  </main>`;
}

let bestMoneyPeriod='day';
window.setBestMoneyPeriod=p=>{if(p==='day'||p==='month'){bestMoneyPeriod=p;render();}};
function bestMoneyLineChart(){
  const map=new Map();
  for(const c of S.columns){
    const key=bestMoneyPeriod==='day'?c.work_date:c.work_month;if(!key)continue;
    map.set(key,(map.get(key)||0)+Number(c.amount||0));
  }
  const all=[...map.entries()].map(([key,amount])=>({key,amount})).sort((a,b)=>a.key.localeCompare(b.key));
  const data=all.slice(-30);
  const W=440,H=230,padL=76,padR=20,padT=30,padB=44;
  const iw=W-padL-padR,ih=H-padT-padB;
  const max=Math.max(1,...data.map(x=>x.amount));
  const label=x=>bestMoneyPeriod==='day'?datePlain(x.key):x.key;
  const shortMoney=n=>n>=1000000000?(n/1000000000).toLocaleString('fa-IR',{maximumFractionDigits:2})+' میلیارد':n>=1000000?(n/1000000).toLocaleString('fa-IR',{maximumFractionDigits:1})+' میلیون':fmt(n);
  const pts=data.map((x,i)=>({x:padL+(data.length===1?iw/2:i*iw/(data.length-1)),y:padT+ih-(x.amount/max)*ih,...x}));
  const poly=pts.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' ');
  const best=pts.reduce((a,b)=>!a||b.amount>a.amount?b:a,null);
  const grid=[0,.25,.5,.75,1].map(t=>{const y=padT+ih-t*ih;return `<line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="4 5"/><text x="${padL-8}" y="${y+4}" text-anchor="end" font-size="13" fill="var(--muted)">${shortMoney(max*t)}</text>`;}).join('');
  const labelEvery=Math.max(1,Math.ceil(data.length/4));
  const labels=pts.filter((p,i)=>i%labelEvery===0||i===pts.length-1).map(p=>`<text x="${p.x}" y="${H-20}" text-anchor="middle" font-size="13" fill="var(--muted)">${esc(label(p))}</text>`).join('');
  const chart=data.length?`<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;overflow:visible" role="img" aria-label="نمودار خطی مبلغ کار">${grid}<polyline points="${poly}" fill="none" stroke="var(--accent,#7a36ea)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>${pts.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="${best===p?7:4}" fill="${best===p?'#ff7a1a':'var(--accent,#7a36ea)'}"><title>${label(p)} — ${fmt(p.amount)} تومان</title></circle>`).join('')}${best?`<text x="${best.x}" y="${Math.max(14,best.y-13)}" text-anchor="middle" font-size="14" font-weight="bold" fill="var(--text)">${shortMoney(best.amount)}</text>`:''}${labels}</svg>`:'<p class="muted">هنوز داده مالی برای نمایش نمودار ثبت نشده است.</p>';
  const btn=(id,title)=>`<button type="button" class="${bestMoneyPeriod===id?'active':''}" data-ui="click:setBestMoneyPeriod" data-ui-args="${esc(JSON.stringify([id]))}">${title}</button>`;
  return `<div class="card"><h2>نمودار خطی مبلغ روزانه</h2><p class="muted">مبلغ کل کار در ۳۰ روز فعال آخر</p>${chart}${best?`<p>بیشترین مبلغ روزانه: <b>${esc(label(best))}</b> — ${fmt(best.amount)} تومان</p>`:''}</div>`;
}
function csvCell(v){
  let s=String(v??'');
  if(/^[=+\-@\t\r]/.test(s)) s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
function buildColumnsCsv(cols){
  const headers=['کد ستون','پروژه','فاز','اولویت','تاریخ کار','وزن (کیلو)','فی (تومان)','مبلغ کل','وضعیت','توضیحات'];
  const rows=[headers,...cols.map(c=>[
    c.code,
    projectName(c.project_id),
    phaseName(c.phase_id),
    priorityName(c.priority_id),
    c.work_date,
    c.weight_grams/1000,
    c.price_per_kg,
    c.amount,
    STATUS[c.status]||c.status,
    c.note||''
  ])];
  return '\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
}
function triggerCsvDownload(csv,filename){
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download=filename;a.style.display='none';
  document.body.appendChild(a);
  a.click();
  setTimeout(()=>{ try{a.remove();}catch{} URL.revokeObjectURL(url); },1500);
}
window.copyReport=()=>{const s=sums(S.columns.filter(c=>c.work_month===reportMonth));navigator.clipboard?.writeText(`گزارش ${faDate(reportMonth)}\n${faDate(s.count)} ستون، ${kg(s.grams)} کیلو، ${fmt(s.amount)} تومان`);toast('متن گزارش کپی شد','success');};
window.downloadCsv=()=>{
  const cols=filteredColumns();
  if(!cols.length){toast('ستونی با این فیلترها برای خروجی وجود ندارد','error');return;}
  triggerCsvDownload(buildColumnsCsv(cols),'rasin-columns-'+todayJalali()+'.csv');
  toast(`فایل اکسل/CSV با ${fmt(cols.length)} ستون آماده دانلود شد`,'success');
};
window.downloadReportCsv=()=>{
  const cols=S.columns.filter(c=>c.work_month===reportMonth);
  if(!cols.length){toast('ستونی در این ماه برای خروجی وجود ندارد','error');return;}
  triggerCsvDownload(buildColumnsCsv(cols),'rasin-columns-'+reportMonth+'.csv');
  toast(`فایل اکسل/CSV ماه ${datePlain(reportMonth)} آماده دانلود شد`,'success');
};
function parseDelimitedText(text){
  const clean=String(text||'').replace(/^\uFEFF/,'');
  const firstLine=clean.split(/\r?\n/).find(l=>l.trim().length>0)||'';
  const countDelim=d=>{let c=0,q=false;for(let i=0;i<firstLine.length;i++){const ch=firstLine[i];if(ch==='"')q=!q;else if(!q&&ch===d)c++;}return c;};
  const counts=[[',',countDelim(',')],[';',countDelim(';')],['\t',countDelim('\t')]].sort((a,b)=>b[1]-a[1]);
  const delim=counts[0][1]>0?counts[0][0]:',';
  const rows=[];
  let row=[], field='', inQ=false;
  for(let i=0;i<clean.length;i++){
    const ch=clean[i];
    if(inQ){
      if(ch==='"'){
        if(clean[i+1]==='"'){ field+='"'; i++; }
        else inQ=false;
      } else field+=ch;
    } else {
      if(ch==='"') inQ=true;
      else if(ch===delim){ row.push(field); field=''; }
      else if(ch==='\r'||ch==='\n'){
        if(ch==='\r'&&clean[i+1]==='\n') i++;
        row.push(field); field='';
        if(row.some(x=>String(x).trim()!=='')) rows.push(row);
        row=[];
      } else field+=ch;
    }
  }
  row.push(field);
  if(row.some(x=>String(x).trim()!=='')) rows.push(row);
  return rows;
}
async function extractZipEntries(buf, wanted){
  const bytes=new Uint8Array(buf);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let eocd=-1;
  const minPos=Math.max(0,bytes.length-65557);
  for(let i=bytes.length-22;i>=minPos;i--){
    if(view.getUint32(i,true)===0x06054b50){ eocd=i; break; }
  }
  if(eocd<0) throw new Error('ساختار فایل اکسل معتبر نیست');
  const cdEntries=view.getUint16(eocd+10,true);
  const cdOffset=view.getUint32(eocd+16,true);
  const dec=new TextDecoder('utf-8');
  const out={};
  let pos=cdOffset;
  for(let n=0;n<cdEntries&&pos+46<=bytes.length;n++){
    if(view.getUint32(pos,true)!==0x02014b50) break;
    const method=view.getUint16(pos+10,true);
    const compSize=view.getUint32(pos+20,true);
    const nameLen=view.getUint16(pos+28,true);
    const extraLen=view.getUint16(pos+30,true);
    const commentLen=view.getUint16(pos+32,true);
    const localOffset=view.getUint32(pos+42,true);
    const name=dec.decode(bytes.subarray(pos+46,pos+46+nameLen));
    pos+=46+nameLen+extraLen+commentLen;
    if(!wanted(name)) continue;
    if(localOffset+30>bytes.length||view.getUint32(localOffset,true)!==0x04034b50) continue;
    const lNameLen=view.getUint16(localOffset+26,true);
    const lExtraLen=view.getUint16(localOffset+28,true);
    const dataStart=localOffset+30+lNameLen+lExtraLen;
    const slice=bytes.subarray(dataStart,dataStart+compSize);
    if(method===0){
      out[name]=dec.decode(slice);
    }else if(method===8){
      if(typeof DecompressionStream==='undefined') throw new Error('مرورگر از خواندن مستقیم xlsx پشتیبانی نمی‌کند؛ فایل را با فرمت CSV ذخیره کنید');
      const stream=new Blob([slice]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out[name]=await new Response(stream).text();
    }else{
      throw new Error('روش فشرده‌سازی این فایل اکسل پشتیبانی نمی‌شود؛ با فرمت CSV ذخیره کنید');
    }
  }
  return out;
}
function xlsxColIndex(ref){
  const m=String(ref||'').match(/^([A-Za-z]+)/);
  if(!m) return -1;
  let idx=0;
  for(const ch of m[1].toUpperCase()) idx=idx*26+(ch.charCodeAt(0)-64);
  return idx-1;
}
function parseXlsxSheetXml(xmlText,shared,parser){
  const shDoc=parser.parseFromString(xmlText,'application/xml');
  const rows=[];
  shDoc.querySelectorAll('sheetData > row').forEach(rEl=>{
    const row=[];
    let fallbackIdx=0;
    rEl.querySelectorAll('c').forEach(cEl=>{
      const refIdx=xlsxColIndex(cEl.getAttribute('r'));
      const idx=refIdx>=0?refIdx:fallbackIdx;
      fallbackIdx=idx+1;
      const t=cEl.getAttribute('t')||'';
      let val='';
      if(t==='s'){
        const v=cEl.querySelector('v')?.textContent;
        val=v!==undefined&&v!==null?(shared[Number(v)]??''):'';
      }else if(t==='inlineStr'){
        val=Array.from(cEl.querySelectorAll('t')).map(x=>x.textContent||'').join('');
      }else if(t==='b'){
        val=cEl.querySelector('v')?.textContent==='1'?'TRUE':'FALSE';
      }else{
        val=cEl.querySelector('v')?.textContent??'';
      }
      row[idx]=val;
    });
    for(let i=0;i<row.length;i++) if(row[i]===undefined) row[i]='';
    if(row.some(x=>String(x).trim()!=='')) rows.push(row);
  });
  return rows;
}
function normalizeZipTargetPath(target){
  let p=String(target||'').replace(/\\/g,'/').replace(/^\/+/,'');
  if(!p) return '';
  if(!p.toLowerCase().startsWith('xl/')){
    p=p.replace(/^\.\.\//,'');
    if(!p.toLowerCase().startsWith('xl/')) p='xl/'+p;
  }
  return p;
}
function scoreSheetForParts(name,rows){
  const k=normImportKey(name);
  let score=0;
  if(k.includes('فهرستقطعات')) score+=100;
  else if(k.includes('قطعات')||k.includes('ستون')) score+=60;
  else if(k.includes('فهرست')||k.includes('لیست')) score+=35;
  const hdr=detectImportHeaderRow(rows);
  if(hdr.found){
    score+=40;
    if(hdr.colMap.includes('code')&&hdr.colMap.includes('weight_kg')) score+=30;
  }
  if(rows.length>1) score+=5;
  return score;
}
async function parseXlsxWorkbook(buf){
  const entries=await extractZipEntries(buf,name=>{
    const low=name.toLowerCase();
    return low==='xl/workbook.xml'||low==='xl/_rels/workbook.xml.rels'||low==='xl/sharedstrings.xml'||/^xl\/worksheets\/[^/]+\.xml$/.test(low);
  });
  const byLower={};
  Object.keys(entries).forEach(k=>{ byLower[k.toLowerCase()]=entries[k]; });
  const parser=new DOMParser();
  const shared=[];
  if(byLower['xl/sharedstrings.xml']){
    const ssDoc=parser.parseFromString(byLower['xl/sharedstrings.xml'],'application/xml');
    ssDoc.querySelectorAll('si').forEach(si=>{
      const parts=Array.from(si.querySelectorAll('t')).map(t=>t.textContent||'');
      shared.push(parts.join(''));
    });
  }
  const relMap={};
  if(byLower['xl/_rels/workbook.xml.rels']){
    const relDoc=parser.parseFromString(byLower['xl/_rels/workbook.xml.rels'],'application/xml');
    relDoc.querySelectorAll('Relationship').forEach(el=>{
      const id=el.getAttribute('Id');
      const target=el.getAttribute('Target');
      if(id&&target) relMap[id]=normalizeZipTargetPath(target);
    });
  }
  const sheets=[];
  const usedPaths=new Set();
  if(byLower['xl/workbook.xml']){
    const wbDoc=parser.parseFromString(byLower['xl/workbook.xml'],'application/xml');
    wbDoc.querySelectorAll('sheets > sheet, sheet').forEach((shEl,idx)=>{
      const name=shEl.getAttribute('name')||('برگه '+(idx+1));
      const rid=shEl.getAttribute('r:id')||shEl.getAttributeNS?.('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||shEl.getAttribute('id')||'';
      const targetPath=(rid&&relMap[rid])||('xl/worksheets/sheet'+(idx+1)+'.xml');
      const xml=byLower[targetPath.toLowerCase()];
      if(xml&&!usedPaths.has(targetPath.toLowerCase())){
        usedPaths.add(targetPath.toLowerCase());
        sheets.push({name,path:targetPath,rows:parseXlsxSheetXml(xml,shared,parser)});
      }
    });
  }
  if(!sheets.length){
    const fallbackPaths=Object.keys(entries)
      .filter(k=>/^xl\/worksheets\/[^/]+\.xml$/i.test(k))
      .sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    fallbackPaths.forEach((p,idx)=>{
      sheets.push({name:'برگه '+(idx+1),path:p,rows:parseXlsxSheetXml(entries[p],shared,parser)});
    });
  }
  if(!sheets.length) throw new Error('برگه (Sheet) معتبری در فایل اکسل پیدا نشد');
  let bestIdx=0, bestScore=-1;
  sheets.forEach((sh,i)=>{
    const sc=scoreSheetForParts(sh.name,sh.rows);
    if(sc>bestScore){ bestScore=sc; bestIdx=i; }
  });
  return {sheets,selectedIndex:bestIdx};
}
function normImportKey(s){
  return String(s??'').trim().toLowerCase().replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').replace(/[\s_\-\u200c()（）\/\\:.]/g,'');
}
function mapImportHeader(h){
  const k=normImportKey(h);
  if(!k) return null;
  if(['code','کد','کدستون','کدقطعه','نامقطعه','شمارهقطعه','ستون','شمارهستون','column','columncode','partcode','شناسه','علامتقطعه','مارک'].includes(k)) return 'code';
  if(['project','projectname','projectid','پروژه','نامپروژه','عنوانپروژه'].includes(k)) return 'project';
  if(['parttype','type','نوع','نوعقطعه','نوعالمان','دسته'].includes(k)) return 'part_type';
  if(['phase','phasename','phaseid','فاز','نامفاز'].includes(k)) return 'phase';
  if(['priority','priorityname','priorityid','اولویت','ناماولویت'].includes(k)) return 'priority';
  if(['weightkg','weight','kg','وزن','وزنواحد','وزنواحدkg','وزنواحدکیلوگرم','وزنواحدکیلو','وزنکیلو','وزنکیلوگرم','وزنهرقطعه','وزنتک','کیلو','کیلوگرم','unitweight','unitweightkg'].includes(k)||k.startsWith('وزنواحد')||k.startsWith('وزنکیلو')) return 'weight_kg';
  if(['qty','quantity','count','تعداد','تعدادکل','تعدادکلقطعه','تعدادقطعه','تعدادستون'].includes(k)) return 'qty';
  if(['date','workdate','تاریخ','تاریخشمسی','تاریخکار','تاریخاجرا'].includes(k)) return 'work_date';
  if(['status','وضعیت'].includes(k)) return 'status';
  if(['note','notes','description','desc','توضیح','توضیحات','یادداشت','شرح','شرحقطعه','توضیحاتقطعه'].includes(k)) return 'note';
  return null;
}
function detectImportHeaderRow(rows){
  const limit=Math.min(rows.length,15);
  let best={found:false,headerIdx:-1,colMap:[],score:0};
  for(let i=0;i<limit;i++){
    const mapped=rows[i].map(mapImportHeader);
    const seen=new Set();
    const dedup=mapped.map(f=>{ if(!f||seen.has(f)) return null; seen.add(f); return f; });
    const count=seen.size;
    const hasCore=(seen.has('code')?2:0)+(seen.has('weight_kg')?2:0);
    const score=count+hasCore;
    if((count>=2||hasCore>=2)&&score>best.score){
      best={found:true,headerIdx:i,colMap:dedup,score};
    }
  }
  return best;
}
function mapImportStatus(v){
  const k=normImportKey(v);
  if(!k) return 'assembled';
  if(k==='assembled'||k.includes('مونتاژ')) return 'assembled';
  if(k==='delivered'||k.includes('تحویل')) return 'delivered';
  if(k==='approved'||k.includes('تأیید')||k.includes('تایید')) return 'approved';
  return 'assembled';
}
function dateToJalali(dt){
  const parts=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'UTC'}).formatToParts(dt);
  const get=t=>faDigits(parts.find(p=>p.type===t)?.value||'').replace(/\D/g,'');
  return get('year').padStart(4,'0')+'-'+get('month').padStart(2,'0')+'-'+get('day').padStart(2,'0');
}
function normalizeImportDate(v){
  const raw=faDigits(String(v??'').trim());
  if(!raw) return todayJalali();
  if(/^\d{4,5}(\.\d+)?$/.test(raw)){
    const serial=Number(raw);
    if(serial>=20000&&serial<=80000){
      const dt=new Date(Date.UTC(1899,11,30)+Math.floor(serial)*86400000);
      if(!Number.isNaN(dt.getTime())) return dateToJalali(dt);
    }
  }
  const s=raw.replace(/[\/.]/g,'-');
  const m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if(m){
    const y=Number(m[1]), mo=Number(m[2]), d=Number(m[3]);
    if(y>=1900&&y<=2100&&mo>=1&&mo<=12&&d>=1&&d<=31){
      const dt=new Date(Date.UTC(y,mo-1,d));
      if(!Number.isNaN(dt.getTime())) return dateToJalali(dt);
    }
    if(y>=1300&&y<=1500&&mo>=1&&mo<=12&&d>=1&&d<=31){
      return String(y).padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');
    }
  }
  return todayJalali();
}
function parseImportDateStrict(v){
  const raw=faDigits(String(v??'').trim());
  if(!raw) return {ok:true,value:'',isEmpty:true};
  if(/^\d{4,5}(\.\d+)?$/.test(raw)){
    const serial=Number(raw);
    if(serial>=20000&&serial<=80000){
      const dt=new Date(Date.UTC(1899,11,30)+Math.floor(serial)*86400000);
      if(!Number.isNaN(dt.getTime())) return {ok:true,value:dateToJalali(dt),isEmpty:false};
    }
    return {ok:false,error:'تاریخ شمسی نامعتبر',isEmpty:false};
  }
  const s=raw.replace(/[\/.]/g,'-');
  const m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if(m){
    const y=Number(m[1]), mo=Number(m[2]), d=Number(m[3]);
    if(y>=1900&&y<=2100&&mo>=1&&mo<=12&&d>=1&&d<=31){
      const dt=new Date(Date.UTC(y,mo-1,d));
      if(!Number.isNaN(dt.getTime())) return {ok:true,value:dateToJalali(dt),isEmpty:false};
    }
    if(y>=1300&&y<=1500&&mo>=1&&mo<=12&&d>=1&&d<=31){
      return {ok:true,value:String(y).padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0'),isEmpty:false};
    }
  }
  return {ok:false,error:'تاریخ شمسی نامعتبر',isEmpty:false};
}
function isBlankImportVal(v){
  const k=normImportKey(v);
  return !k||k==='—'||k==='-'||k==='بدونفاز'||k==='بدوناولویت';
}
function buildImportSheetState(sheetRows,defaultDate,defaultStatus,mode='parts'){
  const hdr=detectImportHeaderRow(sheetRows);
  const hasHeader=hdr.found;
  const colMap=hasHeader?hdr.colMap:['code','project','phase','priority','work_date','weight_kg',null,null,'status','note'];
  const dataStart=hasHeader?hdr.headerIdx+1:0;
  const dataRows=sheetRows.slice(dataStart);
  const hasDateCol=colMap.includes('work_date');
  const hasStatusCol=colMap.includes('status');
  const isPartsList=!hasDateCol||colMap.includes('part_type')||colMap.includes('qty');
  const defaultProjId=filters.project||S.projects[0]?.id||null;
  const findByName=(list,val)=>{
    if(isBlankImportVal(val)) return null;
    const k=normImportKey(val);
    return list.find(x=>normImportKey(x.name)===k||String(x.id)===String(val).trim())||null;
  };
  const existing=mode==='parts'
    ? new Set((S.project_parts||[]).map(x=>x.project_id+'\0'+normalizeCode(x.code)))
    : new Set([
    ...S.columns.map(c=>c.project_id+'\0'+normalizeCode(c.code)),
    ...offlineQueue().filter(i=>i.type==='column.create'&&i.payload).map(i=>i.payload.project_id+'\0'+normalizeCode(i.payload.code))
  ]);
  const seenInFile=new Set();
  const validRows=[], dupRows=[], errRows=[], allRows=[];
  const missingProjectsMap=new Map();
  let lastProjectName='';
  dataRows.forEach((r,idx)=>{
    const rowNum=dataStart+idx+1;
    const obj={};
    colMap.forEach((field,i)=>{ if(field&&r[i]!==undefined) obj[field]=String(r[i]).trim(); });
    const codeRaw=String(obj.code||'').trim();
    const codeNormK=normImportKey(codeRaw);
    if(!codeRaw&&isBlankImportVal(obj.weight_kg)&&isBlankImportVal(obj.note)) return;
    if(['جمع','جمعکل','مجموع','total','sum'].includes(codeNormK)) return;
    const code=codeRaw;
    const weight_kg=num(obj.weight_kg);
    const qtyVal=obj.qty!==undefined&&obj.qty!==''?num(obj.qty):0;
    const qty=qtyVal>0&&Number.isFinite(qtyVal)?Math.round(qtyVal):0;
    const partType=String(obj.part_type||'').trim();
    const descText=String(obj.note||'').trim();
    const noteParts=[];
    if(partType) noteParts.push(partType);
    if(descText&&normImportKey(descText)!==normImportKey(partType)) noteParts.push(descText);
    const combinedNote=noteParts.join(' — ');
    let projRaw=String(obj.project||'').trim();
    if(!isBlankImportVal(projRaw)) lastProjectName=projRaw;
    else if(isPartsList&&lastProjectName) projRaw=lastProjectName;
    const projSpecified=!isBlankImportVal(projRaw);
    const proj=projSpecified?findByName(S.projects,projRaw):S.projects.find(p=>p.id===defaultProjId)||null;
    const isNewProject=projSpecified&&!proj;
    const project_id=proj?proj.id:null;
    const projectName=proj?proj.name:(projSpecified?projRaw:'');
    const projectKey=proj?proj.id:('new:'+normImportKey(projectName));
    const dateParsed=parseImportDateStrict(obj.work_date);
    const rowHasDate=!dateParsed.isEmpty&&dateParsed.ok;
    const errs=[];
    if(!code) errs.push('کد قطعه خالی است');
    if(!(weight_kg>0)) errs.push('وزن نامعتبر است');
    if(!project_id&&!isNewProject) errs.push('نام پروژه مشخص نیست');
    if(!dateParsed.ok) errs.push(dateParsed.error);
    let phase_id=null, priority_id=null, prioLabel='';
    if(project_id){
      const projectPhases=S.phases.filter(p=>p.project_id===project_id);
      const projectPhaseIds=new Set(projectPhases.map(p=>p.id));
      if(!isBlankImportVal(obj.phase)){
        const ph=findByName(projectPhases,obj.phase);
        if(!ph) errs.push('فاز «'+obj.phase+'» پیدا نشد');
        else phase_id=ph.id;
      }
      const prioPool=phase_id
        ? S.priorities.filter(p=>p.phase_id===phase_id)
        : S.priorities.filter(p=>p.project_id===project_id||projectPhaseIds.has(p.phase_id));
      if(!isBlankImportVal(obj.priority)){
        const pr=findByName(prioPool,obj.priority);
        if(!pr) errs.push('اولویت «'+obj.priority+'» پیدا نشد');
        else { priority_id=pr.id; prioLabel=pr.name; }
      }
    }
    if(errs.length){
      const rec={uid:'r'+rowNum,rowNum,code,projectName:projectName||'—',isNewProject,prioLabel,partType,descText,qty,weight_kg,work_date:dateParsed.value||'',hasOwnDate:false,status:'',hasOwnStatus:false,kind:'err',checked:false,reason:errs.join('، ')};
      errRows.push(rec);
      allRows.push(rec);
      return;
    }
    const dupKey=projectKey+'\0'+normalizeCode(code);
    const alreadyInCatalog=mode==='parts'&&!!project_id&&existing.has(project_id+'\0'+normalizeCode(code));
    if((mode!=='parts'&&project_id&&existing.has(project_id+'\0'+normalizeCode(code)))||seenInFile.has(dupKey)){
      const reason=(project_id&&existing.has(project_id+'\0'+normalizeCode(code)))?(mode==='parts'?'قبلاً در فهرست قطعات این پروژه ذخیره شده':'قبلاً در این پروژه ثبت شده'):'تکراری داخل همین فایل';
      const rec={uid:'r'+rowNum,rowNum,code,projectName,isNewProject,prioLabel,partType,descText,qty,weight_kg,work_date:rowHasDate?dateParsed.value:defaultDate,hasOwnDate:rowHasDate,status:hasStatusCol&&obj.status?mapImportStatus(obj.status):'',hasOwnStatus:!!(hasStatusCol&&!isBlankImportVal(obj.status)),kind:'dup',checked:false,reason};
      dupRows.push(rec);
      allRows.push(rec);
      return;
    }
    seenInFile.add(dupKey);
    if(isNewProject){
      const pk=normImportKey(projectName);
      if(!missingProjectsMap.has(pk)) missingProjectsMap.set(pk,projectName);
    }
    const rec={
      uid:'r'+rowNum,
      rowNum,
      code,
      project_id,
      projectName,
      isNewProject,
      alreadyInCatalog,
      phase_id,
      priority_id,
      prioLabel,
      partType,
      descText,
      combinedNote,
      qty,
      weight_kg,
      work_date:rowHasDate?dateParsed.value:'',
      hasOwnDate:rowHasDate,
      status:(hasStatusCol&&!isBlankImportVal(obj.status))?mapImportStatus(obj.status):'',
      hasOwnStatus:!!(hasStatusCol&&!isBlankImportVal(obj.status)),
      kind:'valid',
      checked:true
    };
    validRows.push(rec);
    allRows.push(rec);
  });
  return {
    totalRows:allRows.length,
    validRows,
    dupRows,
    errRows,
    allRows,
    isPartsList,
    mode,
    legacyFull:hasDateCol&&hasStatusCol,
    missingProjects:Array.from(missingProjectsMap.values())
  };
}

// ===== v30: Project Parts Master List (فهرست قطعات آماده پروژه) =====
let partsCatalogState=null, revertState=null;
const partsOfProject=pid=>(S&&Array.isArray(S.project_parts)?S.project_parts:[]).filter(p=>p.project_id===pid);
function currentProjectId(){
  try{ const last=JSON.parse(localStorage.getItem('lastColumn')||'{}'); if(last.project_id&&S.projects.some(p=>p.id===last.project_id)) return last.project_id; }catch{}
  if(filters&&filters.project&&S.projects.some(p=>p.id===filters.project)) return filters.project;
  const withParts=S.projects.find(p=>partsOfProject(p.id).length);
  return (withParts||S.projects[0]||{}).id||'';
}
function registeredCountForCode(pid,code){
  const k=normalizeCode(code);
  return S.columns.filter(c=>c.project_id===pid&&normalizeCode(c.code_norm||c.code)===k).length;
}
function partsQuickCardHtml(){
  if(!canEdit()) return '';
  const total=(S.project_parts||[]).length;
  const pid=currentProjectId();
  const n=pid?partsOfProject(pid).length:0;
  const proj=S.projects.find(p=>p.id===pid);
  const sub=total
    ? (proj?('پروژه «'+esc(proj.name)+'»: '+fmt(n)+' قطعه آماده'):'')+(S.projects.length>1?' • مجموع همه پروژه‌ها: '+fmt(total)+' قطعه':'')
    : 'هنوز فهرستی ذخیره نشده؛ فایل فهرست قطعات را وارد کنید تا فقط در فهرست آماده ذخیره شود (بدون ثبت در مونتاژ).';
  return '<div class="card parts-quick-card">'
    +'<div class="parts-quick-head"><b>'+svgIcon('clipboard','ui-ic')+'ثبت سریع از لیست قطعات آماده</b><span class="badge badge-approved">'+fmt(total)+' قطعه</span></div>'
    +'<div class="muted" style="font-size:12.5px;margin:4px 0 10px">'+sub+'</div>'
    +'<div class="row parts-quick-actions">'
      +'<button type="button" class="primary" data-ui="click:openPartsCatalogModal">'+svgIcon('checkCircle','ui-ic')+'انتخاب و ثبت از لیست قطعات ('+fmt(total)+')</button>'
      +'<button type="button" data-ui="click:triggerImportFile">'+svgIcon('download','ui-ic')+'ورود لیست قطعات از فایل</button>'
    +'</div></div>';
}
function partsPickerRows(){
  const st=partsCatalogState; if(!st) return [];
  const q=normImportKey(st.search||'');
  return partsOfProject(st.project_id).map(p=>{
    const reg=registeredCountForCode(st.project_id,p.code);
    const qty=Math.max(1,Number(p.total_qty||1));
    return {...p,reg,qty,done:reg>=qty};
  }).filter(p=>{
    if(st.onlyUnregistered&&p.reg>0) return false;
    if(!q) return true;
    return normImportKey(p.code).includes(q)||normImportKey(p.part_type).includes(q)||normImportKey(p.description).includes(q);
  });
}
function renderPartsPickerListHTML(){
  const st=partsCatalogState;
  const all=partsOfProject(st.project_id);
  if(!all.length) return emptyState('',{title:'برای این پروژه هنوز قطعه‌ای در فهرست آماده ذخیره نشده است',desc:'فهرست قطعات را از فایل اکسل یا CSV وارد کن.',actionLabel:'ورود لیست از فایل',actionFn:'closeModal();triggerImportFile()',primary:true});
  const rows=partsPickerRows();
  if(!rows.length) return emptyState('',{icon:'search',title:'قطعه‌ای با این جستجو/فیلتر پیدا نشد'});
  return rows.map(p=>{
    const checked=st.selected.has(p.id);
    const subs=[];
    if(p.part_type) subs.push(esc(p.part_type));
    if(p.description) subs.push(esc(p.description));
    const badge=p.done?'<span class="badge badge-approved">تکمیل</span>':'<span class="badge '+(p.reg>0?'badge-delivered':'badge-assembled')+'">ثبت‌شده: '+fmt(p.reg)+' از '+fmt(p.qty)+'</span>';
    const del=(canEdit()&&st.manage)?'<button type="button" class="parts-del-btn" title="حذف از فهرست" aria-label="حذف از فهرست" data-ui="click:uiPartsDelete" data-ui-bind="event" data-ui-args="'+esc(JSON.stringify([Number(p.id)]))+'">'+svgIcon('trash','ui-ic solo')+'</button>':'';
    return '<label class="import-item'+(checked?' checked':'')+'" data-pid="'+p.id+'">'
      +'<input type="checkbox" class="import-check" '+(checked?'checked':'')+' data-ui="change:partsToggle" data-ui-bind="checked" data-ui-args="'+esc(JSON.stringify([Number(p.id)]))+'">'
      +'<div class="import-item-main"><div class="import-item-top">'
        +'<span class="code" dir="ltr">'+esc(p.code)+'</span>'+badge
        +'<span class="import-weight">'+fmt(Math.round(Number(p.unit_weight_kg||0)*10)/10)+' کیلو</span>'
      +'</div>'+(subs.length?'<div class="import-item-sub">'+subs.join(' • ')+'</div>':'')+'</div>'+del
    +'</label>';
  }).join('');
}
function partsSelectedParts(){
  const st=partsCatalogState; if(!st) return [];
  return partsOfProject(st.project_id).filter(p=>st.selected.has(p.id));
}
function updatePartsPickerUI(){
  const st=partsCatalogState; if(!st) return;
  const sel=partsSelectedParts();
  const w=sel.reduce((s,p)=>s+Number(p.unit_weight_kg||0),0);
  const pill=document.getElementById('partsSelectedPill');
  if(pill) pill.textContent=fmt(sel.length)+' انتخاب‌شده ('+fmt(Math.round(w*10)/10)+' کیلوگرم)';
  const btn=document.getElementById('btnConfirmParts');
  if(btn&&!st.submitting){
    btn.disabled=!sel.length;
    btn.textContent=sel.length?('ثبت '+fmt(sel.length)+' قطعه'):'ابتدا قطعه‌ها را تیک بزنید';
  }
  const cnt=document.getElementById('partsSelCount'); if(cnt) cnt.textContent=fmt(sel.length)+' قطعه';
  const wEl=document.getElementById('partsSelWeight'); if(wEl) wEl.textContent=fmt(Math.round(w*10)/10)+' کیلوگرم';
  updatePartsConfigSummary();
  const vis=partsPickerRows();
  const allBtn=document.getElementById('btnPartsToggleAll');
  if(allBtn){
    const allChecked=vis.length>0&&vis.every(p=>st.selected.has(p.id));
    allBtn.textContent=allChecked?'لغو همه':'انتخاب همه ('+fmt(vis.length)+')';
    allBtn.disabled=!vis.length;
  }
  const fBtn=document.getElementById('btnPartsFilter');
  if(fBtn) fBtn.textContent=st.onlyUnregistered?'همه قطعات':'فقط مونتاژنشده‌ها';
  const clr=document.getElementById('btnPartsClearSel');
  if(clr) clr.disabled=st.submitting||!partsSelectedParts().length;
  const un=document.getElementById('btnPartsSelectUnassembled');
  if(un){ const k=partsPickerRows().filter(p=>p.reg===0).length; un.disabled=st.submitting||!k; un.textContent='انتخاب مونتاژنشده‌ها ('+fmt(k)+')'; }
  updatePartsDeleteUI();
}
// v35: collapsed settings summary (project • stage • date [• phase • priority]).
function updatePartsConfigSummary(){
  const st=partsCatalogState; const el=document.getElementById('partsConfigSummary'); if(!st||!el) return;
  const proj=S.projects.find(p=>p.id===st.project_id);
  const phase=st.phase_id?S.phases.find(p=>p.id===st.phase_id):null;
  const prio=st.priority_id?S.priorities.find(p=>p.id===st.priority_id):null;
  const stageShort=(STATUS[st.status]||'').replace(' شد','').replace(' شرکت','');
  const parts=[proj?esc(proj.name):'—',esc(stageShort),'<bdi dir="ltr" class="num-ltr">'+esc(dateInputVal(st.date))+'</bdi>'];
  if(phase) parts.push(esc(phase.name));
  if(prio) parts.push(esc(prio.name));
  el.innerHTML=parts.join(' • ');
}
window.partsToggleConfig=()=>{
  const st=partsCatalogState; if(!st) return;
  st.configOpen=!st.configOpen;
  const d=document.getElementById('partsConfigDrawer'), b=document.getElementById('partsConfigBar'), t=document.getElementById('partsConfigToggle');
  if(d) d.hidden=!st.configOpen;
  if(b) b.setAttribute('aria-expanded',st.configOpen?'true':'false');
  if(t) t.textContent=st.configOpen?'بستن ▴':'تنظیمات ▾';
};
function refreshPartsPickerList(){
  const wrap=document.getElementById('partsListWrap');
  if(wrap) wrap.innerHTML=renderPartsPickerListHTML();
  updatePartsPickerUI();
}
function renderPartsCatalogModal(){
  const st=partsCatalogState;
  const projOpts=S.projects.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===st.project_id?'selected':'')+'>'+esc(p.name)+' ('+fmt(partsOfProject(p.id).length)+')</option>').join('');
  const phases=S.phases.filter(p=>p.project_id===st.project_id);
  const prios=st.phase_id?S.priorities.filter(p=>p.phase_id===st.phase_id):[];
  const statusOpts=[['assembled','مونتاژ شد'],['delivered','تحویل شد'],['approved','شرکت تأیید کرد']].map(([v,l])=>'<option value="'+v+'" '+(st.status===v?'selected':'')+'>'+l+'</option>').join('');
  const extra=(phases.length?'<div class="import-def-field"><label for="partsPhase">فاز (اختیاری)</label><select id="partsPhase" data-ui="change:partsSetPhase" data-ui-bind="value" style="margin:0;min-height:50px"><option value="">بدون فاز</option>'+options(phases,st.phase_id||'')+'</select></div>':'')
    +(prios.length?'<div class="import-def-field"><label for="partsPrio">اولویت (اختیاری)</label><select id="partsPrio" data-ui="change:uiPartsPriority" data-ui-bind="value" style="margin:0;min-height:50px"><option value="">بدون اولویت</option>'+options(prios,st.priority_id||'')+'</select></div>':'');
  const n=partsOfProject(st.project_id).length;
  const proj=S.projects.find(p=>p.id===st.project_id);
  const phase=st.phase_id?S.phases.find(p=>p.id===st.phase_id):null;
  const prio=st.priority_id?S.priorities.find(p=>p.id===st.priority_id):null;
  const stageShort=(STATUS[st.status]||'').replace(' شد','').replace(' شرکت','');
  const summaryParts=[proj?esc(proj.name):'—',esc(stageShort),'<bdi dir="ltr" class="num-ltr">'+esc(dateInputVal(st.date))+'</bdi>'];
  if(phase) summaryParts.push(esc(phase.name));
  if(prio) summaryParts.push(esc(prio.name));
  const open=!!st.configOpen;
  const html='<div class="parts-sheet">'
    +'<div class="parts-sheet-top">'
      +'<div class="parts-sheet-title"><h2>فهرست قطعات آماده پروژه</h2><button type="button" class="fixed cols-sheet-close" data-ui="click:closeModal" aria-label="بستن">'+svgIcon('xClose','sheet-ic')+'</button></div>'
      +'<div class="import-toolbar parts-search-row">'
        +'<input type="search" id="partsSearchInp" aria-label="جستجوی کد، نوع یا شرح قطعه" value="'+esc(st.search||'')+'" placeholder="جستجوی کد، نوع یا شرح قطعه..." data-ui="input:partsSetSearch" data-ui-bind="value" style="margin:0;min-height:44px">'
        +'<button type="button" class="fixed" id="btnPartsToggleAll" data-ui="click:partsToggleAll" style="min-height:44px;white-space:nowrap">انتخاب همه</button>'
      +'</div>'
      +'<button type="button" class="parts-config-bar" id="partsConfigBar" data-ui="click:partsToggleConfig" aria-expanded="'+(open?'true':'false')+'" aria-controls="partsConfigDrawer">'
        +'<span class="parts-config-summary" id="partsConfigSummary">'+summaryParts.join(' • ')+'</span>'
        +'<span class="parts-config-toggle" id="partsConfigToggle">'+(open?'بستن ▴':'تنظیمات ▾')+'</span>'
      +'</button>'
      +'<div id="partsConfigDrawer" class="parts-config-drawer"'+(open?'':' hidden')+'>'
        +'<div class="import-def-field parts-cfg-full"><label for="partsProjectSel">پروژه</label><select id="partsProjectSel" data-ui="change:partsSetProject" data-ui-bind="value" style="margin:0;min-height:46px">'+projOpts+'</select></div>'
        +'<div class="import-def-field"><label for="partsDate">تاریخ اجرا</label><div class="date-field date-field-compact" style="margin:0"><input id="partsDate" dir="ltr" value="'+esc(dateInputVal(st.date))+'" data-ui="both:uiPartsDate" data-ui-bind="value">'+datePickBtn('date',false)+'</div></div>'
        +'<div class="import-def-field"><label for="partsStatus">مرحله / وضعیت</label><select id="partsStatus" data-ui="change:uiPartsStatus" data-ui-bind="value" style="margin:0;min-height:46px">'+statusOpts+'</select></div>'
        +extra
      +'</div>'
    +'</div>'
    +'<div class="parts-sheet-body">'
      +'<div class="parts-tools-row">'
        +'<span class="badge badge-assembled">'+fmt(n)+' قطعه در فهرست</span>'
        +'<button type="button" class="fixed parts-mini-btn parts-unassembled-btn" id="btnPartsSelectUnassembled">انتخاب مونتاژنشده‌ها</button>'
        +'<button type="button" class="fixed parts-mini-btn" id="btnPartsClearSel">لغو همه</button>'
        +'<button type="button" class="fixed parts-mini-btn" id="btnPartsFilter" data-ui="click:partsToggleFilter">'+(st.onlyUnregistered?'همه قطعات':'فقط مونتاژنشده‌ها')+'</button>'
        +(canEdit()&&n?'<button type="button" class="fixed parts-mini-btn" data-ui="click:partsToggleManage">'+(st.manage?'پایان ویرایش فهرست':'ویرایش فهرست')+'</button>':'')
        +'<span class="badge badge-approved parts-sel-pill-hidden" id="partsSelectedPill" hidden>۰ انتخاب‌شده</span>'
      +'</div>'
      +'<div class="import-list-wrap parts-list" id="partsListWrap">'+renderPartsPickerListHTML()+'</div>'
    +'</div>'
    +'<div class="parts-sheet-footer import-modal-footer">'
      +'<div class="parts-footer-main">'
        +'<div class="parts-sel-info"><b id="partsSelCount">۰ قطعه</b><span id="partsSelWeight">۰ کیلوگرم</span></div>'
        +'<button type="button" class="primary parts-submit-btn" id="btnConfirmParts" data-ui="click:confirmPartsRegister">ثبت قطعات</button>'
      +'</div>'
      +(canEdit()?'<div class="parts-footer-secondary"><button type="button" class="fixed parts-mini-btn btn-with-ic" data-ui="click:uiCloseAndImport">'+svgIcon('upload','btn-ic')+'<span>ورود فایل</span></button><div class="parts-del-area" id="partsDelArea">'
        +'<button type="button" class="danger parts-bulk-del-btn" id="btnPartsBulkDelete" disabled>حذف انتخاب‌شده‌ها (۰)</button>'
        +'<div class="parts-del-confirm" id="partsDelConfirm" hidden></div>'
        +'<div class="revert-error" id="partsDelError" role="alert" hidden></div>'
      +'</div></div>':'<div class="parts-footer-secondary"><button type="button" class="fixed parts-mini-btn btn-with-ic" data-ui="click:uiCloseAndImport">'+svgIcon('upload','btn-ic')+'<span>ورود فایل</span></button></div>')
      +'<div class="import-progress-wrap" id="partsProgressWrap">'
        +'<div class="import-progress-text"><span id="partsProgressLabel">در حال ثبت...</span><span id="partsProgressPct">۰٪</span></div>'
        +'<div class="import-progress-track"><div class="import-progress-bar" id="partsProgressBar"></div></div>'
      +'</div>'
    +'</div>'
  +'</div>';
  openModal(html,'import-preview-modal parts-catalog-modal');
  bindPartsDeleteUI();
  updatePartsPickerUI();
}
window.openPartsCatalogModal=(pid)=>{
  if(!canEdit()){ toast('شما مجوز ثبت ستون ندارید','error'); return; }
  const prev=partsCatalogState;
  partsCatalogState={project_id:(pid&&S.projects.some(p=>p.id===pid))?pid:((prev&&S.projects.some(p=>p.id===prev.project_id))?prev.project_id:currentProjectId()),search:'',selected:new Set(),onlyUnregistered:false,manage:false,configOpen:false,date:todayJalali(),status:'assembled',phase_id:'',priority_id:'',submitting:false,delArmed:false,deleting:false};
  if(!S.projects.length){ toast('ابتدا یک پروژه بسازید یا فایل فهرست قطعات را وارد کنید','error'); if(isAdmin()) triggerImportFile(); return; }
  renderPartsCatalogModal();
};
window.partsSetProject=v=>{ const st=partsCatalogState; if(!st||st.submitting) return; st.project_id=v; st.selected=new Set(); st.phase_id=''; st.priority_id=''; st.search=''; st.delArmed=false; renderPartsCatalogModal(); };
window.partsSetPhase=v=>{ const st=partsCatalogState; if(!st) return; st.phase_id=v; st.priority_id=''; const s=st.search; renderPartsCatalogModal(); st.search=s; };
window.partsSetSearch=v=>{ const st=partsCatalogState; if(!st) return; st.search=v||''; refreshPartsPickerList(); };
window.partsToggle=(id,checked)=>{
  const st=partsCatalogState; if(!st||st.submitting) return;
  if(st.deleting) return; st.delArmed=false;
  if(checked) st.selected.add(id); else st.selected.delete(id);
  const el=document.querySelector('.import-item[data-pid="'+id+'"]'); if(el) el.classList.toggle('checked',!!checked);
  updatePartsPickerUI();
};
window.partsToggleAll=()=>{
  const st=partsCatalogState; if(!st||st.submitting) return;
  if(st.deleting) return; st.delArmed=false;
  const vis=partsPickerRows(); if(!vis.length) return;
  const allChecked=vis.every(p=>st.selected.has(p.id));
  vis.forEach(p=>{ if(allChecked) st.selected.delete(p.id); else st.selected.add(p.id); });
  refreshPartsPickerList();
};

// ---- v32: bulk delete of parts from the project parts list (inline 2-step confirm, no native confirm())
function partsDelError(msg){
  const el=document.getElementById('partsDelError'); if(!el) return;
  if(msg){ el.textContent=msg; el.hidden=false; } else { el.textContent=''; el.hidden=true; }
}
function updatePartsDeleteUI(){
  const st=partsCatalogState; if(!st) return;
  const area=document.getElementById('partsDelArea'); if(!area) return;
  const sel=partsSelectedParts();
  const busy=!!(st.submitting||st.deleting);
  const btn=document.getElementById('btnPartsBulkDelete');
  const box=document.getElementById('partsDelConfirm');
  if(st.delArmed&&!sel.length&&!st.deleting) st.delArmed=false;
  if(btn){
    btn.hidden=!!st.delArmed||(!sel.length&&!st.delArmed);
    const sec=area.closest('.parts-footer-secondary'); if(sec) sec.classList.toggle('has-del',!btn.hidden||!!st.delArmed);
    btn.disabled=busy||!sel.length;
    btn.textContent='حذف انتخاب‌شده‌ها ('+fmt(sel.length)+')';
  }
  if(box){
    if(st.delArmed&&sel.length){
      const reg=sel.filter(p=>registeredCountForCode(st.project_id,p.code)>0).length;
      box.innerHTML='<div class="revert-ask" style="margin-top:0">آیا از حذف <b>'+fmt(sel.length)+'</b> قطعه انتخاب‌شده از فهرست پروژه مطمئن هستید؟'
        +(reg?'<br><span style="font-size:12.5px">'+fmt(reg)+' قطعه از این‌ها قبلاً در تولید ثبت شده؛ فقط از فهرست قطعات حذف می‌شود و ستون‌های ثبت‌شده باقی می‌مانند.</span>':'')
        +'</div><div class="row" style="margin-top:8px">'
        +'<button type="button" class="danger" id="btnPartsDelYes"'+(st.deleting?' disabled':'')+'>'+(st.deleting?'در حال حذف...':'بله، حذف کن')+'</button>'
        +'<button type="button" class="fixed" id="btnPartsDelNo"'+(st.deleting?' disabled':'')+'>انصراف</button></div>';
      box.hidden=false;
      const yes=document.getElementById('btnPartsDelYes'); if(yes) yes.addEventListener('click',partsBulkDeleteRun);
      const no=document.getElementById('btnPartsDelNo'); if(no) no.addEventListener('click',()=>{ if(partsCatalogState&&!partsCatalogState.deleting){ partsCatalogState.delArmed=false; partsDelError(''); updatePartsDeleteUI(); } });
    } else { box.hidden=true; box.innerHTML=''; }
  }
}
function bindPartsDeleteUI(){
  const st=partsCatalogState; if(!st) return;
  const un=document.getElementById('btnPartsSelectUnassembled');
  if(un) un.addEventListener('click',()=>{
    if(!partsCatalogState||partsCatalogState.submitting||partsCatalogState.deleting) return;
    const rows=partsPickerRows().filter(p=>p.reg===0);
    if(!rows.length){ toast('قطعه مونتاژنشده‌ای در این فهرست نیست','error'); return; }
    rows.forEach(p=>partsCatalogState.selected.add(p.id));
    partsCatalogState.delArmed=false;
    refreshPartsPickerList();
  });
  const clr=document.getElementById('btnPartsClearSel');
  if(clr) clr.addEventListener('click',()=>{
    if(!partsCatalogState||partsCatalogState.submitting||partsCatalogState.deleting) return;
    partsCatalogState.selected=new Set(); partsCatalogState.delArmed=false;
    refreshPartsPickerList();
  });
  const del=document.getElementById('btnPartsBulkDelete');
  if(del) del.addEventListener('click',()=>{
    const s2=partsCatalogState; if(!s2||s2.submitting||s2.deleting) return;
    if(!partsSelectedParts().length){ toast('هیچ قطعه‌ای انتخاب نشده است','error'); return; }
    s2.delArmed=true; partsDelError(''); updatePartsDeleteUI();
  });
}
async function partsBulkDeleteRun(){
  const st=partsCatalogState; if(!st||st.deleting||st.submitting) return;
  const sel=partsSelectedParts();
  if(!sel.length){ st.delArmed=false; updatePartsDeleteUI(); return; }
  if(offlineMode||navigator.onLine===false){ partsDelError('برای حذف باید به اینترنت وصل باشید؛ بعد از وصل شدن دوباره تلاش کنید.'); return; }
  const ids=sel.map(p=>Number(p.id)).filter(n=>Number.isInteger(n)&&n>0);
  if(!ids.length){ partsDelError('شناسه قطعه‌های انتخاب‌شده معتبر نیست'); return; }
  st.deleting=true; partsDelError(''); updatePartsDeleteUI();
  let res;
  try{
    const r=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID(),'x-box-app':'1'},body:JSON.stringify({type:'part.bulkDelete',payload:{ids}})},60000);
    let d=null; try{ d=await r.json(); }catch{}
    if(!r.ok||!d||d.ok===false) throw new Error((d&&d.error)||('خطای سرور ('+r.status+')'));
    res=d.result||{};
  }catch(err){
    st.deleting=false;
    partsDelError('حذف انجام نشد: '+((err&&err.message)||'خطای ناشناخته'));
    updatePartsDeleteUI();
    return;
  }
  st.deleting=false; st.delArmed=false;
  ids.forEach(id=>{ st.selected.delete(id); st.selected.delete(String(id)); });
  st.selected=new Set();
  try{ await load(); }catch{}
  renderPartsCatalogModal();
  const n=Number(res&&res.deleted);
  toast(fmt(Number.isFinite(n)?n:ids.length)+' قطعه حذف شد','success');
}
window.partsToggleFilter=()=>{ const st=partsCatalogState; if(!st) return; st.onlyUnregistered=!st.onlyUnregistered; refreshPartsPickerList(); };
window.partsToggleManage=()=>{ const st=partsCatalogState; if(!st) return; st.manage=!st.manage; refreshPartsPickerList(); };
window.partsDeleteOne=async id=>{
  const st=partsCatalogState; if(!st||st.submitting) return;
  const p=(S.project_parts||[]).find(x=>Number(x.id)===Number(id));
  if(!await showConfirmModal({title:'حذف قطعه',message:'قطعه «'+(p?p.code:'')+'» از فهرست قطعات آماده حذف شود؟ (ستون‌های ثبت‌شده حذف نمی‌شوند)',confirmText:'حذف',danger:true})) return;
  try{ await action('part.delete',{id:Number(id)}); st.selected.delete(id); st.selected.delete(Number(id)); renderPartsCatalogModal(); }catch(_){}
};
window.confirmPartsRegister=async()=>{
  const st=partsCatalogState; if(!st||st.submitting) return;
  const sel=partsSelectedParts();
  if(!sel.length){ toast('هیچ قطعه‌ای انتخاب نشده است','error'); return; }
  const dp=parseImportDateStrict(st.date);
  if(!dp.ok||dp.isEmpty){ toast('لطفاً تاریخ اجرای معتبر شمسی وارد کنید','error'); if(!st.configOpen) partsToggleConfig(); const di=document.getElementById('partsDate'); if(di) di.focus(); return; }
  const already=sel.filter(p=>registeredCountForCode(st.project_id,p.code)>0);
  if(already.length&&!await showConfirmModal({title:'قطعه تکراری',message:fmt(already.length)+' قطعه از انتخاب‌شده‌ها قبلاً در این پروژه ثبت شده است و دوباره ثبت نمی‌شود. ادامه می‌دهید؟',confirmText:'ادامه'})) return;
  st.submitting=true;
  const btn=document.getElementById('btnConfirmParts'); if(btn) btn.disabled=true;
  const pWrap=document.getElementById('partsProgressWrap'), pBar=document.getElementById('partsProgressBar'), pLbl=document.getElementById('partsProgressLabel'), pPct=document.getElementById('partsProgressPct');
  if(pWrap) pWrap.classList.add('show');
  let ok=0, queued=0, skipped=already.length, failed=0; const failMsgs=[];
  const total=sel.length;
  for(let i=0;i<total;i++){
    const p=sel[i];
    if(registeredCountForCode(st.project_id,p.code)>0&&!already.includes(p)) skipped++;
    else if(!already.includes(p)){
      const note=[p.part_type,p.description].filter(Boolean).join(' — ');
      const payload={project_id:st.project_id,phase_id:st.phase_id||null,priority_id:st.priority_id||null,code:p.code,weight_kg:Number(p.unit_weight_kg),work_date:dp.value,status:st.status||'assembled',note};
      const key=crypto.randomUUID();
      if(offlineMode||navigator.onLine===false){
        const lid=newLocalId(); if(await queueOfflineItem('column.create',payload,key,lid)){ applyOptimistic('column.create',payload,lid); queued++; } else failed++;
      }else{
        try{
          const resp=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key,'x-box-app':'1'},body:JSON.stringify({type:'column.create',payload})},30000);
          let d={}; try{d=await resp.json();}catch{}
          if(resp.ok) ok++;
          else if(resp.status===401||d.code==='PASSWORD_CHANGE_REQUIRED'){ closeModal(); partsCatalogState=null; await load(); return; }
          else if(resp.status===409){ skipped++; }
          else { failed++; if(d.error) failMsgs.push(p.code+': '+d.error); }
        }catch(_){
          const lid=newLocalId();
          if(await queueOfflineItem('column.create',payload,key,lid)){ applyOptimistic('column.create',payload,lid); offlineMode=true; queued++; }
          else failed++;
        }
      }
    }
    const done=i+1, pct=Math.round(done/total*100);
    if(pBar) pBar.style.width=pct+'%';
    if(pLbl) pLbl.textContent='در حال ثبت '+fmt(done)+' از '+fmt(total)+'...';
    if(pPct) pPct.textContent=fmt(pct)+'٪';
  }
  const stage=STATUS[st.status]||'';
  const pid=st.project_id;
  closeModal(); partsCatalogState=null;
  if(ok>0) await load(); else render();
  const parts=[];
  if(ok) parts.push(fmt(ok)+' ستون در «'+stage+'» ثبت شد');
  if(queued) parts.push(fmt(queued)+' ستون در صف آفلاین ذخیره شد');
  if(skipped) parts.push(fmt(skipped)+' قطعه قبلاً ثبت شده بود');
  if(failed) parts.push(fmt(failed)+' مورد خطا داشت'+(failMsgs.length?' ('+failMsgs[0]+')':''));
  toast(parts.join(' • ')||'چیزی ثبت نشد',(ok||queued)?'success':'error');
  if(pid) { try{ safeSetStorage('lastColumn',JSON.stringify({...JSON.parse(localStorage.getItem('lastColumn')||'{}'),project_id:pid})); }catch{} }
};

// ===== v30: safe revert of accidentally imported مونتاژ columns into the parts master list =====
function revertCandidates(){
  const st=revertState; if(!st) return [];
  return S.columns.filter(c=>c.project_id===st.project_id&&c.status==='assembled'&&(!st.work_date||c.work_date===st.work_date));
}
function revertCountHtml(){
  const list=revertCandidates();
  const withPhoto=list.filter(c=>Array.isArray(c.photos)&&c.photos.length).length;
  return '<b>'+fmt(list.length)+' ستون</b> از بخش مونتاژ حذف و به فهرست قطعات آماده منتقل می‌شوند.'
    +(withPhoto?'<div class="muted" style="font-size:12px;margin-top:4px">'+fmt(withPhoto)+' ستون عکس دارد و برای امنیت جابه‌جا نمی‌شود.</div>':'')
    +(list.length?'':'<div class="muted" style="font-size:12px;margin-top:4px">ستونی در مونتاژ با این فیلتر وجود ندارد.</div>');
}
function renderRevertModal(){
  const st=revertState;
  const projOpts=S.projects.map(p=>{const n=S.columns.filter(c=>c.project_id===p.id&&c.status==='assembled').length;return '<option value="'+esc(p.id)+'" '+(p.id===st.project_id?'selected':'')+'>'+esc(p.name)+' ('+fmt(n)+' مونتاژ)</option>';}).join('');
  const dates=[...new Set(S.columns.filter(c=>c.project_id===st.project_id&&c.status==='assembled').map(c=>c.work_date))].sort().reverse();
  const dateOpts='<option value="">همه ستون‌های مونتاژ این پروژه</option>'+dates.map(d=>'<option value="'+esc(d)+'" '+(d===st.work_date?'selected':'')+'>فقط تاریخ '+datePlain(d)+' ('+fmt(S.columns.filter(c=>c.project_id===st.project_id&&c.status==='assembled'&&c.work_date===d).length)+')</option>').join('');
  const n=revertCandidates().length;
  const projName=(S.projects.find(p=>p.id===st.project_id)||{}).name||'';
  // v31: no inline onclick/onchange (listeners are bound in bindRevertModal after every render),
  // and the second confirmation is inline inside the modal instead of the native confirm() dialog.
  const html='<div class="row" style="margin-bottom:6px;align-items:flex-start"><div style="min-width:0;flex:1"><h2 style="margin:0">↩️ انتقال ستون‌های مونتاژ به فهرست قطعات</h2><div class="muted" style="font-size:12.5px">برای ستون‌هایی که اشتباهاً با ورود فایل در مونتاژ ثبت شده‌اند؛ کد و وزن آن‌ها در فهرست آماده ذخیره می‌شود و چیزی از بین نمی‌رود.</div></div><button type="button" class="fixed" data-revert="close">بستن</button></div>'
    +'<label for="revertProject">پروژه</label><select id="revertProject">'+projOpts+'</select>'
    +'<label for="revertDate">تاریخ ثبت</label><select id="revertDate">'+dateOpts+'</select>'
    +'<div class="revert-count-box" id="revertCountBox">'+revertCountHtml()+'</div>'
    +'<div class="revert-error" id="revertError" role="alert" hidden></div>'
    +(st.armed&&n?'<div class="revert-ask" id="revertAsk"><b>مطمئن هستید؟</b> '+fmt(n)+' ستون از بخش مونتاژ پروژه «'+esc(projName)+'» حذف و به فهرست قطعات آماده منتقل می‌شود.</div>':'')
    +'<div class="row" style="margin-top:12px">'+(st.armed&&n
      ?'<button type="button" class="primary" id="btnConfirmRevert" data-revert="run">بله، منتقل کن</button><button type="button" class="fixed" data-revert="disarm">انصراف</button>'
      :'<button type="button" class="primary" id="btnConfirmRevert" data-revert="arm" '+(n?'':'disabled')+'>تأیید و انتقال</button><button type="button" class="fixed" data-revert="close">انصراف</button>')
    +'</div>';
  openModal(html,'revert-modal');
  bindRevertModal();
}
function revertShowError(msg){
  const e=document.getElementById('revertError');
  if(e){ e.textContent=msg; e.hidden=false; }
  toast(msg,'error');
}
function bindRevertModal(){
  const root=document.getElementById('modalRoot'); if(!root) return;
  root.querySelectorAll('[data-revert]').forEach(btn=>{
    btn.addEventListener('click',ev=>{ ev.preventDefault(); ev.stopPropagation(); onRevertButton(btn.getAttribute('data-revert')); });
  });
  const ps=document.getElementById('revertProject');
  if(ps) ps.addEventListener('change',()=>window.revertSetProject(ps.value));
  const ds=document.getElementById('revertDate');
  if(ds) ds.addEventListener('change',()=>window.revertSetDate(ds.value));
}
function onRevertButton(kind){
  const st=revertState;
  if(kind==='close'){ closeModal(); revertState=null; return; }
  if(!st||st.running) return;
  if(kind==='arm'){
    if(!revertCandidates().length){ revertShowError('ستونی برای انتقال وجود ندارد'); return; }
    st.armed=true; renderRevertModal(); return;
  }
  if(kind==='disarm'){ st.armed=false; renderRevertModal(); return; }
  if(kind==='run') window.confirmRevertMove();
}
window.openRevertModal=()=>{
  if(!isAdmin()){ toast('این کار فقط با دسترسی مدیر امکان‌پذیر است','error'); return; }
  let pid=filters&&filters.project;
  if(!pid||!S.columns.some(c=>c.project_id===pid&&c.status==='assembled')){
    const counts=S.projects.map(p=>[p.id,S.columns.filter(c=>c.project_id===p.id&&c.status==='assembled').length]).sort((a,b)=>b[1]-a[1]);
    pid=(counts[0]&&counts[0][1])?counts[0][0]:(S.projects[0]||{}).id;
  }
  if(!pid){ toast('پروژه‌ای وجود ندارد','error'); return; }
  revertState={project_id:pid,work_date:'',armed:false,running:false};
  renderRevertModal();
};
window.revertSetProject=v=>{ if(!revertState||revertState.running) return; revertState.project_id=v; revertState.work_date=''; revertState.armed=false; renderRevertModal(); };
window.revertSetDate=v=>{ if(!revertState||revertState.running) return; revertState.work_date=v||''; revertState.armed=false; renderRevertModal(); };
window.confirmRevertMove=async()=>{
  const st=revertState; if(!st||st.running) return;
  const n=revertCandidates().length;
  if(!n){ revertShowError('ستونی برای انتقال وجود ندارد'); return; }
  if(offlineMode||navigator.onLine===false){ revertShowError('برای انتقال باید به اینترنت وصل باشید؛ بعد از وصل شدن دوباره تلاش کنید.'); return; }
  st.running=true;
  const btn=document.getElementById('btnConfirmRevert');
  if(btn){ btn.disabled=true; btn.textContent='در حال انتقال...'; }
  document.querySelectorAll('#modalRoot [data-revert="disarm"]').forEach(b=>b.disabled=true);
  const payload={project_id:st.project_id,status:'assembled',...(st.work_date?{work_date:st.work_date}:{})};
  let res;
  try{
    const r=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID(),'x-box-app':'1'},body:JSON.stringify({type:'part.moveColumnsToParts',payload})},60000);
    let d=null; try{ d=await r.json(); }catch{}
    if(!r.ok||!d||d.ok===false){ throw new Error((d&&d.error)||('خطای سرور ('+r.status+')')); }
    res=d.result||{};
  }catch(err){
    st.running=false;
    const b2=document.getElementById('btnConfirmRevert');
    if(b2){ b2.disabled=false; b2.textContent='بله، منتقل کن'; }
    document.querySelectorAll('#modalRoot [data-revert="disarm"]').forEach(b=>b.disabled=false);
    revertShowError('انتقال انجام نشد: '+((err&&err.message)||'خطای ناشناخته'));
    return;
  }
  st.running=false;
  closeModal(); revertState=null;
  try{ await load(); }catch{}
  const moved=Number(res&&res.moved||0), saved=Number(res&&res.savedParts||0), skipped=Number(res&&res.skipped||0);
  if(!moved&&!saved){
    toast(skipped?'هیچ ستونی منتقل نشد؛ '+fmt(skipped)+' ستون (دارای عکس یا صورت‌وضعیت) جابه‌جا نمی‌شود':'هیچ ستون مونتاژی برای انتقال پیدا نشد','error');
    return;
  }
  toast(fmt(moved)+' ستون از مونتاژ برگردانده شد و '+fmt(saved)+' قطعه در فهرست آماده پروژه ذخیره شد'+(skipped?' • '+fmt(skipped)+' ستون (دارای عکس یا صورت‌وضعیت) جابه‌جا نشد':''),'success');
};
function showPartsSavedNotice(projectIds,saved){
  const pid=projectIds[0]||'';
  const root=getModalRoot();
  root.innerHTML='<div class="modal-backdrop" data-ui="click:closeModal" data-ui-bind="self"><div class="modal-sheet" role="dialog" aria-modal="true"><div class="sheet-handle no-print" aria-hidden="true"></div>'
    +'<h2 style="margin-top:0">'+svgIcon('checkCircle','ui-ic')+fmt(saved)+' قطعه در فهرست قطعات آماده ذخیره شد</h2>'
    +'<p class="muted" style="font-size:13.5px">هیچ ستونی در مونتاژ ثبت نشد. هر وقت تولید انجام شد، از همین فهرست قطعات را تیک بزنید و مرحله را انتخاب کنید.</p>'
    +'<div class="row"><button type="button" class="primary" data-ui="click:uiOpenPartsFor" data-ui-args="'+esc(JSON.stringify([pid]))+'">'+svgIcon('checkCircle','ui-ic')+'ثبت تولید از لیست قطعات آماده</button><button type="button" class="fixed" data-ui="click:closeModal">بعداً</button></div>'
    +'</div></div>';
  document.body.classList.add('modal-open');
}

function getFilteredImportRows(st){
  const q=normImportKey(st.search||'');
  return st.allRows.filter(r=>{
    if(!q) return true;
    return normImportKey(r.code).includes(q)
      ||normImportKey(r.partType).includes(q)
      ||normImportKey(r.descText).includes(q)
      ||normImportKey(r.projectName).includes(q);
  });
}
function updateImportSummaryUI(){
  const st=importPreviewState;
  if(!st) return;
  const selected=st.validRows.filter(r=>r.checked);
  const selCount=selected.length;
  const selWeight=selected.reduce((s,r)=>s+r.weight_kg,0);
  const selWeightTxt=fmt(Math.round(selWeight*10)/10);
  const pill=document.getElementById('importSelectedPill');
  if(pill) pill.textContent=fmt(selCount)+' انتخاب‌شده ('+selWeightTxt+' کیلوگرم)';
  const btnOk=document.getElementById('btnConfirmImport');
  if(btnOk&&!st.submitting){
    btnOk.disabled=selCount===0;
    btnOk.textContent=selCount>0?(((st.mode||'parts')==='parts')?('ذخیره '+fmt(selCount)+' قطعه در فهرست پروژه'):('تأیید و ثبت '+fmt(selCount)+' ستون انتخاب‌شده')):'ابتدا قطعه‌ها را تیک بزنید';
  }
  const visibleValid=getFilteredImportRows(st).filter(r=>r.kind==='valid');
  const allVisChecked=visibleValid.length>0&&visibleValid.every(r=>r.checked);
  const btnAll=document.getElementById('btnImportToggleAll');
  if(btnAll){
    btnAll.textContent=allVisChecked?'لغو انتخاب همه':('انتخاب همه ('+fmt(visibleValid.length)+')');
    btnAll.disabled=visibleValid.length===0;
  }
}
function renderImportChecklistHTML(st){
  const list=getFilteredImportRows(st);
  if(!list.length) return '<div class="muted" style="text-align:center;padding:18px 8px;font-size:13.5px">هیچ قطعه‌ای با این جستجو پیدا نشد</div>';
  return list.map(r=>{
    const isValid=r.kind==='valid';
    const cls=['import-item',isValid?(r.checked?'checked':''):'disabled',r.kind==='err'?'is-err':(r.kind==='dup'?'is-dup':'')].filter(Boolean).join(' ');
    const badge=r.kind==='valid'
      ?(r.isNewProject?'<span class="badge badge-delivered">پروژه جدید</span>':'')+(r.alreadyInCatalog?'<span class="badge badge-delivered">در فهرست هست — به‌روز می‌شود</span>':'')
      :(r.kind==='dup'?'<span class="badge badge-delivered">تکراری</span>':'<span class="badge badge-invoice-cancelled">خطا</span>');
    const subParts=[];
    if(r.projectName) subParts.push(esc(r.projectName));
    if(r.partType) subParts.push(esc(r.partType));
    if(r.descText) subParts.push(esc(r.descText));
    if(!isValid&&r.reason) subParts.push('<span style="color:var(--danger-text)">'+esc(r.reason)+'</span>');
    const qtyTag=r.qty>0?'<span class="import-qty">تعداد: '+fmt(r.qty)+'</span>':'';
    return '<label class="'+cls+'" data-uid="'+r.uid+'">'
      +'<input type="checkbox" class="import-check" '+(r.checked?'checked':'')+' '+(isValid?'':'disabled')+' data-ui="change:importToggleRow" data-ui-bind="checked" data-ui-args="'+esc(JSON.stringify([r.uid]))+'">'
      +'<div class="import-item-main">'
        +'<div class="import-item-top">'
          +'<span class="code" dir="ltr">'+esc(r.code||'—')+'</span>'
          +badge
          +'<span class="import-weight">'+(r.weight_kg>0?fmt(Math.round(r.weight_kg*10)/10)+' کیلو':'—')+'</span>'
          +qtyTag
        +'</div>'
        +(subParts.length?'<div class="import-item-sub">'+subParts.join(' • ')+'</div>':'')
      +'</div>'
    +'</label>';
  }).join('');
}
function openImportPreviewModal(st){
  importPreviewState=st;
  const sheetBar=st.sheets.length>1
    ?'<div class="import-sheet-bar"><label for="importSheetSel">برگه اکسل:</label><select id="importSheetSel" data-ui="change:importSwitchSheet" data-ui-bind="number">'
      +st.sheets.map((sh,i)=>'<option value="'+i+'" '+(i===st.sheetIndex?'selected':'')+'>'+esc(sh.name)+' ('+fmt(sh.rows.length)+' ردیف)</option>').join('')
      +'</select></div>'
    :'';
  const newProjNames=st.missingProjects||[];
  const newProjBanner=newProjNames.length
    ?'<div class="import-new-proj-box">'
      +'<div style="font-weight:700;margin-bottom:6px">'+svgIcon('sparkle','ui-ic')+'پروژه جدید '+newProjNames.map(n=>'«'+esc(n)+'»').join('، ')+' خودکار ساخته می‌شود</div>'
      +(isAdmin()
        ?'<div class="row" style="align-items:center;gap:8px"><label for="importNewProjPrice" style="margin:0;font-size:12.5px;white-space:nowrap">نرخ هر کیلوگرم (تومان):</label><input id="importNewProjPrice" inputmode="numeric" value="'+esc(st.newProjectPrice)+'" data-ui="input:uiImportPrice" data-ui-bind="value" style="margin:0;min-height:40px;font-size:14px"></div>'
        :'<div style="color:var(--danger-text);font-size:12.5px">توجه: ساخت پروژه جدید فقط با دسترسی مدیر امکان‌پذیر است.</div>')
      +'</div>'
    :'';
  const partsMode=(st.mode||'parts')==='parts';
  const modePills=st.legacyFull
    ?'<div class="import-mode-pills"><button type="button" class="'+(partsMode?'active':'')+'" data-ui="click:importSetMode" data-ui-args="[&quot;parts&quot;]">ذخیره در فهرست قطعات آماده (پیشنهادی)</button><button type="button" class="'+(!partsMode?'active':'')+'" data-ui="click:importSetMode" data-ui-args="[&quot;columns&quot;]">ثبت مستقیم در لیست ستون‌ها</button></div>'
    :'';
  const modeBadge=partsMode
    ?'<div class="import-mode-badge">'+svgIcon('pkg','ui-ic')+'ذخیره در فهرست قطعات آماده پروژه (بدون ثبت در مونتاژ)</div>'
    :'<div class="import-mode-badge warn">'+svgIcon('alert','ui-ic')+'ثبت مستقیم در لیست ستون‌ها — ردیف‌های تیک‌خورده به‌عنوان ستون ثبت می‌شوند</div>';
  const statusOpts=[['assembled','مونتاژ شد'],['delivered','تحویل شد'],['approved','تأیید شرکت']].map(([v,l])=>'<option value="'+v+'" '+(st.defaultStatus===v?'selected':'')+'>'+l+'</option>').join('');
  const defaultsBar=partsMode?'':'<div class="import-defaults-bar">'
    +'<div class="import-def-field"><label for="importDefDate">تاریخ ثبت</label><div class="date-field date-field-compact" style="margin:0"><input id="importDefDate" dir="ltr" value="'+esc(dateInputVal(st.defaultDate))+'" data-ui="both:uiImportDate" data-ui-bind="value">'+datePickBtn('date',false)+'</div></div>'
    +'<div class="import-def-field"><label for="importDefStatus">وضعیت اولیه</label><select id="importDefStatus" data-ui="change:uiImportStatus" data-ui-bind="value" style="margin:0;min-height:50px">'+statusOpts+'</select></div>'
    +'</div>';
  const pills='<div class="import-stats">'
    +'<span class="badge badge-approved" id="importSelectedPill">۰ انتخاب‌شده (۰ کیلوگرم)</span>'
    +'<span class="badge badge-assembled">'+fmt(st.validRows.length)+' قطعه معتبر</span>'
    +(st.dupRows.length?'<span class="badge badge-delivered">'+fmt(st.dupRows.length)+' تکراری</span>':'')
    +(st.errRows.length?'<span class="badge badge-invoice-cancelled">'+fmt(st.errRows.length)+' خطادار</span>':'')
    +'</div>';
  const toolbar='<div class="import-toolbar">'
    +'<input type="search" id="importSearchInp" value="'+esc(st.search||'')+'" placeholder="جستجوی کد، نوع یا شرح قطعه..." data-ui="input:importSetSearch" data-ui-bind="value" style="margin:0;min-height:44px">'
    +'<button type="button" class="fixed" id="btnImportToggleAll" data-ui="click:importToggleAllVisible" style="min-height:44px;white-space:nowrap">انتخاب همه</button>'
    +'</div>';
  const html='<div class="row" style="margin-bottom:6px;align-items:flex-start">'
      +'<div style="min-width:0;flex:1"><h2 style="margin:0">ورود لیست قطعات از فایل</h2><div class="muted" dir="ltr" style="font-size:12px;word-break:break-all">'+esc(st.fileName)+'</div></div>'
      +'<button type="button" class="fixed" id="btnCloseImportTop" data-ui="click:closeModal">بستن</button>'
    +'</div>'
    +sheetBar+modeBadge+modePills+newProjBanner+defaultsBar+pills+toolbar
    +'<div class="import-list-wrap" id="importChecklistWrap">'+renderImportChecklistHTML(st)+'</div>'
    +'<div class="import-modal-footer">'
      +'<div class="row">'
        +'<button type="button" class="primary" id="btnConfirmImport" data-ui="click:confirmBulkImport">تأیید و ثبت</button>'
        +'<button type="button" class="fixed" id="btnCancelImport" data-ui="click:closeModal">انصراف</button>'
      +'</div>'
      +'<div class="import-progress-wrap" id="importProgressWrap">'
        +'<div class="import-progress-text"><span id="importProgressLabel">در حال ثبت...</span><span id="importProgressPct">۰٪</span></div>'
        +'<div class="import-progress-track"><div class="import-progress-bar" id="importProgressBar"></div></div>'
      +'</div>'
    +'</div>';
  openModal(html,'import-preview-modal');
  updateImportSummaryUI();
}
window.importSwitchSheet=idx=>{
  const st=importPreviewState;
  if(!st||st.submitting||!st.sheets[idx]) return;
  const parsed=buildImportSheetState(st.sheets[idx].rows,st.defaultDate,st.defaultStatus,st.mode||'parts');
  openImportPreviewModal({...st,...parsed,sheetIndex:idx,search:''});
};
window.importSetMode=mode=>{
  const st=importPreviewState;
  if(!st||st.submitting||(st.mode||'parts')===mode) return;
  const parsed=buildImportSheetState(st.sheets[st.sheetIndex].rows,st.defaultDate,st.defaultStatus,mode);
  openImportPreviewModal({...st,...parsed,search:''});
};
window.importToggleRow=(uid,checked)=>{
  const st=importPreviewState;
  if(!st||st.submitting) return;
  const row=st.validRows.find(r=>r.uid===uid);
  if(!row) return;
  row.checked=!!checked;
  const el=document.querySelector('.import-item[data-uid="'+uid+'"]');
  if(el) el.classList.toggle('checked',row.checked);
  updateImportSummaryUI();
};
window.importToggleAllVisible=()=>{
  const st=importPreviewState;
  if(!st||st.submitting) return;
  const visibleValid=getFilteredImportRows(st).filter(r=>r.kind==='valid');
  if(!visibleValid.length) return;
  const nextState=!visibleValid.every(r=>r.checked);
  visibleValid.forEach(r=>{ r.checked=nextState; });
  const wrap=document.getElementById('importChecklistWrap');
  if(wrap) wrap.innerHTML=renderImportChecklistHTML(st);
  updateImportSummaryUI();
};
window.importSetSearch=val=>{
  const st=importPreviewState;
  if(!st) return;
  st.search=val||'';
  const wrap=document.getElementById('importChecklistWrap');
  if(wrap) wrap.innerHTML=renderImportChecklistHTML(st);
  updateImportSummaryUI();
};
async function confirmPartsListSave(st,selectedRows){
  if(offlineMode||navigator.onLine===false){ toast('ذخیره فهرست قطعات نیاز به اینترنت دارد','error'); return; }
  const neededNewProjects=[]; const seenNew=new Set();
  selectedRows.forEach(r=>{ if(r.isNewProject){ const k=normImportKey(r.projectName); if(!seenNew.has(k)){ seenNew.add(k); neededNewProjects.push(r.projectName); } } });
  const newProjPrice=num(st.newProjectPrice);
  if(neededNewProjects.length){
    if(!isAdmin()){ toast('ساخت پروژه جدید نیاز به دسترسی مدیر دارد','error'); return; }
    if(!(newProjPrice>0)){ toast('نرخ هر کیلوگرم پروژه جدید باید عدد مثبت باشد','error'); return; }
  }
  st.submitting=true;
  const btnOk=document.getElementById('btnConfirmImport');
  const btnCancel=document.getElementById('btnCancelImport');
  const btnTop=document.getElementById('btnCloseImportTop');
  const pWrap=document.getElementById('importProgressWrap');
  const pBar=document.getElementById('importProgressBar');
  const pLbl=document.getElementById('importProgressLabel');
  const pPct=document.getElementById('importProgressPct');
  [btnOk,btnCancel,btnTop].forEach(b=>{ if(b) b.disabled=true; });
  if(pWrap) pWrap.classList.add('show');
  const createdProjectsMap={}; const createdProjectNames=[];
  let saved=0; const touched=new Set();
  try{
    for(const projName of neededNewProjects){
      if(pLbl) pLbl.textContent='در حال ساخت پروژه «'+projName+'»...';
      const resp=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID(),'x-box-app':'1'},body:JSON.stringify({type:'project.create',payload:{name:projName,price:newProjPrice}})},30000);
      let d={}; try{d=await resp.json();}catch{}
      const newId=d?.result?.id||d?.id;
      if(!resp.ok||!newId){
        if(resp.status===401||d.code==='PASSWORD_CHANGE_REQUIRED'){ closeModal(); importPreviewState=null; await load(); return; }
        throw new Error(d.error||'ساخت پروژه «'+projName+'» ناموفق بود');
      }
      createdProjectsMap[normImportKey(projName)]=newId;
      createdProjectNames.push(projName);
    }
    const groups=new Map();
    for(const item of selectedRows){
      const project_id=item.isNewProject?createdProjectsMap[normImportKey(item.projectName)]:item.project_id;
      if(!project_id) continue;
      if(!groups.has(project_id)) groups.set(project_id,[]);
      groups.get(project_id).push({code:item.code,part_type:item.partType||'',unit_weight_kg:item.weight_kg,total_qty:item.qty>0?item.qty:1,description:item.descText||''});
    }
    const total=selectedRows.length; let done=0;
    for(const [project_id,parts] of groups){
      for(let i=0;i<parts.length;i+=500){
        const chunk=parts.slice(i,i+500);
        if(pLbl) pLbl.textContent='در حال ذخیره در فهرست قطعات آماده...';
        const resp=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':crypto.randomUUID(),'x-box-app':'1'},body:JSON.stringify({type:'part.bulkUpsert',payload:{project_id,parts:chunk}})},60000);
        let d={}; try{d=await resp.json();}catch{}
        if(!resp.ok){
          if(resp.status===401||d.code==='PASSWORD_CHANGE_REQUIRED'){ closeModal(); importPreviewState=null; await load(); return; }
          throw new Error(d.error||'ذخیره فهرست قطعات ناموفق بود');
        }
        saved+=Number(d?.result?.saved??chunk.length);
        touched.add(project_id);
        done+=chunk.length;
        const pct=Math.round(done/total*100);
        if(pBar) pBar.style.width=pct+'%';
        if(pPct) pPct.textContent=fmt(pct)+'٪';
      }
    }
    closeModal();
    importPreviewState=null;
    await load();
    const ids=[...touched];
    if(ids[0]){ try{ safeSetStorage('lastColumn',JSON.stringify({...JSON.parse(localStorage.getItem('lastColumn')||'{}'),project_id:ids[0]})); }catch{} }
    if(createdProjectNames.length) toast('پروژه '+createdProjectNames.map(n=>'«'+n+'»').join('، ')+' ساخته شد','success');
    showPartsSavedNotice(ids,saved);
  }catch(e){
    toast('خطا در ذخیره فهرست قطعات: '+(e?.message||'خطای نامشخص'),'error');
    [btnOk,btnCancel,btnTop].forEach(b=>{ if(b) b.disabled=false; });
    st.submitting=false;
  }
}
window.confirmBulkImport=async()=>{
  const st=importPreviewState;
  if(!st||st.submitting) return;
  const selectedRows=st.validRows.filter(r=>r.checked);
  if(!selectedRows.length){ toast('هیچ قطعه‌ای انتخاب نشده است','error'); return; }
  if((st.mode||'parts')==='parts') return confirmPartsListSave(st,selectedRows);
  const defDateParsed=parseImportDateStrict(st.defaultDate);
  const needsDefDate=selectedRows.some(r=>!r.hasOwnDate);
  if(needsDefDate&&(!defDateParsed.ok||defDateParsed.isEmpty)){
    toast('لطفاً تاریخ ثبت معتبر شمسی وارد کنید','error');
    return;
  }
  const neededNewProjects=[];
  const seenNew=new Set();
  selectedRows.forEach(r=>{
    if(r.isNewProject){
      const k=normImportKey(r.projectName);
      if(!seenNew.has(k)){ seenNew.add(k); neededNewProjects.push(r.projectName); }
    }
  });
  let newProjPrice=num(st.newProjectPrice);
  if(neededNewProjects.length){
    if(!isAdmin()){ toast('ساخت پروژه جدید نیاز به دسترسی مدیر دارد','error'); return; }
    if(!(newProjPrice>0)){ toast('نرخ هر کیلوگرم پروژه جدید باید عدد مثبت باشد','error'); return; }
  }
  st.submitting=true;
  const btnOk=document.getElementById('btnConfirmImport');
  const btnCancel=document.getElementById('btnCancelImport');
  const btnTop=document.getElementById('btnCloseImportTop');
  const pWrap=document.getElementById('importProgressWrap');
  const pBar=document.getElementById('importProgressBar');
  const pLbl=document.getElementById('importProgressLabel');
  const pPct=document.getElementById('importProgressPct');
  if(btnOk) btnOk.disabled=true;
  if(btnCancel) btnCancel.disabled=true;
  if(btnTop) btnTop.disabled=true;
  if(pWrap) pWrap.classList.add('show');
  const createdProjectsMap={};
  const createdProjectNames=[];
  let imported=0, queued=0, failed=0;
  try{
    for(const projName of neededNewProjects){
      if(pLbl) pLbl.textContent='در حال ساخت پروژه «'+projName+'»...';
      const pKey=crypto.randomUUID();
      const resp=await fetchTimeout('/api/action',{
        method:'POST',
        headers:{'content-type':'application/json','idempotency-key':pKey,'x-box-app':'1'},
        body:JSON.stringify({type:'project.create',payload:{name:projName,price:newProjPrice}})
      },30000);
      let d={}; try{d=await resp.json();}catch{}
      const legacyNewId=d?.result?.id||d?.id;
      if(!resp.ok||!legacyNewId){
        if(resp.status===401||d.code==='PASSWORD_CHANGE_REQUIRED'){ closeModal(); importPreviewState=null; await load(); return; }
        throw new Error(d.error||'ساخت پروژه «'+projName+'» ناموفق بود');
      }
      createdProjectsMap[normImportKey(projName)]=legacyNewId;
      createdProjectNames.push(projName);
    }
    const total=selectedRows.length;
    for(let i=0;i<total;i++){
      const item=selectedRows[i];
      const project_id=item.isNewProject?createdProjectsMap[normImportKey(item.projectName)]:item.project_id;
      const payload={
        project_id,
        phase_id:item.phase_id||null,
        priority_id:item.priority_id||null,
        code:item.code,
        weight_kg:item.weight_kg,
        work_date:item.hasOwnDate?item.work_date:defDateParsed.value,
        status:item.hasOwnStatus?item.status:(st.defaultStatus||'assembled'),
        note:item.combinedNote||''
      };
      const key=crypto.randomUUID();
      if(offlineMode||navigator.onLine===false){
        const localId=newLocalId();
        if(await queueOfflineItem('column.create',payload,key,localId)){ applyOptimistic('column.create',payload,localId); queued++; }
        else failed++;
      }else{
        try{
          const resp=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key,'x-box-app':'1'},body:JSON.stringify({type:'column.create',payload})},30000);
          let d={}; try{d=await resp.json();}catch{}
          if(resp.ok){ imported++; }
          else{
            if(resp.status===401||d.code==='PASSWORD_CHANGE_REQUIRED'){ closeModal(); importPreviewState=null; await load(); return; }
            failed++;
          }
        }catch(_){
          const localId=newLocalId();
          if(await queueOfflineItem('column.create',payload,key,localId)){ applyOptimistic('column.create',payload,localId); offlineMode=true; queued++; }
          else failed++;
        }
      }
      const done=i+1;
      const pct=Math.round((done/total)*100);
      if(pBar) pBar.style.width=pct+'%';
      if(pLbl) pLbl.textContent='در حال ثبت '+fmt(done)+' از '+fmt(total)+'...';
      if(pPct) pPct.textContent=fmt(pct)+'٪';
    }
    closeModal();
    importPreviewState=null;
    if(imported>0||createdProjectNames.length>0) await load();
    else if(queued>0) render();
    const parts=[];
    if(createdProjectNames.length>0) parts.push('پروژه '+createdProjectNames.map(n=>'«'+n+'»').join('، ')+' ساخته شد');
    if(imported>0) parts.push(fmt(imported)+' ستون ثبت شد');
    if(queued>0) parts.push(fmt(queued)+' ستون در صف آفلاین ذخیره شد');
    if(failed>0) parts.push(fmt(failed)+' ردیف خطا داشت');
    toast(parts.join(' • ')||'هیچ ستون جدیدی ثبت نشد',(imported>0||queued>0)?'success':'error');
  }catch(e){
    toast('خطا در ثبت گروهی: '+(e?.message||'خطای نامشخص'),'error');
    if(btnOk) btnOk.disabled=false;
    if(btnCancel) btnCancel.disabled=false;
    if(btnTop) btnTop.disabled=false;
    st.submitting=false;
  }
};
async function handleImportFile(input){
  const file=input?.files?.[0];
  if(!file) return;
  try{
    if(!canEdit()){ toast('شما مجوز ثبت ستون ندارید','error'); return; }
    const name=(file.name||'').toLowerCase();
    if(name.endsWith('.xls')&&!name.endsWith('.xlsx')){
      toast('فرمت قدیمی .xls پشتیبانی نمی‌شود؛ لطفاً فایل را با فرمت .xlsx یا .csv ذخیره و دوباره انتخاب کنید','error');
      return;
    }
    toast('در حال خواندن و بررسی فایل...','info');
    let workbook;
    if(name.endsWith('.xlsx')){
      workbook=await parseXlsxWorkbook(await file.arrayBuffer());
    }else{
      const rows=parseDelimitedText(await file.text());
      workbook={sheets:[{name:file.name||'CSV',rows}],selectedIndex:0};
    }
    const activeSheet=workbook.sheets[workbook.selectedIndex];
    if(!activeSheet||!activeSheet.rows.length){ toast('فایل خالی است','error'); return; }
    const defaultDate=todayJalali();
    const defaultStatus='assembled';
    const parsed=buildImportSheetState(activeSheet.rows,defaultDate,defaultStatus,'parts');
    if(!parsed.allRows.length){ toast('ردیف داده‌ای برای ورود در فایل پیدا نشد','error'); return; }
    const lastPrice=S.projects.length?S.projects[S.projects.length-1].price_per_kg:10000;
    openImportPreviewModal({
      fileName:file.name||'file',
      sheets:workbook.sheets,
      sheetIndex:workbook.selectedIndex,
      defaultDate,
      defaultStatus,
      newProjectPrice:String(lastPrice||10000),
      search:'',
      submitting:false,
      ...parsed
    });
  }catch(e){
    toast('ورود فایل ناموفق بود: '+(e?.message||'خطای نامشخص'),'error');
  }finally{
    if(input) input.value='';
  }
}
window.triggerImportFile=()=>{
  if(!canEdit()){ toast('شما مجوز ثبت ستون ندارید','error'); return; }
  let inp=document.getElementById('importFileInput');
  if(!inp){
    inp=document.createElement('input');
    inp.type='file';
    inp.id='importFileInput';
    inp.accept='.csv,.txt,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    inp.style.display='none';
    inp.onchange=()=>handleImportFile(inp);
    document.body.appendChild(inp);
  }
  inp.value='';
  inp.click();
};
window.jumpRegisterForDate=d=>{quickRegisterDate=d;closeModal();go('register');};
window.dayDetail=d=>{
  const parts=String(d||'').split('-').map(Number);
  const wd=parts.length===3?JALALI_WEEKDAYS_FULL[jalaliWeekday(parts[0],parts[1],parts[2])]:'';
  const cols=S.columns.filter(x=>x.work_date===d);
  const ex=S.expenses.filter(x=>x.exp_date===d);
  const at=S.attendance.filter(x=>x.att_date===d);
  const nt=S.notes.filter(x=>x.note_date===d);
  const s=sums(cols);
  const attLabels={present:'حاضر',absent:'غایب',half:'نیم‌روز'};
  const html=`
    <div class="row no-print" style="margin-bottom:10px">
      <div><h2 style="margin:0">${esc(wd)} ${dateHtml(d)}</h2>
      <div class="muted">${fmt(cols.length)} ستون • ${kg(s.grams)} کیلو • ${fmt(s.amount)} تومان</div></div>
      <button class="fixed" data-ui="click:closeModal">بستن</button>
    </div>
    <div class="day-section">
      <h3>ستون‌های ثبت‌شده (${fmt(cols.length)})</h3>
      ${cols.length?cols.map(c=>`<div class="recent-row"><div><span class="code">${esc(c.code)}</span> ${statusBadge(c.status)}<br><span class="muted">${esc(projectName(c.project_id))} • ${kg(c.weight_grams)} کیلو</span></div><b>${fmt(c.amount)} تومان</b></div>`).join(''):'<p class="muted">ستونی در این روز ثبت نشده است.</p>'}
    </div>
    <div class="day-section">
      <h3>حضور و غیاب (${fmt(at.length)})</h3>
      ${at.length?at.map(a=>`<div class="recent-row"><span>${esc(partnerName(a.partner_slot))}</span><span><b>${esc(a.note==='__day_off__'?'تعطیل':(attLabels[a.status]||a.status))}</b> ${a.note?'• '+esc(a.note):''}</span></div>`).join(''):'<p class="muted">موردی ثبت نشده است.</p>'}
    </div>
    <div class="day-section">
      <h3>هزینه‌ها (${fmt(ex.length)})</h3>
      ${ex.length?ex.map(e=>`<div class="recent-row"><div><b>${esc(e.description)}${pendingBadge(e)}</b><br><span class="muted">${esc(payerLabel(e.payer))}</span></div><b>${fmt(e.amount)} تومان</b></div>`).join(''):'<p class="muted">هزینه‌ای در این روز ثبت نشده است.</p>'}
    </div>
    <div class="day-section">
      <h3>یادداشت‌ها (${fmt(nt.length)})</h3>
      ${nt.length?nt.map(n=>`<div class="ticket-card">${esc(n.body)}</div>`).join(''):'<p class="muted">یادداشتی برای این روز ثبت نشده است.</p>'}
    </div>
    <div class="row no-print" style="margin-top:14px">
      ${canEdit()?`<button class="primary" data-ui="click:jumpRegisterForDate" data-ui-args="${esc(JSON.stringify([d]))}">ثبت ستون برای این روز</button>`:''}
      <button data-ui="click:uiCloseAndGo" data-ui-args="[&quot;notes&quot;]">یادداشت‌ها</button>
      <button data-ui="click:uiCloseAndGo" data-ui-args="[&quot;attendance&quot;]">حضور و غیاب</button>
    </div>`;
  openModal(html);
};
function calendarPage(){
  const norm=normalizeYM(calMonth)||thisMonth();
  calMonth=norm;
  const [y,m]=norm.split('-').map(Number);
  const days=jalaliMonthLength(y,m);
  const offset=jalaliWeekday(y,m,1);
  const today=todayJalali();
  const monthLabel=(JALALI_MONTHS[m-1]||'')+' '+faNum(y);
  const blanks=Array.from({length:offset},()=>'<div class="day day-empty" aria-hidden="true"></div>').join('');
  const cells=Array.from({length:days},(_,i)=>{
    const dayNum=i+1;
    const d=norm+'-'+String(dayNum).padStart(2,'0');
    const wd=(offset+i)%7;
    const c=S.columns.filter(x=>x.work_date===d);
    const ex=S.expenses.filter(x=>x.exp_date===d);
    const holiday=S.attendance.some(x=>x.att_date===d&&x.note==='__day_off__'); const at=S.attendance.filter(x=>x.att_date===d&&x.status!=='present'&&x.note!=='__day_off__');
    const nt=S.notes.filter(x=>x.note_date===d);
    const isToday=d===today;
    const cls=['day',isToday?'today':'',holiday?'holiday':'',wd===6?'friday':'',(c.length||ex.length||at.length||nt.length)?'has-activity':''].filter(Boolean).join(' ');
    const badges=[
      holiday?'<span class="cal-pill cal-holiday">تعطیل</span>':'',
      c.length?`<span class="cal-pill cal-col">${fmt(c.length)} ستون</span>`:'',
      at.length?`<span class="cal-pill cal-att">${fmt(at.length)} غ/ن</span>`:'',
      ex.length?`<span class="cal-pill cal-exp">${fmt(ex.length)} هز</span>`:'',
      nt.length?`<span class="cal-pill cal-note">${fmt(nt.length)} یاد</span>`:''
    ].filter(Boolean).join('');
    return `<button class="${cls}" data-ui="click:dayDetail" data-ui-args="${esc(JSON.stringify([d]))}"><div class="day-num">${fmt(dayNum)}</div><div class="day-badges">${badges}</div></button>`;
  }).join('');
  return header('تقویم شمسی',monthLabel)+`<main><div class="card">${monthNav(calMonth,'shiftCal')}
  <div class="row" style="margin:12px 0 8px"><h2 style="margin:0">${esc(monthLabel)} <span class="muted" style="font-size:15px">(${dateHtml(norm)})</span></h2>
  <button class="fixed no-print" data-ui="click:uiCalThisMonth">امروز</button></div>
  <div class="calendar-weekdays">${JALALI_WEEKDAYS_SHORT.map((w,idx)=>`<div class="cal-wd ${idx===6?'friday':''}">${w}</div>`).join('')}</div>
  <div class="calendar">${blanks}${cells}</div>
  <div class="muted" style="margin-top:10px;font-size:13px">روی هر روز بزنید تا جزئیات ستون‌ها، حضور و غیاب، هزینه‌ها و یادداشت‌های آن روز نمایش داده شود.</div>
  </div></main>`;
}
function filteredExpenses(){
  const q=normalizeCode(expFilters.q||'');
  const fm=faDigits(expFilters.month||'').trim().replace(/\//g,'-');
  return S.expenses.filter(e=>
    (!q||normalizeCode(e.description).includes(q)||normalizeCode(e.note||'').includes(q))&&
    (!fm||e.exp_month===fm)&&
    (!expFilters.payer||e.payer===expFilters.payer)&&
    (!expFilters.project||(expFilters.project==='__none__'?!e.project_id:e.project_id===expFilters.project))
  );
}
window.editExpense=id=>{editingExpenseId=id;render();try{window.scrollTo({top:0,left:0,behavior:'instant'});}catch{window.scrollTo(0,0);}};
window.cancelEditExpense=()=>{editingExpenseId=null;render();};
window.clearExpFilters=()=>{expFilters={q:'',month:'',payer:'',project:''};render();};
function renderExpensesList(){
  const fullList=filteredExpenses();
  const expLim=(window.__pvExpenseLimit||30);
  const list=fullList.slice(0,expLim);
  const hasFilter=!!(expFilters.q||expFilters.month||expFilters.payer||expFilters.project);
  const filtTotal=fullList.reduce((s,e)=>s+e.amount,0);
  const summary=hasFilter?`<div class="muted" style="margin:0 4px 10px">نتیجه فیلتر: ${fmt(fullList.length)} هزینه • <b>${fmt(filtTotal)} تومان</b></div>`:'';
  const moreBtn=(fullList.length>list.length)?`<div class="pv-load-more-wrap"><button type="button" class="pv-load-more-btn" data-pv-more="expenses">نمایش بیشتر (${fmt(fullList.length-list.length)} مورد باقی‌مانده)</button></div>`:'';
  return summary+(list.map(e=>`<div class="card"><div class="row"><b>${esc(e.description)}${pendingBadge(e)}</b><b class="fixed">${fmt(e.amount)} تومان</b></div>
    <p>${dateHtml(e.exp_date)} • ${esc(payerLabel(e.payer))}${e.project_id?' • '+esc(projectName(e.project_id)):''}${e.note?'<br><span class="muted">'+esc(e.note)+'</span>':''}</p>
    ${(canEdit()||isAdmin())?`<div class="row no-print">${canEdit()?`<button data-ui="click:editExpense" data-ui-args="${esc(JSON.stringify([e.id]))}">ویرایش</button>`:''}
    ${isAdmin()?`<button class="danger fixed" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['expense.delete', e.id, 'هزینه حذف شود؟']))}">حذف</button>`:''}</div>`:''}
  </div>`).join('')||(hasFilter?emptyState('',{icon:'search',title:'هزینه‌ای با این فیلترها پیدا نشد',actionLabel:'پاک کردن فیلترها',actionFn:'clearExpFilters()'}):emptyState('هنوز هزینه‌ای ثبت نشده است.')))+moreBtn;
}
window.updateExpensesList=()=>{const el=$('#expensesList');if(el)el.innerHTML=renderExpensesList();};
function expensesPage(){
  const tm=thisMonth(), allExp=S.expenses;
  const edit=editingExpenseId?allExp.find(x=>x.id===editingExpenseId):null;
  if(editingExpenseId&&!edit) editingExpenseId=null;
  return header('هزینه‌ها','فقط ثبت و گزارش؛ سهم‌ها را تغییر نمی‌دهد')+`<main>
  ${canEdit()?`<form class="card" data-action="${edit?'expense.update':'expense.create'}">
    <h2>${edit?'ویرایش هزینه':'ثبت هزینه جدید'}</h2>
    ${edit?`<input type="hidden" name="id" value="${edit.id}">`:''}
    <input name="description" placeholder="شرح، مثلاً دستمزد کارگر" required value="${esc(edit?.description||'')}">
    <input name="amount" inputmode="numeric" placeholder="مبلغ تومان" required value="${edit?edit.amount:''}">
    <div class="date-field"><input name="exp_date" dir="ltr" value="${esc(dateInputVal(edit?edit.exp_date:todayJalali()))}">${datePickBtn('date',false)}</div>
    <select name="payer">${[['shared','مشترک'],['company','شرکت'],...[1,2,3].map(i=>['partner'+i,partnerName(i)])].map(([v,l])=>`<option value="${v}" ${(edit?.payer||'shared')===v?'selected':''}>${esc(l)}</option>`).join('')}</select>
    <select name="project_id"><option value="">بدون پروژه</option>${options(S.projects,edit?.project_id||'')}</select>
    <input name="note" placeholder="توضیح اختیاری" value="${esc(edit?.note||'')}">
    <div class="row"><button class="primary">${edit?'ذخیره ویرایش':'ثبت هزینه'}</button>${edit?`<button type="button" class="fixed" data-ui="click:cancelEditExpense">انصراف</button>`:''}</div>
  </form>`:''}
  <div class="card">این ماه: <b>${fmt(allExp.filter(e=>e.exp_month===tm).reduce((s,e)=>s+e.amount,0))} تومان</b> • کل: <b>${fmt(allExp.reduce((s,e)=>s+e.amount,0))} تومان</b></div>
  <div class="card no-print">
    <input value="${esc(expFilters.q)}" data-ui="input:uiExpQ" data-ui-bind="value" placeholder="جستجو در شرح یا توضیح هزینه">
    <div class="row">
      <div class="date-field date-field-compact"><input dir="ltr" placeholder="۱۴۰۵-۰۹" value="${esc(dateInputVal(expFilters.month))}" data-ui="change:uiExpMonth" data-ui-bind="el">${datePickBtn('month',true)}</div>
      <select data-ui="change:uiExpPayer" data-ui-bind="value"><option value="">همه پرداخت‌کننده‌ها</option><option value="shared" ${expFilters.payer==='shared'?'selected':''}>مشترک</option><option value="company" ${expFilters.payer==='company'?'selected':''}>شرکت</option>${[1,2,3].map(i=>`<option value="partner${i}" ${expFilters.payer==='partner'+i?'selected':''}>${esc(partnerName(i))}</option>`).join('')}</select>
      <select data-ui="change:uiExpProject" data-ui-bind="value"><option value="">همه پروژه‌ها</option><option value="__none__" ${expFilters.project==='__none__'?'selected':''}>بدون پروژه</option>${options(S.projects,expFilters.project)}</select>
    </div>
  </div>
  <div id="expensesList">${renderExpensesList()}</div>
  </main>`;
}
function attendanceMonthKey(){
  return normalizeYM(attFilters.month)||attDayDate.slice(0,7);
}
function attendanceSummary(month){
  return [1,2,3].map(slot=>{
    const rows=S.attendance.filter(a=>a.att_month===month&&Number(a.partner_slot)===slot);
    const abs=rows.filter(a=>a.status==='absent'&&a.note!=='__day_off__').length;
    const presDates=rows.filter(a=>a.status==='present').map(a=>a.att_date).sort().reverse();
    return {slot,name:partnerName(slot),abs,present:rows.filter(a=>a.status==='present').length,last:presDates[0]||null};
  });
}
function renderAttendanceSummary(month){
  const rows=attendanceSummary(month);
  return `<div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><h3 style="margin:0">چند روز نیامده‌اند؟</h3><span class="muted">ماه ${faNum(month)}</span></div>
  <div style="overflow-x:auto"><table class="compact-table" style="width:100%"><thead><tr><th>نام</th><th class="num">روزهای غیبت</th><th>آخرین حضور در ماه</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.name)}</b></td><td class="num"><b style="${r.abs?'color:var(--danger-text,#c62828)':''}">${fmt(r.abs)} روز</b></td><td>${r.last?dateHtml(r.last):'<span class="muted">ثبت نشده</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
}
window.updateAttendanceList=()=>{ if(page==='attendance') render(); };
function attendancePage(){
  const day=(/^\d{4}-\d{2}-\d{2}$/.test(attDayDate)?attDayDate:todayJalali());
  attDayDate=day;
  const month=attendanceMonthKey();
  const labels={present:'حاضر',absent:'غایب',half:'نیم‌روز'};
  return header('حضور و غیاب','فقط ثبت حاضر یا غایب برای حسن، امین و اکبر')+`<main>
  <div class="card no-print"><label style="display:block;margin-bottom:6px;font-weight:700">تاریخ ثبت حضور و غیاب</label><div class="date-field"><input dir="ltr" value="${dateInputVal(day)}" data-ui="change:uiAttDayDate" data-ui-bind="el">${datePickBtn('date',false)}</div></div>
  <div class="card"><h3 style="margin-top:0">وضعیت هر نفر در این روز</h3>
    ${[1,2,3].map(slot=>{const a=S.attendance.find(x=>x.att_date===day&&Number(x.partner_slot)===slot);const st=a?.status||'';return `<div class="row" style="justify-content:space-between;align-items:center;padding:11px 0;border-bottom:1px solid var(--border,rgba(128,128,128,.2))"><div><b style="font-size:16px">${esc(partnerName(slot))}</b><div class="muted" style="font-size:13px">${a?.note==='__day_off__'?'تعطیل':(st?labels[st]||st:'هنوز ثبت نشده')}</div></div>${canEdit()?`<div style="display:flex;gap:7px"><button type="button" class="${st==='present'&&a?.note!=='__day_off__'?'primary':''}" style="min-height:42px" data-ui="click:uiAttQuickSet" data-ui-args="${esc(JSON.stringify([slot,'present']))}">حاضر</button><button type="button" class="${st==='absent'&&a?.note!=='__day_off__'?'danger':''}" style="min-height:42px" data-ui="click:uiAttQuickSet" data-ui-args="${esc(JSON.stringify([slot,'absent']))}">غایب</button></div>`:''}</div>`}).join('')}
  </div>
  ${canEdit()?`<div class="card no-print"><div class="row" style="justify-content:space-between;align-items:center"><div><b>روز تعطیل</b><div class="muted" style="font-size:13px">برای روزی که هر سه نفر نمی‌آیند؛ در شمارش غیبت حساب نمی‌شود</div></div><button type="button" class="fixed" data-ui="click:uiAttHoliday">ثبت تعطیل</button></div></div>`:''}
  <div class="card no-print"><label style="display:block;margin-bottom:6px;font-weight:700">ماه گزارش غیبت‌ها</label><div class="date-field date-field-compact"><input dir="ltr" placeholder="۱۴۰۵-۰۹" value="${dateInputVal(month)}" data-ui="change:uiAttMonth" data-ui-bind="el">${datePickBtn('month',true)}</div></div>
  <div id="attendanceSummary">${renderAttendanceSummary(month)}</div>
  </main>`;
}
function notesPage(){
  return header('یادداشت روزانه')+`<main>
  ${canEdit()?`<form class="card" data-action="note.create"><div class="date-field"><input name="note_date" dir="ltr" value="${dateInputVal(todayJalali())}">${datePickBtn('date',false)}</div><textarea name="body" placeholder="یادداشت کارگاه" required></textarea><button class="primary">ثبت یادداشت</button></form>`:''}
  ${S.notes.map(n=>`<div class="card"><b>${dateHtml(n.note_date)}</b>${pendingBadge(n)}<p>${esc(n.body)}</p>${isAdmin()?`<button class="danger" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['note.delete', n.id, 'یادداشت حذف شود؟']))}">حذف</button>`:''}</div>`).join('')||emptyState('هنوز یادداشتی ثبت نشده است.')}
  </main>`;
}
const INVOICE_STATUS_LABELS={draft:'پیش‌نویس',sent:'ارسال‌شده',approved:'تأییدشده',paid:'پرداخت‌شده',cancelled:'لغوشده'};
function invoiceBalance(inv){
  const linkedPays=(S.payments||[]).filter(p=>p.invoice_id===inv.id);
  const paidTotal=linkedPays.reduce((s,p)=>s+Number(p.amount||0),0);
  const isCancelled=inv.status==='cancelled';
  const totalAmount=Number(inv.total_amount||0);
  const remain=isCancelled?0:(totalAmount-paidTotal);
  return {linkedPays,paidTotal,totalAmount,remain,isCancelled};
}
function renderOfficialStatementHtml(opts){
  const { titleSub, docNo, periodYm, projectLabel, statusBadgeHtml, sentDate, cols, totalCount, totalGrams, totalAmount, paidTotal, remain, linkedPays, expensesTotal, extraNote, isCancelled } = opts;
  const kpiBoxes = [
    `<div class="inv-kpi-box"><div class="inv-kpi-label">تعداد ستون‌ها</div><div class="inv-kpi-val">${fmt(totalCount)} ستون</div></div>`,
    `<div class="inv-kpi-box"><div class="inv-kpi-label">جمع وزن</div><div class="inv-kpi-val">${kg(totalGrams)} کیلوگرم</div></div>`,
    `<div class="inv-kpi-box accent"><div class="inv-kpi-label">${isCancelled?'مبلغ ثبت‌شده (لغوشده)':'مبلغ ناخالص'}</div><div class="inv-kpi-val">${fmt(totalAmount)} تومان</div></div>`,
    (typeof remain === 'number'
      ? `<div class="inv-kpi-box"><div class="inv-kpi-label">مانده قابل پرداخت</div><div class="inv-kpi-val">${isCancelled?'۰ تومان (لغوشده)':moneyHtml(remain)}</div></div>`
      : `<div class="inv-kpi-box"><div class="inv-kpi-label">هزینه‌های ماه</div><div class="inv-kpi-val">${fmt(expensesTotal||0)} تومان</div></div>`)
  ].join('');
  return `
    <div class="invoice-print-sheet">
      <div class="inv-header">
        <div class="inv-brand-wrap">
          ${brandEmblemSvg()}
          <div>
            <div class="inv-brand">رصین سازه</div>
            <div class="inv-sub">${esc(titleSub||'صورت‌وضعیت رسمی اجرای ستون‌ها')}</div>
          </div>
        </div>
        <div class="inv-meta">
          <div>شماره سند: ${dateHtml(docNo)}</div>
          <div>دوره / ماه: ${dateHtml(periodYm)}</div>
          <div>تاریخ تنظیم: ${dateHtml(todayJalali())}</div>
          ${sentDate?`<div>تاریخ ارسال: ${dateHtml(sentDate)}</div>`:''}
          <div>پروژه: <b>${esc(projectLabel)}</b></div>
          ${statusBadgeHtml?`<div>وضعیت: ${statusBadgeHtml}</div>`:''}
        </div>
      </div>
      ${isCancelled?'<div class="inv-cancelled-banner" role="alert">این صورت‌وضعیت لغو شده و فاقد اعتبار پرداخت است (مانده قابل پرداخت: ۰ تومان).</div>':''}
      <div class="inv-kpi-grid">${kpiBoxes}</div>
      <div class="inv-table-wrap">
        <table class="inv-table">
          <thead><tr>
            <th style="width:6%">ردیف</th>
            <th style="width:17%">کد ستون</th>
            <th style="width:24%">پروژه / فاز</th>
            <th style="width:13%">تاریخ</th>
            <th style="width:13%">وزن (کیلو)</th>
            <th style="width:12%">فی (تومان)</th>
            <th style="width:15%">مبلغ کل (تومان)</th>
          </tr></thead>
          <tbody>
            ${cols.length?cols.map((c,idx)=>`<tr>
              <td>${fmt(idx+1)}</td>
              <td><span class="code">${esc(c.code)}</span></td>
              <td>${esc(projectName(c.project_id))}${c.phase_id?' — '+esc(phaseName(c.phase_id)):''}</td>
              <td dir="ltr">${dateHtml(c.work_date)}</td>
              <td>${kg(c.weight_grams)}</td>
              <td>${fmt(c.price_per_kg)}</td>
              <td><b>${fmt(c.amount)}</b></td>
            </tr>`).join(''):'<tr><td colspan="7" class="muted" style="text-align:center">ستونی در این صورت‌وضعیت ثبت نشده است.</td></tr>'}
          </tbody>
        </table>
      </div>
      <div class="inv-summary">
        <div class="inv-sum-row"><span>تعداد و جمع وزن کل</span><b>${fmt(totalCount)} ستون • ${kg(totalGrams)} کیلوگرم</b></div>
        <div class="inv-sum-row"><span>جمع مبلغ صورت‌وضعیت</span><b>${fmt(totalAmount)} تومان</b></div>
        ${typeof paidTotal === 'number'?`<div class="inv-sum-row"><span>دریافتی‌های ثبت‌شده مرتبط (${fmt((linkedPays||[]).length)})</span><b>${fmt(paidTotal)} تومان</b></div>`:''}
        ${typeof expensesTotal === 'number'?`<div class="inv-sum-row"><span>هزینه‌های کارگاه در ماه (بدون اثر بر سهم)</span><b>${fmt(expensesTotal)} تومان</b></div>`:''}
        ${typeof remain === 'number'?`<div class="inv-sum-row inv-sum-total"><span>مانده قابل پرداخت</span><b>${isCancelled?'۰ تومان (لغوشده)':moneyHtml(remain)}</b></div>`:''}
      </div>
      ${(linkedPays&&linkedPays.length)?`<div class="inv-payments"><h3>پرداخت‌های متصل به این صورت‌وضعیت</h3>${linkedPays.map(p=>`<div class="recent-row">${dateHtml(p.pay_date)}<span>${esc(p.note||'')}</span><b>${fmt(p.amount)} تومان</b></div>`).join('')}</div>`:''}
      ${extraNote?`<p class="muted" style="margin-top:10px">توضیحات: ${esc(extraNote)}</p>`:''}
      <div class="inv-sign-grid">
        <div class="inv-sign-box"><div class="inv-sign-title">تنظیم‌کننده / پیمانکار: رصین سازه</div><div class="inv-sign-line">امضا و مهر</div></div>
        <div class="inv-sign-box"><div class="inv-sign-title">مهندس ناظر</div><div class="inv-sign-line">امضا و تاریخ</div></div>
        <div class="inv-sign-box"><div class="inv-sign-title">تأیید کارفرما</div><div class="inv-sign-line">امضا و مهر</div></div>
      </div>
      <div class="row no-print" style="margin-top:16px">
        <button class="primary btn-with-ic" data-ui="click:uiPrint">${svgIcon('print','btn-ic')}<span>چاپ / ذخیره PDF رسمی</span></button>
        <button class="fixed" data-ui="click:closeModal">بستن</button>
      </div>
    </div>`;
}
window.openInvoiceDetail=id=>{
  const inv=S.invoices.find(x=>x.id===id);
  if(!inv) return;
  const bal=invoiceBalance(inv);
  const colIds=new Set((S.invoiceColumns||[]).filter(ic=>ic.invoice_id===inv.id&&(bal.isCancelled||!ic.released_at)).map(ic=>ic.column_id));
  const cols=S.columns.filter(c=>colIds.has(c.id)).sort((a,b)=>String(a.work_date).localeCompare(String(b.work_date))||String(a.code).localeCompare(String(b.code)));
  const html=renderOfficialStatementHtml({
    titleSub:bal.isCancelled?'صورت‌وضعیت لغوشده (صرفاً جهت بایگانی)':'صورت‌وضعیت رسمی اجرای ستون‌ها',
    docNo:inv.invoice_no,
    periodYm:inv.period_ym,
    projectLabel:inv.project_id?projectName(inv.project_id):'همه پروژه‌ها',
    statusBadgeHtml:`<span class="badge badge-invoice-${esc(inv.status)}">${esc(INVOICE_STATUS_LABELS[inv.status]||inv.status)}</span>`,
    sentDate:inv.sent_date||'',
    cols,
    totalCount:inv.total_count,
    totalGrams:inv.total_grams,
    totalAmount:bal.totalAmount,
    paidTotal:bal.paidTotal,
    remain:bal.remain,
    linkedPays:bal.linkedPays,
    extraNote:inv.note||'',
    isCancelled:bal.isCancelled
  });
  openModal(html,'invoice-modal');
};
window.openMonthlyStatementPrint=ym=>{
  const m=ym||reportMonth;
  const cols=S.columns.filter(c=>c.work_month===m).sort((a,b)=>String(a.work_date).localeCompare(String(b.work_date))||String(a.code).localeCompare(String(b.code)));
  const s=sums(cols);
  const exTotal=S.expenses.filter(e=>(e.exp_month||monthOfDate(e.exp_date))===m).reduce((a,e)=>a+Number(e.amount||0),0);
  const monthPays=S.payments.filter(p=>(p.pay_month||monthOfDate(p.pay_date))===m);
  const paidTotal=monthPays.reduce((a,p)=>a+Number(p.amount||0),0);
  const remain=s.amount-paidTotal;
  const html=renderOfficialStatementHtml({
    titleSub:'صورت‌وضعیت رسمی ماهانه اجرای ستون‌ها',
    docNo:'RS-'+m,
    periodYm:m,
    projectLabel:'همه پروژه‌ها',
    statusBadgeHtml:'',
    sentDate:'',
    cols,
    totalCount:s.count,
    totalGrams:s.grams,
    totalAmount:s.amount,
    paidTotal,
    remain,
    linkedPays:monthPays,
    expensesTotal:exTotal,
    extraNote:''
  });
  openModal(html,'invoice-modal');
};
function invoicesPage(){
  const status=INVOICE_STATUS_LABELS;
  return header('صورت‌وضعیت ماهانه','بر اساس ماه شمسی، نه فاز و اولویت')+`<main>
  ${isAdmin()?`<form class="card no-print" data-action="invoice.create"><h2>صورت‌وضعیت جدید</h2>
  <label for="invPeriodYm">ماه</label><div class="date-field"><input id="invPeriodYm" name="period_ym" dir="ltr" value="${dateInputVal(thisMonth())}">${datePickBtn('month',false)}</div>
  <label for="invNo">شماره</label><input id="invNo" name="invoice_no" required placeholder="مثلاً ⁦۱۴۰۵-۰۹-۰۱⁩">
  <label for="invProject">پروژه</label><select id="invProject" name="project_id"><option value="">همه پروژه‌های ماه</option>${options(S.projects)}</select>
  <label for="invSentDate">تاریخ ارسال</label><div class="date-field"><input id="invSentDate" name="sent_date" dir="ltr" value="${dateInputVal(todayJalali())}">${datePickBtn('date',false)}</div>
  <p class="muted">ستون‌های همان ماه که در صورت‌وضعیت دیگری نیستند خودکار انتخاب می‌شوند.</p>
  <button class="primary">ساخت صورت‌وضعیت</button></form>`:''}
  ${S.invoices.map(i=>{const bal=invoiceBalance(i);return `<div class="card"><h2>شماره ${esc(datePlain(i.invoice_no))} — ${dateHtml(i.period_ym)}</h2>
  <p><span class="badge badge-invoice-${esc(i.status)}">${status[i.status]}</span> ${i.project_id?esc(projectName(i.project_id)):'همه پروژه‌ها'}<br>${fmt(i.total_count)} ستون • ${kg(i.total_grams)} کیلو • <b>${fmt(bal.totalAmount)} تومان</b><br><span class="muted">${bal.isCancelled?'مانده قابل پرداخت: ۰ تومان (لغوشده)':'دریافتی: '+fmt(bal.paidTotal)+' تومان • مانده قابل پرداخت: '+moneyHtml(bal.remain)}</span></p>
  <div class="row no-print" style="margin-bottom:${isAdmin()?8:0}px"><button class="primary btn-with-ic" data-ui="click:openInvoiceDetail" data-ui-args="${esc(JSON.stringify([i.id]))}">${svgIcon('print','btn-ic')}<span>چاپ / ذخیره PDF رسمی</span></button></div>
  ${isAdmin()?(()=>{const next={draft:['sent','cancelled'],sent:['approved','cancelled'],approved:['paid','cancelled'],paid:[],cancelled:[]}[i.status]||[];const opts=[i.status,...next];return `<div class="row no-print"><select ${next.length?'':'disabled'} data-ui="change:uiInvoiceStatus" data-ui-bind="value" data-ui-args="${esc(JSON.stringify([i.id, todayJalali()]))}">${opts.map(v=>`<option value="${v}" ${i.status===v?'selected':''}>${status[v]||v}</option>`).join('')}</select>
  <button class="danger fixed" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['invoice.delete', i.id, 'صورت‌وضعیت حذف شود؟']))}">حذف</button></div>`;})():''}</div>`;}).join('')||emptyState('هنوز صورت‌وضعیتی ساخته نشده است.')}
  </main>`;
}
window.editPayment=id=>{editingPaymentId=id;render();try{window.scrollTo({top:0,left:0,behavior:'instant'});}catch{window.scrollTo(0,0);}};
window.cancelEditPayment=()=>{editingPaymentId=null;render();};
function invoiceNoById(id){if(!id)return'';const inv=S.invoices.find(x=>x.id===id);return inv?inv.invoice_no:'';}
function filteredPayments(){
  const fm=faDigits(payFilters.month||'').trim().replace(/\//g,'-');
  return S.payments.filter(p=>
    (!fm||p.pay_month===fm)&&
    (!payFilters.invoice||(payFilters.invoice==='__none__'?!p.invoice_id:p.invoice_id===payFilters.invoice))
  );
}
function filteredPayouts(){
  const fm=faDigits(payFilters.payoutMonth||'').trim().replace(/\//g,'-');
  return S.payouts.filter(p=>
    (!fm||p.pay_month===fm)&&
    (!payFilters.partner||String(p.partner_slot)===String(payFilters.partner))&&
    (!payFilters.kind||p.kind===payFilters.kind)
  );
}
function deletePaymentMessage(p, invNo){
  const link=invNo?` صورت‌وضعیت ${datePlain(invNo)} دوباره در انتظار پرداخت می‌ماند.`:'';
  return `این دریافتی ${fmt(Number(p.amount||0))} تومان مورخ ${datePlain(p.pay_date)} حذف شود؟ مبلغ از مجموع دریافتی کم و مانده طلب شرکت دوباره زیاد می‌شود.${link}`;
}
function renderPaymentsList(){
  const list=filteredPayments();
  const hasFilter=!!(payFilters.month||payFilters.invoice);
  const sum=list.reduce((s,p)=>s+p.amount,0);
  const head=hasFilter?`<div class="muted" style="margin-bottom:8px">${fmt(list.length)} مورد • <b>${fmt(sum)} تومان</b></div>`:'';
  return head+(list.map(p=>{
    const invNo=invoiceNoById(p.invoice_id);
    return `<div class="recent-row"><div>${dateHtml(p.pay_date)} — <b>${fmt(p.amount)} تومان</b>${pendingBadge(p)}${invNo?` <span class="badge">صورت‌وضعیت ${esc(datePlain(invNo))}</span>`:''}${p.note?'<br><span class="muted">'+esc(p.note)+'</span>':''}</div>
    ${isAdmin()?`<div class="row fixed no-print" style="gap:6px"><button class="fixed" data-ui="click:editPayment" data-ui-args="${esc(JSON.stringify([p.id]))}">ویرایش</button><button class="danger fixed" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['payment.delete', p.id, deletePaymentMessage(p, invNo)]))}">حذف</button></div>`:''}</div>`;
  }).join('')||'<p class="muted">دریافتی با این فیلتر پیدا نشد.</p>');
}
function renderPayoutsList(){
  const list=filteredPayouts();
  const hasFilter=!!(payFilters.payoutMonth||payFilters.partner||payFilters.kind);
  const sum=list.reduce((s,p)=>s+p.amount,0);
  const head=hasFilter?`<div class="muted" style="margin-bottom:8px">${fmt(list.length)} مورد • <b>${fmt(sum)} تومان</b></div>`:'';
  return head+(list.map(p=>`<div class="recent-row"><div>${dateHtml(p.pay_date)} — ${esc(partnerName(p.partner_slot))} — <span class="badge">${p.kind==='advance'?'مساعده':'پرداخت سهم'}</span>: <b>${fmt(p.amount)} تومان</b>${pendingBadge(p)}</div>
    ${isAdmin()?`<div class="row fixed no-print" style="gap:6px"><button class="fixed" data-ui="click:editPayout" data-ui-args="${esc(JSON.stringify([p.id]))}">ویرایش</button><button class="danger fixed no-print" data-ui="click:confirmAction" data-ui-args="${esc(JSON.stringify(['payout.delete', p.id, 'حذف شود؟']))}">حذف</button></div>`:''}</div>`).join('')||'<p class="muted">موردی با این فیلتر پیدا نشد.</p>');
}
window.updatePaymentsList=()=>{const el=$('#paymentsList');if(el)el.innerHTML=renderPaymentsList();};
window.updatePayoutsList=()=>{const el=$('#payoutsList');if(el)el.innerHTML=renderPayoutsList();};
function paymentsPage(){
  const total=S.summary.totalAmount, received=S.payments.reduce((s,p)=>s+Number(p.amount||0),0), balance=Number(total)-received;
  const shares=S.summary.shares;
  const editPay=editingPaymentId?S.payments.find(x=>x.id===editingPaymentId):null;
  if(editingPaymentId&&!editPay) editingPaymentId=null;
  return header('دریافتی‌ها')+`<main>
  <div class="card dark-card"><div class="muted">مانده طلب از شرکت</div><div class="big">${moneyHtml(balance)}</div>
  <p>کل کار: ${fmt(total)} • دریافتی: ${fmt(received)}${balance<0?' • شرکت اضافه پرداخت کرده است':''}</p></div>
  ${isAdmin()?`<form class="card" data-action="${editPay?'payment.update':'payment.create'}"><h2>${editPay?'ویرایش دریافتی از شرکت':'ثبت دریافتی از شرکت'}</h2>
  ${editPay?`<input type="hidden" name="id" value="${editPay.id}">`:''}
  <input name="amount" inputmode="numeric" placeholder="مبلغ تومان" required value="${editPay?editPay.amount:''}">
  <div class="date-field"><input name="pay_date" dir="ltr" value="${esc(dateInputVal(editPay?editPay.pay_date:todayJalali()))}">${datePickBtn('date',false)}</div>
  <select name="invoice_id"><option value="">بدون اتصال به صورت‌وضعیت</option>${S.invoices.filter(i=>i.status!=='cancelled'||(editPay&&editPay.invoice_id===i.id)).map(i=>`<option value="${i.id}" ${editPay?.invoice_id===i.id?'selected':''}>صورت‌وضعیت ${esc(datePlain(i.invoice_no))}</option>`).join('')}</select>
  <input name="note" placeholder="توضیح" value="${esc(editPay?.note||'')}">
  <div class="row"><button class="primary">${editPay?'ذخیره ویرایش':'ثبت دریافتی'}</button>${editPay?`<button type="button" class="fixed" data-ui="click:cancelEditPayment">انصراف</button>`:''}</div></form>
  <form class="card" data-action="payout.create"><h2>پرداخت سهم / مساعده</h2>
  <select name="partner_slot">${[1,2,3].map(i=>`<option value="${i}">${esc(partnerName(i))}</option>`).join('')}</select>
  <select name="kind"><option value="payout">پرداخت سهم</option><option value="advance">مساعده</option></select>
  <input name="amount" inputmode="numeric" placeholder="مبلغ تومان" required><div class="date-field"><input name="pay_date" dir="ltr" value="${dateInputVal(todayJalali())}">${datePickBtn('date',false)}</div>
  <button class="primary">ثبت پرداخت</button></form>`:''}
  ${[1,2,3].map(slot=>{
    const paid=S.payouts.filter(p=>p.partner_slot===slot&&p.kind==='payout').reduce((s,p)=>s+p.amount,0);
    const adv=S.payouts.filter(p=>p.partner_slot===slot&&p.kind==='advance').reduce((s,p)=>s+p.amount,0);
    const remain=shares[slot-1]-paid-adv;
    return `<div class="card"><h2>${esc(partnerName(slot))}</h2><p>سهم: ${fmt(shares[slot-1])} • پرداخت‌شده: ${fmt(paid)} • مساعده: ${fmt(adv)}<br><b>مانده سهم: ${moneyHtml(remain)}</b></p>
    ${isAdmin()&&remain>0?`<button data-ui="click:payRemaining" data-ui-args="[${slot},${remain}]">پرداخت کامل مانده</button>`:''}</div>`;
  }).join('')}
  <div class="card"><h2>دریافتی‌های شرکت</h2>
    <div class="row no-print" style="margin-bottom:8px">
      <div class="date-field date-field-compact"><input dir="ltr" placeholder="۱۴۰۵-۰۹" value="${esc(dateInputVal(payFilters.month))}" data-ui="change:uiPayMonth" data-ui-bind="el">${datePickBtn('month',true)}</div>
      <select data-ui="change:uiPayInvoice" data-ui-bind="value"><option value="">همه دریافتی‌ها</option><option value="__none__" ${payFilters.invoice==='__none__'?'selected':''}>بدون صورت‌وضعیت</option>${S.invoices.map(i=>`<option value="${i.id}" ${payFilters.invoice===i.id?'selected':''}>صورت‌وضعیت ${esc(datePlain(i.invoice_no))}</option>`).join('')}</select>
    </div>
    <div id="paymentsList">${renderPaymentsList()}</div>
  </div>
  <div class="card"><h2>پرداخت و مساعده شریک‌ها</h2>
    <div class="row no-print" style="margin-bottom:8px">
      <div class="date-field date-field-compact"><input dir="ltr" placeholder="۱۴۰۵-۰۹" value="${esc(dateInputVal(payFilters.payoutMonth))}" data-ui="change:uiPayPayoutMonth" data-ui-bind="el">${datePickBtn('month',true)}</div>
      <select data-ui="change:uiPayPartner" data-ui-bind="value"><option value="">همه شریک‌ها</option>${[1,2,3].map(i=>`<option value="${i}" ${String(payFilters.partner)===String(i)?'selected':''}>${esc(partnerName(i))}</option>`).join('')}</select>
      <select data-ui="change:uiPayKind" data-ui-bind="value"><option value="">همه نوع‌ها</option><option value="payout" ${payFilters.kind==='payout'?'selected':''}>پرداخت سهم</option><option value="advance" ${payFilters.kind==='advance'?'selected':''}>مساعده</option></select>
    </div>
    <div id="payoutsList">${renderPayoutsList()}</div>
  </div>
  </main>`;
}
function comparePage(){
  const rows=S.projects.map(p=>{const c=S.columns.filter(x=>x.project_id===p.id),s=sums(c),days=new Set(c.map(x=>x.work_date)).size;
    return{p,s,days,avg:days?s.amount/days:0,exp:S.expenses.filter(e=>e.project_id===p.id).reduce((a,e)=>a+e.amount,0)};}).sort((a,b)=>b.avg-a.avg);
  return header('مقایسه پروژه‌ها')+`<main>${rows.length?renderProjectComparisonChart(rows,compareChartMetric)+rows.map(r=>`<div class="card"><h2>${esc(r.p.name)}</h2><p>${fmt(r.s.count)} ستون • ${kg(r.s.grams)} کیلو • ${fmt(r.s.amount)} تومان<br>روز فعال: ${fmt(r.days)} • میانگین روزانه: ${fmt(Math.round(r.avg))} تومان<br>هزینه مرتبط: ${fmt(r.exp)} تومان</p></div>`).join(''):emptyState('هنوز پروژه‌ای برای مقایسه نیست.')}</main>`;
}
// v39: the hardcoded personal support email was removed; support goes through in-app tickets.
const TICKET_CATS={bug:'گزارش مشکل',feature:'پیشنهاد و قابلیت جدید',account:'حساب کاربری و دسترسی',general:'سوال و راهنمایی'};
const TICKET_STATUSES={open:'باز',in_progress:'در حال بررسی',resolved:'حل شده'};
let supportTicketsList=null, supportTicketsLoading=false, supportTicketsError='';
function ticketStatusBadge(st){return `<span class="badge badge-${esc(st)}">${esc(TICKET_STATUSES[st]||st)}</span>`;}
async function loadSupportTickets(){
  if(supportTicketsLoading||offlineMode)return;
  supportTicketsLoading=true; supportTicketsError='';
  try{
    const r=await fetchTimeout('/api/support/tickets',{cache:'no-store'},15000);
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||'بارگذاری تیکت‌ها ممکن نشد');
    supportTicketsList=Array.isArray(d.tickets)?d.tickets:[];
  }catch(e){
    supportTicketsError=e.message||'خطا در دریافت تیکت‌ها';
  }finally{
    supportTicketsLoading=false;
    if(page==='support')render();
  }
}
window.refreshSupportTickets=()=>{supportTicketsList=null;loadSupportTickets();render();};
function supportPage(){
  if(supportTicketsList===null&&!supportTicketsLoading&&!offlineMode)setTimeout(()=>loadSupportTickets(),0);
  const tickets=Array.isArray(supportTicketsList)?supportTicketsList:[];
  const faq=[
    ['ثبت ستون و صف آفلاین','اگر اینترنت قطع باشد، ستون‌هایی که ثبت می‌کنی روی گوشی در صف می‌مانند و به‌محض وصل شدن اینترنت خودکار ارسال می‌شوند. اگر موردی با خطا متوقف شود، در کادر بالای صفحه و بخش تنظیمات قابل بررسی و تلاش مجدد است.'],
    ['صورت‌وضعیت و گزارش‌ها','صورت‌وضعیت ماهانه بر اساس ماه شمسی ساخته می‌شود و ستون‌های همان ماه که در صورت‌وضعیت دیگری نیستند خودکار انتخاب می‌شوند. گزارش ماهانه و مقایسه پروژه‌ها جمع ستون‌ها، وزن و مبلغ را نشان می‌دهند.'],
    ['پشتیبان‌گیری و بازیابی','پشتیبان خودکار حداکثر هر ۵ دقیقه (پس از تغییرات) ساخته و ۲۰ نسخه آخر نگه داشته می‌شود. عکس‌ها فقط در پشتیبان دستی و در صورت جا شدن در محدودیت حجم ذخیره می‌شوند. مدیر می‌تواند از «تنظیمات، دسترسی و پشتیبان» پشتیبان دستی بگیرد، آن را دانلود کند یا یکی از نسخه‌ها را بازیابی کند.'],
    ['تغییر رمز عبور','هر کاربر می‌تواند رمز عبور خودش را از بخش «حساب کاربری و تغییر رمز» (یا «تنظیمات») تغییر دهد. اگر رمزت را فراموش کرده‌ای، از مدیر بخواه رمز موقت بدهد. رمز باید دست‌کم ۸ نویسه باشد.']
  ];
  const listHtml=offlineMode
    ?'<p class="muted">در حالت آفلاین لیست تیکت‌های سرور در دسترس نیست. با اتصال اینترنت دوباره بررسی کن.</p>'
    :supportTicketsLoading&&supportTicketsList===null
      ?'<p class="muted">در حال دریافت تیکت‌ها…</p>'
      :supportTicketsError
        ?`<p style="color:var(--danger-text)">${esc(supportTicketsError)}</p><button data-ui="click:refreshSupportTickets">تلاش مجدد</button>`
        :tickets.length
          ?tickets.map(t=>`<div class="ticket-card">
              <div class="row" style="align-items:flex-start">
                <div style="flex:1"><b>#${fmt(t.id)} — ${esc(t.subject)}</b></div>
                <div class="fixed">${ticketStatusBadge(t.status)}</div>
              </div>
              <div class="muted" style="font-size:13px;margin:4px 0 8px">
                <span class="badge">${esc(TICKET_CATS[t.category]||t.category)}</span>
                ${isAdmin()?` • فرستنده: <b>${esc(t.user_name||t.user_email||'کاربر')}</b>`:''}
                • ${dateTimeHtml(new Date(t.created_at))}
              </div>
              <div style="white-space:pre-wrap;margin-bottom:8px">${esc(t.message)}</div>
              ${t.admin_reply?`<div class="admin-reply-box"><b>پاسخ پشتیبانی${t.replied_by?' ('+esc(t.replied_by)+')':''}:</b><div style="white-space:pre-wrap;margin-top:4px">${esc(t.admin_reply)}</div></div>`:''}
              ${isAdmin()?`<form class="ticket-reply-form" data-ticket-id="${t.id}" style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--border-input)">
                <label for="ticketStatus-${esc(t.id)}">وضعیت تیکت</label>
                <select id="ticketStatus-${esc(t.id)}" name="status">
                  <option value="open" ${t.status==='open'?'selected':''}>باز</option>
                  <option value="in_progress" ${t.status==='in_progress'?'selected':''}>در حال بررسی</option>
                  <option value="resolved" ${t.status==='resolved'?'selected':''}>حل شده</option>
                </select>
                <label for="ticketReply-${esc(t.id)}">پاسخ مدیر</label>
                <textarea id="ticketReply-${esc(t.id)}" name="admin_reply" rows="2" maxlength="4000" placeholder="پاسخ برای کاربر را بنویس...">${esc(t.admin_reply||'')}</textarea>
                <button class="primary" style="width:100%">ثبت پاسخ و وضعیت</button>
              </form>`:''}
            </div>`).join('')
          :'<p class="muted">هنوز تیکتی ثبت نشده است.</p>';
  return header('پشتیبانی','سؤال، مشکل یا پیشنهادی داری؟ تیکت ثبت کن تا مستقیم پیگیری شود.')+`<main>
  ${pwaInstallCard(true)}
  <form class="card" id="supportForm"><h2>ثبت تیکت پشتیبانی</h2>
    <label for="supportSubject">موضوع</label><input id="supportSubject" name="subject" maxlength="200" placeholder="مثلاً ستون ثبت نشد" required>
    <label for="supportCategory">دسته‌بندی</label><select id="supportCategory" name="category">
      <option value="bug">گزارش مشکل</option>
      <option value="feature">پیشنهاد و قابلیت جدید</option>
      <option value="account">حساب کاربری و دسترسی</option>
      <option value="general">سوال و راهنمایی</option>
    </select>
    <label for="supportMessage">توضیحات</label><textarea id="supportMessage" name="message" rows="4" maxlength="4000" placeholder="توضیح کامل مشکل یا پیشنهادت را بنویس" required></textarea>
    <button class="primary" style="width:100%">ارسال تیکت به پشتیبانی</button>
    <button type="button" class="dark" style="width:100%;margin-top:10px" data-ui="click:supportCopyDraft">کپی متن تیکت (برای نگهداری یا ارسال دستی)</button>
  </form>
  <div class="card">
    <div class="row" style="margin-bottom:10px"><h2 style="margin:0">${isAdmin()?'همه تیکت‌های پشتیبانی':'تیکت‌های من'}</h2><button class="fixed" style="min-height:42px" data-ui="click:refreshSupportTickets">به‌روزرسانی</button></div>
    ${listHtml}
  </div>
  <div class="card"><h2>پیگیری</h2>
    <p class="muted" style="margin:0">تیکت‌هایی که ثبت می‌کنی در همین صفحه پیگیری می‌شوند و پاسخ مدیر زیر همان تیکت نمایش داده می‌شود.</p>
  </div>
  <div class="card"><h2>راهنمای سریع و سوالات متداول</h2>
    ${faq.map(([q,a])=>`<details style="border-bottom:1px solid var(--border);padding:10px 0"><summary style="font-weight:700;cursor:pointer">${q}</summary><p class="muted" style="margin:8px 0 0">${a}</p></details>`).join('')}
  </div>
  <button style="width:100%" data-ui="click:go" data-ui-args="[&quot;home&quot;]">بازگشت به خانه</button>
  </main>`;
}
function supportFormData(){const f=$('#supportForm');if(!f)return null;const d=Object.fromEntries(new FormData(f).entries());return{subject:String(d.subject||'').trim(),category:String(d.category||'general').trim(),message:String(d.message||'').trim()};}
// v39: fallback when ticket submission is unavailable — copy the draft text instead of opening a mail client.
window.supportCopyDraft=async()=>{const d=supportFormData();if(!d)return;if(!d.subject&&!d.message){toast('اول موضوع یا توضیحات را بنویس','error');return;}const catLabel=TICKET_CATS[d.category]||d.category;const txt='['+catLabel+'] '+d.subject+'\n\n'+d.message;try{await navigator.clipboard.writeText(txt);toast('متن تیکت کپی شد','success');}catch{toast('کپی خودکار ممکن نشد؛ متن را دستی انتخاب و کپی کن','error');}};
function bindSupportForm(){
  const f=$('#supportForm');
  if(f){
    f.onsubmit=async e=>{
      e.preventDefault();
      const d=supportFormData();
      if(!d.subject||!d.message){toast('موضوع و توضیحات را بنویس','error');return;}
      const btn=f.querySelector('button.primary'); if(btn)btn.disabled=true;
      const queueTicket=async()=>{ if(!(await queueOfflineItem('ticket.create',d))){ toast('ذخیره آفلاین نشد. تا وصل شدن اینترنت برنامه را نبند.','error'); if(btn)btn.disabled=false; return; } toast('آفلاین ذخیره شد: تیکت پشتیبانی — وقتی اینترنت وصل شد خودش ارسال می‌شود'); render(); };
      if(offlineMode||navigator.onLine===false){ await queueTicket(); return; }
      try{
        await authPost('/api/support/tickets',d);
        toast('تیکت پشتیبانی ثبت شد','success');
        f.reset();
        await loadSupportTickets();
      }catch(err){
        if(err&&err.network){ await queueTicket(); return; }
        toast(err.message||'ثبت تیکت ممکن نشد','error');
      }finally{
        if(btn)btn.disabled=false;
      }
    };
  }
  document.querySelectorAll('form.ticket-reply-form').forEach(rf=>{
    rf.onsubmit=async e=>{
      e.preventDefault();
      const id=Number(rf.dataset.ticketId);
      const d=Object.fromEntries(new FormData(rf).entries());
      const btn=rf.querySelector('button.primary'); if(btn)btn.disabled=true;
      try{
        await authPost('/api/support/tickets/update',{id,status:d.status,admin_reply:String(d.admin_reply||'').trim()});
        toast('پاسخ و وضعیت تیکت ذخیره شد','success');
        await loadSupportTickets();
      }catch(err){
        toast(err.message||'ذخیره پاسخ ممکن نشد','error');
        if(btn)btn.disabled=false;
      }
    };
  });
}
function settingsPage(){
  const _tabBtn=(id,label)=>`<button type="button" role="tab" data-settings-tab-btn="${id}" data-ui="click:setSettingsTab" data-ui-args="${esc(JSON.stringify([id]))}" class="${_settingsTab===id?'active':''}" aria-selected="${_settingsTab===id?'true':'false'}">${label}</button>`;
  const _tabsBar=(tabs)=>`<div class="theme-seg settings-tabs" role="tablist" aria-label="بخش‌های تنظیمات">${tabs.map(([id,l])=>_tabBtn(id,l)).join('')}</div>`;
  const _panelOpen=(id)=>`<section data-settings-panel="${id}"${_settingsTab===id?'':' hidden'}>`;

  const pinCard=`<div class="card"><h2>ورود با نام کاربری و پین</h2>
    <p class="muted">${S.me.has_pin?'برای حسابت پین ثبت شده است. از این‌جا می‌توانی پین را عوض کنی.':'هنوز برای حسابت پین ثبت نشده است. یک پین پنج‌رقمی بساز تا دفعه بعد با نام کاربری و همان پین وارد شوی.'}</p>
    ${(!S.me.has_pin&&Number(S.me.is_primary)===1)?'<p style="color:var(--warn-text);font-weight:800">یادآوری: برای مدیر اصلی هنوز پین تنظیم نشده است. یک پین پنج‌رقمی بساز.</p>':''}
    <form id="pinForm">
      <label for="ppPin">پین پنج‌رقمی تازه</label>
      <input id="ppPin" name="pin" dir="ltr" type="password" inputmode="numeric" autocomplete="new-password" maxlength="5" placeholder="•••••" required>
      <label for="ppPin2">تکرار پین</label>
      <input id="ppPin2" name="pin2" dir="ltr" type="password" inputmode="numeric" autocomplete="new-password" maxlength="5" placeholder="•••••" required>
      <label for="ppCurrent">رمز فعلی اپ (برای تأیید)</label>
      <input id="ppCurrent" name="current_password" type="password" dir="ltr" autocomplete="current-password" required>
      <button class="primary" style="width:100%">ذخیره پین</button>
    </form>
  </div>`;
  const pwCard=`<div class="card"><h2>تغییر رمز عبور</h2>
    <p class="muted">رمز جدید باید دست‌کم ۸ نویسه باشد و با رمز فعلی فرق داشته باشد. بعد از تغییر رمز، نشست این دستگاه معتبر می‌ماند.</p>
    <form id="userChangePassword">
      <label for="pwCurrent">رمز فعلی</label>
      <input id="pwCurrent" name="current_password" type="password" dir="ltr" autocomplete="current-password" placeholder="رمز فعلی" required>
      <label for="pwNew">رمز جدید</label>
      <input id="pwNew" name="new_password" type="password" dir="ltr" autocomplete="new-password" minlength="8" placeholder="رمز جدید (دست‌کم ۸ نویسه)" required>
      <label for="pwConfirm">تکرار رمز جدید</label>
      <input id="pwConfirm" name="confirm_password" type="password" dir="ltr" autocomplete="new-password" minlength="8" placeholder="تکرار رمز جدید" required>
      <button class="primary" style="width:100%">تغییر رمز عبور</button>
    </form>
    <button style="width:100%;margin-top:10px" data-ui="click:logout">خروج از حساب</button>
  </div>`;
  if(!isAdmin()){
    return header('حساب کاربری و تغییر رمز',S.me.display_name||S.me.email)+`<main>
      ${offlineQueueCard()}
      ${_tabsBar([['security','حساب و امنیت'],['appearance','ظاهر و اعلان‌ها']])}
      ${_panelOpen('appearance')}
      ${pwaInstallCard(true)}
      ${renderThemeCard()}
      ${redesignCard()}
      ${pushCardHtml()}</section>
      ${_panelOpen('security')}${pinCard}
      ${pwCard}</section>
      <button style="width:100%" data-ui="click:go" data-ui-args="[&quot;home&quot;]">بازگشت به خانه</button>
    </main>`;
  }
  return header('تنظیمات و دسترسی')+`<main>
  ${offlineQueueCard()}
  ${_tabsBar([['security','حساب و امنیت'],['access','دسترسی کاربران'],['backup','پشتیبان'],['appearance','ظاهر و اعلان‌ها'],['events','رویدادها']])}
  ${_panelOpen('appearance')}
  ${pwaInstallCard(true)}
  ${renderThemeCard()}
      ${redesignCard()}
  ${previewChannelCard()}
  ${pushCardHtml()}</section>
  ${_panelOpen('access')}<div class="card"><h2>شریک‌ها و دسترسی</h2><p class="muted">برای هر شریک نام کاربری و یک رمز موقت بساز. شریک در اولین ورود مجبور است رمز موقت را عوض کند. قطع دسترسی، نشست او را همان لحظه باطل می‌کند.</p>
  <p class="muted" style="font-size:13px;margin:6px 0 10px">اعتبار نشست: ۷ روز • انقضای بی‌کاری: ۲۴ ساعت</p>
  <div style="margin:0 0 14px"><button type="button" class="danger" style="width:100%" data-ui="click:uiRevokeAll">خروج همه دستگاه‌ها</button></div>
  ${S.users.map(u=>{const activeCount=Number((S.activeSessions&&S.activeSessions[u.id])??u.active_sessions??0);const primary=!!u.is_primary;const lockRole=primary||u.id===S.me.id;const meIsPrimary=!!(S.users.find(x=>x.id===S.me.id)||{}).is_primary;const lockRevoke=primary&&!meIsPrimary;const revokeNote=u.id===S.me.id?'همه دستگاه‌های دیگر این حساب از برنامه خارج شوند؟ (نشست همین دستگاه فعال می‌ماند)':'همه دستگاه‌های این کاربر از برنامه خارج شوند؟ کاربر باید دوباره با رمز وارد شود.';return `<form data-action="user.update" class="card" style="background:var(--surface-soft)"><input type="hidden" name="id" value="${u.id}">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px"><b dir="ltr">${esc(u.username&&u.username!==u.email?u.username+' ('+u.email+')':u.email)}</b>${primary?'<span class="muted" style="font-size:12px">مدیر اصلی</span>':''}<span class="muted" style="font-size:13px">نشست فعال: ${fmt(activeCount)}</span></div>${'last_seen_at' in u?`<div class="muted" style="font-size:13px;margin-bottom:6px">آخرین بازدید: ${esc(lastSeenText(u.last_seen_at))}</div>`:''}<input name="display_name" value="${esc(u.display_name)}" placeholder="نام"><input name="username" dir="ltr" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(u.username||'')}" placeholder="نام کاربری (اختیاری، مثل hasan)">
    <div class="row"><select name="role" ${lockRole?'disabled':''}><option value="admin" ${u.role==='admin'?'selected':''}>مدیر</option><option value="editor" ${u.role==='editor'?'selected':''}>ثبت و ویرایش</option><option value="viewer" ${u.role==='viewer'?'selected':''}>فقط مشاهده</option></select>
    <select name="partner_slot"><option value="">بدون جای شریک</option>${[1,2,3].map(i=>`<option value="${i}" ${u.partner_slot===i?'selected':''}>شریک ${i}</option>`).join('')}</select>
    <select name="is_active" ${lockRole?'disabled':''}><option value="1" ${u.is_active?'selected':''}>فعال</option><option value="0" ${!u.is_active?'selected':''}>قطع دسترسی</option></select>
    <button class="fixed">ذخیره</button></div>
    <div style="margin-top:8px"><button type="button" class="danger" style="width:100%" ${lockRevoke?'disabled title="فقط مدیر اصلی می‌تواند دستگاه‌های مدیر اصلی را خارج کند"':`data-ui="click:uiRevokeUser" data-ui-args="${esc(JSON.stringify([u.id, revokeNote]))}"`}>خروج دستگاه‌ها</button></div></form>
    ${!primary?`<form data-action="user.resetPassword" data-confirm="رمز این شخص بازنشانی شود؟ رمز قبلی‌اش دیگر کار نمی‌کند و از اپ بیرون می‌افتد." class="row" style="margin:-4px 0 14px"><input type="hidden" name="id" value="${u.id}">
      <input name="password" type="password" dir="ltr" autocomplete="new-password" minlength="8" placeholder="رمز موقت تازه" required>
      <button class="fixed">بازنشانی رمز</button></form>`:''}
    ${(meIsPrimary||u.id===S.me.id)?`<form data-pin-user="${u.id}" class="row" style="margin:-4px 0 14px">
      <input name="pin" dir="ltr" type="password" inputmode="numeric" autocomplete="new-password" maxlength="5" placeholder="پین پنج‌رقمی تازه" required>
      <button class="fixed">${u.has_pin?'تغییر پین':'ثبت پین'}</button>
    </form>`:''}`;}).join('')}
  <form data-action="user.create"><h3>افزودن شخص</h3><input name="email" dir="ltr" type="text" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="ایمیل یا نام کاربری (مثل amin)" required>
  <input name="display_name" placeholder="نام"><input name="password" type="password" dir="ltr" autocomplete="new-password" minlength="8" placeholder="رمز موقت (دست‌کم ۸ نویسه)" required><div class="row"><select name="role"><option value="viewer">فقط مشاهده</option><option value="editor">ثبت و ویرایش</option><option value="admin">مدیر</option></select>
  <select name="partner_slot"><option value="">بدون جای شریک</option>${[1,2,3].map(i=>`<option value="${i}">شریک ${i}</option>`).join('')}</select></div>
  <button class="primary">افزودن دسترسی</button></form></div></section>
  ${_panelOpen('security')}${pinCard}
  ${pwCard}</section>
  ${_panelOpen('backup')}<div class="card"><h2>پشتیبان</h2><p>پشتیبان خودکار حداکثر هر ۵ دقیقه (پس از تغییرات) ساخته و ۲۰ نسخه آخر نگه داشته می‌شود. عکس‌ها فقط در پشتیبان دستی و در صورت جا شدن در محدودیت حجم ذخیره می‌شوند.</p>
  ${S.backupHealth&&S.backupHealth.last_status&&S.backupHealth.last_status!=='ok'?`<div style="border:1px solid var(--danger,#c00);border-radius:12px;padding:12px;margin:0 0 12px"><h3 style="margin:0 0 6px">هشدار پشتیبان داخلی</h3><p style="margin:0 0 6px;color:var(--danger,#c00)">${esc(S.backupHealth.last_error||S.backupHealth.last_status)}</p><p class="muted" style="margin:0">پشتیبان بیرونی KV را بررسی کنید و همین حالا یک نسخه بیرونی بگیرید.</p></div>`:''}
  ${S.externalBackup?`<div style="border:1px solid var(--border,#ddd);border-radius:12px;padding:12px;margin:0 0 12px"><h3 style="margin:0 0 6px">پشتیبان بیرونی رایگان (Workers KV)</h3>${S.externalBackup.enabled?`<p class="muted" style="margin:0 0 6px">وضعیت: فعال — هر شب ساعت ۰۰:۱۵ تهران، نسخه روزانه تا ۳۰ روز و ماهانه تا ۱۲ ماه نگه داشته می‌شود؛ عکس‌ها فقط یک‌بار در KV ذخیره می‌شوند و بین نسخه‌ها تکرار نمی‌شوند.</p>${S.externalBackup.last_success_at?`<p style="margin:0 0 6px">آخرین پشتیبان موفق: ${dateTimeHtml(new Date(S.externalBackup.last_success_at))}${S.externalBackup.last_size?' — '+fmt(S.externalBackup.last_size)+' بایت':''}</p>`:'<p class="muted" style="margin:0 0 6px">هنوز پشتیبان موفقی ثبت نشده است.</p>'}${S.externalBackup.last_key?`<p class="muted" style="margin:0 0 6px" dir="ltr">${esc(S.externalBackup.last_key)}</p>`:''}`:'<p style="margin:0 0 6px">وضعیت: <b>فعال نشده</b> — فضای رایگان Workers KV هنوز به برنامه وصل نشده است؛ با دیپلوی بعدی خودش ساخته می‌شود و کارت بانکی لازم ندارد. پشتیبان‌های داخل برنامه سر جایشان هستند.</p>'}${S.externalBackup.last_error?`<p style="margin:0 0 6px;color:var(--danger,#c00)">${esc(S.externalBackup.last_error)}</p>`:''}${S.externalBackup.last_run_at?`<p class="muted" style="margin:0 0 10px">آخرین اجرا: ${dateTimeHtml(new Date(S.externalBackup.last_run_at))}</p>`:''}<button class="primary" data-ui="click:uiBackupR2Run">پشتیبان بیرونی همین حالا</button> <a class="btn" href="/api/backups/external/download">دانلود آخرین پشتیبان بیرونی</a></div>`:''}
  ${Number(S.me.is_primary)===1?`<button class="primary" data-ui="click:uiBackupCreate">پشتیبان دستی</button>
  ${S.backups.map(b=>`<p>${esc(b.kind)} — ${dateTimeHtml(new Date(b.created_at))} — ${fmt(b.size)} بایت
    <a class="btn" href="/api/backups/${b.id}/download">دانلود</a>
    <button class="danger" data-ui="click:uiRestoreBackup" data-ui-args="${esc(JSON.stringify([b.id]))}">بازیابی</button></p>`).join('')}`:''}</div></section>
  ${_panelOpen('events')}<div class="card"><h2>رویدادهای اخیر</h2>${S.events.map(e=>`<p>${dateTimeHtml(new Date(e.created_at))} — ${esc(e.actor_email||'')} — ${esc(e.action)}</p>`).join('')||'—'}</div></section>
  <button style="width:100%" data-ui="click:go" data-ui-args="[&quot;home&quot;]">بازگشت به خانه</button>
  </main>`;
}
function bindForms(){
  const ppf=$('#pinForm');
  if(ppf)ppf.onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(ppf).entries());
    if(faDigits(data.pin||'')!==faDigits(data.pin2||'')){toast('پین و تکرارش یکی نیست','error');return;}
    const btn=ppf.querySelector('button.primary'); if(btn)btn.disabled=true;
    try{
      const r=await authPost('/api/auth/set-pin',{pin:faDigits(data.pin||''),current_password:data.current_password});
      if(r.me)S.me=r.me;
      toast('پین ذخیره شد','success'); render();
    }catch(err){ toast(err.message||'ذخیره پین ممکن نشد','error'); }
    finally{ if(btn)btn.disabled=false; }
  };
  document.querySelectorAll('form[data-pin-user]').forEach(f=>{
    f.onsubmit=async e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(f).entries());
      const btn=f.querySelector('button'); if(btn)btn.disabled=true;
      try{
        await authPost('/api/auth/admin-set-pin',{userId:f.dataset.pinUser,pin:faDigits(data.pin||'')});
        toast('پین کاربر ذخیره شد','success'); await load();
      }catch(err){ toast(err.message||'ذخیره ممکن نشد','error'); if(btn)btn.disabled=false; }
    };
  });
  const ucp=$('#userChangePassword');
  if(ucp)ucp.onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(ucp).entries());
    if(String(data.new_password||'').length<8){toast('رمز جدید باید دست‌کم ۸ نویسه باشد','error');return;}
    if(data.new_password!==data.confirm_password){toast('رمز جدید و تکرار آن یکسان نیست','error');return;}
    if(data.new_password===data.current_password){toast('رمز جدید باید با رمز فعلی فرق داشته باشد','error');return;}
    const btn=ucp.querySelector('button.primary'); if(btn)btn.disabled=true;
    try{
      await authPost('/api/auth/change-password',{current_password:data.current_password,new_password:data.new_password});
      toast('رمز عبور با موفقیت تغییر کرد','success');
      ucp.reset();
    }catch(err){
      toast(err.message||'تغییر رمز عبور ممکن نشد','error');
    }finally{
      if(btn)btn.disabled=false;
    }
  };
  document.querySelectorAll('form[data-action]').forEach(form=>{
    form.onsubmit=async e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(form).entries());
      const act=form.dataset.action;
      let confirmMsg=form.dataset.confirm||'';
      if(!confirmMsg&&act.endsWith('.delete'))confirmMsg='این مورد حذف شود؟';
      if(!confirmMsg&&act==='user.resetPassword')confirmMsg='رمز این شخص بازنشانی شود؟';
      if(!confirmMsg&&act==='backup.restore')confirmMsg='اطلاعات فعلی با این پشتیبان جایگزین شود؟';
      if(!confirmMsg&&act==='user.update'&&String(data.is_active)==='0')confirmMsg='دسترسی این شخص قطع شود؟ همان لحظه از اپ بیرون می‌افتد.';
      const del=act.endsWith('.delete');
      if(confirmMsg&&!await showConfirmModal({title:del?'تأیید حذف':'تأیید',message:confirmMsg,confirmText:del?'حذف':'تأیید',danger:del}))return;
      for(const k of ['work_date','period_ym','sent_date','pay_date','exp_date','att_date','note_date','date']) if(data[k]!==undefined)data[k]=faDigits(data[k]).trim().replace(/\//g,'-');
      for(const k of ['price','amount','expected_count','count','start','partner_slot','is_active']) if(data[k]!==undefined&&data[k]!=='')data[k]=num(data[k]);
      if(data.weight_kg!==undefined)data.weight_kg=num(data.weight_kg);
      for(const k of ['phase_id','priority_id','project_id','invoice_id']) if(data[k]==='')data[k]=null;
      const btn=form.querySelector('button[type="submit"],button.primary:not([type="button"]),button:not([type="button"])'); const btnHtml=btn?btn.innerHTML:''; if(btn){btn.disabled=true;btn.textContent='در حال ثبت…';}
      const hasPendingPhotos=form.dataset.action==='column.create'&&pendingColumnPhotos.length>0;
      try{
        const res=await action(form.dataset.action,data,{suppressSuccessToast:hasPendingPhotos,backgroundLoad:form.dataset.action==='column.create'});
        if(form.dataset.action==='column.create'){
          const savedColumnId=res&&res.id?res.id:null;
          const toUpload=hasPendingPhotos?pendingColumnPhotos.slice():[];
          if(savedColumnId){
            editingColumnId=null; regFormDirty=false;
            safeSetStorage('lastColumn',JSON.stringify({project_id:data.project_id,phase_id:data.phase_id,priority_id:data.priority_id,work_date:data.work_date}));
            quickRegisterDate='';
            page='register';
            // Clear the pending photos BEFORE render(): with photos still
            // queued, regFormPreserveNeeded() kept the just-submitted filled
            // form alive, so the next entry started from the previous
            // code/weight (risk of a wrong or duplicate registration). The
            // copies in toUpload are queued durably right below.
            pendingColumnPhotos=[];
            render();
            if(toUpload.length){
              // Queue durably first: closing the app mid-upload must not lose photos.
              const queuedItems=await queueColumnPhotos(savedColumnId,toUpload);
              if(!queuedItems){
                pendingColumnPhotos=toUpload;
                toast('ستون ثبت شد ولی ذخیره عکس‌ها روی گوشی ممکن نشد؛ برنامه را نبندید و دوباره تلاش کنید','error');
              }else{
                renderFormPhotoPreviews(null);
                if(res.queued){
                  toast('ستون و عکس‌ها آفلاین ذخیره شدند؛ با اتصال اینترنت خودشان ارسال می‌شوند');
                }else{
                  toast('در حال آپلود '+fmt(toUpload.length)+' عکس…');
                  await flushPhotoQueue();
                  const mine=photoQueue().filter(i=>queuedItems.some(q=>q.key===i.key)).length;
                  if(!mine) toast('ستون و '+fmt(toUpload.length)+' عکس ثبت شد','success');
                  else toast('ستون ثبت شد ولی '+fmt(mine)+' عکس هنوز آپلود نشده و در صف ارسال مانده است؛ با اتصال اینترنت خودش ارسال می‌شود','error');
                }
              }
            }
          }else if(hasPendingPhotos){
            // No id to attach the photos to (busy/offline-save failed): keep
            // the form and its photos intact so nothing is silently lost.
            toast('ستون ثبت نشد؛ عکس‌ها نگه داشته شدند','error');
          }else{
            editingColumnId=null; regFormDirty=false;
            safeSetStorage('lastColumn',JSON.stringify({project_id:data.project_id,phase_id:data.phase_id,priority_id:data.priority_id,work_date:data.work_date}));
            quickRegisterDate='';
            page='register';
            pendingColumnPhotos=[];
            render();
          }
        }else if(form.dataset.action==='column.update'){ editingColumnId=null; regFormDirty=false; render(); }
      }catch(_){} finally { if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=btnHtml;} }
    };
  });
  const cp=$('#colProject'),cph=$('#colPhase'),cpr=$('#colPriority');
  if(cp){
    const form=$('#columnForm');
    const editColId=form?.querySelector('input[name="id"]')?.value||null;
    const inpTake=$('#inputTakePhoto'), inpGal=$('#inputGalleryPhoto');
    if(inpTake) inpTake.onchange=async()=>{const files=Array.from(inpTake.files||[]);inpTake.value='';await handleColumnPhotoFiles(files,editColId);};
    if(inpGal) inpGal.onchange=async()=>{const files=Array.from(inpGal.files||[]);inpGal.value='';await handleColumnPhotoFiles(files,editColId);};
    renderFormPhotoPreviews(editColId);
    const phaseBox=$('#addPhaseBox'), prioBox=$('#addPriorityBox');
    const captureColumnDraft=()=>({
      editId:form?.querySelector('input[name="id"]')?.value||null,
      project_id:cp.value||'',
      phase_id:cph.value||'',
      priority_id:cpr.value||'',
      code:form?.querySelector('[name="code"]')?.value||'',
      weight_kg:form?.querySelector('[name="weight_kg"]')?.value||'',
      work_date:form?.querySelector('[name="work_date"]')?.value||'',
      status:form?.querySelector('[name="status"]')?.value||'assembled'
    });
    const restoreRegisterWithDraft=draft=>{
      const editObj=draft.editId?S.columns.find(x=>x.id===draft.editId):null;
      $('#app').innerHTML=offlineBanner()+registerPage(editObj,draft);
      bindForms();
    };
    const editColOrig=editColId?S.columns.find(x=>x.id===editColId):null;
    const updateLive=()=>{const p=findProject(cp.value);const rate=(editColOrig&&cp.value===editColOrig.project_id)?Number(editColOrig.price_per_kg||0):Number(p?.price_per_kg||0);const w=num(document.querySelector('[name=weight_kg]')?.value||0);$('#liveAmount').textContent=rate&&w?fmt(Math.round(w*rate))+' تومان':'—';};
    const shapeCodeEl=$('#ownerColShapeCode'), shapeCodeInp=form?.querySelector('[name="code"]');
    const updateShapeCode=()=>{if(shapeCodeEl&&shapeCodeInp)shapeCodeEl.textContent=(shapeCodeInp.value||'').trim()||'ستون جدید';};
    if(shapeCodeInp){shapeCodeInp.addEventListener('input',updateShapeCode);updateShapeCode();}
    cp.onchange=()=>{cph.innerHTML='<option value="">بدون فاز</option>'+options(S.phases.filter(p=>p.project_id===cp.value));cpr.innerHTML='<option value="">بدون اولویت</option>';if(prioBox)prioBox.hidden=true;updateLive();};
    cph.onchange=()=>{cpr.innerHTML='<option value="">بدون اولویت</option>'+options(S.priorities.filter(p=>p.phase_id===cph.value));if(prioBox&&!cph.value)prioBox.hidden=true;};
    document.querySelector('[name=weight_kg]').oninput=updateLive; updateLive();
    bindCodeAutocomplete();

    const togglePhaseBtn=$('#toggleAddPhase'), savePhaseBtn=$('#saveNewPhase'), cancelPhaseBtn=$('#cancelNewPhase'), newPhaseInput=$('#newPhaseName');
    if(togglePhaseBtn&&phaseBox){
      togglePhaseBtn.onclick=()=>{
        if(!cp.value){toast('ابتدا یک پروژه انتخاب کنید','error');return;}
        const opening=phaseBox.hidden;
        if(prioBox)prioBox.hidden=true;
        phaseBox.hidden=!opening;
        if(opening){newPhaseInput.value='';newPhaseInput.focus();}
      };
      cancelPhaseBtn.onclick=()=>{phaseBox.hidden=true;newPhaseInput.value='';};
      newPhaseInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();savePhaseBtn.click();}else if(e.key==='Escape'){e.preventDefault();cancelPhaseBtn.click();}};
      savePhaseBtn.onclick=async()=>{
        if(!cp.value){toast('ابتدا یک پروژه انتخاب کنید','error');return;}
        const name=(newPhaseInput.value||'').trim();
        if(!name){toast('نام فاز را وارد کنید','error');newPhaseInput.focus();return;}
        const draft=captureColumnDraft();
        savePhaseBtn.disabled=true;
        try{
          const res=await action('phase.create',{project_id:cp.value,name});
          const newId=res?.id||S.phases.filter(p=>p.project_id===draft.project_id&&p.name===name).slice(-1)[0]?.id||'';
          draft.phase_id=newId;
          draft.priority_id='';
          restoreRegisterWithDraft(draft);
        }catch(_){savePhaseBtn.disabled=false;}
      };
    }

    const togglePrioBtn=$('#toggleAddPriority'), savePrioBtn=$('#saveNewPriority'), cancelPrioBtn=$('#cancelNewPriority'), newPrioInput=$('#newPriorityName');
    if(togglePrioBtn&&prioBox){
      togglePrioBtn.onclick=()=>{
        if(!cph.value){toast('ابتدا یک فاز انتخاب کنید','error');return;}
        const opening=prioBox.hidden;
        if(phaseBox)phaseBox.hidden=true;
        prioBox.hidden=!opening;
        if(opening){newPrioInput.value='';newPrioInput.focus();}
      };
      cancelPrioBtn.onclick=()=>{prioBox.hidden=true;newPrioInput.value='';};
      newPrioInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();savePrioBtn.click();}else if(e.key==='Escape'){e.preventDefault();cancelPrioBtn.click();}};
      savePrioBtn.onclick=async()=>{
        if(!cph.value){toast('ابتدا یک فاز انتخاب کنید','error');return;}
        const name=(newPrioInput.value||'').trim();
        if(!name){toast('نام اولویت را وارد کنید','error');newPrioInput.focus();return;}
        const draft=captureColumnDraft();
        savePrioBtn.disabled=true;
        try{
          const res=await action('priority.create',{phase_id:cph.value,name});
          const newId=res?.id||S.priorities.filter(p=>p.phase_id===draft.phase_id&&p.name===name).slice(-1)[0]?.id||'';
          draft.priority_id=newId;
          restoreRegisterWithDraft(draft);
        }catch(_){savePrioBtn.disabled=false;}
      };
    }
  }
}

// ===================== v38: instant part-code autocomplete on «ثبت ستون» =====================
function acRegisteredCounts(pid){
  // One pass over the columns instead of one full scan per part per keystroke.
  const counts=new Map();
  for(const c of (S&&Array.isArray(S.columns)?S.columns:[])){
    if(c.project_id!==pid) continue;
    const k=normalizeCode(c.code_norm||c.code);
    counts.set(k,(counts.get(k)||0)+1);
  }
  return counts;
}
function acPartInfo(pid,p,counts){
  const reg=counts?counts.get(normalizeCode(p.code))||0:registeredCountForCode(pid,p.code);
  const qty=Math.max(1,Number(p.total_qty||1));
  return {reg,qty,left:Math.max(0,qty-reg),done:reg>=qty};
}
function acSpecText(p){ return [p.part_type,p.description].map(x=>String(x||'').trim()).filter(Boolean).join(' — '); }
function acRemainText(info){ return info.done?'تکمیل‌شده':'باقیمانده '+fmt(info.left)+' از '+fmt(info.qty); }
function acWeightText(p){ return fmt(Math.round(Number(p.unit_weight_kg||0)*1000)/1000)+' کیلو'; }
function acWeightInputValue(p){ const n=Math.round(Number(p.unit_weight_kg||0)*1000)/1000; return Number.isFinite(n)&&n>0?String(n):''; }
function acSuggestions(pid,query){
  const counts=acRegisteredCounts(pid);
  const all=partsOfProject(pid).map((p,i)=>({p,i,info:acPartInfo(pid,p,counts)}));
  const q=normalizeCode(query||'');
  const byDone=(a,b)=>(a.info.done-b.info.done)||(a.i-b.i);
  if(!q){
    const open=all.filter(x=>!x.info.done), done=all.filter(x=>x.info.done);
    return open.concat(done).slice(0,10);
  }
  const tier=x=>{
    const c=normalizeCode(x.p.code);
    if(c===q) return 0;
    if(c.startsWith(q)) return 1;
    if(c.includes(q)) return 2;
    if(normalizeCode(x.p.part_type||'').includes(q)||normalizeCode(x.p.description||'').includes(q)) return 3;
    return -1;
  };
  return all.map(x=>({...x,t:tier(x)})).filter(x=>x.t>=0).sort((a,b)=>(a.t-b.t)||byDone(a,b)).slice(0,10);
}
function bindCodeAutocomplete(){
  const form=$('#columnForm'), cp=$('#colProject'), inp=$('#colCode');
  const list=$('#codeAcList'), chip=$('#codeAcMatched'), note=$('#colNote');
  const wEl=form?form.querySelector('[name="weight_kg"]'):null;
  if(!form||!cp||!inp||!list||!chip||!wEl) return;
  let items=[], active=-1, autoPart=null, weightTouched=false, suppressFocusOpen=false;
  const noteEditable=()=>note&&(note.dataset.orig!=='1'||note.dataset.autofilled==='1'||!note.value);
  const close=()=>{ list.hidden=true; active=-1; inp.setAttribute('aria-expanded','false'); inp.removeAttribute('aria-activedescendant'); };
  const hideChip=()=>{ chip.hidden=true; chip.textContent=''; };
  const showChip=p=>{
    const info=acPartInfo(cp.value,p), spec=acSpecText(p);
    chip.textContent='✓ از فهرست قطعات پر شد • '+acWeightText(p)+' • '+acRemainText(info)+(spec?' • '+spec:'');
    chip.hidden=false;
  };
  const flash=()=>{ wEl.classList.remove('field-flash'); void wEl.offsetWidth; wEl.classList.add('field-flash'); setTimeout(()=>wEl.classList.remove('field-flash'),800); };
  const render=()=>{
    items=acSuggestions(cp.value,inp.value);
    active=-1; inp.removeAttribute('aria-activedescendant');
    if(!partsOfProject(cp.value).length){ close(); return; }
    if(!items.length){
      list.innerHTML='<div class="ac-empty">در فهرست قطعات این پروژه نیست؛ با همین کد به‌صورت دستی ثبت می‌شود.</div>';
    }else{
      list.innerHTML=items.map((x,k)=>{
        const spec=acSpecText(x.p);
        return '<button type="button" class="ac-item" role="option" aria-selected="false" id="codeAcOpt'+k+'" data-ac-idx="'+k+'" tabindex="-1">'
          +'<span class="ac-item-top"><bdi dir="ltr" class="num-ltr ac-code">'+esc(x.p.code)+'</bdi><span class="ac-weight">'+acWeightText(x.p)+'</span></span>'
          +'<span class="ac-item-sub"><span class="ac-spec">'+esc(spec||'—')+'</span><span class="ac-badge '+(x.info.done?'ac-badge-done':'ac-badge-left')+'">'+acRemainText(x.info)+'</span></span>'
          +'</button>';
      }).join('');
    }
    list.hidden=false; inp.setAttribute('aria-expanded','true');
  };
  const setActive=k=>{
    const opts=[...list.querySelectorAll('.ac-item')]; if(!opts.length) return;
    active=(k+opts.length)%opts.length;
    opts.forEach((o,i)=>o.setAttribute('aria-selected',i===active?'true':'false'));
    inp.setAttribute('aria-activedescendant',opts[active].id);
    try{ opts[active].scrollIntoView({block:'nearest'}); }catch(_){}
  };
  // explicit=true: user picked from the list (always apply weight). explicit=false: exact typed match (never fight a manual weight).
  const apply=(p,explicit)=>{
    inp.value=p.code;
    const _shapeCode=document.getElementById('ownerColShapeCode'); if(_shapeCode)_shapeCode.textContent=inp.value||'ستون جدید';
    const wv=acWeightInputValue(p);
    if(wv&&(explicit||!weightTouched||!String(wEl.value).trim())){
      if(wEl.value!==wv){ wEl.value=wv; flash(); }
      weightTouched=false;
    }
    if(note&&noteEditable()){
      const spec=acSpecText(p);
      if(spec||note.dataset.autofilled==='1'){ note.value=spec; if(spec) note.dataset.autofilled='1'; else delete note.dataset.autofilled; }
    }
    autoPart=p;
    showChip(p);
    wEl.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const exactMatch=()=>{
    const q=normalizeCode(inp.value); if(!q) return null;
    return partsOfProject(cp.value).find(p=>normalizeCode(p.code)===q)||null;
  };
  const tryExact=()=>{
    const m=exactMatch();
    if(m){ if(!(autoPart&&Number(autoPart.id)===Number(m.id))) apply(m,false); else showChip(m); }
    else { autoPart=null; hideChip(); }
  };
  inp.addEventListener('focus',()=>{ if(suppressFocusOpen){ suppressFocusOpen=false; return; } render(); });
  inp.addEventListener('click',()=>{ if(list.hidden) render(); });
  inp.addEventListener('input',()=>{
    if(autoPart&&normalizeCode(inp.value)!==normalizeCode(autoPart.code)){ autoPart=null; hideChip(); }
    tryExact();
    render();
  });
  inp.addEventListener('blur',()=>{ setTimeout(()=>{ if(document.activeElement!==inp){ close(); tryExact(); } },120); });
  inp.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      if(list.hidden) render();
      setActive(e.key==='ArrowDown'?active+1:(active<0?items.length-1:active-1));
    }else if(e.key==='Enter'){
      if(!list.hidden&&active>=0&&items[active]){ e.preventDefault(); apply(items[active].p,true); close(); }
      else if(!list.hidden){ close(); tryExact(); }
    }else if(e.key==='Escape'){
      if(!list.hidden){ e.preventDefault(); e.stopPropagation(); close(); }
    }else if(e.key==='Tab'){ close(); }
  });
  // pointerdown/mousedown + preventDefault keeps focus in the input, so mobile taps are never swallowed by blur.
  list.addEventListener('pointerdown',e=>{ e.preventDefault(); });
  list.addEventListener('mousedown',e=>{ e.preventDefault(); });
  list.addEventListener('click',e=>{
    const b=e.target.closest('.ac-item'); if(!b) return;
    const x=items[Number(b.dataset.acIdx)]; if(!x) return;
    e.preventDefault();
    apply(x.p,true); close();
    suppressFocusOpen=true; try{ inp.focus({preventScroll:true}); }catch(_){}
    setTimeout(()=>{ suppressFocusOpen=false; },0);
  });
  wEl.addEventListener('input',e=>{ if(e.isTrusted) weightTouched=true; });
  cp.addEventListener('change',()=>{
    close(); hideChip(); autoPart=null; weightTouched=false;
    if(note&&note.dataset.autofilled==='1'){ note.value=''; delete note.dataset.autofilled; }
    tryExact();
  });
  document.addEventListener('pointerdown',e=>{ if(!list.hidden&&!e.target.closest('#codeAcWrap')) close(); },true);
  // Editing an existing column whose code is in the parts list: show the chip only, never change saved values.
  if(inp.value){ const m=exactMatch(); if(m){ autoPart=m; weightTouched=true; showChip(m); } }
}

// v14: PWA install prompt & guide
let deferredInstallPrompt=null;
let pwaInstalled=false;
const APK_BANNER_KEY='rasin_apk_banner_dismissed';
let installBannerDismissed=(()=>{try{return localStorage.getItem(APK_BANNER_KEY)==='1';}catch{return false;}})();
function isStandaloneMode(){
  return (window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)
    ||(window.matchMedia&&window.matchMedia('(display-mode: fullscreen)').matches)
    ||window.navigator.standalone===true
    ||/;\s*wv\)|RasinSaze/i.test(navigator.userAgent||'');
}
function isIosDevice(){
  return /iphone|ipad|ipod/i.test(navigator.userAgent||'')
    ||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
}
// The Android APK is a WebView shell whose file chooser always opens the
// gallery (ACTION_GET_CONTENT) and ignores capture="environment", and it
// has no CAMERA permission for getUserMedia either. In a real browser or
// the installed PWA the same capture input opens the rear camera directly,
// so only warn inside the WebView and point to the working path.
function isAndroidWebViewApp(){
  return /;\s*wv\)/i.test(navigator.userAgent||'');
}

// APK download: the installed old APK (2.0) is a WebView shell WITHOUT a
// DownloadListener, so a plain <a download> to an attachment response dies
// silently inside it (Hasan tapped «دانلود نسخه‌ی جدید» and nothing came).
// Inside the WebView we therefore hand the file to the phone browser with
// an Android intent:// VIEW link, and always offer a help modal with the
// direct address + copy button as a guaranteed fallback. In a real browser
// / PWA the plain same-origin download link works as before.
function apkDownloadUrl(){ return location.origin+'/rasin-saze.apk?v=3.4'; }
function apkDownloadHref(){
  if(!isAndroidWebViewApp()) return '/rasin-saze.apk?v=3.4';
  const u=new URL(apkDownloadUrl());
  return 'intent://'+u.host+u.pathname+u.search
    +'#Intent;scheme=https;action=android.intent.action.VIEW'
    +';S.browser_fallback_url='+encodeURIComponent(apkDownloadUrl())+';end';
}
function apkDownloadAttrs(){
  return 'href="'+apkDownloadHref()+'"'+(isAndroidWebViewApp()?'':' download="rasin-saze.apk"');
}
window.copyApkDownloadLink=async()=>{
  try{ await navigator.clipboard.writeText(apkDownloadUrl()); toast('لینک دانلود کپی شد؛ در Chrome بچسبانید','success'); }
  catch{ toast('کپی نشد؛ آدرس را دستی در Chrome بنویسید','error'); }
};
// Visible feedback the moment a download button is tapped: inside the old
// APK nothing appears at the top of the phone until the browser takes over,
// so say exactly that and keep the copy-link fallback in front of the user.
window.apkDownloadFeedback=()=>{
  const msg=isAndroidWebViewApp()
    ?'دانلود به مرورگر گوشی سپرده شد؛ بالای صفحه‌ی گوشی نشانه‌ی دانلود را ببینید. اگر مرورگر باز نشد، «کپی لینک دانلود» را بزنید و در Chrome بچسبانید.'
    :'دانلود شروع شد؛ بالای صفحه‌ی گوشی یا در اعلان‌ها نشانه‌ی دانلود را ببینید.';
  toast(msg,'success');
  const st=document.getElementById('apkDlStatus');
  if(st){ st.textContent=msg; st.style.display='block'; }
};
window.openApkDownloadHelp=()=>{
  openModal(`
    <div class="row" style="margin-bottom:10px"><h2 style="margin:0">دانلود نسخه‌ی جدید برنامه (APK ۳.۴)</h2><button type="button" class="fixed" data-ui="click:closeModal">بستن</button></div>
    <p class="muted" style="margin-top:0">نسخه‌ی فعلی برنامه روی گوشی دانلود فایل را خودش انجام نمی‌دهد؛ دکمه‌ی زیر دانلود را به مرورگر گوشی می‌سپارد.</p>
    <div style="margin:12px 0"><a class="btn primary" style="width:100%" href="${apkDownloadHref()}" data-ui="click:apkDownloadFeedback">دانلود با مرورگر گوشی</a></div>
    <p id="apkDlStatus" class="muted" style="display:none;font-size:13px"></p>
    <p class="muted" style="font-size:13px">اگر چیزی دانلود نشد: دکمه‌ی «کپی لینک دانلود» را بزنید، Chrome را باز کنید، لینک را در نوار آدرس بچسبانید و دانلود و نصب کنید. اگر نصب روی نسخه‌ی قبلی نشد، اول نسخه‌ی قبلی را حذف کنید؛ داده‌ها روی سرور است و پاک نمی‌شود.</p>
    <div class="muted" style="font-size:13px;direction:ltr;text-align:left;word-break:break-all">${apkDownloadUrl()}</div>
    <div style="margin:12px 0"><button type="button" style="width:100%" data-ui="click:copyApkDownloadLink">کپی لینک دانلود</button></div>
  `);
};

function cameraWebViewHintHtml(){
  if(!isAndroidWebViewApp()) return '';
  return `<div class="camera-webview-hint" role="note">در نسخه APK دکمه دوربین گالری را باز می‌کند و عکاسی مستقیم ندارد. برای عکس گرفتن مستقیم، برنامه را در Chrome باز کنید یا نسخه نصب‌شده روی صفحه اصلی گوشی را استفاده کنید؛ یا اول با دوربین گوشی عکس بگیرید و بعد از «انتخاب از گالری» ثبت کنید.</div>`;
}

// --- Web Push (notifications even when the app is closed) ---
// Permission is requested ONLY from the explicit "فعال‌کردن اعلان‌ها" button
// click below, never automatically. The subscription is stored server-side
// (D1) so the Worker can push while the app is closed; the service worker
// shows it and opens the related page on click.
const PUSH_OPT_OUT_KEY='rasinPushOptOut';
const PUSH_BANNER_KEY='rasinPushBannerDismissed';
let pushUi={checked:false,subscribed:false,busy:false};

// Native Android notifications inside the APK shell: the shell exposes
// window.RasinNative and polls /api/notifications in the background with
// the user's own session cookie (no Firebase / third-party push service).
// Polling runs about every 15 minutes, so a notification can arrive with
// up to ~15 minutes delay; that is the honest limit of the free route.
function nativeNotifyBridge(){
  try{ return (window.RasinNative&&typeof window.RasinNative.notificationState==='function')?window.RasinNative:null; }catch{ return null; }
}
function nativeNotifyState(){
  const b=nativeNotifyBridge(); if(!b)return null;
  try{ return JSON.parse(b.notificationState()); }catch{ return null; }
}
function nativeNotifyCardHtml(){
  const st=nativeNotifyState()||{};
  if(st.permission==='denied'){
    return `<div class="card"><h2>اعلان‌ها</h2>
      <p class="muted">اجازه اعلان برای برنامه داده نشده است. برای فعال‌کردن، در تنظیمات گوشی ← برنامه‌ها ← Rasin Sazeh ← اعلان‌ها اجازه را روشن کن و بعد همین‌جا دکمه فعال‌کردن را بزن.</p>
      <button class="primary" style="width:100%" data-ui="click:uiEnableNativeNotify">فعال‌کردن اعلان‌ها</button></div>`;
  }
  if(st.enabled&&st.permission==='granted'){
    return `<div class="card"><h2>اعلان‌ها</h2>
      <p class="muted">اعلان روی این گوشی فعال است؛ ثبت ستون تازه و حضور و غیاب حتی وقتی برنامه بسته باشد می‌رسد. بررسی خودکار حدود هر ۱۵ دقیقه انجام می‌شود، پس ممکن است اعلان کمی با تأخیر برسد.</p>
      <button class="primary" style="width:100%" data-ui="click:uiTestNativeNotify">ارسال اعلان آزمایشی</button>
      <button style="width:100%;margin-top:10px" data-ui="click:uiDisableNativeNotify">خاموش‌کردن اعلان این گوشی</button></div>`;
  }
  return `<div class="card"><h2>اعلان‌ها</h2>
    <p class="muted">با فعال‌کردن اعلان، ثبت ستون تازه و حضور و غیاب حتی وقتی برنامه بسته است روی همین گوشی می‌رسد. بررسی خودکار حدود هر ۱۵ دقیقه انجام می‌شود، پس ممکن است اعلان کمی با تأخیر برسد. اجازه فقط با زدن همین دکمه از تو گرفته می‌شود.</p>
    <button class="primary" style="width:100%;min-height:52px;font-size:17px" data-ui="click:uiEnableNativeNotify">${st.checking?'در حال بررسی…':'فعال‌کردن اعلان‌ها'}</button></div>`;
}
window.onNativeNotificationState=()=>{ if(page==='settings'||page==='home')render(); };
function pushSupported(){
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
function pushUrlB64ToUint8(base64){
  const padding='='.repeat((4-base64.length%4)%4);
  const raw=atob((base64+padding).replace(/-/g,'+').replace(/_/g,'/'));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function pushRegistration(){
  let reg=await navigator.serviceWorker.getRegistration('/');
  if(!reg) reg=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
  return await navigator.serviceWorker.ready;
}
async function refreshPushState(){
  if(!pushSupported()){pushUi.checked=true;return;}
  try{
    const reg=await pushRegistration();
    const sub=await reg.pushManager.getSubscription();
    const subscribed=!!sub;
    if(!pushUi.checked||subscribed!==pushUi.subscribed){
      pushUi.checked=true;pushUi.subscribed=subscribed;
      if(page==='settings')render();
    }
  }catch{pushUi.checked=true;}
}
function pushCardHtml(){
  if(nativeNotifyBridge())return nativeNotifyCardHtml();
  if(!pushSupported()){
    const iosHint=isIosDevice()&&!isStandaloneMode()
      ?'در آیفون اول برنامه را با Share ← Add to Home Screen نصب کن، بعد از داخل همان برنامه نصب‌شده اعلان را فعال کن.'
      :'این مرورگر اعلان Push را پشتیبانی نمی‌کند؛ با Chrome یا Edge به‌روز، یا برنامه نصب‌شده روی صفحه اصلی امتحان کن.';
    return `<div class="card"><h2>اعلان‌ها</h2><p class="muted">${iosHint}</p></div>`;
  }
  if(S.push&&S.push.enabled===false){
    return `<div class="card"><h2>اعلان‌ها</h2><p class="muted">اعلان روی سرور فعال نشده است؛ بقیه برنامه بدون مشکل کار می‌کند.</p></div>`;
  }
  const permission=Notification.permission;
  if(permission==='denied'){
    return `<div class="card"><h2>اعلان‌ها</h2>
      <p class="muted">اجازه اعلان برای این برنامه در مرورگر رد شده است. برای فعال‌کردن، در تنظیمات مرورگر ← اعلان‌ها (Notifications) اجازه «رصین سازه» را روی Allow بگذار و بعد همین‌جا دکمه فعال‌کردن را بزن.</p>
      <button class="primary" style="width:100%" data-ui="click:uiEnablePush">فعال‌کردن اعلان‌ها</button></div>`;
  }
  if(pushUi.subscribed&&permission==='granted'){
    const devices=Number(S.push&&S.push.devices||0);
    return `<div class="card"><h2>اعلان‌ها</h2>
      <p class="muted">اعلان روی این دستگاه فعال است؛ ثبت ستون تازه و حضور و غیاب حتی وقتی برنامه بسته باشد می‌رسد.${devices>1?' ('+fmt(devices)+' دستگاه فعال)':''}</p>
      <button class="primary" style="width:100%" data-ui="click:uiTestPush">ارسال اعلان آزمایشی</button>
      <button style="width:100%;margin-top:10px" data-ui="click:uiDisablePush">خاموش‌کردن اعلان این دستگاه</button>
      <button style="width:100%;margin-top:10px" data-ui="click:uiDisablePushAll">خاموش‌کردن اعلان همه دستگاه‌ها</button></div>`;
  }
  return `<div class="card"><h2>اعلان‌ها</h2>
    <p class="muted">با فعال‌کردن اعلان، ثبت ستون تازه و حضور و غیاب حتی وقتی برنامه بسته است روی همین دستگاه می‌رسد. اجازه فقط با زدن همین دکمه از تو گرفته می‌شود.</p>
    <button class="primary" style="width:100%;min-height:52px;font-size:17px" data-ui="click:uiEnablePush" ${pushUi.busy?'disabled':''}>${pushUi.busy?'در حال فعال‌کردن…':'فعال‌کردن اعلان‌ها'}</button></div>`;
}
function pushHomeCard(){
  if(nativeNotifyBridge()){
    const st=nativeNotifyState()||{};
    if(st.enabled||st.permission!=='default')return '';
    try{if(localStorage.getItem(PUSH_BANNER_KEY)==='1')return '';}catch{}
    return `<div class="card row" style="align-items:center">
      <div><b>اعلان‌ها را فعال کن</b><br><span class="muted">ستون تازه و حضور و غیاب، حتی وقتی برنامه بسته است.</span></div>
      <button class="fixed primary" data-ui="click:uiEnableNativeNotify">فعال‌کردن اعلان‌ها</button>
      <button class="fixed" data-ui="click:uiDismissPushBanner" aria-label="بستن">×</button>
    </div>`;
  }
  if(!pushSupported()||Notification.permission!=='default')return '';
  if(S.push&&S.push.enabled===false)return '';
  try{if(localStorage.getItem(PUSH_BANNER_KEY)==='1')return '';}catch{}
  return `<div class="card row" style="align-items:center">
    <div><b>اعلان‌ها را فعال کن</b><br><span class="muted">ستون تازه و حضور و غیاب، حتی وقتی برنامه بسته است.</span></div>
    <button class="fixed primary" data-ui="click:uiEnablePush">فعال‌کردن اعلان‌ها</button>
    <button class="fixed" data-ui="click:uiDismissPushBanner" aria-label="بستن">×</button>
  </div>`;
}
async function enablePush(){
  if(pushUi.busy)return;
  if(!pushSupported()){toast('این مرورگر اعلان را پشتیبانی نمی‌کند','error');return;}
  pushUi.busy=true;if(page==='settings')render();
  try{
    // Permission prompt: only here, directly from the user's button click.
    const permission=await Notification.requestPermission();
    if(permission!=='granted'){
      toast('اجازه اعلان داده نشد؛ از تنظیمات مرورگر می‌توانی فعالش کنی','error');
      return;
    }
    const reg=await pushRegistration();
    let publicKey=S.push&&S.push.publicKey;
    if(!publicKey){
      const r=await fetchTimeout('/api/push/status',{headers:{'x-box-app':'1'},cache:'no-store'});
      const d=await r.json().catch(()=>({}));
      publicKey=d.push&&d.push.publicKey;
    }
    if(!publicKey)throw new Error('کلید اعلان از سرور نیامد');
    let sub=await reg.pushManager.getSubscription();
    if(sub){
      const currentKey=sub.options&&sub.options.applicationServerKey
        ?btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,''):'';
      if(currentKey&&currentKey!==publicKey){await sub.unsubscribe();sub=null;}
    }
    if(!sub){
      sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushUrlB64ToUint8(publicKey)});
    }
    await authPost('/api/push/subscribe',{subscription:sub.toJSON()});
    try{localStorage.removeItem(PUSH_OPT_OUT_KEY);}catch{}
    pushUi.subscribed=true;pushUi.checked=true;
    toast('اعلان‌ها فعال شد','success');
    // Immediate proof on this device.
    await authPost('/api/push/test',{}).catch(()=>{});
    await load();
  }catch(err){
    toast(err.message||'فعال‌کردن اعلان ممکن نشد','error');
  }finally{
    pushUi.busy=false;if(page==='settings')render();
  }
}
async function disablePush(all){
  try{
    const reg=await pushRegistration();
    const sub=await reg.pushManager.getSubscription();
    if(all){
      await authPost('/api/push/unsubscribe',{all:true});
    }else if(sub){
      await authPost('/api/push/unsubscribe',{endpoint:sub.endpoint});
    }
    if(sub)await sub.unsubscribe().catch(()=>{});
    try{localStorage.setItem(PUSH_OPT_OUT_KEY,'1');}catch{}
    pushUi.subscribed=false;
    toast(all?'اعلان همه دستگاه‌ها خاموش شد':'اعلان این دستگاه خاموش شد','success');
    await load();
  }catch(err){toast(err.message||'خاموش‌کردن اعلان ممکن نشد','error');}
}
// Silent repair only: permission was already granted and the user has not
// opted out on this device, so re-create/sync the subscription if the server
// key rotated or the row was lost. Never prompts.
async function syncPushSubscription(){
  try{
    if(!S||!pushSupported()||Notification.permission!=='granted')return;
    if(S.push&&(S.push.enabled===false||S.push.prefEnabled===false))return;
    try{if(localStorage.getItem(PUSH_OPT_OUT_KEY)==='1')return;}catch{}
    const publicKey=S.push&&S.push.publicKey;
    if(!publicKey)return;
    const reg=await pushRegistration();
    let sub=await reg.pushManager.getSubscription();
    if(sub){
      const currentKey=sub.options&&sub.options.applicationServerKey
        ?btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,''):'';
      if(currentKey&&currentKey!==publicKey){await sub.unsubscribe();sub=null;}
    }
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushUrlB64ToUint8(publicKey)});
    await authPost('/api/push/subscribe',{subscription:sub.toJSON()});
    pushUi.subscribed=true;pushUi.checked=true;
  }catch{}
}

function pwaInstallCard(alwaysShow=false){
  const alwaysAttr=alwaysShow?' data-always="1"':'';
  // The permanent card (settings / login, alwaysShow) must stay reachable in
  // EVERY environment — inside the APK WebView isStandaloneMode() is true, so
  // hiding it there left the update banner as the only download entry, and
  // that banner disappears once the in-place update is applied (Hasan then
  // had no way to download APK 3.1, so the phone icon/name never changed).
  if(!alwaysShow&&(isStandaloneMode()||pwaInstalled||installBannerDismissed)) return '';
  // v34: Home shows a slim, one-time banner so the dashboard stays in the first view.
  if(!alwaysShow){
    return `<div class="apk-banner no-print" data-pwa-install="1" role="region" aria-label="دانلود اپ اندروید">
      <span class="apk-banner-ic" aria-hidden="true"><svg class="btn-ic" viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v6.5m-3-3 3 3 3-3M10 18.5h4"/></svg></span>
      <span class="apk-banner-text">نصب اپ اندروید رصین سازه</span>
      <a class="apk-banner-dl" ${apkDownloadAttrs()} data-ui="click:apkDownloadFeedback">دانلود APK</a>
      <button type="button" class="apk-banner-x" data-ui="click:dismissInstallBanner" aria-label="بستن و دیگر نشان نده" title="بستن">×</button>
    </div>`;
  }
  const hasNative=!!deferredInstallPrompt;
  const webview=isAndroidWebViewApp();
  const sub='بروزرسانی داخل برنامه فقط نسخه‌ی وب را تازه می‌کند؛ آیکون و نام برنامه روی گوشی (Rasin Sazeh) بعد از دانلود و نصب همین فایل عوض می‌شود. اگر نصب روی نسخه‌ی قبلی نشد، اول نسخه‌ی قبلی را حذف کنید؛ داده‌ها روی سرور است و پاک نمی‌شود.';
  // Inside the old APK a plain download link dies silently, so the button
  // opens the help modal (browser intent + copy-link fallback). In a real
  // browser / installed PWA the direct attachment download starts at once.
  const dlBtn=webview
    ?'<button type="button" class="primary" data-ui="click:openApkDownloadHelp">دانلود نسخه‌ی جدید برنامه (APK ۳.۴)</button>'
    :`<a class="btn primary" ${apkDownloadAttrs()} data-ui="click:apkDownloadFeedback">دانلود نسخه‌ی جدید برنامه (APK ۳.۴)</a>`;
  const installBtn=(!webview&&!isStandaloneMode())
    ?`<button type="button" data-ui="click:triggerPwaInstall">${hasNative?'نصب اپلیکیشن':'راهنمای نصب'}</button>`:'';
  return `<div class="card install-card no-print" data-pwa-install="1"${alwaysAttr}>
    <div class="install-card-info">
      <div class="install-card-title">دانلود نسخه‌ی جدید برنامه (APK ۳.۴)</div>
      <div class="muted" style="font-size:13px">${sub}</div>
    </div>
    <div class="install-card-actions">
      ${dlBtn}
      <button type="button" data-ui="click:copyApkDownloadLink">کپی لینک دانلود</button>
      ${installBtn}
    </div>
  </div>`;
}
function refreshInstallCards(){
  document.querySelectorAll('[data-pwa-install="1"]').forEach(el=>{
    const always=el.dataset.always==='1';
    const html=pwaInstallCard(always);
    if(!html){el.remove();return;}
    const tmp=document.createElement('div');
    tmp.innerHTML=html;
    const next=tmp.firstElementChild;
    if(always)next.dataset.always='1';
    el.replaceWith(next);
  });
}
window.dismissInstallBanner=()=>{installBannerDismissed=true;try{localStorage.setItem(APK_BANNER_KEY,'1');}catch{}refreshInstallCards();};
window.triggerPwaInstall=async()=>{
  if(deferredInstallPrompt){
    const promptEvt=deferredInstallPrompt;
    deferredInstallPrompt=null;
    try{
      await promptEvt.prompt();
      const choice=await promptEvt.userChoice;
      if(choice&&choice.outcome==='accepted'){
        pwaInstalled=true;
        toast('در حال نصب اپلیکیشن رصین سازه…','success');
      }
    }catch{}
    refreshInstallCards();
    return;
  }
  const ios=isIosDevice();
  openModal(`
    <div class="row" style="margin-bottom:10px"><h2 style="margin:0">نصب اپلیکیشن رصین سازه</h2><button type="button" class="fixed" data-ui="click:closeModal">بستن</button></div>
    ${ios?`
      <p class="muted" style="margin-top:0">برای نصب روی آیفون و آیپد (مرورگر Safari):</p>
      <div class="install-guide-step"><span class="install-step-num">۱</span><div>در نوار پایین <b>Safari</b> دکمه <b>اشتراک‌گذاری (Share ⬆️)</b> را بزنید.</div></div>
      <div class="install-guide-step"><span class="install-step-num">۲</span><div>صفحه منو را کمی بالا بکشید و گزینه <b>Add to Home Screen (افزودن به صفحه اصلی)</b> را انتخاب کنید.</div></div>
      <div class="install-guide-step"><span class="install-step-num">۳</span><div>دکمه <b>Add (افزودن)</b> را بزنید تا آیکون «رصین سازه» روی صفحه گوشی قرار بگیرد.</div></div>
    `:`
      <p class="muted" style="margin-top:0">برای نصب روی گوشی اندروید (Chrome / Edge) یا دسکتاپ:</p>
      <div class="install-guide-step"><span class="install-step-num">۱</span><div>دکمه منوی سه‌نقطه (<b>⋮</b>) بالای مرورگر را بزنید.</div></div>
      <div class="install-guide-step"><span class="install-step-num">۲</span><div>گزینه <b>Install app (نصب برنامه)</b> یا <b>Add to Home screen (افزودن به صفحه اصلی)</b> را انتخاب کنید.</div></div>
      <div class="install-guide-step"><span class="install-step-num">۳</span><div>روی <b>Install (نصب)</b> بزنید تا اپلیکیشن تمام‌صفحه روی گوشی نصب شود.</div></div>
      <div style="margin:12px 0"><a class="btn primary" style="width:100%" ${apkDownloadAttrs()} data-ui="click:apkDownloadFeedback">دانلود مستقیم فایل APK اندروید</a></div>
      <p class="muted" style="margin-bottom:0;font-size:13px">در آیفون (Safari): دکمه <b>Share (⬆️)</b> و سپس <b>Add to Home Screen</b> را بزنید.</p>
    `}
  `);
};
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();
  deferredInstallPrompt=e;
  refreshInstallCards();
});
window.addEventListener('appinstalled',()=>{
  pwaInstalled=true;
  deferredInstallPrompt=null;
  refreshInstallCards();
  toast('اپلیکیشن رصین سازه نصب شد','success');
});

// --- In-app update banner -------------------------------------------------
// When a newer shell is deployed, show «نسخه‌ی جدید برنامه آماده است» with
// «بروزرسانی همین‌جا» instead of reloading silently. Detection is dual:
// (1) a waiting/installing service worker, and (2) polling /api/app-version
// (the APK WebView may never fire service-worker updates). Applying the
// update never discards the durable offline/photo queues (IndexedDB); if a
// form is half-filled or a sync/upload is in flight, the user is warned and
// chooses. The update is mandatory (Hasan: «اینو اجباری کن آپدیت»): the
// banner is a full-screen blocking overlay with no «بعداً» dismiss, so the
// old shell cannot keep being used once a newer version is on the server.
const APP_SHELL_VERSION='94';
// On the preview channel the shell's own version is the preview version the
// Worker stamped into the HTML; the stable shell keeps APP_SHELL_VERSION.
const SHELL_VERSION=IS_PREVIEW_SHELL&&PREVIEW_META.version?PREVIEW_META.version:APP_SHELL_VERSION;
let updateState={available:false,serverVersion:null,waitingWorker:null,applying:false,reloaded:false};
function updateBannerEl(){
  let el=document.getElementById('updateBanner');
  if(!el){ el=document.createElement('div'); el.id='updateBanner'; el.setAttribute('role','status'); el.setAttribute('aria-live','polite'); document.body.appendChild(el); }
  return el;
}
function renderUpdateBanner(){
  const el=updateBannerEl();
  if(updateState.applying){
    // Visible feedback while the new shell loads: this update is applied
    // in place, it is NOT a file download, so say so instead of vanishing.
    el.innerHTML='<div class="update-banner-text"><b>در حال بروزرسانی…</b>'
      +'<span>نسخه‌ی تازه‌ی برنامه همین‌جا بارگذاری می‌شود؛ فایلی دانلود نمی‌شود. چند لحظه صبر کنید.</span></div>'
      +'<div class="update-banner-actions"><button type="button" class="primary" disabled>در حال بروزرسانی…</button></div>';
    el.style.display='flex';
    return;
  }
  if(!updateState.available){ el.style.display='none'; el.innerHTML=''; return; }
  const webview=isAndroidWebViewApp();
  // The next APK ships with a NEW signing key (the old one was lost), so an
  // install over the previous version fails by design — say so right in the
  // banner instead of leaving the user stuck on a silent install error.
  const apkHint=webview?' پس از بروزرسانی، APK جدید را از تنظیمات دانلود و نصب کنید؛ اگر نصب روی نسخه‌ی قبلی نشد، اول نسخه‌ی قبلی را حذف کنید — داده‌ها روی سرور است و پاک نمی‌شود.':'';
  el.innerHTML='<div class="update-banner-text"><b>نسخه‌ی جدید برنامه آماده است</b>'
    +'<span>این بروزرسانی اجباری است و تا انجامش ادامه‌ی کار با نسخه‌ی قدیمی ممکن نیست. بروزرسانی داخل برنامه فایل دانلود نمی‌کند؛ با زدن دکمه، نسخه‌ی تازه همین‌جا بارگذاری می‌شود.'+apkHint+'</span></div>'
    +'<div class="update-banner-actions"><button type="button" class="primary" id="updateNowBtn">بروزرسانی همین‌جا</button>'
    +(webview?'<button type="button" class="btn" id="updateApkBtn">دانلود نسخه‌ی جدید برنامه (APK ۳.۴)</button>':'')
    +'</div>';
  el.style.display='flex';
  el.querySelector('#updateNowBtn').onclick=()=>applyAppUpdate();
  const apkBtn=el.querySelector('#updateApkBtn'); if(apkBtn) apkBtn.onclick=()=>window.openApkDownloadHelp();
}
function markUpdateAvailable(serverVersion,waitingWorker){
  if(serverVersion) updateState.serverVersion=String(serverVersion);
  if(waitingWorker) updateState.waitingWorker=waitingWorker;
  if(!updateState.available){ updateState.available=true; }
  renderUpdateBanner();
}
function hasUnsavedForm(){
  for(const form of document.querySelectorAll('form')){
    for(const f of form.querySelectorAll('input,textarea,select')){
      if(f.type==='hidden'||f.type==='file'||f.type==='submit'||f.type==='button') continue;
      if(f.tagName==='SELECT'){
        for(const o of f.options) if(o.selected!==o.defaultSelected) return true;
      }else if((f.type==='checkbox'||f.type==='radio')){
        if(f.checked!==f.defaultChecked) return true;
      }else if(String(f.value??'')!==String(f.defaultValue??'')) return true;
    }
  }
  return pendingColumnPhotos.length>0;
}
function pendingWorkSummary(){
  const parts=[];
  const q=offlineQueue().length, ph=photoQueue().length;
  if(q) parts.push(fmt(q)+' عملیات در صف ارسال آفلاین');
  if(ph) parts.push(fmt(ph)+' عکس در صف ارسال');
  if(syncing||flushingPhotos) parts.push('همگام‌سازی در حال انجام');
  if(hasUnsavedForm()) parts.push('فرم نیمه‌پرشده');
  return parts;
}

// Mandatory APK install (Hasan: «نصب APK تازه رو هم اجباری کن»): inside an
// APK older than 3.4 the app is blocked full-screen until APK 3.4 is
// installed. The current APK identifies itself in the user agent
// (RasinSaze/3.4, and it also exposes the RasinNative bridge); older APKs
// are plain Android WebViews («; wv)») with no version signal, and that
// absence means old. A real browser, the installed PWA and iPhone have
// neither signal and are never blocked.
const REQUIRED_APK_VERSION='3.4';
function installedApkVersion(){
  const m=String(navigator.userAgent||'').match(/RasinSaze\/(\d+)\.(\d+)/i);
  return m?[Number(m[1]),Number(m[2])]:null;
}
function apkInstallRequired(){
  const v=installedApkVersion();
  if(v) return v[0]<3||(v[0]===3&&v[1]<4);
  if(nativeNotifyBridge()) return false;
  return isAndroidWebViewApp();
}
function apkMandatoryEl(){
  let el=document.getElementById('apkMandatoryBanner');
  if(!el){ el=document.createElement('div'); el.id='apkMandatoryBanner'; el.setAttribute('role','alertdialog'); el.setAttribute('aria-modal','true'); document.body.appendChild(el); }
  return el;
}
function renderApkMandatoryBanner(){
  const el=apkMandatoryEl();
  if(!apkInstallRequired()){ el.style.display='none'; el.innerHTML=''; return; }
  const pending=pendingWorkSummary();
  const pendingHtml=pending.length
    ?'<span>'+svgIcon('alert','ui-ic')+'الان '+pending.join(' و ')+' دارید. صف آفلاین و عکس‌ها روی گوشی نگه داشته می‌شوند؛ پیش از حذف نسخه‌ی قبلی به اینترنت وصل شوید تا ارسال شوند، چون با حذف برنامه صف‌های ارسال‌نشده و فرم نیمه‌پرشده پاک می‌شوند.</span>'
    :'';
  el.innerHTML='<div class="update-banner-text"><b>نصب نسخه‌ی جدید برنامه اجباری است</b>'
    +'<span>این نسخه‌ی قدیمی برنامه دیگر قابل استفاده نیست. برای ادامه‌ی کار باید نسخه‌ی جدید (APK ۳.۴) را دانلود و نصب کنید؛ تا نصب آن ادامه‌ی کار ممکن نیست.</span>'
    +pendingHtml
    +'<span>راهنمای نصب: دکمه‌ی «دانلود با مرورگر گوشی» را بزنید، دانلود که تمام شد فایل را باز و نصب کنید. اگر نصب روی نسخه‌ی قبلی نشد، اول نسخه‌ی قبلی را حذف و بعد فایل تازه را نصب کنید؛ داده‌های کارگاه روی سرور است و پاک نمی‌شود.</span></div>'
    +'<div class="update-banner-actions">'
    +'<a class="btn primary" id="apkMandatoryDownloadBtn" href="'+apkDownloadHref()+'">دانلود با مرورگر گوشی</a>'
    +'<button type="button" class="btn" id="apkMandatoryCopyBtn">کپی لینک دانلود</button>'
    +'<button type="button" class="btn" id="apkMandatoryHelpBtn">راهنمای نصب</button>'
    +'</div>';
  el.style.display='flex';
  el.querySelector('#apkMandatoryDownloadBtn').onclick=()=>window.apkDownloadFeedback();
  el.querySelector('#apkMandatoryCopyBtn').onclick=()=>window.copyApkDownloadLink();
  el.querySelector('#apkMandatoryHelpBtn').onclick=()=>window.openApkDownloadHelp();
}
renderApkMandatoryBanner();
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) renderApkMandatoryBanner(); });
async function applyAppUpdate(){
  if(updateState.applying) return;
  const pending=pendingWorkSummary();
  if(pending.length){
    const ok=await showConfirmModal({title:'بروزرسانی برنامه',
      message:'الان '+pending.join(' و ')+' دارید. صف آفلاین و عکس‌ها روی گوشی نگه داشته می‌شوند و بعد از بروزرسانی ارسال می‌شوند، ولی فرم نیمه‌پرشده ممکن است پاک شود. همین حالا بروزرسانی شود؟',
      confirmText:'بروزرسانی',cancelText:'فعلاً نه'});
    if(!ok) return;
  }
  updateState.applying=true; renderUpdateBanner();
  try{sessionStorage.setItem('rasinUpdateAppliedTo',String(updateState.serverVersion||''));}catch{}
  const waiting=updateState.waitingWorker;
  if(waiting){
    // controllerchange (below) reloads exactly once when the new worker
    // takes over; the fallback timer covers browsers that miss the event.
    waiting.postMessage({type:'SKIP_WAITING'});
    setTimeout(()=>{ if(!updateState.reloaded){updateState.reloaded=true;location.reload();} },3000);
  }else{
    // APK WebView / no waiting worker: reload with a cache-busting query so
    // the WebView HTTP cache cannot hand back the old shell (which made the
    // banner reappear and looked like «nothing downloaded»).
    const u=new URL(location.href);
    u.searchParams.set('v',String(updateState.serverVersion||SHELL_VERSION));
    u.searchParams.set('t',String(Date.now()));
    location.replace(u.toString());
  }
}
async function checkServerVersion(){
  if(document.hidden||navigator.onLine===false) return;
  try{
    const r=await fetchTimeout('/api/app-version',{cache:'no-store',headers:{'x-box-app':'1'}},8000);
    if(!r.ok) return;
    const d=await r.json();
    if(d&&d.version&&String(d.version)!==SHELL_VERSION) markUpdateAvailable(d.version,null);
  }catch{}
}
if('serviceWorker' in navigator){
  const hadController=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    // Reload only when the user asked for the update (or first install
    // claimed the page); never yank a half-filled form away silently.
    if(updateState.applying&&!updateState.reloaded){updateState.reloaded=true;location.reload();}
    else if(hadController&&updateState.available&&!updateState.reloaded){/* waiting for the user's tap */}
  });
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
    const watchWorker=w=>{
      if(!w) return;
      w.addEventListener('statechange',()=>{
        if(w.state==='installed'&&navigator.serviceWorker.controller) markUpdateAvailable(null,reg.waiting||w);
      });
    };
    if(reg.waiting&&navigator.serviceWorker.controller) markUpdateAvailable(null,reg.waiting);
    reg.addEventListener('updatefound',()=>watchWorker(reg.installing));
    if(offlineQueue().length||photoQueue().length) requestBackgroundSync();
    // Re-check for a new deploy while the app stays open.
    setInterval(()=>{ if(!document.hidden) reg.update().catch(()=>{}); },30*60*1000);
  }).catch(()=>{});
  navigator.serviceWorker.addEventListener('message',e=>{
    if(e.data&&e.data.type==='RASIN_QUEUE_SYNC'){ resumePendingSync(); }
    if(e.data&&e.data.type==='push-open'&&e.data.url&&S){
      const target=String(e.data.url).split('#')[1];
      if(target)go(target);
    }
  });
}
checkServerVersion();
setInterval(checkServerVersion,15*60*1000);
try{
  const appliedTo=sessionStorage.getItem('rasinUpdateAppliedTo');
  if(appliedTo){
    sessionStorage.removeItem('rasinUpdateAppliedTo');
    if(appliedTo===SHELL_VERSION) setTimeout(()=>toast(isAndroidWebViewApp()?'برنامه به نسخه‌ی جدید بروزرسانی شد؛ برای آیکون و نام تازه، APK ۳.۴ را از تنظیمات دانلود و نصب کنید؛ اگر نصب نشد، اول نسخه‌ی قبلی را حذف کنید (داده‌ها روی سرور است)':'برنامه به نسخه‌ی جدید بروزرسانی شد','success'),600);
  }
}catch{}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ checkServerVersion(); renderUpdateBanner(); } });

const UI_FNS={
  uiCloseAndImport(){ closeModal(); triggerImportFile(); },
  uiCloseAndGo(page){ closeModal(); go(page); },
  uiOpenPartsFor(pid){ closeModal(); openPartsCatalogModal(pid); },
  uiShiftNamed(name,delta){ if(name==='shiftReport') shiftReport(delta); else if(name==='shiftCal') shiftCal(delta); },
  uiOpenJp(el,mode,clearable){ openJalaliPicker(el.previousElementSibling,{mode,clearable:clearable==='true'||clearable===true}); },
  uiPrint(){ window.print(); },
  uiCalThisMonth(){ calMonth=thisMonth(); render(); },
  uiBackupCreate(){ action('backup.create',{}); },
  uiBackupR2Run(){ action('backup.externalRun',{}).catch(()=>load()); },
  uiEnablePush(){ enablePush(); },
  uiEnableNativeNotify(){ const b=nativeNotifyBridge(); if(b){ try{b.enableNotifications();}catch{} setTimeout(()=>{if(page==='settings')render();},600); } },
  uiDisableNativeNotify(){ const b=nativeNotifyBridge(); if(b){ try{b.disableNotifications();}catch{} toast('اعلان این گوشی خاموش شد','success'); render(); } },
  uiTestNativeNotify(){ const b=nativeNotifyBridge(); if(b){ try{b.testNotification();}catch{} toast('اعلان آزمایشی فرستاده شد؛ بالای صفحه گوشی را ببین','success'); } },
  uiDisablePush(){ disablePush(false); },
  uiDisablePushAll(){ disablePush(true); },
  uiTestPush(){ authPost('/api/push/test',{}).then(r=>toast(r.sent?'اعلان آزمایشی فرستاده شد':'دستگاه فعالی برای اعلان نیست',r.sent?'success':'error')).catch(err=>toast(err.message||'ارسال اعلان آزمایشی ممکن نشد','error')); },
  uiDismissPushBanner(){ try{localStorage.setItem(PUSH_BANNER_KEY,'1');}catch{} render(); },
  uiRevokeAll(){ confirmThenAction('session.revokeAll',{},'همه نشست‌های فعال روی دستگاه‌های دیگر باطل شوند؟ بقیه کاربران باید دوباره با نام کاربری و رمز وارد شوند (نشست همین دستگاه شما فعال می‌ماند).','خروج همه دستگاه‌ها'); },
  uiRevokeUser(id,note){ confirmThenAction('session.revokeUser',{user_id:id},note,'خروج دستگاه‌ها'); },
  uiRestoreBackup(id){ confirmThenAction('backup.restore',{id},'اطلاعات فعلی با این پشتیبان جایگزین شود؟ قبل از بازیابی، از وضعیت فعلی هم پشتیبان گرفته می‌شود.','بازیابی'); },
  uiColumnStatus(id,status){ changeStatus('column.status',{id,status}); },
  uiInvoiceStatus(id,date,status){ changeStatus('invoice.status',{id,status,date}); },
  uiColSearch(v){ search=v; updateColumnsList(); },
  uiColProject(v){ filters.project=v; updateColumnsList(); },
  uiColStatus(v){ filters.status=v; updateColumnsList(); },
  uiColMonth(el){ filters.month=faDigits(el.value).trim().replace(/\//g,'-'); el.value=dateInputVal(filters.month); updateColumnsList(); },
  uiExpQ(v){ expFilters.q=v; updateExpensesList(); },
  uiExpMonth(el){ expFilters.month=faDigits(el.value).trim().replace(/\//g,'-'); el.value=dateInputVal(expFilters.month); updateExpensesList(); },
  uiExpPayer(v){ expFilters.payer=v; updateExpensesList(); },
  uiExpProject(v){ expFilters.project=v; updateExpensesList(); },
  uiAttMonth(el){ const m=normalizeYM(el.value); if(m)attFilters.month=m; render(); },
  uiAttDayDate(el){ const d=faDigits(el.value).trim().replace(/\//g,'-'); if(/^\d{4}-\d{2}-\d{2}$/.test(d)){attDayDate=d;attFilters.month=d.slice(0,7);} render(); },
  uiAttQuickSet(slot,status){
    if(!canEdit())return;
    const payload={att_date:attDayDate,partner_slot:Number(slot),status,note:''};
    attSaveChain=attSaveChain.then(()=>action('attendance.upsert',payload)).catch(()=>{}).finally(()=>{if(page==='attendance')render();});
  },
  uiAttHoliday(){
    if(!canEdit())return;
    for(const slot of [1,2,3]){
      const payload={att_date:attDayDate,partner_slot:slot,status:'absent',note:'__day_off__'};
      attSaveChain=attSaveChain.then(()=>action('attendance.upsert',payload)).catch(()=>{});
    }
    attSaveChain=attSaveChain.finally(()=>{if(page==='attendance')render();});
  },
  uiAttPartner(v){ attFilters.partner=v; updateAttendanceList(); },
  uiAttStatus(v){ attFilters.status=v; updateAttendanceList(); },
  uiPayMonth(el){ payFilters.month=faDigits(el.value).trim().replace(/\//g,'-'); el.value=dateInputVal(payFilters.month); updatePaymentsList(); },
  uiPayInvoice(v){ payFilters.invoice=v; updatePaymentsList(); },
  uiPayPayoutMonth(el){ payFilters.payoutMonth=faDigits(el.value).trim().replace(/\//g,'-'); el.value=dateInputVal(payFilters.payoutMonth); updatePayoutsList(); },
  uiPayPartner(v){ payFilters.partner=v; updatePayoutsList(); },
  uiPayKind(v){ payFilters.kind=v; updatePayoutsList(); },
  uiPartsPriority(v){ partsCatalogState.priority_id=v; updatePartsConfigSummary(); },
  uiPartsDate(v){ partsCatalogState.date=v; updatePartsConfigSummary(); },
  uiPartsStatus(v){ partsCatalogState.status=v; updatePartsPickerUI(); },
  uiImportPrice(v){ if(importPreviewState) importPreviewState.newProjectPrice=v; },
  uiImportDate(v){ if(importPreviewState) importPreviewState.defaultDate=v; },
  uiImportStatus(v){ if(importPreviewState) importPreviewState.defaultStatus=v; },
  uiPartsDelete(ev,id){ ev.preventDefault(); ev.stopPropagation(); partsDeleteOne(Number(id)); }
};
function uiDispatch(e){
  const t=e.target;
  if(!t||!t.closest) return;
  const el=t.closest('[data-ui]');
  if(!el) return;
  const spec=el.getAttribute('data-ui')||'';
  const i=spec.indexOf(':');
  if(i<1) return;
  const ev=spec.slice(0,i), name=spec.slice(i+1);
  if(ev!==e.type && !(ev==='both'&&(e.type==='input'||e.type==='change'))) return;
  const bind=el.getAttribute('data-ui-bind')||'';
  if(bind==='self'&&e.target!==el) return;
  let args=[];
  const raw=el.getAttribute('data-ui-args');
  if(raw){
    try{ args=JSON.parse(raw); }
    catch(err){ console.warn('bad data-ui-args', name); return; }
  }
  if(!Array.isArray(args)) args=[args];
  if(bind==='value') args.push(el.value);
  else if(bind==='checked') args.push(!!el.checked);
  else if(bind==='number') args.push(Number(el.value));
  else if(bind==='el') args.unshift(el);
  else if(bind==='event') args.unshift(e);
  const fn=UI_FNS[name]||window[name];
  if(typeof fn!=='function'){ console.warn('missing ui handler', name); return; }
  fn.apply(el,args);
}
document.addEventListener('click',uiDispatch);
document.addEventListener('change',uiDispatch);
document.addEventListener('input',uiDispatch);


// v42: management additions and safe modal forms.
function showActionModal(title,fields,onSubmit){
  openModal(`<h2>${esc(title)}</h2><form id="featureEditForm">${fields}<button class="primary" type="submit">ذخیره</button></form>`);
  const f=$('#featureEditForm');
  f.onsubmit=async e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(f).entries());
    for(const k of ['expected_count']) if(d[k]!==undefined&&d[k]!=='') d[k]=num(d[k]);
    try{ await onSubmit(d); closeModal(); }catch(_){ }
  };
}
window.openPhaseEdit=id=>{
  const ph=S.phases.find(x=>x.id===id); if(!ph)return;
  showActionModal('ویرایش فاز',`<input type="hidden" name="id" value="${esc(ph.id)}"><input name="name" value="${esc(ph.name)}" required><input name="expected_count" inputmode="numeric" placeholder="تعداد کل (اختیاری)" value="${ph.expected_count??''}">`,d=>action('phase.update',d));
};
window.openPriorityEdit=id=>{
  const pr=S.priorities.find(x=>x.id===id); if(!pr)return;
  showActionModal('ویرایش اولویت',`<input type="hidden" name="id" value="${esc(pr.id)}"><input name="name" value="${esc(pr.name)}" required><input name="expected_count" inputmode="numeric" placeholder="تعداد کل (اختیاری)" value="${pr.expected_count??''}">`,d=>action('priority.update',d));
};
window.archiveProject=async id=>{
  if(await showConfirmModal({title:'بایگانی پروژه',message:'پروژه از فهرست فعال پنهان می‌شود و اطلاعات آن حذف نمی‌شود.',confirmText:'بایگانی'})) action('project.archive',{id,archived:1});
};
window.restoreProject=async id=>{ await action('project.archive',{id,archived:0}); };
window.editPayout=id=>{
  const x=S.payouts.find(p=>p.id===id); if(!x)return;
  showActionModal('ویرایش پرداخت / مساعده',`<input type="hidden" name="id" value="${esc(x.id)}"><select name="partner_slot">${[1,2,3].map(i=>`<option value="${i}" ${Number(x.partner_slot)===i?'selected':''}>${esc(partnerName(i))}</option>`).join('')}</select><select name="kind"><option value="payout" ${x.kind==='payout'?'selected':''}>پرداخت سهم</option><option value="advance" ${x.kind==='advance'?'selected':''}>مساعده</option></select><input name="amount" inputmode="numeric" value="${x.amount}" required><input name="pay_date" dir="ltr" value="${esc(x.pay_date)}" required><input name="note" value="${esc(x.note||'')}" placeholder="توضیح">`,async d=>{
    d.partner_slot=num(d.partner_slot);d.amount=num(d.amount);d.pay_date=faDigits(d.pay_date).trim();await action('payout.update',d);
  });
};
const _projectsPageV42=projectsPage;
projectsPage=function(){
  let html=_projectsPageV42();
  const ap=Array.isArray(S.archivedProjects)?S.archivedProjects:[];
  if(isAdmin()&&ap.length){
    const card=`<div class="card"><h2>پروژه‌های بایگانی‌شده</h2>${ap.map(p=>`<div class="row"><b>${esc(p.name)}</b><button class="fixed" data-ui="click:restoreProject" data-ui-args="${esc(JSON.stringify([p.id]))}">بازگردانی</button></div>`).join('')}</div>`;
    html=html.replace('</main>',card+'</main>');
  }
  return html;
};

bootStorage().then(()=>load()).catch(()=>load());



// ===================== v37: accessible in-app confirm modal (replaces window.confirm) =====================
let confirmModalState=null;
function confirmModalOpen(){ const r=document.getElementById('confirmRoot'); return !!(r&&r.innerHTML); }
window.showConfirmModal=function(opts){
  const o=typeof opts==='string'?{message:opts}:(opts||{});
  return new Promise(resolve=>{
    if(confirmModalState) finishConfirmModal(false);
    let root=document.getElementById('confirmRoot');
    if(!root){ root=document.createElement('div'); root.id='confirmRoot'; document.body.appendChild(root); }
    confirmModalState={resolve,prevFocus:document.activeElement};
    root.innerHTML='<div class="modal-backdrop confirm-backdrop" data-ui="click:finishConfirmModal" data-ui-bind="self" data-ui-args="[false]"><div class="modal-sheet confirm-sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirmModalTitle" aria-describedby="confirmModalMsg" tabindex="-1">'
      +'<h2 class="confirm-title" id="confirmModalTitle">'+esc(o.title||'تأیید')+'</h2>'
      +'<p class="confirm-msg" id="confirmModalMsg">'+esc(o.message||'')+'</p>'
      +'<div class="confirm-actions"><button type="button" class="'+(o.danger?'danger':'primary')+' confirm-ok" data-ui="click:finishConfirmModal" data-ui-args="[true]">'+esc(o.confirmText||'تأیید')+'</button>'
      +'<button type="button" class="confirm-cancel" data-ui="click:finishConfirmModal" data-ui-args="[false]">'+esc(o.cancelText||'انصراف')+'</button></div></div></div>';
    document.body.classList.add('modal-open');
    const cancel=root.querySelector('.confirm-cancel'); if(cancel) cancel.focus();
  });
};
window.finishConfirmModal=function(ok){
  const st=confirmModalState; if(!st) return;
  confirmModalState=null;
  const root=document.getElementById('confirmRoot'); if(root) root.innerHTML='';
  const m=$('#modalRoot'), jp=$('#jpModalRoot');
  if(!(m&&m.innerHTML)&&!(jp&&jp.innerHTML)) document.body.classList.remove('modal-open');
  try{ if(st.prevFocus&&st.prevFocus.isConnected&&st.prevFocus.focus) st.prevFocus.focus({preventScroll:true}); }catch(_){}
  st.resolve(!!ok);
};
// Confirm-then-action used by data-ui handlers.
window.confirmThenAction=async function(type,payload,msg,confirmText){
  if(await showConfirmModal({title:'تأیید',message:msg,confirmText:confirmText||'تأیید',danger:true})) action(type,payload||{});
};
// Capture phase runs before the existing Escape handler: confirm dialog first, then the date picker.
window.addEventListener('keydown',e=>{
  if(confirmModalOpen()){
    if(e.key==='Escape'){ e.preventDefault(); e.stopImmediatePropagation(); finishConfirmModal(false); return; }
    if(e.key==='Tab') trapFocus(e,document.querySelector('#confirmRoot .confirm-sheet'));
    return;
  }
  const jp=$('#jpModalRoot');
  if(jp&&jp.innerHTML){
    if(e.key==='Escape'){ e.preventDefault(); e.stopImmediatePropagation(); closeJpModal(); enhanceModals(); return; }
    if(e.key==='Tab') trapFocus(e,jp.querySelector('.modal-sheet'));
    return;
  }
  const m=$('#modalRoot');
  if(e.key==='Tab'&&m&&m.innerHTML) trapFocus(e,m.querySelector('.modal-sheet'));
},true);

// ===================== v37: accessible names, dialog semantics, focus management =====================
const A11Y_NAME_BY_KEY={
  'setMonthInput':'انتخاب ماه گزارش','expFilters.q':'جستجو در هزینه‌ها','expFilters.month':'فیلتر ماه هزینه','expFilters.payer':'فیلتر پرداخت‌کننده هزینه','expFilters.project':'فیلتر پروژه هزینه',
  'attFilters.month':'فیلتر ماه حضور و غیاب','attFilters.partner':'فیلتر شریک','attFilters.status':'فیلتر وضعیت حضور',
  'payFilters.month':'فیلتر ماه دریافتی','payFilters.invoice':'فیلتر صورت‌وضعیت دریافتی','payFilters.payoutMonth':'فیلتر ماه پرداخت به شرکا','payFilters.partner':'فیلتر شریک پرداخت','payFilters.kind':'فیلتر نوع پرداخت',
  'column.status':'تغییر وضعیت ستون','invoice.status':'تغییر وضعیت صورت‌وضعیت'
};
const A11Y_NAME_BY_FIELD={
  code:'کد ستون',weight_kg:'وزن (کیلوگرم)',work_date:'تاریخ شمسی',status:'وضعیت',email:'ایمیل یا نام کاربری',display_name:'نام',
  password:'رمز',username:'نام کاربری',role:'نقش دسترسی',partner_slot:'شریک',is_active:'وضعیت دسترسی',currentPassword:'رمز موقت فعلی',
  newPassword:'رمز تازه',newPassword2:'تکرار رمز تازه',note:'توضیح',amount:'مبلغ (تومان)',pay_date:'تاریخ پرداخت',invoice_id:'صورت‌وضعیت مرتبط',
  kind:'نوع پرداخت',description:'شرح هزینه',exp_date:'تاریخ هزینه',payer:'پرداخت‌کننده',project_id:'پروژه',att_date:'تاریخ حضور و غیاب',
  note_date:'تاریخ یادداشت',body:'متن یادداشت',period_ym:'ماه صورت‌وضعیت',invoice_no:'شماره صورت‌وضعیت',sent_date:'تاریخ ارسال',
  name:'نام',price:'قیمت هر کیلو (تومان)',expected_count:'تعداد کل',start:'شماره شروع',count:'تعداد',admin_reply:'پاسخ مدیر'
};
function a11yHasName(el){
  if((el.getAttribute('aria-label')||'').trim()) return true;
  const lb=el.getAttribute('aria-labelledby'); if(lb&&lb.split(/\s+/).some(id=>document.getElementById(id))) return true;
  if(el.labels&&el.labels.length) return true;
  if(el.closest('label')) return true;
  return false;
}
function a11yPrevLabelText(el){
  const p=el.previousElementSibling;
  if(p&&p.tagName==='LABEL'&&!p.htmlFor) return p.textContent.trim();
  const par=el.parentElement;
  if(par&&par.classList.contains('date-field')){ const lp=par.previousElementSibling; if(lp&&lp.tagName==='LABEL'&&!lp.htmlFor) return lp.textContent.trim(); }
  return '';
}
function ensureAccessibleNames(root){
  root=root||document;
  root.querySelectorAll('input,select,textarea').forEach(el=>{
    if(el.type==='hidden'||a11yHasName(el)) return;
    let name=a11yPrevLabelText(el);
    if(!name){
      const h=(el.getAttribute('data-ui')||'');
      const UI_A11Y={uiColSearch:'جستجوی کد ستون',uiColProject:'فیلتر پروژه',uiColStatus:'فیلتر وضعیت',uiColMonth:'فیلتر ماه',setMonthInput:'انتخاب ماه گزارش',uiExpQ:'جستجو در هزینه‌ها',uiExpMonth:'فیلتر ماه هزینه',uiExpPayer:'فیلتر پرداخت‌کننده هزینه',uiExpProject:'فیلتر پروژه هزینه',uiAttMonth:'فیلتر ماه حضور و غیاب',uiAttPartner:'فیلتر شریک',uiAttStatus:'فیلتر وضعیت حضور',uiPayMonth:'فیلتر ماه دریافتی',uiPayInvoice:'فیلتر صورت‌وضعیت دریافتی',uiPayPayoutMonth:'فیلتر ماه پرداخت به شرکا',uiPayPartner:'فیلتر شریک پرداخت',uiPayKind:'فیلتر نوع پرداخت',uiColumnStatus:'تغییر وضعیت ستون',uiInvoiceStatus:'تغییر وضعیت صورت‌وضعیت'};
      for(const k of Object.keys(UI_A11Y)) if(h.includes(k)){ name=UI_A11Y[k]; break; }
      if(!name){ for(const k of Object.keys(A11Y_NAME_BY_KEY)) if(h.includes(k)){ name=A11Y_NAME_BY_KEY[k]; break; } }
    }
    if(!name&&el.type==='checkbox'){ const lab=el.closest('label,.import-item,.col-sel-label'); if(lab) name=lab.textContent.trim().slice(0,80); if(!name) name='انتخاب'; }
    if(!name&&el.type==='file') name=el.hasAttribute('capture')?'گرفتن عکس با دوربین':'انتخاب فایل';
    if(!name){ const ph=(el.getAttribute('placeholder')||'').replace(/[\u2066-\u2069🔍]/gu,'').replace(/\.{3}$/,'').trim(); if(ph&&!/^[۰-۹0-9\-\/]+$/u.test(ph)) name=ph; }
    if(!name){ const f=el.getAttribute('name')||el.id||''; if(A11Y_NAME_BY_FIELD[f]) name=A11Y_NAME_BY_FIELD[f]; }
    if(!name&&el.getAttribute('placeholder')) name='تاریخ یا ماه شمسی';
    if(!name) name=el.tagName==='SELECT'?'انتخاب گزینه':'ورودی';
    el.setAttribute('aria-label',name);
  });
  root.querySelectorAll('button,a[href]').forEach(b=>{
    if(b.textContent.trim()||a11yHasName(b)||(b.getAttribute('title')||'').trim()) return;
    b.setAttribute('aria-label','دکمه');
  });
}
const FOCUSABLE_SEL='a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
function visibleFocusables(c){ return [...c.querySelectorAll(FOCUSABLE_SEL)].filter(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'); }
function trapFocus(e,sheet){
  if(!sheet) return;
  const f=visibleFocusables(sheet); if(!f.length){ e.preventDefault(); sheet.focus(); return; }
  const first=f[0], last=f[f.length-1], a=document.activeElement;
  if(!sheet.contains(a)){ e.preventDefault(); (e.shiftKey?last:first).focus(); }
  else if(e.shiftKey&&(a===first||a===sheet)){ e.preventDefault(); last.focus(); }
  else if(!e.shiftKey&&a===last){ e.preventDefault(); first.focus(); }
}
let modalPrevFocus=null, modalWasOpen=false, jpWasOpen=false, a11yDlgSeq=0;
function enhanceSheet(sheet){
  if(!sheet) return;
  if(!sheet.hasAttribute('role')) sheet.setAttribute('role','dialog');
  sheet.setAttribute('aria-modal','true');
  if(!sheet.hasAttribute('tabindex')) sheet.setAttribute('tabindex','-1');
  const cur=sheet.getAttribute('aria-labelledby');
  if(!cur||!document.getElementById(cur)){
    const t=sheet.querySelector('h1,h2,h3');
    if(t){ if(!t.id) t.id='dlgTitle'+(++a11yDlgSeq); sheet.setAttribute('aria-labelledby',t.id); sheet.removeAttribute('aria-label'); }
    else if(!sheet.getAttribute('aria-label')){ const brand=sheet.querySelector('.inv-brand'); sheet.setAttribute('aria-label',brand?(brand.textContent.trim()+' — '+((sheet.querySelector('.inv-sub')||{}).textContent||'صورت‌وضعیت').trim()):'پنجره'); }
  }
}
// v40: while any dialog (modal, date picker, confirm) is open, the page behind it is inert,
// so keyboard focus, screen readers and pointer/AT cannot reach background content.
// Driven by the DOM mutation observer, so every close path (close button, Escape, backdrop,
// confirm/cancel, navigation/popstate, re-render) restores inert=false automatically.
function syncBackgroundInert(){
  const m=$('#modalRoot'), jp=$('#jpModalRoot');
  const anyOpen=!!(m&&m.innerHTML)||!!(jp&&jp.innerHTML)||confirmModalOpen();
  ['app','bottomNav'].forEach(id=>{ const el=document.getElementById(id); if(el&&el.inert!==anyOpen) el.inert=anyOpen; });
}
function enhanceModals(){
  syncBackgroundInert();
  const m=$('#modalRoot'), jp=$('#jpModalRoot');
  const mOpen=!!(m&&m.innerHTML), jpOpen=!!(jp&&jp.innerHTML);
  if(mOpen) enhanceSheet(m.querySelector('.modal-sheet'));
  if(jpOpen) enhanceSheet(jp.querySelector('.modal-sheet'));
  const anyOpen=mOpen||jpOpen;
  if(anyOpen&&!modalWasOpen&&!jpWasOpen){
    modalPrevFocus=document.activeElement;
    const top=jpOpen?jp:m; const sheet=top.querySelector('.modal-sheet');
    if(sheet&&!sheet.contains(document.activeElement)&&!confirmModalOpen()){
      const closeBtn=sheet.querySelector('[aria-label="بستن"],.jp-close,.lightbox-close');
      const target=closeBtn||visibleFocusables(sheet)[0]||sheet;
      try{ target.focus({preventScroll:true}); }catch(_){}
    }
  }
  if(!anyOpen&&(modalWasOpen||jpWasOpen)){
    const p=modalPrevFocus; modalPrevFocus=null;
    if(p&&p.isConnected&&p.focus&&!confirmModalOpen()){ try{ p.focus({preventScroll:true}); }catch(_){} }
  }
  modalWasOpen=mOpen; jpWasOpen=jpOpen;
}
function a11yEnhanceAll(){ try{ ensureAccessibleNames(document); enhanceModals(); }catch(_){} }
(function initA11yObserver(){
  let queued=false;
  const mo=new MutationObserver(()=>{ if(queued) return; queued=true; Promise.resolve().then(()=>{ queued=false; a11yEnhanceAll(); }); });
  mo.observe(document.body,{childList:true,subtree:true});
  a11yEnhanceAll();
})();

/* === PROMOTED v80 PREVIEW OVERLAY === */
// Preview channel overlay (admin-only beta).
// Loaded ONLY into HTML served by the Worker to an admin session with the
// preview channel turned on; requests from any other session get 403.
// Covers Milestone 1 (9-page design system) + Milestone 2 (Items 3, 4, 5):
// - Item 3: GPU-only micro-interactions, modal open/close, FAB scroll animation,
//           KPI count-up, pull-to-refresh, Android haptic bridge, reduced-motion.
// - Item 4: Partial DOM updates on hot paths, progressive list rendering,
//           right-sized lazy images, idle-time scheduling.
// - Item 5: Async timeouts & retries, offline/error UI with Retry button,
//           double-submit prevention, safe storage fallback, SW conflict guard.
(function(){
  'use strict';

  window.__rasinStableV80Loaded=true;
  try{
    var d=document.documentElement;
    d.setAttribute('data-ui','v82');
    var pal='';
    try{ pal=localStorage.getItem('rasinPreviewPalette')||''; }catch(e){}
    if(/^(violet|industrial|emerald|ocean|ruby|midnight)$/.test(pal)) d.setAttribute('data-palette',pal);
    if(typeof IS_PREVIEW_SHELL!=='undefined'&&IS_PREVIEW_SHELL){
      var meta=document.querySelector('meta[name="rasin-preview-version"]');
      window.RASIN_PREVIEW_CHANNEL={active:true,version:(meta&&meta.content)||''};
      d.setAttribute('data-channel','preview');
    }
  }catch(e){}

  var PAGES={register:1,attendance:1,invoices:1,expenses:1,projects:1,compare:1,notes:1,calendar:1,support:1};
  var DEFAULT_BATCH=30;
  var lastRenderedPage='';
  var animatedKpiSig='';
  var activeListObservers=[];

  // ---------------------------------------------------------------------------
  // Utilities: Reduced Motion, Idle Scheduling, Persian Digits
  // ---------------------------------------------------------------------------
  function prefersReducedMotion(){
    try{
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }catch(e){ return false; }
  }

  function scheduleIdle(fn, timeout){
    if(typeof window.requestIdleCallback==='function'){
      try{ return window.requestIdleCallback(fn, {timeout: timeout||1200}); }catch(e){}
    }
    return setTimeout(fn, 16);
  }

  var FA_DIGITS='۰۱۲۳۴۵۶۷۸۹';
  function toFaDigits(str){
    return String(str).replace(/[0-9]/g, function(d){ return FA_DIGITS[+d]; });
  }
  function toEnDigits(str){
    return String(str||'')
      .replace(/[۰-۹]/g, function(d){ return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function(d){ return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }
  function formatPersianNumber(n, decimals){
    var neg=n<0;
    var abs=Math.abs(n);
    var fixed=decimals>0 ? abs.toFixed(decimals) : String(Math.round(abs));
    var parts=fixed.split('.');
    var intPart=parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    var decPart=parts[1] ? '\u066B'+parts[1].replace(/0+$/,'') : '';
    if(decPart==='\u066B') decPart='';
    return (neg?'\u2212':'')+toFaDigits(intPart+decPart);
  }

  // ---------------------------------------------------------------------------
  // Item 3A: Android Haptic Bridge (never throws on desktop/iOS)
  // ---------------------------------------------------------------------------
  var VIBRATE_PATTERNS={light:[10],medium:[18],success:[12,28,16],warning:[22,36,22]};
  function previewHaptic(kind){
    var k=(kind==='medium'||kind==='success'||kind==='warning')?kind:'light';
    try{
      if(window.RasinNative && typeof window.RasinNative.haptic==='function'){
        window.RasinNative.haptic(k);
        return 'RasinNative';
      }
      if(window.RasinAndroid && typeof window.RasinAndroid.haptic==='function'){
        window.RasinAndroid.haptic(k);
        return 'RasinAndroid';
      }
      if(window.AndroidBridge && typeof window.AndroidBridge.haptic==='function'){
        window.AndroidBridge.haptic(k);
        return 'AndroidBridge';
      }
      if(window.Android && typeof window.Android.hapticFeedback==='function'){
        window.Android.hapticFeedback(k);
        return 'Android';
      }
      if(typeof navigator!=='undefined' && typeof navigator.vibrate==='function'){
        var ua=String(navigator.userAgent||'');
        if(/Android/i.test(ua)){
          navigator.vibrate(VIBRATE_PATTERNS[k]||[10]);
          return 'vibrate';
        }
      }
    }catch(e){}
    return 'none';
  }
  window.previewHaptic=previewHaptic;

  // ---------------------------------------------------------------------------
  // Item 5D: Safe Storage Fallback (QuotaExceededError / SecurityError safe)
  // ---------------------------------------------------------------------------
  function createSafeStorage(nativeStore){
    var mem=new Map();
    var usingFallback=false;
    return {
      getItem:function(key){
        var k=String(key);
        if(mem.has(k)) return mem.get(k);
        try{
          if(nativeStore) return nativeStore.getItem(k);
        }catch(e){ usingFallback=true; }
        return null;
      },
      setItem:function(key, val){
        var k=String(key), v=String(val);
        mem.set(k, v);
        try{
          if(nativeStore) nativeStore.setItem(k, v);
          return true;
        }catch(e){
          usingFallback=true;
          return false;
        }
      },
      removeItem:function(key){
        var k=String(key);
        mem.delete(k);
        try{ if(nativeStore) nativeStore.removeItem(k); }catch(e){ usingFallback=true; }
      },
      isFallback:function(){ return usingFallback; }
    };
  }
  var safeLocal=createSafeStorage(function(){ try{ return window.localStorage; }catch(e){ return null; } }());
  var safeSession=createSafeStorage(function(){ try{ return window.sessionStorage; }catch(e){ return null; } }());

  // ---------------------------------------------------------------------------
  // Item 5A & 5B: Async Timeouts, Bounded Retries & Clear Error Banner + Retry
  // ---------------------------------------------------------------------------
  var lastRetryAction=null;
  function clearAsyncBanner(){
    var b=document.getElementById('pvAsyncErrorBanner');
    if(b && b.parentNode) b.parentNode.removeChild(b);
  }
  function showAsyncBanner(message, kind, onRetry){
    lastRetryAction=typeof onRetry==='function'?onRetry:function(){ if(typeof window.load==='function') window.load(); };
    var host=document.querySelector('#app main') || document.getElementById('app') || document.body;
    if(!host) return;
    var existing=document.getElementById('pvAsyncErrorBanner');
    if(!existing){
      existing=document.createElement('div');
      existing.id='pvAsyncErrorBanner';
      existing.className='pv-async-banner';
      existing.setAttribute('role','alert');
      host.insertBefore(existing, host.firstChild);
    }
    existing.setAttribute('data-kind', kind||'error');
    existing.innerHTML='<span class="pv-async-banner-msg"></span><button type="button" class="pv-async-retry-btn" data-pv-retry="1">تلاش مجدد</button>';
    existing.querySelector('.pv-async-banner-msg').textContent=message||'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.';
    var btn=existing.querySelector('[data-pv-retry]');
    btn.addEventListener('click', function(){
      previewHaptic('light');
      btn.disabled=true;
      btn.textContent='در حال تلاش…';
      var fn=lastRetryAction;
      Promise.resolve().then(function(){ return fn && fn(); })
        .then(function(){ clearAsyncBanner(); })
        .catch(function(){
          btn.disabled=false;
          btn.textContent='تلاش مجدد';
        });
    });
  }

  async function fetchWithRetry(url, opts, cfg){
    var options=opts||{};
    var conf=cfg||{};
    var timeoutMs=typeof conf.timeoutMs==='number'?conf.timeoutMs:12000;
    var method=String(options.method||'GET').toUpperCase();
    var maxRetries=typeof conf.retries==='number'?conf.retries:(method==='GET'?2:0);
    var baseDelay=typeof conf.baseDelayMs==='number'?conf.baseDelayMs:350;
    var fetchFn=typeof conf.fetchImpl==='function'?conf.fetchImpl:window.fetch.bind(window);
    var lastErr=null;

    for(var attempt=0; attempt<=maxRetries; attempt++){
      var ctl=new AbortController();
      var timer=setTimeout(function(){ ctl.abort(); }, timeoutMs);
      try{
        var reqOpts=Object.assign({}, options, {signal:ctl.signal});
        var res=await fetchFn(url, reqOpts);
        if(res && res.status>=500 && attempt<maxRetries){
          lastErr=new Error('خطای موقت سرور ('+res.status+')');
        }else{
          return res;
        }
      }catch(err){
        if(err && err.name==='AbortError'){
          lastErr=Object.assign(new Error('زمان انتظار سرور تمام شد؛ دوباره تلاش کنید.'), {timeout:true, network:true});
        }else{
          lastErr=Object.assign(new Error('ارتباط با سرور برقرار نشد؛ اینترنت را بررسی کنید.'), {network:true});
        }
        if(attempt>=maxRetries) throw lastErr;
      }finally{
        clearTimeout(timer);
      }
      await new Promise(function(r){ setTimeout(r, baseDelay*Math.pow(2, attempt)); });
    }
    throw lastErr || new Error('درخواست ناموفق بود');
  }

  // Clear any stuck disabled/pending buttons whenever an error or completion happens
  function clearStuckSpinners(scope){
    var root=scope||document;
    root.querySelectorAll('button.pv-submitting').forEach(function(b){
      b.classList.remove('pv-submitting');
      b.disabled=false;
      b.removeAttribute('aria-busy');
    });
  }

  // ---------------------------------------------------------------------------
  // Item 5C: Double-Submit Prevention Lock (with guaranteed finally unlock)
  // ---------------------------------------------------------------------------
  var inFlightLocks=new Map();
  function runWithSubmitLock(key, btn, fn){
    var k=String(key||'default');
    if(inFlightLocks.has(k)){
      previewHaptic('warning');
      return Promise.resolve({blocked:true});
    }
    inFlightLocks.set(k, Date.now());
    if(btn){
      btn.classList.add('pv-submitting');
      btn.disabled=true;
      btn.setAttribute('aria-busy','true');
    }
    var safety=setTimeout(function(){
      inFlightLocks.delete(k);
      if(btn){
        btn.classList.remove('pv-submitting');
        btn.disabled=false;
        btn.removeAttribute('aria-busy');
      }
    }, 32000);
    return Promise.resolve()
      .then(fn)
      .finally(function(){
        clearTimeout(safety);
        inFlightLocks.delete(k);
        if(btn){
          btn.classList.remove('pv-submitting');
          btn.disabled=false;
          btn.removeAttribute('aria-busy');
        }
      });
  }

  function installDoubleSubmitGuard(){
    document.addEventListener('submit', function(ev){
      var form=ev.target;
      if(!form || form.tagName!=='FORM') return;
      var key='form:'+(form.id||form.getAttribute('data-action')||'anon');
      if(inFlightLocks.has(key)){
        ev.preventDefault();
        ev.stopImmediatePropagation();
        previewHaptic('warning');
        return;
      }
      var btn=form.querySelector('button[type="submit"], button.primary');
      inFlightLocks.set(key, Date.now());
      previewHaptic('medium');
      if(btn){
        btn.classList.add('pv-submitting');
        btn.setAttribute('aria-busy','true');
      }
      // Unlock after microtask/render or max 4s if native onsubmit finished quickly
      setTimeout(function(){
        inFlightLocks.delete(key);
        if(btn && btn.isConnected){
          btn.classList.remove('pv-submitting');
          btn.removeAttribute('aria-busy');
        }
      }, 900);
    }, true);
  }

  // ---------------------------------------------------------------------------
  // Item 5E: Service Worker Conflict & Hang Guard (single-reload protection)
  // ---------------------------------------------------------------------------
  var swGuardState={reloaded:false, lastReloadAt:0};
  function createSwConflictGuard(swContainer, reloadFn, storage){
    var store=storage||safeSession;
    var state={reloaded:false, reloads:0};
    var KEY='pv_sw_last_reload_at';
    function onControllerChange(){
      if(state.reloaded) return false;
      var now=Date.now();
      var prev=Number(store.getItem(KEY)||0);
      if(prev && (now-prev)<15000){
        // Prevent infinite reload loop when SW controllers flap
        state.reloaded=true;
        return false;
      }
      state.reloaded=true;
      state.reloads++;
      store.setItem(KEY, String(now));
      if(typeof reloadFn==='function') reloadFn();
      return true;
    }
    if(swContainer && typeof swContainer.addEventListener==='function'){
      swContainer.addEventListener('controllerchange', onControllerChange);
    }
    function safeRegister(scriptUrl, timeoutMs){
      var ms=timeoutMs||8000;
      if(!swContainer || typeof swContainer.register!=='function'){
        return Promise.resolve({ok:false, reason:'unsupported'});
      }
      return Promise.race([
        swContainer.register(scriptUrl, {updateViaCache:'none'}).then(function(reg){ return {ok:true, reg:reg}; }),
        new Promise(function(resolve){ setTimeout(function(){ resolve({ok:false, reason:'timeout'}); }, ms); })
      ]).catch(function(err){
        return {ok:false, reason:'error', error:String(err&&err.message||err)};
      });
    }
    return {onControllerChange:onControllerChange, safeRegister:safeRegister, state:state};
  }

  // ---------------------------------------------------------------------------
  // Item 3B: Modal / Bottom-Sheet Smooth Close Animation (no stuck backdrops!)
  // ---------------------------------------------------------------------------
  function installModalCloseAnimation(){
    if(typeof window.closeModal==='function' && !window.closeModal.__pvWrapped){
      var origClose=window.closeModal;
      var closingTimer=null;
      var wrappedClose=function(){
        var backdrop=document.querySelector('#modalRoot .modal-backdrop');
        if(!backdrop || prefersReducedMotion() || backdrop.classList.contains('pv-closing')){
          clearTimeout(closingTimer);
          return origClose.apply(this, arguments);
        }
        backdrop.classList.add('pv-closing');
        clearTimeout(closingTimer);
        closingTimer=setTimeout(function(){
          closingTimer=null;
          try{ origClose(); }catch(e){}
        }, 160);
      };
      wrappedClose.__pvWrapped=true;
      window.closeModal=wrappedClose;
    }
    if(typeof window.finishConfirmModal==='function' && !window.finishConfirmModal.__pvWrapped){
      var origConfirm=window.finishConfirmModal;
      var confirmTimer=null;
      var wrappedConfirm=function(ok){
        if(ok) previewHaptic('warning');
        var backdrop=document.querySelector('#confirmRoot .modal-backdrop');
        if(!backdrop || prefersReducedMotion() || backdrop.classList.contains('pv-closing')){
          clearTimeout(confirmTimer);
          return origConfirm.call(this, ok);
        }
        backdrop.classList.add('pv-closing');
        clearTimeout(confirmTimer);
        confirmTimer=setTimeout(function(){
          confirmTimer=null;
          try{ origConfirm(ok); }catch(e){}
        }, 150);
      };
      wrappedConfirm.__pvWrapped=true;
      window.finishConfirmModal=wrappedConfirm;
    }
  }

  // ---------------------------------------------------------------------------
  // Item 3C: FAB Scroll-Tuck & Enter Animation
  // ---------------------------------------------------------------------------
  var lastScrollY=0;
  var scrollRaf=false;
  function installFabScrollAnimation(){
    window.addEventListener('scroll', function(){
      if(scrollRaf) return;
      scrollRaf=true;
      requestAnimationFrame(function(){
        scrollRaf=false;
        if(prefersReducedMotion()) return;
        var y=window.scrollY||0;
        var fab=document.querySelector('#bottomNav button[data-nav-id="register"], .pv-fab');
        if(!fab){ lastScrollY=y; return; }
        if(y>90 && y>lastScrollY+6) fab.classList.add('pv-fab-hidden');
        else if(y<lastScrollY-4 || y<=40) fab.classList.remove('pv-fab-hidden');
        lastScrollY=y;
      });
    }, {passive:true});
  }

  // ---------------------------------------------------------------------------
  // Item 3D: Smooth KPI Count-Up Animation (Persian digits preserved)
  // ---------------------------------------------------------------------------
  function animateKpiNumbers(main, page){
    if(prefersReducedMotion()) return;
    var sig=page+':'+(main.childElementCount);
    if(sig===animatedKpiSig) return;
    animatedKpiSig=sig;
    var nodes=main.querySelectorAll('.kpi-card b, .kpi-val, .pv-summary-strip b');
    nodes.forEach(function(el){
      if(el.getAttribute('data-pv-counted')==='1') return;
      var raw=(el.textContent||'').trim();
      if(!raw || raw.length>28) return;
      var m=raw.match(/^([^0-9۰-۹\u2212-]*)([\u2212-]?[0-9۰-۹,٬]+(?:[\.٫][0-9۰-۹]+)?)([^0-9۰-۹]*)$/);
      if(!m) return;
      var prefix=m[1]||'', numStr=m[2]||'', suffix=m[3]||'';
      var normalized=toEnDigits(numStr).replace(/\u2212/g,'-').replace(/[,٬]/g,'').replace('٫','.');
      var target=Number(normalized);
      if(!Number.isFinite(target) || target===0) return;
      var decMatch=normalized.split('.')[1];
      var decimals=decMatch?Math.min(3, decMatch.length):0;
      el.setAttribute('data-pv-counted','1');
      var duration=320;
      var start=performance.now();
      var from=target*0.35;
      function step(now){
        if(!el.isConnected) return;
        var t=Math.min(1, (now-start)/duration);
        var eased=1-Math.pow(1-t, 3);
        var val=from+(target-from)*eased;
        if(t>=1){
          el.textContent=raw;
          return;
        }
        el.textContent=prefix+formatPersianNumber(val, decimals)+suffix;
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  // ---------------------------------------------------------------------------
  // Item 3E: Pull-to-Refresh Gesture (transform & opacity ONLY, mobile safe)
  // ---------------------------------------------------------------------------
  function installPullToRefresh(){
    var indicator=document.createElement('div');
    indicator.className='pv-ptr-indicator';
    indicator.setAttribute('aria-live','polite');
    indicator.innerHTML='<span class="pv-ptr-dot" aria-hidden="true"></span><span class="pv-ptr-label">بکشید برای بروزرسانی</span>';
    document.body.appendChild(indicator);
    var label=indicator.querySelector('.pv-ptr-label');

    var startY=0, startX=0, pulling=false, ready=false, refreshing=false;
    var THRESHOLD=72;

    function resetIndicator(){
      pulling=false; ready=false;
      indicator.classList.remove('pv-ptr-dragging','pv-ptr-ready');
      indicator.style.opacity='0';
      indicator.style.transform='translate3d(-50%,-64px,0) scale(0.92)';
    }

    window.addEventListener('touchstart', function(e){
      if(refreshing || document.body.classList.contains('modal-open')) return;
      if((window.scrollY||0)>2) return;
      if(!e.touches || e.touches.length!==1) return;
      startY=e.touches[0].clientY;
      startX=e.touches[0].clientX;
      pulling=true;
      ready=false;
    }, {passive:true});

    window.addEventListener('touchmove', function(e){
      if(!pulling || refreshing || !e.touches || e.touches.length!==1) return;
      var dy=e.touches[0].clientY-startY;
      var dx=Math.abs(e.touches[0].clientX-startX);
      if(dy<=0 || dx>dy*1.2 || (window.scrollY||0)>2){
        resetIndicator();
        return;
      }
      var damped=Math.min(108, dy*0.48);
      var ratio=Math.min(1, damped/THRESHOLD);
      indicator.classList.add('pv-ptr-dragging');
      indicator.style.opacity=String(Math.min(1, ratio*1.1));
      indicator.style.transform='translate3d(-50%,'+(damped-56).toFixed(1)+'px,0) scale('+(0.92+ratio*0.08).toFixed(3)+')';
      var nowReady=damped>=THRESHOLD;
      if(nowReady!==ready){
        ready=nowReady;
        indicator.classList.toggle('pv-ptr-ready', ready);
        label.textContent=ready?'رها کنید برای بروزرسانی':'بکشید برای بروزرسانی';
        if(ready) previewHaptic('light');
      }
    }, {passive:true});

    function finishPull(){
      if(!pulling) return;
      var shouldRefresh=ready && !refreshing;
      if(!shouldRefresh){ resetIndicator(); return; }
      refreshing=true;
      pulling=false;
      previewHaptic('medium');
      indicator.classList.remove('pv-ptr-dragging');
      indicator.style.opacity='1';
      indicator.style.transform='translate3d(-50%,8px,0) scale(1)';
      label.textContent='در حال بروزرسانی…';
      var job=(typeof window.load==='function')?window.load():Promise.resolve();
      Promise.resolve(job).catch(function(){}).finally(function(){
        refreshing=false;
        setTimeout(resetIndicator, 220);
      });
    }

    window.addEventListener('touchend', finishPull, {passive:true});
    window.addEventListener('touchcancel', resetIndicator, {passive:true});
  }

  // ---------------------------------------------------------------------------
  // Item 4A: Partial DOM Updates on Hot Paths (preserve focus & scroll!)
  // ---------------------------------------------------------------------------
  function tryPartialRender(page, pages){
    if(page!==lastRenderedPage) return false;
    var main=document.querySelector('#app main');
    if(!main) return false;
    // Hot path 1: expenses search/filter active -> update only #expensesList
    var active=document.activeElement;
    if(page==='expenses' && active && active.closest && active.closest('#app main') && (active.tagName==='INPUT' || active.tagName==='SELECT')){
      if(typeof window.updateExpensesList==='function'){
        window.updateExpensesList();
        return true;
      }
    }
    // Hot path 2: attendance toggle -> patch only changed rows in-place preserving scroll
    if(page==='attendance' && pages && typeof pages.attendance==='function'){
      var scrollY=window.scrollY||0;
      var tmp=document.createElement('div');
      tmp.innerHTML=pages.attendance();
      var nextMain=tmp.querySelector('main');
      if(nextMain){
        main.innerHTML=nextMain.innerHTML;
        if(typeof window.bindForms==='function') window.bindForms();
        window.scrollTo(0, scrollY);
        return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Item 4B: Progressive Rendering for Long Lists (batch + IntersectionObserver)
  // ---------------------------------------------------------------------------
  function disconnectListObservers(){
    while(activeListObservers.length){
      try{ activeListObservers.pop().disconnect(); }catch(e){}
    }
  }

  function applyProgressiveList(container, itemSelector, batchSize){
    if(!container) return;
    var limit=batchSize||DEFAULT_BATCH;
    var items=Array.prototype.slice.call(container.querySelectorAll(itemSelector));
    if(items.length<=limit) return;
    var shown=limit;
    for(var i=shown; i<items.length; i++){
      items[i].hidden=true;
      items[i].setAttribute('data-pv-deferred','1');
    }
    var wrap=container.querySelector(':scope > .pv-load-more-wrap[data-pv-prog]');
    if(wrap) wrap.remove();
    wrap=document.createElement('div');
    wrap.className='pv-load-more-wrap';
    wrap.setAttribute('data-pv-prog','1');
    var btn=document.createElement('button');
    btn.type='button';
    btn.className='pv-load-more-btn';
    function updateLabel(){
      var rem=items.length-shown;
      if(rem<=0){ wrap.remove(); return; }
      btn.textContent='نمایش بیشتر ('+toFaDigits(rem)+' مورد باقی‌مانده)';
    }
    function revealNext(){
      var end=Math.min(items.length, shown+limit);
      for(var j=shown; j<end; j++){
        items[j].hidden=false;
        items[j].removeAttribute('data-pv-deferred');
      }
      shown=end;
      updateLabel();
    }
    btn.addEventListener('click', function(){
      previewHaptic('light');
      revealNext();
    });
    updateLabel();
    wrap.appendChild(btn);
    container.appendChild(wrap);

    if(typeof window.IntersectionObserver==='function'){
      var io=new IntersectionObserver(function(entries){
        if(entries.some(function(e){ return e.isIntersecting; })){
          revealNext();
          if(shown>=items.length) io.disconnect();
        }
      }, {rootMargin:'180px'});
      io.observe(wrap);
      activeListObservers.push(io);
    }
  }

  // ---------------------------------------------------------------------------
  // Item 4C: Right-Sized & Lazy Images (CLS = 0)
  // ---------------------------------------------------------------------------
  function optimizeImages(root){
    var imgs=(root||document).querySelectorAll('img');
    imgs.forEach(function(img){
      if(!img.getAttribute('loading')) img.setAttribute('loading','lazy');
      if(!img.getAttribute('decoding')) img.setAttribute('decoding','async');
      img.classList.add('pv-lazy-img');
    });
  }

  // ---------------------------------------------------------------------------
  // Milestone 1 Page Decorators (preserved 100%)
  // ---------------------------------------------------------------------------
  function currentPage(){
    var h='';
    try{ h=String(location.hash||'').replace(/^#/,'').split('?')[0]; }catch(e){}
    return h||'home';
  }

  function pill(text, kind){
    var s=document.createElement('span');
    s.className='pv-pill pv-pill-'+kind;
    s.textContent=text;
    return s;
  }

  function decorateRegister(main){
    var form=main.querySelector('#columnForm');
    if(form) form.classList.add('pv-form-card');
    var weight=main.querySelector('#colWeight');
    if(weight && !weight.getAttribute('inputmode')) weight.setAttribute('inputmode','decimal');
    var amount=main.querySelector('#liveAmount');
    if(amount){
      var host=amount.closest('.rd-sticky-submit') || amount.parentElement;
      if(host) host.classList.add('pv-amount-card');
      amount.classList.add('pv-num');
    }
    var list=main.querySelector('#codeAcList');
    if(list) list.classList.add('pv-ac-list');
  }

  function decorateAttendance(main){
    var rows=main.querySelectorAll('.card .row');
    rows.forEach(function(row){
      if(row.getAttribute('data-pv-att')) return;
      var status=row.querySelector('.muted');
      if(!status) return;
      var label=(status.textContent||'').trim();
      if(!/^(حاضر|غایب|نیم‌روز|تعطیل|هنوز ثبت نشده)$/.test(label)) return;
      row.setAttribute('data-pv-att','1');
      row.classList.add('pv-att-row');
      var kind=label==='حاضر'?'ok':label==='غایب'?'danger':label==='تعطیل'?'warn':label==='نیم‌روز'?'warn':'muted';
      status.classList.add('pv-status-source');
      if(!row.querySelector('.pv-pill')) status.parentElement.appendChild(pill(label, kind));
      row.querySelectorAll('button').forEach(function(b){ b.classList.add('pv-touch'); });
    });
  }

  function decorateExpenses(main){
    var cards=main.querySelectorAll(':scope > .card');
    cards.forEach(function(card){
      var t=(card.textContent||'');
      if((t.indexOf('این ماه:')===0 || t.indexOf('این ماه:')>-1) && card.querySelector('b') && !card.querySelector('form') && !card.querySelector('input')){
        card.classList.add('pv-summary-strip');
      }
    });
    var list=main.querySelector('#expensesList');
    if(!list) return;
    list.querySelectorAll(':scope > .card').forEach(function(card){
      card.classList.add('pv-expense-card');
      var meta=card.querySelector('p');
      if(!meta || meta.querySelector('.pv-pill')) return;
      var text=meta.textContent||'';
      var parts=text.split('•').map(function(x){return x.trim();}).filter(Boolean);
      if(parts.length>=2){
        var badge=pill(parts[1], 'muted');
        badge.classList.add('pv-payer');
        meta.appendChild(badge);
      }
    });
  }

  function decorateProjects(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      if(card.matches('form') || card.getAttribute('data-action')==='project.create') return;
      card.classList.add('pv-project-card');
      var h=card.querySelector(':scope > h2');
      if(h && !h.querySelector('.pv-pill')) h.appendChild(pill('فعال','ok'));
      card.querySelectorAll(':scope > .card').forEach(function(ph){ ph.classList.add('pv-phase-card'); });
    });
  }

  function decorateInvoices(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      if(card.querySelector('.badge-invoice-draft, .badge-invoice-sent, .badge-invoice-approved, .badge-invoice-paid, .badge-invoice-cancelled, [class*="badge-invoice-"]')){
        card.classList.add('pv-invoice-card');
      }
    });
    applyProgressiveList(main, ':scope > .pv-invoice-card', DEFAULT_BATCH);
  }

  function decorateNotes(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      if(card.querySelector('form')) { card.classList.add('pv-note-form'); return; }
      if(card.querySelector('b bdi, b .num-ltr')) card.classList.add('pv-note-card');
    });
    applyProgressiveList(main, ':scope > .pv-note-card', DEFAULT_BATCH);
  }

  function decorateCompare(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      card.classList.add('pv-compare-card');
      card.querySelectorAll('p').forEach(function(p){ p.classList.add('pv-num'); });
    });
  }

  function decorateSupport(main){
    applyProgressiveList(main, ':scope > .card:not(:first-child)', DEFAULT_BATCH);
  }

  function markPage(isRouteChange){
    var page=currentPage();
    document.documentElement.setAttribute('data-pv-page', page);
    var main=document.querySelector('#app main');
    if(!main) return;

    if(isRouteChange && !prefersReducedMotion()){
      main.classList.remove('pv-page-enter');
      void main.offsetWidth;
      main.classList.add('pv-page-enter');
      var fab=document.querySelector('#bottomNav button[data-nav-id="register"]');
      if(fab){
        fab.classList.remove('pv-fab-hidden','pv-fab-enter');
        void fab.offsetWidth;
        fab.classList.add('pv-fab-enter');
      }
    }

    disconnectListObservers();
    if(PAGES[page]){
      if(page==='register') decorateRegister(main);
      if(page==='attendance') decorateAttendance(main);
      if(page==='expenses') decorateExpenses(main);
      if(page==='projects') decorateProjects(main);
      if(page==='invoices') decorateInvoices(main);
      if(page==='notes') decorateNotes(main);
      if(page==='compare') decorateCompare(main);
      if(page==='support') decorateSupport(main);
    }

    installModalCloseAnimation();
    optimizeImages(main);
    animateKpiNumbers(main, page);

    // Defer secondary non-critical work to idle time
    scheduleIdle(function(){
      try{ optimizeImages(document.getElementById('app')); }catch(e){}
    });
  }

  function schedule(){
    if(schedule.queued) return;
    schedule.queued=true;
    requestAnimationFrame(function(){
      schedule.queued=false;
      try{ markPage(false); }catch(e){}
    });
  }

  // Register clean preview hooks consumed by app.js ONLY when IS_PREVIEW_SHELL is true
  window.__pvHooks={
    tryPartialRender:tryPartialRender,
    onAfterRender:function(page, wasPartial){
      var isRoute=page!==lastRenderedPage;
      lastRenderedPage=page;
      markPage(isRoute && !wasPartial);
      if(navigator.onLine===false){
        showAsyncBanner('اتصال اینترنت قطع است؛ تغییرات قابل صف در گوشی ذخیره می‌شوند.', 'offline', function(){
          if(typeof window.load==='function') return window.load();
        });
      }
    },
    onToast:function(msg, type){
      if(type==='success') previewHaptic('success');
      else if(type==='error') previewHaptic('warning');
    },
    onLoadError:function(msg){
      clearStuckSpinners();
      previewHaptic('warning');
      showAsyncBanner(msg||'اتصال به سرور برقرار نشد.', navigator.onLine===false?'offline':'error', function(){
        if(typeof window.load==='function') return window.load();
      });
    }
  };

  // Expose structured API for automated verification & diagnostics
  window.RASIN_PREVIEW_API={
    version:(window.RASIN_PREVIEW_CHANNEL&&window.RASIN_PREVIEW_CHANNEL.version)||'',
    previewHaptic:previewHaptic,
    prefersReducedMotion:prefersReducedMotion,
    scheduleIdle:scheduleIdle,
    fetchWithRetry:fetchWithRetry,
    runWithSubmitLock:runWithSubmitLock,
    createSafeStorage:createSafeStorage,
    createSwConflictGuard:createSwConflictGuard,
    showAsyncBanner:showAsyncBanner,
    clearAsyncBanner:clearAsyncBanner,
    clearStuckSpinners:clearStuckSpinners,
    applyProgressiveList:applyProgressiveList,
    safeLocal:safeLocal,
    safeSession:safeSession
  };

  function start(){
    // Wire progressive "نمایش بیشتر" button for expenses (partial update, zero full #app render!)
    document.addEventListener('click', function(ev){
      var more=ev.target && ev.target.closest ? ev.target.closest('[data-pv-more="expenses"]') : null;
      if(more){
        previewHaptic('light');
        window.__pvExpenseLimit=(window.__pvExpenseLimit||DEFAULT_BATCH)+DEFAULT_BATCH;
        if(typeof window.updateExpensesList==='function') window.updateExpensesList();
        return;
      }
      var navBtn=ev.target && ev.target.closest ? ev.target.closest('#bottomNav button[data-nav-id]') : null;
      if(navBtn) previewHaptic('light');
    });

    window.addEventListener('offline', function(){
      showAsyncBanner('اینترنت قطع شد؛ پس از وصل شدن دوباره تلاش کنید.', 'offline', function(){
        if(typeof window.load==='function') return window.load();
      });
    });
    window.addEventListener('online', function(){
      clearAsyncBanner();
    });

    installModalCloseAnimation();
    installFabScrollAnimation();
    installPullToRefresh();
    installDoubleSubmitGuard();

    // SW single-reload guard in preview mode
    if('serviceWorker' in navigator){
      createSwConflictGuard(navigator.serviceWorker, function(){
        // Guard only prevents loops; app.js handles user-initiated reload.
      }, safeSession);
    }

    lastRenderedPage=currentPage();
    markPage(true);

    var root=document.getElementById('app')||document.body;
    if(root && window.MutationObserver){
      new MutationObserver(schedule).observe(root,{childList:true,subtree:true});
    }
    window.addEventListener('hashchange', function(){
      animatedKpiSig='';
      markPage(true);
    });
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  // Preview 5: SW sync (preview channel only) + structured KPI summary tiles
  try{
    if(typeof IS_PREVIEW_SHELL!=='undefined'&&IS_PREVIEW_SHELL&&navigator.serviceWorker && navigator.serviceWorker.controller){
      navigator.serviceWorker.controller.postMessage({type:'PREVIEW_MODE',enabled:true});
    }
  }catch(e){}

  function enhanceSummaryStrips(root){
    if(!root || !root.querySelectorAll) return;
    var cards=root.querySelectorAll('#expensesSummary, .pv-summary-card');
    for(var i=0;i<cards.length;i++){
      var el=cards[i];
      if(!el || el.getAttribute('data-pv-kpi-done')==='1') continue;
      if(el.querySelector('.pv-kpi-strip') || el.querySelector('input,select,button,table')) continue;
      var raw=(el.textContent||'').trim();
      if(!raw || raw.indexOf(':')===-1) continue;
      var parts=raw.split(/[•·|\n]+/).map(function(s){return s.trim();}).filter(Boolean);
      if(parts.length<2) continue;
      var tiles=[];
      for(var j=0;j<parts.length;j++){
        var idx=parts[j].indexOf(':');
        if(idx===-1) continue;
        var lbl=parts[j].slice(0,idx).trim();
        var val=parts[j].slice(idx+1).trim();
        if(lbl && val) tiles.push({lbl:lbl,val:val});
      }
      if(tiles.length>=2){
        var strip=document.createElement('div');
        strip.className='pv-kpi-strip';
        for(var k=0;k<tiles.length;k++){
          var t=document.createElement('div');
          t.className='pv-kpi-tile';
          var l=document.createElement('span');
          l.className='pv-kpi-tile-label';
          l.textContent=tiles[k].lbl;
          var v=document.createElement('span');
          v.className='pv-kpi-tile-val pv-num';
          v.textContent=tiles[k].val;
          t.appendChild(l); t.appendChild(v);
          strip.appendChild(t);
        }
        el.innerHTML='';
        el.appendChild(strip);
        el.setAttribute('data-pv-kpi-done','1');
      }
    }
  }
  if(window.__pvHooks){
    var _origAfter=window.__pvHooks.onAfterRender;
    window.__pvHooks.onAfterRender=function(page,partial){
      if(typeof _origAfter==='function') try{_origAfter(page,partial);}catch(e){}
      try{ enhanceSummaryStrips(document.getElementById('app')||document); }catch(e){}
    };
  }
  try{ enhanceSummaryStrips(document.getElementById('app')||document); }catch(e){}


  // ---------------------------------------------------------------------------
  // 79-preview.9: Live money input formatting (thousands separators + million-toman hint)
  // Preview channel only. Stable files are untouched; app.js reads these fields
  // through num() (and investments.js through parseAmountInput()), both of which
  // accept Persian digits and the U+066C thousands separator.
  // ---------------------------------------------------------------------------
  var PV_FA = '\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9';
  var PV_SEP = '\u066C';
  var PV_MONEY_IDS = { importNewProjPrice: 1, invTxnAmt: 1, invExpAmt: 1, invSalePrice: 1, invSaleFees: 1, invFormPrice: 1, invFormEstVal: 1, invLedgerAmt: 1, invSettleAmt: 1, plEntryAmt: 1, plFinAmt: 1, plAccOpen: 1 };
  var PV_MONEY_ACTIONS = { 'expense.create': 1, 'expense.update': 1, 'payment.create': 1, 'payment.update': 1, 'payout.create': 1 };
  var PV_PRICE_ACTIONS = { 'project.create': 1, 'project.update': 1 };

  function pvToLatinDigits(s){
    return String(s == null ? '' : s)
      .replace(/[\u06F0-\u06F9]/g, function(d){ return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function(d){ return String(d.charCodeAt(0) - 0x0660); });
  }
  function pvToFaDigits(s){
    return String(s == null ? '' : s).replace(/[0-9]/g, function(d){ return PV_FA.charAt(+d); });
  }
  function pvIsDigitChar(ch){
    return /[0-9\u06F0-\u06F9\u0660-\u0669]/.test(ch);
  }
  // Integer toman digits only: separators, spaces and signs are dropped; a
  // decimal part (dot or U+066B) is dropped rather than merged into the integer.
  function pvMoneyDigits(raw){
    var s = pvToLatinDigits(raw);
    var cut = s.search(/[.\u066B]/);
    if (cut >= 0) s = s.slice(0, cut);
    s = s.replace(/[^0-9]/g, '');
    s = s.replace(/^0+(?=\d)/, '');
    return s;
  }
  function pvGroupLatin(digits){
    return String(digits).replace(/\B(?=(\d{3})+(?!\d))/g, PV_SEP);
  }
  function pvFormatMoney(raw){
    var d = pvMoneyDigits(raw);
    if (!d) return '';
    return pvToFaDigits(pvGroupLatin(d));
  }
  function pvMillionHint(raw){
    var digits = pvMoneyDigits(raw);
    if (!digits || digits === '0') return '';
    var groups = [];
    var rest = digits;
    while (rest.length > 3 && groups.length < 3) {
      groups.unshift(rest.slice(-3));
      rest = rest.slice(0, -3);
    }
    groups.unshift(rest);
    var units = ['', 'هزار', 'میلیون', 'میلیارد'];
    var parts = [];
    for (var i = 0; i < groups.length; i++) {
      var group = groups[i].replace(/^0+(?=\d)/, '');
      if (group === '0') continue;
      var unit = units[groups.length - 1 - i];
      parts.push(pvToFaDigits(pvGroupLatin(group)) + (unit ? ' ' + unit : ''));
    }
    return parts.join(' و ') + ' تومان';
  }
  function pvIsMoneyInput(el){
    if (!el || el.tagName !== 'INPUT') return false;
    var type = String(el.getAttribute('type') || 'text').toLowerCase();
    if (el.hasAttribute('data-pv-orig-type')) type = String(el.getAttribute('data-pv-orig-type')).toLowerCase();
    if (type !== 'text' && type !== 'number' && type !== 'tel') return false;
    if (el.id && PV_MONEY_IDS[el.id]) return true;
    if (el.hasAttribute('data-inv-contrib')) return true;
    var name = el.getAttribute('name') || '';
    if (name !== 'amount' && name !== 'price') return false;
    var form = el.form || (el.closest ? el.closest('form') : null);
    if (!form) return false;
    var act = form.getAttribute('data-action') || '';
    if (name === 'price') return !!PV_PRICE_ACTIONS[act];
    if (PV_MONEY_ACTIONS[act]) return true;
    // Edit modal for partner payout / advance (showActionModal -> #featureEditForm)
    return form.id === 'featureEditForm';
  }
  function pvHintFor(input){
    var wrap = input.parentNode;
    if (!wrap || !wrap.classList || !wrap.classList.contains('pv-money-wrap')) return null;
    for (var i = 0; i < wrap.children.length; i++) {
      if (wrap.children[i].classList && wrap.children[i].classList.contains('pv-money-hint')) return wrap.children[i];
    }
    return null;
  }
  function pvUpdateHint(input){
    var hint = pvHintFor(input);
    if (!hint) return;
    var text = pvMillionHint(input.value);
    if (hint.textContent !== text) hint.textContent = text;
    if (text) { if (hint.hidden) hint.hidden = false; }
    else if (!hint.hidden) hint.hidden = true;
  }
  function pvEnhanceMoneyInput(input){
    if (!input || input.getAttribute('data-pv-money') === '1') { if (input) pvSyncMoneyInput(input); return; }
    if (!pvIsMoneyInput(input)) return;
    var type = String(input.getAttribute('type') || 'text').toLowerCase();
    if (type === 'number') {
      input.setAttribute('data-pv-orig-type', 'number');
      input.setAttribute('type', 'text');
    }
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('data-pv-money', '1');
    var wrap = document.createElement('span');
    wrap.className = 'pv-money-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    var hint = document.createElement('span');
    hint.className = 'pv-money-hint';
    hint.hidden = true;
    hint.setAttribute('aria-live', 'polite');
    wrap.appendChild(hint);
    pvSyncMoneyInput(input);
  }
  function pvSyncMoneyInput(input){
    if (!input || input.getAttribute('data-pv-money') !== '1') return;
    var formatted = pvFormatMoney(input.value);
    if (input.value !== formatted) {
      var focused = document.activeElement === input;
      var caret = null;
      if (focused) { try { caret = input.selectionStart; } catch (e) {} }
      input.value = formatted;
      if (focused && caret != null) { try { input.setSelectionRange(formatted.length, formatted.length); } catch (e) {} }
    }
    pvUpdateHint(input);
  }
  function pvScanMoneyInputs(root){
    var scope = root && root.querySelectorAll ? root : document;
    var list = scope.querySelectorAll('input');
    for (var i = 0; i < list.length; i++) pvEnhanceMoneyInput(list[i]);
    if (root && root.tagName === 'INPUT') pvEnhanceMoneyInput(root);
  }
  function pvCountDigits(str){
    var n = 0;
    for (var i = 0; i < str.length; i++) if (pvIsDigitChar(str.charAt(i))) n++;
    return n;
  }
  function pvCaretForDigits(formatted, count){
    if (count <= 0) return 0;
    var seen = 0;
    for (var i = 0; i < formatted.length; i++) {
      if (pvIsDigitChar(formatted.charAt(i))) {
        seen++;
        if (seen === count) return i + 1;
      }
    }
    return formatted.length;
  }
  function pvReformatLive(input){
    var value = input.value;
    var caret = value.length;
    try { if (input.selectionStart != null) caret = input.selectionStart; } catch (e) {}
    var before = value.slice(0, caret);
    var digitsBefore = pvCountDigits(before);
    // Leading zeros are stripped, so discount them from the caret digit count.
    var allDigits = pvToLatinDigits(value);
    var cut = allDigits.search(/[.\u066B]/);
    if (cut >= 0) allDigits = allDigits.slice(0, cut);
    var intDigits = allDigits.replace(/[^0-9]/g, '');
    var lead = (intDigits.match(/^0+(?=\d)/) || [''])[0].length;
    if (lead) {
      var leadBefore = 0;
      var seenDigits = 0;
      var latinBefore = pvToLatinDigits(before);
      for (var k = 0; k < latinBefore.length && seenDigits < lead; k++) {
        if (/[0-9]/.test(latinBefore.charAt(k))) { seenDigits++; leadBefore++; }
      }
      digitsBefore = Math.max(0, digitsBefore - leadBefore);
    }
    var formatted = pvFormatMoney(value);
    if (formatted !== value) input.value = formatted;
    var pos = pvCaretForDigits(formatted, digitsBefore);
    try { input.setSelectionRange(pos, pos); } catch (e) {}
    pvUpdateHint(input);
  }

  function pvInstallMoneyFormatting(){
    if (!document.body || window.__pvMoneyInstalled) return;
    window.__pvMoneyInstalled = true;

    document.addEventListener('input', function(e){
      var t = e.target;
      if (!t || t.tagName !== 'INPUT') return;
      if (t.getAttribute('data-pv-money') !== '1') {
        if (!pvIsMoneyInput(t)) return;
        pvEnhanceMoneyInput(t);
        if (t.getAttribute('data-pv-money') !== '1') return;
      }
      pvReformatLive(t);
    }, true);

    // Backspace/Delete next to a separator should remove the adjacent digit,
    // otherwise the separator is simply re-inserted and the key seems dead.
    document.addEventListener('beforeinput', function(e){
      var t = e.target;
      if (!t || t.tagName !== 'INPUT' || t.getAttribute('data-pv-money') !== '1') return;
      var type = e.inputType;
      if (type !== 'deleteContentBackward' && type !== 'deleteContentForward') return;
      var start = t.selectionStart, end = t.selectionEnd;
      if (start == null || start !== end) return;
      var v = t.value;
      var from, to;
      if (type === 'deleteContentBackward') {
        if (start === 0 || v.charAt(start - 1) !== PV_SEP) return;
        to = start;
        from = start - 1;
        while (from > 0 && !pvIsDigitChar(v.charAt(from - 1))) from--;
        if (from > 0) from--;
      } else {
        if (start >= v.length || v.charAt(start) !== PV_SEP) return;
        from = start;
        to = start + 1;
        while (to < v.length && !pvIsDigitChar(v.charAt(to))) to++;
        if (to < v.length) to++;
      }
      e.preventDefault();
      var digitsBefore = pvCountDigits(v.slice(0, from));
      t.value = v.slice(0, from) + v.slice(to);
      var formatted = pvFormatMoney(t.value);
      t.value = formatted;
      var pos = pvCaretForDigits(formatted, digitsBefore);
      try { t.setSelectionRange(pos, pos); } catch (err) {}
      pvUpdateHint(t);
      try { t.dispatchEvent(new Event('input', { bubbles: true })); } catch (err) {}
    }, true);

    document.addEventListener('focusin', function(e){
      var t = e.target;
      if (t && t.tagName === 'INPUT') {
        if (t.getAttribute('data-pv-money') === '1') pvSyncMoneyInput(t);
        else if (pvIsMoneyInput(t)) pvEnhanceMoneyInput(t);
      }
    }, true);

    var pending = false;
    function scanSoon(){
      if (pending) return;
      pending = true;
      var run = function(){ pending = false; try { pvScanMoneyInputs(document); } catch (e) {} };
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run);
      else setTimeout(run, 16);
    }
    if (window.MutationObserver) {
      new MutationObserver(scanSoon).observe(document.body, { childList: true, subtree: true });
    }
    pvScanMoneyInputs(document);
  }

  window.RasinAmountFormat = {
    digits: pvMoneyDigits,
    format: pvFormatMoney,
    millionHint: pvMillionHint,
    isMoneyInput: pvIsMoneyInput,
    scan: pvScanMoneyInputs
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pvInstallMoneyFormatting);
  else pvInstallMoneyFormatting();

})();

/* === PROMOTED v80 INVESTMENTS === */
// Rasin Saze — Investment Assets Module (Preview Channel Only)
// Pure addEventListener / event delegation, zero inline handlers, zero emojis,
// memory-only state, BigInt Largest Remainder math matching backend.
(function () {
  'use strict';

  if (typeof document === 'undefined' || !document.documentElement) return;
  if (window.__rasinInvestments) return;
  function isAdminSession() {
    try { return !!(typeof S !== 'undefined' && S && S.me && S.me.role === 'admin'); }
    catch (e) { return false; }
  }

  // ---------------------------------------------------------------------------
  // Formatting & Digit Helpers
  // ---------------------------------------------------------------------------
  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  function toFa(s) {
    return String(s == null ? '' : s).replace(/[0-9]/g, function (d) { return FA_DIGITS[+d]; });
  }
  function toEn(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function fmtInt(n) {
    var v = Number(n || 0);
    if (!Number.isFinite(v)) v = 0;
    var neg = v < 0;
    var abs = Math.round(Math.abs(v));
    var grouped = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    return (neg && abs > 0 ? '\u2212' : '') + toFa(grouped);
  }
  function fmtSigned(n) {
    var v = Number(n || 0);
    if (!Number.isFinite(v) || v === 0) return toFa('0');
    var sign = v > 0 ? '+' : '\u2212';
    var abs = Math.round(Math.abs(v));
    var grouped = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    return sign + toFa(grouped);
  }
  function fmtPct(n) {
    var v = Number(n || 0);
    if (!Number.isFinite(v)) v = 0;
    var s = (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
    return toFa(s.replace('.', '\u066B')) + '٪';
  }
  function parseAmountInput(raw) {
    var norm = toEn(String(raw == null ? '' : raw)).trim();
    if (!norm) return 0;
    var clean = norm.replace(/[\s,\u066C\u060C]/g, '');
    if (!/^\d+$/.test(clean)) return NaN;
    var n = Number(clean);
    return Number.isSafeInteger(n) ? n : NaN;
  }
  function getTodayJalali() {
    try {
      if (typeof window.todayJalali === 'function') return window.todayJalali();
    } catch (e) {}
    var d = new Date();
    var gy = d.getFullYear(), gm = d.getMonth() + 1, gd = d.getDate();
    var g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    var gy2 = gm > 2 ? gy + 1 : gy;
    var days = 355666 + 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + g_d_m[gm - 1];
    var jy = -1595 + 33 * Math.floor(days / 12053);
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
    var jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
    var jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
    return jy + '-' + String(jm).padStart(2, '0') + '-' + String(jd).padStart(2, '0');
  }
  function notify(msg, type) {
    try {
      if (typeof window.toast === 'function') {
        window.toast(msg, type || 'info');
        return;
      }
    } catch (e) {}
    var el = document.getElementById('invToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'invToast';
      el.style.cssText = 'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:999;padding:10px 16px;border-radius:12px;font-size:13px;font-weight:700;background:#111827;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.28);';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; }, 3200);
  }

  // ---------------------------------------------------------------------------
  // Exact BigInt Largest Remainder Math (matches backend computeInvestmentSaleSnapshot)
  // ---------------------------------------------------------------------------
  function splitProportionalBigInt(netProfit, capitals) {
    var caps = [BigInt(capitals[0] || 0), BigInt(capitals[1] || 0), BigInt(capitals[2] || 0)];
    var totalC = caps[0] + caps[1] + caps[2];
    if (totalC <= 0n) return [0, 0, 0];
    var np = BigInt(Math.round(Number(netProfit || 0)));
    var sign = np < 0n ? -1n : 1n;
    var absP = np < 0n ? -np : np;

    var items = caps.map(function (ci, idx) {
      if (ci <= 0n) return { idx: idx, ci: 0n, base: 0n, rem: -1n };
      var num = absP * ci;
      return { idx: idx, ci: ci, base: num / totalC, rem: num % totalC };
    });
    var sumBase = items.reduce(function (a, x) { return a + x.base; }, 0n);
    var leftover = Number(absP - sumBase);

    var active = items.filter(function (x) { return x.ci > 0n; }).sort(function (a, b) {
      if (b.rem !== a.rem) return b.rem > a.rem ? 1 : -1;
      if (b.ci !== a.ci) return b.ci > a.ci ? 1 : -1;
      return a.idx - b.idx;
    });
    for (var i = 0; i < leftover && i < active.length; i++) active[i].base += 1n;
    return items.map(function (x) { return x.ci > 0n ? Number(sign * x.base) : 0; });
  }

  function computeSalePreview(salePrice, saleFees, capitals, poolExpenses) {
    var caps = [Number(capitals[0] || 0), Number(capitals[1] || 0), Number(capitals[2] || 0)];
    var totalCapital = caps[0] + caps[1] + caps[2];
    var pool = Number(poolExpenses || 0);
    var costBasis = totalCapital + pool;
    var netProceeds = Number(salePrice || 0) - Number(saleFees || 0) - pool;
    var netProfit = netProceeds - totalCapital;
    var profitShares = splitProportionalBigInt(netProfit, caps);
    var settlements = caps.map(function (c, i) { return c + profitShares[i]; });
    var roiPct = costBasis > 0 ? Math.round((netProfit / costBasis) * 10000) / 100 : 0;
    return {
      sale_price: Number(salePrice || 0),
      sale_fees: Number(saleFees || 0),
      pool_expenses: pool,
      total_capital: totalCapital,
      cost_basis: costBasis,
      net_proceeds: netProceeds,
      net_profit: netProfit,
      roi_pct: roiPct,
      capitals: caps,
      profit_shares: profitShares,
      settlements: settlements
    };
  }

  // ---------------------------------------------------------------------------
  // Inline SVG Icons (Zero Emojis)
  // ---------------------------------------------------------------------------
  var ICONS = {
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
    car: '<path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/><path d="M5 12h14"/>',
    mapPin: '<path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    layers: '<polygon points="12 3 21 8 12 13 3 8 12 3"/><polyline points="3 12 12 17 21 12"/><polyline points="3 16 12 21 21 16"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    receipt: '<path d="M4 3h16v18l-3-2-3 2-2-2-2 2-3-2-3 2V3z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    trendingUp: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
    chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
    back: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };
  function svg(name, cls) {
    return '<svg class="inv-ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.layers) + '</svg>';
  }

  // ---------------------------------------------------------------------------
  // Asset Type Schemas (Extensible)
  // ---------------------------------------------------------------------------
  var ASSET_TYPES = [
    { id: 'car', label: 'ماشین', icon: 'car' },
    { id: 'land', label: 'زمین', icon: 'mapPin' },
    { id: 'other', label: 'سایر', icon: 'layers' }
  ];
  var STATUS_LABELS = { active: 'فعال', sold: 'فروخته‌شده', archived: 'آرشیو' };
  var SPEC_LABELS = {
    brand: 'برند',
    model: 'مدل / تیپ',
    year: 'سال ساخت',
    mileage: 'کارکرد (کیلومتر)',
    color: 'رنگ',
    plate: 'شماره پلاک',
    gearbox: 'گیربکس',
    fuel: 'سوخت',
    area_sqm: 'متراژ (مترمربع)',
    location: 'موقعیت / آدرس',
    usage_type: 'کاربری',
    deed_status: 'وضعیت سند',
    registry_no: 'پلاک ثبتی',
    dimensions: 'ابعاد',
    custom_type_label: 'نوع دارایی'
  };

  function typeInfo(id) {
    for (var i = 0; i < ASSET_TYPES.length; i++) if (ASSET_TYPES[i].id === id) return ASSET_TYPES[i];
    return ASSET_TYPES[2];
  }

  // ---------------------------------------------------------------------------
  // Module State (Memory-only — NEVER persisted to browser storage)
  // ---------------------------------------------------------------------------
  var formSeq = 0;
  var st = {
    open: false,
    view: 'list', // 'list' | 'detail' | 'partner'
    activeId: null,
    activePartnerSlot: null,
    activeTab: 'partners', // 'partners' | 'expenses' | 'photos' | 'sale'
    loading: false,
    loadedOnce: false,
    assets: [],
    dashboard: null,
    fund: null,
    partnerDetail: null,
    partnerNames: { 1: 'شریک ۱', 2: 'شریک ۲', 3: 'شریک ۳' },
    filters: { q: '', type: 'all', status: 'all', partner: 'all' },
    modal: null, // null | { kind: 'asset-form', editAsset } | { kind: 'confirm', title, message, confirmLabel, danger, onConfirm }
    lightbox: null // null | { url, caption }
  };

  function pName(slot) {
    return st.partnerNames[slot] || ('شریک ' + toFa(slot));
  }

  // ---------------------------------------------------------------------------
  // API Client
  // ---------------------------------------------------------------------------
  async function api(path, opts) {
    var o = Object.assign({ credentials: 'same-origin' }, opts || {});
    o.headers = Object.assign({ 'x-box-app': '1' }, o.headers || {});
    if (o.body && typeof o.body !== 'string') {
      o.headers['content-type'] = 'application/json';
      o.body = JSON.stringify(o.body);
    }
    var res = await fetch(path, o);
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) cleanupOnLogout();
      var msg = (data && data.error) ? data.error : ('خطای سرور (' + res.status + ')');
      throw new Error(msg);
    }
    return data;
  }

  async function refreshAll(silent) {
    if (!isAdminSession()) return;
    if (!silent) { st.loading = true; renderView(); }
    try {
      var data = await api('/api/investments/fund');
      st.fund = data;
      st.assets = Array.isArray(data.assets) ? data.assets : [];
      st.dashboard = data.dashboard || null;
      if (data.partner_names) st.partnerNames = data.partner_names;
      else if (data.partnerNames) st.partnerNames = data.partnerNames;
      if (st.view === 'partner' && st.activePartnerSlot) {
        try { st.partnerDetail = await api('/api/investments/partners/' + st.activePartnerSlot); } catch (e2) {}
      }
      st.loadedOnce = true;
      updateHomeCardSubtitle();
    } catch (err) {
      if (!silent) notify(err.message || 'خطا در دریافت اطلاعات دارایی‌ها', 'error');
    } finally {
      st.loading = false;
      if (st.open) renderView();
    }
  }

  function upsertAsset(asset) {
    if (!asset || !asset.id) return;
    var found = false;
    for (var i = 0; i < st.assets.length; i++) {
      if (st.assets[i].id === asset.id) { st.assets[i] = asset; found = true; break; }
    }
    if (!found) st.assets.unshift(asset);
    recomputeDashboardLocal();
    updateHomeCardSubtitle();
  }

  function recomputeDashboardLocal() {
    var engaged = 0, realized = 0, activeCount = 0, soldCount = 0, archivedCount = 0;
    var perPartner = [1, 2, 3].map(function (slot) {
      return { partner_slot: slot, engaged_capital: 0, realized_profit: 0, settlement_total: 0, active_assets_count: 0, sold_assets_count: 0 };
    });
    for (var i = 0; i < st.assets.length; i++) {
      var a = st.assets[i], s = a.summary || {};
      var caps = s.capitals || [0, 0, 0];
      if (a.status === 'active') {
        activeCount++;
        engaged += Number(s.total_capital || 0);
        for (var p = 0; p < 3; p++) {
          if (caps[p] > 0) { perPartner[p].engaged_capital += caps[p]; perPartner[p].active_assets_count++; }
        }
      } else if (a.status === 'sold') {
        soldCount++;
        var ss = s.sale_summary;
        if (ss) {
          realized += Number(ss.net_profit || 0);
          for (var q = 0; q < 3; q++) {
            perPartner[q].realized_profit += Number((ss.profit_shares && ss.profit_shares[q]) || 0);
            perPartner[q].settlement_total += Number((ss.settlements && ss.settlements[q]) || 0);
          }
        }
      } else if (a.status === 'archived') {
        archivedCount++;
      }
    }
    st.dashboard = {
      engaged_capital: engaged,
      realized_profit: realized,
      active_count: activeCount,
      sold_count: soldCount,
      archived_count: archivedCount,
      total_count: st.assets.length,
      per_partner: perPartner
    };
  }

  function getActiveAsset() {
    for (var i = 0; i < st.assets.length; i++) if (st.assets[i].id === st.activeId) return st.assets[i];
    return null;
  }

  // ---------------------------------------------------------------------------
  // Image Compression (Client-side <= 850KB)
  // ---------------------------------------------------------------------------
  var TARGET_PHOTO_BYTES = 850 * 1024;
  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(new Error('خطا در خواندن فایل عکس')); };
      r.readAsDataURL(file);
    });
  }
  function loadImageEl(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('فرمت فایل عکس قابل پردازش نیست')); };
      img.src = src;
    });
  }
  async function preparePhotoBase64(file) {
    var allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (file.type && allowed.indexOf(file.type) === -1) {
      throw new Error('فقط فایل‌های JPG، PNG یا WebP مجاز هستند');
    }
    var rawUrl = await readFileAsDataUrl(file);
    if (file.size <= TARGET_PHOTO_BYTES && allowed.indexOf(file.type) !== -1) {
      return rawUrl;
    }
    var img = await loadImageEl(rawUrl);
    var maxSide = 1600;
    var w = img.naturalWidth || img.width || 800;
    var h = img.naturalHeight || img.height || 600;
    if (w > maxSide || h > maxSide) {
      if (w >= h) { h = Math.round((h * maxSide) / w); w = maxSide; }
      else { w = Math.round((w * maxSide) / h); h = maxSide; }
    }
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    var quality = 0.82;
    var out = canvas.toDataURL('image/jpeg', quality);
    while (out.length * 0.75 > TARGET_PHOTO_BYTES && quality > 0.35) {
      quality -= 0.12;
      out = canvas.toDataURL('image/jpeg', quality);
    }
    if (out.length * 0.75 > 940 * 1024) {
      throw new Error('حجم عکس حتی پس از فشرده‌سازی بیش از حد مجاز است');
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Filtering Helpers
  // ---------------------------------------------------------------------------
  function getFilteredAssets() {
    var q = toEn(st.filters.q || '').trim().toLowerCase();
    return st.assets.filter(function (a) {
      if (st.filters.type !== 'all' && a.asset_type !== st.filters.type) return false;
      if (st.filters.status !== 'all' && a.status !== st.filters.status) return false;
      if (st.filters.partner !== 'all') {
        var idx = Number(st.filters.partner) - 1;
        var caps = (a.summary && a.summary.capitals) || [0, 0, 0];
        if (!(caps[idx] > 0)) return false;
      }
      if (q) {
        var hay = [a.title, a.seller, a.buyer, a.note, a.purchase_note, a.sale_note, a.purchase_date, a.sale_date];
        var m = a.meta || {};
        Object.keys(m).forEach(function (k) {
          if (k === 'custom_fields' && Array.isArray(m[k])) {
            m[k].forEach(function (cf) { hay.push(cf.label, cf.value); });
          } else {
            hay.push(m[k]);
          }
        });
        var joined = toEn(hay.filter(Boolean).join(' ')).toLowerCase();
        if (joined.indexOf(q) === -1) return false;
      }
      return true;
    });
  }
  function hasActiveFilters() {
    return !!(st.filters.q.trim() || st.filters.type !== 'all' || st.filters.status !== 'all' || st.filters.partner !== 'all');
  }

  // ---------------------------------------------------------------------------
  // Rendering: Dashboard & List View
  // ---------------------------------------------------------------------------
  function renderAssetSubtitle(a) {
    var parts = [];
    var m = a.meta || {};
    if (a.asset_type === 'car') {
      if (m.brand || m.model) parts.push([m.brand, m.model].filter(Boolean).join(' '));
      if (m.year) parts.push(toFa(m.year));
      if (m.mileage != null && m.mileage !== '') parts.push(fmtInt(m.mileage) + ' کیلومتر');
    } else if (a.asset_type === 'land') {
      if (m.area_sqm) parts.push(fmtInt(m.area_sqm) + ' مترمربع');
      if (m.location) parts.push(m.location);
      if (m.deed_status) parts.push(m.deed_status);
    } else if (m.custom_type_label) {
      parts.push(m.custom_type_label);
    }
    if (a.purchase_date) parts.push('<bdi dir="ltr">' + esc(toFa(a.purchase_date)) + '</bdi>');
    return parts.map(function (p) { return p.indexOf('<bdi') === 0 ? p : esc(p); }).join(' • ');
  }

  function renderPartnerChips(a) {
    var s = a.summary || {};
    var caps = s.capitals || [0, 0, 0];
    var pcts = s.shares_pct || [0, 0, 0];
    var chips = [];
    for (var i = 0; i < 3; i++) {
      if (caps[i] > 0) {
        chips.push('<span class="inv-p-chip">' + esc(pName(i + 1)) + ' ' + esc(fmtPct(pcts[i])) + '</span>');
      }
    }
    if (!chips.length) return '<span class="inv-p-chip txt-muted">بدون سرمایه ثبت‌شده</span>';
    return chips.join('');
  }

  function renderProfitCell(a) {
    var s = a.summary || {};
    if (a.status === 'sold' && s.sale_summary) {
      var np = s.sale_summary.net_profit;
      var cls = np > 0 ? 'txt-ok' : (np < 0 ? 'txt-danger' : 'txt-muted');
      return '<bdi dir="ltr" class="' + cls + '">' + esc(fmtSigned(np)) + '</bdi> <small class="txt-muted">(' + esc(fmtPct(s.sale_summary.roi_pct)) + ')</small>';
    }
    return '<span class="txt-muted">در حال نگهداری</span>';
  }


  function partnerBlock(name, lines) {
    return '<div class="inv-partner-block"><b class="inv-partner-block-name">' + esc(name) + '</b><div class="inv-partner-block-lines">' +
      lines.map(function (ln) {
        return '<span class="inv-partner-block-line"><span>' + esc(ln[0]) + '</span><b class="' + (ln[2] || '') + '">' + ln[1] + '</b></span>';
      }).join('') + '</div></div>';
  }

  function partnerBlocksDashboard(d) {
    var html = '<div class="inv-partner-blocks">';
    for (var slot = 1; slot <= 3; slot++) {
      var row = (d.per_partner || [])[slot - 1] || { engaged_capital: 0, realized_profit: 0, settlement_total: 0 };
      var pCls = row.realized_profit > 0 ? 'txt-ok' : (row.realized_profit < 0 ? 'txt-danger' : '');
      html += partnerBlock(pName(slot), [
        ['سرمایه درگیر', esc(fmtInt(row.engaged_capital))],
        ['سود / زیان', '<bdi dir="ltr">' + esc(fmtSigned(row.realized_profit)) + '</bdi>', pCls],
        ['سهم تسویه', esc(fmtInt(row.settlement_total))]
      ]);
    }
    return html + '</div>';
  }


  var PARTNER_COLORS = {
    1: 'var(--accent)',
    2: 'var(--info-text)',
    3: 'var(--ok-text)'
  };
  var LEDGER_KIND_META = {
    contribution: { label: 'آورده سرمایه', badge: 'inv-badge-ok', sign: '+' },
    withdrawal: { label: 'برداشت سرمایه', badge: 'inv-badge-danger', sign: '-' },
    reimbursable_expense: { label: 'هزینه قابل بازپرداخت', badge: 'inv-badge-warn', sign: '+' },
    reimbursable_repayment: { label: 'بازپرداخت هزینه', badge: 'inv-badge-info', sign: '-' },
    reversal: { label: 'سند برگشتی', badge: 'inv-badge-accent', sign: '' },
    settlement_to_partner: { label: 'تسویه به شریک', badge: 'inv-badge-info', sign: '-' },
    settlement_from_partner: { label: 'دریافت تسویه از شریک', badge: 'inv-badge-ok', sign: '+' },
    asset_sale: { label: 'فروش دارایی', badge: 'inv-badge-ok', sign: '+' }
  };

  function fmtCompact(n) {
    var v = Number(n || 0);
    var neg = v < 0 ? '−' : '';
    var abs = Math.abs(v);
    if (abs >= 1e9) return neg + toFa((abs / 1e9).toFixed(1).replace(/\.0$/, '')) + ' م.د';
    if (abs >= 1e6) return neg + toFa((abs / 1e6).toFixed(1).replace(/\.0$/, '')) + ' م';
    if (abs >= 1e3) return neg + toFa((abs / 1e3).toFixed(0)) + ' ه';
    return neg + toFa(String(abs));
  }

  function renderTrendSvg(points, seriesDefs, emptyMsg) {
    if (!points || !points.length) {
      return '<div class="inv-empty-state" style="padding:20px;margin:0"><p style="margin:0;color:var(--muted);font-size:12.5px">' + esc(emptyMsg || 'هنوز داده‌ای برای نمایش نمودار روند ثبت نشده است.') + '</p></div>';
    }
    var W = 520, H = 190, padL = 52, padR = 16, padT = 16, padB = 30;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var allVals = [0];
    for (var i = 0; i < points.length; i++) {
      for (var j = 0; j < seriesDefs.length; j++) {
        allVals.push(Number(points[i][seriesDefs[j].key] || 0));
      }
    }
    var minV = Math.min.apply(null, allVals);
    var maxV = Math.max.apply(null, allVals);
    if (maxV === minV) { maxV = minV + 1; }
    var xOf = function (idx) {
      if (points.length === 1) return padL + plotW / 2;
      return padL + (idx / (points.length - 1)) * plotW;
    };
    var yOf = function (val) {
      return padT + plotH - ((val - minV) / (maxV - minV)) * plotH;
    };
    var gridHtml = '';
    for (var g = 0; g <= 3; g++) {
      var gv = minV + ((maxV - minV) * g) / 3;
      var gy = yOf(gv);
      gridHtml += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--chart-grid)" stroke-width="1" stroke-dasharray="3 3"/>' +
        '<text x="' + (padL - 6) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + esc(fmtCompact(Math.round(gv))) + '</text>';
    }
    var pathsHtml = '';
    for (var s = 0; s < seriesDefs.length; s++) {
      var sd = seriesDefs[s];
      var dStr = '';
      var dots = '';
      for (var k = 0; k < points.length; k++) {
        var px = xOf(k), py = yOf(Number(points[k][sd.key] || 0));
        dStr += (k === 0 ? 'M' : 'L') + px.toFixed(1) + ' ' + py.toFixed(1) + ' ';
        dots += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="3.2" fill="' + sd.color + '"/>';
      }
      if (points.length > 1) {
        pathsHtml += '<path d="' + dStr + '" fill="none" stroke="' + sd.color + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';
      }
      pathsHtml += dots;
    }
    var xLabels = '';
    var step = Math.max(1, Math.ceil(points.length / 5));
    for (var xi = 0; xi < points.length; xi += step) {
      var lx = xOf(xi);
      var lbl = String(points[xi].date || '').slice(5) || String(points[xi].date || '');
      xLabels += '<text x="' + lx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="var(--muted)">' + esc(toFa(lbl)) + '</text>';
    }
    return '<div class="inv-svg-wrap"><svg class="inv-svg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="نمودار روند">' + gridHtml + pathsHtml + xLabels + '</svg></div>';
  }

  function renderPartnerDonutHtml(partners, totalCapital) {
    var r = 62, cx = 82, cy = 82, circ = 2 * Math.PI * r;
    var offset = 0;
    var slices = '';
    var totalPos = 0;
    for (var i = 0; i < partners.length; i++) if (partners[i].net_contribution > 0) totalPos += partners[i].net_contribution;
    if (totalPos <= 0) {
      slices = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--chart-track)" stroke-width="20"/>';
    } else {
      for (var j = 0; j < partners.length; j++) {
        var p = partners[j];
        var val = Math.max(0, Number(p.net_contribution || 0));
        if (val <= 0) continue;
        var frac = val / totalPos;
        var dash = frac * circ;
        var color = PARTNER_COLORS[p.partner_slot] || 'var(--accent)';
        slices += '<circle class="inv-donut-slice" data-inv-partner="' + p.partner_slot + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="20" stroke-dasharray="' + dash.toFixed(2) + ' ' + (circ - dash).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"><title>' + esc(p.display_name) + ': ' + esc(fmtPct(p.share_pct)) + '</title></circle>';
        offset += dash;
      }
    }
    var legend = partners.map(function (p) {
      var color = PARTNER_COLORS[p.partner_slot] || 'var(--accent)';
      return '<button type="button" class="inv-donut-btn" data-inv-partner="' + p.partner_slot + '">' +
        '<span class="inv-donut-btn-l"><span class="inv-legend-dot" style="background:' + color + '"></span><span>' + esc(p.display_name) + '</span></span>' +
        '<span class="inv-donut-btn-r"><b>' + esc(fmtPct(p.share_pct)) + '</b><small>' + esc(fmtInt(p.net_contribution)) + ' تومان</small></span>' +
      '</button>';
    }).join('');

    return '<div class="inv-donut-wrap">' +
      '<svg class="inv-donut-svg" viewBox="0 0 164 164" role="img" aria-label="نمودار دایره‌ای ترکیب شرکا">' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--chart-track)" stroke-width="20"/>' +
        slices +
        '<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" font-size="11" fill="var(--muted)">کل سرمایه</text>' +
        '<text x="' + cx + '" y="' + (cy + 14) + '" text-anchor="middle" font-size="13" font-weight="800" fill="var(--text)">' + esc(fmtCompact(totalCapital)) + '</text>' +
      '</svg>' +
      '<div class="inv-donut-legend">' + legend + '</div>' +
    '</div>';
  }

  function renderLedgerItemRow(tx, allowReverse) {
    var km = LEDGER_KIND_META[tx.kind || tx.entry_type] || { label: tx.kind || tx.entry_type, badge: 'inv-badge-info', sign: '' };
    var signed = Number(tx.signed_amount != null ? tx.signed_amount : tx.amount || 0);
    var amtCls = signed > 0 ? 'is-pos' : (signed < 0 ? 'is-neg' : '');
    var canRev = allowReverse && tx.source !== 'settlement' && tx.source !== 'asset_sale' && (tx.kind || tx.entry_type) !== 'reversal' && !tx.is_reversed;
    return '<div class="inv-txn-row' + (tx.is_reversed ? ' is-reversed' : '') + '">' +
      '<div class="inv-txn-main">' +
        '<div class="inv-txn-top">' +
          '<span class="inv-badge ' + km.badge + '">' + esc(km.label) + '</span>' +
          '<span>' + esc(tx.partner_name || pName(tx.partner_slot)) + '</span>' +
          (tx.asset_title ? '<span class="inv-txn-sub">• ' + esc(tx.asset_title) + '</span>' : '') +
          (tx.is_reversed ? '<span class="inv-badge inv-badge-warn">برگشت‌خورده</span>' : '') +
        '</div>' +
        '<div class="inv-txn-sub"><bdi dir="ltr">' + esc(toFa(tx.date || tx.effective_date || tx.payment_date || '—')) + '</bdi>' + (tx.note ? ' — ' + esc(tx.note) : '') + '</div>' +
      '</div>' +
      '<div class="inv-txn-right">' +
        '<span class="inv-txn-amt ' + amtCls + '"><bdi dir="ltr">' + esc(fmtInt(tx.amount || 0)) + '</bdi> <small>تومان</small></span>' +
        (canRev ? '<button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-reverse="' + esc(tx.id) + '" title="ثبت سند برگشتی">برگشت</button>' : '') +
      '</div>' +
    '</div>';
  }

  function renderFundDashboardSection() {
    var f = st.fund;
    if (!f || !f.summary) return '';
    var sum = f.summary;
    var partners = f.partners || [];
    var trend = f.trend || [];
    var recent = f.recent_transactions || [];

    var kpis = '<section class="inv-kpi-grid" aria-label="کارت‌های خلاصه صندوق">' +
      '<div class="inv-kpi-card is-hero">' +
        '<span class="inv-kpi-title">مانده صندوق (نقدینگی)</span>' +
        '<b class="inv-kpi-val"><bdi dir="ltr">' + esc(fmtInt(sum.fund_cash)) + '</bdi> <small>تومان</small></b>' +
        '<span class="inv-kpi-meta">مجموع نقدینگی در دسترس صندوق</span>' +
      '</div>' +
      '<div class="inv-kpi-card">' +
        '<span class="inv-kpi-title">سود و زیان تحقق‌یافته</span>' +
        '<b class="inv-kpi-val ' + (sum.realized_pl > 0 ? 'is-pos' : (sum.realized_pl < 0 ? 'is-neg' : '')) + '"><bdi dir="ltr">' + esc(fmtSigned(sum.realized_pl)) + '</bdi> <small>تومان</small></b>' +
        '<span class="inv-kpi-meta">' + esc(toFa(sum.sold_count || 0)) + ' معامله نهایی‌شده</span>' +
      '</div>' +
      '<div class="inv-kpi-card">' +
        '<span class="inv-kpi-title">ارزش دارایی‌های فعال</span>' +
        '<b class="inv-kpi-val">' + esc(fmtInt(sum.active_assets_value)) + ' <small>تومان</small></b>' +
        '<span class="inv-kpi-meta"><span>' + esc(toFa(sum.active_count || 0)) + ' دارایی</span>' +
          '<span class="inv-unreal-badge">تحقق‌نیافته: <bdi dir="ltr">' + esc(fmtSigned(sum.unrealized_pl || 0)) + '</bdi></span>' +
        '</span>' +
      '</div>' +
      '<div class="inv-kpi-card">' +
        '<span class="inv-kpi-title">کل سرمایه واردشده (خالص)</span>' +
        '<b class="inv-kpi-val">' + esc(fmtInt(sum.total_net_capital)) + ' <small>تومان</small></b>' +
        '<span class="inv-kpi-meta">آورده: ' + esc(fmtCompact(sum.total_contributed)) + ' • برداشت: ' + esc(fmtCompact(sum.total_withdrawn)) + '</span>' +
      '</div>' +
    '</section>';

    var charts = '<section class="inv-charts-grid" aria-label="نمودارهای صندوق">' +
      '<div class="inv-chart-card">' +
        '<div class="inv-chart-head">' +
          '<h2 class="inv-chart-title">روند سرمایه و ارزش دارایی‌ها</h2>' +
          '<div class="inv-chart-legend">' +
            '<span class="inv-legend-item"><span class="inv-legend-dot" style="background:var(--accent)"></span>سرمایه خالص</span>' +
            '<span class="inv-legend-item"><span class="inv-legend-dot" style="background:var(--info-text)"></span>ارزش دارایی‌ها</span>' +
            '<span class="inv-legend-item"><span class="inv-legend-dot" style="background:var(--ok-text)"></span>مانده صندوق</span>' +
          '</div>' +
        '</div>' +
        renderTrendSvg(trend, [
          { key: 'net_capital', color: 'var(--accent)' },
          { key: 'assets_value', color: 'var(--info-text)' },
          { key: 'fund_cash', color: 'var(--ok-text)' }
        ], 'با ثبت اولین آورده یا دارایی، نمودار روند سرمایه نمایش داده می‌شود.') +
      '</div>' +
      '<div class="inv-chart-card">' +
        '<div class="inv-chart-head">' +
          '<h2 class="inv-chart-title">ترکیب سهم شرکا</h2>' +
          '<span class="inv-kpi-meta">برای صفحه هر شریک کلیک کنید</span>' +
        '</div>' +
        renderPartnerDonutHtml(partners, sum.total_net_capital) +
      '</div>' +
    '</section>';

    var partnerRowsHtml = partners.map(function (p) {
      var plCls = p.allocated_realized_pl > 0 ? 'is-pos' : (p.allocated_realized_pl < 0 ? 'is-neg' : '');
      var setCls = p.settlement_balance > 0 ? 'is-pos' : (p.settlement_balance < 0 ? 'is-neg' : '');
      return '<tr data-inv-partner="' + p.partner_slot + '">' +
        '<td><button type="button" class="inv-partner-link-btn" data-inv-partner="' + p.partner_slot + '"><span class="inv-legend-dot" style="background:' + (PARTNER_COLORS[p.partner_slot] || 'var(--accent)') + '"></span>' + esc(p.display_name) + '</button></td>' +
        '<td class="num"><b>' + esc(fmtInt(p.net_contribution)) + '</b></td>' +
        '<td class="num">' + esc(fmtInt(p.reimbursable_owed)) + '</td>' +
        '<td class="num">' + esc(fmtInt(p.total_withdrawals)) + '</td>' +
        '<td class="num"><span class="' + plCls + '"><bdi dir="ltr">' + esc(fmtSigned(p.allocated_realized_pl)) + '</bdi></span></td>' +
        '<td class="num"><b>' + esc(fmtPct(p.share_pct)) + '</b></td>' +
        '<td class="num"><b class="' + setCls + '"><bdi dir="ltr">' + esc(fmtSigned(p.settlement_balance)) + '</bdi></b></td>' +
      '</tr>';
    }).join('');

    var partnerTable = '<section class="inv-section-card" aria-label="جدول خلاصه وضعیت شرکا">' +
      '<div class="inv-section-head">' +
        '<h2>خلاصه وضعیت شرکا (تومان)</h2>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="inv-btn inv-btn-primary inv-btn-sm" data-inv-action="open-ledger">' + svg('plus') + ' ثبت آورده / هزینه / برداشت</button>' +
          '<button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="open-settlement">ثبت پرداخت تسویه</button>' +
          '<button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="open-report">گزارش صندوق مرکزی</button>' +
        '</div>' +
      '</div>' +
      '<div class="inv-table-scroll"><table class="inv-status-table">' +
        '<thead><tr>' +
          '<th>شریک</th><th class="num">مانده خالص آورده</th><th class="num">هزینه قابل بازپرداخت</th><th class="num">برداشت</th><th class="num">سود/زیان تحقق‌یافته</th><th class="num">سهم فعلی</th><th class="num">مانده تسویه</th>' +
        '</tr></thead>' +
        '<tbody>' + partnerRowsHtml + '</tbody>' +
      '</table></div>' +
    '</section>';

    var recentHtml = '<section class="inv-section-card" aria-label="آخرین معاملات و تراکنش‌ها">' +
      '<div class="inv-section-head">' +
        '<h2>آخرین معاملات و دفترکل صندوق</h2>' +
        '<span class="inv-kpi-meta">دفترکل تغییرناپذیر (اصلاح فقط با سند برگشتی)</span>' +
      '</div>' +
      (recent.length
        ? '<div class="inv-txn-list">' + recent.slice(0, 12).map(function (tx) { return renderLedgerItemRow(tx, true); }).join('') + '</div>'
        : '<p class="inv-hint" style="margin:0">هنوز تراکنشی در دفترکل صندوق ثبت نشده است.</p>') +
    '</section>';

    return kpis + charts + partnerTable + recentHtml;
  }

  function renderPartnerView() {
    var slot = Number(st.activePartnerSlot || 1);
    var pd = st.partnerDetail;
    var p = pd && pd.partner ? pd.partner : null;
    if (!p && st.fund && st.fund.partners) {
      for (var i = 0; i < st.fund.partners.length; i++) {
        if (st.fund.partners[i].partner_slot === slot) p = st.fund.partners[i];
      }
    }
    var allPartners = (pd && pd.all_partners) || (st.fund && st.fund.partners) || [1, 2, 3].map(function (s) {
      return { partner_slot: s, display_name: pName(s), share_pct: 0 };
    });

    var switcher = '<div class="inv-partner-switcher" role="tablist" aria-label="انتخاب شریک">' +
      allPartners.map(function (item) {
        var active = Number(item.partner_slot) === slot;
        return '<button type="button" role="tab" aria-selected="' + active + '" class="inv-partner-tab' + (active ? ' is-active' : '') + '" data-inv-partner="' + item.partner_slot + '">' +
          esc(item.display_name) + ' <small>(' + esc(fmtPct(item.share_pct)) + ')</small>' +
        '</button>';
      }).join('') +
    '</div>';

    if (!p) {
      return '<div class="inv-shell">' +
        '<div class="inv-page-header"><div class="inv-header-start">' +
          '<button type="button" class="inv-btn inv-btn-back inv-btn-ghost" data-inv-action="back-list">' + svg('back') + '<span>بازگشت به داشبورد</span></button>' +
          '<div class="inv-header-title-wrap"><h1 class="inv-page-title">در حال بارگذاری صفحه شریک...</h1></div>' +
        '</div></div>' + switcher + '</div>';
    }

    var settleLabel = p.settlement_balance > 0 ? 'طلب شریک از صندوق' : (p.settlement_balance < 0 ? 'بدهی شریک به صندوق' : 'تسویه‌شده');
    var settleCls = p.settlement_balance > 0 ? 'is-pos' : (p.settlement_balance < 0 ? 'is-neg' : '');
    var capHist = (pd && pd.capital_history) || [];
    var deals = (pd && pd.deal_allocations) || p.per_deal_allocations || [];
    var activeShares = (pd && pd.active_asset_shares) || [];
    var pLedger = (pd && pd.ledger) || [];
    var pPays = (pd && pd.settlement_payments) || [];

    return '<div class="inv-shell">' +
      '<div class="inv-page-header">' +
        '<div class="inv-header-start">' +
          '<button type="button" class="inv-btn inv-btn-back inv-btn-ghost" data-inv-action="back-list">' + svg('back') + '<span>بازگشت به داشبورد</span></button>' +
          '<div class="inv-header-title-wrap">' +
            '<h1 class="inv-page-title">صفحه اختصاصی ' + esc(p.display_name) + '</h1>' +
            '<span class="inv-page-sub">سهم فعلی در صندوق: ' + esc(fmtPct(p.share_pct)) + ' • وضعیت تسویه: ' + esc(settleLabel) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="inv-header-actions">' +
          '<button type="button" class="inv-btn inv-btn-primary inv-btn-sm" data-inv-action="open-ledger-partner" data-slot="' + slot + '">' + svg('plus') + ' ثبت تراکنش</button>' +
          '<button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="open-settlement-partner" data-slot="' + slot + '">ثبت تسویه</button>' +
        '</div>' +
      '</div>' +

      switcher +

      '<section class="inv-kpi-grid" aria-label="خلاصه وضعیت شریک">' +
        '<div class="inv-kpi-card is-hero">' +
          '<span class="inv-kpi-title">مانده خالص آورده</span>' +
          '<b class="inv-kpi-val">' + esc(fmtInt(p.net_contribution)) + ' <small>تومان</small></b>' +
          '<span class="inv-kpi-meta">آورده کل: ' + esc(fmtInt(p.total_contributions)) + ' • برداشت: ' + esc(fmtInt(p.total_withdrawals)) + '</span>' +
        '</div>' +
        '<div class="inv-kpi-card">' +
          '<span class="inv-kpi-title">هزینه قابل بازپرداخت</span>' +
          '<b class="inv-kpi-val">' + esc(fmtInt(p.reimbursable_owed)) + ' <small>تومان</small></b>' +
          '<span class="inv-kpi-meta">پرداختی: ' + esc(fmtInt(p.reimbursable_expenses)) + ' • بازپرداخت‌شده: ' + esc(fmtInt(p.reimbursable_repaid)) + '</span>' +
        '</div>' +
        '<div class="inv-kpi-card">' +
          '<span class="inv-kpi-title">سود و زیان تحقق‌یافته</span>' +
          '<b class="inv-kpi-val ' + (p.allocated_realized_pl > 0 ? 'is-pos' : (p.allocated_realized_pl < 0 ? 'is-neg' : '')) + '"><bdi dir="ltr">' + esc(fmtSigned(p.allocated_realized_pl)) + '</bdi> <small>تومان</small></b>' +
          '<span class="inv-kpi-meta"><span class="inv-unreal-badge">سهم تحقق‌نیافته: <bdi dir="ltr">' + esc(fmtSigned(p.allocated_unrealized_pl || 0)) + '</bdi></span></span>' +
        '</div>' +
        '<div class="inv-kpi-card">' +
          '<span class="inv-kpi-title">مانده تسویه (' + esc(settleLabel) + ')</span>' +
          '<b class="inv-kpi-val ' + settleCls + '"><bdi dir="ltr">' + esc(fmtSigned(p.settlement_balance)) + '</bdi> <small>تومان</small></b>' +
          '<span class="inv-kpi-meta">پرداخت‌شده به شریک: ' + esc(fmtInt(p.settled_to_partner)) + '</span>' +
        '</div>' +
      '</section>' +

      '<section class="inv-section-card" aria-label="روند مانده آورده شریک">' +
        '<div class="inv-section-head"><h2>تاریخچه و روند مانده خالص آورده</h2></div>' +
        renderTrendSvg(capHist, [{ key: 'balance', color: PARTNER_COLORS[slot] || 'var(--accent)' }], 'هنوز آورده یا برداشتی برای این شریک ثبت نشده است.') +
      '</section>' +

      '<section class="inv-section-card" aria-label="سهم سود و زیان معاملات">' +
        '<div class="inv-section-head"><h2>سهم سود و زیان در معاملات نهایی‌شده</h2></div>' +
        (deals.length
          ? '<div class="inv-table-scroll"><table class="inv-status-table"><thead><tr><th>معامله</th><th>تاریخ فروش</th><th class="num">مانده زمان فروش</th><th class="num">درصد سهم</th><th class="num">سود/زیان شریک</th></tr></thead><tbody>' +
            deals.map(function (d) {
              return '<tr><td><b>' + esc(d.title) + '</b></td><td><bdi dir="ltr">' + esc(toFa(d.sale_date || '—')) + '</bdi></td><td class="num">' + esc(fmtInt(d.balance_at_finalization)) + '</td><td class="num">' + esc(fmtPct(d.share_pct)) + '</td><td class="num"><b class="' + (d.allocated_pl > 0 ? 'is-pos' : (d.allocated_pl < 0 ? 'is-neg' : '')) + '"><bdi dir="ltr">' + esc(fmtSigned(d.allocated_pl)) + '</bdi></b></td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<p class="inv-hint" style="margin:0">هنوز معامله نهایی‌شده‌ای ثبت نشده است.</p>') +
        (activeShares.length
          ? '<div class="inv-section-head" style="margin-top:16px"><h2>سهم تحقق‌نیافته در دارایی‌های فعال (جدا از سود تحقق‌یافته)</h2></div>' +
            '<div class="inv-table-scroll"><table class="inv-status-table"><thead><tr><th>دارایی فعال</th><th class="num">بهای تمام‌شده</th><th class="num">ارزش تخمینی</th><th class="num">سهم فعلی</th><th class="num">سود/زیان تحقق‌نیافته شریک</th></tr></thead><tbody>' +
            activeShares.map(function (a) {
              return '<tr><td><b>' + esc(a.title) + '</b></td><td class="num">' + esc(fmtInt(a.cost_basis)) + '</td><td class="num">' + esc(fmtInt(a.estimated_value)) + '</td><td class="num">' + esc(fmtPct(a.partner_share_pct)) + '</td><td class="num"><bdi dir="ltr">' + esc(fmtSigned(a.partner_unrealized_pl)) + '</bdi></td></tr>';
            }).join('') + '</tbody></table></div>'
          : '') +
      '</section>' +

      '<section class="inv-section-card" aria-label="وضعیت و پرداخت‌های تسویه">' +
        '<div class="inv-section-head"><h2>جزئیات تسویه حساب شریک</h2><button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="open-settlement-partner" data-slot="' + slot + '">ثبت پرداخت تسویه</button></div>' +
        '<div class="inv-formula-box">' +
          '<div class="inv-formula-item"><span>آورده خالص</span><b>' + esc(fmtInt(p.net_contribution)) + '</b></div>' +
          '<div class="inv-formula-item"><span>+ هزینه قابل بازپرداخت</span><b>' + esc(fmtInt(p.reimbursable_owed)) + '</b></div>' +
          '<div class="inv-formula-item"><span>+ سود/زیان تحقق‌یافته</span><b><bdi dir="ltr">' + esc(fmtSigned(p.allocated_realized_pl)) + '</bdi></b></div>' +
          '<div class="inv-formula-item"><span>= حق‌السهم ناخالص</span><b>' + esc(fmtInt(p.gross_entitlement)) + '</b></div>' +
          '<div class="inv-formula-item"><span>− خالص تسویه‌شده</span><b>' + esc(fmtInt(p.net_settled)) + '</b></div>' +
          '<div class="inv-formula-item"><span>= مانده تسویه</span><b class="' + settleCls + '"><bdi dir="ltr">' + esc(fmtSigned(p.settlement_balance)) + '</bdi></b></div>' +
        '</div>' +
        (pPays.length
          ? '<div class="inv-txn-list">' + pPays.map(function (pay) {
              return renderLedgerItemRow({
                id: pay.id,
                source: 'settlement',
                kind: pay.direction === 'from_partner' ? 'settlement_from_partner' : 'settlement_to_partner',
                partner_slot: pay.partner_slot,
                partner_name: p.display_name,
                amount: pay.amount,
                signed_amount: pay.direction === 'from_partner' ? pay.amount : -pay.amount,
                date: pay.payment_date,
                note: pay.note
              }, false);
            }).join('') + '</div>'
          : '<p class="inv-hint" style="margin:0">هنوز پرداخت تسویه‌ای برای این شریک ثبت نشده است.</p>') +
      '</section>' +

      '<section class="inv-section-card" aria-label="دفترکل تراکنش‌های شریک">' +
        '<div class="inv-section-head"><h2>دفترکل تراکنش‌های ' + esc(p.display_name) + '</h2><button type="button" class="inv-btn inv-btn-primary inv-btn-sm" data-inv-action="open-ledger-partner" data-slot="' + slot + '">' + svg('plus') + ' ثبت تراکنش جدید</button></div>' +
        (pLedger.length
          ? '<div class="inv-txn-list">' + pLedger.map(function (e) { return renderLedgerItemRow(e, true); }).join('') + '</div>'
          : '<p class="inv-hint" style="margin:0">تراکنشی برای این شریک در دفترکل ثبت نشده است.</p>') +
      '</section>' +
    '</div>';
  }

  function renderListView() {
    var d = st.dashboard || { engaged_capital: 0, realized_profit: 0, active_count: 0, sold_count: 0, per_partner: [] };
    var totalSoldCost = st.assets.reduce(function (acc, a) {
      return a.status === 'sold' && a.summary && a.summary.sale_summary ? acc + Number(a.summary.sale_summary.cost_basis || 0) : acc;
    }, 0);
    var overallRoi = totalSoldCost > 0 ? (d.realized_profit / totalSoldCost) * 100 : 0;
    var profitCls = d.realized_profit > 0 ? 'is-profit' : (d.realized_profit < 0 ? 'is-loss' : '');
    var filtered = getFilteredAssets();

    var partnerRows = [1, 2, 3].map(function (slot) {
      var row = (d.per_partner || [])[slot - 1] || { engaged_capital: 0, realized_profit: 0, settlement_total: 0 };
      var pCls = row.realized_profit > 0 ? 'txt-ok' : (row.realized_profit < 0 ? 'txt-danger' : 'txt-muted');
      return '<tr>' +
        '<td>' + esc(pName(slot)) + '</td>' +
        '<td class="num">' + esc(fmtInt(row.engaged_capital)) + '</td>' +
        '<td class="num ' + pCls + '"><bdi dir="ltr">' + esc(fmtSigned(row.realized_profit)) + '</bdi></td>' +
        '<td class="num">' + esc(fmtInt(row.settlement_total)) + '</td>' +
        '</tr>';
    }).join('');

    var typePills = '<button type="button" class="inv-type-pill ' + (st.filters.type === 'all' ? 'active' : '') + '" data-inv-filter-type="all">همه (' + esc(toFa(st.assets.length)) + ')</button>' +
      ASSET_TYPES.map(function (t) {
        var cnt = st.assets.filter(function (a) { return a.asset_type === t.id; }).length;
        return '<button type="button" class="inv-type-pill ' + (st.filters.type === t.id ? 'active' : '') + '" data-inv-filter-type="' + esc(t.id) + '">' + svg(t.icon) + ' ' + esc(t.label) + ' (' + esc(toFa(cnt)) + ')</button>';
      }).join('');

    var listHtml = '';
    if (st.loading && !st.loadedOnce) {
      listHtml = '<div class="inv-card" style="text-align:center;padding:28px"><span class="txt-muted">در حال بارگذاری دارایی‌ها...</span></div>';
    } else if (!filtered.length) {
      listHtml = '<div class="inv-empty-state">' +
        '<div class="inv-empty-ic">' + svg('briefcase') + '</div>' +
        '<h3 class="inv-empty-title">' + (hasActiveFilters() ? 'دارایی با این فیلترها پیدا نشد' : 'هنوز دارایی سرمایه‌گذاری ثبت نشده است') + '</h3>' +
        '<p class="inv-empty-sub">' + (hasActiveFilters() ? 'فیلترها یا عبارت جستجو را تغییر دهید.' : 'ماشین، زمین یا هر دارایی سرمایه‌گذاری جدید را ثبت کنید و سهم شرکا، هزینه‌ها و سود/زیان را دقیق مدیریت کنید.') + '</p>' +
        (hasActiveFilters()
          ? '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="clear-filters">پاک کردن فیلترها</button>'
          : '<button type="button" class="inv-btn inv-btn-primary" data-inv-action="open-create">' + svg('plus') + ' ثبت اولین دارایی</button>') +
        '</div>';
    } else {
      var cards = filtered.map(function (a) {
        var ti = typeInfo(a.asset_type);
        var s = a.summary || {};
        var thumb = s.cover_photo_id
          ? '<img src="/api/investments/photos/' + encodeURIComponent(s.cover_photo_id) + '" alt="' + esc(a.title) + '" loading="lazy">'
          : svg(ti.icon);
        return '<article class="inv-asset-card" data-inv-open="' + esc(a.id) + '" tabindex="0" role="button">' +
          '<div class="inv-card-head">' +
            '<div class="inv-thumb-wrap">' + thumb + '</div>' +
            '<div class="inv-card-title-wrap">' +
              '<div class="inv-card-badges">' +
                '<span class="inv-pill inv-pill-type">' + esc(ti.label) + '</span>' +
                '<span class="inv-pill inv-pill-' + esc(a.status) + '">' + esc(STATUS_LABELS[a.status] || a.status) + '</span>' +
              '</div>' +
              '<h3 class="inv-card-title">' + esc(a.title) + '</h3>' +
              '<span class="inv-card-meta">' + renderAssetSubtitle(a) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="inv-spec-grid">' +
            '<div class="inv-spec-item"><span class="inv-spec-k">بهای تمام‌شده</span><b class="inv-spec-v">' + esc(fmtInt(s.cost_basis || 0)) + ' تومان</b></div>' +
            '<div class="inv-spec-item"><span class="inv-spec-k">وضعیت سود / زیان</span><b class="inv-spec-v">' + renderProfitCell(a) + '</b></div>' +
          '</div>' +
          '<div class="inv-card-foot">' +
            '<div class="inv-partner-chips">' + renderPartnerChips(a) + '</div>' +
            '<span class="inv-card-arrow">' + svg('chevronLeft') + '</span>' +
          '</div>' +
        '</article>';
      }).join('');

      var rows = filtered.map(function (a) {
        var ti = typeInfo(a.asset_type);
        var s = a.summary || {};
        var thumb = s.cover_photo_id
          ? '<img src="/api/investments/photos/' + encodeURIComponent(s.cover_photo_id) + '" alt="' + esc(a.title) + '" loading="lazy">'
          : svg(ti.icon);
        return '<tr data-inv-open="' + esc(a.id) + '">' +
          '<td><div class="inv-td-title"><div class="inv-thumb-wrap" style="width:40px;height:40px;flex-basis:40px;border-radius:10px">' + thumb + '</div><div><b>' + esc(a.title) + '</b><div class="inv-card-meta">' + esc(ti.label) + (a.meta && a.meta.location ? ' • ' + esc(a.meta.location) : (a.meta && a.meta.model ? ' • ' + esc(a.meta.model) : '')) + '</div></div></div></td>' +
          '<td><span class="inv-pill inv-pill-' + esc(a.status) + '">' + esc(STATUS_LABELS[a.status] || a.status) + '</span></td>' +
          '<td><bdi dir="ltr">' + esc(a.purchase_date ? toFa(a.purchase_date) : '—') + '</bdi></td>' +
          '<td class="num"><b>' + esc(fmtInt(s.cost_basis || 0)) + '</b></td>' +
          '<td><div class="inv-partner-chips">' + renderPartnerChips(a) + '</div></td>' +
          '<td class="num">' + renderProfitCell(a) + '</td>' +
          '<td><button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-open="' + esc(a.id) + '">مشاهده</button></td>' +
        '</tr>';
      }).join('');

      listHtml = '<div class="inv-mobile-cards">' + cards + '</div>' +
        '<div class="inv-desktop-table-wrap"><table class="inv-desktop-table"><thead><tr>' +
          '<th>عنوان و نوع</th><th>وضعیت</th><th>تاریخ خرید</th><th class="num">بهای تمام‌شده (تومان)</th><th>شرکا</th><th class="num">سود / زیان</th><th>جزئیات</th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    return '<div class="inv-shell">' +
      '<div class="inv-page-header">' +
        '<div class="inv-header-start">' +
          '<button type="button" class="inv-btn inv-btn-back inv-btn-ghost" data-inv-action="exit-home" aria-label="بازگشت به خانه">' + svg('back') + '<span>بازگشت</span></button>' +
          '<div class="inv-header-title-wrap">' +
            '<h1 class="inv-page-title">صندوق سرمایه‌گذاری تیم و دارایی‌ها</h1>' +
            '<span class="inv-page-sub">داشبورد شرکا، دفترکل تغییرناپذیر، تسویه و مدیریت دارایی‌ها</span>' +
          '</div>' +
        '</div>' +
        '<div class="inv-header-actions">' +
          '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="open-ledger">' + svg('plus') + ' تراکنش صندوق</button>' +
          '<button type="button" class="inv-btn inv-btn-primary" data-inv-action="open-create">' + svg('plus') + ' دارایی جدید</button>' +
        '</div>' +
      '</div>' +

      renderFundDashboardSection() +

      '<section class="inv-toolbar" aria-label="جستجو و فیلتر دارایی‌ها">' +
        '<input type="search" class="inv-input" id="invSearchInput" value="' + esc(st.filters.q) + '" placeholder="جستجوی نام، مدل، پلاک، موقعیت، فروشنده یا یادداشت...">' +
        '<div class="inv-type-pills" role="group" aria-label="فیلتر نوع دارایی">' + typePills + '</div>' +
        '<div class="inv-filter-row">' +
          '<select class="inv-select" id="invFilterStatus" aria-label="فیلتر وضعیت">' +
            '<option value="all"' + (st.filters.status === 'all' ? ' selected' : '') + '>همه وضعیت‌ها</option>' +
            '<option value="active"' + (st.filters.status === 'active' ? ' selected' : '') + '>فعال</option>' +
            '<option value="sold"' + (st.filters.status === 'sold' ? ' selected' : '') + '>فروخته‌شده</option>' +
            '<option value="archived"' + (st.filters.status === 'archived' ? ' selected' : '') + '>آرشیو</option>' +
          '</select>' +
          '<select class="inv-select" id="invFilterPartner" aria-label="فیلتر شریک">' +
            '<option value="all"' + (st.filters.partner === 'all' ? ' selected' : '') + '>همه شرکا</option>' +
            '<option value="1"' + (st.filters.partner === '1' ? ' selected' : '') + '>' + esc(pName(1)) + '</option>' +
            '<option value="2"' + (st.filters.partner === '2' ? ' selected' : '') + '>' + esc(pName(2)) + '</option>' +
            '<option value="3"' + (st.filters.partner === '3' ? ' selected' : '') + '>' + esc(pName(3)) + '</option>' +
          '</select>' +
        '</div>' +
        (hasActiveFilters()
          ? '<div class="inv-active-bar" aria-live="polite"><span>نمایش ' + esc(toFa(filtered.length)) + ' از ' + esc(toFa(st.assets.length)) + ' دارایی</span><button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="clear-filters">پاک کردن فیلترها</button></div>'
          : '') +
      '</section>' +

      listHtml +
    '</div>';
  }

  // ---------------------------------------------------------------------------
  // Rendering: Detail View
  // ---------------------------------------------------------------------------
  function renderSpecsHtml(a) {
    var m = a.meta || {};
    var items = [];
    Object.keys(SPEC_LABELS).forEach(function (k) {
      if (m[k] != null && m[k] !== '') {
        var val = (k === 'mileage' || k === 'area_sqm') ? fmtInt(m[k]) : (k === 'year' ? toFa(m[k]) : String(m[k]));
        var rendered = k === 'plate' ? '<bdi dir="ltr">' + esc(val) + '</bdi>' : esc(val);
        items.push('<div class="inv-meta-item"><span>' + esc(SPEC_LABELS[k]) + '</span><b>' + rendered + '</b></div>');
      }
    });
    if (Array.isArray(m.custom_fields)) {
      m.custom_fields.forEach(function (cf) {
        items.push('<div class="inv-meta-item"><span>' + esc(cf.label) + '</span><b>' + esc(cf.value) + '</b></div>');
      });
    }
    if (a.seller) items.push('<div class="inv-meta-item"><span>فروشنده</span><b>' + esc(a.seller) + '</b></div>');
    if (a.purchase_date) items.push('<div class="inv-meta-item"><span>تاریخ خرید</span><b><bdi dir="ltr">' + esc(toFa(a.purchase_date)) + '</bdi></b></div>');
    if (a.note) items.push('<div class="inv-meta-item" style="grid-column:1/-1"><span>یادداشت</span><b>' + esc(a.note) + '</b></div>');
    if (!items.length) return '<p class="inv-hint">مشخصات اختصاصی ثبت نشده است.</p>';
    return '<div class="inv-meta-list">' + items.join('') + '</div>';
  }

  function renderPartnersTab(a) {
    var s = a.summary || {};
    var sold = a.status === 'sold';
    var cards = [1, 2, 3].map(function (slot) {
      var idx = slot - 1;
      var cap = Number((s.capitals && s.capitals[idx]) || 0);
      var dep = Number((s.deposits && s.deposits[idx]) || 0);
      var wd = Number((s.withdrawals && s.withdrawals[idx]) || 0);
      var pExp = Number((s.partner_expenses && s.partner_expenses[idx]) || 0);
      var pct = Number((s.shares_pct && s.shares_pct[idx]) || 0);
      return '<div class="inv-partner-card">' +
        '<div class="inv-partner-top">' +
          '<span class="inv-partner-name">' + esc(pName(slot)) + '</span>' +
          '<span class="inv-partner-pct">' + (cap > 0 ? esc(fmtPct(pct)) : '<span class="txt-muted">بدون مشارکت (۰٪)</span>') + '</span>' +
        '</div>' +
        '<div class="inv-progress-track"><div class="inv-progress-fill" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></div></div>' +
        '<div class="inv-partner-nums">' +
          '<div>واریز: <b>' + esc(fmtInt(dep)) + '</b></div>' +
          '<div>هزینه شخصی: <b>' + esc(fmtInt(pExp)) + '</b></div>' +
          '<div>برداشت: <b>' + esc(fmtInt(wd)) + '</b></div>' +
          '<div>سرمایه خالص: <b>' + esc(fmtInt(cap)) + ' تومان</b></div>' +
        '</div>' +
      '</div>';
    }).join('');

    var formHtml = sold
      ? '<div class="inv-lock-banner">' + svg('lock') + '<span>دارایی فروخته‌شده قفل است. برای ثبت یا حذف واریز/برداشت ابتدا فروش را لغو کنید.</span></div>'
      : '<form class="inv-card inv-no-print" data-inv-form="txn" id="invTxnForm_' + (++formSeq) + '">' +
          '<h3 class="inv-card-h">ثبت واریز یا برداشت شریک</h3>' +
          '<div class="inv-form-grid">' +
            '<div class="inv-field"><label class="inv-label" for="invTxnKind">نوع تراکنش</label>' +
              '<select class="inv-select" id="invTxnKind" name="kind"><option value="deposit">واریز سرمایه</option><option value="withdrawal">برداشت سرمایه</option></select></div>' +
            '<div class="inv-field"><label class="inv-label" for="invTxnSlot">شریک</label>' +
              '<select class="inv-select" id="invTxnSlot" name="partner_slot">' +
                '<option value="1">' + esc(pName(1)) + '</option><option value="2">' + esc(pName(2)) + '</option><option value="3">' + esc(pName(3)) + '</option>' +
              '</select></div>' +
            '<div class="inv-field"><label class="inv-label" for="invTxnAmt">مبلغ (تومان)</label>' +
              '<input type="text" inputmode="numeric" class="inv-input" id="invTxnAmt" name="amount" required placeholder="مثلاً ۵۰٬۰۰۰٬۰۰۰">' +
              '<span class="inv-hint" id="invTxnAmtHint"></span></div>' +
            '<div class="inv-field"><label class="inv-label" for="invTxnDate">تاریخ (شمسی)</label>' +
              '<input type="text" dir="ltr" class="inv-input" id="invTxnDate" name="txn_date" required value="' + esc(getTodayJalali()) + '" placeholder="1405-10-07"></div>' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invTxnNote">توضیح (اختیاری)</label>' +
              '<input type="text" class="inv-input" id="invTxnNote" name="note" placeholder="شرح واریز یا برداشت"></div>' +
          '</div>' +
          '<div id="invTxnWarn" class="inv-hint txt-warn" style="margin-top:8px" aria-live="polite"></div>' +
          '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button type="submit" class="inv-btn inv-btn-primary">' + svg('plus') + ' ثبت تراکنش</button>' +
          '</div>' +
        '</form>';

    var txns = a.txns || [];
    var listHtml = !txns.length
      ? '<p class="inv-hint">هنوز واریز یا برداشتی ثبت نشده است.</p>'
      : txns.map(function (t) {
          var isDep = t.kind === 'deposit';
          return '<div class="inv-row-item">' +
            '<div class="inv-row-main">' +
              '<div class="inv-row-title">' +
                '<span class="inv-pill ' + (isDep ? 'inv-pill-active' : 'inv-pill-archived') + '">' + (isDep ? 'واریز' : 'برداشت') + '</span>' +
                '<span>' + esc(pName(t.partner_slot)) + '</span>' +
              '</div>' +
              '<div class="inv-row-meta"><bdi dir="ltr">' + esc(toFa(t.txn_date)) + '</bdi>' + (t.note ? ' • ' + esc(t.note) : '') + '</div>' +
            '</div>' +
            '<div class="inv-row-end">' +
              '<span class="inv-row-amt ' + (isDep ? 'txt-ok' : 'txt-danger') + '"><bdi dir="ltr">' + esc(isDep ? '+' + fmtInt(t.amount) : '\u2212' + fmtInt(t.amount)) + '</bdi></span>' +
              (!sold ? '<button type="button" class="inv-btn inv-btn-icon inv-btn-danger inv-no-print" data-inv-del-txn="' + esc(t.id) + '" aria-label="حذف تراکنش">' + svg('trash') + '</button>' : '') +
            '</div>' +
          '</div>';
        }).join('');

    return '<div class="inv-card"><h3 class="inv-card-h">سرمایه و درصد مشارکت شرکا</h3>' + cards + '</div>' +
      formHtml +
      '<div class="inv-card"><h3 class="inv-card-h">تاریخچه واریز و برداشت (' + esc(toFa(txns.length)) + ')</h3>' + listHtml + '</div>';
  }

  function payerLabel(payer) {
    if (payer === 'partner1') return pName(1) + ' (شخصی)';
    if (payer === 'partner2') return pName(2) + ' (شخصی)';
    if (payer === 'partner3') return pName(3) + ' (شخصی)';
    if (payer === 'company') return 'شرکت / صندوق دارایی';
    return 'محل فروش/دارایی (خارج از واریز شرکا)';
  }

  function renderExpensesTab(a) {
    var sold = a.status === 'sold';
    var s = a.summary || {};
    var formHtml = sold
      ? '<div class="inv-lock-banner">' + svg('lock') + '<span>دارایی فروخته‌شده قفل است. برای ثبت یا حذف هزینه ابتدا فروش را لغو کنید.</span></div>'
      : '<form class="inv-card inv-no-print" data-inv-form="exp" id="invExpForm_' + (++formSeq) + '">' +
          '<h3 class="inv-card-h">ثبت هزینه جدید برای دارایی</h3>' +
          '<div class="inv-form-grid">' +
            '<div class="inv-field"><label class="inv-label" for="invExpCat">دسته‌بندی</label>' +
              '<input type="text" class="inv-input" id="invExpCat" name="category" placeholder="تعمیر، بیمه، محضر، مالیات..."></div>' +
            '<div class="inv-field"><label class="inv-label" for="invExpAmt">مبلغ (تومان)</label>' +
              '<input type="text" inputmode="numeric" class="inv-input" id="invExpAmt" name="amount" required placeholder="مثلاً ۱۵٬۰۰۰٬۰۰۰"></div>' +
            '<div class="inv-field"><label class="inv-label" for="invExpDate">تاریخ (شمسی)</label>' +
              '<input type="text" dir="ltr" class="inv-input" id="invExpDate" name="exp_date" required value="' + esc(getTodayJalali()) + '"></div>' +
            '<div class="inv-field"><label class="inv-label" for="invExpPayer">پرداخت‌کننده</label>' +
              '<select class="inv-select" id="invExpPayer" name="payer">' +
                '<option value="partner1">' + esc(pName(1)) + ' (پرداخت شخصی — به سرمایه اضافه می‌شود)</option>' +
                '<option value="partner2">' + esc(pName(2)) + ' (پرداخت شخصی — به سرمایه اضافه می‌شود)</option>' +
                '<option value="partner3">' + esc(pName(3)) + ' (پرداخت شخصی — به سرمایه اضافه می‌شود)</option>' +
                '<option value="shared">کسر از محل فروش/دارایی (خارج از واریز شرکا)</option>' +
              '</select></div>' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invExpDesc">شرح هزینه</label>' +
              '<input type="text" class="inv-input" id="invExpDesc" name="description" placeholder="توضیحات هزینه"></div>' +
          '</div>' +
          '<p class="inv-hint" style="margin:8px 0 0">اگر هزینه را یکی از شرکا از جیب خود پرداخت کرده، نام همان شریک را انتخاب کنید تا به سرمایه خالص او اضافه شود و دوبارشماری رخ ندهد.</p>' +
          '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button type="submit" class="inv-btn inv-btn-primary">' + svg('plus') + ' ثبت هزینه</button>' +
          '</div>' +
        '</form>';

    var exps = a.expenses || [];
    var listHtml = !exps.length
      ? '<p class="inv-hint">هنوز هزینه‌ای ثبت نشده است.</p>'
      : exps.map(function (e) {
          return '<div class="inv-row-item">' +
            '<div class="inv-row-main">' +
              '<div class="inv-row-title">' +
                '<span>' + esc(e.category || 'هزینه') + '</span>' +
                '<span class="inv-pill inv-pill-type">' + esc(payerLabel(e.payer)) + '</span>' +
              '</div>' +
              '<div class="inv-row-meta"><bdi dir="ltr">' + esc(toFa(e.exp_date)) + '</bdi>' + (e.description ? ' • ' + esc(e.description) : '') + '</div>' +
            '</div>' +
            '<div class="inv-row-end">' +
              '<span class="inv-row-amt">' + esc(fmtInt(e.amount)) + ' تومان</span>' +
              (!sold ? '<button type="button" class="inv-btn inv-btn-icon inv-btn-danger inv-no-print" data-inv-del-exp="' + esc(e.id) + '" aria-label="حذف هزینه">' + svg('trash') + '</button>' : '') +
            '</div>' +
          '</div>';
        }).join('');

    return '<div class="inv-card">' +
        '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px">' +
          '<span>جمع هزینه‌ها: <b>' + esc(fmtInt(s.total_expenses || 0)) + ' تومان</b></span>' +
          '<span>پرداخت شخصی شرکا: <b>' + esc(fmtInt(s.partner_expenses_total || 0)) + '</b> | صندوق دارایی: <b>' + esc(fmtInt(s.pool_expenses || 0)) + '</b></span>' +
        '</div>' +
      '</div>' +
      formHtml +
      '<div class="inv-card"><h3 class="inv-card-h">لیست هزینه‌ها (' + esc(toFa(exps.length)) + ')</h3>' + listHtml + '</div>';
  }

  function renderPhotosTab(a) {
    var sold = a.status === 'sold';
    var photos = a.photos || [];
    var uploadHtml = sold
      ? '<div class="inv-lock-banner">' + svg('lock') + '<span>دارایی فروخته‌شده قفل است. برای افزودن یا حذف عکس ابتدا فروش را لغو کنید.</span></div>'
      : '<form class="inv-card inv-no-print" data-inv-form="photo" id="invPhotoForm_' + (++formSeq) + '">' +
          '<h3 class="inv-card-h">افزودن عکس و مدارک (' + esc(toFa(photos.length)) + ' از ۱۰)</h3>' +
          '<div class="inv-form-grid">' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invPhotoInput">انتخاب عکس (JPG، PNG یا WebP — فشرده‌سازی خودکار زیر ۸۵۰ کیلوبایت)</label>' +
              '<input type="file" class="inv-input" id="invPhotoInput" accept="image/jpeg,image/png,image/webp" multiple></div>' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invPhotoCaption">برچسب / توضیح (اختیاری)</label>' +
              '<input type="text" class="inv-input" id="invPhotoCaption" placeholder="مثلاً نمای جلو، سند تک‌برگ، قولنامه"></div>' +
          '</div>' +
          '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button type="submit" class="inv-btn inv-btn-primary"' + (photos.length >= 10 ? ' disabled' : '') + '>' + svg('camera') + ' آپلود عکس</button>' +
          '</div>' +
        '</form>';

    var gridHtml = !photos.length
      ? '<p class="inv-hint">هنوز عکسی برای این دارایی ثبت نشده است.</p>'
      : '<div class="inv-photo-grid">' + photos.map(function (ph) {
          return '<div class="inv-photo-tile">' +
            '<img src="' + esc(ph.url) + '" alt="' + esc(ph.caption || a.title) + '" data-inv-lightbox-url="' + esc(ph.url) + '" data-inv-lightbox-cap="' + esc(ph.caption || '') + '" loading="lazy">' +
            (ph.is_cover ? '<span class="inv-photo-cover-badge">کاور</span>' : '') +
            (!sold ? '<button type="button" class="inv-photo-del-btn inv-no-print" data-inv-del-photo="' + esc(ph.id) + '" aria-label="حذف عکس">' + svg('trash') + '</button>' : '') +
          '</div>';
        }).join('') + '</div>';

    return uploadHtml + '<div class="inv-card"><h3 class="inv-card-h">گالری عکس‌ها و مدارک</h3>' + gridHtml + '</div>';
  }


  function partnerBlocksPreview(preview) {
    var html = '<div class="inv-partner-blocks">';
    for (var slot = 1; slot <= 3; slot++) {
      var i = slot - 1;
      var cap = preview.capitals[i];
      var pct = preview.total_capital > 0 ? (cap / preview.total_capital) * 100 : 0;
      var ps = preview.profit_shares[i];
      var set = preview.settlements[i];
      var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : '');
      html += partnerBlock(pName(slot), [
        ['سهم', cap > 0 ? esc(fmtPct(pct)) : '۰٪'],
        ['سود / زیان', '<bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi>', pCls],
        ['دریافتی نهایی', '<bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi>', set < 0 ? 'txt-danger' : '']
      ]);
    }
    return html + '</div>';
  }

  function partnerBlocksSettlement(ss) {
    var html = '<div class="inv-partner-blocks">';
    for (var slot = 1; slot <= 3; slot++) {
      var i = slot - 1;
      var cap = Number((ss.capitals && ss.capitals[i]) || 0);
      var ps = Number((ss.profit_shares && ss.profit_shares[i]) || 0);
      var set = Number((ss.settlements && ss.settlements[i]) || 0);
      var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : '');
      html += partnerBlock(pName(slot), [
        ['سرمایه', esc(fmtInt(cap))],
        ['سهم سود/زیان', '<bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi>', pCls],
        ['دریافتی نهایی', '<bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi>']
      ]);
    }
    return html + '</div>';
  }

  function renderSalePreviewHtml(preview) {
    var cls = preview.net_profit > 0 ? 'is-profit' : (preview.net_profit < 0 ? 'is-loss' : '');
    var netCls = preview.net_profit > 0 ? 'txt-ok' : (preview.net_profit < 0 ? 'txt-danger' : '');
    var rows = [1, 2, 3].map(function (slot) {
      var i = slot - 1;
      var cap = preview.capitals[i];
      var pct = preview.total_capital > 0 ? (cap / preview.total_capital) * 100 : 0;
      var ps = preview.profit_shares[i];
      var set = preview.settlements[i];
      var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : 'txt-muted');
      var sCls = set < 0 ? 'txt-danger' : '';
      return '<tr>' +
        '<td>' + esc(pName(slot)) + '</td>' +
        '<td class="num">' + (cap > 0 ? esc(fmtPct(pct)) : '۰٪') + '</td>' +
        '<td class="num ' + pCls + '"><bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi></td>' +
        '<td class="num ' + sCls + '"><b><bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi></b></td>' +
      '</tr>';
    }).join('');

    return '<div class="sale-preview-card ' + cls + '" id="invSalePreviewCard" aria-live="polite">' +
      '<div class="sale-preview-head">' +
        '<span>پیش‌نمایش زنده سود / زیان و تسویه شرکا</span>' +
        '<b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtPct(preview.roi_pct)) + '</bdi> بازده</b>' +
      '</div>' +
      '<div class="sale-preview-totals">' +
        '<div><span>خالص فروش (پس از کارمزد و هزینه صندوق)</span><b><bdi dir="ltr">' + esc(fmtInt(preview.net_proceeds)) + '</bdi> تومان</b></div>' +
        '<div><span>بهای تمام‌شده کل</span><b>' + esc(fmtInt(preview.cost_basis)) + ' تومان</b></div>' +
        '<div class="sale-net-row"><span>سود / زیان خالص کل</span><b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtSigned(preview.net_profit)) + '</bdi> تومان</b></div>' +
      '</div>' +
      (preview.net_proceeds < 0 ? '<div class="inv-lock-banner" style="margin-bottom:8px">هشدار: خالص فروش منفی است و شرکا باید کسری را پوشش دهند.</div>' : '') +
      '<div class="inv-table-scroll inv-partner-table"><table class="inv-mini-table">' +
        '<thead><tr><th>شریک</th><th class="num">سهم</th><th class="num">سود / زیان</th><th class="num">دریافتی نهایی</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table></div>' +
      partnerBlocksPreview(preview) +
    '</div>';
  }

  function renderSaleTab(a) {
    var s = a.summary || {};
    if (a.status === 'sold' && s.sale_summary) {
      var ss = s.sale_summary;
      var cls = ss.net_profit > 0 ? 'is-profit' : (ss.net_profit < 0 ? 'is-loss' : '');
      var netCls = ss.net_profit > 0 ? 'txt-ok' : (ss.net_profit < 0 ? 'txt-danger' : '');
      var rows = [1, 2, 3].map(function (slot) {
        var i = slot - 1;
        var cap = Number((ss.capitals && ss.capitals[i]) || 0);
        var ps = Number((ss.profit_shares && ss.profit_shares[i]) || 0);
        var set = Number((ss.settlements && ss.settlements[i]) || 0);
        var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : 'txt-muted');
        return '<tr>' +
          '<td>' + esc(pName(slot)) + '</td>' +
          '<td class="num">' + esc(fmtInt(cap)) + '</td>' +
          '<td class="num ' + pCls + '"><bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi></td>' +
          '<td class="num"><b><bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi></b></td>' +
        '</tr>';
      }).join('');

      return '<div class="inv-card">' +
        '<div class="inv-lock-banner">' + svg('lock') + '<span>این دارایی در تاریخ <bdi dir="ltr">' + esc(toFa(a.sale_date || '')) + '</bdi> فروخته شده و اسنپ‌شات تسویه آن قفل شده است.</span></div>' +
        '<div class="sale-preview-card ' + cls + '" style="margin-top:0">' +
          '<div class="sale-preview-head"><span>گزارش قطعی فروش و تسویه</span><b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtPct(ss.roi_pct)) + '</bdi> بازده</b></div>' +
          '<div class="sale-preview-totals">' +
            '<div><span>قیمت فروش</span><b>' + esc(fmtInt(ss.sale_price)) + ' تومان</b></div>' +
            '<div><span>کارمزد / هزینه فروش</span><b>' + esc(fmtInt(ss.sale_fees)) + ' تومان</b></div>' +
            '<div><span>بهای تمام‌شده کل</span><b>' + esc(fmtInt(ss.cost_basis)) + ' تومان</b></div>' +
            '<div class="sale-net-row"><span>سود / زیان خالص</span><b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtSigned(ss.net_profit)) + '</bdi> تومان</b></div>' +
            (a.buyer ? '<div><span>خریدار</span><b>' + esc(a.buyer) + '</b></div>' : '') +
            (a.sale_note ? '<div><span>توضیحات فروش</span><b>' + esc(a.sale_note) + '</b></div>' : '') +
          '</div>' +
          '<div class="inv-table-scroll inv-partner-table"><table class="inv-mini-table">' +
            '<thead><tr><th>شریک</th><th class="num">سرمایه</th><th class="num">سهم سود/زیان</th><th class="num">دریافتی نهایی</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table></div>' +
          partnerBlocksSettlement(ss) +
        '</div>' +
        '<div class="inv-no-print" style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between">' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="copy-settlement">' + svg('copy') + ' کپی متن تسویه</button>' +
            '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="print">' + svg('printer') + ' چاپ گزارش</button>' +
          '</div>' +
          '<button type="button" class="inv-btn inv-btn-danger" data-inv-action="cancel-sale">لغو فروش و بازگشایی دارایی</button>' +
        '</div>' +
      '</div>';
    }

    if (Number(s.total_capital || 0) <= 0) {
      return '<div class="inv-card"><div class="inv-lock-banner">برای ثبت فروش، ابتدا باید حداقل یک شریک در این دارایی سرمایه (واریز) ثبت کرده باشد.</div></div>';
    }

    var initPreview = computeSalePreview(a.purchase_price || s.cost_basis || 0, 0, s.capitals || [0, 0, 0], s.pool_expenses || 0);
    return '<form class="inv-card inv-no-print" data-inv-form="sale" id="invSaleForm_' + (++formSeq) + '">' +
      '<h3 class="inv-card-h">ثبت فروش و محاسبه تسویه</h3>' +
      '<div class="inv-form-grid">' +
        '<div class="inv-field"><label class="inv-label" for="invSalePrice">قیمت فروش (تومان)</label>' +
          '<input type="text" inputmode="numeric" class="inv-input" id="invSalePrice" name="sale_price" required value="' + esc(a.purchase_price || s.cost_basis || '') + '" placeholder="مثلاً ۱٬۲۵۰٬۰۰۰٬۰۰۰"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invSaleFees">کارمزد / هزینه فروش (تومان)</label>' +
          '<input type="text" inputmode="numeric" class="inv-input" id="invSaleFees" name="sale_fees" value="0" placeholder="۰"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invSaleDate">تاریخ فروش (شمسی)</label>' +
          '<input type="text" dir="ltr" class="inv-input" id="invSaleDate" name="sale_date" required value="' + esc(getTodayJalali()) + '"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invSaleBuyer">نام خریدار (اختیاری)</label>' +
          '<input type="text" class="inv-input" id="invSaleBuyer" name="buyer" placeholder="نام خریدار"></div>' +
        '<div class="inv-field inv-field-full"><label class="inv-label" for="invSaleNote">توضیحات فروش (اختیاری)</label>' +
          '<input type="text" class="inv-input" id="invSaleNote" name="sale_note" placeholder="شماره مبایعه‌نامه یا توضیحات"></div>' +
      '</div>' +
      '<div id="invSalePreviewWrap">' + renderSalePreviewHtml(initPreview) + '</div>' +
      '<div style="margin-top:12px;display:flex;justify-content:flex-end">' +
        '<button type="submit" class="inv-btn inv-btn-primary">' + svg('trendingUp') + ' ثبت قطعی فروش و بستن دارایی</button>' +
      '</div>' +
    '</form>';
  }

  function renderDetailView() {
    var a = getActiveAsset();
    if (!a) {
      return '<div class="inv-shell"><div class="inv-card"><p>دارایی پیدا نشد.</p><button type="button" class="inv-btn" data-inv-action="back-list">بازگشت به لیست</button></div></div>';
    }
    var ti = typeInfo(a.asset_type);
    var s = a.summary || {};
    var sold = a.status === 'sold';

    var tabContent = '';
    if (st.activeTab === 'partners') tabContent = renderPartnersTab(a);
    else if (st.activeTab === 'expenses') tabContent = renderExpensesTab(a);
    else if (st.activeTab === 'photos') tabContent = renderPhotosTab(a);
    else tabContent = renderSaleTab(a);

    var asidePartnerRows = [1, 2, 3].map(function (slot) {
      var idx = slot - 1;
      var cap = Number((s.capitals && s.capitals[idx]) || 0);
      var pct = Number((s.shares_pct && s.shares_pct[idx]) || 0);
      return '<tr><td>' + esc(pName(slot)) + '</td><td class="num">' + esc(fmtInt(cap)) + '</td><td class="num">' + (cap > 0 ? esc(fmtPct(pct)) : '۰٪') + '</td></tr>';
    }).join('');

    return '<div class="inv-shell">' +
      '<div class="inv-page-header">' +
        '<div class="inv-header-start">' +
          '<button type="button" class="inv-btn inv-btn-back inv-btn-ghost" data-inv-action="back-list" aria-label="بازگشت به لیست">' + svg('back') + '<span>بازگشت</span></button>' +
          '<div class="inv-header-title-wrap">' +
            '<div class="inv-card-badges">' +
              '<span class="inv-pill inv-pill-type">' + svg(ti.icon) + ' ' + esc(ti.label) + '</span>' +
              '<span class="inv-pill inv-pill-' + esc(a.status) + '">' + esc(STATUS_LABELS[a.status] || a.status) + '</span>' +
            '</div>' +
            '<h1 class="inv-page-title">' + esc(a.title) + '</h1>' +
          '</div>' +
        '</div>' +
        '<div class="inv-header-actions">' +
          '<button type="button" class="inv-btn inv-btn-ghost inv-btn-icon" data-inv-action="print" aria-label="چاپ">' + svg('printer') + '</button>' +
          (!sold ? '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="open-edit">' + svg('edit') + ' ویرایش</button>' : '') +
          (!sold ? '<button type="button" class="inv-btn inv-btn-danger inv-btn-icon" data-inv-action="delete-asset" aria-label="حذف دارایی">' + svg('trash') + '</button>' : '') +
        '</div>' +
      '</div>' +

      '<div class="inv-card">' +
        '<div class="inv-hero-stats">' +
          '<div class="inv-hero-stat"><span>قیمت خرید</span><b>' + (a.purchase_price != null ? esc(fmtInt(a.purchase_price)) + ' تومان' : '—') + '</b></div>' +
          '<div class="inv-hero-stat"><span>جمع هزینه‌ها</span><b>' + esc(fmtInt(s.total_expenses || 0)) + ' تومان</b></div>' +
          '<div class="inv-hero-stat"><span>بهای تمام‌شده کل</span><b>' + esc(fmtInt(s.cost_basis || 0)) + ' تومان</b></div>' +
          '<div class="inv-hero-stat"><span>' + (sold ? 'سود / زیان خالص' : 'کل سرمایه شرکا') + '</span><b>' + (sold ? renderProfitCell(a) : esc(fmtInt(s.total_capital || 0)) + ' تومان') + '</b></div>' +
        '</div>' +
      '</div>' +

      '<div class="inv-detail-layout">' +
        '<div class="inv-detail-main">' +
          '<div class="inv-tablist" role="tablist" aria-label="بخش‌های دارایی">' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'partners') + '" data-inv-tab="partners">' + svg('users') + ' شرکا و مالی <span class="inv-tab-count">' + esc(toFa((a.txns || []).length)) + '</span></button>' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'expenses') + '" data-inv-tab="expenses">' + svg('receipt') + ' هزینه‌ها <span class="inv-tab-count">' + esc(toFa((a.expenses || []).length)) + '</span></button>' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'photos') + '" data-inv-tab="photos">' + svg('camera') + ' عکس‌ها <span class="inv-tab-count">' + esc(toFa((a.photos || []).length)) + '</span></button>' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'sale') + '" data-inv-tab="sale">' + svg('trendingUp') + ' فروش و تسویه</button>' +
          '</div>' +
          tabContent +
        '</div>' +

        '<aside class="inv-detail-aside">' +
          '<div class="inv-card">' +
            '<h3 class="inv-card-h">خلاصه مالکیت شرکا</h3>' +
            '<table class="inv-mini-table"><thead><tr><th>شریک</th><th class="num">سرمایه خالص</th><th class="num">سهم</th></tr></thead><tbody>' + asidePartnerRows + '</tbody></table>' +
          '</div>' +
          '<div class="inv-card">' +
            '<h3 class="inv-card-h">مشخصات دارایی</h3>' +
            renderSpecsHtml(a) +
          '</div>' +
        '</aside>' +
      '</div>' +
    '</div>';
  }

  // ---------------------------------------------------------------------------
  // Rendering: Modals & Lightbox
  // ---------------------------------------------------------------------------
  function renderDynamicSpecInputs(assetType, meta) {
    var m = meta || {};
    var html = '';
    if (assetType === 'car') {
      html = '<div class="inv-form-grid">' +
        '<div class="inv-field"><label class="inv-label" for="invMetaBrand">برند</label><input class="inv-input" id="invMetaBrand" name="meta_brand" value="' + esc(m.brand || '') + '" placeholder="پژو، تویوتا، بنز..."></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaModel">مدل / تیپ</label><input class="inv-input" id="invMetaModel" name="meta_model" value="' + esc(m.model || '') + '" placeholder="۲۰۷ پانوراما اتومات"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaYear">سال ساخت</label><input class="inv-input" inputmode="numeric" id="invMetaYear" name="meta_year" value="' + esc(m.year != null ? m.year : '') + '" placeholder="1402"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaMileage">کارکرد (کیلومتر)</label><input class="inv-input" inputmode="numeric" id="invMetaMileage" name="meta_mileage" value="' + esc(m.mileage != null ? m.mileage : '') + '" placeholder="42000"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaColor">رنگ</label><input class="inv-input" id="invMetaColor" name="meta_color" value="' + esc(m.color || '') + '" placeholder="سفید"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaPlate">شماره پلاک</label><input class="inv-input" dir="ltr" id="invMetaPlate" name="meta_plate" value="' + esc(m.plate || '') + '" placeholder="12-345-A-67"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaGearbox">گیربکس</label><input class="inv-input" id="invMetaGearbox" name="meta_gearbox" value="' + esc(m.gearbox || '') + '" placeholder="اتوماتیک / دنده‌ای"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaFuel">سوخت</label><input class="inv-input" id="invMetaFuel" name="meta_fuel" value="' + esc(m.fuel || '') + '" placeholder="بنزین / هیبرید"></div>' +
      '</div>';
    } else if (assetType === 'land') {
      html = '<div class="inv-form-grid">' +
        '<div class="inv-field"><label class="inv-label" for="invMetaArea">متراژ (مترمربع)</label><input class="inv-input" inputmode="decimal" id="invMetaArea" name="meta_area_sqm" value="' + esc(m.area_sqm != null ? m.area_sqm : '') + '" placeholder="500"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaLocation">موقعیت / آدرس</label><input class="inv-input" id="invMetaLocation" name="meta_location" value="' + esc(m.location || '') + '" placeholder="شهرک صنعتی / منطقه..."></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaUsage">کاربری</label><input class="inv-input" id="invMetaUsage" name="meta_usage_type" value="' + esc(m.usage_type || '') + '" placeholder="مسکونی / صنعتی / تجاری"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaDeed">وضعیت سند</label><input class="inv-input" id="invMetaDeed" name="meta_deed_status" value="' + esc(m.deed_status || '') + '" placeholder="تک‌برگ / قولنامه‌ای"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaRegistry">پلاک ثبتی</label><input class="inv-input" id="invMetaRegistry" name="meta_registry_no" value="' + esc(m.registry_no || '') + '"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaDim">ابعاد</label><input class="inv-input" id="invMetaDim" name="meta_dimensions" value="' + esc(m.dimensions || '') + '" placeholder="20x25"></div>' +
      '</div>';
    } else {
      html = '<div class="inv-form-grid">' +
        '<div class="inv-field inv-field-full"><label class="inv-label" for="invMetaCustomType">عنوان نوع دارایی دلخواه</label>' +
          '<input class="inv-input" id="invMetaCustomType" name="meta_custom_type_label" value="' + esc(m.custom_type_label || '') + '" placeholder="مثلاً مغازه، دستگاه CNC، طلا..."></div>' +
      '</div>';
    }

    var cfs = Array.isArray(m.custom_fields) ? m.custom_fields : [];
    var cfRows = cfs.map(function (cf) {
      return '<div class="inv-cf-row">' +
        '<input type="text" class="inv-input" data-cf-k value="' + esc(cf.label || '') + '" placeholder="نام مشخصه">' +
        '<input type="text" class="inv-input" data-cf-v value="' + esc(cf.value || '') + '" placeholder="مقدار">' +
        '<button type="button" class="inv-btn inv-btn-icon inv-btn-danger" data-inv-remove-cf aria-label="حذف مشخصه">' + svg('close') + '</button>' +
      '</div>';
    }).join('');

    return html +
      '<div class="inv-section-sep"><span>مشخصات سفارشی اضافه (اختیاری)</span><button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="add-cf">' + svg('plus') + ' افزودن مشخصه</button></div>' +
      '<div id="invCustomFieldsWrap">' + cfRows + '</div>';
  }

  function renderModalOverlay() {
    var existing = document.getElementById('invModalHost');
    if (existing) existing.remove();
    if (!st.modal) return;

    var host = document.createElement('div');
    host.id = 'invModalHost';
    host.className = 'inv-modal-backdrop';

    if (st.modal.kind === 'confirm') {
      host.innerHTML = '<div class="inv-modal" role="dialog" aria-modal="true" style="max-width:440px">' +
        '<div class="inv-modal-head"><h2>' + esc(st.modal.title) + '</h2><button type="button" class="inv-btn inv-btn-icon inv-btn-ghost" data-inv-action="close-modal" aria-label="بستن">' + svg('close') + '</button></div>' +
        '<div class="inv-modal-body"><p style="margin:0;font-size:14px;line-height:1.7">' + esc(st.modal.message) + '</p></div>' +
        '<div class="inv-modal-foot">' +
          '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-modal">انصراف</button>' +
          '<button type="button" class="inv-btn ' + (st.modal.danger ? 'inv-btn-danger' : 'inv-btn-primary') + '" data-inv-action="confirm-ok">' + esc(st.modal.confirmLabel || 'تایید') + '</button>' +
        '</div>' +
      '</div>';
      document.body.appendChild(host);
      return;
    }

    if (st.modal.kind === 'ledger-form') {
      var defSlot = Number(st.modal.partnerSlot || 1);
      host.innerHTML = '<form class="inv-modal" data-inv-form="ledger" id="invLedgerForm_' + (++formSeq) + '" role="dialog" aria-modal="true">' +
        '<div class="inv-modal-head"><h2>ثبت تراکنش در دفترکل صندوق</h2><button type="button" class="inv-btn inv-btn-icon inv-btn-ghost" data-inv-action="close-modal" aria-label="بستن">' + svg('close') + '</button></div>' +
        '<div class="inv-modal-body"><div class="inv-form-grid">' +
          '<div class="inv-field"><label class="inv-label" for="invLedgerSlot">شریک *</label><select class="inv-select" id="invLedgerSlot" name="partner_slot">' +
            [1, 2, 3].map(function (s) { return '<option value="' + s + '"' + (s === defSlot ? ' selected' : '') + '>' + esc(pName(s)) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="inv-field"><label class="inv-label" for="invLedgerType">نوع تراکنش *</label><select class="inv-select" id="invLedgerType" name="entry_type">' +
            '<option value="contribution">آورده سرمایه (افزایش سهم)</option>' +
            '<option value="reimbursable_expense">هزینه قابل بازپرداخت (جدا از سرمایه)</option>' +
            '<option value="reimbursable_repayment">بازپرداخت هزینه به شریک</option>' +
            '<option value="withdrawal">برداشت سرمایه (کاهش سهم)</option>' +
          '</select></div>' +
          '<div class="inv-field"><label class="inv-label" for="invLedgerAmt">مبلغ (تومان) *</label><input type="text" inputmode="numeric" class="inv-input" id="invLedgerAmt" name="amount" required placeholder="مثلاً ۱۵۰٬۰۰۰٬۰۰۰"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invLedgerDate">تاریخ (شمسی) *</label><input type="text" dir="ltr" class="inv-input" id="invLedgerDate" name="effective_date" required value="' + esc(getTodayJalali()) + '"></div>' +
          '<div class="inv-field inv-field-full"><label class="inv-label" for="invLedgerNote">توضیحات</label><input type="text" class="inv-input" id="invLedgerNote" name="note" placeholder="مثلاً واریز مرحله دوم یا هزینه بیمه"></div>' +
        '</div></div>' +
        '<div class="inv-modal-foot"><button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-modal">انصراف</button><button type="submit" class="inv-btn inv-btn-primary">ثبت در دفترکل</button></div>' +
      '</form>';
      document.body.appendChild(host);
      return;
    }
    if (st.modal.kind === 'settlement-form') {
      var defSlotS = Number(st.modal.partnerSlot || 1);
      host.innerHTML = '<form class="inv-modal" data-inv-form="settlement" id="invSettleForm_' + (++formSeq) + '" role="dialog" aria-modal="true">' +
        '<div class="inv-modal-head"><h2>ثبت پرداخت تسویه حساب</h2><button type="button" class="inv-btn inv-btn-icon inv-btn-ghost" data-inv-action="close-modal" aria-label="بستن">' + svg('close') + '</button></div>' +
        '<div class="inv-modal-body"><div class="inv-form-grid">' +
          '<div class="inv-field"><label class="inv-label" for="invSettleSlot">شریک *</label><select class="inv-select" id="invSettleSlot" name="partner_slot">' +
            [1, 2, 3].map(function (s) { return '<option value="' + s + '"' + (s === defSlotS ? ' selected' : '') + '>' + esc(pName(s)) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="inv-field"><label class="inv-label" for="invSettleDir">جهت پرداخت *</label><select class="inv-select" id="invSettleDir" name="direction">' +
            '<option value="to_partner">پرداخت از صندوق به شریک</option>' +
            '<option value="from_partner">دریافت از شریک به صندوق</option>' +
          '</select></div>' +
          '<div class="inv-field"><label class="inv-label" for="invSettleAmt">مبلغ تسویه (تومان) *</label><input type="text" inputmode="numeric" class="inv-input" id="invSettleAmt" name="amount" required placeholder="مثلاً ۵۰٬۰۰۰٬۰۰۰"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invSettleDate">تاریخ پرداخت (شمسی) *</label><input type="text" dir="ltr" class="inv-input" id="invSettleDate" name="payment_date" required value="' + esc(getTodayJalali()) + '"></div>' +
          '<div class="inv-field inv-field-full"><label class="inv-label" for="invSettleNote">توضیحات</label><input type="text" class="inv-input" id="invSettleNote" name="note" placeholder="مثلاً تسویه سود فروش خودرو"></div>' +
        '</div></div>' +
        '<div class="inv-modal-foot"><button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-modal">انصراف</button><button type="submit" class="inv-btn inv-btn-primary">ثبت پرداخت تسویه</button></div>' +
      '</form>';
      document.body.appendChild(host);
      return;
    }
    if (st.modal.kind === 'fund-report') {
      var rf = st.fund || {};
      var rs = rf.summary || {};
      var rps = rf.partners || [];
      host.innerHTML = '<div class="inv-modal" role="dialog" aria-modal="true">' +
        '<div class="inv-modal-head"><h2>گزارش صندوق مرکزی سرمایه‌گذاری</h2><button type="button" class="inv-btn inv-btn-icon inv-btn-ghost" data-inv-action="close-modal" aria-label="بستن">' + svg('close') + '</button></div>' +
        '<div class="inv-modal-body">' +
          '<div class="inv-formula-box">' +
            '<div class="inv-formula-item"><span>مانده نقدی صندوق</span><b>' + esc(fmtInt(rs.fund_cash || 0)) + ' تومان</b></div>' +
            '<div class="inv-formula-item"><span>کل سرمایه خالص</span><b>' + esc(fmtInt(rs.total_net_capital || 0)) + ' تومان</b></div>' +
            '<div class="inv-formula-item"><span>ارزش دارایی‌های فعال</span><b>' + esc(fmtInt(rs.active_assets_value || 0)) + ' تومان</b></div>' +
            '<div class="inv-formula-item"><span>سود/زیان تحقق‌یافته</span><b><bdi dir="ltr">' + esc(fmtSigned(rs.realized_pl || 0)) + '</bdi> تومان</b></div>' +
            '<div class="inv-formula-item"><span>سود/زیان تحقق‌نیافته</span><b><bdi dir="ltr">' + esc(fmtSigned(rs.unrealized_pl || 0)) + '</bdi> تومان</b></div>' +
            '<div class="inv-formula-item"><span>کل هزینه‌های قابل بازپرداخت</span><b>' + esc(fmtInt(rs.total_reimbursable_owed || 0)) + ' تومان</b></div>' +
          '</div>' +
          '<div class="inv-table-scroll"><table class="inv-status-table"><thead><tr><th>شریک</th><th class="num">آورده خالص</th><th class="num">قابل بازپرداخت</th><th class="num">سود تحقق‌یافته</th><th class="num">تسویه‌شده</th><th class="num">مانده تسویه</th></tr></thead><tbody>' +
            rps.map(function (p) {
              return '<tr><td><b>' + esc(p.display_name) + '</b> (' + esc(fmtPct(p.share_pct)) + ')</td><td class="num">' + esc(fmtInt(p.net_contribution)) + '</td><td class="num">' + esc(fmtInt(p.reimbursable_owed)) + '</td><td class="num"><bdi dir="ltr">' + esc(fmtSigned(p.allocated_realized_pl)) + '</bdi></td><td class="num">' + esc(fmtInt(p.net_settled)) + '</td><td class="num"><b><bdi dir="ltr">' + esc(fmtSigned(p.settlement_balance)) + '</bdi></b></td></tr>';
            }).join('') +
          '</tbody></table></div>' +
        '</div>' +
        '<div class="inv-modal-foot"><button type="button" class="inv-btn inv-btn-ghost" data-inv-action="print">' + svg('printer') + ' چاپ گزارش</button><button type="button" class="inv-btn inv-btn-primary" data-inv-action="close-modal">بستن</button></div>' +
      '</div>';
      document.body.appendChild(host);
      return;
    }

    var edit = st.modal.editAsset || null;
    var chosenType = st.modal.assetType || (edit ? edit.asset_type : 'car');
    var pickerHtml = ASSET_TYPES.map(function (t) {
      return '<button type="button" role="radio" aria-checked="' + (chosenType === t.id) + '" class="inv-type-opt" data-inv-pick-type="' + esc(t.id) + '">' + svg(t.icon) + '<span>' + esc(t.label) + '</span></button>';
    }).join('');

    var contribHtml = edit ? '' : (
      '<div class="inv-section-sep"><span>آورده اولیه شرکا (اختیاری — ۱، ۲ یا ۳ شریک)</span></div>' +
      '<p class="inv-hint" style="margin:0 0 8px">مبلغ واقعی هر شریک را به تومان وارد کنید. شریکی که مشارکت ندارد را خالی بگذارید.</p>' +
      [1, 2, 3].map(function (slot) {
        return '<div class="inv-contrib-row">' +
          '<label class="inv-label" for="invContrib' + slot + '">' + esc(pName(slot)) + '</label>' +
          '<input type="text" inputmode="numeric" class="inv-input" id="invContrib' + slot + '" data-inv-contrib="' + slot + '" placeholder="۰">' +
          '<span class="inv-contrib-pct" id="invContribPct' + slot + '">۰٪</span>' +
        '</div>';
      }).join('') +
      '<div class="inv-contrib-summary" id="invContribSummary"><span>جمع آورده شرکا</span><b>۰ تومان</b></div>'
    );

    host.innerHTML = '<form class="inv-modal" data-inv-form="asset" id="invAssetForm_' + (++formSeq) + '" role="dialog" aria-modal="true">' +
      '<div class="inv-modal-head">' +
        '<h2>' + (edit ? 'ویرایش دارایی' : 'ثبت دارایی سرمایه‌گذاری جدید') + '</h2>' +
        '<button type="button" class="inv-btn inv-btn-icon inv-btn-ghost" data-inv-action="close-modal" aria-label="بستن">' + svg('close') + '</button>' +
      '</div>' +
      '<div class="inv-modal-body">' +
        '<div class="inv-type-picker" role="radiogroup" aria-label="نوع دارایی">' + pickerHtml + '</div>' +
        '<input type="hidden" name="asset_type" id="invFormType" value="' + esc(chosenType) + '">' +
        '<div class="inv-form-grid">' +
          '<div class="inv-field inv-field-full"><label class="inv-label" for="invFormTitle">عنوان دارایی *</label>' +
            '<input type="text" class="inv-input" id="invFormTitle" name="title" required value="' + esc(edit ? edit.title : '') + '" placeholder="مثلاً پژو ۲۰۷ پانوراما ۱۴۰۲ یا زمین ۵۰۰ متری"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invFormPrice">قیمت خرید (تومان)</label>' +
            '<input type="text" inputmode="numeric" class="inv-input" id="invFormPrice" name="purchase_price" value="' + esc(edit && edit.purchase_price != null ? edit.purchase_price : '') + '" placeholder="مثلاً ۱٬۰۰۰٬۰۰۰٬۰۰۰"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invFormEstVal">ارزش تخمینی فعلی (تومان — اختیاری)</label>' +
            '<input type="text" inputmode="numeric" class="inv-input" id="invFormEstVal" name="estimated_value" value="' + esc(edit && edit.meta && edit.meta.estimated_value != null ? edit.meta.estimated_value : '') + '" placeholder="برای محاسبه سود تحقق‌نیافته"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invFormDate">تاریخ خرید (شمسی)</label>' +
            '<input type="text" dir="ltr" class="inv-input" id="invFormDate" name="purchase_date" value="' + esc(edit && edit.purchase_date ? edit.purchase_date : getTodayJalali()) + '"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invFormSeller">فروشنده (اختیاری)</label>' +
            '<input type="text" class="inv-input" id="invFormSeller" name="seller" value="' + esc(edit ? (edit.seller || '') : '') + '"></div>' +
          (edit ? '<div class="inv-field"><label class="inv-label" for="invFormStatus">وضعیت</label>' +
            '<select class="inv-select" id="invFormStatus" name="status">' +
              '<option value="active"' + (edit.status === 'active' ? ' selected' : '') + '>فعال</option>' +
              '<option value="archived"' + (edit.status === 'archived' ? ' selected' : '') + '>آرشیو</option>' +
            '</select></div>' : '') +
          '<div class="inv-field inv-field-full"><label class="inv-label" for="invFormNote">یادداشت (اختیاری)</label>' +
            '<textarea class="inv-textarea" id="invFormNote" name="note">' + esc(edit ? (edit.note || '') : '') + '</textarea></div>' +
        '</div>' +
        '<div class="inv-section-sep"><span>مشخصات اختصاصی ' + esc(typeInfo(chosenType).label) + '</span></div>' +
        '<div id="invDynamicSpecs">' + renderDynamicSpecInputs(chosenType, edit ? edit.meta : {}) + '</div>' +
        contribHtml +
      '</div>' +
      '<div class="inv-modal-foot">' +
        '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-modal">انصراف</button>' +
        '<button type="submit" class="inv-btn inv-btn-primary">' + (edit ? 'ذخیره تغییرات' : 'ذخیره دارایی') + '</button>' +
      '</div>' +
    '</form>';

    document.body.appendChild(host);
    updateContribSummary();
  }

  function renderLightboxOverlay() {
    var existing = document.getElementById('invLightboxHost');
    if (existing) existing.remove();
    if (!st.lightbox) return;
    var host = document.createElement('div');
    host.id = 'invLightboxHost';
    host.className = 'inv-lightbox';
    host.innerHTML = '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-lightbox" style="align-self:flex-end">' + svg('close') + ' بستن</button>' +
      '<img src="' + esc(st.lightbox.url) + '" alt="' + esc(st.lightbox.caption || 'عکس دارایی') + '">' +
      (st.lightbox.caption ? '<div class="inv-lightbox-cap">' + esc(st.lightbox.caption) + '</div>' : '');
    document.body.appendChild(host);
  }

  function renderView() {
    if (!st.open) return;
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = st.view === 'partner' ? renderPartnerView() : (st.view === 'detail' ? renderDetailView() : renderListView());
    renderModalOverlay();
    renderLightboxOverlay();
    ensureHomeCard();
  }

  // ---------------------------------------------------------------------------
  // Live Form Helpers (Contributions & Sale Preview)
  // ---------------------------------------------------------------------------
  function updateContribSummary() {
    var sumEl = document.getElementById('invContribSummary');
    if (!sumEl) return;
    var vals = [1, 2, 3].map(function (slot) {
      var inp = document.getElementById('invContrib' + slot);
      var n = parseAmountInput(inp ? inp.value : '');
      return Number.isFinite(n) && n > 0 ? n : 0;
    });
    var total = vals[0] + vals[1] + vals[2];
    [1, 2, 3].forEach(function (slot, i) {
      var pctEl = document.getElementById('invContribPct' + slot);
      if (pctEl) pctEl.textContent = total > 0 ? fmtPct((vals[i] / total) * 100) : '۰٪';
    });
    var priceInp = document.getElementById('invFormPrice');
    var price = parseAmountInput(priceInp ? priceInp.value : '');
    sumEl.classList.remove('is-match', 'is-warn');
    var label = 'جمع آورده شرکا: ' + fmtInt(total) + ' تومان';
    if (Number.isFinite(price) && price > 0 && total > 0) {
      if (total === price) { sumEl.classList.add('is-match'); label += ' (برابر قیمت خرید)'; }
      else { sumEl.classList.add('is-warn'); label += ' (اختلاف با قیمت خرید: ' + fmtSigned(total - price) + ')'; }
    }
    sumEl.innerHTML = '<span>' + esc(label) + '</span><b>' + esc(fmtInt(total)) + ' تومان</b>';
  }

  function updateSalePreviewLive() {
    var wrap = document.getElementById('invSalePreviewWrap');
    var a = getActiveAsset();
    if (!wrap || !a) return;
    var sp = parseAmountInput((document.getElementById('invSalePrice') || {}).value);
    var sf = parseAmountInput((document.getElementById('invSaleFees') || {}).value);
    if (!Number.isFinite(sp)) sp = 0;
    if (!Number.isFinite(sf)) sf = 0;
    var s = a.summary || {};
    var preview = computeSalePreview(sp, sf, s.capitals || [0, 0, 0], s.pool_expenses || 0);
    wrap.innerHTML = renderSalePreviewHtml(preview);
  }

  function updateTxnWarningLive() {
    var warnEl = document.getElementById('invTxnWarn');
    var a = getActiveAsset();
    if (!warnEl || !a) return;
    var kind = (document.getElementById('invTxnKind') || {}).value;
    var slot = Number((document.getElementById('invTxnSlot') || {}).value || 1);
    var amt = parseAmountInput((document.getElementById('invTxnAmt') || {}).value);
    var cap = Number((a.summary && a.summary.capitals && a.summary.capitals[slot - 1]) || 0);
    if (kind === 'withdrawal' && Number.isFinite(amt) && amt > 0) {
      if (amt > cap) {
        warnEl.textContent = 'مبلغ برداشت از مانده سرمایه شریک (' + fmtInt(cap) + ' تومان) بیشتر است.';
      } else if (amt === cap && cap > 0) {
        warnEl.textContent = 'هشدار: با برداشت کل سرمایه، سهم این شریک از سود/زیان این دارایی به ۰٪ می‌رسد.';
      } else {
        warnEl.textContent = 'مانده سرمایه پس از برداشت: ' + fmtInt(cap - amt) + ' تومان';
      }
    } else {
      warnEl.textContent = '';
    }
  }

  // ---------------------------------------------------------------------------
  // Navigation & Home Card Injection
  // ---------------------------------------------------------------------------
  function openList(pushHash) {
    if (!isAdminSession()) return;
    st.open = true;
    st.view = 'list';
    st.activeId = null;
    rasinSaveRoute('#investments');
    if (pushHash !== false && location.hash !== '#investments') {
      try { history.pushState(null, '', '#investments'); } catch (e) { location.hash = '#investments'; }
    }
    renderView();
    if (!st.loadedOnce) refreshAll(false);
  }

  function openPartner(slot, pushHash) {
    if (!isAdminSession()) return;
    var s = Number(slot);
    if (s !== 1 && s !== 2 && s !== 3) return;
    st.open = true;
    st.view = 'partner';
    st.activePartnerSlot = s;
    st.activeId = null;
    st.partnerDetail = null;
    var targetHash = '#investments/partner/' + s;
    rasinSaveRoute(targetHash);
    if (pushHash !== false && location.hash !== targetHash) {
      try { history.pushState(null, '', targetHash); } catch (e) { location.hash = targetHash; }
    }
    renderView();
    (async function () {
      try {
        if (!st.loadedOnce) await refreshAll(true);
        st.partnerDetail = await api('/api/investments/partners/' + s);
        if (st.open && st.view === 'partner' && st.activePartnerSlot === s) renderView();
      } catch (err) {
        notify(err.message || 'خطا در دریافت اطلاعات شریک', 'error');
      }
    })();
  }

  function openDetail(assetId, pushHash) {
    if (!isAdminSession()) return;
    st.open = true;
    st.view = 'detail';
    st.activeId = assetId;
    st.activeTab = 'partners';
    var targetHash = '#investment/' + encodeURIComponent(assetId);
    rasinSaveRoute(targetHash);
    if (pushHash !== false && location.hash !== targetHash) {
      try { history.pushState(null, '', targetHash); } catch (e) { location.hash = targetHash; }
    }
    renderView();
    if (!st.loadedOnce) refreshAll(false);
  }

  function exitToHome() {
    st.open = false;
    syncSectionChrome();
    st.modal = null;
    st.lightbox = null;
    renderModalOverlay();
    renderLightboxOverlay();
    if (location.hash.indexOf('#investment') === 0) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    }
    rasinSaveRoute('#home');
    var homeBtn = document.querySelector('#bottomNav button[data-ui-args*="home"], #bottomNav button:first-child');
    if (homeBtn) homeBtn.click();
    else if (typeof window.go === 'function') window.go('home');
  }

  function syncFromHash() {
    var h = location.hash || '';
    if (h === '#investments') {
      openList(false);
    } else if (/^#investments\/partner\/([123])$/.test(h)) {
      openPartner(Number(h.slice(-1)), false);
    } else if (h.indexOf('#investment/') === 0) {
      var id = decodeURIComponent(h.slice('#investment/'.length));
      if (id) openDetail(id, false);
    } else if (st.open) {
      st.open = false;
      st.modal = null;
      st.lightbox = null;
      renderModalOverlay();
      renderLightboxOverlay();
    }
  }

  function updateHomeCardSubtitle() {
    // The floating entry shows no amounts or counts.
  }

  function isAuthScreen() {
    return !!document.querySelector('#pinAuthForm, #authUsername, #loginProgressBar');
  }

  function overlayOpen() {
    if (document.body.classList.contains('modal-open')) return true;
    var roots = ['#modalRoot', '#jpModalRoot', '#confirmRoot'];
    for (var i = 0; i < roots.length; i++) {
      var r = document.querySelector(roots[i]);
      if (r && r.innerHTML.trim()) return true;
    }
    if (document.querySelector('.inv-modal-backdrop, .inv-lightbox')) return true;
    var toast = document.getElementById('toast');
    if (toast && toast.style.display && toast.style.display !== 'none') return true;
    return false;
  }

  function cleanupOnLogout() {
    st.open = false;
    st.view = 'list';
    st.activeId = null;
    st.assets = [];
    st.dashboard = null;
    st.fund = null;
    st.partnerDetail = null;
    st.activePartnerSlot = null;
    st.loadedOnce = false;
    st._prefetched = false;
    st.modal = null;
    st.lightbox = null;
    renderModalOverlay();
    renderLightboxOverlay();
    var entries = Array.prototype.slice.call(document.querySelectorAll('[data-inv-entry="1"]'));
    for (var i = 0; i < entries.length; i++) entries[i].remove();
    if (document.documentElement.classList) document.documentElement.classList.remove('inv-section-open');
    if (document.body && document.body.classList) {
      document.body.classList.remove('inv-section-open');
      document.body.classList.remove('inv-home-entry');
    }
    if (location.hash && location.hash.indexOf('#investment') === 0) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
  }

  function syncSectionChrome() {
    var open = !!(st.open && isAdminSession() && document.querySelector('#app .inv-shell') && !isAuthScreen());
    if (document.documentElement.classList) document.documentElement.classList.toggle('inv-section-open', open);
    if (document.body && document.body.classList) document.body.classList.toggle('inv-section-open', open);
  }

  function ensureHomeCard() {
    syncSectionChrome();
    var entries = Array.prototype.slice.call(document.querySelectorAll('[data-inv-entry="1"]'));
    var home = isAdminSession() && !st.open && !isAuthScreen() && !!document.querySelector('#app .home-tools-grid');
    var kept = null;
    for (var i = 0; i < entries.length; i++) {
      var el = entries[i];
      if (home && !kept && el.parentNode === document.body && el.classList.contains('inv-fab')) kept = el;
      else el.remove();
    }
    if (document.body.classList) document.body.classList.toggle('inv-home-entry', home);
    if (!home) return;
    if (!kept) {
      kept = document.createElement('button');
      kept.type = 'button';
      kept.className = 'inv-fab';
      kept.setAttribute('data-inv-entry', '1');
      kept.setAttribute('aria-label', 'سرمایه‌گذاری تیم');
      kept.innerHTML = '<span class="inv-fab-ic" aria-hidden="true">' + svg('trendingUp') + '</span><span>سرمایه‌گذاری تیم</span>';
      document.body.appendChild(kept);
    }
    if (kept.getAttribute('aria-label') !== 'سرمایه‌گذاری تیم') kept.setAttribute('aria-label', 'سرمایه‌گذاری تیم');
    var fabLabel = kept.querySelector('span:not(.inv-fab-ic)');
    if (fabLabel && fabLabel.textContent !== 'سرمایه‌گذاری تیم') fabLabel.textContent = 'سرمایه‌گذاری تیم';
    var hide = overlayOpen();
    if (kept.hidden !== hide) kept.hidden = hide;
    if (!st.loadedOnce && !st._prefetched) {
      st._prefetched = true;
      refreshAll(true);
    }
  }

  // ---------------------------------------------------------------------------
  // Event Delegation (Click, Input, Change, Submit, Keydown)
  // ---------------------------------------------------------------------------
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;

    // Clicking any #bottomNav button exits the investment module cleanly
    var navBtn = target.closest('#bottomNav button');
    if (navBtn && st.open) {
      st.open = false;
      st.modal = null;
      st.lightbox = null;
      renderModalOverlay();
      renderLightboxOverlay();
      if (location.hash.indexOf('#investment') === 0) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (err) {}
      }
      return;
    }

    // Home card entry
    var entry = target.closest('[data-inv-entry="1"]');
    if (entry) {
      e.preventDefault();
      openList(true);
      return;
    }

    if (!st.open) return;

    // Lightbox open / close
    var lbImg = target.closest('[data-inv-lightbox-url]');
    if (lbImg) {
      st.lightbox = { url: lbImg.getAttribute('data-inv-lightbox-url'), caption: lbImg.getAttribute('data-inv-lightbox-cap') || '' };
      renderLightboxOverlay();
      return;
    }

    // Filter type pills
    var typePill = target.closest('[data-inv-filter-type]');
    if (typePill) {
      st.filters.type = typePill.getAttribute('data-inv-filter-type') || 'all';
      renderView();
      return;
    }

    // Open asset detail
    var openEl = target.closest('[data-inv-open]');
    if (openEl) {
      openDetail(openEl.getAttribute('data-inv-open'), true);
      return;
    }

    // Tabs
    var tabBtn = target.closest('[data-inv-tab]');
    if (tabBtn) {
      st.activeTab = tabBtn.getAttribute('data-inv-tab') || 'partners';
      renderView();
      return;
    }

    // Type picker inside modal
    var pickType = target.closest('[data-inv-pick-type]');
    if (pickType && st.modal && st.modal.kind === 'asset-form') {
      var nt = pickType.getAttribute('data-inv-pick-type');
      st.modal.assetType = nt;
      var formType = document.getElementById('invFormType');
      if (formType) formType.value = nt;
      var opts = document.querySelectorAll('[data-inv-pick-type]');
      for (var i = 0; i < opts.length; i++) opts[i].setAttribute('aria-checked', String(opts[i].getAttribute('data-inv-pick-type') === nt));
      var dyn = document.getElementById('invDynamicSpecs');
      if (dyn) dyn.innerHTML = renderDynamicSpecInputs(nt, {});
      return;
    }

    // Remove custom field row
    var remCf = target.closest('[data-inv-remove-cf]');
    if (remCf) {
      var row = remCf.closest('.inv-cf-row');
      if (row) row.remove();
      return;
    }

    // Delete transaction
    var delTxn = target.closest('[data-inv-del-txn]');
    if (delTxn) {
      var txnId = delTxn.getAttribute('data-inv-del-txn');
      var assetT = getActiveAsset();
      if (!assetT) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف تراکنش شریک',
        message: 'آیا از حذف این تراکنش مطمئن هستید؟ درصد مشارکت شرکا دوباره محاسبه می‌شود.',
        confirmLabel: 'حذف تراکنش',
        danger: true,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(assetT.id) + '/txns/' + encodeURIComponent(txnId), { method: 'DELETE' });
          upsertAsset(res.asset);
          notify('تراکنش حذف شد', 'ok');
        }
      };
      renderModalOverlay();
      return;
    }

    // Delete expense
    var delExp = target.closest('[data-inv-del-exp]');
    if (delExp) {
      var expId = delExp.getAttribute('data-inv-del-exp');
      var assetE = getActiveAsset();
      if (!assetE) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف هزینه',
        message: 'آیا از حذف این هزینه مطمئن هستید؟',
        confirmLabel: 'حذف هزینه',
        danger: true,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(assetE.id) + '/expenses/' + encodeURIComponent(expId), { method: 'DELETE' });
          upsertAsset(res.asset);
          notify('هزینه حذف شد', 'ok');
        }
      };
      renderModalOverlay();
      return;
    }

    // Delete photo
    var delPh = target.closest('[data-inv-del-photo]');
    if (delPh) {
      var phId = delPh.getAttribute('data-inv-del-photo');
      var assetP = getActiveAsset();
      if (!assetP) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف عکس',
        message: 'آیا از حذف این عکس مطمئن هستید؟',
        confirmLabel: 'حذف عکس',
        danger: true,
        onConfirm: async function () {
          await api('/api/investments/photos/' + encodeURIComponent(phId), { method: 'DELETE' });
          var fresh = await api('/api/investments/' + encodeURIComponent(assetP.id));
          upsertAsset(fresh.asset);
          notify('عکس حذف شد', 'ok');
        }
      };
      renderModalOverlay();
      return;
    }

    // Open dedicated partner page from donut slice, legend button, table row, or switcher
    var partnerTrigger = target.closest('[data-inv-partner]');
    if (partnerTrigger && st.open) {
      var pSlot = Number(partnerTrigger.getAttribute('data-inv-partner'));
      if (pSlot === 1 || pSlot === 2 || pSlot === 3) {
        openPartner(pSlot, true);
        return;
      }
    }

    // Reversal entry in immutable ledger
    var revBtn = target.closest('[data-inv-reverse]');
    if (revBtn && st.open) {
      var revId = revBtn.getAttribute('data-inv-reverse');
      st.modal = {
        kind: 'confirm',
        title: 'ثبت سند برگشتی',
        message: 'دفترکل تغییرناپذیر است و اسناد حذف نمی‌شوند. با تأیید، یک سند برگشتی معکوس ثبت می‌شود.',
        confirmLabel: 'ثبت سند برگشتی',
        danger: true,
        onConfirm: async function () {
          await api('/api/investments/ledger', {
            method: 'POST',
            body: {
              entry_type: 'reversal',
              reverses_entry_id: revId,
              effective_date: getTodayJalali(),
              note: 'سند برگشتی از داشبورد'
            }
          });
          await refreshAll(true);
          notify('سند برگشتی با موفقیت ثبت شد', 'ok');
          renderView();
        }
      };
      renderModalOverlay();
      return;
    }

    // Named actions
    var actEl = target.closest('[data-inv-action]');
    if (!actEl) return;
    var act = actEl.getAttribute('data-inv-action');
    if (act === 'exit-home') { exitToHome(); }
    else if (act === 'back-list') { openList(true); }
    else if (act === 'clear-filters') { st.filters = { q: '', type: 'all', status: 'all', partner: 'all' }; renderView(); }
    else if (act === 'open-create') { st.modal = { kind: 'asset-form', editAsset: null, assetType: 'car' }; renderModalOverlay(); }
    else if (act === 'open-ledger') { st.modal = { kind: 'ledger-form', partnerSlot: 1 }; renderModalOverlay(); }
    else if (act === 'open-ledger-partner') { st.modal = { kind: 'ledger-form', partnerSlot: Number(actEl.getAttribute('data-slot') || 1) }; renderModalOverlay(); }
    else if (act === 'open-settlement') { st.modal = { kind: 'settlement-form', partnerSlot: 1 }; renderModalOverlay(); }
    else if (act === 'open-settlement-partner') { st.modal = { kind: 'settlement-form', partnerSlot: Number(actEl.getAttribute('data-slot') || 1) }; renderModalOverlay(); }
    else if (act === 'open-report') { st.modal = { kind: 'fund-report' }; renderModalOverlay(); }
    else if (act === 'open-edit') {
      var ea = getActiveAsset();
      if (ea && ea.status !== 'sold') { st.modal = { kind: 'asset-form', editAsset: ea, assetType: ea.asset_type }; renderModalOverlay(); }
    }
    else if (act === 'close-modal') { st.modal = null; renderModalOverlay(); }
    else if (act === 'close-lightbox') { st.lightbox = null; renderLightboxOverlay(); }
    else if (act === 'print') { window.print(); }
    else if (act === 'add-cf') {
      var wrap = document.getElementById('invCustomFieldsWrap');
      if (wrap && wrap.children.length < 10) {
        var r = document.createElement('div');
        r.className = 'inv-cf-row';
        r.innerHTML = '<input type="text" class="inv-input" data-cf-k placeholder="نام مشخصه"><input type="text" class="inv-input" data-cf-v placeholder="مقدار"><button type="button" class="inv-btn inv-btn-icon inv-btn-danger" data-inv-remove-cf aria-label="حذف مشخصه">' + svg('close') + '</button>';
        wrap.appendChild(r);
      }
    }
    else if (act === 'delete-asset') {
      var da = getActiveAsset();
      if (!da) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف دارایی',
        message: 'آیا از حذف «' + da.title + '» مطمئن هستید؟',
        confirmLabel: 'حذف دارایی',
        danger: true,
        onConfirm: async function () {
          await api('/api/investments/' + encodeURIComponent(da.id), { method: 'DELETE' });
          st.assets = st.assets.filter(function (x) { return x.id !== da.id; });
          recomputeDashboardLocal();
          notify('دارایی حذف شد', 'ok');
          openList(true);
        }
      };
      renderModalOverlay();
    }
    else if (act === 'cancel-sale') {
      var ca = getActiveAsset();
      if (!ca) return;
      st.modal = {
        kind: 'confirm',
        title: 'لغو فروش و بازگشایی دارایی',
        message: 'با لغو فروش، وضعیت دارایی به «فعال» برمی‌گردد و قفل ویرایش هزینه‌ها و تراکنش‌ها باز می‌شود. ادامه می‌دهید؟',
        confirmLabel: 'لغو فروش',
        danger: true,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(ca.id) + '/cancel-sale', { method: 'POST', body: {} });
          upsertAsset(res.asset);
          notify('فروش لغو شد و دارایی به حالت فعال برگشت', 'ok');
        }
      };
      renderModalOverlay();
    }
    else if (act === 'copy-settlement') {
      var sa = getActiveAsset();
      if (!sa || !sa.summary || !sa.summary.sale_summary) return;
      var ss = sa.summary.sale_summary;
      var lines = [
        'گزارش تسویه فروش: ' + sa.title,
        'تاریخ فروش: ' + (sa.sale_date || '-'),
        'قیمت فروش: ' + fmtInt(ss.sale_price) + ' تومان',
        'بهای تمام‌شده: ' + fmtInt(ss.cost_basis) + ' تومان',
        'سود/زیان خالص: ' + fmtSigned(ss.net_profit) + ' تومان (' + fmtPct(ss.roi_pct) + ')'
      ];
      [1, 2, 3].forEach(function (slot, i) {
        if (ss.capitals[i] > 0) {
          lines.push(pName(slot) + ': سرمایه ' + fmtInt(ss.capitals[i]) + ' | سود/زیان ' + fmtSigned(ss.profit_shares[i]) + ' | دریافتی نهایی ' + fmtInt(ss.settlements[i]) + ' تومان');
        }
      });
      var text = lines.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { notify('متن تسویه کپی شد', 'ok'); }, function () { notify('امکان کپی خودکار نبود', 'error'); });
      } else {
        notify('متن تسویه آماده است', 'info');
      }
    }
    else if (act === 'confirm-ok') {
      if (!st.modal || st.modal.kind !== 'confirm') return;
      var fn = st.modal.onConfirm;
      actEl.disabled = true;
      (async function () {
        try {
          if (typeof fn === 'function') await fn();
          st.modal = null;
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در انجام عملیات', 'error');
        } finally {
          actEl.disabled = false;
        }
      })();
    }
  }, true);

  document.addEventListener('input', function (e) {
    if (!st.open) return;
    var t = e.target;
    if (!t) return;
    if (t.id === 'invSearchInput') {
      st.filters.q = t.value;
      var pos = t.selectionStart;
      renderView();
      var fresh = document.getElementById('invSearchInput');
      if (fresh) { fresh.focus(); try { fresh.setSelectionRange(pos, pos); } catch (err) {} }
    } else if (t.hasAttribute('data-inv-contrib') || t.id === 'invFormPrice') {
      updateContribSummary();
    } else if (t.id === 'invSalePrice' || t.id === 'invSaleFees') {
      updateSalePreviewLive();
    } else if (t.id === 'invTxnAmt') {
      updateTxnWarningLive();
    }
  });

  document.addEventListener('change', function (e) {
    if (!st.open) return;
    var t = e.target;
    if (!t) return;
    if (t.id === 'invFilterStatus') { st.filters.status = t.value; renderView(); }
    else if (t.id === 'invFilterPartner') { st.filters.partner = t.value; renderView(); }
    else if (t.id === 'invTxnKind' || t.id === 'invTxnSlot') { updateTxnWarningLive(); }
  });

  document.addEventListener('keydown', function (e) {
    if (!st.open) return;
    if (e.key === 'Escape') {
      if (st.lightbox) { st.lightbox = null; renderLightboxOverlay(); return; }
      if (st.modal) { st.modal = null; renderModalOverlay(); return; }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.hasAttribute('data-inv-open')) {
      e.preventDefault();
      openDetail(e.target.getAttribute('data-inv-open'), true);
    }
  });

  // ---------------------------------------------------------------------------
  // Form Submissions (Always locked & released in try/finally)
  // ---------------------------------------------------------------------------
  document.addEventListener('submit', function (e) {
    if (!st.open) return;
    var form = e.target;
    if (!form) return;
    var fKind = form.getAttribute('data-inv-form');
    if (!fKind) return;

    // 0a. Ledger Entry Submit
    if (fKind === 'ledger') {
      e.preventDefault();
      var btnL = form.querySelector('button[type="submit"]');
      if (btnL) btnL.disabled = true;
      (async function () {
        try {
          var fdL = new FormData(form);
          var amtL = parseAmountInput(fdL.get('amount'));
          if (!Number.isFinite(amtL) || amtL <= 0) throw new Error('مبلغ تراکنش معتبر نیست');
          await api('/api/investments/ledger', {
            method: 'POST',
            body: {
              partner_slot: Number(fdL.get('partner_slot') || 1),
              entry_type: String(fdL.get('entry_type') || 'contribution'),
              amount: amtL,
              effective_date: toEn(String(fdL.get('effective_date') || '').trim()) || getTodayJalali(),
              note: String(fdL.get('note') || '').trim(),
              idempotency_key: 'ui-ledger-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
            }
          });
          st.modal = null;
          await refreshAll(true);
          notify('تراکنش در دفترکل ثبت شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در ثبت تراکنش', 'error');
        } finally {
          if (btnL) btnL.disabled = false;
        }
      })();
      return;
    }

    // 0b. Settlement Payment Submit
    if (fKind === 'settlement') {
      e.preventDefault();
      var btnS = form.querySelector('button[type="submit"]');
      if (btnS) btnS.disabled = true;
      (async function () {
        try {
          var fdS = new FormData(form);
          var amtS = parseAmountInput(fdS.get('amount'));
          if (!Number.isFinite(amtS) || amtS <= 0) throw new Error('مبلغ تسویه معتبر نیست');
          await api('/api/investments/settlements', {
            method: 'POST',
            body: {
              partner_slot: Number(fdS.get('partner_slot') || 1),
              direction: String(fdS.get('direction') || 'to_partner'),
              amount: amtS,
              payment_date: toEn(String(fdS.get('payment_date') || '').trim()) || getTodayJalali(),
              note: String(fdS.get('note') || '').trim(),
              idempotency_key: 'ui-settle-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
            }
          });
          st.modal = null;
          await refreshAll(true);
          notify('پرداخت تسویه ثبت شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در ثبت تسویه', 'error');
        } finally {
          if (btnS) btnS.disabled = false;
        }
      })();
      return;
    }

    // 1. Create / Edit Asset
    if (fKind === 'asset') {
      e.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      (async function () {
        try {
          var fd = new FormData(form);
          var assetType = String(fd.get('asset_type') || 'other');
          var meta = {};
          ['brand', 'model', 'year', 'mileage', 'color', 'plate', 'gearbox', 'fuel', 'area_sqm', 'location', 'usage_type', 'deed_status', 'registry_no', 'dimensions', 'custom_type_label'].forEach(function (k) {
            var v = fd.get('meta_' + k);
            if (v !== null && String(v).trim() !== '') meta[k] = String(v).trim();
          });
          var cfRows = form.querySelectorAll('.inv-cf-row');
          var cfs = [];
          for (var i = 0; i < cfRows.length; i++) {
            var lk = (cfRows[i].querySelector('[data-cf-k]') || {}).value || '';
            var lv = (cfRows[i].querySelector('[data-cf-v]') || {}).value || '';
            if (lk.trim() || lv.trim()) cfs.push({ label: lk.trim(), value: lv.trim() });
          }
          if (cfs.length) meta.custom_fields = cfs;

          var rawEst = String(fd.get('estimated_value') || '').trim();
          if (rawEst !== '') {
            var estVal = parseAmountInput(rawEst);
            if (!Number.isFinite(estVal) || estVal < 0) throw new Error('ارزش تخمینی فعلی معتبر نیست');
            meta.estimated_value = estVal;
          }
          var rawPrice = String(fd.get('purchase_price') || '').trim();
          var purchasePrice = rawPrice === '' ? null : parseAmountInput(rawPrice);
          if (rawPrice !== '' && !Number.isFinite(purchasePrice)) throw new Error('قیمت خرید معتبر نیست');

          var payload = {
            title: String(fd.get('title') || '').trim(),
            asset_type: assetType,
            purchase_price: purchasePrice,
            purchase_date: toEn(String(fd.get('purchase_date') || '').trim()) || null,
            seller: String(fd.get('seller') || '').trim(),
            note: String(fd.get('note') || '').trim(),
            meta: meta
          };

          var edit = st.modal && st.modal.editAsset;
          if (edit) {
            payload.status = String(fd.get('status') || edit.status);
            var upd = await api('/api/investments/' + encodeURIComponent(edit.id), { method: 'PUT', body: payload });
            upsertAsset(upd.asset);
            st.modal = null;
            notify('تغییرات دارایی ذخیره شد', 'ok');
            renderView();
          } else {
            var contribs = [];
            var pDate = payload.purchase_date || getTodayJalali();
            [1, 2, 3].forEach(function (slot) {
              var inp = document.getElementById('invContrib' + slot);
              var raw = inp ? inp.value.trim() : '';
              if (!raw) return;
              var amt = parseAmountInput(raw);
              if (!Number.isFinite(amt) || amt < 0) throw new Error('مبلغ آورده ' + pName(slot) + ' معتبر نیست');
              if (amt > 0) contribs.push({ partner_slot: slot, amount: amt, txn_date: pDate, note: 'آورده اولیه' });
            });
            if (contribs.length) payload.contributions = contribs;
            var created = await api('/api/investments', { method: 'POST', body: payload });
            upsertAsset(created.asset);
            st.modal = null;
            notify('دارایی با موفقیت ثبت شد', 'ok');
            renderView();
          }
        } catch (err) {
          notify(err.message || 'خطا در ذخیره دارایی', 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      })();
      return;
    }

    // 2. Deposit / Withdrawal
    if (fKind === 'txn') {
      e.preventDefault();
      var a = getActiveAsset();
      if (!a) return;
      var btnT = form.querySelector('button[type="submit"]');
      if (btnT) btnT.disabled = true;
      (async function () {
        try {
          var fd = new FormData(form);
          var amt = parseAmountInput(fd.get('amount'));
          if (!Number.isFinite(amt) || amt <= 0) throw new Error('مبلغ تراکنش باید عدد صحیح مثبت باشد');
          var res = await api('/api/investments/' + encodeURIComponent(a.id) + '/txns', {
            method: 'POST',
            body: {
              partner_slot: Number(fd.get('partner_slot')),
              kind: String(fd.get('kind')),
              amount: amt,
              txn_date: toEn(String(fd.get('txn_date') || '').trim()),
              note: String(fd.get('note') || '').trim()
            }
          });
          upsertAsset(res.asset);
          notify('تراکنش با موفقیت ثبت شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در ثبت تراکنش', 'error');
        } finally {
          if (btnT) btnT.disabled = false;
        }
      })();
      return;
    }

    // 3. Expense
    if (fKind === 'exp') {
      e.preventDefault();
      var aE = getActiveAsset();
      if (!aE) return;
      var btnE = form.querySelector('button[type="submit"]');
      if (btnE) btnE.disabled = true;
      (async function () {
        try {
          var fd = new FormData(form);
          var amt = parseAmountInput(fd.get('amount'));
          if (!Number.isFinite(amt) || amt <= 0) throw new Error('مبلغ هزینه باید عدد صحیح مثبت باشد');
          var res = await api('/api/investments/' + encodeURIComponent(aE.id) + '/expenses', {
            method: 'POST',
            body: {
              category: String(fd.get('category') || '').trim(),
              amount: amt,
              exp_date: toEn(String(fd.get('exp_date') || '').trim()),
              payer: String(fd.get('payer') || 'shared'),
              description: String(fd.get('description') || '').trim()
            }
          });
          upsertAsset(res.asset);
          notify('هزینه با موفقیت ثبت شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در ثبت هزینه', 'error');
        } finally {
          if (btnE) btnE.disabled = false;
        }
      })();
      return;
    }

    // 4. Photos Upload
    if (fKind === 'photo') {
      e.preventDefault();
      var aP = getActiveAsset();
      if (!aP) return;
      var fileInput = document.getElementById('invPhotoInput');
      var files = fileInput && fileInput.files ? Array.prototype.slice.call(fileInput.files) : [];
      if (!files.length) { notify('لطفاً حداقل یک عکس انتخاب کنید', 'error'); return; }
      var caption = (document.getElementById('invPhotoCaption') || {}).value || '';
      var btnP = form.querySelector('button[type="submit"]');
      if (btnP) btnP.disabled = true;
      (async function () {
        try {
          for (var i = 0; i < files.length; i++) {
            var b64 = await preparePhotoBase64(files[i]);
            await api('/api/investments/' + encodeURIComponent(aP.id) + '/photos', {
              method: 'POST',
              body: { dataBase64: b64, caption: caption.trim() }
            });
          }
          var fresh = await api('/api/investments/' + encodeURIComponent(aP.id));
          upsertAsset(fresh.asset);
          notify('عکس با موفقیت آپلود شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در آپلود عکس', 'error');
        } finally {
          if (btnP) btnP.disabled = false;
        }
      })();
      return;
    }

    // 5. Sale Submission (with Confirmation Modal)
    if (fKind === 'sale') {
      e.preventDefault();
      var aS = getActiveAsset();
      if (!aS) return;
      var fdS = new FormData(form);
      var salePrice = parseAmountInput(fdS.get('sale_price'));
      var saleFees = parseAmountInput(fdS.get('sale_fees') || '0');
      var saleDate = toEn(String(fdS.get('sale_date') || '').trim());
      var buyer = String(fdS.get('buyer') || '').trim();
      var saleNote = String(fdS.get('sale_note') || '').trim();
      if (!Number.isFinite(salePrice) || salePrice < 0) { notify('قیمت فروش معتبر نیست', 'error'); return; }
      if (!Number.isFinite(saleFees) || saleFees < 0) { notify('کارمزد فروش معتبر نیست', 'error'); return; }
      var preview = computeSalePreview(salePrice, saleFees, (aS.summary && aS.summary.capitals) || [0, 0, 0], (aS.summary && aS.summary.pool_expenses) || 0);
      st.modal = {
        kind: 'confirm',
        title: 'تایید ثبت قطعی فروش',
        message: 'فروش «' + aS.title + '» به مبلغ ' + fmtInt(salePrice) + ' تومان با سود/زیان خالص ' + fmtSigned(preview.net_profit) + ' تومان ثبت و دارایی قفل شود؟',
        confirmLabel: 'ثبت قطعی فروش',
        danger: false,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(aS.id) + '/sell', {
            method: 'POST',
            body: { sale_price: salePrice, sale_fees: saleFees, sale_date: saleDate, buyer: buyer, sale_note: saleNote }
          });
          upsertAsset(res.asset);
          notify('فروش با موفقیت ثبت و تسویه محاسبه شد', 'ok');
        }
      };
      renderModalOverlay();
    }
  });

  // ---------------------------------------------------------------------------
  // Bootstrap & MutationObserver
  // ---------------------------------------------------------------------------
  // Restore synchronously inside the MutationObserver callback (a microtask
  // before paint). Deferring to requestAnimationFrame let the browser paint the
  // home grid without the entry after every app render, which looked like flicker.
  // If a background render() replaced the open investments view, put it back
  // while the hash still points at it; otherwise a stale st.open hid the entry.
  function scheduleCheck() {
    if (!isAdminSession()) {
      if (st.open || st.loadedOnce || document.querySelector('[data-inv-entry="1"]')) {
        cleanupOnLogout();
      }
      return;
    }
    if (st.open && !document.querySelector('#app .inv-shell')) {
      var h = location.hash || '';
      var auth = isAuthScreen();
      if (!auth && (h === '#investments' || h.indexOf('#investment/') === 0)) {
        renderView();
        return;
      }
      st.open = false;
      st.modal = null;
      st.lightbox = null;
      renderModalOverlay();
      renderLightboxOverlay();
    } else if (!st.open && !isAuthScreen()) {
      var h2 = location.hash || '';
      if (h2 === '#investments' || h2.indexOf('#investment/') === 0) {
        syncFromHash();
        return;
      }
    }
    ensureHomeCard();
  }

  function init() {
    var root = document.body;
    if (root && typeof MutationObserver === 'function') {
      new MutationObserver(scheduleCheck).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    ensureHomeCard();
    syncFromHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose pure math helpers for unit testing / verification
  window.__rasinInvestments = {
    splitProportionalBigInt: splitProportionalBigInt,
    computeSalePreview: computeSalePreview,
    openList: openList,
    openDetail: openDetail,
    cleanupOnLogout: cleanupOnLogout
  };
})();

/* === v82/v94 OWNER-ONLY PERSONAL LEDGER & REDESIGN LOADER === */
(function(){
  window.__rasinIsPrimaryOwner = function(){
    try { return !!(S && S.me && S.me.role === 'admin' && Number(S.me.is_primary) === 1); } catch(e){ return false; }
  };
  window.__rasinOwnerBridge = function(){
    if (!window.__rasinIsPrimaryOwner()) return null;
    return {
      S: S,
      page: page,
      reportMonth: reportMonth,
      search: search,
      filters: filters,
      payFilters: payFilters,
      STATUS: STATUS,
      todayJalali: todayJalali(),
      thisMonth: thisMonth(),
      fmt: fmt,
      kg: kg,
      esc: esc,
      sums: sums,
      projectName: projectName,
      phaseName: phaseName,
      priorityName: priorityName,
      partnerName: partnerName,
      datePlain: datePlain,
      dateHtml: dateHtml,
      jalaliWeekdayName: jalaliWeekdayName,
      monthOfDate: monthOfDate,
      shiftMonth: shiftMonth,
      filteredColumns: filteredColumns,
      go: window.go,
      render: render,
      toast: toast,
      openModal: openModal,
      closeModal: closeModal,
      bindForms: bindForms,
      uiColStatus: window.uiColStatus,
      uiColSearch: window.uiColSearch,
      openColsActionsSheet: window.openColsActionsSheet,
      downloadReportCsv: window.downloadReportCsv,
      copyReport: window.copyReport,
      openMonthlyStatementPrint: window.openMonthlyStatementPrint,
      editColumn: window.editColumn,
      editPayment: window.editPayment
    };
  };
  var loaded = false;
  var loading = false;
  function maybeLoadPersonal(){
    if (loaded || loading || !window.__rasinIsPrimaryOwner()) return;
    loading = true;
    var jsPending = 0;
    var failed = false;
    function assetFailed(el) {
      // Cold-start offline (or a dropped request) must not stick: drop the
      // failed element and reopen the gate so the MutationObserver retries
      // after reconnect instead of waiting for a full page reload. The
      // assets stay uncached (server sends private/no-store and the SW
      // bypasses /__personal/), so this only re-asks the session-gated URL.
      failed = true;
      try { if (el && el.parentNode) el.parentNode.removeChild(el); } catch (e) {}
      loading = false;
    }
    var assets = [
      { type: 'css', href: '/__personal/personal.css?v=' + APP_SHELL_VERSION },
      { type: 'css', href: '/__personal/owner-redesign.css?v=' + APP_SHELL_VERSION },
      { type: 'js', src: '/__personal/personal.js?v=' + APP_SHELL_VERSION },
      { type: 'js', src: '/__personal/owner-redesign.js?v=' + APP_SHELL_VERSION }
    ];
    for (var i = 0; i < assets.length; i++) {
      var a = assets[i];
      if (a.type === 'css') {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = a.href;
        link.setAttribute('data-owner-asset', '1');
        link.onerror = (function (el) { return function () { assetFailed(el); }; })(link);
        document.head.appendChild(link);
      } else {
        jsPending++;
        var sc = document.createElement('script');
        sc.src = a.src;
        sc.defer = true;
        sc.setAttribute('data-owner-asset', '1');
        sc.onerror = (function (el) { return function () { assetFailed(el); }; })(sc);
        sc.onload = function () {
          jsPending--;
          if (jsPending <= 0 && !failed) { loaded = true; loading = false; }
        };
        document.body.appendChild(sc);
      }
    }
    if (!jsPending) { loaded = true; loading = false; }
  }
  var mo = new MutationObserver(function(){
    if (window.__rasinIsPrimaryOwner()) maybeLoadPersonal();
    else {
      if (window.__rasinPersonal && window.__rasinPersonal.cleanup) window.__rasinPersonal.cleanup();
      if (window.__rasinOwnerUI && window.__rasinOwnerUI.cleanup) window.__rasinOwnerUI.cleanup();
    }
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  setTimeout(maybeLoadPersonal, 150);
})();
