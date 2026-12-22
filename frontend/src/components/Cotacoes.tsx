// Painel "Cotações agrícolas" da Visão geral: soja (ZS), milho (ZC) e trigo (ZW) na Bolsa de Chicago (CBOT),
// com variação do dia, horário da última atualização, situação do pregão, vencimento do contrato, gráfico histórico
// e acesso ao Investing.com (que funciona mesmo sem a fonte de dados).
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { COMMODITIES, INVESTING_GRAOS, PERIODOS_COTACAO, fmt, mercadoCbotAberto, type Commodity, type Cotacao, type PeriodoCotacao } from '@agro/shared';
import { api } from '../api.ts';
import { Panel, Tabs } from './ui.tsx';
import { useLargura } from './charts.tsx';

const GUARDADA = 'integrare.cotacoes';
type Resposta = Awaited<ReturnType<typeof api.cotacoes>>;
const dataHora = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const sinal = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '');
const dec2 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tom = (v: number | null) => (v === null || Math.abs(v) < 1e-9 ? 'estavel' : v > 0 ? 'alta' : 'queda');

function IconeExterno() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}

export function CotacoesAgricolas() {
  const qc = useQueryClient();
  const [guardada] = useState<Resposta | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(GUARDADA) ?? 'null');
    } catch {
      return null;
    }
  });
  const q = useQuery({ queryKey: ['cotacoes'], queryFn: () => api.cotacoes(), refetchInterval: 10 * 60_000, staleTime: 4 * 60_000, retry: 1 });
  const [atualizando, setAtualizando] = useState(false);
  const [grafico, setGrafico] = useState<Commodity | null>(null);
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (q.data?.configurado && q.data.cotacoes.length && !q.data.desatualizado) localStorage.setItem(GUARDADA, JSON.stringify(q.data));
  }, [q.data]);

  // sem conexão: mostra a última cotação guardada, marcada como desatualizada
  const dados = q.data ?? (q.isError ? guardada : null);
  const desatualizada = !!dados && (q.isError || !!dados.desatualizado);
  const aberto = mercadoCbotAberto(agora);
  async function atualizar() {
    setAtualizando(true);
    try {
      qc.setQueryData(['cotacoes'], await api.cotacoes(true));
    } catch {
      await q.refetch();
    } finally {
      setAtualizando(false);
    }
  }

  const rodape = (
    <div className="cotacoes-rodape">
      <span className="muted small">Consultar outras cotações</span>
      <a className="link-externo" href={INVESTING_GRAOS} target="_blank" rel="noopener noreferrer">
        Acessar Investing.com <IconeExterno />
      </a>
    </div>
  );
  return (
    <Panel
      title="Cotações agrícolas"
      className="cotacoes-painel"
      aside={
        <div className="cotacoes-topo">
          <span className={'cotacoes-mercado ' + (aberto ? 'aberto' : 'fechado')} title="Pregão eletrônico dos grãos na CBOT (horário de Chicago); feriados americanos não são considerados">
            Mercado {aberto ? 'aberto' : 'fechado'}
          </span>
          {dados?.configurado && (
            <button type="button" className="btn texto" onClick={() => void atualizar()} disabled={atualizando || q.isFetching}>
              {atualizando || q.isFetching ? 'Atualizando…' : 'Atualizar'}
            </button>
          )}
        </div>
      }
    >
      <p className="cotacoes-bolsa muted small">Bolsa de Chicago — CBOT</p>
      {q.isLoading && !guardada && <p className="muted small">Carregando cotações…</p>}
      {dados && !dados.configurado && (
        <p className="muted small">
          As cotações automáticas ainda não estão ativadas (a fonte de dados autorizada precisa ser contratada). Enquanto isso, consulte soja, milho e trigo no Investing.com:
        </p>
      )}
      {!dados && q.isError && <p className="muted small">Cotações indisponíveis no momento.</p>}
      <div className="cotacoes-grade">
        {COMMODITIES.map((c) => {
          const x: Cotacao | undefined = dados?.cotacoes.find((y) => y.chave === c.chave);
          return (
            <div key={c.chave} className={'cotacao ' + (x ? tom(x.variacao) : 'sem')}>
              <div className="cotacao-nome">
                <strong>{c.nome}</strong>
                <small>Chicago · {c.simbolo}</small>
              </div>
              {x ? (
                <>
                  <div className="cotacao-preco">{dec2(x.preco)}</div>
                  <div className="cotacao-var">
                    {x.variacao === null ? '—' : `${sinal(x.variacao)}${dec2(Math.abs(x.variacao))}`}
                    {x.variacaoPct !== null && ` (${sinal(x.variacaoPct)}${dec2(Math.abs(x.variacaoPct))}%)`}
                  </div>
                  <small className="muted">Contrato {x.contrato || '—'}{x.vencimento ? ` · venc. ${x.vencimento}` : ''}</small>
                  <small className="muted">Atualizado {dataHora(x.atualizado * 1000)}</small>
                </>
              ) : (
                <div className="cotacao-preco muted">—</div>
              )}
              <div className="cotacao-acoes">
                {dados?.configurado && x && (
                  <button type="button" className="btn texto" onClick={() => setGrafico(grafico?.chave === c.chave ? null : c)} aria-expanded={grafico?.chave === c.chave}>
                    {grafico?.chave === c.chave ? 'Fechar gráfico' : 'Gráfico'}
                  </button>
                )}
                <a className="link-externo" href={c.investing} target="_blank" rel="noopener noreferrer" aria-label={`${c.nome} no Investing.com (abre em nova aba)`}>
                  Investing.com <IconeExterno />
                </a>
              </div>
            </div>
          );
        })}
      </div>
      {grafico && <GraficoCotacao commodity={grafico} />}
      {dados?.configurado && (
        <p className="muted small cotacoes-fonte">
          Unidade: centavos de dólar por bushel (US¢/bu). Fonte: {dados.fonte.nome} — {dados.fonte.atraso}.
          {dados.consultadoEm ? ` Consultado em ${dataHora(dados.consultadoEm)}.` : ''}
          {desatualizada && <strong className="cotacoes-desatualizada"> Sem conexão com a fonte: mostrando a última cotação disponível (desatualizada).</strong>}
        </p>
      )}
      {rodape}
    </Panel>
  );
}

