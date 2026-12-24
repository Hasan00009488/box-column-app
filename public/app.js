window.__booted=true;
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&'+'amp;','<':'&'+'lt;','>':'&'+'gt;','"':'&'+'quot;',"'":'&#39;'}[c]));
// برای متن داخل رشته جاوااسکریپتِ داخل ویژگی HTML (مثل onclick): اول برای جاوااسکریپت فرار می‌دهیم، بعد برای ویژگی؛ esc به‌تنهایی آپاستروف را &#39; می‌کند که مرورگر قبل از اجرای کد برمی‌گرداند و رشته را می‌شکند.
const escJs=s=>String(s??'').replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/&/g,'&'+'amp;').replace(/"/g,'&'+'quot;').replace(/</g,'&'+'lt;');
const fmt=n=>Number(n||0).toLocaleString('fa-IR');
const kg=g=>(g/1000).toLocaleString('fa-IR',{maximumFractionDigits:3});
const faDigits=s=>String(s??'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const num=s=>Number(faDigits(s).replace(/[,٬\s]/g,'').replace('٫','.'));
let S=null, page='home', reportMonth='', calMonth='', search='', filters={}, offlineMode=false;
// Offline support: the last successfully loaded state is kept on this phone
// so the app still opens when the server is unreachable, and new columns
// recorded offline wait in a queue that is sent automatically (with the
// same idempotency key, so a retry can never create a duplicate) as soon
// as the connection works again. First login on a phone still needs
// internet. Cached state is cleared on logout and when the server says
// the session is no longer valid.
const OFFLINE_STATE_KEY='boxOfflineState', OFFLINE_QUEUE_KEY='boxOfflineQueue', OFFLINE_FAILED_KEY='boxOfflineFailed';
const readJSON=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??f;}catch{return f;}};
const offlineQueue=()=>readJSON(OFFLINE_QUEUE_KEY,[]);
const saveOfflineQueue=q=>{try{localStorage.setItem(OFFLINE_QUEUE_KEY,JSON.stringify(q));}catch{}};
function cacheState(d){try{localStorage.setItem(OFFLINE_STATE_KEY,JSON.stringify({savedAt:Date.now(),state:d}));}catch{}}
function cachedState(){const c=readJSON(OFFLINE_STATE_KEY,null);return c?.state?.me?c:null;}
function clearCachedState(){try{localStorage.removeItem(OFFLINE_STATE_KEY);}catch{}}
function queueColumn(payload){
  const q=offlineQueue();
  q.push({key:crypto.randomUUID(),type:'column.create',payload,owner:S.me.email,queuedAt:Date.now()});
  saveOfflineQueue(q);
}
let syncing=false;
async function syncQueue(){
  if(syncing||!S)return;
  let q=offlineQueue().filter(i=>i.owner===S.me.email);
  if(!q.length)return;
  syncing=true;
  let sent=0;
  for(const item of [...q]){
    let r;
    try{ r=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':item.key,'x-box-app':'1'},body:JSON.stringify({type:item.type,payload:item.payload})},30000); }
    catch{ break; } // still unreachable: keep the rest queued
    let d; try{d=await r.json();}catch{ break; }
    q=q.filter(i=>i.key!==item.key);
    saveOfflineQueue([...offlineQueue().filter(i=>i.owner!==S.me.email),...q]);
    if(r.ok){ sent++; }
    else{
      const failed=readJSON(OFFLINE_FAILED_KEY,[]);
      failed.push({...item,error:d.error||'خطا',failedAt:Date.now()});
      try{localStorage.setItem(OFFLINE_FAILED_KEY,JSON.stringify(failed));}catch{}
      toast(`ستون ${item.payload.code||''} ارسال نشد: ${d.error||'خطا'}`,'error');
    }
  }
  syncing=false;
  if(sent){ toast(`${fmt(sent)} ستون آفلاین ارسال شد`,'success'); await load(); }
}
const todayJalali=()=>new Intl.DateTimeFormat('fa-IR-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\//g,'-');
const thisMonth=()=>todayJalali().slice(0,7);
const partnerName=slot=>{const u=S.users.find(x=>x.partner_slot===slot);return u?.display_name||('شریک '+slot);};
const projectName=id=>S.projects.find(p=>p.id===id)?.name||'—';
const phaseName=id=>S.phases.find(p=>p.id===id)?.name||'بدون فاز';
const priorityName=id=>S.priorities.find(p=>p.id===id)?.name||'بدون اولویت';
const canEdit=()=>['admin','editor'].includes(S.me.role);
const isAdmin=()=>S.me.role==='admin';
let toastTimer=null;
function toast(msg,type='info'){const t=$('#toast');t.textContent=msg;t.className=type==='success'?'toast-success':type==='error'?'toast-error':'toast-info';t.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.style.display='none',type==='error'?5000:3500);}
const STATUS={assembled:'مونتاژ شد',delivered:'تحویل شد',approved:'شرکت تأیید کرد'};
const statusBadge=st=>`<span class="badge badge-${esc(st)}">${esc(STATUS[st]||st)}</span>`;
const emptyState=msg=>`<div class="card empty-state">${esc(msg)}</div>`;
async function fetchTimeout(url,opts={},ms=20000){
  const ctl=new AbortController();
  const timer=setTimeout(()=>ctl.abort(),ms);
  try{ return await fetch(url,{...opts,signal:ctl.signal}); }
  catch(e){
    if(e.name==='AbortError') throw new Error('اینترنت خیلی کند است؛ دوباره تلاش کن.');
    throw new Error('ارتباط با سرور برقرار نشد؛ اینترنت را چک کن و دوباره تلاش کن.');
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
    bar.style.cssText='position:fixed;left:0;right:0;bottom:0;height:6px;z-index:99999;pointer-events:none;background:rgba(255,122,26,0.16);overflow:hidden;display:none;';
    fill=document.createElement('div');
    fill.id='loginProgressFill';
    fill.style.cssText='position:absolute;top:0;bottom:0;inset-inline-start:0;width:0%;background:#ff7a1a;transition:width 0.22s ease-out;';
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
      },180);
    },
    async complete(){
      clear();
      ensure();
      pct=100;
      bar.style.display='block';
      fill.style.transition='width 0.2s ease-out';
      fill.style.width='100%';
      await new Promise(r=>setTimeout(r,250));
    },
    reset(){
      clear();
      pct=0;
      if(bar) bar.style.display='none';
      if(fill){
        fill.style.transition='none';
        fill.style.width='0%';
      }
    }
  };
})();
function authScreen(setup,adminEmail=''){
  loginProgress.reset();
  $('#bottomNav').innerHTML='';
  $('#app').innerHTML=header(setup?'ساخت حساب مدیر':'ورود به اپ','رصین سازه')+`<main>
    <form class="card auth-card" id="authForm">
      <h2>${setup?'حسن، رمز مدیر را انتخاب کن':'خوش آمدی'}</h2>
      ${setup?`<p>این صفحه فقط همین یک بار برای ساخت حساب مدیر اصلی است. ایمیل خودت را وارد کن و یک رمز تازه برای همین اپ انتخاب کن.</p>
      <p class="muted">رمز را برای هیچ‌کس، حتی لوتوس، نفرست و جایی امن یادداشت کن.</p>`:''}
      <label for="loginEmail">ایمیل یا نام کاربری</label>
      <input id="loginEmail" name="email" dir="ltr" type="text" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${esc(adminEmail)}">
      <label for="loginPassword">${setup?'رمز تازه اپ':'رمز'}</label>
      <input id="loginPassword" name="password" type="password" dir="ltr" autocomplete="${setup?'new-password':'current-password'}" minlength="10" required>
      ${setup?`<label for="loginPassword2">تکرار رمز تازه</label><input id="loginPassword2" name="password2" type="password" dir="ltr" autocomplete="new-password" minlength="10" required>
      <p class="muted">دست‌کم ۱۰ نویسه باشد.</p>`:''}
      <p id="authError" class="text-danger" role="alert"></p>
      <button class="primary btn-block-58">${setup?'ساخت حساب و ورود':'ورود'}</button>
    </form></main>`;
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
      page='home'; await load();
      loginProgress.reset();
    }catch(err){ loginProgress.reset(); $('#authError').textContent=err.message; btn.disabled=false; }
  };
}
function changePasswordScreen(){
  $('#bottomNav').innerHTML='';
  $('#app').innerHTML=header('تغییر رمز موقت')+`<main>
    <form class="card auth-card" id="changePasswordForm">
      <p>برای ادامه، رمز موقتی را که مدیر داده به یک رمز تازه و شخصی عوض کن.</p>
      <label for="cpCurrent">رمز موقت فعلی</label><input id="cpCurrent" name="currentPassword" type="password" dir="ltr" autocomplete="current-password" required>
      <label for="cpNew">رمز تازه</label><input id="cpNew" name="newPassword" type="password" dir="ltr" autocomplete="new-password" minlength="10" required>
      <label for="cpNew2">تکرار رمز تازه</label><input id="cpNew2" name="newPassword2" type="password" dir="ltr" autocomplete="new-password" minlength="10" required>
      <p id="authError" class="text-danger" role="alert"></p>
      <button class="primary btn-block-58">ذخیره رمز تازه</button>
      <button type="button" class="btn-block-mt" onclick="logout()">خروج</button>
    </form></main>`;
  $('#changePasswordForm').onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.target).entries());
    const btn=e.target.querySelector('button.primary'); btn.disabled=true;
    try{
      if(data.newPassword!==data.newPassword2) throw new Error('رمز تازه و تکرارش یکی نیست');
      await authPost('/api/auth/change-password',{currentPassword:data.currentPassword,newPassword:data.newPassword});
      toast('رمز عوض شد','success'); page='home'; await load();
    }catch(err){ $('#authError').textContent=err.message; btn.disabled=false; }
  };
}
window.logout=async()=>{
  try{ await authPost('/api/auth/logout',{}); }catch{}
  clearCachedState();
  S=null; page='home'; await load();
};
function loadErrorScreen(msg){
  $('#bottomNav').innerHTML='';
  $('#app').innerHTML=`<main><div class="card center-card"><h2>اتصال برقرار نشد</h2><p>${esc(msg)}</p><p class="muted">اطلاعاتت سر جاش است؛ فقط اینترنت به سرور نرسید.</p><button class="primary btn-block-56" onclick="load()">دوباره تلاش کن</button></div></main>`;
}
async function load(attempt=0){
  let r;
  try{ r=await fetchTimeout('/api/state',{cache:'no-store'},20000); }
  catch(e){
    if(attempt<1){ await new Promise(res=>setTimeout(res,2000)); return load(attempt+1); }
    const c=cachedState();
    if(c){ S=c.state; offlineMode=true; reportMonth=reportMonth||thisMonth(); calMonth=calMonth||thisMonth(); render(); return; }
    loadErrorScreen(e.message); return;
  }
  let d; try{d=await r.json();}catch{
    if(attempt<1){ await new Promise(res=>setTimeout(res,2000)); return load(attempt+1); }
    const c=cachedState();
    if(c){ S=c.state; offlineMode=true; reportMonth=reportMonth||thisMonth(); calMonth=calMonth||thisMonth(); render(); return; }
    loadErrorScreen('پاسخ سرور کامل نرسید.'); return;
  }
  if(!r.ok){
    if(d.code==='PASSWORD_CHANGE_REQUIRED'){changePasswordScreen();return;}
    if(r.status===401){
      clearCachedState();
      if(d.setupRequired!==undefined){ authScreen(!!d.setupRequired,d.adminEmail||''); return; }
      let st={setupRequired:false};
      try{ st=await (await fetchTimeout('/api/auth/status',{cache:'no-store'},15000)).json(); }catch{}
      if(st.me?.must_change_password){changePasswordScreen();return;}
      authScreen(!!st.setupRequired,st.adminEmail||'');
      return;
    }
    $('#app').innerHTML=`<main><div class="card"><h2>دسترسی ممکن نیست</h2><p>${esc(d.error||'خطا')}</p><button class="primary btn-block-52" onclick="load()">دوباره تلاش کن</button></div></main>`;return;
  }
  S=d; offlineMode=false; cacheState(d); reportMonth=reportMonth||thisMonth(); calMonth=calMonth||thisMonth(); render();
  syncQueue();
}
const SUCCESS_MESSAGES={'column.create':'ستون ثبت شد','column.update':'ویرایش ستون ذخیره شد','column.status':'وضعیت ستون عوض شد','column.delete':'ستون حذف شد','project.create':'پروژه ساخته شد','project.update':'پروژه ذخیره شد','phase.create':'فاز اضافه شد','phase.delete':'فاز حذف شد','priority.create':'اولویت اضافه شد','priority.bulk':'اولویت‌ها ساخته شدند','priority.delete':'اولویت حذف شد','expense.create':'هزینه ثبت شد','expense.delete':'هزینه حذف شد','attendance.upsert':'حضور ثبت شد','attendance.delete':'ثبت حضور حذف شد','note.create':'یادداشت ثبت شد','note.delete':'یادداشت حذف شد','invoice.create':'صورت‌وضعیت ساخته شد','invoice.status':'وضعیت صورت‌وضعیت عوض شد','invoice.delete':'صورت‌وضعیت حذف شد','payment.create':'دریافتی شرکت ثبت شد','payment.delete':'دریافتی حذف شد','payout.delete':'پرداخت حذف شد','user.create':'شخص اضافه شد و رمز موقت ساخته شد','user.update':'دسترسی ذخیره شد','user.resetPassword':'رمز موقت تازه ساخته شد','backup.create':'پشتیبان ساخته شد','backup.restore':'پشتیبان بازیابی شد'};
function successMessage(type,payload={}){if(type==='payout.create')return payload.kind==='advance'?'مساعده ثبت شد':'پرداخت سهم ثبت شد';return SUCCESS_MESSAGES[type]||'ثبت شد';}
let actionBusy=false;
async function action(type,payload={}){
  if(actionBusy){toast('درخواست قبلی هنوز در حال انجام است','error');return;}
  if(type==='column.create'){
    const code=String(payload.code||'').trim().toLowerCase();
    const dup=S.columns.some(c=>c.project_id===payload.project_id&&String(c.code).trim().toLowerCase()===code)
      ||offlineQueue().some(i=>i.payload.project_id===payload.project_id&&String(i.payload.code||'').trim().toLowerCase()===code);
    if(dup){toast('این کد قبلاً در همین پروژه ثبت شده است','error');throw new Error('duplicate code');}
  }
  if(offlineMode){
    if(type==='column.create'){
      queueColumn(payload);
      toast('آفلاینی؛ ستون روی گوشی ذخیره شد و وقتی اینترنت وصل شد خودش ارسال می‌شود');
      render();
      return {queued:true};
    }
    toast('این کار اینترنت می‌خواهد؛ وقتی اینترنت وصل شد دوباره تلاش کن','error');
    throw new Error('offline');
  }
  actionBusy=true;
  let r;
  const key=crypto.randomUUID();
  try{ r=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key,'x-box-app':'1'},body:JSON.stringify({type,payload})},30000); }
  catch(e){
    actionBusy=false;
    if(type==='column.create'){
      // Same idempotency key is kept in the queue: if the request actually
      // reached the server before the connection dropped, the retry is
      // recognised and no duplicate column is created.
      const q=offlineQueue();
      q.push({key,type,payload,owner:S.me.email,queuedAt:Date.now()});
      saveOfflineQueue(q);
      offlineMode=true;
      toast('اینترنت نرسید؛ ستون روی گوشی ذخیره شد و وقتی اینترنت وصل شد خودش ارسال می‌شود');
      render();
      return {queued:true};
    }
    toast(e.message,'error'); throw e;
  }
  let d; try{d=await r.json();}catch{actionBusy=false;toast('پاسخ سرور کامل نرسید؛ صفحه را تازه کن و چک کن ثبت شده یا نه.','error');throw new Error('bad response');}
  if(!r.ok){actionBusy=false;toast(d.error||'خطا رخ داد','error');if(r.status===401||d.code==='PASSWORD_CHANGE_REQUIRED')await load();throw new Error(d.error);}
  toast(successMessage(type,payload),'success'); await load(); actionBusy=false; return d.result;
}
function splitShares(total){const sign=total<0?-1:1,a=Math.abs(total),b=Math.floor(a/3),r=a%3;return[0,1,2].map(i=>sign*(b+(i<r?1:0)));}
function sums(cols){return{count:cols.length,grams:cols.reduce((s,c)=>s+c.weight_grams,0),amount:cols.reduce((s,c)=>s+c.amount,0)};}
function nav(){
  const items=[['home','خانه'],['register','ثبت'],['columns','ستون‌ها'],['report','گزارش'],['payments','دریافتی‌ها']];
  $('#bottomNav').innerHTML=items.map(([id,label])=>`<button class="${page===id?'active':''}" ${page===id?'aria-current="page"':''} onclick="go('${id}')">${label}</button>`).join('');
}
window.go=p=>{page=p;render();window.scrollTo(0,0);};
function header(title,sub=''){return `<header><h1>${esc(title)}</h1>${sub?`<p>${esc(sub)}</p>`:''}</header>`;}
function offlineBanner(){
  const pending=S?offlineQueue().filter(i=>i.owner===S.me.email).length:0;
  if(!offlineMode&&!pending)return '';
  const parts=[];
  if(offlineMode)parts.push('آفلاینی؛ اطلاعات آخرین ورودت را می‌بینی و ثبت ستون روی گوشی ذخیره می‌شود.');
  if(pending)parts.push(`${fmt(pending)} ستون در صف ارسال است؛ اینترنت وصل شود خودش ارسال می‌شود.`);
  return `<main style="padding-bottom:0"><div class="card bg-warn"><b>⚠️ ${parts.join(' ')}</b><button class="btn-block-mt-48" onclick="load()">دوباره تلاش کن</button></div></main>`;
}
function render(){
  nav();
  const pages={home:homePage,register:registerPage,columns:columnsPage,projects:projectsPage,report:reportPage,calendar:calendarPage,expenses:expensesPage,attendance:attendancePage,invoices:invoicesPage,payments:paymentsPage,notes:notesPage,compare:comparePage,settings:settingsPage};
  $('#app').innerHTML=offlineBanner()+(pages[page]||homePage)();
  bindForms();
}
window.addEventListener('online',()=>{ if(offlineMode||offlineQueue().length) load(); });
function homePage(){
  const today=todayJalali(), tm=thisMonth();
  const d=sums(S.columns.filter(c=>c.work_date===today)), m=sums(S.columns.filter(c=>c.work_month===tm));
  const cards=[['register','ثبت ستون'],['columns','ستون‌ها'],['projects','پروژه، فاز و اولویت'],['invoices','صورت‌وضعیت ماهانه'],['report','گزارش ماهانه'],['calendar','تقویم'],['notes','یادداشت روزانه'],['expenses','هزینه‌ها'],['attendance','حضور و غیاب'],['payments','دریافتی‌ها و مساعده'],['compare','مقایسه پروژه‌ها']];
  if(isAdmin())cards.push(['settings','تنظیمات، دسترسی و پشتیبان']);
  const totalAmount=S.summary.totalAmount, received=S.payments.reduce((sum,p)=>sum+p.amount,0), recent=S.columns.slice(0,5);
  return header('رصین سازه','مونتاژ باکس ستون')+`<main>
    <div class="card row"><div>وارد شده با <b>${esc(S.me.display_name||S.me.email)}</b><br><span class="muted" dir="ltr">${esc(S.me.email)}</span></div><button class="fixed" onclick="logout()">خروج</button></div>
    <div class="grid">
      <div class="card"><div class="muted">امروز</div><div class="big">${fmt(d.count)} ستون</div><div>${kg(d.grams)} کیلو • ${fmt(d.amount)} تومان</div></div>
      <div class="card"><div class="muted">این ماه</div><div class="big">${fmt(m.count)} ستون</div><div>${kg(m.grams)} کیلو • ${fmt(m.amount)} تومان</div></div>
    </div>
    <div class="card dark-card"><h3>داشبورد</h3>
      <div class="dash-row"><span>جمع کل کار</span><b>${fmt(totalAmount)} تومان</b></div>
      <div class="dash-row"><span class="muted">${fmt(S.columns.length)} ستون • ${kg(S.summary.totalGrams)} کیلو</span><span></span></div>
      <div class="dash-row"><span>دریافتی شرکت</span><b>${fmt(received)} تومان</b></div>
      <h4 style="margin:14px 0 6px">سهم هر شریک از کل کار</h4>
      ${S.summary.shares.map((v,i)=>`<div class="dash-row"><span>${esc(partnerName(i+1))}</span><b>${fmt(v)} تومان</b></div>`).join('')}
    </div>
    <div class="card"><div class="row"><h3 style="margin:0">۵ ستون آخر</h3><button class="fixed" onclick="go('columns')">مشاهده همه</button></div>
      ${recent.length?recent.map(c=>`<div class="recent-row"><div><span class="code">${esc(c.code)}</span> ${statusBadge(c.status)}<br><span class="muted">${esc(projectName(c.project_id))} • ${esc(c.work_date)} • ${kg(c.weight_grams)} کیلو</span></div><b>${fmt(c.amount)} تومان</b></div>`).join(''):'<p class="muted">هنوز ستونی ثبت نشده است.</p>'}
    </div>
    ${canEdit()?`<button class="primary btn-register" onclick="go('register')">ثبت ستون جدید</button>`:''}
    <div class="grid">${cards.map(([id,label])=>`<button class="menu-card" onclick="go('${id}')">${label}</button>`).join('')}</div>
  </main>`;
}
function options(list,value='',label=x=>x.name){return list.map(x=>`<option value="${x.id}" ${x.id===value?'selected':''}>${esc(label(x))}</option>`).join('');}
function registerPage(edit=null){
  const last=JSON.parse(localStorage.getItem('lastColumn')||'{}');
  const pid=edit?.project_id||last.project_id||S.projects[0]?.id||'';
  const phases=S.phases.filter(p=>p.project_id===pid);
  const phid=edit?.phase_id||last.phase_id||'';
  const prios=S.priorities.filter(p=>p.phase_id===phid);
  return header('ثبت ستون')+`<main><form class="card" data-action="${edit?'column.update':'column.create'}" id="columnForm">
    ${edit?`<input type="hidden" name="id" value="${edit.id}">`:''}
    <label for="colProject">پروژه</label><select name="project_id" id="colProject">${options(S.projects,pid)}</select>
    <label for="colPhase">فاز</label><select name="phase_id" id="colPhase"><option value="">بدون فاز</option>${options(phases,phid)}</select>
    <label for="colPriority">اولویت</label><select name="priority_id" id="colPriority"><option value="">بدون اولویت</option>${options(prios,edit?.priority_id||last.priority_id||'')}</select>
    <label for="colCode">کد ستون</label><input id="colCode" name="code" dir="ltr" required value="${esc(edit?.code||'')}" autocomplete="off">
    <label for="colWeight">وزن (کیلوگرم)</label><input id="colWeight" name="weight_kg" inputmode="decimal" required value="${edit?edit.weight_grams/1000:''}">
    <label for="colDate">تاریخ شمسی</label><input id="colDate" name="work_date" dir="ltr" required value="${edit?.work_date||last.work_date||todayJalali()}" placeholder="1405-09-27">
    <label for="colStatus">وضعیت</label><select id="colStatus" name="status">
      ${[['assembled','مونتاژ شد'],['delivered','تحویل شد'],['approved','شرکت تأیید کرد']].map(([v,l])=>`<option value="${v}" ${edit?.status===v?'selected':''}>${l}</option>`).join('')}
    </select>
    <div class="card bg-warn"><span class="muted">مبلغ تقریبی: </span><b id="liveAmount">—</b></div>
    <button class="primary btn-block">${edit?'ذخیره ویرایش':'ثبت ستون'}</button>
  </form></main>`;
}
window.editColumn=id=>{const c=S.columns.find(x=>x.id===id);$('#app').innerHTML=registerPage(c);bindForms();};
function columnsPage(){
  let cols=S.columns.filter(c=>(!search||c.code.toUpperCase().includes(search.toUpperCase()))&&(!filters.project||c.project_id===filters.project)&&(!filters.phase||c.phase_id===filters.phase)&&(!filters.priority||c.priority_id===filters.priority)&&(!filters.month||c.work_month===filters.month)&&(!filters.status||c.status===filters.status));
  const status=STATUS;
  return header('ستون‌ها')+`<main>
  <div class="card no-print"><label for="colSearch">جستجوی کد</label><input id="colSearch" value="${esc(search)}" oninput="search=this.value;render()" placeholder="بخشی از کد">
  <div class="row"><select aria-label="فیلتر پروژه" onchange="filters.project=this.value;render()"><option value="">همه پروژه‌ها</option>${options(S.projects,filters.project||'')}</select>
  <select aria-label="فیلتر وضعیت" onchange="filters.status=this.value;render()"><option value="">همه وضعیت‌ها</option>${Object.entries(status).map(([v,l])=>`<option value="${v}" ${filters.status===v?'selected':''}>${l}</option>`).join('')}</select>
  <input aria-label="فیلتر ماه" dir="ltr" placeholder="ماه 1405-09" value="${esc(filters.month||'')}" onchange="filters.month=this.value;render()"></div>
  <div class="row"><button onclick="downloadCsv()">دانلود Excel/CSV ستون‌ها</button>${canEdit()?`<button onclick="triggerImportFile()">📥 ورود از فایل</button>`:''}</div></div>
  ${cols.map(c=>`<div class="card"><div class="row"><div><span class="code">${esc(c.code)}</span> ${statusBadge(c.status)}</div><b>${fmt(c.amount)} تومان</b></div>
    <p>${esc(projectName(c.project_id))} • ${esc(phaseName(c.phase_id))} • ${esc(priorityName(c.priority_id))}<br>${kg(c.weight_grams)} کیلو • ${esc(c.work_date)} • هر کیلو ${fmt(c.price_per_kg)} تومان</p>
    ${canEdit()?`<div class="row no-print"><button onclick="editColumn('${c.id}')">ویرایش</button>
    <select aria-label="وضعیت ستون" onchange="action('column.status',{id:'${c.id}',status:this.value})">${Object.entries(status).map(([v,l])=>`<option value="${v}" ${c.status===v?'selected':''}>${l}</option>`).join('')}</select>
    ${isAdmin()?`<button class="danger fixed" onclick="confirmAction('column.delete','${c.id}','این ستون حذف شود؟')">حذف</button>`:''}</div>`:''}
  </div>`).join('')||`<div class="card empty-state">با این فیلترها ستونی پیدا نشد.<br><button style="margin-top:12px" onclick="clearColumnFilters()">پاک کردن فیلترها</button></div>`}</main>`;
}
window.clearColumnFilters=()=>{search='';filters={};render();};
window.confirmAction=(type,id,msg)=>{if(confirm(msg))action(type,{id});};
function progress(done,total){if(!total)return'';const p=Math.min(100,Math.round(done/total*100));return `<div class="progress"><i style="width:${p}%"></i></div><small>${fmt(done)} از ${fmt(total)} • باقی ${fmt(Math.max(0,total-done))} • ${fmt(p)}٪</small>`;}
function projectsPage(){
  return header('پروژه‌ها')+`<main>
  ${isAdmin()?`<form class="card" data-action="project.create"><h3>پروژه جدید</h3><input name="name" placeholder="نام پروژه" required><input name="price" inputmode="numeric" placeholder="قیمت هر کیلو (تومان)" required><button class="primary">افزودن پروژه</button></form>`:''}
  ${S.projects.map(p=>{
    const pcols=S.columns.filter(c=>c.project_id===p.id), s=sums(pcols);
    return `<div class="card"><h2>${esc(p.name)}</h2><p>هر کیلو ${fmt(p.price_per_kg)} تومان • ${fmt(s.count)} ستون • ${kg(s.grams)} کیلو • ${fmt(s.amount)} تومان</p>
    ${isAdmin()?`<form data-action="project.update" class="row"><input type="hidden" name="id" value="${p.id}"><input name="name" value="${esc(p.name)}"><input name="price" value="${p.price_per_kg}"><button class="fixed">ذخیره</button></form>
    <form data-action="phase.create" class="row"><input type="hidden" name="project_id" value="${p.id}"><input name="name" placeholder="نام فاز جدید" required><input name="expected_count" inputmode="numeric" placeholder="تعداد کل اختیاری"><button class="fixed">افزودن فاز</button></form>`:''}
    ${S.phases.filter(ph=>ph.project_id===p.id).map(ph=>{
      const phcols=pcols.filter(c=>c.phase_id===ph.id);
      return `<div class="card bg-soft"><h3>${esc(ph.name)}</h3>${progress(phcols.length,ph.expected_count)}
      ${isAdmin()?`<div class="row"><form data-action="priority.create" class="row"><input type="hidden" name="phase_id" value="${ph.id}"><input name="name" placeholder="نام اولویت" required><input name="expected_count" placeholder="تعداد کل اختیاری"><button class="fixed">افزودن اولویت</button></form></div>
      <form data-action="priority.bulk" class="row"><input type="hidden" name="phase_id" value="${ph.id}"><input name="start" value="1"><input name="count" placeholder="چند اولویت؟"><input name="expected_count" placeholder="ستون هر اولویت"><button class="fixed">ساخت سریع</button></form>
      <button class="danger" onclick="confirmAction('phase.delete','${ph.id}','این فاز حذف شود؟')">حذف فاز</button>`:''}
      ${S.priorities.filter(pr=>pr.phase_id===ph.id).map(pr=>{const c=phcols.filter(x=>x.priority_id===pr.id);return `<div style="border-top:1px solid #eee;padding:10px 0"><b>${esc(pr.name)}</b> — ${fmt(c.length)} ستون ${progress(c.length,pr.expected_count)}
        ${isAdmin()?`<button class="danger" onclick="confirmAction('priority.delete','${pr.id}','این اولویت حذف شود؟')">حذف</button>`:''}</div>`;}).join('')||'<p class="muted">هنوز اولویتی ساخته نشده.</p>'}
      </div>`;
    }).join('')}
    </div>`;
  }).join('')||emptyState('هنوز پروژه‌ای ساخته نشده است.')}</main>`;
}
function monthNav(month,setter){return `<div class="row no-print"><button onclick="${setter}(-1)">ماه قبل</button><input aria-label="ماه" dir="ltr" value="${month}" onchange="reportMonth=calMonth=this.value;render()"><button onclick="${setter}(1)">ماه بعد</button></div>`;}
window.shiftReport=d=>{reportMonth=shiftMonth(reportMonth,d);render();};
window.shiftCal=d=>{calMonth=shiftMonth(calMonth,d);render();};
function shiftMonth(ym,d){let[y,m]=ym.split('-').map(Number);m+=d;if(m<1){m=12;y--;}if(m>12){m=1;y++;}return y+'-'+String(m).padStart(2,'0');}
function reportPage(){
  const cols=S.columns.filter(c=>c.work_month===reportMonth), s=sums(cols), shares=splitShares(s.amount);
  const ex=S.expenses.filter(e=>e.exp_month===reportMonth);
  const months=Array.from({length:6},(_,i)=>shiftMonth(reportMonth,i-5));
  const max=Math.max(1,...months.map(m=>sums(S.columns.filter(c=>c.work_month===m)).amount));
  return header('گزارش ماهانه')+`<main><div class="card">${monthNav(reportMonth,'shiftReport')}
  <h2>گزارش ${esc(reportMonth)}</h2><div class="big">${fmt(s.amount)} تومان</div>
  <p>${fmt(s.count)} ستون • ${kg(s.grams)} کیلو</p>
  ${shares.map((v,i)=>`<p>${esc(partnerName(i+1))}: <b>${fmt(v)} تومان</b></p>`).join('')}
  <p>هزینه‌های ماه: ${fmt(ex.reduce((a,e)=>a+e.amount,0))} تومان <span class="muted">(بدون اثر بر سهم)</span></p>
  ${[1,2,3].map(slot=>{const a=S.attendance.filter(x=>x.att_month===reportMonth&&x.partner_slot===slot);return `<p>${esc(partnerName(slot))}: غیبت ${fmt(a.filter(x=>x.status==='absent').length)}، نیم‌روز ${fmt(a.filter(x=>x.status==='half').length)}</p>`;}).join('')}
  <h3>شش ماه اخیر</h3>${months.map(m=>{const v=sums(S.columns.filter(c=>c.work_month===m));return `<p>${m} — ${fmt(v.amount)} تومان</p><div class="progress"><i style="width:${v.amount/max*100}%"></i></div>`;}).join('')}
  <div class="row no-print"><button onclick="downloadCsv()">Excel/CSV</button><button onclick="window.print()">چاپ / PDF</button><button onclick="copyReport()">متن آماده ارسال</button></div>
  </div></main>`;
}
window.dayDetail=d=>{const c=S.columns.filter(x=>x.work_date===d);const ex=S.expenses.filter(x=>x.exp_date===d);const at=S.attendance.filter(x=>x.att_date===d&&x.status!=='present');const nt=S.notes.filter(x=>x.note_date===d);
alert(d+'\n'+c.length+' ستون، '+(sums(c).grams/1000)+' کیلو\nهزینه: '+ex.reduce((a,e)=>a+e.amount,0)+' تومان\nغیبت/نیم‌روز: '+at.length+'\nیادداشت: '+(nt.map(n=>n.body).join(' | ')||'—'));};
window.copyReport=()=>{const s=sums(S.columns.filter(c=>c.work_month===reportMonth));navigator.clipboard?.writeText(`گزارش ${reportMonth}\n${s.count} ستون، ${s.grams/1000} کیلو، ${s.amount.toLocaleString()} تومان`);toast('متن گزارش کپی شد','success');};
window.downloadCsv=()=>{
  try{
    const rows=[['code','project','phase','priority','weight_kg','price','amount','date','status'],...S.columns.map(c=>[c.code,projectName(c.project_id),phaseName(c.phase_id),priorityName(c.priority_id),c.weight_grams/1000,c.price_per_kg,c.amount,c.work_date,c.status])];
    const csv='\uFEFF'+rows.map(r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download='columns.csv';
    a.style.display='none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(url),1500);
    toast('فایل اکسل/CSV آماده دانلود شد','success');
  }catch(e){
    toast('دانلود فایل ناموفق بود: '+(e?.message||'خطای نامشخص'),'error');
  }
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
async function parseXlsxBuffer(buf){
  const entries=await extractZipEntries(buf,name=>name==='xl/sharedStrings.xml'||/^xl\/worksheets\/sheet\d+\.xml$/i.test(name));
  const sheetName=entries['xl/worksheets/sheet1.xml']?'xl/worksheets/sheet1.xml':Object.keys(entries).filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/i.test(k)).sort()[0];
  if(!sheetName) throw new Error('برگه (Sheet) معتبری در فایل اکسل پیدا نشد');
  const parser=new DOMParser();
  const shared=[];
  if(entries['xl/sharedStrings.xml']){
    const ssDoc=parser.parseFromString(entries['xl/sharedStrings.xml'],'application/xml');
    ssDoc.querySelectorAll('si').forEach(si=>{
      const parts=Array.from(si.querySelectorAll('t')).map(t=>t.textContent||'');
      shared.push(parts.join(''));
    });
  }
  const shDoc=parser.parseFromString(entries[sheetName],'application/xml');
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
function normImportKey(s){
  return String(s??'').trim().toLowerCase().replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').replace(/[\s_\-\u200c()（）]/g,'');
}
function mapImportHeader(h){
  const k=normImportKey(h);
  if(['code','کد','کدستون','ستون','شمارهستون','column','columncode','شناسه'].includes(k)) return 'code';
  if(['project','projectname','projectid','پروژه','نامپروژه'].includes(k)) return 'project';
  if(['phase','phasename','phaseid','فاز','نامفاز'].includes(k)) return 'phase';
  if(['priority','priorityname','priorityid','اولویت','ناماولویت'].includes(k)) return 'priority';
  if(['weightkg','weight','kg','وزن','وزنکیلو','وزنکیلوگرم','کیلو','کیلوگرم'].includes(k)) return 'weight_kg';
  if(['date','workdate','تاریخ','تاریخشمسی','تاریخکار'].includes(k)) return 'work_date';
  if(['status','وضعیت'].includes(k)) return 'status';
  return null;
}
function mapImportStatus(v){
  const k=normImportKey(v);
  if(!k) return 'assembled';
  if(k==='assembled'||k.includes('مونتاژ')) return 'assembled';
  if(k==='delivered'||k.includes('تحویل')) return 'delivered';
  if(k==='approved'||k.includes('تأیید')||k.includes('تایید')) return 'approved';
  return 'assembled';
}
function normalizeImportDate(v){
  const s=faDigits(String(v??'').trim()).replace(/\//g,'-');
  const m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if(m) return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  return todayJalali();
}
async function handleImportFile(input){
  const file=input?.files?.[0];
  if(!file) return;
  try{
    if(!canEdit()){ toast('شما مجوز ثبت ستون ندارید','error'); return; }
    if(!S?.projects?.length){ toast('ابتدا دست‌کم یک پروژه بسازید','error'); return; }
    const name=(file.name||'').toLowerCase();
    if(name.endsWith('.xls')&&!name.endsWith('.xlsx')){
      toast('فرمت قدیمی .xls پشتیبانی نمی‌شود؛ لطفاً فایل را با فرمت .xlsx یا .csv ذخیره و دوباره انتخاب کنید','error');
      return;
    }
    toast('در حال خواندن فایل...','info');
    let rows=[];
    if(name.endsWith('.xlsx')){
      rows=await parseXlsxBuffer(await file.arrayBuffer());
    }else{
      rows=parseDelimitedText(await file.text());
    }
    if(!rows.length){ toast('فایل خالی است','error'); return; }
    const firstMapped=rows[0].map(mapImportHeader);
    const hasHeader=firstMapped.some(Boolean);
    const colMap=hasHeader?firstMapped:['code','project','phase','priority','weight_kg',null,null,'work_date','status'];
    const dataRows=hasHeader?rows.slice(1):rows;
    if(!dataRows.length){ toast('ردیف داده‌ای برای ورود در فایل پیدا نشد','error'); return; }
    const defaultProjId=filters.project||S.projects[0]?.id;
    const findByName=(list,val)=>{
      const k=normImportKey(val);
      if(!k||k==='—'||k==='-'||k==='بدونفاز'||k==='بدوناولویت') return null;
      return list.find(x=>normImportKey(x.name)===k||String(x.id)===String(val).trim())||null;
    };
    const existing=new Set([
      ...S.columns.map(c=>c.project_id+'\0'+String(c.code||'').trim().toLowerCase()),
      ...offlineQueue().map(i=>i.payload.project_id+'\0'+String(i.payload.code||'').trim().toLowerCase())
    ]);
    let imported=0, queued=0, skipped=0, failed=0;
    for(const r of dataRows){
      const obj={};
      colMap.forEach((field,idx)=>{ if(field&&r[idx]!==undefined) obj[field]=String(r[idx]).trim(); });
      const code=String(obj.code||'').trim();
      const weight_kg=num(obj.weight_kg);
      if(!code||!(weight_kg>0)){ skipped++; continue; }
      const proj=findByName(S.projects,obj.project);
      const project_id=proj?proj.id:defaultProjId;
      if(!project_id){ skipped++; continue; }
      const dupKey=project_id+'\0'+code.toLowerCase();
      if(existing.has(dupKey)){ skipped++; continue; }
      const phase=findByName(S.phases.filter(p=>p.project_id===project_id),obj.phase);
      const phase_id=phase?phase.id:null;
      const prioPool=phase_id?S.priorities.filter(p=>p.phase_id===phase_id):S.priorities;
      const prio=findByName(prioPool,obj.priority);
      const priority_id=prio?prio.id:null;
      const payload={project_id,phase_id,priority_id,code,weight_kg,work_date:normalizeImportDate(obj.work_date),status:mapImportStatus(obj.status)};
      if(offlineMode){
        queueColumn(payload);
        existing.add(dupKey);
        queued++;
        continue;
      }
      const key=crypto.randomUUID();
      try{
        const resp=await fetchTimeout('/api/action',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key,'x-box-app':'1'},body:JSON.stringify({type:'column.create',payload})},30000);
        let d={}; try{d=await resp.json();}catch{}
        if(resp.ok){ existing.add(dupKey); imported++; }
        else{
          if(resp.status===401||d.code==='PASSWORD_CHANGE_REQUIRED'){ await load(); return; }
          failed++;
        }
      }catch(_){
        const q=offlineQueue();
        q.push({key,type:'column.create',payload,owner:S.me.email,queuedAt:Date.now()});
        saveOfflineQueue(q);
        offlineMode=true;
        existing.add(dupKey);
        queued++;
      }
    }
    if(imported>0) await load();
    else if(queued>0) render();
    const parts=[];
    if(imported>0) parts.push(`${fmt(imported)} ستون وارد شد`);
    if(queued>0) parts.push(`${fmt(queued)} ستون در صف آفلاین ذخیره شد`);
    if(skipped>0) parts.push(`${fmt(skipped)} ردیف رد شد (تکراری یا ناقص)`);
    if(failed>0) parts.push(`${fmt(failed)} ردیف خطا داشت`);
    if(!parts.length) toast('هیچ ستون جدیدی وارد نشد','info');
    else toast(parts.join(' • '), (imported>0||queued>0)?'success':'error');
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
function calendarPage(){
  const [y,m]=calMonth.split('-').map(Number); const days=m<=6?31:m<=11?30:([1403,1408,1412,1416,1420,1424,1428,1432,1436].includes(y)?30:29);
  return header('تقویم شمسی')+`<main><div class="card">${monthNav(calMonth,'shiftCal')}<h2>${esc(calMonth)}</h2>
  <div class="calendar">${Array.from({length:days},(_,i)=>{const d=calMonth+'-'+String(i+1).padStart(2,'0');const c=S.columns.filter(x=>x.work_date===d);const ex=S.expenses.filter(x=>x.exp_date===d);const at=S.attendance.filter(x=>x.att_date===d&&x.status!=='present');const nt=S.notes.filter(x=>x.note_date===d);
    return `<button class="day" onclick="dayDetail('${d}')"><b>${fmt(i+1)}</b><br>${c.length?fmt(c.length)+' ستون':''}<br>${ex.length?'هزینه':''} ${at.length?'غیبت':''} ${nt.length?'یادداشت':''}</button>`;}).join('')}</div></div></main>`;
}
function expensesPage(){
  const tm=thisMonth(), list=S.expenses;
  return header('هزینه‌ها','فقط ثبت و گزارش؛ سهم‌ها را تغییر نمی‌دهد')+`<main>
  ${canEdit()?`<form class="card" data-action="expense.create"><input name="description" placeholder="شرح، مثلاً دستمزد کارگر" required><input name="amount" inputmode="numeric" placeholder="مبلغ تومان" required>
  <input name="exp_date" dir="ltr" value="${todayJalali()}"><select name="payer"><option value="shared">مشترک</option><option value="company">شرکت</option>${[1,2,3].map(i=>`<option value="partner${i}">${esc(partnerName(i))}</option>`).join('')}</select>
  <select name="project_id"><option value="">بدون پروژه</option>${options(S.projects)}</select><button class="primary">ثبت هزینه</button></form>`:''}
  <div class="card">این ماه: <b>${fmt(list.filter(e=>e.exp_month===tm).reduce((s,e)=>s+e.amount,0))} تومان</b> • کل: <b>${fmt(list.reduce((s,e)=>s+e.amount,0))} تومان</b></div>
  ${list.map(e=>`<div class="card"><b>${esc(e.description)}</b> — ${fmt(e.amount)} تومان<p>${esc(e.exp_date)} • ${esc(e.payer)} ${e.project_id?'• '+esc(projectName(e.project_id)):''}</p>${isAdmin()?`<button class="danger" onclick="confirmAction('expense.delete','${e.id}','هزینه حذف شود؟')">حذف</button>`:''}</div>`).join('')||emptyState('هنوز هزینه‌ای ثبت نشده است.')}
  </main>`;
}
function attendancePage(){
  return header('حضور و غیاب','فقط ثبت و گزارش؛ سهم مساوی تغییر نمی‌کند')+`<main>
  ${canEdit()?`<form class="card" data-action="attendance.upsert"><input name="att_date" dir="ltr" value="${todayJalali()}">
  <select name="partner_slot">${[1,2,3].map(i=>`<option value="${i}">${esc(partnerName(i))}</option>`).join('')}</select>
  <select name="status"><option value="present">حاضر</option><option value="absent">غایب</option><option value="half">نیم‌روز</option></select>
  <input name="note" placeholder="توضیح اختیاری"><button class="primary">ثبت حضور</button></form>`:''}
  ${S.attendance.map(a=>`<div class="card">${esc(a.att_date)} — ${esc(partnerName(a.partner_slot))}: <b>${{present:'حاضر',absent:'غایب',half:'نیم‌روز'}[a.status]}</b> ${esc(a.note||'')}
  ${isAdmin()?`<button class="danger" onclick="confirmAction('attendance.delete','${a.id}','ثبت حضور حذف شود؟')">حذف</button>`:''}</div>`).join('')||emptyState('هنوز حضور و غیابی ثبت نشده است.')}
  </main>`;
}
function notesPage(){
  return header('یادداشت روزانه')+`<main>
  ${canEdit()?`<form class="card" data-action="note.create"><input name="note_date" dir="ltr" value="${todayJalali()}"><textarea name="body" placeholder="یادداشت کارگاه" required></textarea><button class="primary">ثبت یادداشت</button></form>`:''}
  ${S.notes.map(n=>`<div class="card"><b>${esc(n.note_date)}</b><p>${esc(n.body)}</p>${isAdmin()?`<button class="danger" onclick="confirmAction('note.delete','${n.id}','یادداشت حذف شود؟')">حذف</button>`:''}</div>`).join('')||emptyState('هنوز یادداشتی ثبت نشده است.')}
  </main>`;
}
function invoicesPage(){
  const status={draft:'پیش‌نویس',sent:'ارسال‌شده',approved:'تأییدشده',paid:'پرداخت‌شده',cancelled:'لغوشده'};
  return header('صورت‌وضعیت ماهانه','بر اساس ماه شمسی، نه فاز و اولویت')+`<main>
  ${isAdmin()?`<form class="card" data-action="invoice.create"><h3>صورت‌وضعیت جدید</h3>
  <label for="invPeriod">ماه</label><input id="invPeriod" name="period_ym" dir="ltr" value="${thisMonth()}">
  <label for="invNo">شماره</label><input id="invNo" name="invoice_no" required placeholder="مثلاً 1405-09-01">
  <label for="invProject">پروژه</label><select id="invProject" name="project_id"><option value="">همه پروژه‌های ماه</option>${options(S.projects)}</select>
  <label for="invSentDate">تاریخ ارسال</label><input id="invSentDate" name="sent_date" dir="ltr" value="${todayJalali()}">
  <p class="muted">ستون‌های همان ماه که در صورت‌وضعیت دیگری نیستند خودکار انتخاب می‌شوند.</p>
  <button class="primary">ساخت صورت‌وضعیت</button></form>`:''}
  ${S.invoices.map(i=>`<div class="card"><h3>شماره ${esc(i.invoice_no)} — ${esc(i.period_ym)}</h3>
  <p><span class="badge badge-invoice-${esc(i.status)}">${status[i.status]}</span> ${i.project_id?esc(projectName(i.project_id)):'همه پروژه‌ها'}<br>${fmt(i.total_count)} ستون • ${kg(i.total_grams)} کیلو • <b>${fmt(i.total_amount)} تومان</b></p>
  ${isAdmin()?`<div class="row"><select aria-label="وضعیت صورت‌وضعیت" onchange="action('invoice.status',{id:'${i.id}',status:this.value,date:'${todayJalali()}'})">${Object.entries(status).map(([v,l])=>`<option value="${v}" ${i.status===v?'selected':''}>${l}</option>`).join('')}</select>
  <button class="danger fixed" onclick="confirmAction('invoice.delete','${i.id}','صورت‌وضعیت حذف شود؟')">حذف</button></div>`:''}</div>`).join('')||emptyState('هنوز صورت‌وضعیتی ساخته نشده است.')}
  </main>`;
}
function paymentsPage(){
  const total=S.summary.totalAmount, received=S.payments.reduce((s,p)=>s+p.amount,0), balance=total-received;
  const shares=S.summary.shares;
  return header('دریافتی‌ها')+`<main>
  <div class="card dark-card"><div class="muted">مانده طلب از شرکت</div><div class="big">${fmt(balance)} تومان</div>
  <p>کل کار: ${fmt(total)} • دریافتی: ${fmt(received)}${balance<0?' • شرکت اضافه پرداخت کرده است':''}</p></div>
  ${isAdmin()?`<form class="card" data-action="payment.create"><h3>ثبت دریافتی از شرکت</h3><input name="amount" inputmode="numeric" placeholder="مبلغ تومان" required>
  <input name="pay_date" dir="ltr" value="${todayJalali()}"><select name="invoice_id"><option value="">بدون اتصال به صورت‌وضعیت</option>${S.invoices.filter(i=>i.status!=='cancelled').map(i=>`<option value="${i.id}">صورت‌وضعیت ${esc(i.invoice_no)}</option>`).join('')}</select>
  <input name="note" placeholder="توضیح"><button class="primary">ثبت دریافتی</button></form>
  <form class="card" data-action="payout.create"><h3>پرداخت سهم / مساعده</h3>
  <select name="partner_slot">${[1,2,3].map(i=>`<option value="${i}">${esc(partnerName(i))}</option>`).join('')}</select>
  <select name="kind"><option value="payout">پرداخت سهم</option><option value="advance">مساعده</option></select>
  <input name="amount" inputmode="numeric" placeholder="مبلغ تومان" required><input name="pay_date" dir="ltr" value="${todayJalali()}">
  <button class="primary">ثبت پرداخت</button></form>`:''}
  ${[1,2,3].map(slot=>{
    const paid=S.payouts.filter(p=>p.partner_slot===slot&&p.kind==='payout').reduce((s,p)=>s+p.amount,0);
    const adv=S.payouts.filter(p=>p.partner_slot===slot&&p.kind==='advance').reduce((s,p)=>s+p.amount,0);
    const remain=shares[slot-1]-paid-adv;
    return `<div class="card"><h3>${esc(partnerName(slot))}</h3><p>سهم: ${fmt(shares[slot-1])} • پرداخت‌شده: ${fmt(paid)} • مساعده: ${fmt(adv)}<br><b>مانده سهم: ${fmt(remain)} تومان</b></p>
    ${isAdmin()&&remain>0?`<button onclick="if(confirm('مانده سهم ${escJs(partnerName(slot))} (${fmt(remain)} تومان) کامل پرداخت‌شده ثبت شود؟'))action('payout.create',{partner_slot:${slot},kind:'payout',amount:${remain},pay_date:'${todayJalali()}'})">پرداخت کامل مانده</button>`:''}</div>`;
  }).join('')}
  <div class="card"><h3>دریافتی‌های شرکت</h3>${S.payments.map(p=>`<p>${esc(p.pay_date)} — ${fmt(p.amount)} تومان ${esc(p.note||'')} ${isAdmin()?`<button class="danger" onclick="confirmAction('payment.delete','${p.id}','حذف شود؟')">حذف</button>`:''}</p>`).join('')||'—'}</div>
  <div class="card"><h3>پرداخت و مساعده شریک‌ها</h3>${S.payouts.map(p=>`<p>${esc(p.pay_date)} — ${esc(partnerName(p.partner_slot))} — ${p.kind==='advance'?'مساعده':'پرداخت سهم'}: ${fmt(p.amount)} تومان ${isAdmin()?`<button class="danger" onclick="confirmAction('payout.delete','${p.id}','حذف شود؟')">حذف</button>`:''}</p>`).join('')||'—'}</div>
  </main>`;
}
function comparePage(){
  const rows=S.projects.map(p=>{const c=S.columns.filter(x=>x.project_id===p.id),s=sums(c),days=new Set(c.map(x=>x.work_date)).size||1;
    return{p,s,days,avg:s.amount/days,exp:S.expenses.filter(e=>e.project_id===p.id).reduce((a,e)=>a+e.amount,0)};}).sort((a,b)=>b.avg-a.avg);
  return header('مقایسه پروژه‌ها')+`<main>${rows.length?rows.map(r=>`<div class="card"><h3>${esc(r.p.name)}</h3><p>${fmt(r.s.count)} ستون • ${kg(r.s.grams)} کیلو • ${fmt(r.s.amount)} تومان<br>روز فعال: ${fmt(r.days)} • میانگین روزانه: ${fmt(Math.round(r.avg))} تومان<br>هزینه مرتبط: ${fmt(r.exp)} تومان</p></div>`).join(''):emptyState('هنوز پروژه‌ای برای مقایسه نیست.')}</main>`;
}
function settingsPage(){
  if(!isAdmin())return header('تنظیمات')+'<main><div class="card">فقط مدیر اصلی به این بخش دسترسی دارد.</div></main>';
  return header('تنظیمات و دسترسی')+`<main>
  <div class="card"><h3>شریک‌ها و دسترسی</h3><p class="muted">برای هر شریک نام کاربری و یک رمز موقت بساز. شریک در اولین ورود مجبور است رمز موقت را عوض کند. قطع دسترسی، نشست او را همان لحظه باطل می‌کند.</p>
  ${S.users.map(u=>`<form data-action="user.update" class="card bg-soft"><input type="hidden" name="id" value="${u.id}">
    <b dir="ltr">${esc(u.email)}</b><input name="display_name" value="${esc(u.display_name)}" placeholder="نام">
    <div class="row"><select name="role"><option value="admin" ${u.role==='admin'?'selected':''}>مدیر اصلی</option><option value="editor" ${u.role==='editor'?'selected':''}>ثبت و ویرایش</option><option value="viewer" ${u.role==='viewer'?'selected':''}>فقط مشاهده</option></select>
    <select name="partner_slot"><option value="">بدون جای شریک</option>${[1,2,3].map(i=>`<option value="${i}" ${u.partner_slot===i?'selected':''}>شریک ${i}</option>`).join('')}</select>
    <select name="is_active"><option value="1" ${u.is_active?'selected':''}>فعال</option><option value="0" ${!u.is_active?'selected':''}>قطع دسترسی</option></select>
    <button class="fixed">ذخیره</button></div></form>
    ${u.role!=='admin'?`<form data-action="user.resetPassword" data-confirm="رمز این شخص بازنشانی شود؟ رمز قبلی‌اش دیگر کار نمی‌کند و از اپ بیرون می‌افتد." class="row" style="margin:-4px 0 14px"><input type="hidden" name="id" value="${u.id}">
      <input name="password" type="password" dir="ltr" autocomplete="new-password" minlength="10" placeholder="رمز موقت تازه" required>
      <button class="fixed">بازنشانی رمز</button></form>`:''}`).join('')}
  <form data-action="user.create"><h4>افزودن شخص</h4><input name="email" dir="ltr" type="text" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="ایمیل یا نام کاربری (مثل amin)" required>
  <input name="display_name" placeholder="نام"><input name="password" type="password" dir="ltr" autocomplete="new-password" minlength="10" placeholder="رمز موقت (دست‌کم ۱۰ نویسه)" required><div class="row"><select name="role"><option value="viewer">فقط مشاهده</option><option value="editor">ثبت و ویرایش</option></select>
  <select name="partner_slot"><option value="">بدون جای شریک</option>${[1,2,3].map(i=>`<option value="${i}">شریک ${i}</option>`).join('')}</select></div>
  <button class="primary">افزودن دسترسی</button></form></div>
  <div class="card"><h3>تغییر رمز مدیر</h3>
  <form id="adminChangePassword"><input name="currentPassword" type="password" dir="ltr" autocomplete="current-password" placeholder="رمز فعلی" required>
  <input name="newPassword" type="password" dir="ltr" autocomplete="new-password" minlength="10" placeholder="رمز تازه" required>
  <button class="primary">تغییر رمز من</button></form>
  <button style="margin-top:10px" onclick="logout()">خروج از حساب</button></div>
  <div class="card"><h3>پشتیبان</h3><p>پس از هر تغییر، پشتیبان خودکار ساخته و ۲۰ نسخه آخر نگه داشته می‌شود.</p>
  <button class="primary" onclick="action('backup.create',{})">پشتیبان دستی</button>
  ${S.backups.map(b=>`<p>${esc(b.kind)} — ${new Date(b.created_at).toLocaleString('fa-IR')} — ${fmt(b.size)} بایت
    <a class="btn" href="/api/backups/${b.id}/download">دانلود</a>
    <button class="danger" onclick="if(confirm('اطلاعات فعلی با این پشتیبان جایگزین شود؟ قبل از بازیابی، از وضعیت فعلی هم پشتیبان گرفته می‌شود.'))action('backup.restore',{id:'${b.id}'})">بازیابی</button></p>`).join('')}</div>
  <div class="card"><h3>رویدادهای اخیر</h3>${S.events.map(e=>`<p>${new Date(e.created_at).toLocaleString('fa-IR')} — ${esc(e.actor_email||'')} — ${esc(e.action)}</p>`).join('')||'—'}</div>
  </main>`;
}
function bindForms(){
  const acp=$('#adminChangePassword');
  if(acp)acp.onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(acp).entries());
    try{await authPost('/api/auth/change-password',data);toast('رمز مدیر عوض شد','success');acp.reset();}
    catch(err){toast(err.message,'error');}};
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
      if(confirmMsg&&!confirm(confirmMsg))return;
      for(const k of ['price','amount','expected_count','count','start','partner_slot','is_active']) if(data[k]!==undefined&&data[k]!=='')data[k]=num(data[k]);
      if(data.weight_kg!==undefined)data.weight_kg=num(data.weight_kg);
      for(const k of ['phase_id','priority_id','project_id','invoice_id']) if(data[k]==='')data[k]=null;
      const btn=form.querySelector('button[type=submit],button.primary,button'); if(btn)btn.disabled=true;
      try{
        await action(form.dataset.action,data);
        if(form.dataset.action==='column.create'){
          localStorage.setItem('lastColumn',JSON.stringify({project_id:data.project_id,phase_id:data.phase_id,priority_id:data.priority_id,work_date:data.work_date}));
          page='register';
        }
      }catch(_){ if(btn)btn.disabled=false; }
    };
  });
  const cp=$('#colProject'),cph=$('#colPhase'),cpr=$('#colPriority');
  if(cp){
    const updateLive=()=>{const p=S.projects.find(x=>x.id===cp.value);const w=num(document.querySelector('[name=weight_kg]')?.value||0);$('#liveAmount').textContent=p&&w?fmt(Math.round(w*p.price_per_kg))+' تومان':'—';};
    cp.onchange=()=>{cph.innerHTML='<option value="">بدون فاز</option>'+options(S.phases.filter(p=>p.project_id===cp.value));cpr.innerHTML='<option value="">بدون اولویت</option>';updateLive();};
    cph.onchange=()=>{cpr.innerHTML='<option value="">بدون اولویت</option>'+options(S.priorities.filter(p=>p.phase_id===cph.value));};
    document.querySelector('[name=weight_kg]').oninput=updateLive; updateLive();
  }
}
if('serviceWorker' in navigator){
  const hadController=!!navigator.serviceWorker.controller;
  let reloaded=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(hadController&&!reloaded){reloaded=true;location.reload();}
  });
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
}
load();
