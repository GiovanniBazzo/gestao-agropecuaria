// Fertilidade do solo (Beta): análises por talhão, interpretação, calagem, adubação, formulações,
// aprovação técnica, histórico e comparação. Regras em backend/src/shared/solo (Manual RS/SC 2016).
import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { solo, estoqueInsumos, textoSaldo, fmt, fmtDate, money, n, addDays, today, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Empty, Metrics, PageHeader, Panel, Tabs } from '../components/ui.tsx';
import { LineChart } from '../components/charts.tsx';
import { SoloTabelas, TABELAS_SOLO, secoesSolo, refTexto } from '../components/SoloTabelas.tsx';
import { baixar, gerarXlsx, imprimirRelatorio, type Secao } from '../exportar.ts';

const AVISO_BETA = (
  <p className="aviso-beta">
    <strong>Módulo Beta.</strong> As interpretações e recomendações seguem o Manual de Calagem e Adubação para os Estados do RS e de SC (CQFS-RS/SC, 2016) e são calculadas no próprio
    sistema, sem inteligência artificial. Elas precisam ser revisadas e aprovadas por um responsável técnico antes do uso. As tabelas do manual pertencem ao NRS-SBCS; o uso comercial
    depende de autorização (contato@sbcs-nrs.org.br).
  </p>
);
const titulo = (
  <>
    Fertilidade do solo <span className="selo-beta">Beta</span>
  </>
);

/** Análise 10–20 cm do mesmo talhão e data (para o plantio direto consolidado). */
const camada1020 = (db: Record<string, Rec[]>, r: Rec) =>
  (db.analisesSolo ?? []).find((x) => x.id !== r.id && x.talhao === r.talhao && x.data === r.data && x.profundidade === '10–20 cm') ?? null;

export function Fertilidade() {
  const nav = useNavigate();
  const [aba, setAba] = useState<'analises' | 'historico'>('analises');
  return (
    <>
      <PageHeader title={titulo} desc="Análises de solo por propriedade, safra, talhão e profundidade, com interpretação, calagem e adubação." sector="agricultura" />
      {AVISO_BETA}
      <Tabs label="Visualização" value={aba} onChange={setAba} options={[['analises', 'Análises'], ['historico', 'Histórico e comparação']]} />
      {aba === 'analises' ? <ModulePage section="analisesSolo" semTitulo onOpen={(r) => nav(`/fertilidade/${r.id}`)} /> : <HistoricoSolo />}
    </>
  );
}

