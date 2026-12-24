// Painéis pecuários da Visão geral, com fontes separadas (as referências do Orelhano não se misturam às nacionais):
// - Mercado pecuário — RS: cotações publicadas pelo Orelhano Agronegócios (Dom Pedrito/RS).
// - Boi gordo — Brasil: Cepea/Esalq, Scot Consultoria e Datagro, via JSON público do Notícias Agrícolas.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NA_BOI, ORELHANO, chaveItemPecuario, type GrupoPecuario, type ItemPecuario, type MercadoRS } from '@agro/shared';
import { api } from '../api.ts';
import { Panel } from './ui.tsx';
import { PALETA, SerieTempoChart } from './charts.tsx';
import { LinkExterno, dataHora, dec, sinal, tom } from './Cotacoes.tsx';

const reais = (v: number) => `R$ ${dec(v)}`;
const Variacao = ({ v, pct, unidade = '' }: { v: number | null; pct: number | null; unidade?: string }) =>
  v === null && pct === null ? (
    <span className="muted">—</span>
  ) : (
    <span className={'var-' + tom(v ?? pct)}>
      {v !== null && `${sinal(v)}${unidade}${dec(Math.abs(v))}`}
      {pct !== null && ` (${sinal(pct)}${dec(Math.abs(pct))}%)`}
    </span>
  );

/** Painel que o usuário pode recolher (a escolha fica guardada no aparelho). */
function useRecolhido(chave: string) {
  const [recolhido, set] = useState(() => localStorage.getItem(chave) === '1');
  return [recolhido, () => set((v) => (localStorage.setItem(chave, v ? '0' : '1'), !v))] as const;
}
const BotaoRecolher = ({ recolhido, alternar, id }: { recolhido: boolean; alternar: () => void; id: string }) => (
  <button type="button" className="btn texto" aria-expanded={!recolhido} aria-controls={id} onClick={alternar}>
    {recolhido ? 'Expandir' : 'Recolher'}
  </button>
);

// ---------------------------------------------------------------- RS (Orelhano)
/** Gado gordo, gado a invernar (por kg) e matrizes (por cabeça), como no modelo da Visão geral. */
function gruposExibidos(m: MercadoRS): GrupoPecuario[] {
  const out: GrupoPecuario[] = [];
  for (const g of m.grupos) {
    const porCabeca = g.itens.filter((i) => i.unidade === 'R$/cabeça');
    const resto = g.itens.filter((i) => i.unidade !== 'R$/cabeça');
    if (resto.length) out.push({ ...g, itens: resto });
    if (porCabeca.length) out.push({ ...g, titulo: 'Matrizes bovinas', itens: porCabeca });
  }
  return out;
}
const sexo = (animal: string) => (/vaca|novilha|terneira|vaquilhona/i.test(animal) ? 'Fêmea' : /boi|novilho|terneiro|touro/i.test(animal) ? 'Macho' : '');

