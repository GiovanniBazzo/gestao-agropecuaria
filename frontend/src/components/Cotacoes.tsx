// Painel "Mercado de grãos" da Visão geral: soja (ZS), milho (ZC) e trigo (ZW) na Bolsa de Chicago (CBOT).
// Valores: JSON público e gratuito do Notícias Agrícolas (dados do CME Group), exibidos com o visual do Integrare.
// Tempo real: widget oficial do Investing.com ("Quadro de resumo técnico"), incorporado sem alterações, com o crédito exigido.
// Nenhum CFD nem valor estimado: sem conexão, aparece a última cotação guardada, marcada como desatualizada.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { INVESTING_GRAOS, NA_COTACOES, mercadoCbotAberto, type CotacaoGrao } from '@agro/shared';
import { api } from '../api.ts';
import { Panel, Tabs } from './ui.tsx';
import { SerieTempoChart } from './charts.tsx';

const PERIODOS = [
  ['7', '7 dias'],
  ['30', '30 dias'],
  ['180', '6 meses'],
  ['365', '1 ano'],
] as const;
type Periodo = (typeof PERIODOS)[number][0];
/** Widget oficial do Investing.com com os grãos de Chicago (exige exatamente 7 instrumentos por aba). */
const INVESTING_WIDGET = 'https://ssltsw.investing.com?lang=12&forex=&commodities=8916,8918,8917,8919,8915,13916,961618&indices=&stocks=&tabs=2';

