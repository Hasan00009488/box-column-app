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

برای تست بازیابی ماهیانه از فایل‌های ذخیره‌شده در R2 استفاده کنید.
