// Recomendação de calagem e adubação de uma análise de solo (Manual RS/SC 2016), com a formulação comercial escolhida.
import { solo, estoqueInsumos, fmt, money, n, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';
import { refTexto } from './SoloTabelas.tsx';
import type { Secao } from '../exportar.ts';

/** Formulações disponíveis: fertilizantes do estoque com composição (ou fórmula no nome). */
export function formulacoesDoEstoque(db: Record<string, Rec[]>) {
  return estoqueInsumos(db)
    .filter((e) => e.categoria === 'Fertilizantes' && e.unidade === 'kg')
    .map((e) => {
      const c = e.composicao ? { n: n(e.composicao.n), p: n(e.composicao.p), k: n(e.composicao.k) } : solo.lerFormula(e.produto);
      return c && c.n + c.p + c.k > 0 ? { nome: e.produto, ...c, precoKg: e.preco, saldo: e.saldo } : null;
    })
    .filter((x): x is { nome: string; n: number; p: number; k: number; precoKg: number; saldo: number } => !!x);
}

/** Camadas da mesma coleta (a análise informada substitui a versão salva, para o formulário em edição). */
export function camadasDaColeta(db: Record<string, Rec[]>, r: Rec): Rec[] {
  const k = solo.chaveColeta(r);
  const outras = (db.analisesSolo ?? []).filter((x) => x.id !== r.id && solo.chaveColeta(x) === k);
  return solo.ordenarProfundidades([...outras, r]);
}
/** Análise 10–20 cm da mesma coleta (plantio direto consolidado). */
export const camada1020 = (db: Record<string, Rec[]>, r: Rec) => camadasDaColeta(db, r).find((x) => x.id !== r.id && x.profundidade === '10–20 cm') ?? null;

export function RecomendacaoSolo({ r, camadas }: { r: Rec; camadas?: Rec[] }) {
  const { db } = useApp();
  const area = n((db.areas ?? []).find((a) => a.id === r.talhao)?.area);
  // camada de referência do manual: 0–10 cm no plantio direto consolidado, 0–20 cm (ou média 0–10/10–20) nos demais
  const ref = solo.amostraReferencia(camadas ?? camadasDaColeta(db, r));
  const comuns = ['sistema', 'culturaRec', 'expectativa', 'cultivo', 'anterior', 'msAnterior', 'prnt', 'formulacao', 'estrategia', 'muitoAlto'];
  const base: Rec = ref ? { ...ref.rec, ...Object.fromEntries(comuns.map((k) => [k, r[k] ?? ''])) } : r;
  const cal = solo.calagem(base, base.sistema === 'Plantio direto consolidado' ? (ref?.camada1020 ?? null) : null);
  const adub = solo.adubacao(base);
  const forms = formulacoesDoEstoque(db);
  const escolhida = (() => {
    if (!r.formulacao) return null;
    const doEst = forms.find((f) => f.nome.toLowerCase() === r.formulacao.trim().toLowerCase());
    if (doEst) return doEst;
    const c = solo.lerFormula(r.formulacao);
    return c ? { nome: r.formulacao.trim(), ...c, precoKg: 0, saldo: 0 } : null;
  })();
  const plano = adub && escolhida ? solo.planejarFormulacao({ n: adub.n, p: adub.p, k: adub.k }, escolhida, 0, 0) : null;
  const prnt = n(r.prnt) || 100;
  const memoria = solo.memoriaCalculo(base, cal, adub, ref?.descricao);
  const refCurta = (x: { tabela: string; pagina: number } | null) => (x ? `${/^\d/.test(x.tabela) ? 'Tab. ' : ''}${x.tabela}, p. ${x.pagina}` : '—');
  const classeCel = (c: solo.Interpretacao['classe']) => (c ? `c nivel nivel-${solo.NIVEL[c]}` : 'c');
  return (
    <div className="recomendacao-solo empilhada">
      <section className="recomendacao">
        <h4>Calagem</h4>
        {cal.indicada ? (
          <dl className="rec-linha">
            <div>
              <dt>Necessidade (PRNT 100%)</dt>
              <dd>{fmt(cal.doseT100, 2)} t/ha</dd>
            </div>
            <div>
              <dt>Com o PRNT de {fmt(prnt, 0)}%</dt>
              <dd className="destaque">{fmt(cal.doseT, 2)} t/ha</dd>
            </div>
            <div>
              <dt>Total no talhão{area ? ` (${fmt(area)} ha)` : ''}</dt>
              <dd>{area ? `${fmt(cal.doseT * area, 2)} t` : 'escolha o talhão'}</dd>
            </div>
            <div>
              <dt>Aplicação</dt>
              <dd>{cal.modo}</dd>
            </div>
          </dl>
        ) : (
          <p className="estoque-situacao suficiente" style={{ margin: 0 }}>
            <strong>Sem necessidade de calcário.</strong>
          </p>
        )}
        <p className="small">
          <strong>Critério:</strong> {cal.motivo} {cal.amostragem && `Amostra de referência: ${cal.amostragem}.`}
        </p>
        {cal.avisos.map((x) => (
          <p key={x} className="aviso-rascunho" style={{ margin: 0 }}>
            {x}
          </p>
        ))}
        <p className="ref-manual">
          Manual: {cal.refs.map(refTexto).join('; ')}
          {!r.sistema ? ' · sistema não informado: considerado convencional' : ''}
          {ref ? ` · camada usada: ${ref.descricao}` : ''}
        </p>
      </section>
      <section className="recomendacao">
        <h4>Adubação (kg de nutriente por hectare)</h4>
        {adub ? (
          <>
            <div className="tabela-wrap">
              <table className="tabela-detalhe tabela-adubacao">
                <thead>
                  <tr>
                    <th>Nutriente</th>
                    <th>Teor no solo</th>
                    <th>Classe</th>
                    <th>Tipo de adubação</th>
                    <th>Correção</th>
                    <th>Manutenção</th>
                    <th>Reposição</th>
                    <th>Total (kg/ha)</th>
                    <th>Referência</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>N</td>
                    <td>{base.mo ? `MO ${fmt(n(base.mo), 1)}%` : '—'}</td>
                    <td className="c">—</td>
                    <td>{adub.n !== null ? 'Dose da cultura' : adub.cultura === 'Soja' || adub.cultura === 'Feijão' ? 'Não recomendado' : '—'}</td>
                    <td>—</td>
                    <td>—</td>
                    <td>—</td>
                    <td>
                      <strong>{adub.n !== null ? fmt(adub.n, 0) : '—'}</strong>
                    </td>
                    <td>{refCurta(solo.CULTURAS_MANUAL[adub.cultura].ref)}</td>
                  </tr>
                  {[adub.detalheP, adub.detalheK].map((d) => {
                    const teor = d.nutriente === 'P₂O₅' ? base.p : base.k;
                    return (
                      <tr key={d.nutriente}>
                        <td>{d.nutriente}</td>
                        <td>{teor ? `${d.nutriente === 'P₂O₅' ? 'P' : 'K'} ${fmt(n(teor), 1)} mg/dm³` : '—'}</td>
                        <td className={classeCel(d.classe)}>{d.classe ?? '—'}</td>
                        <td>{d.tipo ?? '—'}</td>
                        <td>{d.correcao ? fmt(d.correcao, 0) : '—'}</td>
                        <td>{d.manutencao ? fmt(d.manutencao, 0) : '—'}</td>
                        <td>{d.reposicao ? fmt(d.reposicao, 0) : '—'}</td>
                        <td>
                          <strong>
                            {d.ate ? 'até ' : ''}
                            {fmt(d.total, 0)}
                          </strong>
                        </td>
                        <td>{refCurta(d.ref)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="small" style={{ marginTop: 8 }}>
              {adub.estrategia} · {adub.cultura} · expectativa {fmt(adub.expectativa, 1)} t/ha · {r.cultivo || '1º cultivo'} · cultura anterior: {r.anterior || 'gramínea (padrão)'}
              {r.msAnterior ? ` com ${r.msAnterior} t/ha de matéria seca` : ''}.
            </p>
            <ul className="lista-simples small">
              {[adub.detalheP, adub.detalheK].filter((d) => d.explicacao).map((d) => (
                <li key={d.nutriente}>
                  <strong>{d.nutriente}:</strong> {d.explicacao}
                </li>
              ))}
              {adub.notas.map((t) => (
                <li key={t}>{t}</li>
              ))}
              {r.sistema === 'Plantio direto consolidado' && <li>Plantio direto: N na semeadura e cobertura conforme a nota da cultura; aplicação superficial do calcário.</li>}
            </ul>
            <p className="ref-manual">Manual: {adub.refs.map(refTexto).join('; ')}</p>
          </>
        ) : (
          <p className="muted small">Escolha a cultura a implantar para calcular a adubação.</p>
        )}
      </section>
      {adub && (
        <section className="recomendacao">
          <h4>Formulação comercial</h4>
          {plano && escolhida ? (
            <>
              <dl>
                <div>
                  <dt>{escolhida.nome} por hectare</dt>
                  <dd className="destaque">{fmt(plano.doseHa, 0)} kg/ha</dd>
                </div>
                <div>
                  <dt>No talhão</dt>
                  <dd>{area ? `${fmt((plano.doseHa * area) / 1000, 2)} t` : '—'}</dd>
                </div>
                <div>
                  <dt>Fornece N-P₂O₅-K₂O</dt>
                  <dd>
                    {fmt(plano.forneceN, 0)}-{fmt(plano.forneceP, 0)}-{fmt(plano.forneceK, 0)} kg/ha
                  </dd>
                </div>
              </dl>
              <ul className="lista-simples small">
                {plano.complementoK > 0.5 && <li>Complementar K₂O: {fmt(plano.complementoK, 0)} kg/ha de cloreto de potássio (60%){area ? ` · ${fmt((plano.complementoK * area) / 1000, 2)} t no talhão` : ''}.</li>}
                {plano.complementoN > 0.5 && <li>Complementar N: {fmt(plano.complementoN, 0)} kg/ha de ureia (45%) em cobertura{area ? ` · ${fmt((plano.complementoN * area) / 1000, 2)} t no talhão` : ''}.</li>}
                {plano.saldo.k > 5 && <li>Excesso de K₂O: {fmt(plano.saldo.k, 0)} kg/ha acima do recomendado.</li>}
                {plano.saldo.n > 5 && <li>N acima do recomendado: {fmt(plano.saldo.n, 0)} kg/ha.</li>}
                {escolhida.precoKg > 0 && <li>Custo da formulação: {money(plano.doseHa * escolhida.precoKg)} por hectare{area ? ` · ${money(plano.doseHa * escolhida.precoKg * area)} no talhão` : ''}.</li>}
                {escolhida.precoKg > 0 && escolhida.saldo < plano.doseHa * area && area > 0 && <li>Estoque: faltam {fmt((plano.doseHa * area - Math.max(0, escolhida.saldo)) / 1000, 2)} t de {escolhida.nome}.</li>}
              </ul>
            </>
          ) : (
            <p className="muted small">{r.formulacao ? `“${r.formulacao}” não é uma formulação N-P-K reconhecida.` : 'Escolha a formulação comercial no formulário (campo “Formulação comercial”).'}</p>
          )}
        </section>
      )}
      <details className="memoria-calculo">
        <summary>Ver memória de cálculo</summary>
        {memoria.map((m) => (
          <div key={m.titulo} className="memoria-bloco">
            <h5>{m.titulo}</h5>
            <ol>
              {m.linhas.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ol>
          </div>
        ))}
        <p className="ref-manual">{solo.FONTE}</p>
      </details>
    </div>
  );
}

/** Recomendação e memória de cálculo para o PDF e o Excel. */
export function secoesRecomendacao(base: Rec, camada1020: Rec | null, camada: string | undefined, titulo: string): Secao[] {
  const cal = solo.calagem(base, base.sistema === 'Plantio direto consolidado' ? camada1020 : null);
  const adub = solo.adubacao(base);
  const memoria = solo.memoriaCalculo(base, cal, adub, camada);
  const out: Secao[] = [];
  if (adub)
    out.push({
      titulo: `${titulo} — adubação`,
      colunas: [{ titulo: 'Nutriente' }, { titulo: 'Classe', centro: true }, { titulo: 'Tipo de adubação' }, { titulo: 'Correção', tipo: 'numero', casas: 0 }, { titulo: 'Manutenção', tipo: 'numero', casas: 0 }, { titulo: 'Reposição', tipo: 'numero', casas: 0 }, { titulo: 'Total (kg/ha)', tipo: 'numero', casas: 0 }, { titulo: 'Referência' }],
      linhas: [
        ['N', '—', adub.n !== null ? 'Dose da cultura' : 'Não recomendado', null, null, null, adub.n, refTexto(solo.CULTURAS_MANUAL[adub.cultura].ref)],
        ...[adub.detalheP, adub.detalheK].map((d) => [d.nutriente, d.classe ?? '—', d.tipo ?? '—', d.correcao || null, d.manutencao || null, d.reposicao || null, Math.round(d.total), refTexto(d.ref)]),
      ],
      cores: [[], ...[adub.detalheP, adub.detalheK].map((d) => [null, d.classe ? solo.NIVEL[d.classe] : null])],
    });
  out.push({ titulo: `${titulo} — memória de cálculo`, colunas: [{ titulo: 'Etapa' }, { titulo: 'Cálculo' }], linhas: memoria.flatMap((m) => m.linhas.map((l, i) => [i === 0 ? m.titulo : '', l])) });
  return out;
}
