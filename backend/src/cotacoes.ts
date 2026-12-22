// Cotações agrícolas da CBOT (soja, milho e trigo).
// Fonte: API Ninjas — o plano pago entrega soja, milho e trigo com até 15 minutos de atraso (o gratuito não inclui grãos
// nem permite uso comercial). Sem a chave COTACOES_API_KEY o painel mostra só o acesso ao Investing.com.
// A última cotação válida fica guardada e volta marcada como desatualizada quando a fonte falha.
import type { Express, Request, Response } from 'express';
import { COMMODITIES, PERIODOS_COTACAO, vencimentoContrato, type Cotacao, type PeriodoCotacao } from './shared/index.ts';

const chave = () => process.env.COTACOES_API_KEY?.trim() ?? '';
const FONTE = { nome: 'API Ninjas (dados da CME/CBOT)', atraso: 'cotações com até 15 minutos de atraso, não em tempo real' };
let cacheCotacoes: { em: number; dados: Cotacao[] } | null = null;
const cacheHistorico = new Map<string, { em: number; dados: { t: number; v: number }[] }>();

async function ninjas<T>(caminho: string): Promise<T> {
  const base = process.env.COTACOES_API_URL?.trim() || 'https://api.api-ninjas.com';
  const r = await fetch(`${base}${caminho}`, { headers: { 'X-Api-Key': chave(), Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`API Ninjas ${r.status}`);
  return (await r.json()) as T;
}
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function consultar(): Promise<Cotacao[]> {
  return Promise.all(
    COMMODITIES.map(async (c): Promise<Cotacao> => {
      const j = await ninjas<Record<string, unknown>>(`/v1/commodityprice?name=${c.chave}`);
      // a tela usa centavos de dólar por bushel (US¢/bu), como na bolsa
      const fator = j.currency_unit === 'USD' ? 100 : 1;
      const p = num(j.price);
      if (p === null) throw new Error('cotação sem preço');
      const preco = p * fator;
      const anterior = num(j.previous_close) !== null ? num(j.previous_close)! * fator : null;
      const variacao = num(j.change_24h) !== null ? num(j.change_24h)! * fator : anterior !== null ? preco - anterior : null;
      const base = anterior ?? (variacao !== null ? preco - variacao : null);
      return {
        chave: c.chave,
        preco,
        anterior,
        variacao,
        variacaoPct: num(j.change_24h_percent) ?? (variacao !== null && base ? (variacao / base) * 100 : null),
        atualizado: num(j.updated) ?? Math.floor(Date.now() / 1000),
        contrato: String(j.futures_contract ?? ''),
        vencimento: vencimentoContrato(String(j.futures_contract ?? ''), String(j.futures_contract_month ?? '')),
      };
    }),
  );
}

export function rotasCotacoes(app: Express, wrap: (fn: (req: Request, res: Response) => unknown) => unknown, erro: (status: number, msg: string) => Error) {
  app.get(
    '/api/cotacoes',
    wrap(async (req, res) => {
      if (!chave()) return res.json({ configurado: false, fonte: FONTE, cotacoes: [] });
      const forcar = req.query.atualizar === '1';
      const validade = forcar ? 60_000 : 5 * 60_000;
      if (cacheCotacoes && Date.now() - cacheCotacoes.em < validade) return res.json({ configurado: true, fonte: FONTE, cotacoes: cacheCotacoes.dados, consultadoEm: cacheCotacoes.em });
      try {
        cacheCotacoes = { em: Date.now(), dados: await consultar() };
        res.json({ configurado: true, fonte: FONTE, cotacoes: cacheCotacoes.dados, consultadoEm: cacheCotacoes.em });
      } catch (e) {
        console.error('cotações indisponíveis:', e instanceof Error ? e.message : e);
        if (cacheCotacoes) return res.json({ configurado: true, fonte: FONTE, cotacoes: cacheCotacoes.dados, consultadoEm: cacheCotacoes.em, desatualizado: true });
        throw erro(503, 'Não foi possível consultar as cotações agora.');
      }
    }) as never,
  );
  app.get(
    '/api/cotacoes/historico',
    wrap(async (req, res) => {
      const c = COMMODITIES.find((x) => x.chave === req.query.ativo);
      const p = PERIODOS_COTACAO[String(req.query.periodo) as PeriodoCotacao];
      if (!c || !p) throw erro(400, 'Commodity ou período inválido.');
      if (!chave()) throw erro(503, 'Fonte de cotações não configurada.');
      const k = `${c.chave}|${req.query.periodo}`;
      const cache = cacheHistorico.get(k);
      if (cache && Date.now() - cache.em < 30 * 60_000) return res.json({ pontos: cache.dados });
      try {
        const inicio = Math.floor(Date.now() / 1000) - p.segundos;
        const velas = await ninjas<{ close: number; time: number }[]>(`/v1/commoditypricehistorical?name=${c.chave}&period=${p.intervalo}&start=${inicio}`);
        const dados = velas
          .filter((x) => Number.isFinite(x.close) && Number.isFinite(x.time))
          .map((x) => ({ t: x.time, v: x.close }))
          .sort((a, b) => a.t - b.t);
        cacheHistorico.set(k, { em: Date.now(), dados });
        res.json({ pontos: dados });
      } catch (e) {
        console.error('histórico de cotação indisponível:', e instanceof Error ? e.message : e);
        if (cache) return res.json({ pontos: cache.dados, desatualizado: true });
        throw erro(503, 'Não foi possível consultar o histórico agora.');
      }
    }) as never,
  );
}