function GraficoCotacao({ commodity }: { commodity: Commodity }) {
  const [periodo, setPeriodo] = useState<PeriodoCotacao>('30d');
  const q = useQuery({ queryKey: ['cotacao-historico', commodity.chave, periodo], queryFn: () => api.historicoCotacao(commodity.chave, periodo), staleTime: 15 * 60_000, retry: 1 });
  const [foco, setFoco] = useState<number | null>(null);
  const pts = q.data?.pontos ?? [];
  const [ref, w] = useLargura(640);
  const h = w < 480 ? 180 : 210;
  const pad = { l: 48, r: 12, t: 12, b: 26 };
  const vs = pts.map((p) => p.v);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const folga = (max - min) * 0.08 || 1;
  const lo = min - folga;
  const hi = max + folga;
  const x = (i: number) => pad.l + (i / Math.max(1, pts.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (h - pad.t - pad.b);
  const curto = periodo === '1d' || periodo === '7d';
  const rotulo = (t: number) => new Date(t * 1000).toLocaleString('pt-BR', curto ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: '2-digit' });
  const f = foco !== null ? pts[foco] : null;
  return (
    <div className="cotacao-grafico">
      <div className="cotacao-grafico-topo">
        <strong>
          {commodity.nome} ({commodity.simbolo}) — histórico
        </strong>
        <Tabs label="Período" value={periodo} onChange={setPeriodo} options={Object.entries(PERIODOS_COTACAO).map(([k, p]) => [k as PeriodoCotacao, p.rotulo])} />
      </div>
      {q.isLoading && <p className="muted small">Carregando histórico…</p>}
      {q.isError && <p className="muted small">Histórico indisponível no momento.</p>}
      {pts.length > 1 && (
        <div ref={ref} style={{ position: 'relative' }}>
          <svg
            className="grafico"
            viewBox={`0 0 ${w} ${h}`}
            width={w}
            height={h}
            role="img"
            aria-label={`Histórico de ${commodity.nome}`}
            onMouseLeave={() => setFoco(null)}
            onMouseMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const px = ((e.clientX - r.left) / r.width) * w;
              setFoco(Math.max(0, Math.min(pts.length - 1, Math.round(((px - pad.l) / (w - pad.l - pad.r)) * (pts.length - 1)))));
            }}
          >
            {[0, 0.5, 1].map((k) => {
              const v = lo + (hi - lo) * k;
              return (
                <g key={k}>
                  <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="#E3E9E4" />
                  <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#4A5A50">
                    {fmt(v, 0)}
                  </text>
                </g>
              );
            })}
            <text x={pad.l} y={h - 6} fontSize={10.5} fill="#4A5A50">
              {rotulo(pts[0].t)}
            </text>
            <text x={w - pad.r} y={h - 6} textAnchor="end" fontSize={10.5} fill="#4A5A50">
              {rotulo(pts[pts.length - 1].t)}
            </text>
            <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')} fill="none" stroke="#28604E" strokeWidth={2} strokeLinejoin="round" />
            {f && foco !== null && (
              <>
                <line x1={x(foco)} x2={x(foco)} y1={pad.t} y2={h - pad.b} stroke="#9AAA9F" strokeDasharray="3 3" />
                <circle cx={x(foco)} cy={y(f.v)} r={4} fill="#fff" stroke="#28604E" strokeWidth={2} />
              </>
            )}
          </svg>
          {f && foco !== null && (
            <div className="tooltip-grafico" style={{ left: `${(x(foco) / w) * 100}%`, top: 0 }}>
              <strong>{dec2(f.v)} US¢/bu</strong>
              <small>{rotulo(f.t)}</small>
            </div>
          )}
        </div>
      )}
      {!q.isLoading && !q.isError && pts.length <= 1 && <p className="muted small">Sem dados no período.</p>}
    </div>
  );
}
