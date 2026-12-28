
// Minimal in-memory SQL stand-in for D1, enough for the preview-channel runtime
// test on Node 20 (GitHub Actions) where node:sqlite is unavailable.

function stripComments(sql) {
  return sql.replace(/--[^\n]*/g, '');
}

function splitStatements(sql) {
  sql = stripComments(sql);
  const out = [];
  let cur = '';
  let q = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (q) {
      cur += c;
      if (c === q) q = null;
      continue;
    }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function splitTop(s, sep) {
  const out = [];
  let cur = '';
  let depth = 0;
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === sep && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function unquote(v) {
  v = v.trim();
  if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) return v.slice(1, -1).replace(/''/g, "'");
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^null$/i.test(v)) return null;
  return v;
}

export function createMemoryDb() {
  const tables = new Map();
  function qualify(row, alias, tableName) {
    const out = { ...row };
    for (const [k, v] of Object.entries(row)) {
      out[alias + '.' + k] = v;
      out[tableName + '.' + k] = v;
    }
    return out;
  }
  function table(name) {
    const t = tables.get(name);
    if (!t) throw new Error('no such table: ' + name);
    return t;
  }
  function ensureCol(t, col) {
    if (!t.cols.includes(col)) t.cols.push(col);
  }

  function evalExpr(expr, row, args, idx) {
    expr = expr.trim();
    if (expr === '?') return { value: args[idx.i++], idx };
    if (/^\(.*\)$/.test(expr)) return evalExpr(expr.slice(1, -1), row, args, idx);
    const orParts = splitKeyword(expr, 'OR');
    if (orParts.length > 1) return { value: orParts.some((p) => truth(evalExpr(p, row, args, idx).value)) ? 1 : 0 };
    const andParts = splitKeyword(expr, 'AND');
    if (andParts.length > 1) return { value: andParts.every((p) => truth(evalExpr(p, row, args, idx).value)) ? 1 : 0 };
    let m = /^(.+?)\s+(NOT\s+)?IN\s*\(\s*(SELECT\s+[\s\S]+)\)$/i.exec(expr);
    if (m) {
      const val = evalExpr(m[1], row, args, idx).value;
      const subRes = runSql(m[3], []);
      const set = new Set((subRes.rows || []).map((r) => Object.values(r)[0]));
      const found = set.has(val);
      return { value: (m[2] ? !found : found) ? 1 : 0 };
    }
    m = /^(.+?)\s+IS\s+NOT\s+NULL$/i.exec(expr);
    if (m) return { value: evalExpr(m[1], row, args, idx).value != null ? 1 : 0 };
    m = /^(.+?)\s+IS\s+NULL$/i.exec(expr);
    if (m) return { value: evalExpr(m[1], row, args, idx).value == null ? 1 : 0 };
    m = /^(.+?)\s*(<=|>=|<>|!=|=|<|>)\s*(.+)$/.exec(expr);
    if (m) {
      const a = evalExpr(m[1], row, args, idx).value;
      const b = evalExpr(m[3], row, args, idx).value;
      const op = m[2];
      let ok = false;
      if (op === '=') ok = a == b;
      else if (op === '!=' || op === '<>') ok = a != b;
      else if (op === '<') ok = a < b;
      else if (op === '>') ok = a > b;
      else if (op === '<=') ok = a <= b;
      else if (op === '>=') ok = a >= b;
      return { value: ok ? 1 : 0 };
    }
    m = /^lower\((.+)\)$/i.exec(expr);
    if (m) {
      const v = evalExpr(m[1], row, args, idx).value;
      return { value: v == null ? null : String(v).toLowerCase() };
    }
    m = /^COUNT\(\*\)$/i.exec(expr);
    if (m) return { value: row.__count };
    m = /^\((.+)\)$/.exec(expr);
    if (/^NOT NULL$/i.test(expr)) return { value: 0 };
    if (expr.includes('password_hash IS NOT NULL')) return { value: row.password_hash != null ? 1 : 0 };
    if (expr.includes('pin_hash IS NOT NULL')) return { value: row.pin_hash != null ? 1 : 0 };
    const lit = unquote(expr);
    if (lit !== expr || /^'/.test(expr) || /^-?\d/.test(expr) || /^null$/i.test(expr)) return { value: lit };
    if (Object.prototype.hasOwnProperty.call(row, expr)) return { value: row[expr] };
    if (!expr.includes('.')) {
      const dotted = expr;
      if (Object.prototype.hasOwnProperty.call(row, dotted)) return { value: row[dotted] };
    }
    return { value: null };
  }

  function splitKeyword(expr, kw) {
    const out = [];
    let cur = '';
    let depth = 0;
    let q = null;
    const up = expr;
    for (let i = 0; i < expr.length; i++) {
      const c = expr[i];
      if (q) { cur += c; if (c === q) q = null; continue; }
      if (c === "'" || c === '"') { q = c; cur += c; continue; }
      if (c === '(') depth++;
      if (c === ')') depth--;
      if (depth === 0 && expr.slice(i, i + kw.length).toUpperCase() === kw && /\s/.test(expr[i - 1] || ' ') && /\s/.test(expr[i + kw.length] || ' ')) {
        out.push(cur.trim());
        cur = '';
        i += kw.length - 1;
        continue;
      }
      cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function truth(v) { return !!v && v !== 0; }

  function matchWhere(row, where, args) {
    if (!where) return true;
    return truth(evalExpr(where, row, args, { i: 0 }).value);
  }

  function project(selectList, row) {
    if (selectList.trim() === '*') {
      const out = {};
      for (const [k, v] of Object.entries(row)) if (!k.includes('.') && k !== '__count') out[k] = v;
      return out;
    }
    const obj = {};
    const parts = [];
    for (const part of splitTop(selectList, ',')) {
      const star = /^(\w+)\.\*$/.exec(part.trim());
      if (star) {
        for (const k of Object.keys(row)) {
          if (k.startsWith(star[1] + '.')) parts.push(k + ' AS ' + k.slice(star[1].length + 1));
        }
        continue;
      }
      parts.push(part);
    }
    for (const part of parts) {
      const as = /^(.+?)\s+(?:AS\s+)?(\w+)$/i.exec(part) && !/^\w+(\.\w+)?$/.test(part.trim()) ? /^(.+?)\s+(?:AS\s+)?(\w+)$/i.exec(part) : /^(.+?)\s+AS\s+(\w+)$/i.exec(part);
      const expr = as ? as[1] : part;
      let name = as ? as[2] : expr.trim().split('.').pop();
      if (/^COUNT\(\*\)/i.test(expr.trim())) name = as ? as[2] : 'COUNT(*)';
      if (/\(.*\)/.test(expr) && !as) name = expr.trim();
      if (expr.includes('password_hash IS NOT NULL')) name = as ? as[2] : 'has_password';
      if (expr.includes('pin_hash IS NOT NULL')) name = as ? as[2] : 'has_pin';
      obj[name] = evalExpr(expr, row, [], { i: 0 }).value;
      if (expr.includes('password_hash IS NOT NULL')) obj[name] = row.password_hash != null ? 1 : 0;
      if (expr.includes('pin_hash IS NOT NULL')) obj[name] = row.pin_hash != null ? 1 : 0;
    }
    return obj;
  }

  function fromRows(fromSql) {
    const joins = fromSql.split(/\s+JOIN\s+/i);
    const base = /^(\w+)(?:\s+(\w+))?$/.exec(joins[0].trim());
    if (!base) throw new Error('bad from ' + fromSql);
    const baseAlias = base[2] || base[1];
    let rows = table(base[1]).rows.map((r) => qualify(r, baseAlias, base[1]));
    for (let j = 1; j < joins.length; j++) {
      const m = /^(\w+)(?:\s+(\w+))?\s+ON\s+(.+)$/i.exec(joins[j].trim());
      if (!m) throw new Error('bad join ' + joins[j]);
      const right = table(m[1]).rows;
      const next = [];
      for (const left of rows) {
        for (const rr of right) {
          const merged = { ...left, ...rr };
          // ON like s.id=p.session_id or u.id=s.user_id
          const on = m[3];
          const om = /^([\w.]+)\s*=\s*([\w.]+)$/.exec(on.trim());
          if (!om) throw new Error('bad on ' + on);
          const lv = merged[om[1].split('.').pop()];
          const rv = merged[om[2].split('.').pop()];
          // ambiguous column names across joins: resolve by alias if possible
          const leftVal = lookupAliased(left, rr, om[1], joins, base);
          const rightVal = lookupAliased(left, rr, om[2], joins, base);
          if (leftVal == rightVal) next.push({ ...left, ...qualify(rr, m[2] || m[1], m[1]) });
        }
      }
      rows = next;
    }
    return rows;
  }

  function lookupAliased(left, right, ref) {
    if (Object.prototype.hasOwnProperty.call(left, ref)) return left[ref];
    if (Object.prototype.hasOwnProperty.call(right, ref)) return right[ref];
    const col = ref.split('.').pop();
    if (Object.prototype.hasOwnProperty.call(right, col)) return right[col];
    return left[col];
  }

  function runSql(sql, args = []) {
    sql = sql.trim().replace(/;+\s*$/, '');
    if (!sql || sql.startsWith('--')) return { kind: 'noop' };
    if (/^PRAGMA\b/i.test(sql)) return { kind: 'noop' };
    if (/^CREATE\s+(UNIQUE\s+)?INDEX\b/i.test(sql)) return { kind: 'noop' };
    if (/^DROP\s+INDEX\b/i.test(sql)) return { kind: 'noop' };

    let m = /^CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?(\w+)\s*\(([\s\S]*)\)$/i.exec(sql);
    if (m) {
      const name = m[2];
      if (tables.has(name)) return { kind: 'noop' };
      const cols = [];
      for (const part of splitTop(m[3], ',')) {
        const cm = /^(\w+)\b/.exec(part.trim());
        if (!cm) continue;
        if (/^(PRIMARY|UNIQUE|FOREIGN|CHECK|CONSTRAINT)$/i.test(cm[1])) continue;
        cols.push(cm[1]);
      }
      tables.set(name, { cols, rows: [] });
      return { kind: 'noop' };
    }
    m = /^ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(\w+)/i.exec(sql);
    if (m) {
      const t = table(m[1]);
      if (t.cols.includes(m[2])) throw new Error('duplicate column name: ' + m[2]);
      t.cols.push(m[2]);
      for (const row of t.rows) if (!(m[2] in row)) row[m[2]] = null;
      return { kind: 'run', changes: 0 };
    }

    m = /^INSERT\s+(OR\s+IGNORE\s+)?INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]+?)\)(?:\s*ON\s+CONFLICT\s*\((\w+)\)\s*DO\s+UPDATE\s+SET\s+([\s\S]+))?$/i.exec(sql);
    if (m) {
      const ignore = !!m[1];
      const t = table(m[2]);
      const cols = splitTop(m[3], ',');
      const vals = splitTop(m[4], ',');
      const idx = { i: 0 };
      const row = {};
      for (const c of t.cols) row[c] = null;
      cols.forEach((c, i) => {
        const raw = vals[i].trim();
        row[c] = raw === '?' ? args[idx.i++] : unquote(raw);
        ensureCol(t, c);
      });
      const conflictCol = m[5];
      if (conflictCol) {
        const existing = t.rows.find((r) => r[conflictCol] === row[conflictCol]);
        if (existing) {
          for (const assign of splitTop(m[6], ',')) {
            const am = /^(\w+)\s*=\s*excluded\.(\w+)$/i.exec(assign.trim());
            if (am) existing[am[1]] = row[am[2]];
          }
          return { kind: 'run', changes: 1 };
        }
      }
      if (ignore) {
        const dup = t.rows.some((r) => (row.id != null && r.id === row.id) || (row.session_id != null && r.session_id === row.session_id));
        if (dup) return { kind: 'run', changes: 0 };
      }
      t.rows.push(row);
      return { kind: 'run', changes: 1 };
    }

    m = /^DELETE\s+FROM\s+(\w+)(?:\s+WHERE\s+([\s\S]+))?$/i.exec(sql);
    if (m) {
      const t = table(m[1]);
      const before = t.rows.length;
      t.rows = t.rows.filter((row) => !matchWhere(row, m[2], args));
      return { kind: 'run', changes: before - t.rows.length };
    }

    m = /^UPDATE\s+(\w+)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i.exec(sql);
    if (m) {
      const t = table(m[1]);
      let changes = 0;
      for (const row of t.rows) {
        if (!matchWhere(row, m[3], args)) continue;
        changes++;
        for (const assign of splitTop(m[2], ',')) {
          const am = /^(\w+)\s*=\s*([\s\S]+)$/.exec(assign.trim());
          if (!am) continue;
          const rhs = am[2].trim();
          if (rhs === '?') {
            // bind order is assignment placeholders then where placeholders; handled below poorly
          }
        }
      }
      // Re-evaluate assignments with correct placeholder order.
      const setParts = splitTop(m[2], ',');
      const setPlaceholders = setParts.reduce((n, p) => n + (p.match(/\?/g) || []).length, 0);
      const setArgs = args.slice(0, setPlaceholders);
      const whereArgs = args.slice(setPlaceholders);
      changes = 0;
      for (const row of t.rows) {
        if (!matchWhere(row, m[3], whereArgs)) continue;
        const idx = { i: 0 };
        for (const assign of setParts) {
          const am = /^(\w+)\s*=\s*([\s\S]+)$/.exec(assign.trim());
          if (!am) continue;
          ensureCol(t, am[1]);
          const rhs = am[2].trim();
          const sub = /^\(SELECT\s+MAX\((\w+)\)\s+FROM\s+(\w+)\s+WHERE\s+([\s\S]+)\)$/i.exec(rhs);
          if (sub) {
            const src = table(sub[2]).rows.filter((r) => {
              const cond = sub[3].replace(/(\w+)\.(\w+)/g, '$2');
              // sessions.user_id=users.id
              const cm = /^(\w+)\s*=\s*(\w+)$/.exec(cond.trim());
              if (!cm) return false;
              const a = r[cm[1]] ?? r[cm[2]];
              return r.user_id === row.id;
            });
            const vals = src.map((r) => r[sub[1]]).filter((v) => v != null);
            row[am[1]] = vals.length ? Math.max(...vals) : null;
          } else {
            row[am[1]] = evalExpr(rhs, row, setArgs, idx).value;
          }
        }
        changes++;
      }
      return { kind: 'run', changes };
    }

    m = /^SELECT\s+([\s\S]+?)\s+FROM\s+([\s\S]+)$/i.exec(sql);
    if (m) {
      let rest = m[2];
      let limit = null;
      const lm = /\s+LIMIT\s+(\d+)\s*$/i.exec(rest);
      if (lm) {
        limit = Number(lm[1]);
        rest = rest.slice(0, lm.index);
      }
      let where = '';
      let order = '';
      const wm = /\s+WHERE\s+/i.exec(rest);
      const om = /\s+ORDER\s+BY\s+/i.exec(rest);
      if (wm) {
        where = rest.slice(wm.index + wm[0].length);
        rest = rest.slice(0, wm.index);
        const om2 = /\s+ORDER\s+BY\s+/i.exec(where);
        if (om2) { order = where.slice(om2.index + om2[0].length); where = where.slice(0, om2.index); }
      } else if (om) {
        order = rest.slice(om.index + om[0].length);
        rest = rest.slice(0, om.index);
      }
      let rows = fromRows(rest.trim());
      if (/COUNT\(\*\)/i.test(m[1]) && !where) {
        rows = [{ __count: rows.length }];
      } else {
        rows = rows.filter((row) => matchWhere(row, where, args));
        if (/COUNT\(\*\)/i.test(m[1])) rows = [{ __count: rows.length }];
      }
      if (order) {
        const keys = splitTop(order, ',').map((k) => {
          const dm = /^([\w.]+)(?:\s+IS\s+NULL)?(?:\s+(ASC|DESC))?$/i.exec(k.trim());
          if (!dm) return { col: '', desc: false, nulls: false };
          return { col: dm[1].split('.').pop(), desc: (dm[2] || 'ASC').toUpperCase() === 'DESC', nulls: /IS\s+NULL/i.test(k) };
        });
        rows.sort((a, b) => {
          for (const k of keys) {
            if (k.nulls) {
              const an = a[k.col] == null ? 0 : 1;
              const bn = b[k.col] == null ? 0 : 1;
              if (an != bn) return an - bn;
              continue;
            }
            if (a[k.col] == b[k.col]) continue;
            const av = a[k.col] == null ? -Infinity : a[k.col];
            const bv = b[k.col] == null ? -Infinity : b[k.col];
            if (av < bv) return k.desc ? 1 : -1;
            if (av > bv) return k.desc ? -1 : 1;
          }
          return 0;
        });
      }
      if (limit != null) rows = rows.slice(0, limit);
      return { kind: 'select', rows: rows.map((row) => project(m[1], row)) };
    }
    throw new Error('unsupported sql: ' + sql.slice(0, 180));
  }

  return {
    exec(sql) {
      for (const stmt of splitStatements(sql)) runSql(stmt, []);
    },
    prepare(sql) {
      const stmt = {
        sql,
        args: [],
        bind(...args) { stmt.args = args; return stmt; },
        get() {
          const res = runSql(sql, stmt.args);
          return res.rows && res.rows.length ? res.rows[0] : undefined;
        },
        async first() {
          const res = runSql(sql, stmt.args);
          return res.rows && res.rows.length ? res.rows[0] : null;
        },
        async all() {
          const res = runSql(sql, stmt.args);
          return { results: res.rows || [], success: true };
        },
        async run(...params) {
          if (params.length) stmt.args = params;
          const res = runSql(sql, stmt.args);
          return { success: true, meta: { changes: res.changes || 0 } };
        },
      };
      return stmt;
    },
    async batch(statements) {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
  };
}
