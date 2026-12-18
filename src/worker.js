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

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/')){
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
