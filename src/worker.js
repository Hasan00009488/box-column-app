import { splitShares, normalizeCode, amountFor, isValidJalaliDate, monthOf, requireRole } from './lib.js';
import { SESSION_TTL_MS, clearSessionCookie, hashPassword, isValidUsername, newSessionToken, normalizeUsername, parseCookies, redactSecrets, sessionCookie, sha256Base64Url, validatePassword, verifyPassword, SESSION_COOKIE } from './auth.js';

const json = (data, status=200, extraHeaders={}) => new Response(JSON.stringify(data), {status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',...extraHeaders}});
const now = () => Date.now();
const uid = () => crypto.randomUUID();
const TABLES = ['users','projects','phases','priorities','box_columns','company_payments','partner_payouts','expenses','attendance','daily_notes','invoices','invoice_columns'];
function httpError(message,status=400,code){ return Object.assign(new Error(message),{status,code}); }
function publicUser(u){
  if(!u) return null;
  return {id:u.id,email:u.email,display_name:u.display_name,role:u.role,partner_slot:u.partner_slot,is_active:u.is_active,
    must_change_password:u.must_change_password?1:0,has_password:u.password_hash?1:0};
}
function adminEmail(env){ return normalizeUsername(env.ADMIN_EMAIL); }
async function setupRequired(env){
  const row=await env.DB.prepare('SELECT COUNT(*) n FROM users WHERE password_hash IS NOT NULL').first();
  return !row?.n;
}
async function createSession(env,userId){
  const token=newSessionToken();
  const id=await sha256Base64Url(token);
  const t=now();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(t).run();
  await env.DB.prepare('INSERT INTO sessions(id,user_id,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?)')
    .bind(id,userId,t,t,t+SESSION_TTL_MS).run();
  return token;
}
async function sessionUser(request,env,{allowMustChange=false}={}){
  // Local-only escape hatch: even if the flag is set, it is ignored off localhost.
  const host=new URL(request.url).hostname;
  if(env.ALLOW_DEV_AUTH==='true' && ['localhost','127.0.0.1','::1'].includes(host)){
    const dev=normalizeUsername(request.headers.get('x-dev-email'));
    if(dev){
      let user=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(dev).first();
      if(!user && dev===adminEmail(env)){
        const t=now();
        await env.DB.prepare('INSERT INTO users(id,email,display_name,role,partner_slot,is_active,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?)')
          .bind(uid(),dev,env.ADMIN_NAME||'مدیر','admin',t,t).run();
        user=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(dev).first();
      }
      if(user?.is_active) return {user,sessionId:null,dev:true};
    }
  }
  const token=parseCookies(request.headers.get('cookie'))[SESSION_COOKIE];
  if(!token) throw httpError('ورود لازم است',401,'AUTH_REQUIRED');
  const sessionId=await sha256Base64Url(token);
  const row=await env.DB.prepare(`SELECT s.id AS session_id,s.expires_at,s.last_seen_at,u.*
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?`).bind(sessionId).first();
  if(!row || row.expires_at<=now() || !row.is_active){
    if(row) await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(sessionId).run().catch(()=>{});
    throw httpError('نشست شما تمام شده است؛ دوباره وارد شوید',401,'AUTH_REQUIRED');
  }
  if(row.must_change_password && !allowMustChange)
    throw httpError('برای ادامه، رمز موقت را عوض کنید',403,'PASSWORD_CHANGE_REQUIRED');
  if(now()-row.last_seen_at>3600_000)
    await env.DB.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').bind(now(),sessionId).run().catch(()=>{});
  const {session_id,expires_at,last_seen_at,...user}=row;
  return {user,sessionId};
}
async function attemptKey(request,username){
  const ip=request.headers.get('cf-connecting-ip')||String(request.headers.get('x-forwarded-for')||'').split(',')[0].trim()||'unknown';
  return sha256Base64Url(normalizeUsername(username)+'\n'+ip);
}
async function checkLoginLock(env,key){
  const row=await env.DB.prepare('SELECT * FROM login_attempts WHERE attempt_key=?').bind(key).first();
  if(row?.locked_until && row.locked_until>now())
    throw httpError('تلاش‌های ورود زیاد بوده است؛ چند دقیقه بعد دوباره امتحان کنید',429,'LOGIN_LOCKED');
  return row;
}
async function recordLoginFailure(env,key){
  const t=now(), windowMs=15*60_000;
  const row=await env.DB.prepare('SELECT * FROM login_attempts WHERE attempt_key=?').bind(key).first();
  const fresh=!row || t-row.window_started_at>windowMs;
  const failures=fresh?1:row.failures+1;
  const lockedUntil=failures>=5?t+15*60_000:null;
  await env.DB.prepare(`INSERT INTO login_attempts(attempt_key,failures,window_started_at,locked_until,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(attempt_key) DO UPDATE SET failures=excluded.failures,window_started_at=excluded.window_started_at,
    locked_until=excluded.locked_until,updated_at=excluded.updated_at`)
    .bind(key,failures,fresh?t:row.window_started_at,lockedUntil,t).run();
}
async function clearLoginFailures(env,key){
  await env.DB.prepare('DELETE FROM login_attempts WHERE attempt_key=?').bind(key).run();
}
function requireSameOrigin(request,url){
  const origin=request.headers.get('origin');
  const referer=request.headers.get('referer');
  const source=origin||referer;
  if(source){
    try{ if(new URL(source).host!==url.host) throw httpError('درخواست نامعتبر است',403); }
    catch(e){ if(e.status) throw e; throw httpError('درخواست نامعتبر است',403); }
  }
  // Browsers send Origin on POST; this custom header also blocks simple cross-site form posts.
  if(request.headers.get('x-box-app')!=='1') throw httpError('درخواست نامعتبر است',403);
}
async function readJson(request){
  try{ return await request.json(); }
  catch{ throw httpError('درخواست نامعتبر است',400); }
}

async function all(env,sql,...binds){ return (await env.DB.prepare(sql).bind(...binds).all()).results||[]; }
async function snapshot(env,kind='auto'){
  const data={};
  // Parallel reads: this runs after every write, so keep it to one round-trip wave.
  // Password hashes/salts and session material never enter a backup file.
  const rows=await Promise.all(TABLES.map(t=>t==='users'
    ? all(env,'SELECT id,email,display_name,role,partner_slot,is_active,created_at,updated_at FROM users')
    : all(env,`SELECT * FROM ${t}`)));
  TABLES.forEach((t,i)=>{ data[t]=rows[i]; });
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
    all(env,'SELECT id,email,display_name,role,partner_slot,is_active,must_change_password,(password_hash IS NOT NULL) AS has_password FROM users ORDER BY partner_slot IS NULL,partner_slot,email'),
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
  return {me:publicUser(user),users:user.role==='admin'?users:users.map(u=>({...u,email:''})),projects,phases,priorities,columns,payments,payouts,expenses,attendance,notes,invoices,invoiceColumns,backups,events,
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
      const email=normalizeUsername(text(p.email,'نام کاربری یا ایمیل'));
      if(!isValidUsername(email)) throw httpError('نام کاربری یا ایمیل معتبر نیست',400);
      if(email===adminEmail(env)) throw httpError('این ایمیل برای مدیر اصلی است',409);
      const password=validatePassword(p.password);
      const hashed=await hashPassword(password);
      try{
        await run(`INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,password_updated_at,must_change_password,created_at,updated_at)
          VALUES(?,?,?,?,?,1,?,?,?,?,1,?,?)`,
          uid(),email,String(p.display_name||'').trim(),p.role==='editor'?'editor':'viewer',
          p.partner_slot?slot(p.partner_slot):null,hashed.password_hash,hashed.password_salt,hashed.password_iterations,t,t,t);
      }catch(e){
        if(String(e.message).includes('UNIQUE')) throw httpError('این نام کاربری قبلاً ثبت شده یا جای این شریک پر است',409);
        throw e;
      }
      return {};
    }
    case 'user.update': {
      const target=await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(p.id).first();
      if(!target) throw httpError('کاربر پیدا نشد',404);
      const nextRole=p.role||target.role;
      const nextActive=p.is_active===undefined?target.is_active:(p.is_active?1:0);
      if(target.role==='admin' && (nextRole!=='admin' || !nextActive))
        throw httpError('دسترسی مدیر اصلی کم یا قطع نمی‌شود',409);
      if(target.role!=='admin' && nextRole==='admin')
        throw httpError('فقط یک مدیر اصلی وجود دارد',409);
      if(!['admin','editor','viewer'].includes(nextRole)) throw httpError('نقش معتبر نیست',400);
      try{
        await run('UPDATE users SET display_name=?,role=?,partner_slot=?,is_active=?,updated_at=? WHERE id=?',
          p.display_name??target.display_name,nextRole,
          p.partner_slot===undefined?target.partner_slot:(p.partner_slot?slot(p.partner_slot):null),
          nextActive,t,p.id);
      }catch(e){
        if(String(e.message).includes('UNIQUE')) throw httpError('جای این شریک قبلاً پر شده است',409);
        throw e;
      }
      if(!nextActive) await run('DELETE FROM sessions WHERE user_id=?',p.id);
      return {};
    }
    case 'user.resetPassword': {
      const target=await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(p.id).first();
      if(!target) throw httpError('کاربر پیدا نشد',404);
      if(target.role==='admin') throw httpError('رمز مدیر اصلی از بخش تغییر رمز عوض می‌شود',409);
      const hashed=await hashPassword(validatePassword(p.password));
      await env.DB.batch([
        env.DB.prepare(`UPDATE users SET password_hash=?,password_salt=?,password_iterations=?,password_updated_at=?,must_change_password=1,updated_at=? WHERE id=?`)
          .bind(hashed.password_hash,hashed.password_salt,hashed.password_iterations,t,t,p.id),
        env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(p.id),
      ]);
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
      const stmts=[env.DB.prepare('DELETE FROM sessions')];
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

const ICON_PNGS={
'/icon-192.png':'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',
'/icon-512.png':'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',
'/apple-touch-icon.png':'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'
};

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/')){
      if(ICON_PNGS[url.pathname]){
        const bin=atob(ICON_PNGS[url.pathname]);
        const bytes=new Uint8Array(bin.length);
        for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
        return new Response(bytes,{headers:{'content-type':'image/png','cache-control':'public, max-age=86400','x-content-type-options':'nosniff'}});
      }
      const res=await env.ASSETS.fetch(request);
      const h=new Headers(res.headers);
      // Versioned shell assets (?v=N) never change under the same URL: cache hard.
      // HTML and the service worker must revalidate so updates are picked up fast.
      if(url.searchParams.has('v') && /\.(js|css|svg|webmanifest)$/.test(url.pathname))
        h.set('cache-control','public, max-age=31536000, immutable');
      else if(url.pathname==='/sw.js' || url.pathname==='/' || url.pathname.endsWith('.html'))
        h.set('cache-control','no-cache');
      else if(/\.(js|css|svg|webmanifest|png|ico)$/.test(url.pathname))
        h.set('cache-control','public, max-age=86400');
      h.set('x-content-type-options','nosniff');
      h.set('referrer-policy','no-referrer');
      h.set('content-security-policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:");
      return new Response(res.body,{status:res.status,headers:h});
    }
    try{
      if(url.pathname==='/api/auth/status' && request.method==='GET'){
        const needsSetup=await setupRequired(env);
        let me=null;
        try{ me=publicUser((await sessionUser(request,env,{allowMustChange:true})).user); }catch{}
        return json({setupRequired:needsSetup,authenticated:!!me,me,
          ...(needsSetup?{adminEmail:adminEmail(env)}:{})});
      }
      if(url.pathname==='/api/auth/setup' && request.method==='POST'){
        requireSameOrigin(request,url);
        const body=await readJson(request);
        const email=normalizeUsername(body.email);
        const key=await attemptKey(request,email);
        await checkLoginLock(env,key);
        if(!(await setupRequired(env)) || email!==adminEmail(env)){
          await recordLoginFailure(env,key);
          throw httpError('ساخت حساب مدیر در دسترس نیست',403,'SETUP_CLOSED');
        }
        const hashed=await hashPassword(validatePassword(body.password));
        const t=now(); let user=null;
        const existing=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
        try{
          if(existing){
            if(existing.role!=='admin' || existing.password_hash) throw httpError('ساخت حساب مدیر در دسترس نیست',403,'SETUP_CLOSED');
            const r=await env.DB.prepare(`UPDATE users SET display_name=?,is_active=1,password_hash=?,password_salt=?,password_iterations=?,password_updated_at=?,must_change_password=0,updated_at=?
              WHERE id=? AND password_hash IS NULL`)
              .bind(env.ADMIN_NAME||existing.display_name||'مدیر',hashed.password_hash,hashed.password_salt,hashed.password_iterations,t,t,existing.id).run();
            if(!r.meta?.changes) throw httpError('ساخت حساب مدیر در دسترس نیست',403,'SETUP_CLOSED');
          }else{
            await env.DB.prepare(`INSERT INTO users(id,email,display_name,role,partner_slot,is_active,password_hash,password_salt,password_iterations,password_updated_at,must_change_password,created_at,updated_at)
              VALUES(?,?,?,?,1,1,?,?,?,?,0,?,?)`)
              .bind(uid(),email,env.ADMIN_NAME||'مدیر','admin',hashed.password_hash,hashed.password_salt,hashed.password_iterations,t,t,t).run();
          }
        }catch(e){
          if(String(e.message).includes('UNIQUE')) throw httpError('ساخت حساب مدیر در دسترس نیست',403,'SETUP_CLOSED');
          throw e;
        }
        user=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
        await clearLoginFailures(env,key);
        await event(env,user,'auth.setup','');
        const token=await createSession(env,user.id);
        return json({ok:true,me:publicUser(user)},200,{'set-cookie':sessionCookie(token)});
      }
      if(url.pathname==='/api/auth/login' && request.method==='POST'){
        requireSameOrigin(request,url);
        const body=await readJson(request);
        const email=normalizeUsername(body.email);
        const key=await attemptKey(request,email);
        await checkLoginLock(env,key);
        const user=await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
        const ok=await verifyPassword(body.password,user);
        if(!user || !user.is_active || !ok){
          await recordLoginFailure(env,key);
          throw httpError('نام کاربری یا رمز اشتباه است',401,'BAD_CREDENTIALS');
        }
        await clearLoginFailures(env,key);
        await event(env,user,'auth.login','');
        const token=await createSession(env,user.id);
        return json({ok:true,me:publicUser(user)},200,{'set-cookie':sessionCookie(token)});
      }
      if(url.pathname==='/api/auth/logout' && request.method==='POST'){
        requireSameOrigin(request,url);
        try{
          const {user,sessionId}=await sessionUser(request,env,{allowMustChange:true});
          if(sessionId) await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(sessionId).run();
          await event(env,user,'auth.logout','').catch(()=>{});
        }catch{}
        return json({ok:true},200,{'set-cookie':clearSessionCookie()});
      }
      if(url.pathname==='/api/auth/change-password' && request.method==='POST'){
        requireSameOrigin(request,url);
        const {user,sessionId}=await sessionUser(request,env,{allowMustChange:true});
        const body=await readJson(request);
        if(!(await verifyPassword(body.currentPassword,user)))
          throw httpError('رمز فعلی اشتباه است',401,'BAD_CREDENTIALS');
        const next=validatePassword(body.newPassword);
        if(next===String(body.currentPassword||'')) throw httpError('رمز جدید باید با رمز فعلی فرق داشته باشد',400);
        const hashed=await hashPassword(next); const t=now();
        await env.DB.batch([
          env.DB.prepare(`UPDATE users SET password_hash=?,password_salt=?,password_iterations=?,password_updated_at=?,must_change_password=0,updated_at=? WHERE id=?`)
            .bind(hashed.password_hash,hashed.password_salt,hashed.password_iterations,t,t,user.id),
          ...(sessionId?[env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').bind(user.id,sessionId)]:[]),
        ]);
        await event(env,user,'auth.changePassword','');
        return json({ok:true});
      }

      const {user}=await sessionUser(request,env);
      const email=user.email;
      if(url.pathname==='/api/state' && request.method==='GET') return json(await getState(env,user));
      if(url.pathname.startsWith('/api/backups/') && url.pathname.endsWith('/download')){
        requireRole(user,['admin']);
        const id=url.pathname.split('/')[3];
        const b=await env.DB.prepare('SELECT * FROM backups WHERE id=?').bind(id).first();
        if(!b) return json({error:'پشتیبان پیدا نشد'},404);
        return new Response(b.payload,{headers:{'content-type':'application/json','content-disposition':`attachment; filename="box-backup-${b.created_at}.json"`,'cache-control':'no-store','x-content-type-options':'nosniff'}});
      }
      if(url.pathname==='/api/action' && request.method==='POST'){
        requireSameOrigin(request,url);
        const key=request.headers.get('idempotency-key');
        const body=await readJson(request);
        const reqHash=await sha256Base64Url(JSON.stringify(body));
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
        await event(env,user,body.type,JSON.stringify(redactSecrets(body.payload||{})).slice(0,300));
        if(body.type!=='backup.restore') { try{ await snapshot(env,'auto'); }catch(e){ console.error('backup failed',e.message); } }
        const response={ok:true,result};
        if(key) await env.DB.prepare('UPDATE idempotency_keys SET response=? WHERE actor_email=? AND key=?').bind(JSON.stringify({hash:reqHash,response}),email,key).run();
        return json(response);
      }
      return json({error:'مسیر پیدا نشد'},404);
    }catch(e){
      const extra={};
      if(e.code==='AUTH_REQUIRED' && url.pathname==='/api/state'){
        try{
          extra.setupRequired=await setupRequired(env);
          if(extra.setupRequired) extra.adminEmail=adminEmail(env);
        }catch{}
      }
      return json({error:e.message||'خطای سرور',code:e.code||null,...extra},e.status||500,e.code==='AUTH_REQUIRED'?{'set-cookie':clearSessionCookie()}:{});
    }
  }
};
