export function splitShares(total) {
  if (!Number.isInteger(total)) throw new Error('total must be integer tomans');
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / 3);
  const rem = abs % 3;
  return [0,1,2].map(i => sign * (base + (i < rem ? 1 : 0)));
}
export function normalizeCode(code) {
  return String(code ?? '').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/ي/g,'ی').replace(/ك/g,'ک').trim().replace(/\s+/g,' ').toUpperCase();
}
export function amountFor(weightKg, pricePerKg) {
  const grams = Math.round(Number(weightKg) * 1000);
  if (!Number.isFinite(grams) || grams <= 0) throw Object.assign(new Error('وزن معتبر نیست'),{status:400});
  if (!Number.isInteger(pricePerKg) || pricePerKg <= 0) throw Object.assign(new Error('قیمت معتبر نیست'),{status:400});
  return { grams, amount: Math.round(grams * pricePerKg / 1000) };
}
export function isValidJalaliDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s||''));
  if (!m) return false;
  const y=+m[1], mo=+m[2], d=+m[3];
  if (y<1300||y>1500||mo<1||mo>12||d<1) return false;
  const max = mo<=6?31:mo<=11?30:(isLeapJalali(y)?30:29);
  return d<=max;
}
export function isLeapJalali(y) {
  const breaks=[-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178];
  let jp=breaks[0], jump=0;
  for(let i=1;i<breaks.length;i++){const jm=breaks[i];jump=jm-jp;if(y<jm)break;jp=jm;}
  let n=y-jp;
  if(jump-n<6)n=n-jump+Math.floor((jump+4)/33)*33;
  let leap=((n+1)%33-1)%4;
  if(leap===-1)leap=4;
  return leap===0;
}
export function monthOf(date){ return String(date).slice(0,7); }
export function requireRole(user, roles){
  if(!user || !user.is_active) { const e=new Error('دسترسی شما فعال نیست'); e.status=403; throw e; }
  if(!roles.includes(user.role)){ const e=new Error('برای این کار دسترسی ندارید'); e.status=403; throw e; }
}