export const dec = (v: number, casas = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const sinal = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '');
/** Alta (verde), queda (vermelho) ou estável (cinza). */
export const tom = (v: number | null | undefined) => (v === null || v === undefined || Math.abs(v) < 1e-9 ? 'estavel' : v > 0 ? 'alta' : 'queda');
export const dataHora = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}` : s;
};
const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const vencimento = (v: string) => (v ? `${NOMES_MES[Number(v.slice(5, 7)) - 1]}/${v.slice(0, 4)}` : '');
/** Dias corridos desde a data da fonte (Brasília). */
const diasDesde = (s: string) => (Date.now() - Date.parse(s.replace(' ', 'T') + '-03:00')) / 86400_000;

export function IconeExterno() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}
export const LinkExterno = ({ href, children, rotulo }: { href: string; children: React.ReactNode; rotulo?: string }) => (
  <a className="link-externo" href={href} target="_blank" rel="noopener noreferrer" aria-label={rotulo}>
    {children} <IconeExterno />
  </a>
);

function CartaoGrao({ c, desatualizado, historico, periodo }: { c: CotacaoGrao; desatualizado: boolean; historico: { dia: string; preco: number; contrato: string }[]; periodo: Periodo }) {
  const desde = new Date(Date.now() - Number(periodo) * 86400_000).toISOString().slice(0, 10);
  const pontos = historico.filter((p) => p.dia >= desde).map((p) => ({ dia: p.dia, valor: p.preco }));
  const trocouContrato = new Set(historico.filter((p) => p.dia >= desde).map((p) => p.contrato)).size > 1;
  const antiga = diasDesde(c.data) > 4; // fins de semana e feriados: mais de 4 dias sem pregão indica atraso da fonte
  const t = tom(c.variacao);
  return (
    <div className={'cotacao-item ' + t}>
      <div className="cotacao-item-topo">
        <strong>{c.nome}</strong>
        <small className="muted">CBOT {c.simbolo}</small>
        <span className={'cotacao-tipo ' + c.tipo}>{c.tipo === 'fechamento' ? 'Fechamento' : 'Intradiária'}</span>
      </div>
      <div className="cotacao-valor">
        <span className="cotacao-preco">{dec(c.preco)}</span>
        <small>US¢/bu</small>
      </div>
      <div className="cotacao-var">
        {c.variacao === null ? 'variação não informada' : `${sinal(c.variacao)}${dec(Math.abs(c.variacao))} ¢`}
        {c.variacaoPct !== null && ` (${sinal(c.variacaoPct)}${dec(Math.abs(c.variacaoPct))}%)`}
      </div>
      <small className="muted">
        Contrato {c.contrato}
        {c.vencimento ? ` · vencimento ${vencimento(c.vencimento)}` : ''}
      </small>
      <small className={desatualizado || antiga ? 'cotacao-atraso' : 'muted'}>
        Cotação de {dataHora(c.data)} (Brasília){desatualizado ? ' · sem conexão com a fonte: última cotação guardada' : antiga ? ' · sem atualização recente na fonte' : ''}
      </small>
      <div className="cotacao-grafico-mini">
        {pontos.length >= 2 ? (
          <SerieTempoChart compacto titulo={`Evolução de ${c.nome} em Chicago`} formato={(v) => dec(v)} series={[{ id: c.chave, rotulo: c.nome, cor: t === 'queda' ? '#B0362A' : t === 'alta' ? '#1F7A4A' : '#6B7A70', pontos }]} />
        ) : (
          <p className="muted small">Histórico em formação: o Integrare guarda uma cotação por dia para montar o gráfico.</p>
        )}
        {trocouContrato && <small className="muted">O período inclui troca do contrato de referência.</small>}
      </div>
      <div className="cotacao-item-rodape">
        <LinkExterno href={c.investing} rotulo={`${c.nome} no Investing.com (abre em nova aba)`}>Investing.com</LinkExterno>
        <LinkExterno href={c.link} rotulo={`${c.nome} em Chicago no Notícias Agrícolas (abre em nova aba)`}>Notícias Agrícolas</LinkExterno>
      </div>
    </div>
  );
}

export function CotacoesAgricolas() {
  const q = useQuery({ queryKey: ['mercado', 'graos'], queryFn: api.mercadoGraos, refetchInterval: 5 * 60_000, staleTime: 4 * 60_000, retry: 1 });
  const [periodo, setPeriodo] = useState<Periodo>('30');
  const [tempoReal, setTempoReal] = useState(false);
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const aberto = mercadoCbotAberto(agora);
  const itens = q.data?.itens ?? [];
  const fontes = [...new Set(itens.map((i) => i.cotacao.fonteOriginal))].join(', ') || 'CME Group';
  return (
    <Panel
      title="Mercado de grãos — Bolsa de Chicago"
      className="cotacoes-painel"
      aside={
        <div className="cotacoes-topo">
          <span className={'cotacoes-mercado ' + (aberto ? 'aberto' : 'fechado')} title="Pregão eletrônico dos grãos na CBOT (horário de Chicago); feriados americanos não são considerados">
            Mercado {aberto ? 'aberto' : 'fechado'}
          </span>
          <button type="button" className="btn texto" onClick={() => void q.refetch()} disabled={q.isFetching}>
            {q.isFetching ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
      }
    >
      <div className="cotacoes-cabecalho">
        <p className="cotacoes-bolsa muted small">Contrato futuro de referência (primeiro vencimento) · centavos de dólar por bushel (US¢/bu)</p>
        <Tabs<Periodo> label="Período do gráfico" value={periodo} onChange={setPeriodo} options={PERIODOS.map(([v, r]) => [v, r] as [Periodo, string])} />
      </div>
      {q.isLoading && <p className="muted small">Carregando cotações…</p>}
      {q.isError && !q.data && <p className="form-erro">Cotações indisponíveis no momento. Consulte o Investing.com ou o Notícias Agrícolas pelos links abaixo.</p>}
      {itens.length > 0 && (
        <div className="cotacoes-lista">
          {itens.map((i) => (
            <CartaoGrao key={i.cotacao.chave} c={i.cotacao} desatualizado={i.desatualizado} historico={q.data!.historico[i.cotacao.chave] ?? []} periodo={periodo} />
          ))}
        </div>
      )}
      <p className="muted small cotacoes-fonte">
        Fonte:{' '}
        <a href={NA_COTACOES} target="_blank" rel="noopener noreferrer">
          Notícias Agrícolas
        </a>{' '}
        (dados do {fontes}), atualizada automaticamente a cada 5 minutos conforme os termos da fonte. “Fechamento” é o valor publicado depois do pregão; “Intradiária”, um valor registrado com o pregão aberto. A fonte pode ter atraso em relação à bolsa.
      </p>
      <div className="cotacoes-tempo-real">
        <button type="button" className="btn texto" aria-expanded={tempoReal} onClick={() => setTempoReal((v) => !v)}>
          {tempoReal ? 'Ocultar cotação em tempo real (Investing.com)' : 'Ver cotação em tempo real (Investing.com)'}
        </button>
        {tempoReal && (
          <div className="investing-widget">
            <iframe title="Cotações de grãos em tempo real — Investing.com" src={INVESTING_WIDGET} width="317" height="467" loading="lazy" />
            <div className="small">
              Resumo Técnico fornecido por{' '}
              <a href="https://br.investing.com/" rel="nofollow noopener noreferrer" target="_blank">
                Investing.com Brasil
              </a>
              . Widget oficial e gratuito do Investing.com com Soja, Milho e Trigo Chicago (contratos futuros), além de farelo e óleo de soja, arroz e novilho: o
              widget exige sete instrumentos. Os sinais de compra/venda são do Investing.com, não recomendações do Integrare.
            </div>
          </div>
        )}
      </div>
      <div className="cotacoes-rodape">
        <span className="muted small">Consultar outras cotações agrícolas</span>
        <span className="cotacoes-links">
          <LinkExterno href={INVESTING_GRAOS}>Investing.com</LinkExterno>
          <LinkExterno href={NA_COTACOES}>Notícias Agrícolas</LinkExterno>
        </span>
      </div>
    </Panel>
  );
}
