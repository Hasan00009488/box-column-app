# رصین سازه — Box Column App

اپ مدیریت رصین سازه روی **Cloudflare Workers** با پایگاه‌داده **D1**، پشتیبان شبانه در **KV** و نسخه اندروید (APK).

- نسخه فعلی: **v90** (دفتر شخصی مالک، حساب‌های مالی و داشبورد)
- دامنه: `https://boxcolumnapp.dpdns.org`
- استقرار: خودکار با Cloudflare Workers Builds پس از هر push به `main`

## ساختار پروژه

| مسیر | توضیح |
| --- | --- |
| `src/worker.js` | نقطه ورود Worker؛ به `src/worker.generated.js` اشاره می‌کند |
| `src/*.js` | ماژول‌های سمت سرور؛ سورس متنی کانونی Worker در `src/lib.js`، `src/auth.js` و `src/worker-main.js` است و `src/worker.generated.js` با `scripts/build-worker.mjs` از روی آن‌ها ساخته می‌شود |
| `public/` | فرانت‌اند PWA، Service Worker و فایل‌های ایستا |
| `public/__preview/` و `public/__personal/` | ماژول‌های پیش‌نمایش سرمایه‌گذاری و دفتر شخصی |
| `migrations/` | تغییرات schema دیتابیس D1 (۰۰۰۱ تا ۰۰۰۹) |
| `snapshots/live-v91/` | آرشیو قدیمی Brotli/Base64؛ فقط برای خواندن دستی مانده و build و استقرار دیگر از آن استفاده نمی‌کنند |
| `android/` | پوسته اندروید و ساخت APK |
| `backup/` | ورک‌فلو پشتیبان D1 به KV (هر شب ساعت ۰۰:۱۵ به وقت تهران) |
| `test/` | تست‌های خودکار (`node --test`) |

## ساخت (آفلاین، از سورس متنی)

Worker از سورس‌های متنی داخل ریپو ساخته می‌شود؛ هیچ مرحله‌ای از سایت زنده دانلود نمی‌کند و snapshot قدیمی را باز نمی‌کند. برای تغییر Worker، فایل‌های `src/lib.js`، `src/auth.js` یا `src/worker-main.js` را ویرایش کنید (هرگز `src/worker.generated.js` را مستقیم)، بعد:

```bash
npm install
npm run build:worker        # ساخت قطعی src/worker.generated.js از سورس‌های متنی
npm run materialize:embedded # برگرداندن آیکن‌ها و APK از داخل باندل (آفلاین)
npm run verify:local         # بررسی SHA-256 باندل و assetها، بدون شبکه
npm run build                # build:worker + verify + typecheck + test
```

نکته: فونت وزیرمتن (`public/fonts/Vazirmatn.woff2`) و `public/theme-init.js` هنوز در git ترک نشده‌اند و داخل باندل هم نیستند؛ تا وقتی ترک نشوند، ساخت روی کلون تازه آن‌ها را ندارد و `verify:local` غیبتشان را هشدار می‌دهد.

## توسعه و استقرار

- اجرای محلی: `npm run dev`
- بعد از هر push به `main` که `public/`، `src/`، `test/` یا `scripts/` را تغییر دهد، GitHub Action به نام `refresh-live` snapshot و hashهای `release-manifest.json` را به‌روز می‌کند، build کامل را اجرا می‌کند و نتیجه را commit می‌کند. سپس Cloudflare Workers Builds نسخه جدید را مستقر می‌کند.
- استقرار دستی فقط با `npm run deploy` (نه `wrangler deploy` مستقیم) تا باندل Worker از سورس ساخته و همه hashها راستی‌آزمایی شود.
- تغییرات schema در پوشه `migrations/` نگهداری می‌شود.
