PRAGMA foreign_keys=ON;
CREATE TABLE users(
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL DEFAULT '',
 role TEXT NOT NULL CHECK(role IN ('admin','editor','viewer')),
 partner_slot INTEGER UNIQUE CHECK(partner_slot IN (1,2,3)),
 is_active INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE projects(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, price_per_kg INTEGER NOT NULL CHECK(price_per_kg>0),
 archived INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE phases(
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
 expected_count INTEGER, sort_order INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 UNIQUE(id,project_id)
);
CREATE TABLE priorities(
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL, phase_id TEXT NOT NULL, name TEXT NOT NULL,
 expected_count INTEGER, sort_order INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 FOREIGN KEY(phase_id,project_id) REFERENCES phases(id,project_id),
 UNIQUE(id,phase_id,project_id)
);
CREATE TABLE box_columns(
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
 phase_id TEXT, priority_id TEXT,
 code TEXT NOT NULL, code_norm TEXT NOT NULL,
 weight_grams INTEGER NOT NULL CHECK(weight_grams>0),
 price_per_kg INTEGER NOT NULL, amount INTEGER NOT NULL,
 work_date TEXT NOT NULL, work_month TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'assembled' CHECK(status IN ('assembled','delivered','approved')),
 status_changed_at INTEGER, note TEXT NOT NULL DEFAULT '',
 created_by TEXT, updated_by TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
 FOREIGN KEY(phase_id,project_id) REFERENCES phases(id,project_id),
 FOREIGN KEY(priority_id,phase_id,project_id) REFERENCES priorities(id,phase_id,project_id)
);
CREATE UNIQUE INDEX uq_column_code ON box_columns(project_id,code_norm) WHERE deleted_at IS NULL;
CREATE INDEX idx_columns_month ON box_columns(work_month,deleted_at);
CREATE INDEX idx_columns_project ON box_columns(project_id,work_date);
CREATE TABLE company_payments(
 id TEXT PRIMARY KEY, amount INTEGER NOT NULL, pay_date TEXT NOT NULL, pay_month TEXT NOT NULL,
 invoice_id TEXT, note TEXT NOT NULL DEFAULT '', created_by TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE TABLE partner_payouts(
 id TEXT PRIMARY KEY, partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
 kind TEXT NOT NULL CHECK(kind IN ('payout','advance')),
 amount INTEGER NOT NULL, pay_date TEXT NOT NULL, pay_month TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '', created_by TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE TABLE expenses(
 id TEXT PRIMARY KEY, exp_date TEXT NOT NULL, exp_month TEXT NOT NULL, description TEXT NOT NULL,
 amount INTEGER NOT NULL, payer TEXT NOT NULL DEFAULT 'shared', project_id TEXT,
 note TEXT NOT NULL DEFAULT '', created_by TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE TABLE attendance(
 id TEXT PRIMARY KEY, att_date TEXT NOT NULL, att_month TEXT NOT NULL,
 partner_slot INTEGER NOT NULL CHECK(partner_slot IN (1,2,3)),
 status TEXT NOT NULL CHECK(status IN ('present','absent','half')),
 note TEXT NOT NULL DEFAULT '', created_by TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE UNIQUE INDEX uq_attendance ON attendance(att_date,partner_slot) WHERE deleted_at IS NULL;
CREATE TABLE daily_notes(
 id TEXT PRIMARY KEY, note_date TEXT NOT NULL, note_month TEXT NOT NULL, body TEXT NOT NULL,
 created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE TABLE invoices(
 id TEXT PRIMARY KEY, invoice_no TEXT NOT NULL, period_ym TEXT NOT NULL, project_id TEXT,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','approved','paid','cancelled')),
 sent_date TEXT, approved_date TEXT, paid_date TEXT, note TEXT NOT NULL DEFAULT '',
 total_count INTEGER NOT NULL DEFAULT 0, total_grams INTEGER NOT NULL DEFAULT 0, total_amount INTEGER NOT NULL DEFAULT 0,
 created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE UNIQUE INDEX uq_invoice_no ON invoices(invoice_no) WHERE deleted_at IS NULL AND status<>'cancelled';
CREATE TABLE invoice_columns(
 id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id),
 column_id TEXT NOT NULL, released_at INTEGER, created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX uq_invoice_column_active ON invoice_columns(column_id) WHERE released_at IS NULL;
CREATE TABLE events(
 id TEXT PRIMARY KEY, actor_email TEXT, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL
);
CREATE TABLE backups(
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, payload TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE TABLE idempotency_keys(
 actor_email TEXT NOT NULL, key TEXT NOT NULL, response TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_email,key)
);
INSERT INTO projects(id,name,price_per_kg,created_at,updated_at)
VALUES('project-narenjestan','نارنجستان',1850,unixepoch()*1000,unixepoch()*1000);
