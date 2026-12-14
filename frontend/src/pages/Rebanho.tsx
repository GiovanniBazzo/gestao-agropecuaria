// Pecuária: visão geral (indicadores de todos os lotes), uma guia por lote e a ficha de cada animal.
import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  animalMetrics,
  gmdPeriodos,
  gmdNoPeriodo,
  nomeLote,
  nomesLotes,
  resumoLote,
  listaJSON,
  fmt,
  fmtDate,
  money,
  n,
  daysBetween,
  today,
  type Rec,
} from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Empty, Metrics, PageHeader, Panel, Tabs } from '../components/ui.tsx';
import { BarChart, Donut, LineChart, PALETA } from '../components/charts.tsx';
import { tone } from '../components/RecordTable.tsx';

const kg = (v: number, d = 0) => `${fmt(v, d)} kg`;
const gmdTxt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${fmt(v, 3)} kg/dia`);
const urlLote = (nome: string) => `/rebanho/lote/${encodeURIComponent(nome)}`;

/** Preço do kg vivo usado no valor estimado de cada lote (guardado na propriedade). */
function usePrecoLote() {
  const { farm, farms, setFarms } = useApp();
  const precos = (farm.propriedade?.precoKgLote ?? {}) as Record<string, string>;
  const salvar = async (lote: string, v: string) => {
    if ((precos[lote] ?? '') === v) return;
    const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, precoKgLote: { ...precos, [lote]: v } } });
    setFarms(farms.map((x) => (x.id === f.id ? f : x)));
  };
  return { preco: (lote: string) => n(precos[lote] ?? precos['*']), bruto: (lote: string) => precos[lote] ?? '', salvar };
}

function GuiasLotes({ ativo }: { ativo: string }) {
  const { db } = useApp();
  const nav = useNavigate();
  const nomes = nomesLotes(db);
  return (
    <Tabs
      label="Lotes"
      value={ativo}
      onChange={(v) => nav(v ? urlLote(v) : '/rebanho')}
      options={[['', 'Visão geral'], ...nomes.map((l): [string, string, number] => [l, l, resumoLote(db, l).cabecas])]}
    />
  );
}

// ---------------- Visão geral ----------------
export function Rebanho() {
  const { db } = useApp();
  const { preco } = usePrecoLote();
  const nomes = nomesLotes(db);
  const resumos = nomes.map((l) => resumoLote(db, l, preco(l)));
  const cab = resumos.reduce((s, r) => s + r.cabecas, 0);
  const pesoTotal = resumos.reduce((s, r) => s + r.pesoTotal, 0);
  const comGmd = resumos.filter((r) => r.gmdMedio !== null);
  const pesoGmd = comGmd.reduce((s, r) => s + r.cabecas, 0);
  const gmdGeral = pesoGmd ? comGmd.reduce((s, r) => s + r.gmdMedio! * r.cabecas, 0) / pesoGmd : null;
  const porEspecie = new Map<string, number>();
  for (const a of (db.rebanho ?? []).filter((x) => x.situacao === 'Ativo')) porEspecie.set(a.especie, (porEspecie.get(a.especie) ?? 0) + (n(a.quantidade) || 1));

  return (
    <>
      <PageHeader title="Pecuária" desc="Visão geral de todos os lotes. Abra um lote para ver, cadastrar, editar, transferir e excluir os animais dele." sector="pecuaria" />
      <GuiasLotes ativo="" />
      <Metrics
        items={[
          { label: 'Cabeças ativas', value: fmt(cab, 0) },
          { label: 'Lotes', value: String(nomes.length) },
          { label: 'Peso total', value: fmt(pesoTotal, 0), unit: 'kg' },
          { label: 'Peso médio', value: cab ? fmt(pesoTotal / cab, 0) : '—', unit: cab ? 'kg' : '' },
          { label: 'GMD médio', value: gmdGeral !== null ? fmt(gmdGeral, 3) : '—', unit: gmdGeral !== null ? 'kg/dia' : '' },
          { label: 'Valor estimado', value: money(resumos.reduce((s, r) => s + r.valorEstimado, 0)) },
        ]}
      />
      {resumos.length ? (
        <div className="cartoes-lote">
          {resumos.map((r) => (
            <Link key={r.nome} to={urlLote(r.nome)} className="cartao-lote">
              <strong>{r.nome}</strong>
              <span className="muted small">{r.categorias.map((c) => `${c.nome} (${c.cabecas})`).join(' · ') || 'sem animais ativos'}</span>
              <dl>
                <div>
                  <dt>Cabeças</dt>
                  <dd>{r.cabecas}</dd>
                </div>
                <div>
                  <dt>Peso médio</dt>
                  <dd>{r.pesoMedio ? kg(r.pesoMedio) : '—'}</dd>
                </div>
                <div>
                  <dt>Peso total</dt>
                  <dd>{r.pesoTotal ? kg(r.pesoTotal) : '—'}</dd>
                </div>
                <div>
                  <dt>GMD médio</dt>
                  <dd>{gmdTxt(r.gmdMedio)}</dd>
                </div>
                <div>
                  <dt>Valor estimado</dt>
                  <dd>{r.valorEstimado ? money(r.valorEstimado) : '—'}</dd>
                </div>
              </dl>
            </Link>
          ))}
        </div>
      ) : (
        <Empty title="Nenhum animal cadastrado.">Use o formulário abaixo para cadastrar o primeiro animal ou lote.</Empty>
      )}
      {resumos.length > 0 && (
        <div className="grade" style={{ '--min': '340px' } as CSSProperties}>
          <Panel title="GMD médio por lote">
            <BarChart title="GMD médio por lote" data={comGmd.map((r) => ({ label: r.nome, value: r.gmdMedio! }))} format={(v) => fmt(v, 3) + ' kg/dia'} color={PALETA[3]} />
          </Panel>
          <Panel title="Cabeças por espécie">
            <Donut title="Cabeças por espécie" data={[...porEspecie].map(([label, value]) => ({ label, value }))} format={(v) => fmt(v, 0)} />
          </Panel>
        </div>
      )}
      <ModulePage section="rebanho" hideTable semTitulo />
    </>
  );
}

// ---------------- Guia de um lote ----------------
export function LoteRebanho() {
  const { nome = '' } = useParams();
  const lote = decodeURIComponent(nome);
  const { db, farm, reload, toast, nameOf } = useApp();
  const nav = useNavigate();
  const { preco, bruto, salvar } = usePrecoLote();
  const [ini, setIni] = useState('');
  const [fim, setFim] = useState('');
  const [destino, setDestino] = useState('');
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [movendo, setMovendo] = useState(false);
  const r = resumoLote(db, lote, preco(lote), ini || undefined, fim || undefined);
  if (!r.animais.length) {
    return (
      <>
        <PageHeader title={`Lote ${lote}`} sector="pecuaria" actions={<Link className="btn" to="/rebanho">Ver lotes</Link>} />
        <GuiasLotes ativo={lote} />
        <Empty title="Este lote não tem animais.">Os animais podem ter sido transferidos ou excluídos.</Empty>
      </>
    );
  }
  const ids = new Set(r.animais.map((a) => a.id));
  const linhas = r.animais.map((a) => {
    const m = animalMetrics(db, a);
    const per = gmdNoPeriodo(db, a, ini || undefined, fim || undefined);
    const ultima = gmdPeriodos(db, a).at(-1) ?? null;
    return { a, m, per, ultima };
  });
  const media = r.gmdMedio;
  const pesagens = (db.pesagens ?? []).filter((p) => ids.has(p.animal)).sort((x, y) => y.data.localeCompare(x.data));
  const manejos = (db.manejos ?? []).filter((x) => ids.has(x.animal)).sort((x, y) => y.data.localeCompare(x.data));
  const alim = (db.alimentacao ?? []).filter((x) => ids.has(x.animal) || (!x.animal && x.lote?.trim() === lote)).sort((x, y) => y.data.localeCompare(x.data));
  // peso médio do lote por mês (média das pesagens do mês)
  const porMes = new Map<string, number[]>();
  for (const p of pesagens) porMes.set(p.data.slice(0, 7), [...(porMes.get(p.data.slice(0, 7)) ?? []), n(p.peso)]);
  const evolucao = [...porMes].sort(([a], [b]) => a.localeCompare(b)).map(([m, ps]) => ({ label: `${m.slice(5)}/${m.slice(2, 4)}`, value: ps.reduce((s, x) => s + x, 0) / ps.length }));

  async function transferir() {
    const para = destino.trim();
    if (!para || para === lote) return toast('Escolha ou digite o lote de destino.', 'erro');
    setMovendo(true);
    try {
      for (const id of selecao) {
        const a = r.animais.find((x) => x.id === id);
        if (a) await api.update(farm.id, 'rebanho', id, { ...a, lote: para === 'Sem lote' ? '' : para });
      }
      await reload();
      toast(`${selecao.size} animal(is) transferido(s) para ${para}. O histórico individual foi mantido.`);
      setSelecao(new Set());
      if (selecao.size === r.animais.length) nav(urlLote(para));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível transferir.', 'erro');
    } finally {
      setMovendo(false);
    }
  }

  return (
    <>
      <PageHeader
        title={`Lote ${lote}`}
        desc="Somente os animais deste lote. Cadastre, edite, transfira e exclua aqui; o histórico de cada animal acompanha a transferência."
        sector="pecuaria"
        actions={
          <Link className="btn" to="/rebanho">
            Voltar à visão geral
          </Link>
        }
      />
      <GuiasLotes ativo={lote} />
      <Panel title="Resumo do lote">
        <Metrics
          items={[
            { label: 'Animais ativos', value: fmt(r.cabecas, 0) },
            { label: 'Peso médio', value: r.pesoMedio ? fmt(r.pesoMedio, 0) : '—', unit: r.pesoMedio ? 'kg' : '' },
            { label: 'Peso total', value: fmt(r.pesoTotal, 0), unit: 'kg' },
            { label: 'GMD médio', value: media !== null ? fmt(media, 3) : '—', unit: media !== null ? 'kg/dia' : '' },
            { label: 'Valor estimado', value: r.valorEstimado ? money(r.valorEstimado) : '—' },
            { label: 'Custos acumulados', value: money(r.custo) },
          ]}
        />
        <p className="muted small">Categorias: {r.categorias.map((c) => `${c.nome} (${c.cabecas})`).join(' · ') || '—'}. O GMD médio usa só os {r.comGmd} animal(is) com duas pesagens ou mais no período.</p>
        <div className="campos" style={{ marginTop: 8 }}>
          <label className="campo">
            <span>Preço do kg vivo (R$) para o valor estimado</span>
            <input type="number" min={0} step="any" defaultValue={bruto(lote)} key={lote} onBlur={(e) => salvar(lote, e.target.value)} />
          </label>
          <label className="campo">
            <span>GMD a partir de</span>
            <input type="date" value={ini} onChange={(e) => setIni(e.target.value)} />
          </label>
          <label className="campo">
            <span>até</span>
            <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
          </label>
        </div>
      </Panel>

      <Panel title="Ganho médio diário (GMD) por animal" aside={<span className="muted small">{ini || fim ? 'No período escolhido' : 'Todo o período no lote e na propriedade'}</span>}>
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th className="sel no-print">
                  <input type="checkbox" aria-label="Selecionar todos" checked={selecao.size === r.animais.length} onChange={(e) => setSelecao(e.target.checked ? new Set(r.animais.map((a) => a.id!)) : new Set())} />
                </th>
                <th>Animal</th>
                <th>Situação</th>
                <th className="n">Peso inicial</th>
                <th className="n">Peso atual</th>
                <th className="n">Ganho total</th>
                <th className="n">Dias</th>
                <th className="n">GMD no período</th>
                <th className="n">GMD entre as últimas pesagens</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map(({ a, m, per, ultima }) => {
                const g = per?.gmd ?? null;
                const cls = g !== null && g < 0 ? 'perda' : g !== null && media !== null && g < media ? 'abaixo' : '';
                return (
                  <tr key={a.id} className={cls}>
                    <td className="sel no-print">
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${a.idAnimal}`}
                        checked={selecao.has(a.id!)}
                        onChange={(e) =>
                          setSelecao((s) => {
                            const x = new Set(s);
                            if (e.target.checked) x.add(a.id!);
                            else x.delete(a.id!);
                            return x;
                          })
                        }
                      />
                    </td>
                    <td>
                      <Link to={`/rebanho/${a.id}`}>{a.idAnimal}</Link> <span className="muted small">{[a.sexo, a.finalidade].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td>
                      <span className={'etiqueta ' + tone(a.situacao)}>{a.situacao}</span>
                    </td>
                    <td className="n">{per ? kg(per.pesoInicial) : n(a.pesoInicial) ? kg(n(a.pesoInicial)) : '—'}</td>
                    <td className="n">{m.pesoAtual ? kg(m.pesoAtual) : '—'}</td>
                    <td className="n">{per ? kg(per.ganho) : '—'}</td>
                    <td className="n">{per ? per.dias : '—'}</td>
                    <td className="n">
                      <strong>{gmdTxt(g)}</strong>
                      {cls === 'perda' && <small className="aviso-gmd">perda de peso</small>}
                      {cls === 'abaixo' && <small className="aviso-gmd">abaixo da média</small>}
                    </td>
                    <td className="n">{ultima ? `${gmdTxt(ultima.gmd)} (${ultima.dias} dias)` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {selecao.size > 0 && (
          <div className="transferir no-print">
            <label className="campo">
              <span>Transferir {selecao.size} animal(is) para o lote</span>
              <input list="lotes-destino" value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Escolha ou digite um lote novo" />
              <datalist id="lotes-destino">
                {nomesLotes(db)
                  .filter((l) => l !== lote)
                  .map((l) => (
                    <option key={l} value={l} />
                  ))}
              </datalist>
            </label>
            <button className="btn primario" disabled={movendo} onClick={transferir}>
              {movendo ? 'Transferindo…' : 'Transferir'}
            </button>
          </div>
        )}
      </Panel>

      <div className="grade" style={{ '--min': '360px' } as CSSProperties}>
        <Panel title="Evolução do peso médio do lote">
          <LineChart title="Peso médio por mês" data={evolucao} format={(v) => kg(v)} color={PALETA[3]} />
        </Panel>
        <Panel title="GMD por animal">
          <BarChart
            title="GMD por animal"
            data={linhas.filter((x) => x.per?.gmd !== null && x.per).map((x) => ({ label: x.a.idAnimal, value: x.per!.gmd!, color: x.per!.gmd! < 0 ? '#A62A22' : media !== null && x.per!.gmd! < media ? '#C9932B' : undefined }))}
            format={(v) => fmt(v, 3) + ' kg/dia'}
            color={PALETA[3]}
          />
        </Panel>
      </div>

      <ModulePage section="rebanho" filtro={(x) => nomeLote(x) === lote} defaults={{ lote: lote === 'Sem lote' ? '' : lote }} onOpen={(x) => nav(`/rebanho/${x.id}`)} semTitulo />

      <div className="grade" style={{ '--min': '360px' } as CSSProperties}>
        <Panel title="Pesagens do lote" aside={<Link to="/m/pesagens" className="muted small">Lançar pesagem</Link>}>
          <TabelaSimples
            linhas={pesagens.slice(0, 30)}
            colunas={[
              ['Data', (p) => fmtDate(p.data)],
              ['Animal', (p) => nameOf('rebanho', p.animal)],
              ['Peso', (p) => kg(n(p.peso)), true],
            ]}
            vazio="Nenhuma pesagem."
          />
        </Panel>
        <Panel title="Manejo sanitário" aside={<Link to="/m/manejos" className="muted small">Lançar manejo</Link>}>
          <TabelaSimples
            linhas={manejos.slice(0, 30)}
            colunas={[
              ['Data', (x) => fmtDate(x.data)],
              ['Animal', (x) => nameOf('rebanho', x.animal)],
              ['Manejo', (x) => [x.tipo, x.produto].filter(Boolean).join(' · ')],
              ['Custo', (x) => (x.custo ? money(n(x.custo)) : '—'), true],
            ]}
            vazio="Nenhum manejo."
          />
        </Panel>
        <Panel title="Alimentação" aside={<Link to="/m/alimentacao" className="muted small">Lançar consumo</Link>}>
          <TabelaSimples
            linhas={alim.slice(0, 30)}
            colunas={[
              ['Data', (x) => fmtDate(x.data)],
              ['Para', (x) => (x.animal ? nameOf('rebanho', x.animal) : `lote ${x.lote}`)],
              ['Alimento', (x) => x.produto],
              ['Quantidade', (x) => kg(n(x.kg)), true],
              ['Custo', (x) => money(n(x.kg) * n(x.preco)), true],
            ]}
            vazio="Nenhum consumo."
          />
        </Panel>
        <Panel title="Custos do lote">
          <Donut
            title="Custos do lote"
            data={[
              { label: 'Compra', value: r.animais.reduce((s, a) => s + n(a.compra), 0) },
              { label: 'Manejos', value: manejos.reduce((s, x) => s + n(x.custo), 0) },
              { label: 'Alimentação', value: alim.reduce((s, x) => s + n(x.kg) * n(x.preco), 0) },
              { label: 'Outros', value: r.animais.reduce((s, a) => s + n(a.outros), 0) },
            ]}
            format={money}
          />
        </Panel>
      </div>
    </>
  );
}

