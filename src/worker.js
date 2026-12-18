import { splitShares, normalizeCode, amountFor, isValidJalaliDate, monthOf, requireRole } from './lib.js';

const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const now = () => Date.now();
const uid = () => crypto.randomUUID();
const TABLES = ['users','projects','phases','priorities','box_columns','company_payments','partner_payouts','expenses','attendance','daily_notes','invoices','invoice_columns'];
let jwksCache = {at:0, keys:null};

function b64urlToBytes(s){ s=s.replace(/-/g,'+').replace(/_/g,'/'); while(s.length%4)s+='='; const bin=atob(s); return Uint8Array.from(bin,c=>c.charCodeAt(0)); }
function b64urlJson(s){ return JSON.parse(new TextDecoder().decode(b64urlToBytes(s))); }

async function verifyAccessJwt(request, env){
  if(env.ALLOW_DEV_AUTH==='true'){
    const dev=request.headers.get('x-dev-email');
    if(dev) return dev.trim().toLowerCase();
  }
  const token=request.headers.get('cf-access-jwt-assertion');
  if(!token) { const e=new Error('ورود لازم است'); e.status=401; throw e; }
  const team=env.ACCESS_TEAM_DOMAIN;
  if(!team || team.includes('REPLACE') || !env.ACCESS_AUD || env.ACCESS_AUD.includes('REPLACE')){
    const e=new Error('تنظیمات ورود کامل نیست'); e.status=500; throw e;
  }
  const parts=token.split('.'); if(parts.length!==3) throw Object.assign(new Error('توکن نامعتبر است'),{status:401});
  let header,payload; try{header=b64urlJson(parts[0]);payload=b64urlJson(parts[1]);}catch{throw Object.assign(new Error('توکن نامعتبر است'),{status:401});}
  const iss=`https://${team}`;
  if(payload.iss!==iss) throw Object.assign(new Error('صادرکننده توکن نامعتبر است'),{status:401});
  const auds=Array.isArray(payload.aud)?payload.aud:[payload.aud];
  if(!auds.includes(env.ACCESS_AUD)) throw Object.assign(new Error('مخاطب توکن نامعتبر است'),{status:401});
  if(payload.nbf && payload.nbf*1000>Date.now()) throw Object.assign(new Error('توکن هنوز معتبر نیست'),{status:401});
  if(!payload.exp || payload.exp*1000<=Date.now()) throw Object.assign(new Error('نشست تمام شده است'),{status:401});
  if(header.alg!=='RS256') throw Object.assign(new Error('الگوریتم توکن نامعتبر است'),{status:401});
  if(!jwksCache.keys || Date.now()-jwksCache.at>3600_000){
    const r=await fetch(`https://${team}/cdn-cgi/access/certs`);
    if(!r.ok) throw Object.assign(new Error('دریافت کلید ورود ناموفق بود'),{status:502});
    jwksCache={at:Date.now(),keys:(await r.json()).keys||[]};
  }
  let jwk=jwksCache.keys.find(k=>k.kid===header.kid);
  if(!jwk){const r=await fetch(`https://${team}/cdn-cgi/access/certs`); if(r.ok){jwksCache={at:Date.now(),keys:(await r.json()).keys||[]}; jwk=jwksCache.keys.find(k=>k.kid===header.kid);}}
  if(!jwk) throw Object.assign(new Error('کلید توکن پیدا نشد'),{status:401});
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  const ok=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64urlToBytes(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
  if(!ok) throw Object.assign(new Error('امضای توکن نامعتبر است'),{status:401});
  const email=String(payload.email||'').trim().toLowerCase();
  if(!email) throw Object.assign(new Error('ایمیل در توکن نیست'),{status:401});
  return email;
}

async function currentUser(env,email){
  let user=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
  if(!user && env.ADMIN_EMAIL && email===String(env.ADMIN_EMAIL).trim().toLowerCase()){
    const t=now();
    await env.DB.prepare('INSERT INTO users(id,email,display_name,role,partner_slot,is_active,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?)')
      .bind(uid(),email,env.ADMIN_NAME||'مدیر','admin',t,t).run();
    user=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
  }
  if(!user || !user.is_active) throw Object.assign(new Error('دسترسی شما فعال نیست؛ با مدیر هماهنگ کنید'),{status:403});
  return user;
}

async function all(env,sql,...binds){ return (await env.DB.prepare(sql).bind(...binds).all()).results||[]; }
async function snapshot(env,kind='auto'){
  const data={};
  for(const t of TABLES) data[t]=await all(env,`SELECT * FROM ${t}`);
  const payload=JSON.stringify({version:1,created_at:now(),data});
  await env.DB.prepare('INSERT INTO backups(id,kind,label,payload,created_at) VALUES(?,?,?,?,?)')
    .bind(uid(),kind,new Date().toISOString(),payload,now()).run();
  await env.DB.prepare(`DELETE FROM backups WHERE kind='auto' AND id NOT IN (SELECT id FROM backups WHERE kind='auto' ORDER BY created_at DESC LIMIT 20)`).run();
  await env.DB.prepare(`DELETE FROM backups WHERE kind<>'auto' AND id NOT IN (SELECT id FROM backups WHERE kind<>'auto' ORDER BY created_at DESC LIMIT 10)`).run();
  return payload;
}
async function event(env,user,action,detail=''){
  await env.DB.prepare('INSERT INTO events(id,actor_email,action,detail,created_at) VALUES(?,?,?,?,?)').bind(uid(),user.email,action,String(detail).slice(0,500),now()).run();
}
function int(v,name){ const n=Number(v); if(!Number.isInteger(n)) throw Object.assign(new Error(name+' معتبر نیست'),{status:400}); return n; }
function date(v){ if(!isValidJalaliDate(v)) throw Object.assign(new Error('تاریخ شمسی معتبر نیست'),{status:400}); return v; }
function positive(v,name){const n=int(v,name);if(n<=0)throw Object.assign(new Error(name+' باید بیشتر از صفر باشد'),{status:400});return n;}
function slot(v){const n=int(v,'شریک');if(![1,2,3].includes(n))throw Object.assign(new Error('شریک معتبر نیست'),{status:400});return n;}
function text(v,name){ const s=String(v??'').trim(); if(!s) throw Object.assign(new Error(name+' لازم است'),{status:400}); return s; }

async function getState(env,user){
  const [users,projects,phases,priorities,columns,payments,payouts,expenses,attendance,notes,invoices,invoiceColumns,backups,events]=await Promise.all([
    all(env,'SELECT id,email,display_name,role,partner_slot,is_active FROM users ORDER BY partner_slot IS NULL,partner_slot,email'),
    all(env,'SELECT * FROM projects WHERE archived=0 ORDER BY created_at'),
    all(env,'SELECT * FROM phases ORDER BY sort_order,created_at'),
    all(env,'SELECT * FROM priorities ORDER BY sort_order,created_at'),
    all(env,'SELECT * FROM box_columns WHERE deleted_at IS NULL ORDER BY work_date DESC,created_at DESC'),
    all(env,'SELECT * FROM company_payments WHERE deleted_at IS NULL ORDER BY pay_date DESC,created_at DESC'),
    all(env,'SELECT * FROM partner_payouts WHERE deleted_at IS NULL ORDER BY pay_date DESC,created_at DESC'),
    all(env,'SELECT * FROM expenses WHERE deleted_at IS NULL ORDER BY exp_date DESC,created_at DESC'),
    all(env,'SELECT * FROM attendance WHERE deleted_at IS NULL ORDER BY att_date DESC'),
    all(env,'SELECT * FROM daily_notes WHERE deleted_at IS NULL ORDER BY note_date DESC,created_at DESC'),
    all(env,'SELECT * FROM invoices WHERE deleted_at IS NULL ORDER BY created_at DESC'),
    all(env,'SELECT * FROM invoice_columns WHERE released_at IS NULL'),
    user.role==='admin'?all(env,'SELECT id,kind,label,created_at,length(payload) AS size FROM backups ORDER BY created_at DESC LIMIT 30'):Promise.resolve([]),
    user.role==='admin'?all(env,'SELECT * FROM events ORDER BY created_at DESC LIMIT 100'):Promise.resolve([]),
  ]);
  const total=columns.reduce((s,c)=>s+c.amount,0);
  return {me:user,users:user.role==='admin'?users:users.map(u=>({...u,email:''})),projects,phases,priorities,columns,payments,payouts,expenses,attendance,notes,invoices,invoiceColumns,backups,events,
    summary:{totalAmount:total,totalGrams:columns.reduce((s,c)=>s+c.weight_grams,0),shares:splitShares(total)}};
}

const EDITOR_ACTIONS=new Set(['column.create','column.update','column.status','expense.create','expense.update','attendance.upsert','note.create','note.update']);
async function doAction(env,user,type,p){
  const t=now();
  if(!EDITOR_ACTIONS.has(type)) requireRole(user,['admin']);
  else requireRole(user,['admin','editor']);
  const run=(sql,...b)=>env.DB.prepare(sql).bind(...b).run();
  switch(type){
    case 'project.create': { const id=uid(); await run('INSERT INTO projects(id,name,price_per_kg,created_at,updated_at) VALUES(?,?,?,?,?)',id,text(p.name,'نام پروژه'),positive(p.price,'قیمت'),t,t); return {id}; }
    case 'project.update': await run('UPDATE projects SET name=?,price_per_kg=?,updated_at=? WHERE id=?',text(p.name,'نام پروژه'),positive(p.price,'قیمت'),t,p.id); return {};
    case 'phase.create': { const id=uid(); await run('INSERT INTO phases(id,project_id,name,expected_count,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,p.project_id,text(p.name,'نام فاز'),p.expected_count?int(p.expected_count,'تعداد'):null,int(p.sort_order||0,'ترتیب'),t,t); return {id}; }
    case 'phase.update': await run('UPDATE phases SET name=?,expected_count=?,updated_at=? WHERE id=?',text(p.name,'نام فاز'),p.expected_count?int(p.expected_count,'تعداد'):null,t,p.id); return {};
    case 'phase.delete': {
      const c=await env.DB.prepare('SELECT COUNT(*) n FROM box_columns WHERE phase_id=? AND deleted_at IS NULL').bind(p.id).first();
      if(c.n) throw Object.assign(new Error('این فاز ستون دارد و حذف نمی‌شود'),{status:409});
      await run('DELETE FROM priorities WHERE phase_id=?',p.id); await run('DELETE FROM phases WHERE id=?',p.id); return {};
    }
    case 'priority.create': case 'priority.bulk': {
      const phase=await env.DB.prepare('SELECT * FROM phases WHERE id=?').bind(p.phase_id).first();
      if(!phase) throw Object.assign(new Error('فاز پیدا نشد'),{status:404});
      const names=type==='priority.bulk'?Array.from({length:Math.min(50,Math.max(1,int(p.count,'تعداد')))},(_,i)=>'اولویت '+(int(p.start||1,'شروع')+i)):[text(p.name,'نام اولویت')];
      await env.DB.batch(names.map((name,i)=>env.DB.prepare('INSERT INTO priorities(id,project_id,phase_id,name,expected_count,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(uid(),phase.project_id,phase.id,name,p.expected_count?int(p.expected_count,'تعداد'):null,i,t,t)));
      return {};
    }
    case 'priority.update': await run('UPDATE priorities SET name=?,expected_count=?,updated_at=? WHERE id=?',text(p.name,'نام اولویت'),p.expected_count?int(p.expected_count,'تعداد'):null,t,p.id); return {};
    case 'priority.delete': {
      const c=await env.DB.prepare('SELECT COUNT(*) n FROM box_columns WHERE priority_id=? AND deleted_at IS NULL').bind(p.id).first();
      if(c.n) throw Object.assign(new Error('این اولویت ستون دارد و حذف نمی‌شود'),{status:409});
      await run('DELETE FROM priorities WHERE id=?',p.id); return {};
    }
    case 'column.create': case 'column.update': {
      const project=await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(p.project_id).first();
      if(!project) throw Object.assign(new Error('پروژه پیدا نشد'),{status:404});
      let price=project.price_per_kg;
      if(type==='column.update'){
        const old=await env.DB.prepare('SELECT * FROM box_columns WHERE id=? AND deleted_at IS NULL').bind(p.id).first();
        if(!old) throw Object.assign(new Error('ستون پیدا نشد'),{status:404});
        price=old.price_per_kg; // historical price
        const locked=await env.DB.prepare(`SELECT i.status FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE ic.column_id=? AND ic.released_at IS NULL AND i.status<>'cancelled'`).bind(p.id).first();
        if(locked) throw Object.assign(new Error('ستون در صورت‌وضعیت نهایی است و ویرایش نمی‌شود'),{status:409});
      }
      const {grams,amount}=amountFor(p.weight_kg,price);
      const code=text(p.code,'کد ستون'), d=date(p.work_date);
      try{
        if(type==='column.create'){
          const id=uid();
          await run(`INSERT INTO box_columns(id,project_id,phase_id,priority_id,code,code_norm,weight_grams,price_per_kg,amount,work_date,work_month,status,note,created_by,updated_by,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,id,p.project_id,p.phase_id||null,p.priority_id||null,code,normalizeCode(code),grams,price,amount,d,monthOf(d),p.status||'assembled',p.note||'',user.email,user.email,t,t);
          return {id,amount};
        }
        await run(`UPDATE box_columns SET project_id=?,phase_id=?,priority_id=?,code=?,code_norm=?,weight_grams=?,amount=?,work_date=?,work_month=?,status=?,note=?,updated_by=?,updated_at=? WHERE id=?`,
          p.project_id,p.phase_id||null,p.priority_id||null,code,normalizeCode(code),grams,amount,d,monthOf(d),p.status||'assembled',p.note||'',user.email,t,p.id);
        return {amount};
      }catch(e){
        if(String(e.message).includes('UNIQUE')) throw Object.assign(new Error('این کد قبلاً در همین پروژه ثبت شده است'),{status:409});
        if(String(e.message).includes('FOREIGN KEY')) throw Object.assign(new Error('فاز یا اولویت با پروژه هماهنگ نیست'),{status:400});
        throw e;
      }
    }
    case 'column.status': {
      if(!['assembled','delivered','approved'].includes(p.status)) throw Object.assign(new Error('وضعیت معتبر نیست'),{status:400});
      await run('UPDATE box_columns SET status=?,status_changed_at=?,updated_by=?,updated_at=? WHERE id=? AND deleted_at IS NULL',p.status,t,user.email,t,p.id); return {}; }
    case 'column.delete': {
      const locked=await env.DB.prepare(`SELECT 1 x FROM invoice_columns ic JOIN invoices i ON i.id=ic.invoice_id WHERE ic.column_id=? AND ic.released_at IS NULL AND i.status<>'cancelled'`).bind(p.id).first();
      if(locked) throw Object.assign(new Error('ستون در صورت‌وضعیت است و حذف نمی‌شود'),{status:409});
      await run('UPDATE box_columns SET deleted_at=?,updated_at=? WHERE id=?',t,t,p.id); return {};
    }
    case 'payment.create': { const d=date(p.pay_date); await run('INSERT INTO company_payments(id,amount,pay_date,pay_month,invoice_id,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',uid(),positive(p.amount,'مبلغ'),d,monthOf(d),p.invoice_id||null,p.note||'',user.email,t,t); return {}; }
    case 'payment.delete': await run('UPDATE company_payments SET deleted_at=? WHERE id=?',t,p.id); return {};
    case 'payout.create': { const d=date(p.pay_date); await run('INSERT INTO partner_payouts(id,partner_slot,kind,amount,pay_date,pay_month,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',uid(),slot(p.partner_slot),p.kind==='advance'?'advance':'payout',positive(p.amount,'مبلغ'),d,monthOf(d),p.note||'',user.email,t,t); return {}; }
    case 'payout.delete': await run('UPDATE partner_payouts SET deleted_at=? WHERE id=?',t,p.id); return {};
    case 'expense.create': case 'expense.update': {
      const d=date(p.exp_date);
      if(type==='expense.create') await run('INSERT INTO expenses(id,exp_date,exp_month,description,amount,payer,project_id,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',uid(),d,monthOf(d),text(p.description,'شرح هزینه'),positive(p.amount,'مبلغ'),p.payer||'shared',p.project_id||null,p.note||'',user.email,t,t);
      else await run('UPDATE expenses SET exp_date=?,exp_month=?,description=?,amount=?,payer=?,project_id=?,note=?,updated_at=? WHERE id=?',d,monthOf(d),text(p.description,'شرح هزینه'),positive(p.amount,'مبلغ'),p.payer||'shared',p.project_id||null,p.note||'',t,p.id);
      return {};
    }
    case 'expense.delete': await run('UPDATE expenses SET deleted_at=? WHERE id=?',t,p.id); return {};
    case 'attendance.upsert': {
      const d=date(p.att_date);
      await run(`INSERT INTO attendance(id,att_date,att_month,partner_slot,status,note,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(att_date,partner_slot) WHERE deleted_at IS NULL DO UPDATE SET status=excluded.status,note=excluded.note,updated_at=excluded.updated_at`,
        uid(),d,monthOf(d),slot(p.partner_slot),p.status,p.note||'',user.email,t,t);
      return {};
    }
    case 'attendance.delete': await run('UPDATE attendance SET deleted_at=? WHERE id=?',t,p.id); return {};
    case 'note.create': case 'note.update': {
      const d=date(p.note_date);
      if(type==='note.create') await run('INSERT INTO daily_notes(id,note_date,note_month,body,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',uid(),d,monthOf(d),text(p.body,'یادداشت'),user.email,t,t);
      else await run('UPDATE daily_notes SET note_date=?,note_month=?,body=?,updated_at=? WHERE id=?',d,monthOf(d),text(p.body,'یادداشت'),t,p.id);
      return {};
    }
    case 'note.delete': await run('UPDATE daily_notes SET deleted_at=? WHERE id=?',t,p.id); return {};
    case 'invoice.create': {
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.period_ym||'')) throw Object.assign(new Error('ماه صورت‌وضعیت معتبر نیست'),{status:400});
      let cols=await all(env,`SELECT c.* FROM box_columns c WHERE c.deleted_at IS NULL AND c.work_month=?
        AND (? IS NULL OR c.project_id=?) AND NOT EXISTS(SELECT 1 FROM invoice_columns ic WHERE ic.column_id=c.id AND ic.released_at IS NULL)`,
        p.period_ym,p.project_id||null,p.project_id||null);
      if(Array.isArray(p.column_ids)) cols=cols.filter(c=>p.column_ids.includes(c.id));
      if(!cols.length) throw Object.assign(new Error('ستونی برای این ماه پیدا نشد'),{status:400});
      const id=uid();
      const stmts=[env.DB.prepare(`INSERT INTO invoices(id,invoice_no,period_ym,project_id,status,sent_date,note,total_count,total_grams,total_amount,created_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,text(p.invoice_no,'شماره صورت‌وضعیت'),p.period_ym,p.project_id||null,['draft','sent'].includes(p.status)?p.status:'draft',p.sent_date?date(p.sent_date):null,p.note||'',
        cols.length,cols.reduce((s,c)=>s+c.weight_grams,0),cols.reduce((s,c)=>s+c.amount,0),user.email,t,t)];
      for(const c of cols) stmts.push(env.DB.prepare('INSERT INTO invoice_columns(id,invoice_id,column_id,created_at) VALUES(?,?,?,?)').bind(uid(),id,c.id,t));
      try{ await env.DB.batch(stmts); }catch(e){
        if(String(e.message).includes('UNIQUE')) throw Object.assign(new Error('شماره تکراری است یا ستونی قبلاً در صورت‌وضعیت دیگری آمده'),{status:409});
        throw e;
      }
      return {id};
    }
    case 'invoice.status': {
      const cur=await env.DB.prepare('SELECT * FROM invoices WHERE id=? AND deleted_at IS NULL').bind(p.id).first();
      if(!cur) throw Object.assign(new Error('صورت‌وضعیت پیدا نشد'),{status:404});
      const allowed={draft:['sent','cancelled'],sent:['approved','cancelled'],approved:['paid','cancelled'],paid:[],cancelled:[]};
      if(p.status!==cur.status && !allowed[cur.status]?.includes(p.status)) throw Object.assign(new Error('این تغییر وضعیت مجاز نیست'),{status:409});
      if(p.date) date(p.date);
      const field={sent:'sent_date',approved:'approved_date',paid:'paid_date'}[p.status];
      if(p.status==='cancelled'){
        await env.DB.batch([
          env.DB.prepare('UPDATE invoices SET status=?,updated_at=? WHERE id=?').bind('cancelled',t,p.id),
          env.DB.prepare('UPDATE invoice_columns SET released_at=? WHERE invoice_id=? AND released_at IS NULL').bind(t,p.id)]);
      }else if(field){
        await run(`UPDATE invoices SET status=?,${field}=COALESCE(?,${field}),updated_at=? WHERE id=?`,p.status,p.date||null,t,p.id);
      }else await run('UPDATE invoices SET status=?,updated_at=? WHERE id=?',p.status,t,p.id);
      return {};
    }
    case 'invoice.delete': {
      await env.DB.batch([
        env.DB.prepare('UPDATE invoice_columns SET released_at=? WHERE invoice_id=? AND released_at IS NULL').bind(t,p.id),
        env.DB.prepare('UPDATE invoices SET deleted_at=?,updated_at=? WHERE id=?').bind(t,t,p.id)]);
      return {};
    }
    case 'user.create': {
      const email=text(p.email,'ایمیل').toLowerCase();
      await run('INSERT INTO users(id,email,display_name,role,partner_slot,is_active,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)',
        uid(),email,p.display_name||'',p.role==='editor'?'editor':'viewer',p.partner_slot?int(p.partner_slot,'جای شریک'):null,t,t);
      return {};
    }
    case 'user.update': {
      const target=await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(p.id).first();
      if(!target) throw Object.assign(new Error('کاربر پیدا نشد'),{status:404});
      if(target.role==='admin' && (p.role!=='admin' || p.is_active===0 || p.is_active===false))
        throw Object.assign(new Error('دسترسی مدیر اصلی کم یا قطع نمی‌شود'),{status:409});
      await run('UPDATE users SET display_name=?,role=?,partner_slot=?,is_active=?,updated_at=? WHERE id=?',
        p.display_name??target.display_name,p.role||target.role,p.partner_slot===undefined?target.partner_slot:(p.partner_slot||null),
        p.is_active===undefined?target.is_active:(p.is_active?1:0),t,p.id);
      return {};
    }
    case 'backup.create': await snapshot(env,'manual'); return {};
    case 'backup.restore': {
      const b=await env.DB.prepare('SELECT * FROM backups WHERE id=?').bind(p.id).first();
      if(!b) throw Object.assign(new Error('پشتیبان پیدا نشد'),{status:404});
      await snapshot(env,'pre_restore');
      const parsed=JSON.parse(b.payload); const data=parsed.data;
      if(!data || TABLES.some(table=>!Array.isArray(data[table]))) throw Object.assign(new Error('فایل پشتیبان کامل نیست'),{status:400});
      data.users=await all(env,'SELECT * FROM users'); // access changes are never revived by restore
      const stmts=[];
      for(const table of [...TABLES].reverse()) stmts.push(env.DB.prepare(`DELETE FROM ${table}`));
      for(const table of TABLES){
        for(const row of data[table]||[]){
          const cols=Object.keys(row);
          stmts.push(env.DB.prepare(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`).bind(...cols.map(c=>row[c])));
        }
      }
      await env.DB.batch(stmts);
      return {};
    }
    default: throw Object.assign(new Error('عملیات شناخته نشد'),{status:400});
  }
}

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/')){
      const res=await env.ASSETS.fetch(request);
      const h=new Headers(res.headers);
      h.set('x-content-type-options','nosniff');
      h.set('referrer-policy','no-referrer');
      h.set('content-security-policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:");
      return new Response(res.body,{status:res.status,headers:h});
    }
    try{
      const email=await verifyAccessJwt(request,env);
      const user=await currentUser(env,email);
      if(url.pathname==='/api/state' && request.method==='GET') return json(await getState(env,user));
      if(url.pathname.startsWith('/api/backups/') && url.pathname.endsWith('/download')){
        requireRole(user,['admin']);
        const id=url.pathname.split('/')[3];
        const b=await env.DB.prepare('SELECT * FROM backups WHERE id=?').bind(id).first();
        if(!b) return json({error:'پشتیبان پیدا نشد'},404);
        return new Response(b.payload,{headers:{'content-type':'application/json','content-disposition':`attachment; filename="box-backup-${b.created_at}.json"`,'cache-control':'no-store'}});
      }
      if(url.pathname==='/api/action' && request.method==='POST'){
        const origin=request.headers.get('origin');
        if(origin && new URL(origin).host!==url.host) return json({error:'درخواست نامعتبر است'},403);
        const key=request.headers.get('idempotency-key');
        const body=await request.json();
        const reqHash=JSON.stringify(body);
        if(key){
          const old=await env.DB.prepare('SELECT response FROM idempotency_keys WHERE actor_email=? AND key=?').bind(email,key).first();
          if(old){
            const saved=JSON.parse(old.response);
            if(saved.hash!==reqHash) return json({error:'کلید ثبت تکراری با درخواست دیگری استفاده شده است'},409);
            if(saved.pending) return json({error:'درخواست قبلی هنوز در حال انجام است؛ چند لحظه بعد دوباره تلاش کنید'},409);
            return json(saved.response);
          }
          await env.DB.prepare('INSERT INTO idempotency_keys(actor_email,key,response,created_at) VALUES(?,?,?,?)')
            .bind(email,key,JSON.stringify({hash:reqHash,pending:true}),now()).run();
        }
        let result;
        try{ result=await doAction(env,user,body.type,body.payload||{}); }
        catch(e){ if(key) await env.DB.prepare('DELETE FROM idempotency_keys WHERE actor_email=? AND key=?').bind(email,key).run().catch(()=>{}); throw e; }
        await event(env,user,body.type,JSON.stringify(body.payload||{}).slice(0,300));
        if(body.type!=='backup.restore') { try{ await snapshot(env,'auto'); }catch(e){ console.error('backup failed',e.message); } }
        const response={ok:true,result};
        if(key) await env.DB.prepare('UPDATE idempotency_keys SET response=? WHERE actor_email=? AND key=?').bind(JSON.stringify({hash:reqHash,response}),email,key).run();
        return json(response);
      }
      return json({error:'مسیر پیدا نشد'},404);
    }catch(e){
      return json({error:e.message||'خطای سرور'},e.status||500);
    }
  }
};
