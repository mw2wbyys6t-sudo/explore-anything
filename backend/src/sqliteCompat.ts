// Node.js 20 compatible synchronous SQLite facade backed by sql.js (WebAssembly).
// Mirrors the subset of the node:sqlite DatabaseSync API used by this project.
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type SqlJsDatabase } from 'sql.js';

const SQL = await initSqlJs();

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

type PlainRow = any;

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value;
  });
}

class CompatStatement {
  private readonly owner: DatabaseSync;
  private readonly sql: string;

  constructor(owner: DatabaseSync, sql: string) {
    this.owner = owner;
    this.sql = sql;
  }

  all(...params: unknown[]): PlainRow[] {
    const db = this.owner.raw;
    const stmt = db.prepare(this.sql);
    try {
      stmt.bind(normalizeParams(params));
      const rows: PlainRow[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  get(...params: unknown[]): PlainRow | undefined {
    const rows = this.all(...params);
    return rows[0];
  }

  run(...params: unknown[]): RunResult {
    const db = this.owner.raw;
    const stmt = db.prepare(this.sql);
    try {
      stmt.bind(normalizeParams(params));
      stmt.step();
    } finally {
      stmt.free();
    }
    const changes = db.getRowsModified();
    const idRows = db.exec('SELECT last_insert_rowid() AS id');
    const lastId = Number(idRows[0]?.values?.[0]?.[0] ?? 0);
    this.owner.markDirty();
    return { changes, lastInsertRowid: lastId };
  }
}

export class DatabaseSync {
  private readonly db: SqlJsDatabase;
  private readonly filePath: string | null;
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(filePath: string) {
    this.filePath = filePath === ':memory:' ? null : filePath;
    let existing: Uint8Array | undefined;
    if (this.filePath && fs.existsSync(this.filePath)) {
      existing = fs.readFileSync(this.filePath);
    }
    this.db = existing ? new SQL.Database(existing) : new SQL.Database();
  }

  get raw(): SqlJsDatabase {
    return this.db;
  }

  exec(sql: string): void {
    this.db.exec(sql);
    this.markDirty();
  }

  prepare(sql: string): CompatStatement {
    return new CompatStatement(this, sql);
  }

  close(): void {
    this.flush();
    this.db.close();
  }

  markDirty(): void {
    if (!this.filePath) return;
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 500);
    this.timer.unref?.();
  }

  flush(): void {
    if (!this.filePath || !this.dirty) return;
    this.dirty = false;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const data = this.db.export();
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, this.filePath);
  }
}