function TabelaSimples(props: { linhas: Rec[]; colunas: [string, (r: Rec) => string, boolean?][]; vazio: string }) {
  if (!props.linhas.length) return <p className="muted small">{props.vazio}</p>;
  return (
    <div className="tabela-wrap">
      <table>
        <thead>
          <tr>
            {props.colunas.map(([t, , num]) => (
              <th key={t} className={num ? 'n' : ''}>
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.linhas.map((r) => (
            <tr key={r.id}>
              {props.colunas.map(([t, f, num]) => (
                <td key={t} className={num ? 'n' : ''}>
                  {f(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------- Ficha do animal ----------------
export function FichaAnimal() {
  const { id } = useParams();
  const { db, nameOf } = useApp();
  const a = (db.rebanho ?? []).find((x) => x.id === id);
  if (!a) return <Empty title="Animal não encontrado." />;
  const m = animalMetrics(db, a);
  const periodos = gmdPeriodos(db, a);
  const manejos = (db.manejos ?? []).filter((x) => x.animal === id).sort((x, y) => y.data.localeCompare(x.data));
  const alim = (db.alimentacao ?? []).filter((x) => x.animal === id);
  const crias = (db.crias ?? []).filter((x) => x.mae === id || x.pai === id);
  const idade = a.nascimento ? daysBetween(a.nascimento, a.saida || today()) : null;
  const historico = listaJSON(a.historicoLotes);

  return (
    <>
      <PageHeader
        title={`Animal ${a.idAnimal}`}
        desc={[a.especie, a.raca, a.sexo, a.finalidade, `lote ${nomeLote(a)}`].filter(Boolean).join(' · ')}
        sector="pecuaria"
        actions={
          <>
            <Link className="btn" to="/m/pesagens">
              Lançar pesagem
            </Link>
            <Link className="btn" to={urlLote(nomeLote(a))}>
              Voltar ao lote
            </Link>
          </>
        }
      />
      <Metrics
        items={[
          { label: 'Situação', value: a.situacao },
          { label: 'Peso inicial', value: periodos[0] ? fmt(periodos[0].pesoInicial, 0) : n(a.pesoInicial) ? fmt(n(a.pesoInicial), 0) : '—', unit: 'kg' },
          { label: 'Peso atual', value: m.pesoAtual ? fmt(m.pesoAtual, 0) : '—', unit: m.pesoAtual ? 'kg' : '' },
          { label: 'Ganho total', value: m.ganho !== null ? fmt(m.ganho, 0) : '—', unit: m.ganho !== null ? 'kg' : '' },
          { label: 'GMD no período todo', value: m.gmd !== null ? fmt(m.gmd, 3) : '—', unit: m.gmd !== null ? 'kg/dia' : '' },
          { label: 'Idade', value: idade !== null ? fmt(idade / 30.4, 0) : '—', unit: idade !== null ? 'meses' : '' },
          { label: 'Custo acumulado', value: money(m.custoTotal) },
          ...(m.lucro !== null ? [{ label: 'Resultado da venda', value: money(m.lucro), tone: (m.lucro >= 0 ? 'positivo' : 'negativo') as 'positivo' | 'negativo' }] : []),
        ]}
      />
      <div className="grade" style={{ '--min': '380px', marginTop: 16 } as CSSProperties}>
        <Panel title="Evolução de peso">
          <LineChart
            title="Peso"
            data={[
              ...(periodos.length ? [{ label: fmtDate(periodos[0].inicio).slice(0, 5), value: periodos[0].pesoInicial }] : []),
              ...periodos.map((p) => ({ label: fmtDate(p.fim).slice(0, 5), value: p.pesoFinal })),
            ]}
            format={(v) => kg(v)}
            color={PALETA[3]}
          />
        </Panel>
        <Panel title="GMD entre pesagens">
          <BarChart
            title="GMD entre pesagens"
            data={periodos.filter((p) => p.gmd !== null).map((p) => ({ label: `${fmtDate(p.inicio).slice(0, 5)} → ${fmtDate(p.fim).slice(0, 5)}`, value: p.gmd! }))}
            format={(v) => fmt(v, 3) + ' kg/dia'}
            color={PALETA[3]}
          />
        </Panel>
      </div>
      <Panel title="Pesagens consecutivas">
        {periodos.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>De</th>
                  <th>Até</th>
                  <th className="n">Peso inicial</th>
                  <th className="n">Peso final</th>
                  <th className="n">Dias</th>
                  <th className="n">Ganho</th>
                  <th className="n">GMD</th>
                </tr>
              </thead>
              <tbody>
                {periodos.map((p) => (
                  <tr key={p.inicio + p.fim} className={p.gmd !== null && p.gmd < 0 ? 'perda' : ''}>
                    <td>{fmtDate(p.inicio)}</td>
                    <td>{fmtDate(p.fim)}</td>
                    <td className="n">{kg(p.pesoInicial)}</td>
                    <td className="n">{kg(p.pesoFinal)}</td>
                    <td className="n">{p.dias}</td>
                    <td className="n">{kg(p.ganho)}</td>
                    <td className="n">{gmdTxt(p.gmd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">São necessárias duas pesagens (ou o peso de entrada com data e uma pesagem) para calcular o GMD.</p>
        )}
      </Panel>
      <div className="grade" style={{ '--min': '380px' } as CSSProperties}>
        <Panel title="Composição do custo">
          <Donut
            title="Custo"
            data={[
              { label: 'Compra', value: n(a.compra) },
              { label: 'Manejos', value: m.custoManejo },
              { label: 'Alimentação', value: m.custoAlimentacao },
              { label: 'Outros', value: n(a.outros) },
            ]}
            format={money}
          />
        </Panel>
        <Panel title="Histórico de lotes">
          {historico.length ? (
            <ul className="lista-simples">
              {historico.map((h, i) => (
                <li key={i}>
                  {fmtDate(h.data)}: de {h.de} para {h.para}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Sempre esteve no lote {nomeLote(a)}.</p>
          )}
        </Panel>
      </div>
      <Panel title="Manejos">
        {manejos.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Tipo</th>
                  <th>Produto</th>
                  <th>Próximo</th>
                  <th className="n">Custo</th>
                </tr>
              </thead>
              <tbody>
                {manejos.map((x) => (
                  <tr key={x.id}>
                    <td>{fmtDate(x.data)}</td>
                    <td>{x.tipo}</td>
                    <td>{x.produto || x.descricao}</td>
                    <td>{fmtDate(x.proximo)}</td>
                    <td className="n">{x.custo ? money(n(x.custo)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">Nenhum manejo registrado.</p>
        )}
      </Panel>
      <div className="grade">
        <Panel title="Genealogia">
          <p>Mãe: {a.mae ? <Link to={`/rebanho/${a.mae}`}>{nameOf('rebanho', a.mae)}</Link> : '—'}</p>
          <p>Pai: {a.pai ? <Link to={`/rebanho/${a.pai}`}>{nameOf('rebanho', a.pai)}</Link> : '—'}</p>
          {crias.length > 0 && <p style={{ marginTop: 8 }}>Crias: {crias.map((c) => c.cria).join(', ')}</p>}
        </Panel>
        <Panel title="Alimentação individual">
          <p>
            {kg(alim.reduce((s, x) => s + n(x.kg), 0))} fornecidos · {money(m.custoAlimentacao)}
          </p>
        </Panel>
      </div>
    </>
  );
}
