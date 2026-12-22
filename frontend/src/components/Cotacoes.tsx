// Painel "Cotações agrícolas" da Visão geral: soja, milho e trigo (referência Bolsa de Chicago — CBOT) em formato de
// lista de acompanhamento, com widgets gratuitos do TradingView (sem conta, sem chave e sem custo) e acesso ao Investing.com.
// O Investing.com não permite incorporar as suas cotações em outros sites (bloqueia a exibição em iframe), por isso
// ele aparece como link; os widgets do TradingView não liberam os contratos da CBOT para sites externos, então são usados
// os CFDs da Capital.com que acompanham esses contratos.
import { useEffect, useRef, useState } from 'react';
import { COMMODITIES, INVESTING_GRAOS, mercadoCbotAberto, type Commodity } from '@agro/shared';
import { Panel, Tabs } from './ui.tsx';

/** Símbolo exibido no widget do TradingView (CFD da Capital.com que acompanha o futuro da CBOT, em US¢/bushel). */
const SIMBOLO_TV: Record<Commodity['chave'], string> = {
  soybean: 'CAPITALCOM:SOYBEAN',
  corn: 'CAPITALCOM:CORN',
  wheat: 'CAPITALCOM:WHEAT',
};
const PERIODOS = [
  ['1D', '1 dia'],
  ['1M', '1 mês'],
  ['3M', '3 meses'],
  ['12M', '1 ano'],
] as const;
type Periodo = (typeof PERIODOS)[number][0];
const hora = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function IconeExterno() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}

/** Widget do TradingView (o script do próprio TradingView monta o iframe com a configuração). */
function WidgetTV({ script, config, classe, versao, onCarregado }: { script: string; config: Record<string, unknown>; classe: string; versao: number; onCarregado?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const aviso = useRef(onCarregado);
  aviso.current = onCarregado;
  const cfg = JSON.stringify(config);
  useEffect(() => {
    const caixa = ref.current;
    if (!caixa) return;
    // o script é inserido no próximo ciclo: se o painel for desmontado antes (troca de página), nada é carregado à toa
    const t = setTimeout(() => {
      caixa.innerHTML = '<div class="tradingview-widget-container__widget"></div>';
      const s = document.createElement('script');
      s.src = `https://s3.tradingview.com/external-embedding/${script}`;
      s.async = true;
      s.type = 'text/javascript';
      s.innerHTML = cfg;
      s.onload = () => aviso.current?.();
      caixa.appendChild(s);
    }, 0);
    return () => {
      clearTimeout(t);
      caixa.innerHTML = '';
    };
  }, [script, cfg, versao]);
  return <div className={'tradingview-widget-container ' + classe} ref={ref} />;
}

/**
 * Uma commodity: preço com a variação do dia em valor e em % ("single quote") e, abaixo, o gráfico do período
 * em verde ou vermelho conforme a tendência ("mini symbol overview", só o gráfico).
 */
function MiniCotacao({ simbolo, periodo, versao, onCarregado }: { simbolo: string; periodo: Periodo; versao: number; onCarregado: () => void }) {
  return (
    <>
      <WidgetTV script="embed-widget-single-quote.js" classe="cotacao-quote" versao={versao} onCarregado={onCarregado} config={{ symbol: simbolo, width: '100%', isTransparent: true, colorTheme: 'light', locale: 'br' }} />
      <WidgetTV
        script="embed-widget-mini-symbol-overview.js"
        classe="cotacao-widget"
        versao={versao}
        config={{ symbol: simbolo, width: '100%', height: 120, locale: 'br', dateRange: periodo, colorTheme: 'light', isTransparent: true, autosize: false, chartOnly: true, noTimeScale: false }}
      />
    </>
  );
}

export function CotacoesAgricolas() {
  const [periodo, setPeriodo] = useState<Periodo>('1D');
  const [versao, setVersao] = useState(0);
  const [carregado, setCarregado] = useState<Record<string, Date>>({});
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  // os widgets se atualizam sozinhos; a cada 30 minutos são recarregados para não ficarem parados se a conexão oscilar
  useEffect(() => {
    const t = setInterval(() => setVersao((v) => v + 1), 30 * 60_000);
    return () => clearInterval(t);
  }, []);
  const aberto = mercadoCbotAberto(agora);
  return (
    <Panel
      title="Cotações agrícolas"
      className="cotacoes-painel"
      aside={
        <div className="cotacoes-topo">
          <span className={'cotacoes-mercado ' + (aberto ? 'aberto' : 'fechado')} title="Pregão eletrônico dos grãos na CBOT (horário de Chicago); feriados americanos não são considerados">
            Mercado {aberto ? 'aberto' : 'fechado'}
          </span>
          <button type="button" className="btn texto" onClick={() => setVersao((v) => v + 1)}>
            Atualizar
          </button>
        </div>
      }
    >
      <div className="cotacoes-cabecalho">
        <p className="cotacoes-bolsa muted small">Referência: Bolsa de Chicago (CBOT) · US¢ por bushel</p>
        <Tabs<Periodo> label="Período do gráfico" value={periodo} onChange={setPeriodo} options={PERIODOS.map(([v, r]) => [v, r] as [Periodo, string])} />
      </div>
      <div className="cotacoes-lista">
        {COMMODITIES.map((c) => (
          <div key={c.chave} className="cotacao-item">
            <div className="cotacao-item-topo">
              <strong>{c.nome}</strong>
              <small className="muted">CBOT {c.simbolo}</small>
            </div>
            <MiniCotacao simbolo={SIMBOLO_TV[c.chave]} periodo={periodo} versao={versao} onCarregado={() => setCarregado((x) => ({ ...x, [c.chave]: new Date() }))} />
            <div className="cotacao-item-rodape">
              <small className="muted">{carregado[c.chave] ? `Painel atualizado às ${hora(carregado[c.chave])}` : 'Carregando…'}</small>
              <a className="link-externo" href={c.investing} target="_blank" rel="noopener noreferrer" aria-label={`${c.nome} no Investing.com (abre em nova aba)`}>
                Investing.com <IconeExterno />
              </a>
            </div>
          </div>
        ))}
      </div>
      <p className="muted small cotacoes-fonte">
        Cotações gratuitas exibidas por widgets do{' '}
        <a href="https://br.tradingview.com/" target="_blank" rel="noopener noreferrer">
          TradingView
        </a>{' '}
        (CFDs da Capital.com que acompanham os contratos futuros da CBOT). Podem ter atraso de alguns minutos e diferir da cotação oficial da bolsa: não são cotações em tempo real da CBOT. A
        variação mostrada é a do dia; o horário de cada cotação aparece ao passar o mouse (ou tocar) no gráfico. Sem conexão, o painel fica vazio — nenhum valor é estimado.
      </p>
      <div className="cotacoes-rodape">
        <span className="muted small">Consultar outras cotações</span>
        <a className="link-externo" href={INVESTING_GRAOS} target="_blank" rel="noopener noreferrer">
          Acessar Investing.com <IconeExterno />
        </a>
      </div>
    </Panel>
  );
}
