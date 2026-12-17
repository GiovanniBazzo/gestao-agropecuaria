// Fertilidade do solo (Beta): análises por talhão, interpretação, calagem, adubação, formulações,
// aprovação técnica, histórico e comparação. Regras em backend/src/shared/solo (Manual RS/SC 2016).
import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { solo, estoqueInsumos, textoSaldo, fertilizantesDoEstoque, planejarAdubacao, composicaoDoProduto, has, fmt, fmtDate, money, n, addDays, today, type Rec, type FonteNutriente } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Empty, Metrics, PageHeader, Panel, Tabs } from '../components/ui.tsx';
import { LineChart } from '../components/charts.tsx';
import { SoloTabelas, SoloTabelasMulti, TABELAS_SOLO, secoesSolo, secoesSoloMulti, refTexto, LegendaSolo } from '../components/SoloTabelas.tsx';
import { RecomendacaoSolo, camada1020, secoesRecomendacao, PontosFornecidos, BarrasAtendimento } from '../components/RecomendacaoSolo.tsx';
import { familiasDeTalhoes } from '../relatorioTalhao.ts';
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


export function Fertilidade() {
  const { db } = useApp();
  const nav = useNavigate();
  const { guia = '' } = useParams();
  const familias = familiasDeTalhoes(db.areas ?? []);
  const comAnalise = (f: (typeof familias)[number]) => (db.analisesSolo ?? []).filter((x) => f.ids.has(x.talhao)).length;
  const atual = guia === 'comparar' ? 'comparar' : (familias.find((f) => f.chave === guia)?.chave ?? familias.find((f) => comAnalise(f) > 0)?.chave ?? familias[0]?.chave ?? '');
  const familia = familias.find((f) => f.chave === atual);
  return (
    <>
      <PageHeader title={titulo} desc="Análises de solo separadas por talhão, com interpretação, calagem, adubação, histórico e comparação." sector="agricultura" />
      {AVISO_BETA}
      {familias.length ? (
        <Tabs
          label="Talhões"
          value={atual}
          onChange={(v) => nav(`/fertilidade/talhao/${v}`)}
          options={[...familias.map((f): [string, string, number] => [f.chave, f.atual.nome, comAnalise(f)]), ['comparar', 'Comparar talhões']]}
        />
      ) : (
        <Empty title="Nenhum talhão cadastrado.">Importe os talhões na página de Talhões para lançar análises de solo.</Empty>
      )}
      {atual === 'comparar' ? <CompararTalhoes /> : familia ? <GuiaTalhaoSolo key={familia.chave} ids={familia.ids} talhao={familia.atual} /> : null}
    </>
  );
}

/** Guia de um talhão: análises dele (todas as safras), tabelas, recomendação, histórico e exportação. */
function GuiaTalhaoSolo({ ids, talhao }: { ids: Set<string>; talhao: Rec }) {
  const { db, farm, safraFiltro, toast } = useApp();
  const nav = useNavigate();
  const analises = (db.analisesSolo ?? []).filter((x) => ids.has(x.talhao));
  // talhão da safra em consulta (ou a versão mais recente) para novas análises
  const versaoSafra = (db.areas ?? []).find((a) => ids.has(a.id!) && a.safra === safraFiltro) ?? talhao;
  const exportar = () => relatorioSoloTalhao(db, talhao.nome, analises);
  return (
    <>
      <div className="acoes-guia no-print">
        <button className="btn" disabled={!analises.length} onClick={() => imprimirRelatorio(`Fertilidade do solo — ${talhao.nome} — ${farm.nome}`, `Manual RS/SC 2016 · módulo Beta · emitido em ${new Date().toLocaleDateString('pt-BR')}`, exportar()) || toast('Libere as janelas pop-up para gerar o PDF.', 'erro')}>
          Exportar PDF do talhão
        </button>
        <button className="btn" disabled={!analises.length} onClick={() => baixar(gerarXlsx(exportar()), `fertilidade-${talhao.nome.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.xlsx`)}>
          Exportar Excel do talhão
        </button>
      </div>
      <FertilidadeDoTalhao ids={ids} />
      <div className="no-print" style={{ margin: '0 0 12px' }}>
        <Link className="btn primario" to={`/fertilidade/coleta/nova?talhao=${versaoSafra.id}`}>
          Nova coleta (várias profundidades)
        </Link>
      </div>
      <ModulePage
        semCadastro
        section="analisesSolo"
        semTitulo
        filtro={(x) => ids.has(x.talhao)}
        defaults={{ talhao: versaoSafra.id! }}
        onOpen={(r) => nav(`/fertilidade/${r.id}`)}
      />
    </>
  );
}

