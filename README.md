# رصین سازه — Box Column App

این شاخه/نسخه خروجی دقیق (byte-for-byte) از کد **زنده فعلی نسخه v75** است.

- نسخه فعال Cloudflare Workers: `f3e3a8aa-5ac2-425a-b901-ccd86ceabc82`
- پیام استقرار نسخه زنده: `Deploy v75: stronger premium motion layer; CSS only, preserve app logic, assets and D1.`
- دامنه: `https://boxcolumnapp.dpdns.org`

## بازکردن سورس کامل از خروجی زنده

فایل‌های متنی بزرگ (`public/app.js`، `public/styles.css`، `public/index.html`، `public/sw.js` و باندل دقیق Worker یعنی `src/worker.generated.js`) به‌صورت آرشیو بی‌اتلاف Brotli/Base64 در `snapshots/live-v75/` نگهداری می‌شوند. بقیه ۱۰ فایل ایستا (آیکون‌ها، فونت، مانیفست و APK) بدون تغییر در `public/` موجود هستند.

```bash
npm install
npm run unpack:live   # استخراج ۵ فایل متنی دقیق نسخه زنده
npm run verify:live   # استخراج + بررسی SHA-256 هر ۱۵ فایل public و Worker
npm run build         # verify + typecheck + test
```

نقطه ورود Worker در `src/worker.js` به `src/worker.generated.js` اشاره می‌کند. باندل `worker.generated.js` دقیقاً همان کدی است که Cloudflare در حال اجراست.

## توسعه و استقرار

- اجرای محلی: `npm run dev`
- برای استقرار فقط از `npm run deploy` استفاده کنید تا قبل از deploy حتماً سورس از snapshot زنده استخراج و hash آن راستی‌آزمایی شود. اجرای مستقیم `wrangler deploy` بدون استخراج snapshot توصیه نمی‌شود.
- تغییرات schema در پوشه `migrations/` (از جمله ۰۰۰۴ و ۰۰۰۵) حفظ شده است.
