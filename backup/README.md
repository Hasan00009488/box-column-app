# پشتیبان خودکار D1 به R2 برای اپ رصین سازه

این پوشه شامل کد کامل Worker جدا برای پشتیبان شبانه دیتابیس در R2 است (بر اساس مثال رسمی Cloudflare Workflows).

## مراحل نصب
1. در داشبورد Cloudflare یک R2 Bucket به نام `box-column-backups` بسازید.
2. یک API Token با دسترسی Account > D1 > Edit بسازید.
3. مقادیر ACCOUNT_ID و DATABASE_ID را در wrangler-backup.toml واقعی کنید.
4. در پوشه backup قرار بگیرید و اجرا کنید:
   ```bash
   npx wrangler secret put D1_REST_API_TOKEN
   npx wrangler deploy --config wrangler-backup.toml
   ```
5. پشتیبان هر شب خودکار اجرا می‌شود.

## هشدار شکست (اختیاری)
اگر می‌خواهید هنگام شکست پشتیبان‌گیری پیام بگیرید، یک وب‌هوک (مثلاً تلگرام یا دیسکورد) بسازید و آدرسش را به‌صورت secret ثبت کنید:
```bash
npx wrangler secret put ALERT_WEBHOOK_URL
```
هنگام شکست، یک پیام JSON با فیلد `text` به آن آدرس POST می‌شود. بدون این secret، خطا فقط در لاگ ورکر دیده می‌شود.

## سیاست نگهداری
نسخه‌های روزانه (`daily/`) بعد از ۳۰ روز و نسخه‌های ماهانه (`monthly/`) بعد از یک سال خودکار حذف می‌شوند.

برای تست بازیابی ماهیانه از فایل‌های ذخیره‌شده در R2 استفاده کنید.