/** Relatório (PDF/Excel) de todas as análises do talhão, com tabelas coloridas e recomendação. */
function relatorioSoloTalhao(db: Record<string, Rec[]>, nome: string, analises: Rec[]): Secao[] {
  const grupos = [...analises.reduce((m, x) => m.set(solo.chaveColeta(x), [...(m.get(solo.chaveColeta(x)) ?? []), x]), new Map<string, Rec[]>()).values()]
    .map((g) => solo.ordenarProfundidades(g))
    .sort((x, y) => y[0].data.localeCompare(x[0].data));
  return [
    { titulo: 'Coletas', colunas: [{ titulo: 'Data da coleta', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Amostra' }, { titulo: 'Profundidades' }, { titulo: 'Laboratório' }, { titulo: 'Situação' }], linhas: grupos.map((g) => [g[0].data, g[0].safra, g[0].amostra, g.map((x) => x.profundidade).join(', '), g[0].laboratorio, g[0].situacao]) },
    ...grupos.flatMap((g) => {
      const ref = solo.amostraReferencia(g)!;
      const cal = solo.calagem(ref.rec, ref.camada1020);
      const ad = solo.adubacao(ref.rec);
      return [
        ...secoesSoloMulti(g).map((sec) => ({ ...sec, titulo: `${fmtDate(g[0].data)} ${g[0].amostra} — ${sec.titulo.replace(/^Tabela \d — /, '')}` })),
        { titulo: `${fmtDate(g[0].data)} ${g[0].amostra} — recomendação`, colunas: [{ titulo: 'Item' }, { titulo: 'Valor' }], linhas: [['Talhão', nome], ['Camada de referência', ref.descricao], ['Calagem', cal.indicada ? `${fmt(cal.doseT, 2)} t/ha (PRNT ${g[0].prnt || 100}%)` : 'Sem necessidade'], ['Critério', cal.motivo], ...(ad ? [['Adubação', `N ${ad.n ?? '—'} · P₂O₅ ${ad.p} (${ad.detalheP.tipo ?? '—'}) · K₂O ${ad.k} (${ad.detalheK.tipo ?? '—'}) kg/ha — ${ad.cultura}`] as [string, string]] : [])] } satisfies Secao,
        ...secoesRecomendacao(ref.rec, ref.camada1020, ref.descricao, `${fmtDate(g[0].data)} ${g[0].amostra}`, { db, area: n((db.areas ?? []).find((a) => a.id === ref.rec.talhao)?.area) }),
      ];
    }),
  ];
}

// ---------------- Ficha da análise ----------------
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
  const pKcl = n(precoKcl) || precoEst(/kcl|cloreto/i) || 0;
  const pUreia = n(precoUreia) || precoEst(/ureia|uréia/i) || 0;
  const pCalcT = n(precoCalc) || (precoEst(/calc[aá]rio/i) ?? 0) * 1000;
  // formulações: fertilizantes do estoque pela composição (cadastro, fórmula N-P-K ou matéria-prima) + a digitada
  const { fontes, semComposicao } = fertilizantesDoEstoque(db);
  const candidatas: FonteNutriente[] = fontes.filter((x) => (x.teores.p ?? 0) > 0);
  const extraC = has(extra.nome) ? composicaoDoProduto(extra.nome, null) : null;
  if (extraC) candidatas.push({ nome: extra.nome.trim(), ...extraC, precoKg: n(extra.preco), saldo: 0, doEstoque: false });
  const planos = adub
    ? candidatas.map((o) => {
        const plano = planejarAdubacao({ n: adub.n, p: adub.p, k: adub.k, nDispensado: adub.n === null && /soja|feij/i.test(adub.cultura) }, o, fontes, area, { kcl: pKcl, ureia: pUreia });
        const item = (papel: string) => plano.itens.find((i) => i.papel === papel);
        const forn = (k: string) => plano.balanco.find((x) => x.nutriente.chave === k)?.fornecido ?? 0;
        return {
          plano,
          formulacao: { nome: o.nome, precoKg: o.precoKg },
          doseHa: plano.itens[0].kgHa,
          complementoK: item('Complemento de K₂O')?.kgHa ?? 0,
          complementoN: item('Complemento de N')?.kgHa ?? 0,
          fonteK: item('Complemento de K₂O')?.fonte,
          fonteN: item('Complemento de N')?.fonte,
          forneceN: forn('n'),
          forneceP: forn('p'),
          forneceK: forn('k'),
          custoHa: plano.custoHa,
          deficit: plano.itens.some((i) => i.deficit > 0),
        };
      })
    : [];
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
    if (escolhido?.complementoK) itens.push({ produto: escolhido.fonteK?.nome ?? 'Cloreto de potássio (KCl)', kg: escolhido.complementoK * area, preco: escolhido.fonteK?.precoKg || pKcl });
    if (escolhido?.complementoN) itens.push({ produto: escolhido.fonteN?.nome ?? 'Ureia', kg: escolhido.complementoN * area, preco: escolhido.fonteN?.precoKg || pUreia });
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
    ...secoesRecomendacao({ ...r, formulacao: escolha || r.formulacao }, c10, r.profundidade, 'Recomendação', { db, area }),
    ...(planos.length ? [{ titulo: 'Formulações', colunas: [{ titulo: 'Formulação' }, { titulo: 'kg/ha', tipo: 'numero' as const }, { titulo: 'Compl. K₂O kg/ha', tipo: 'numero' as const }, { titulo: 'Compl. N kg/ha', tipo: 'numero' as const }, { titulo: 'Custo/ha', tipo: 'dinheiro' as const }, { titulo: 'Custo no talhão', tipo: 'dinheiro' as const }], linhas: planos.map((p) => [p.formulacao.nome, Math.round(p.doseHa), Math.round(p.complementoK), Math.round(p.complementoN), p.custoHa, p.custoHa * area]) } satisfies Secao] : []),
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
      <Panel title="Interpretação (Manual RS/SC 2016)">
        <SoloTabelas rec={r} />
      </Panel>
      <Panel title="Diagnóstico da fertilidade">
        <ul className="lista-simples">
          {solo.diagnostico(r).map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </Panel>
      <Panel title="Recomendação de calagem e adubação">
        <RecomendacaoSolo r={r} />
      </Panel>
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
                    <th className="n">Compl. K₂O (kg/ha)</th>
                    <th className="n">Compl. N (kg/ha)</th>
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
                        <td className="n" title={p.fonteK?.nome}>{p.complementoK ? `${fmt(p.complementoK, 0)} ${p.fonteK?.doEstoque ? `(${p.fonteK.nome})` : '(KCl)'}` : '—'}</td>
                        <td className="n" title={p.fonteN?.nome}>{p.complementoN ? `${fmt(p.complementoN, 0)} ${p.fonteN?.doEstoque ? `(${p.fonteN.nome})` : '(ureia)'}` : '—'}</td>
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
            <p className="muted small">Nenhum fertilizante com fósforo e composição conhecida no estoque. Digite uma formulação acima (ex.: 05-30-15) ou cadastre a compra com a garantia ou a matéria-prima.</p>
          )}
          <p className="muted small">A dose atende o P₂O₅ recomendado; o K₂O e o N que faltam vêm da fonte simples do estoque de menor custo (cloreto de potássio, ureia etc., reconhecidos pela composição ou matéria-prima). Sem fonte no estoque, considera KCl (60%) e ureia (45%) aos preços informados.</p>
          {semComposicao.length > 0 && <p className="aviso-rascunho small">Fertilizantes sem composição (fora da comparação): {semComposicao.map((e) => e.produto).join(', ')}. Informe a garantia ou a matéria-prima na compra.</p>}
          {escolhido && (
            <>
              <h4 className="sub-secao">Pontos fornecidos — {escolhido.formulacao.nome}</h4>
              <PontosFornecidos plano={escolhido.plano} />
              <BarrasAtendimento balanco={escolhido.plano.balanco} />
            </>
          )}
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

/**
 * Fertilidade de um talhão (todas as safras): análises com data, amostra, profundidade e laboratório,
 * tabelas coloridas e recomendação da análise escolhida, evolução e comparação. Usado aqui e na ficha do talhão.
 */
export function FertilidadeDoTalhao({ ids, link }: { ids: Set<string>; link?: boolean }) {
  const { db } = useApp();
  const analises = (db.analisesSolo ?? []).filter((x) => ids.has(x.talhao));
  // análises agrupadas por coleta (várias profundidades no mesmo registro de amostragem)
  const grupos = [...analises.reduce((m, a) => m.set(solo.chaveColeta(a), [...(m.get(solo.chaveColeta(a)) ?? []), a]), new Map<string, Rec[]>())]
    .map(([chave, rs]) => ({ chave, camadas: solo.ordenarProfundidades(rs) }))
    .sort((a, b) => b.camadas[0].data.localeCompare(a.camadas[0].data) || (a.camadas[0].amostra ?? '').localeCompare(b.camadas[0].amostra ?? ''));
  const [sel, setSel] = useState('');
  const [param, setParam] = useState('p');
  const [comp, setComp] = useState<string[]>([]);
  if (!analises.length) return <Panel title="Fertilidade do solo"><p className="muted small">Nenhuma análise de solo neste talhão. {link && <Link to="/fertilidade">Cadastrar análise</Link>}</p></Panel>;
  // coletas começam fechadas: as tabelas só aparecem ao clicar em "Abrir coleta"
  const atual = grupos.find((g) => g.chave === sel) ?? null;
  const c0 = atual?.camadas[0];
  const profundidades = [...new Set(analises.map((a) => a.profundidade))];
  const escolhidas = analises.filter((a) => comp.includes(a.id!));
  const urlColeta = (chave: string) => `/fertilidade/coleta/${encodeURIComponent(chave)}`;
  return (
    <>
      <Panel title="Coletas de solo do talhão" aside={<span className="muted small">{grupos.length} coleta(s) · {analises.length} análise(s) · todas as safras</span>}>
        <div className="tabela-wrap">
          <table className="tabela-solo">
            <thead>
              <tr>
                <th className="c">Data da coleta</th>
                <th className="c">Safra</th>
                <th className="c">Amostra</th>
                <th className="c">Profundidades (marque para comparar)</th>
                <th>Laboratório</th>
                <th className="c">Situação</th>
                <th className="acoes" />
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <tr key={g.chave} className={g.chave === atual?.chave ? 'editando' : ''}>
                  <td className="c">{fmtDate(g.camadas[0].data)}</td>
                  <td className="c">{g.camadas[0].safra}</td>
                  <td className="c">{g.camadas[0].amostra}</td>
                  <td className="c">
                    {g.camadas.map((a) => (
                      <label key={a.id} className="chip-prof">
                        <input type="checkbox" checked={comp.includes(a.id!)} disabled={!comp.includes(a.id!) && comp.length >= 4} onChange={(e) => setComp(e.target.checked ? [...comp, a.id!] : comp.filter((x) => x !== a.id))} />
                        {a.profundidade}
                      </label>
                    ))}
                  </td>
                  <td>{g.camadas[0].laboratorio || '—'}</td>
                  <td className="c">{g.camadas[0].situacao || 'Em revisão'}</td>
                  <td className="acoes">
                    <button type="button" className="btn texto" aria-expanded={g.chave === atual?.chave} onClick={() => setSel(g.chave === atual?.chave ? '' : g.chave)}>
                      {g.chave === atual?.chave ? 'Fechar coleta' : 'Abrir coleta'}
                    </button>
                    <Link className="btn texto" to={urlColeta(g.chave)}>
                      Editar
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {atual && c0 && (
        <>
          <Panel title={`Interpretação (Manual RS/SC 2016) — ${fmtDate(c0.data)} · ${c0.amostra}`} aside={<button type="button" className="btn texto" onClick={() => setSel('')}>Fechar coleta</button>}>
            <SoloTabelasMulti camadas={atual.camadas} />
          </Panel>
          <Panel title="Recomendação de calagem e adubação">
            <RecomendacaoSolo r={c0} camadas={atual.camadas} />
          </Panel>
        </>
      )}
      <Panel title="Evolução ao longo das safras" aside={
        <select aria-label="Parâmetro" value={param} onChange={(e) => setParam(e.target.value)}>
          {PARAMETROS.map(([c, nome]) => <option key={c} value={c}>{nome}</option>)}
        </select>
      }>
        <div className="grade" style={{ '--min': '320px' } as CSSProperties}>
          {profundidades.map((p) => {
            const pts = [...analises].sort((a, b) => a.data.localeCompare(b.data)).filter((a) => a.profundidade === p).map((a) => ({ label: `${a.safra} ${fmtDate(a.data).slice(0, 5)}`, value: solo.interpretar(a)[param]?.valor ?? NaN })).filter((x) => Number.isFinite(x.value));
            return (
              <div key={p}>
                <strong className="small">{p}</strong>
                <LineChart title={p} data={pts} format={(v) => fmt(v, 2)} />
              </div>
            );
          })}
        </div>
      </Panel>
      {escolhidas.length > 0 && (
        <Panel title="Comparação de análises e profundidades">
          <TabelaComparacao colunas={escolhidas.map((a) => ({ titulo: [fmtDate(a.data), `${a.amostra} · ${a.profundidade}`], r: a }))} />
        </Panel>
      )}
    </>
  );
}

function TabelaComparacao({ colunas }: { colunas: { titulo: string[]; r: Rec }[] }) {
  return (
    <div className="tabela-wrap">
      <table className="tabela-solo">
        <thead>
          <tr>
            <th>Parâmetro</th>
            {colunas.map((c, i) => (
              <th key={i} className="c">
                {c.titulo.map((t, k) => <div key={k}>{t}</div>)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PARAMETROS.map(([campo, nome]) => (
            <tr key={campo}>
              <td>{nome}</td>
              {colunas.map((c, i) => {
                const x = solo.interpretar(c.r)[campo];
                const nv = x?.classe ? solo.NIVEL[x.classe] : 0;
                return (
                  <td key={i} className={'c' + (nv ? ` nivel nivel-${nv}` : '')} title={[x?.classe, refTexto(x?.ref ?? null)].filter(Boolean).join(' · ')}>
                    {x?.valor !== null && x?.valor !== undefined ? fmt(x.valor, 2) : '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Comparar talhões: a análise mais recente de cada talhão (na profundidade escolhida). */
function CompararTalhoes() {
  const { db } = useApp();
  const familias = familiasDeTalhoes(db.areas ?? []);
  const todas = db.analisesSolo ?? [];
  const profundidades = [...new Set(todas.map((a) => a.profundidade))];
  const [prof, setProf] = useState(profundidades.includes('0–20 cm') ? '0–20 cm' : (profundidades[0] ?? ''));
  const colunas = familias
    .map((f) => ({ f, r: todas.filter((a) => f.ids.has(a.talhao) && a.profundidade === prof).sort((a, b) => b.data.localeCompare(a.data))[0] }))
    .filter((x) => x.r)
    .map((x) => ({ titulo: [x.f.atual.nome, `${fmtDate(x.r.data)} · ${x.r.amostra}`], r: x.r }));
  return (
    <Panel title="Comparar talhões" aside={
      <select aria-label="Profundidade" value={prof} onChange={(e) => setProf(e.target.value)}>
        {profundidades.map((p) => <option key={p}>{p}</option>)}
      </select>
    }>
      <LegendaSolo />
      {colunas.length ? <TabelaComparacao colunas={colunas} /> : <p className="muted small">Nenhum talhão com análise nessa profundidade.</p>}
      <p className="muted small">Usa a análise mais recente de cada talhão na profundidade escolhida.</p>
    </Panel>
  );
}
