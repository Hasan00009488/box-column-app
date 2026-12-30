# رصین سازه — Box Column App

اپ مدیریت رصین سازه روی **Cloudflare Workers** با پایگاه‌داده **D1**، پشتیبان شبانه در **KV** و نسخه اندروید (APK).

- نسخه فعلی: **v82** (دفتر شخصی مالک، حساب‌های مالی و داشبورد)
- دامنه: `https://boxcolumnapp.dpdns.org`
- استقرار: خودکار با Cloudflare Workers Builds پس از هر push به `main`

## ساختار پروژه

| مسیر | توضیح |
| --- | --- |
| `src/worker.js` | نقطه ورود Worker؛ به `src/worker.generated.js` اشاره می‌کند |
| `src/*.js` | ماژول‌های سمت سرور (احراز هویت، تخصیص مالی، دفتر شخصی) |
| `public/` | فرانت‌اند PWA، Service Worker و فایل‌های ایستا |
| `public/__preview/` و `public/__personal/` | ماژول‌های پیش‌نمایش سرمایه‌گذاری و دفتر شخصی |
| `migrations/` | تغییرات schema دیتابیس D1 (۰۰۰۱ تا ۰۰۰۹) |
| `snapshots/live-v75/` | آرشیو بی‌اتلاف Brotli/Base64 فایل‌های متنی بزرگ (نام پوشه از نسخه v75 مانده، ولی محتوا همیشه آخرین نسخه است) |
| `android/` | پوسته اندروید و ساخت APK |
| `backup/` | ورک‌فلو پشتیبان D1 به KV (هر شب ساعت ۰۰:۱۵ به وقت تهران) |
| `test/` | تست‌های خودکار (`node --test`) |

## بازکردن سورس و ساخت

فایل‌های متنی بزرگ (`public/app.js`، `public/styles.css`، `public/index.html`، `public/sw.js` و `src/worker.generated.js`) در `snapshots/live-v75/` نگهداری می‌شوند.

```bash
npm install
npm run unpack:live   # استخراج فایل‌های متنی از snapshot
npm run verify:live   # استخراج + بررسی SHA-256 فایل‌های public و Worker
npm run build         # verify + typecheck + test
```

## توسعه و استقرار

- اجرای محلی: `npm run dev`
- بعد از هر push به `main` که `public/`، `src/`، `test/` یا `scripts/` را تغییر دهد، GitHub Action به نام `refresh-live` snapshot و hashهای `release-manifest.json` را به‌روز می‌کند، build کامل را اجرا می‌کند و نتیجه را commit می‌کند. سپس Cloudflare Workers Builds نسخه جدید را مستقر می‌کند.
- استقرار دستی فقط با `npm run deploy` (نه `wrangler deploy` مستقیم) تا snapshot استخراج و راستی‌آزمایی شود.
- تغییرات schema در پوشه `migrations/` نگهداری می‌شود.
