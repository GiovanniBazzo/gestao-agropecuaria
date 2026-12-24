// Cotações de mercado da Visão geral, buscadas no servidor (um cache para todos os usuários) e guardadas no banco:
// a última leitura de cada fonte continua disponível se a fonte cair, e o histórico diário alimenta os gráficos.
// Fontes gratuitas, com crédito e link: Notícias Agrícolas (JSON público, cache de 5 minutos pedido nos termos de uso)
// e a página pública de cotações do Orelhano Agronegócios (consultada no máximo uma vez por hora).
import type { Express, Request, Response, NextFunction } from 'express';
type Wrap = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => void;
import { store } from './db.ts';
import {
  GRAOS_CBOT, NA_BASE, ORELHANO_COTACOES, lerBoiNA, lerGraoNA, lerOrelhano,
  type BoiBrasil, type ChaveGrao, type CotacaoGrao, type MercadoRS, type TabelaNA,
} from './shared/mercado.ts';

const AGENTE = 'Integrare/1.0 (+https://integrare-one.vercel.app)';
const MINUTO = 60_000;
/** Histórico de preços do Orelhano: só com autorização da fonte (ORELHANO_HISTORICO=1); sem ela, guarda a publicação atual e a anterior. */
const historicoOrelhano = () => process.env.ORELHANO_HISTORICO === '1';

