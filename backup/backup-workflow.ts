// DEPRECATED — do not wire or deploy this file.
// The live backup path is the nightly Workers KV external backup inside
// src/worker.generated.js (see BACKUP_RECOVERY.md). This standalone
// Workflow/R2 variant was never connected, and its monthly copy reuses an
// already-consumed response stream. Kept only as historical reference.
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
};

export class BackupWorkflow extends WorkflowEntrypoint<Env> {
  async run(_event: WorkflowEvent<unknown>, step: WorkflowStep) {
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
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ current_bookmark: bookmark }),
      });
      if (!res.ok) throw new Error(`چک وضعیت شکست خورد: ${res.status}`);
      const data = await res.json() as any;
      if (!data.result?.signed_url) throw new Error("signed_url هنوز آماده نیست");

      const dumpRes = await fetch(data.result.signed_url);
      if (!dumpRes.ok) throw new Error("دانلود فایل dump شکست خورد");

      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const key = `daily/backup-${dateStr}.sql`;

      await this.env.BACKUP_BUCKET.put(key, dumpRes.body, {
        httpMetadata: { contentType: "application/sql" },
      });

      // نسخه ماهانه در اول ماه
      if (now.getUTCDate() === 1) {
        const monthKey = `monthly/backup-${dateStr.slice(0, 7)}.sql`;
        await this.env.BACKUP_BUCKET.put(monthKey, dumpRes.body);
      }

      console.log(`پشتیبان با موفقیت ذخیره شد: ${key}`);
    });
  }
}

export default {
  async fetch(): Promise<Response> {
    return new Response("Backup Workflow Worker for Rasin Sazeh", { status: 200 });
  },
};