export function MercadoPecuarioRS() {
  const q = useQuery({ queryKey: ['mercado', 'rs'], queryFn: api.mercadoRS, refetchInterval: 60 * 60_000, staleTime: 30 * 60_000, retry: 1 });
  const [recolhido, alternar] = useRecolhido('integrare.painel.pecuaria-rs');
  const [serie, setSerie] = useState('');
  const d = q.data;
  const m = d?.dados;
  const anteriores = new Map<string, number>();
  for (const g of d?.anterior?.grupos ?? []) for (const i of g.itens) anteriores.set(chaveItemPecuario(g.titulo, i), i.preco);
  const variacao = (g: GrupoPecuario, i: ItemPecuario) => {
    const a = anteriores.get(chaveItemPecuario(m!.grupos.find((x) => x.itens.includes(i))?.titulo ?? g.titulo, i));
    return a ? { v: i.preco - a, pct: ((i.preco - a) / a) * 100 } : { v: null, pct: null };
  };
  const antiga = m?.atualizado ? (Date.now() - Date.parse(m.atualizado)) / 86400_000 > 30 : false;
  // gráficos: só com o histórico autorizado pela fonte
  const opcoesSerie = m ? m.grupos.flatMap((g) => g.itens.map((i) => ({ chave: chaveItemPecuario(g.titulo, i), rotulo: `${g.titulo} · ${i.animal} ${i.categoria} (${i.unidade})` }))) : [];
  const escolhida = opcoesSerie.find((o) => o.chave === serie) ?? opcoesSerie[0];
  const pontos = escolhida
    ? (d?.historico ?? []).flatMap((h) => h.dados.grupos.flatMap((g) => g.itens.filter((i) => chaveItemPecuario(g.titulo, i) === escolhida.chave).map((i) => ({ dia: h.dia, valor: i.preco }))))
    : [];
  return (
    <Panel
      title="Mercado pecuário — RS"
      className="mercado-painel"
      aside={
        <div className="cotacoes-topo">
          <LinkExterno href={ORELHANO} rotulo="Acessar Orelhano Agronegócios (abre em nova aba)">Orelhano</LinkExterno>
          <BotaoRecolher recolhido={recolhido} alternar={alternar} id="painel-pecuaria-rs" />
        </div>
      }
    >
      <div id="painel-pecuaria-rs" hidden={recolhido}>
        <p className="muted small mercado-sub">
          Gado de corte no Rio Grande do Sul · fonte: Orelhano Agronegócios
          {m?.atualizado && <> · publicação de {dataHora(m.atualizado)}</>}
        </p>
        {q.isLoading && <p className="muted small">Carregando cotações…</p>}
        {!m && !q.isLoading && <p className="form-erro">Cotações do Orelhano indisponíveis no momento e nenhuma publicação guardada. Consulte o site do Orelhano.</p>}
        {(d?.desatualizado || antiga) && m && (
          <p className="cotacao-atraso small">{d?.desatualizado ? 'Sem conexão com o Orelhano: mostrando a última publicação guardada.' : 'Publicação com mais de 30 dias: pode estar desatualizada.'}</p>
        )}
        {m && (
          <div className="mercado-grupos">
            {gruposExibidos(m).map((g) => (
              <div key={g.titulo} className="mercado-grupo">
                <h4>
                  {g.titulo} <small className="muted">{g.titulo === 'Matrizes bovinas' ? 'R$/cabeça' : 'R$/kg'}</small>
                </h4>
                <div className="tabela-wrap">
                  <table className="tabela-mercado">
                    <thead>
                      <tr>
                        <th>Animal</th>
                        <th>Categoria</th>
                        <th>Preço</th>
                        {g.descontoVista !== null && <th>À vista (−{dec(g.descontoVista, 1)}%)</th>}
                        <th>Prazo</th>
                        <th>Variação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.itens.map((i) => {
                        const v = variacao(g, i);
                        return (
                          <tr key={i.animal + i.categoria}>
                            <td>
                              {i.animal}
                              {sexo(i.animal) && <small className="muted"> · {sexo(i.animal)}</small>}
                            </td>
                            <td>{i.categoria}</td>
                            <td className="num">
                              {reais(i.preco)}
                              <small className="muted"> {i.unidade.replace('R$', '')}</small>
                            </td>
                            {g.descontoVista !== null && <td className="num">{reais(i.preco * (1 - g.descontoVista / 100))}</td>}
                            <td>{i.prazo || '—'}</td>
                            <td className="num">
                              <Variacao v={v.v} pct={v.pct} unidade="R$ " />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {g.nota && <p className="muted small">{g.nota}{g.descontoVista !== null ? ' (valor à vista calculado pelo Integrare)' : ''}.</p>}
              </div>
            ))}
          </div>
        )}
        {m && (
          <p className="muted small">
            Variação em relação à publicação anterior do Orelhano{d?.anterior ? ` (${dataHora(d.anterior.atualizado)})` : ': aparece a partir da próxima publicação'}. Valores conforme publicados pela fonte, consultada no máximo uma vez por hora.
          </p>
        )}
        <div className="mercado-historico">
          <h4>Evolução dos preços</h4>
          {d?.historicoAtivo && pontos.length >= 2 ? (
            <>
              <label className="campo">
                <span>Categoria</span>
                <select value={escolhida?.chave} onChange={(e) => setSerie(e.target.value)}>
                  {opcoesSerie.map((o) => (
                    <option key={o.chave} value={o.chave}>{o.rotulo}</option>
                  ))}
                </select>
              </label>
              <SerieTempoChart titulo={escolhida!.rotulo} formato={(v) => dec(v)} series={[{ id: 'rs', rotulo: escolhida!.rotulo, cor: PALETA[0], pontos }]} />
            </>
          ) : (
            <p className="muted small">
              {d?.historicoAtivo ? 'Histórico em formação: o gráfico aparece a partir da segunda publicação guardada.' : 'Os gráficos de evolução dependem da autorização do Orelhano para guardar o histórico de preços. Até lá, o Integrare guarda só a publicação atual e a anterior (para a variação).'}
            </p>
          )}
        </div>
        <div className="cotacoes-rodape">
          <span className="muted small">Fonte: Orelhano Agronegócios — reprodução com crédito e link para a fonte.</span>
          <LinkExterno href={ORELHANO}>Acessar Orelhano Agronegócios</LinkExterno>
        </div>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------- Brasil (Notícias Agrícolas)
export function BoiGordoBrasil() {
  const q = useQuery({ queryKey: ['mercado', 'boi'], queryFn: api.mercadoBoi, refetchInterval: 5 * 60_000, staleTime: 4 * 60_000, retry: 1 });
  const [recolhido, alternar] = useRecolhido('integrare.painel.boi-brasil');
  const [ufs, setUfs] = useState<string[]>([]);
  const d = q.data?.dados;
  const todasUfs = [...new Set([...(d?.pracas?.linhas ?? []).map((p) => p.uf), ...(d?.estados?.linhas ?? []).map((e) => e.uf)].filter(Boolean))].sort();
  const marcar = (uf: string) => setUfs((x) => (x.includes(uf) ? x.filter((y) => y !== uf) : [...x, uf]));
  const filtrar = <T extends { uf: string }>(xs: T[]) => (ufs.length ? xs.filter((x) => ufs.includes(x.uf)) : xs);
  const hist = q.data?.historico;
  // gráfico: indicador Cepea e, se escolhidos, os estados (Datagro)
  const series = [
    ...(ufs.length ? [] : [{ id: 'cepea', rotulo: 'Indicador Cepea/Esalq (SP)', cor: PALETA[0], pontos: (hist?.cepea ?? []).map((p) => ({ dia: p.dia, valor: p.valor })) }]),
    ...ufs.map((uf, k) => ({ id: uf, rotulo: `${uf} (Datagro)`, cor: PALETA[(k + 1) % PALETA.length], pontos: (hist?.estados ?? []).filter((h) => h.boi[uf]).map((h) => ({ dia: h.dia, valor: h.boi[uf] })) })),
  ].filter((s) => s.pontos.length);
  const comGrafico = series.some((s) => s.pontos.length >= 2);
  const v = d?.cepea?.vista;
  const p = d?.cepea?.prazo;
  return (
    <Panel
      title="Boi gordo — Brasil"
      className="mercado-painel"
      aside={
        <div className="cotacoes-topo">
          <LinkExterno href={NA_BOI} rotulo="Boi gordo no Notícias Agrícolas (abre em nova aba)">Notícias Agrícolas</LinkExterno>
          <BotaoRecolher recolhido={recolhido} alternar={alternar} id="painel-boi-brasil" />
        </div>
      }
    >
      <div id="painel-boi-brasil" hidden={recolhido}>
        <p className="muted small mercado-sub">Mercado nacional · fonte: Notícias Agrícolas (Cepea/Esalq, Scot Consultoria e Datagro)</p>
        {q.isLoading && <p className="muted small">Carregando cotações…</p>}
        {!d && !q.isLoading && <p className="form-erro">Cotações do boi gordo indisponíveis no momento. Consulte o Notícias Agrícolas.</p>}
        {q.data?.desatualizado && d && <p className="cotacao-atraso small">Sem conexão com a fonte: mostrando a última cotação guardada.</p>}
        {v && (
          <div className="indicador-boi">
            <div>
              <span className="muted small">Indicador do Boi Gordo Cepea/Esalq · à vista</span>
              <span className="indicador-valor"><strong>{v.valor !== null ? reais(v.valor) : '—'}</strong><small className="muted"> R$/@</small> <Variacao v={null} pct={v.variacaoPct} /></span>
            </div>
            {p && (
              <div>
                <span className="muted small">Média SP a prazo (Cepea/Esalq)</span>
                <span className="indicador-valor"><strong>{p.valor !== null ? reais(p.valor) : '—'}</strong><small className="muted"> R$/@</small> <Variacao v={null} pct={p.variacaoPct} /></span>
              </div>
            )}
            <small className="muted">
              Indicador de {dataHora(v.data)} · fonte original: {d!.cepea!.fonte} ·{' '}
              <a href={d!.cepea!.link} target="_blank" rel="noopener noreferrer">
                ver no Notícias Agrícolas
              </a>
            </small>
          </div>
        )}
        {todasUfs.length > 0 && (
          <div className="filtro-ufs" role="group" aria-label="Filtrar por estado">
            <span className="small">Estados:</span>
            <button type="button" className={'chip' + (ufs.length ? '' : ' ativo')} aria-pressed={!ufs.length} onClick={() => setUfs([])}>
              Todos
            </button>
            {todasUfs.map((uf) => (
              <button key={uf} type="button" className={'chip' + (ufs.includes(uf) ? ' ativo' : '')} aria-pressed={ufs.includes(uf)} onClick={() => marcar(uf)}>
                {uf}
              </button>
            ))}
          </div>
        )}
        {d?.pracas && (
          <div className="mercado-grupo">
            <h4>
              Boi e vaca gorda por praça <small className="muted">fonte original: {d.pracas.fonte} · {dataHora(d.pracas.data)}</small>
            </h4>
            <div className="tabela-wrap">
              <table className="tabela-mercado">
                <thead>
                  <tr>
                    <th>Estado</th>
                    <th>Praça</th>
                    <th>Boi à vista</th>
                    <th>Boi a prazo</th>
                    <th>Vaca gorda à vista</th>
                    <th>Unidade</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrar(d.pracas.linhas).map((l) => (
                    <tr key={l.uf + l.praca}>
                      <td>{l.uf || '—'}</td>
                      <td>{l.praca}</td>
                      <td className="num">{l.vista !== null ? reais(l.vista) : '—'}</td>
                      <td className="num">{l.prazo !== null ? reais(l.prazo) : '—'}</td>
                      <td className="num">{l.vaca !== null ? reais(l.vaca) : '—'}</td>
                      <td>{l.unidade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {d.pracas.nota && <p className="muted small">{d.pracas.nota}</p>}
          </div>
        )}
        {d?.estados && (
          <div className="mercado-grupo">
            <h4>
              Indicadores por estado <small className="muted">fonte original: {d.estados.fonte} · {dataHora(d.estados.data)} · R$/@ e variação diária</small>
            </h4>
            <div className="tabela-wrap">
              <table className="tabela-mercado">
                <thead>
                  <tr>
                    <th>Estado</th>
                    <th>Boi gordo</th>
                    <th>Vaca gorda</th>
                    <th>Novilha</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrar(d.estados.linhas).map((e) => (
                    <tr key={e.uf}>
                      <td>{e.estado}</td>
                      {(['boi', 'vaca', 'novilha'] as const).map((k) => (
                        <td key={k} className="num">
                          {e[k] !== null ? reais(e[k]!) : '—'} <Variacao v={null} pct={e[`${k}Var`]} />
                        </td>
                      ))}
                    </tr>
                  ))}
                  {!filtrar(d.estados.linhas).length && (
                    <tr>
                      <td colSpan={4} className="muted">Sem indicador Datagro para os estados escolhidos.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="mercado-historico">
          <h4>Evolução {ufs.length ? 'por estado (Datagro, R$/@)' : 'do indicador Cepea/Esalq (R$/@)'}</h4>
          {comGrafico ? (
            <SerieTempoChart titulo="Evolução do boi gordo" formato={(x) => dec(x)} series={series} />
          ) : (
            <p className="muted small">Histórico em formação: o Integrare guarda uma cotação por dia; o gráfico aparece a partir do segundo dia. Escolha estados acima para comparar.</p>
          )}
        </div>
        <div className="cotacoes-rodape">
          <span className="muted small">Fonte: Notícias Agrícolas — dados gratuitos com crédito e link, atualizados a cada 5 minutos.</span>
          <LinkExterno href={NA_BOI}>Acessar Notícias Agrícolas</LinkExterno>
        </div>
      </div>
    </Panel>
  );
}