// ---------------- Ficha da análise ----------------
interface Opcao {
  chave: string;
  nome: string;
  n: number;
  p: number;
  k: number;
  precoKg: number;
  doEstoque: boolean;
}
export function FichaAnalise() {
  const { id } = useParams();
  const { db, farm, reload, toast, nameOf } = useApp();
  const r = (db.analisesSolo ?? []).find((x) => x.id === id);
  const plano0 = r?.plano ? (JSON.parse(r.plano) as Record<string, string>) : {};
  const [precoKcl, setPrecoKcl] = useState(plano0.precoKcl ?? '');
  const [precoUreia, setPrecoUreia] = useState(plano0.precoUreia ?? '');
  const [precoCalc, setPrecoCalc] = useState(plano0.precoCalcario ?? '');
  const [extra, setExtra] = useState({ nome: '', preco: '' });
  const [escolha, setEscolha] = useState(plano0.formula ?? '');
  const [busy, setBusy] = useState(false);
  if (!r) return <Empty title="Análise não encontrada." />;
  const talhao = (db.areas ?? []).find((a) => a.id === r.talhao);
  const area = n(talhao?.area);
  const c10 = r.sistema === 'Plantio direto consolidado' ? camada1020(db, r) : null;
  const cal = solo.calagem(r, c10);
  const adub = solo.adubacao(r);
  const estoque = estoqueInsumos(db);
  const precoEst = (re: RegExp) => estoque.find((e) => e.unidade === 'kg' && re.test(e.produto))?.preco;
  const pKcl = n(precoKcl) || precoEst(/kcl|cloreto de pot/i) || 0;
  const pUreia = n(precoUreia) || precoEst(/ureia|uréia/i) || 0;
  const pCalcT = n(precoCalc) || (precoEst(/calc[aá]rio/i) ?? 0) * 1000;
  // formulações: fertilizantes comprados com composição + a digitada
  const opcoes: Opcao[] = estoque
    .filter((e) => e.categoria === 'Fertilizantes' && e.unidade === 'kg')
    .map((e) => {
      const comp = e.composicao ? { n: n(e.composicao.n), p: n(e.composicao.p), k: n(e.composicao.k) } : solo.lerFormula(e.produto);
      return comp && comp.n + comp.p + comp.k > 0 ? { chave: e.chave, nome: e.produto, ...comp, precoKg: e.preco, doEstoque: true } : null;
    })
    .filter((x): x is Opcao => !!x);
  const extraF = solo.lerFormula(extra.nome);
  if (extraF) opcoes.push({ chave: 'extra', nome: extra.nome.trim(), ...extraF, precoKg: n(extra.preco), doEstoque: false });
  const planos = adub ? opcoes.map((o) => solo.planejarFormulacao({ n: adub.n, p: adub.p, k: adub.k }, { nome: o.nome, n: o.n, p: o.p, k: o.k, precoKg: o.precoKg }, pKcl, pUreia)) : [];
  const menor = planos.length ? Math.min(...planos.filter((p) => p.custoHa > 0).map((p) => p.custoHa)) : 0;
  const escolhido = planos.find((p) => p.formulacao.nome === escolha) ?? null;
  const custoCalHa = cal.doseT * pCalcT;
  const custoHa = custoCalHa + (escolhido?.custoHa ?? 0);
  const aprovada = r.situacao === 'Aprovada';
  const saldo = (nome: string) => estoque.find((e) => e.unidade === 'kg' && e.produto.toLowerCase() === nome.toLowerCase());

  const planoSalvo = () => ({
    formula: escolhido?.formulacao.nome ?? '',
    doseHa: escolhido ? String(Math.round(escolhido.doseHa)) : '',
    kclHa: escolhido ? String(Math.round(escolhido.complementoK)) : '',
    ureiaHa: escolhido ? String(Math.round(escolhido.complementoN)) : '',
    calcarioTHa: cal.doseT ? cal.doseT.toFixed(2) : '',
    precoKcl: String(pKcl || ''),
    precoUreia: String(pUreia || ''),
    precoCalcario: String(pCalcT || ''),
    precoFormula: escolhido ? String(escolhido.formulacao.precoKg) : '',
    custoHa: custoHa.toFixed(2),
    area: String(area),
  });
  async function salvarPlano() {
    setBusy(true);
    try {
      await api.update(farm.id, 'analisesSolo', r!.id!, { ...r!, plano: JSON.stringify(planoSalvo()) });
      await reload();
      toast('Planejamento salvo na análise.');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível salvar.', 'erro');
    } finally {
      setBusy(false);
    }
  }
  const necessidades = () => {
    const pl = planoSalvo();
    const itens: { produto: string; kg: number; preco: number }[] = [];
    if (escolhido) itens.push({ produto: escolhido.formulacao.nome, kg: escolhido.doseHa * area, preco: escolhido.formulacao.precoKg });
    if (escolhido?.complementoK) itens.push({ produto: 'Cloreto de potássio (KCl)', kg: escolhido.complementoK * area, preco: pKcl });
    if (escolhido?.complementoN) itens.push({ produto: 'Ureia', kg: escolhido.complementoN * area, preco: pUreia });
    if (cal.doseT) itens.push({ produto: 'Calcário', kg: cal.doseT * 1000 * area, preco: pCalcT / 1000 });
    return { pl, itens: itens.map((i) => ({ ...i, comprar: Math.max(0, i.kg - Math.max(0, saldo(i.produto)?.saldo ?? 0)) })) };
  };
  async function gerarCotacao() {
    const { itens } = necessidades();
    const comprar = itens.filter((i) => i.comprar > 0.5);
    if (!comprar.length) return toast('O estoque já atende toda a recomendação.');
    setBusy(true);
    try {
      await api.create(farm.id, 'precos', {
        data: today(),
        safra: r!.safra,
        tipo: 'Cotação',
        categoria: 'Fertilizantes',
        fornecedor: 'A definir',
        obs: `Gerada pela análise de solo ${r!.amostra} (${nameOf('areas', r!.talhao)}).`,
        itens: JSON.stringify(comprar.map((i) => ({ produto: i.produto, quantidade: String(Math.ceil(i.comprar)), unidade: 'kg', preco: String(i.preco || 0.01), ...(i.produto === 'Calcário' ? { classificacao: 'Corretivos' } : {}) }))),
      });
      await reload();
      toast('Cotação criada em Compra X Preço › Fertilizantes. Ajuste fornecedor e preços.');
    } catch (e) {
      toast(e instanceof ApiError ? Object.values(e.fields ?? {})[0] || e.message : 'Não foi possível criar a cotação.', 'erro');
    } finally {
      setBusy(false);
    }
  }
  async function preverFinanceiro() {
    setBusy(true);
    try {
      await api.create(farm.id, 'financeiro', {
        tipo: 'Despesa',
        status: 'Pendente',
        vencimento: addDays(today(), 30),
        atividade: 'Agricultura',
        categoria: 'Compra de sementes, fertilizantes e defensivos',
        descricao: `Previsão: calagem e adubação — ${nameOf('areas', r!.talhao)} (análise ${r!.amostra})`,
        valor: (custoHa * area).toFixed(2),
        safra: r!.safra,
        talhao: r!.talhao,
        obs: 'Valor estimado pela análise de solo. Exclua esta previsão quando a compra for registrada, para não duplicar.',
      });
      await reload();
      toast('Previsão lançada no financeiro como conta a pagar.');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível lançar.', 'erro');
    } finally {
      setBusy(false);
    }
  }

  const exportar = (): Secao[] => [
    { titulo: 'Identificação', colunas: [{ titulo: 'Campo' }, { titulo: 'Valor' }], linhas: [['Propriedade', farm.nome], ['Talhão', nameOf('areas', r.talhao)], ['Safra', r.safra], ['Data da coleta', fmtDate(r.data)], ['Amostra', r.amostra], ['Profundidade', r.profundidade], ['Laboratório', r.laboratorio], ['Situação técnica', r.situacao], ['Responsável', [r.responsavel, r.registro].filter(Boolean).join(' · ')], ['Parecer', r.parecer]] },
    ...secoesSolo(r),
    { titulo: 'Diagnóstico', colunas: [{ titulo: 'Diagnóstico da fertilidade' }], linhas: solo.diagnostico(r).map((d) => [d]) },
    { titulo: 'Calagem', colunas: [{ titulo: 'Item' }, { titulo: 'Valor' }], linhas: [['Sistema', r.sistema || 'Convencional'], ['Decisão', cal.motivo], ['Dose PRNT 100% (t/ha)', cal.doseT100 ? cal.doseT100.toFixed(2) : '0'], [`Dose com PRNT ${r.prnt || 100}% (t/ha)`, cal.doseT.toFixed(2)], ['Dose no talhão (t)', (cal.doseT * area).toFixed(2)], ['Aplicação', cal.modo], ['Amostragem', cal.amostragem], ['Manual', cal.refs.map(refTexto).join('; ')], ...cal.avisos.map((a) => ['Aviso', a] as [string, string])] },
    ...(adub ? [{ titulo: 'Adubação', colunas: [{ titulo: 'Nutriente' }, { titulo: 'kg/ha', tipo: 'numero' as const }, { titulo: 'kg no talhão', tipo: 'numero' as const }, { titulo: 'Observação' }], linhas: [['N', adub.n, adub.n !== null ? adub.n * area : null, adub.nFaixa ? `faixa ${adub.nFaixa}` : ''], ['P₂O₅', adub.p, adub.p * area, `P ${adub.classeP ?? '—'}${adub.pAte ? ' (até)' : ''}`], ['K₂O', adub.k, adub.k * area, `K ${adub.classeK ?? '—'}${adub.kAte ? ' (até)' : ''}`], ...adub.notas.map((t) => ['Nota', null, null, t] as [string, null, null, string])] } satisfies Secao] : []),
    ...(planos.length ? [{ titulo: 'Formulações', colunas: [{ titulo: 'Formulação' }, { titulo: 'kg/ha', tipo: 'numero' as const }, { titulo: 'KCl kg/ha', tipo: 'numero' as const }, { titulo: 'Ureia kg/ha', tipo: 'numero' as const }, { titulo: 'Custo/ha', tipo: 'dinheiro' as const }, { titulo: 'Custo no talhão', tipo: 'dinheiro' as const }], linhas: planos.map((p) => [p.formulacao.nome, Math.round(p.doseHa), Math.round(p.complementoK), Math.round(p.complementoN), p.custoHa, p.custoHa * area]) } satisfies Secao] : []),
  ];
  const tituloRel = `Análise de solo ${r.amostra} — ${nameOf('areas', r.talhao)} — ${farm.nome}`;

  return (
    <>
      <PageHeader
        title={`Análise ${r.amostra} · ${r.profundidade}`}
        desc={`${nameOf('areas', r.talhao)} · safra ${r.safra} · coleta em ${fmtDate(r.data)}${r.laboratorio ? ' · ' + r.laboratorio : ''}`}
        sector="agricultura"
        actions={
          <>
            <button className="btn" onClick={() => imprimirRelatorio(tituloRel, `Manual RS/SC 2016 · módulo Beta · ${r.situacao}${r.responsavel ? ' por ' + r.responsavel : ''} · emitido em ${new Date().toLocaleDateString('pt-BR')}`, exportar()) || toast('Libere as janelas pop-up para gerar o PDF.', 'erro')}>
              Exportar PDF
            </button>
            <button className="btn" onClick={() => baixar(gerarXlsx(exportar()), `analise-solo-${r.amostra}.xlsx`)}>
              Exportar Excel
            </button>
            <Link className="btn" to="/fertilidade">
              Voltar
            </Link>
          </>
        }
      />
      {AVISO_BETA}
      <Panel title="Situação técnica">
        <p style={{ margin: 0 }}>
          <span className={'etiqueta ' + (aprovada ? 'ok' : r.situacao === 'Reprovada' ? 'alerta' : 'grao')}>{r.situacao || 'Em revisão'}</span>{' '}
          {aprovada ? `Aprovada por ${r.responsavel}${r.registro ? ` (${r.registro})` : ''} em ${fmtDate(r.dataAprovacao)}.` : 'Edite a análise para registrar a revisão e a aprovação do responsável técnico.'}
        </p>
        {r.parecer && <p className="small">Parecer: {r.parecer}</p>}
      </Panel>
      <Panel title="Parâmetros químicos">
        <SoloTabelas rec={r} />
      </Panel>
      <Panel title="Diagnóstico da fertilidade">
        <ul className="lista-simples">
          {solo.diagnostico(r).map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </Panel>
      <div className="grade" style={{ '--min': '380px' } as CSSProperties}>
        <Panel title="Calagem" className="recomendacao">
          <p>{cal.motivo}</p>
          <dl>
            <div>
              <dt>Sistema</dt>
              <dd>{r.sistema || 'Convencional'}</dd>
            </div>
            <div>
              <dt>Dose (PRNT 100%)</dt>
              <dd>{fmt(cal.doseT100, 2)} t/ha</dd>
            </div>
            <div>
              <dt>Dose com PRNT {r.prnt || 100}%</dt>
              <dd>{fmt(cal.doseT, 2)} t/ha</dd>
            </div>
            <div>
              <dt>No talhão ({fmt(area)} ha)</dt>
              <dd>{fmt(cal.doseT * area, 2)} t</dd>
            </div>
            {cal.modo && (
              <div>
                <dt>Aplicação</dt>
                <dd>{cal.modo}</dd>
              </div>
            )}
          </dl>
          {cal.avisos.map((a) => (
            <p key={a} className="aviso-rascunho" style={{ marginTop: 8 }}>
              {a}
            </p>
          ))}
          <p className="ref-manual">Manual: {cal.refs.map(refTexto).join('; ')}</p>
          {!r.sistema && <p className="muted small">Sem sistema de cultivo informado: considerado convencional.</p>}
        </Panel>
        <Panel title="Adubação" className="recomendacao">
          {adub ? (
            <>
              <p>
                {adub.cultura}, expectativa {fmt(adub.expectativa, 1)} {solo.CULTURAS_RECOMENDACAO.includes(adub.cultura) ? '' : ''}t/ha, {r.cultivo || '1º cultivo'}.
              </p>
              <dl>
                <div>
                  <dt>Nitrogênio (N)</dt>
                  <dd>{adub.n !== null ? `${fmt(adub.n, 0)} kg/ha` : '—'}</dd>
                </div>
                <div>
                  <dt>Fósforo (P₂O₅)</dt>
                  <dd>
                    {adub.pAte ? 'até ' : ''}
                    {fmt(adub.p, 0)} kg/ha
                  </dd>
                </div>
                <div>
                  <dt>Potássio (K₂O)</dt>
                  <dd>
                    {adub.kAte ? 'até ' : ''}
                    {fmt(adub.k, 0)} kg/ha
                  </dd>
                </div>
              </dl>
              <ul className="lista-simples small">
                {adub.notas.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <p className="ref-manual">Manual: {adub.refs.map(refTexto).join('; ')}</p>
            </>
          ) : (
            <p className="muted small">Edite a análise e escolha a cultura a implantar para calcular a adubação.</p>
          )}
        </Panel>
      </div>
      {adub && (
        <Panel title="Comparar formulações">
          <div className="campos">
            <label className="campo">
              <span>Outra formulação (N-P-K)</span>
              <input placeholder="Ex.: 05-30-15" value={extra.nome} onChange={(e) => setExtra({ ...extra, nome: e.target.value })} />
            </label>
            <label className="campo">
              <span>Preço dela (R$/kg)</span>
              <input type="number" min={0} step="any" value={extra.preco} onChange={(e) => setExtra({ ...extra, preco: e.target.value })} />
            </label>
            <label className="campo">
              <span>Preço do KCl (R$/kg)</span>
              <input type="number" min={0} step="any" value={precoKcl} placeholder={pKcl ? String(pKcl.toFixed(2)) : ''} onChange={(e) => setPrecoKcl(e.target.value)} />
            </label>
            <label className="campo">
              <span>Preço da ureia (R$/kg)</span>
              <input type="number" min={0} step="any" value={precoUreia} placeholder={pUreia ? String(pUreia.toFixed(2)) : ''} onChange={(e) => setPrecoUreia(e.target.value)} />
            </label>
            <label className="campo">
              <span>Preço do calcário (R$/t)</span>
              <input type="number" min={0} step="any" value={precoCalc} placeholder={pCalcT ? String(pCalcT.toFixed(0)) : ''} onChange={(e) => setPrecoCalc(e.target.value)} />
            </label>
          </div>
          {planos.length ? (
            <div className="tabela-wrap">
              <table>
                <thead>
                  <tr>
                    <th />
                    <th>Formulação</th>
                    <th className="n">Dose (kg/ha)</th>
                    <th className="n">Fornece N-P₂O₅-K₂O</th>
                    <th className="n">KCl (kg/ha)</th>
                    <th className="n">Ureia (kg/ha)</th>
                    <th className="n">Custo por hectare</th>
                    <th className="n">Custo no talhão</th>
                    <th>Estoque</th>
                  </tr>
                </thead>
                <tbody>
                  {planos.map((p) => {
                    const est = saldo(p.formulacao.nome);
                    const precisa = p.doseHa * area;
                    return (
                      <tr key={p.formulacao.nome} className={p.custoHa === menor && menor > 0 ? 'melhor' : ''}>
                        <td>
                          <input type="radio" name="formula" aria-label={`Escolher ${p.formulacao.nome}`} checked={escolha === p.formulacao.nome} onChange={() => setEscolha(p.formulacao.nome)} />
                        </td>
                        <td>
                          {p.formulacao.nome} {p.custoHa === menor && menor > 0 && <span className="etiqueta ok">menor custo</span>}
                        </td>
                        <td className="n">{fmt(p.doseHa, 0)}</td>
                        <td className="n">
                          {fmt(p.forneceN, 0)}-{fmt(p.forneceP, 0)}-{fmt(p.forneceK, 0)}
                        </td>
                        <td className="n">{p.complementoK ? fmt(p.complementoK, 0) : '—'}</td>
                        <td className="n">{p.complementoN ? fmt(p.complementoN, 0) : '—'}</td>
                        <td className="n">{p.formulacao.precoKg ? money(p.custoHa) : 'informe o preço'}</td>
                        <td className="n">{p.formulacao.precoKg ? money(p.custoHa * area) : '—'}</td>
                        <td className="small">{est ? (est.saldo >= precisa ? `suficiente (${textoSaldo(est, est.saldo)})` : `faltam ${textoSaldo(est, precisa - Math.max(0, est.saldo))}`) : 'sem estoque'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted small">Nenhum fertilizante com composição no estoque. Digite uma formulação acima (ex.: 05-30-15) ou cadastre a compra com N, P₂O₅ e K₂O.</p>
          )}
          <p className="muted small">A dose atende o P₂O₅ recomendado; falta de K₂O é completada com KCl (60%) e de N com ureia (45%) em cobertura.</p>
          <Metrics
            items={[
              { label: 'Calagem por hectare', value: money(custoCalHa) },
              { label: 'Adubação por hectare', value: escolhido ? money(escolhido.custoHa) : '—' },
              { label: 'Custo por hectare', value: money(custoHa) },
              { label: `Custo no talhão (${fmt(area)} ha)`, value: money(custoHa * area) },
            ]}
          />
          <div className="form-acoes" style={{ marginTop: 12 }}>
            <button className="btn primario" disabled={busy || !escolhido} onClick={salvarPlano}>
              Salvar planejamento
            </button>
            <button className="btn" disabled={busy || !aprovada || !escolhido} onClick={gerarCotacao} title={aprovada ? '' : 'Aprove a análise primeiro'}>
              Gerar cotação em Compra X Preço
            </button>
            <button className="btn" disabled={busy || !aprovada || !custoHa} onClick={preverFinanceiro} title={aprovada ? '' : 'Aprove a análise primeiro'}>
              Lançar previsão no financeiro
            </button>
            {!aprovada && <small className="muted">Cotação, financeiro e plantio ficam disponíveis depois da aprovação técnica.</small>}
          </div>
          {r.plano && aprovada && <p className="muted small">O planejamento salvo aparece como sugestão no cadastro do plantio deste talhão e safra.</p>}
        </Panel>
      )}
    </>
  );
}

// ---------------- Histórico e comparação ----------------
const PARAMETROS: [string, string][] = TABELAS_SOLO.flatMap((t) => t.linhas.map(([c, nome]) => [c, nome] as [string, string]));
function HistoricoSolo() {
  const { db, nameOf } = useApp();
  const todas = db.analisesSolo ?? [];
  const talhoes = [...new Set(todas.map((a) => a.talhao))];
  const [talhao, setTalhao] = useState(talhoes[0] ?? '');
  const [param, setParam] = useState('p');
  const [sel, setSel] = useState<string[]>([]);
  if (!todas.length) return <Empty title="Nenhuma análise cadastrada." />;
  const doTalhao = todas.filter((a) => a.talhao === talhao).sort((a, b) => a.data.localeCompare(b.data));
  const profundidades = [...new Set(doTalhao.map((a) => a.profundidade))];
  const escolhidas = doTalhao.filter((a) => sel.includes(a.id!));
  return (
    <>
      <Panel title="Evolução ao longo das safras">
        <div className="campos">
          <label className="campo">
            <span>Talhão</span>
            <select value={talhao} onChange={(e) => (setTalhao(e.target.value), setSel([]))}>
              {talhoes.map((t) => (
                <option key={t} value={t}>
                  {nameOf('areas', t)}
                </option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>Parâmetro</span>
            <select value={param} onChange={(e) => setParam(e.target.value)}>
              {PARAMETROS.map(([c, nome]) => (
                <option key={c} value={c}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grade" style={{ '--min': '340px' } as CSSProperties}>
          {profundidades.map((p) => {
            const pts = doTalhao.filter((a) => a.profundidade === p).map((a) => ({ label: `${a.safra} ${fmtDate(a.data).slice(0, 5)}`, value: solo.interpretar(a)[param]?.valor ?? NaN })).filter((x) => Number.isFinite(x.value));
            return (
              <div key={p}>
                <strong className="small">{p}</strong>
                <LineChart title={`${p}`} data={pts} format={(v) => fmt(v, 2)} />
              </div>
            );
          })}
        </div>
      </Panel>
      <Panel title="Comparar análises e profundidades" aside={<span className="muted small">Marque até 4 análises</span>}>
        <div className="lista-talhoes" style={{ border: 0, padding: 0 }}>
          {doTalhao.map((a) => (
            <label key={a.id} style={{ display: 'inline-flex', gap: 6, marginRight: 14 }}>
              <input type="checkbox" checked={sel.includes(a.id!)} disabled={!sel.includes(a.id!) && sel.length >= 4} onChange={(e) => setSel(e.target.checked ? [...sel, a.id!] : sel.filter((x) => x !== a.id))} />
              {fmtDate(a.data)} · {a.amostra} · {a.profundidade}
            </label>
          ))}
        </div>
        {escolhidas.length > 0 && (
          <div className="tabela-wrap">
            <table className="tabela-solo">
              <thead>
                <tr>
                  <th>Parâmetro</th>
                  {escolhidas.map((a) => (
                    <th key={a.id} className="n">
                      {fmtDate(a.data)}
                      <br />
                      {a.amostra} · {a.profundidade}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PARAMETROS.map(([c, nome]) => (
                  <tr key={c}>
                    <td>{nome}</td>
                    {escolhidas.map((a) => {
                      const x = solo.interpretar(a)[c];
                      const nv = x?.classe ? solo.NIVEL[x.classe] : 0;
                      return (
                        <td key={a.id} className={'n' + (nv ? ` nivel nivel-${nv}` : '')} title={[x?.classe, refTexto(x?.ref ?? null)].filter(Boolean).join(' · ')}>
                          {x?.valor !== null && x?.valor !== undefined ? fmt(x.valor, 2) : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
