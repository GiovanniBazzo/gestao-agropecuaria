// Camada de dados. Local: SQLite embutido no Node (node:sqlite), sem instalar nada.
// Para produção (TiDB/MySQL), basta implementar a mesma interface `Store`.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Rec } from './shared/index.ts';

export interface User {
  id: string;
  email: string;
  nome: string;
  password_hash: string;
}
export interface Farm {
  id: string;
  user_id: string;
  nome: string;
  propriedade: Record<string, unknown>;
  safras: string[];
  safra_ativa: string;
  logo: string;
  updated_at: string;
}
export interface StoredRecord {
  id: string;
  farm_id: string;
  section: string;
  data: Rec;
  version: number;
  updated_at: string;
}

const file = resolve(process.env.SQLITE_PATH ?? 'data/local.db');
mkdirSync(dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    nome TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS farms (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    propriedade TEXT NOT NULL DEFAULT '{}',
    safras TEXT NOT NULL DEFAULT '[]',
    safra_ativa TEXT NOT NULL DEFAULT '',
    logo TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS farms_user ON farms(user_id);
  CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY,
    farm_id TEXT NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
    section TEXT NOT NULL,
    data TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS records_farm_section ON records(farm_id, section);
`);

type Row = Record<string, unknown>;
const toFarm = (r: Row): Farm => ({
  ...(r as unknown as Farm),
  propriedade: JSON.parse(String(r.propriedade)),
  safras: JSON.parse(String(r.safras)),
});
const toRecord = (r: Row): StoredRecord => ({
  ...(r as unknown as StoredRecord),
  data: JSON.parse(String(r.data)),
});

export const store = {
  // ---- usuários
  createUser(email: string, nome: string, password_hash: string): User {
    const id = randomUUID();
    db.prepare('INSERT INTO users (id, email, nome, password_hash) VALUES (?, ?, ?, ?)').run(id, email, nome, password_hash);
    return { id, email, nome, password_hash };
  },
  userByEmail(email: string): User | undefined {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(email) as User | undefined;
  },
  userById(id: string): User | undefined {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
  },

  // ---- propriedades
  farms(userId: string): Farm[] {
    return (db.prepare('SELECT * FROM farms WHERE user_id = ? ORDER BY created_at').all(userId) as Row[]).map(toFarm);
  },
  farm(userId: string, farmId: string): Farm | undefined {
    const r = db.prepare('SELECT * FROM farms WHERE id = ? AND user_id = ?').get(farmId, userId) as Row | undefined;
    return r && toFarm(r);
  },
  createFarm(userId: string, f: Partial<Farm>): Farm {
    const id = randomUUID();
    db.prepare(
      'INSERT INTO farms (id, user_id, nome, propriedade, safras, safra_ativa, logo) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, userId, f.nome ?? 'Minha propriedade', JSON.stringify(f.propriedade ?? {}), JSON.stringify(f.safras ?? []), f.safra_ativa ?? '', f.logo ?? '');
    return this.farm(userId, id)!;
  },
  updateFarm(userId: string, farmId: string, f: Partial<Farm>): Farm | undefined {
    const cur = this.farm(userId, farmId);
    if (!cur) return;
    const next = { ...cur, ...f };
    db.prepare(
      "UPDATE farms SET nome = ?, propriedade = ?, safras = ?, safra_ativa = ?, logo = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?",
    ).run(next.nome, JSON.stringify(next.propriedade), JSON.stringify(next.safras), next.safra_ativa, next.logo, farmId, userId);
    return this.farm(userId, farmId);
  },
  deleteFarm(userId: string, farmId: string) {
    return db.prepare('DELETE FROM farms WHERE id = ? AND user_id = ?').run(farmId, userId).changes > 0;
  },

  // ---- registros
  records(farmId: string): StoredRecord[] {
    return (db.prepare('SELECT * FROM records WHERE farm_id = ? ORDER BY created_at').all(farmId) as Row[]).map(toRecord);
  },
  record(farmId: string, id: string): StoredRecord | undefined {
    const r = db.prepare('SELECT * FROM records WHERE farm_id = ? AND id = ?').get(farmId, id) as Row | undefined;
    return r && toRecord(r);
  },
  insertRecord(farmId: string, section: string, data: Rec, id: string = randomUUID()): StoredRecord {
    const { id: _ignored, ...rest } = data;
    db.prepare('INSERT INTO records (id, farm_id, section, data) VALUES (?, ?, ?, ?)').run(id, farmId, section, JSON.stringify(rest));
    return this.record(farmId, id)!;
  },
  /** Atualização com controle otimista: falha se a versão mudou. */
  updateRecord(farmId: string, id: string, data: Rec, version: number): StoredRecord | 'conflict' | undefined {
    const { id: _ignored, ...rest } = data;
    const res = db
      .prepare(
        "UPDATE records SET data = ?, version = version + 1, updated_at = datetime('now') WHERE farm_id = ? AND id = ? AND version = ?",
      )
      .run(JSON.stringify(rest), farmId, id, version);
    if (res.changes === 0) return this.record(farmId, id) ? 'conflict' : undefined;
    return this.record(farmId, id);
  },
  deleteRecord(farmId: string, id: string) {
    return db.prepare('DELETE FROM records WHERE farm_id = ? AND id = ?').run(farmId, id).changes > 0;
  },
  deleteAllRecords(farmId: string) {
    db.prepare('DELETE FROM records WHERE farm_id = ?').run(farmId);
  },
  transaction<T>(fn: () => T): T {
    db.exec('BEGIN');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  },
};
