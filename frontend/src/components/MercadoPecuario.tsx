// Painéis pecuários da Visão geral, com fontes separadas (as referências do Orelhano não se misturam às nacionais):
// - Mercado pecuário — RS: cotações publicadas pelo Orelhano Agronegócios (Dom Pedrito/RS).
// - Boi gordo — Brasil: Cepea/Esalq, Scot Consultoria e Datagro, via JSON público do Notícias Agrícolas.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NA_BOI, ORELHANO, chaveItemPecuario, type GrupoPecuario, type ItemPecuario, type MercadoRS } from '@agro/shared';
import { api } from '../api.ts';
import { Panel } from './ui.tsx';
import { PALETA, SerieTempoChart } from './charts.tsx';
import { LinkExterno, dataHora, dec, sinal, tom } from './Cotacoes.tsx';

const reais = (v: number) => `R$ ${dec(v)}`;

/** Variação em valor e % na mesma linha: verde (alta), vermelho (queda), cinza (estável). */
const Variacao = ({ v, pct }: { v: number | null; pct: number | null }) =>
  v === null && pct === null ? (
    <span className="muted">—</span>
  ) : (
    <span className={'var-celula var-' + tom(v ?? pct)}>
      {v !== null && `${sinal(v)}${dec(Math.abs(v))}`}
      {pct !== null && <small>{v !== null ? ' ' : ''}({sinal(pct)}{dec(Math.abs(pct))}%)</small>}
    </span>
  );

/** Preço em destaque e variação % entre parênteses, sem quebra de linha. */
const PrecoVar = ({ preco, pct }: { preco: number | null; pct: number | null }) =>
  preco === null ? (
    <span className="muted">—</span>
  ) : (
    <span className="preco-var">
      <strong>{reais(preco)}</strong> {pct !== null && <small className={'var-' + tom(pct)}>({sinal(pct)}{dec(Math.abs(pct))}%)</small>}
    </span>
  );

/** Primeira letra maiúscula e o resto como na fala ("Kg Vivo" → "Kg vivo", "À Vista" → "À vista"); só para exibir. */
const frase = (t: string) => {
  const s = (t ?? '').trim().replace(/\s+/g, ' ');
  return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
};

