// Camada de dados com dois motores:
//  - DATABASE_URL=mysql://...  → TiDB Cloud (ou qualquer MySQL), usado em produção.
//  - sem DATABASE_URL          → SQLite embutido no Node (node:sqlite), para rodar local sem instalar nada.
// O resto do backend só conhece o objeto `store`, que é igual para os dois.
import { AsyncLocalStorage } from 'node:async_hooks';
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

type Row = Record<string, unknown>;
type Param = string | number | null;

/** O mínimo que cada motor precisa oferecer. */
interface Exec {
  all(sql: string, params?: Param[]): Promise<Row[]>;
  /** Retorna quantas linhas foram afetadas. */
  run(sql: string, params?: Param[]): Promise<number>;
}
interface Driver extends Exec {
  name: 'sqlite' | 'tidb';
  transaction<T>(fn: (tx: Exec) => Promise<T>): Promise<T>;
}

// Datas em ISO com milissegundos: ordenam como texto e são iguais nos dois bancos.
const now = () => new Date().toISOString();

// ---------------------------------------------------------------- SQLite (local)
async function sqliteDriver(): Promise<Driver> {
  const { DatabaseSync } = await import('node:sqlite');
  const file = resolve(process.env.SQLITE_PATH ?? 'data/local.db');
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      nome TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS farms (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      nome TEXT NOT NULL,
      propriedade TEXT NOT NULL DEFAULT '{}',
      safras TEXT NOT NULL DEFAULT '[]',
      safra_ativa TEXT NOT NULL DEFAULT '',
      logo TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS farms_user ON farms(user_id);
    CREATE TABLE IF NOT EXISTS records (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL,
      section TEXT NOT NULL,
      data TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS records_farm_section ON records(farm_id, section);
    CREATE TABLE IF NOT EXISTS mercado (
      chave TEXT NOT NULL,
      dia TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (chave, dia)
    );
  `);
  const exec: Exec = {
    async all(sql, params = []) {
      return db.prepare(sql).all(...params) as Row[];
    },
    async run(sql, params = []) {
      return Number(db.prepare(sql).run(...params).changes);
    },
  };
  // Uma conexão só: as transações entram em fila para não se misturarem.
  let fila: Promise<unknown> = Promise.resolve();
  return {
    name: 'sqlite',
    ...exec,
    transaction(fn) {
      const vez = fila.then(async () => {
        db.exec('BEGIN');
        try {
          const r = await fn(exec);
          db.exec('COMMIT');
          return r;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      });
      fila = vez.catch(() => {});
      return vez;
    },
  };
}

// ---------------------------------------------------------------- TiDB / MySQL (produção)
async function tidbDriver(url: string): Promise<Driver> {
  const mysql = await import('mysql2/promise');
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  const database = decodeURIComponent(u.pathname.slice(1)) || 'integrare';
  if (!/^\w+$/.test(database)) throw new Error('Nome de banco inválido na DATABASE_URL.');
  const base = {
    host: u.hostname,
    port: Number(u.port || 4000),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    // O TiDB Cloud exige TLS; o certificado é público, o Node já confia nele.
    ssl: local || process.env.DB_SSL === 'false' ? undefined : { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  };
  // Cria o banco se ainda não existir (dispensa o SQL Editor do TiDB).
  const boot = await mysql.createConnection(base);
  await boot.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
  await boot.end();
  const pool = mysql.createPool({
    ...base,
    database,
    connectionLimit: Number(process.env.DB_POOL ?? 5),
    waitForConnections: true,
    enableKeepAlive: true,
    connectTimeout: 10_000,
    // fecha conexões paradas antes que o TiDB ou a rede as derrubem sem avisar
    maxIdle: 1,
    idleTimeout: 60_000,
  });
  type Q = Pick<typeof pool, 'query'>;
  // Fora de transação, uma conexão que caiu é trocada por outra e a consulta é repetida uma vez.
  const QUEDA = ['ETIMEDOUT', 'ECONNRESET', 'EPIPE', 'PROTOCOL_CONNECTION_LOST', 'ECONNREFUSED'];
  const tentar = async <T,>(fn: () => Promise<T>, repetir: boolean): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (!repetir || !QUEDA.includes((e as { code?: string })?.code ?? '')) throw e;
      return fn();
    }
  };
  const execOn = (c: Q, repetir = false): Exec => ({
    async all(sql, params = []) {
      const [rows] = await tentar(() => c.query(sql, params), repetir);
      return rows as Row[];
    },
    async run(sql, params = []) {
      const [res] = await tentar(() => c.query(sql, params), repetir);
      return (res as { affectedRows: number }).affectedRows;
    },
  });
  const ddl = [
    `CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(36) PRIMARY KEY,
      email VARCHAR(255) NOT NULL UNIQUE,
      nome VARCHAR(255) NOT NULL DEFAULT '',
      password_hash VARCHAR(100) NOT NULL,
      created_at VARCHAR(30) NOT NULL DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS farms (
      id VARCHAR(36) PRIMARY KEY,
      user_id VARCHAR(36) NOT NULL,
      nome VARCHAR(255) NOT NULL,
      propriedade TEXT NOT NULL,
      safras TEXT NOT NULL,
      safra_ativa VARCHAR(20) NOT NULL DEFAULT '',
      logo MEDIUMTEXT NOT NULL,
      created_at VARCHAR(30) NOT NULL DEFAULT '',
      updated_at VARCHAR(30) NOT NULL DEFAULT '',
      INDEX farms_user (user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS records (
      id VARCHAR(36) PRIMARY KEY,
      farm_id VARCHAR(36) NOT NULL,
      section VARCHAR(40) NOT NULL,
      data MEDIUMTEXT NOT NULL,
      version INT NOT NULL DEFAULT 1,
      created_at VARCHAR(30) NOT NULL DEFAULT '',
      updated_at VARCHAR(30) NOT NULL DEFAULT '',
      INDEX records_farm_section (farm_id, section)
    )`,
    // cotações de mercado (comuns a todos os usuários): última leitura de cada fonte e histórico diário
    `CREATE TABLE IF NOT EXISTS mercado (
      chave VARCHAR(80) NOT NULL,
      dia VARCHAR(10) NOT NULL,
      dados MEDIUMTEXT NOT NULL,
      atualizado VARCHAR(30) NOT NULL DEFAULT '',
      PRIMARY KEY (chave, dia)
    )`,
  ];
  for (const sql of ddl) await pool.query(sql);
  return {
    name: 'tidb',
    ...execOn(pool, true),
    async transaction(fn) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const r = await fn(execOn(conn));
        await conn.commit();
        return r;
      } catch (e) {
        await conn.rollback().catch(() => {});
        throw e;
      } finally {
        conn.release();
      }
    },
  };
}

// Aceita a string colada com aspas ou espaços em volta.
const url = process.env.DATABASE_URL?.trim().replace(/^["']|["']$/g, '').trim();
function criarDriver(): Promise<Driver> {
  return url && /^mysql:\/\//.test(url)
    ? tidbDriver(url)
    : process.env.VERCEL
      ? Promise.reject(
          Object.assign(
            new Error(
              url
                ? 'DATABASE_URL inválida: precisa começar com mysql://'
                : 'DATABASE_URL não definida nas Environment Variables do Vercel.',
            ),
            { code: url ? 'DATABASE_URL_INVALIDA' : 'DATABASE_URL_AUSENTE' },
          ),
        )
      : sqliteDriver();
}
// Conecta na primeira consulta. Se falhar (ex.: rede instável na partida do servidor),
// a próxima requisição tenta de novo em vez de ficar presa no erro para sempre.
let driverAtual: Promise<Driver> | null = null;
function driverReady(): Promise<Driver> {
  if (!driverAtual) {
    const p = criarDriver();
    driverAtual = p;
    p.then(
      (d) => console.log(`Banco: ${d.name === 'tidb' ? 'TiDB/MySQL' : 'SQLite local'}`),
      (e) => {
        console.error('Falha ao conectar no banco:', e instanceof Error ? e.message : e);
        if (driverAtual === p) driverAtual = null;
      },
    );
  }
  return driverAtual;
}
driverReady().catch(() => {});
export const dbName = () => driverReady().then((d) => d.name);

// Dentro de store.transaction, as consultas usam a conexão da transação.
const txContext = new AsyncLocalStorage<Exec>();
async function q(): Promise<Exec> {
  return txContext.getStore() ?? (await driverReady());
}
async function one(sql: string, params: Param[]) {
  return (await (await q()).all(sql, params))[0];
}

const toFarm = (r: Row): Farm => ({
  id: String(r.id),
  user_id: String(r.user_id),
  nome: String(r.nome),
  propriedade: JSON.parse(String(r.propriedade || '{}')),
  safras: JSON.parse(String(r.safras || '[]')),
  safra_ativa: String(r.safra_ativa ?? ''),
  logo: String(r.logo ?? ''),
  updated_at: String(r.updated_at ?? ''),
});
const toRecord = (r: Row): StoredRecord => ({
  id: String(r.id),
  farm_id: String(r.farm_id),
  section: String(r.section),
  data: JSON.parse(String(r.data)),
  version: Number(r.version),
  updated_at: String(r.updated_at ?? ''),
});
const toUser = (r: Row | undefined): User | undefined =>
  r && { id: String(r.id), email: String(r.email), nome: String(r.nome), password_hash: String(r.password_hash) };

export const store = {
  // ---- usuários
  async createUser(email: string, nome: string, password_hash: string): Promise<User> {
    const id = randomUUID();
    await (await q()).run('INSERT INTO users (id, email, nome, password_hash, created_at) VALUES (?, ?, ?, ?, ?)', [
      id, email, nome, password_hash, now(),
    ]);
    return { id, email, nome, password_hash };
  },
  async userByEmail(email: string) {
    return toUser(await one('SELECT * FROM users WHERE email = ?', [email]));
  },
  async userById(id: string) {
    return toUser(await one('SELECT * FROM users WHERE id = ?', [id]));
  },

  // ---- propriedades
  async farms(userId: string): Promise<Farm[]> {
    return (await (await q()).all('SELECT * FROM farms WHERE user_id = ? ORDER BY created_at, id', [userId])).map(toFarm);
  },
  async farm(userId: string, farmId: string): Promise<Farm | undefined> {
    const r = await one('SELECT * FROM farms WHERE id = ? AND user_id = ?', [farmId, userId]);
    return r && toFarm(r);
  },
  async createFarm(userId: string, f: Partial<Farm>): Promise<Farm> {
    const id = randomUUID();
    const t = now();
    await (await q()).run(
      'INSERT INTO farms (id, user_id, nome, propriedade, safras, safra_ativa, logo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, userId, f.nome ?? 'Minha propriedade', JSON.stringify(f.propriedade ?? {}), JSON.stringify(f.safras ?? []), f.safra_ativa ?? '', f.logo ?? '', t, t],
    );
    return (await this.farm(userId, id))!;
  },
  async updateFarm(userId: string, farmId: string, f: Partial<Farm>): Promise<Farm | undefined> {
    const cur = await this.farm(userId, farmId);
    if (!cur) return;
    const next = { ...cur, ...f };
    await (await q()).run(
      'UPDATE farms SET nome = ?, propriedade = ?, safras = ?, safra_ativa = ?, logo = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [next.nome, JSON.stringify(next.propriedade), JSON.stringify(next.safras), next.safra_ativa, next.logo, now(), farmId, userId],
    );
    return this.farm(userId, farmId);
  },
  async deleteFarm(userId: string, farmId: string) {
    return this.transaction(async () => {
      if (!(await this.farm(userId, farmId))) return false;
      await (await q()).run('DELETE FROM records WHERE farm_id = ?', [farmId]);
      return (await (await q()).run('DELETE FROM farms WHERE id = ? AND user_id = ?', [farmId, userId])) > 0;
    });
  },

  // ---- registros
  async records(farmId: string): Promise<StoredRecord[]> {
    return (await (await q()).all('SELECT * FROM records WHERE farm_id = ? ORDER BY created_at, id', [farmId])).map(toRecord);
  },
  async record(farmId: string, id: string): Promise<StoredRecord | undefined> {
    const r = await one('SELECT * FROM records WHERE farm_id = ? AND id = ?', [farmId, id]);
    return r && toRecord(r);
  },
  async insertRecord(farmId: string, section: string, data: Rec, id: string = randomUUID()): Promise<StoredRecord> {
    const { id: _ignored, ...rest } = data;
    const t = now();
    await (await q()).run(
      'INSERT INTO records (id, farm_id, section, data, version, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
      [id, farmId, section, JSON.stringify(rest), t, t],
    );
    return (await this.record(farmId, id))!;
  },
  /** Atualização com controle otimista: falha se a versão mudou. */
  async updateRecord(farmId: string, id: string, data: Rec, version: number): Promise<StoredRecord | 'conflict' | undefined> {
    const { id: _ignored, ...rest } = data;
    const changed = await (await q()).run(
      'UPDATE records SET data = ?, version = version + 1, updated_at = ? WHERE farm_id = ? AND id = ? AND version = ?',
      [JSON.stringify(rest), now(), farmId, id, version],
    );
    if (changed === 0) return (await this.record(farmId, id)) ? 'conflict' : undefined;
    return this.record(farmId, id);
  },
  async deleteRecord(farmId: string, id: string) {
    return (await (await q()).run('DELETE FROM records WHERE farm_id = ? AND id = ?', [farmId, id])) > 0;
  },
  async deleteAllRecords(farmId: string) {
    await (await q()).run('DELETE FROM records WHERE farm_id = ?', [farmId]);
  },
  // ---- cotações de mercado (uma linha por fonte e dia)
  async mercadoSalvar(chave: string, dia: string, dados: unknown) {
    await this.transaction(async () => {
      await (await q()).run('DELETE FROM mercado WHERE chave = ? AND dia = ?', [chave, dia]);
      await (await q()).run('INSERT INTO mercado (chave, dia, dados, atualizado) VALUES (?, ?, ?, ?)', [chave, dia, JSON.stringify(dados), now()]);
    });
  },
  /** Linhas da fonte a partir de `desde` (AAAA-MM-DD), da mais antiga para a mais nova. */
  async mercadoLer<T>(chave: string, desde = ''): Promise<{ dia: string; dados: T; atualizado: string }[]> {
    const rows = await (await q()).all('SELECT dia, dados, atualizado FROM mercado WHERE chave = ? AND dia >= ? ORDER BY dia', [chave, desde]);
    return rows.map((r) => ({ dia: String(r.dia), dados: JSON.parse(String(r.dados)) as T, atualizado: String(r.atualizado ?? '') }));
  },
  async mercadoUltimos<T>(chave: string, n: number): Promise<{ dia: string; dados: T; atualizado: string }[]> {
    const rows = await (await q()).all('SELECT dia, dados, atualizado FROM mercado WHERE chave = ? ORDER BY dia DESC LIMIT ?', [chave, n]);
    return rows.map((r) => ({ dia: String(r.dia), dados: JSON.parse(String(r.dados)) as T, atualizado: String(r.atualizado ?? '') }));
  },
  /** Mantém só as `manter` linhas mais recentes da fonte. */
  async mercadoPodar(chave: string, manter: number) {
    const dias = (await this.mercadoUltimos(chave, manter)).map((r) => r.dia);
    if (dias.length < manter) return;
    await (await q()).run('DELETE FROM mercado WHERE chave = ? AND dia < ?', [chave, dias[dias.length - 1]]);
  },
  /** Tudo que rodar dentro de `fn` vai junto (commit) ou é desfeito (rollback). */
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (txContext.getStore()) return fn(); // já estamos numa transação
    const driver = await driverReady();
    return driver.transaction((tx) => txContext.run(tx, fn));
  },
};