async function baixar(url: string, tipo: 'json' | 'texto') {
  const r = await fetch(url, { headers: { 'User-Agent': AGENTE, Accept: tipo === 'json' ? 'application/json' : 'text/html' }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} respondeu ${r.status}`);
  return tipo === 'json' ? r.json() : r.text();
}
const tabelasNA = async (subsecao: string) => ((await baixar(`${NA_BASE}/cotacoes/${subsecao}.json`, 'json')) as { tabelas?: TabelaNA[] }).tabelas ?? [];

/** Consulta com validade em memória e uma única busca em andamento por fonte. */
const memoria = new Map<string, { em: number; valor: unknown }>();
const emAndamento = new Map<string, Promise<unknown>>();
async function comCache<T>(chave: string, validade: number, buscar: () => Promise<T>): Promise<{ valor: T; consultadoEm: number }> {
  const m = memoria.get(chave);
  if (m && Date.now() - m.em < validade) return { valor: m.valor as T, consultadoEm: m.em };
  let p = emAndamento.get(chave) as Promise<T> | undefined;
  if (!p) {
    p = buscar().finally(() => emAndamento.delete(chave));
    emAndamento.set(chave, p);
  }
  const valor = await p;
  const em = Date.now();
  memoria.set(chave, { em, valor });
  return { valor, consultadoEm: em };
}
const umAnoAtras = () => new Date(Date.now() - 400 * 86400_000).toISOString().slice(0, 10);

export function rotasMercado(app: Express, wrap: Wrap) {
  // ---- grãos: soja, milho e trigo em Chicago
  app.get(
    '/api/mercado/graos',
    wrap(async (_req, res) => {
      const itens = await Promise.all(
        GRAOS_CBOT.map(async (g) => {
          const chave = `grao:${g.chave}`;
          try {
            const { valor, consultadoEm } = await comCache(chave, 5 * MINUTO, async () => {
              const c = lerGraoNA(await tabelasNA(g.chave), g.chave as ChaveGrao);
              if (!c) throw new Error(`tabela de ${g.nome} em Chicago não encontrada`);
              await store.mercadoSalvar(chave, c.data.slice(0, 10), c);
              return c;
            });
            return { cotacao: valor, consultadoEm, desatualizado: false };
          } catch (e) {
            console.error('cotação indisponível:', g.chave, e instanceof Error ? e.message : e);
            const [ultima] = await store.mercadoUltimos<CotacaoGrao>(chave, 1);
            return ultima ? { cotacao: ultima.dados, consultadoEm: Date.parse(ultima.atualizado), desatualizado: true } : null;
          }
        }),
      );
      const historico: Record<string, { dia: string; preco: number; contrato: string }[]> = {};
      for (const g of GRAOS_CBOT)
        historico[g.chave] = (await store.mercadoLer<CotacaoGrao>(`grao:${g.chave}`, umAnoAtras())).map((r) => ({ dia: r.dia, preco: r.dados.preco, contrato: r.dados.contrato }));
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.json({ fonte: 'Notícias Agrícolas', itens: itens.filter(Boolean), historico });
    }),
  );

  // ---- boi gordo no Brasil (Cepea/Esalq, Scot Consultoria, Datagro via Notícias Agrícolas)
  app.get(
    '/api/mercado/boi',
    wrap(async (_req, res) => {
      const chave = 'boi:brasil';
      let dados: BoiBrasil | null = null, consultadoEm = 0, desatualizado = false;
      try {
        ({ valor: dados, consultadoEm } = await comCache(chave, 5 * MINUTO, async () => {
          const b = lerBoiNA(await tabelasNA('boi-gordo'));
          if (!b.cepea && !b.pracas && !b.estados) throw new Error('tabelas do boi gordo não encontradas');
          const dia = (b.cepea?.vista?.data || b.estados?.data || b.pracas?.data || new Date().toISOString()).slice(0, 10);
          await store.mercadoSalvar(chave, dia, b);
          return b;
        }));
      } catch (e) {
        console.error('boi gordo indisponível:', e instanceof Error ? e.message : e);
        const [ultima] = await store.mercadoUltimos<BoiBrasil>(chave, 1);
        if (ultima) [dados, consultadoEm, desatualizado] = [ultima.dados, Date.parse(ultima.atualizado), true];
      }
      const linhas = await store.mercadoLer<BoiBrasil>(chave, umAnoAtras());
      const historico = {
        cepea: linhas.filter((r) => r.dados.cepea?.vista?.valor).map((r) => ({ dia: r.dados.cepea!.vista!.data || r.dia, valor: r.dados.cepea!.vista!.valor! })),
        estados: linhas.map((r) => ({ dia: r.dia, boi: Object.fromEntries((r.dados.estados?.linhas ?? []).filter((e) => e.boi).map((e) => [e.uf, e.boi!])) })),
      };
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.json({ fonte: 'Notícias Agrícolas', dados, consultadoEm, desatualizado, historico });
    }),
  );

  // ---- mercado pecuário do RS (Orelhano Agronegócios)
  app.get(
    '/api/mercado/pecuaria-rs',
    wrap(async (_req, res) => {
      const chave = 'orelhano';
      let consultadoEm = 0, desatualizado = false;
      try {
        ({ consultadoEm } = await comCache(chave, 60 * MINUTO, async () => {
          const m = lerOrelhano(String(await baixar(ORELHANO_COTACOES, 'texto')));
          if (!m.grupos.length) throw new Error('tabelas de cotação não encontradas');
          await store.mercadoSalvar(chave, m.atualizado || new Date().toISOString().slice(0, 10), m);
          if (!historicoOrelhano()) await store.mercadoPodar(chave, 2);
          return m;
        }));
      } catch (e) {
        console.error('Orelhano indisponível:', e instanceof Error ? e.message : e);
        desatualizado = true;
      }
      // publicação atual e a anterior (para a variação); o histórico completo só com autorização
      const ultimas = await store.mercadoUltimos<MercadoRS>(chave, historicoOrelhano() ? 60 : 2);
      if (desatualizado && ultimas[0]) consultadoEm = Date.parse(ultimas[0].atualizado);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json({
        fonte: 'Orelhano Agronegócios',
        dados: ultimas[0]?.dados ?? null,
        anterior: ultimas[1]?.dados ?? null,
        historico: historicoOrelhano() ? ultimas.map((r) => ({ dia: r.dia, dados: r.dados })).reverse() : [],
        historicoAtivo: historicoOrelhano(),
        consultadoEm,
        desatualizado,
      });
    }),
  );
}