/** Ícone ⓘ com a explicação num balão (abre no clique ou toque; fecha fora, no ✕ ou com Esc). */
function Info({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  const [aberto, set] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && set(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && set(false);
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);
  return (
    <span className="info-dica" ref={ref}>
      <button type="button" className="info-botao" aria-expanded={aberto} aria-label={rotulo} title={rotulo} onClick={() => set((v) => !v)}>
        i
      </button>
      {aberto && (
        <span className="info-balao" role="note">
          {children}
        </span>
      )}
    </span>
  );
}

/** Título da tabela em destaque e, abaixo, fonte e data em letra menor. */
const TituloTabela = ({ titulo, unidade, detalhe }: { titulo: string; unidade?: string; detalhe?: ReactNode }) => (
  <div className="tabela-titulo">
    <h4>
      {titulo}
      {unidade && <span className="unidade-chip">{unidade}</span>}
    </h4>
    {detalhe && <small>{detalhe}</small>}
  </div>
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
    <Panel title="Mercado pecuário — RS" className="mercado-painel" aside={<BotaoRecolher recolhido={recolhido} alternar={alternar} id="painel-pecuaria-rs" />}>
      <div id="painel-pecuaria-rs" hidden={recolhido}>
        <p className="mercado-sub">
          Gado de corte no Rio Grande do Sul
          {m?.atualizado && <> · publicação de {dataHora(m.atualizado)}</>}
        </p>
        {q.isLoading && <p className="muted small">Carregando cotações…</p>}
        {!m && !q.isLoading && <p className="form-erro">Cotações do Orelhano indisponíveis no momento e nenhuma publicação guardada. Consulte o site do Orelhano.</p>}
        {(d?.desatualizado || antiga) && m && (
          <p className="cotacao-atraso small">{d?.desatualizado ? 'Sem conexão com o Orelhano: mostrando a última publicação guardada.' : 'Publicação com mais de 30 dias: pode estar desatualizada.'}</p>
        )}
        {m && (
          <div className="mercado-grupos">
            {gruposExibidos(m).map((g) => {
              const porCabeca = g.titulo === 'Matrizes bovinas';
              const vista = g.descontoVista !== null;
              return (
                <div key={g.titulo} className="mercado-grupo">
                  <TituloTabela titulo={g.titulo} unidade={porCabeca ? 'R$/cabeça' : 'R$/kg'} />
                  <div className="tabela-wrap">
                    <table className={'tabela-mercado tabela-rs' + (vista ? '' : ' sem-vista')}>
                      <colgroup>
                        <col className="c-animal" />
                        <col className="c-categoria" />
                        <col className="c-preco" />
                        {vista && <col className="c-vista" />}
                        <col className="c-prazo" />
                        <col className="c-var" />
                      </colgroup>
                      <thead>
                        <tr>
                          <th>Animal</th>
                          <th>Categoria</th>
                          <th>Preço</th>
                          {vista && <th title={`À vista, com ${dec(g.descontoVista!, 1)}% de desconto`}>À vista</th>}
                          <th>Prazo</th>
                          <th>Variação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.itens.map((i) => {
                          const v = variacao(g, i);
                          return (
                            <tr key={i.animal + i.categoria}>
                              <td className="esq">
                                {frase(i.animal)}
                                {sexo(i.animal) && <small className="muted"> · {sexo(i.animal)}</small>}
                              </td>
                              <td>{frase(i.categoria)}</td>
                              <td className="num">
                                <strong>{reais(i.preco)}</strong>
                              </td>
                              {vista && <td className="num">{reais(i.preco * (1 - g.descontoVista! / 100))}</td>}
                              <td>{i.prazo ? frase(i.prazo) : '—'}</td>
                              <td className="num var">
                                <Variacao v={v.v} pct={v.pct} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {g.nota && <p className="mercado-nota">{g.nota}{vista ? ` (coluna À vista: −${dec(g.descontoVista!, 1)}%, calculada pelo Integrare)` : ''}.</p>}
                </div>
              );
            })}
          </div>
        )}
        {m && (
          <p className="mercado-nota">
            Variação em relação à publicação anterior{d?.anterior ? ` (${dataHora(d.anterior.atualizado)})` : ': aparece a partir da próxima publicação'}.
            <Info rotulo="Sobre as cotações do Orelhano">Valores conforme publicados pelo Orelhano Agronegócios, consultado no máximo uma vez por hora. A variação compara cada categoria com a publicação anterior guardada.</Info>
          </p>
        )}
        <div className="mercado-historico">
          <h4>
            Evolução dos preços
            <Info rotulo="Sobre a evolução dos preços">
              Os gráficos de evolução dependem da autorização do Orelhano para guardar o histórico de preços. Até lá, o Integrare guarda só a publicação atual e a anterior (para a variação).
              {d?.historicoAtivo && ' Com a autorização ativa, cada publicação fica guardada e o gráfico aparece a partir da segunda.'}
            </Info>
          </h4>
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
            <p className="mercado-nota">{d?.historicoAtivo ? 'Histórico em formação: o gráfico aparece a partir da segunda publicação guardada.' : 'Disponível com a autorização do Orelhano para guardar o histórico.'}</p>
          )}
        </div>
        <div className="cotacoes-rodape mercado-rodape">
          <span>Fonte: Orelhano Agronegócios, reprodução com crédito e link para a fonte.</span>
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
    <Panel title="Boi gordo — Brasil" className="mercado-painel" aside={<BotaoRecolher recolhido={recolhido} alternar={alternar} id="painel-boi-brasil" />}>
      <div id="painel-boi-brasil" hidden={recolhido}>
        <p className="mercado-sub">Mercado nacional do boi gordo, em R$ por arroba</p>
        {q.isLoading && <p className="muted small">Carregando cotações…</p>}
        {!d && !q.isLoading && <p className="form-erro">Cotações do boi gordo indisponíveis no momento. Consulte o Notícias Agrícolas.</p>}
        {q.data?.desatualizado && d && <p className="cotacao-atraso small">Sem conexão com a fonte: mostrando a última cotação guardada.</p>}
        {v && (
          <div className="indicador-boi">
            <div className="indicador-celula">
              <span className="indicador-rotulo">Indicador do Boi Gordo Cepea/Esalq, à vista</span>
              <span className="indicador-valor">
                <strong>{v.valor !== null ? reais(v.valor) : '—'}</strong>
                <small className="muted"> R$/@</small> <Variacao v={null} pct={v.variacaoPct} />
              </span>
            </div>
            {p && (
              <div className="indicador-celula">
                <span className="indicador-rotulo">Média SP a prazo (Cepea/Esalq)</span>
                <span className="indicador-valor">
                  <strong>{p.valor !== null ? reais(p.valor) : '—'}</strong>
                  <small className="muted"> R$/@</small> <Variacao v={null} pct={p.variacaoPct} />
                </span>
              </div>
            )}
            <small className="indicador-fonte">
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
            <TituloTabela titulo="Boi e vaca gorda por praça" detalhe={<>Fonte original: {d.pracas.fonte} · {dataHora(d.pracas.data)}</>} />
            <div className="tabela-wrap">
              <table className="tabela-mercado tabela-pracas">
                <colgroup>
                  <col className="c-uf" />
                  <col className="c-praca" />
                  <col className="c-valor" />
                  <col className="c-valor" />
                  <col className="c-valor" />
                  <col className="c-unidade" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Estado</th>
                    <th className="esq">Praça</th>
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
                      <td className="esq">{l.praca}</td>
                      <td className="num">{l.vista !== null ? <strong>{reais(l.vista)}</strong> : '—'}</td>
                      <td className="num">{l.prazo !== null ? <strong>{reais(l.prazo)}</strong> : '—'}</td>
                      <td className="num">{l.vaca !== null ? <strong>{reais(l.vaca)}</strong> : '—'}</td>
                      <td className="muted">{l.unidade}</td>
                    </tr>
                  ))}
                  {!filtrar(d.pracas.linhas).length && (
                    <tr>
                      <td colSpan={6} className="muted">Sem praça da Scot Consultoria para os estados escolhidos.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {d.pracas.nota && <p className="mercado-nota">{d.pracas.nota}</p>}
          </div>
        )}
        {d?.estados && (
          <div className="mercado-grupo">
            <TituloTabela titulo="Indicadores por estado" detalhe={<>Fonte original: {d.estados.fonte} · {dataHora(d.estados.data)} · R$/@ e variação diária</>} />
            <div className="tabela-wrap">
              <table className="tabela-mercado tabela-estados">
                <colgroup>
                  <col className="c-estado" />
                  <col className="c-valor" />
                  <col className="c-valor" />
                  <col className="c-valor" />
                </colgroup>
                <thead>
                  <tr>
                    <th className="esq">Estado</th>
                    <th>Boi gordo</th>
                    <th>Vaca gorda</th>
                    <th>Novilha</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrar(d.estados.linhas).map((e) => (
                    <tr key={e.uf}>
                      <td className="esq">{e.estado}</td>
                      {(['boi', 'vaca', 'novilha'] as const).map((k) => (
                        <td key={k} className="num">
                          <PrecoVar preco={e[k]} pct={e[`${k}Var`]} />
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
          <h4>
            Evolução {ufs.length ? 'por estado (Datagro, R$/@)' : 'do indicador Cepea/Esalq (R$/@)'}
            <Info rotulo="Sobre a evolução do boi gordo">
              O Integrare guarda uma cotação por dia; o gráfico aparece a partir do segundo dia. Sem estados escolhidos, mostra o indicador Cepea/Esalq; escolha estados acima para comparar os indicadores da Datagro.
            </Info>
          </h4>
          {comGrafico ? (
            <SerieTempoChart titulo="Evolução do boi gordo" formato={(x) => dec(x)} series={series} />
          ) : (
            <p className="mercado-nota">Histórico em formação: o gráfico aparece a partir do segundo dia.</p>
          )}
        </div>
        <div className="cotacoes-rodape mercado-rodape">
          <span>Fonte: Notícias Agrícolas (Cepea/Esalq, Scot Consultoria e Datagro), dados gratuitos com crédito e link, atualizados a cada 5 minutos.</span>
          <LinkExterno href={NA_BOI}>Acessar Notícias Agrícolas</LinkExterno>
        </div>
      </div>
    </Panel>
  );
}
