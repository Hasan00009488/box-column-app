import {
  WorkflowEntrypoint,
  WorkflowStep,
  WorkflowEvent,
} from "cloudflare:workers";

type Env = {
  BACKUP_WORKFLOW: Workflow;
  D1_REST_API_TOKEN: string;
  BACKUP_BUCKET: R2Bucket;
  ACCOUNT_ID: string;
  DATABASE_ID: string;
  // اختیاری: اگر این secret تنظیم شود، هنگام شکست پشتیبان‌گیری یک پیام
  // JSON با فیلد text به این آدرس POST می‌شود (مثلاً وب‌هوک تلگرام/دیسکورد).
  // بدون آن، فقط خطا در لاگ ورکر ثبت می‌شود.
  ALERT_WEBHOOK_URL?: string;
};

// سیاست نگهداری: نسخه‌های روزانه ۳۰ روز، نسخه‌های ماهانه یک سال.
const DAILY_RETENTION_DAYS = 30;
const MONTHLY_RETENTION_DAYS = 365;

export class BackupWorkflow extends WorkflowEntrypoint<Env> {
  async run(_event: WorkflowEvent<unknown>, step: WorkflowStep) {
    try {
      await this.backup(step);
    } catch (err) {
      await this.alertFailure(err);
      throw err;
    }
  }

  private async alertFailure(err: unknown) {
    const message = `پشتیبان‌گیری شبانه رصین سازه شکست خورد: ${
      err instanceof Error ? err.message : String(err)
    }`;
    console.error(message);
    if (!this.env.ALERT_WEBHOOK_URL) return;
    try {
      await fetch(this.env.ALERT_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: message }),
      });
    } catch (alertErr) {
      console.error("ارسال هشدار شکست هم ناموفق بود:", alertErr);
    }
  }

  private async backup(step: WorkflowStep) {
    const accountId = this.env.ACCOUNT_ID;
    const databaseId = this.env.DATABASE_ID;
    const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/export`;
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.env.D1_REST_API_TOKEN}`,
    };

    // شروع فرآیند export از D1
    const bookmark = await step.do("شروع پشتیبان‌گیری", async () => {
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ output_format: "polling" }),
      });
      if (!res.ok) throw new Error(`شروع export شکست خورد: ${res.status}`);
      const data = await res.json() as any;
      if (!data.result?.at_bookmark) throw new Error("at_bookmark دریافت نشد");
      return data.result.at_bookmark as string;
    });

    // چک وضعیت و ذخیره فایل در R2
    await step.do("دانلود و ذخیره در R2", async () => {
      // export ممکن است کمی طول بکشد؛ تا آماده‌شدن signed_url با فاصله
      // مشخص دوباره چک می‌کنیم و فقط بعد از سقف تلاش خطا می‌دهیم.
      let signedUrl: string | undefined;
      for (let attempt = 0; attempt < 20 && !signedUrl; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 5000));
        const res = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ current_bookmark: bookmark }),
        });
        if (!res.ok) throw new Error(`چک وضعیت شکست خورد: ${res.status}`);
        const data = await res.json() as any;
        signedUrl = data.result?.signed_url;
      }
      if (!signedUrl) throw new Error("signed_url بعد از انتظار آماده نشد");

      const dumpRes = await fetch(signedUrl);
      if (!dumpRes.ok) throw new Error("دانلود فایل dump شکست خورد");

      // فایل را یک بار کامل می‌خوانیم تا هم نسخه روزانه و هم نسخه ماهانه
      // از همان داده نوشته شوند؛ استریم پاسخ فقط یک بار قابل مصرف است و
      // استفاده دوباره از آن نسخه ماهانه را خالی یا خطادار می‌کرد.
      const dump = await dumpRes.arrayBuffer();

      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const key = `daily/backup-${dateStr}.sql`;

      await this.env.BACKUP_BUCKET.put(key, dump, {
        httpMetadata: { contentType: "application/sql" },
      });

      // نسخه ماهانه در اول ماه
      if (now.getUTCDate() === 1) {
        const monthKey = `monthly/backup-${dateStr.slice(0, 7)}.sql`;
        await this.env.BACKUP_BUCKET.put(monthKey, dump, {
          httpMetadata: { contentType: "application/sql" },
        });
      }

      console.log(`پشتیبان با موفقیت ذخیره شد: ${key}`);
    });

    // حذف نسخه‌های قدیمی‌تر از سیاست نگهداری
    await step.do("پاک‌سازی نسخه‌های قدیمی", async () => {
      await this.prune("daily/", DAILY_RETENTION_DAYS);
      await this.prune("monthly/", MONTHLY_RETENTION_DAYS);
    });
  }

  private async prune(prefix: string, retentionDays: number) {
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    let cursor: string | undefined;
    do {
      const listed = await this.env.BACKUP_BUCKET.list({ prefix, cursor });
      const expired = listed.objects
        .filter((obj) => obj.uploaded.getTime() < cutoff)
        .map((obj) => obj.key);
      if (expired.length > 0) {
        await this.env.BACKUP_BUCKET.delete(expired);
        console.log(`${expired.length} نسخه قدیمی از ${prefix} حذف شد`);
      }
      cursor = listed.truncated ? listed.cursor : undefined;
    } while (cursor);
  }
}

export default {
  async fetch(): Promise<Response> {
    return new Response("Backup Workflow Worker for Rasin Sazeh", { status: 200 });
  },
};
