// Recomendação de calagem e adubação de uma análise de solo (Manual RS/SC 2016), organizada em seções numeradas:
// dados, interpretação, calagem, necessidade de nutrientes, recomendação agronômica, formulação comercial
// (pontos fornecidos e atendimento), custos e conferência de estoque. Fórmulas em "Ver detalhes técnicos".
import { useState, type ReactNode } from 'react';
import {
  solo,
  fertilizantesDoEstoque,
  planejarAdubacao,
  principalSugerido,
  NUTRIENTES,
  fmt,
  money,
  n,
  type Rec,
  type PlanoAdubacao,
  type BalancoNutriente,
  type FonteNutriente,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { refTexto } from './SoloTabelas.tsx';
import type { Secao } from '../exportar.ts';

type Db = Record<string, Rec[]>;

/** Formulações disponíveis: fertilizantes do estoque cuja composição é conhecida (cadastro, fórmula ou matéria-prima). */
export function formulacoesDoEstoque(db: Db) {
  return fertilizantesDoEstoque(db).fontes.map((f) => ({ nome: f.nome, n: f.teores.n ?? 0, p: f.teores.p ?? 0, k: f.teores.k ?? 0, precoKg: f.precoKg, saldo: f.saldo }));
}

/** Camadas da mesma coleta (a análise informada substitui a versão salva, para o formulário em edição). */
export function camadasDaColeta(db: Db, r: Rec): Rec[] {
  const k = solo.chaveColeta(r);
  const outras = (db.analisesSolo ?? []).filter((x) => x.id !== r.id && solo.chaveColeta(x) === k);
  return solo.ordenarProfundidades([...outras, r]);
}
/** Análise 10–20 cm da mesma coleta (plantio direto consolidado). */
export const camada1020 = (db: Db, r: Rec) => camadasDaColeta(db, r).find((x) => x.id !== r.id && x.profundidade === '10–20 cm') ?? null;

const COMUNS = ['sistema', 'culturaRec', 'expectativa', 'cultivo', 'anterior', 'msAnterior', 'prnt', 'formulacao', 'estrategia', 'muitoAlto'];

/** Tudo o que a recomendação usa, calculado uma vez (tela, PDF e Excel). */
export function calcularRecomendacao(db: Db, base: Rec, c1020: Rec | null, area: number, formulacao?: string, precos: { kcl?: number; ureia?: number } = {}) {
  const cal = solo.calagem(base, base.sistema === 'Plantio direto consolidado' ? c1020 : null);
  const adub = solo.adubacao(base);
  const est = fertilizantesDoEstoque(db);
  const rec = adub ? { n: adub.n, p: adub.p, k: adub.k, nDispensado: adub.n === null && /soja|feij/i.test(adub.cultura) } : null;
  const principal = rec ? principalSugerido(rec, est.fontes, area, formulacao || undefined) : null;
  const plano = rec && principal ? planejarAdubacao(rec, principal, est.fontes, area, precos) : null;
  const sugerida = !!principal && !formulacao;
  const naoReconhecida = !!formulacao && !principal;
  return { cal, adub, est, plano, principal, sugerida, naoReconhecida };
}

const ROTULOS: [string, string, string][] = [
  ['phAgua', 'pH em água', ''],
  ['v', 'Saturação por bases (V)', '%'],
  ['m', 'Saturação por alumínio (m)', '%'],
  ['mo', 'Matéria orgânica', '%'],
  ['argila', 'Argila', '%'],
  ['ctcPh7', 'CTC pH 7', 'cmolc/dm³'],
  ['p', 'Fósforo (P)', 'mg/dm³'],
  ['k', 'Potássio (K)', 'mg/dm³'],
  ['ca', 'Cálcio (Ca)', 'cmolc/dm³'],
  ['mg', 'Magnésio (Mg)', 'cmolc/dm³'],
  ['s', 'Enxofre (S)', 'mg/dm³'],
  ['b', 'Boro (B)', 'mg/dm³'],
  ['zn', 'Zinco (Zn)', 'mg/dm³'],
  ['cu', 'Cobre (Cu)', 'mg/dm³'],
  ['mn', 'Manganês (Mn)', 'mg/dm³'],
  ['fe', 'Ferro (Fe)', 'g/dm³'],
];
function interpretacao(base: Rec) {
  const it = solo.interpretar(base);
  return ROTULOS.filter(([k]) => it[k] && it[k].valor !== null).map(([k, nome, un]) => {
    const x = it[k];
    return { nome, valor: x.valor!, un, classe: x.classe, rotulo: x.classe ?? x.rotulo ?? '', nota: x.nota ?? '', ref: x.ref };
  });
}
const simbolo = (k: string) => NUTRIENTES.find((x) => x.chave === k)?.simbolo ?? k;
const scHa = (base: Rec, adub: NonNullable<ReturnType<typeof solo.adubacao>>) =>
  /grão/.test(solo.CULTURAS_MANUAL[adub.cultura].unidadeRendimento) ? (adub.expectativa * 1000) / 60 : null;
function dadosConsiderados(base: Rec, adub: ReturnType<typeof solo.adubacao>, area: number, camada?: string): [string, string][] {
  const sc = adub ? scHa(base, adub) : null;
  return [
    ['Cultura a implantar', adub?.cultura ?? (base.culturaRec || 'não informada')],
    ['Expectativa de produtividade', adub ? `${fmt(adub.expectativa, 1)} t/ha${sc ? ` · ${fmt(sc, 1)} sc/ha` : ''}` : '—'],
    ['Sistema de cultivo', base.sistema || 'Convencional (não informado)'],
    ['Cultivo', base.cultivo || '1º cultivo'],
    ['Cultura anterior', `${base.anterior || 'gramínea (padrão)'}${base.msAnterior ? ` · ${base.msAnterior} t/ha de matéria seca` : ''}`],
    ['Camada de referência', camada ?? base.profundidade ?? '—'],
    ['PRNT do calcário', `${fmt(n(base.prnt) || 100, 0)}%`],
    ['Área do talhão', area ? `${fmt(area, 2)} ha` : '—'],
  ];
}
const SITUACAO: Record<BalancoNutriente['situacao'], string> = {
  atendido: 'Atendido',
  excedente: 'Excedente',
  deficit: 'Déficit',
  'nao-necessario': 'Não necessário',
  'sem-dados': 'Sem dados',
};
function textoBalanco(b: BalancoNutriente) {
  const u = (x: number) => `${fmt(Math.abs(x), 1)} kg/ha`;
  if (b.situacao === 'deficit') return `faltam ${u(b.diferenca)}`;
  if (b.situacao === 'excedente') return b.recomendado ? `excede ${u(b.diferenca)}` : `${u(b.fornecido)} sem necessidade`;
  if (b.situacao === 'atendido') return Math.abs(b.diferenca) >= 0.05 ? `atendido (${b.diferenca > 0 ? '+' : '−'}${u(b.diferenca)}, dentro da tolerância)` : 'atendido';
  if (b.situacao === 'sem-dados') return 'informe a matéria orgânica para calcular';
  if (b.recomendado === null && b.nutriente.chave === 'n') return `leguminosa: N pela fixação biológica${b.fornecido > 0 ? ` · ${u(b.fornecido)} vêm junto com a formulação` : ''}`;
  if (b.recomendado === null) return b.fornecido > 0 ? `fornece ${u(b.fornecido)} · o manual não indica dose` : 'o manual não indica dose';
  return 'o solo já atende (dose zero)';
}
/** Linhas da tabela de pontos fornecidos (kg/ha de cada nutriente) e as colunas dos nutrientes presentes. */
function tabelaPontos(plano: PlanoAdubacao) {
  const chaves = plano.balanco.map((b) => b.nutriente.chave);
  const linhas = plano.itens.map((i) => ({ nome: i.fonte.nome, papel: i.papel, kgHa: i.kgHa as number | null, v: chaves.map((k) => i.pontos[k] ?? 0) }));
  const total = { nome: 'Total fornecido', papel: '', kgHa: plano.totalKgHa as number | null, v: plano.balanco.map((b) => b.fornecido) };
  const recom = { nome: 'Recomendação', papel: '', kgHa: null, v: plano.balanco.map((b) => b.recomendado) };
  const dif = { nome: 'Diferença', papel: '', kgHa: null, v: plano.balanco.map((b) => (b.recomendado === null ? null : b.diferenca)) };
  return { chaves, linhas, total, recom, dif };
}

function Secao({ num, titulo, children, aberta = true }: { num: number; titulo: string; children: ReactNode; aberta?: boolean }) {
  return (
    <details className="secao-rec" open={aberta}>
      <summary>
        <span className="secao-num">{num}</span> {titulo}
      </summary>
      <div className="secao-corpo">{children}</div>
    </details>
  );
}

/** Barras horizontais: fornecido × recomendado de cada nutriente (verde atendido, amarelo excesso, vermelho déficit, cinza sem dose). */
export function BarrasAtendimento({ balanco }: { balanco: BalancoNutriente[] }) {
  return (
    <div className="barras-atendimento" role="list">
      {balanco.map((b) => {
        const r = b.recomendado ?? 0;
        const total = Math.max(r, b.fornecido, 0.0001);
        const base = (Math.min(r, b.fornecido) / total) * 100;
        const excesso = b.fornecido > r ? ((b.fornecido - r) / total) * 100 : 0;
        const falta = r > b.fornecido ? ((r - b.fornecido) / total) * 100 : 0;
        const pct = r > 0 ? Math.round((b.fornecido / r) * 100) : null;
        const cinza = b.situacao === 'nao-necessario' || b.situacao === 'sem-dados';
        return (
          <div key={b.nutriente.chave} className={`barra-linha s-${b.situacao}`} role="listitem">
            <span className="barra-nome" title={b.nutriente.nome}>
              {b.nutriente.simbolo}
            </span>
            <div className="barra-trilho" aria-label={`${b.nutriente.nome}: ${SITUACAO[b.situacao]}`}>
              {cinza ? (
                <span className="barra-cinza" style={{ width: b.fornecido > 0 ? '100%' : '0%' }} />
              ) : (
                <>
                  <span className={b.situacao === 'deficit' ? 'barra-def' : 'barra-ok'} style={{ width: `${base}%` }} />
                  {excesso > 0 && <span className="barra-exc" style={{ width: `${excesso}%` }} />}
                  {falta > 0 && <span className="barra-falta" style={{ width: `${falta}%` }} />}
                </>
              )}
            </div>
            <span className="barra-valor num">
              {fmt(b.fornecido, 1)}
              {b.recomendado !== null ? ` / ${fmt(b.recomendado, 0)}` : ''} kg/ha{pct !== null ? ` · ${pct}%` : ''}
            </span>
            <span className={`etiqueta ${b.situacao === 'atendido' ? 'ok' : b.situacao === 'deficit' ? 'alerta' : b.situacao === 'excedente' ? 'grao' : ''}`}>{SITUACAO[b.situacao]}</span>
            <span className="barra-texto small muted">{textoBalanco(b)}</span>
          </div>
        );
      })}
      <p className="legenda-barras small muted">
        <span className="leg ok" /> atendido · <span className="leg exc" /> excesso · <span className="leg def" /> déficit · <span className="leg cinza" /> sem dose recomendada. Tolerância de arredondamento: 1 kg/ha ou 3% da dose.
      </p>
    </div>
  );
}

/** Tabela automática de pontos fornecidos: kg/ha de cada nutriente por fertilizante, total, recomendação e diferença. */
export function PontosFornecidos({ plano }: { plano: PlanoAdubacao }) {
  const t = tabelaPontos(plano);
  const sit = Object.fromEntries(plano.balanco.map((b) => [b.nutriente.chave, b.situacao]));
  const cel = (v: number | null, j: number) => (
    <td key={j} className="c num">
      {v === null ? '—' : fmt(v, 1)}
    </td>
  );
  return (
    <div className="tabela-wrap">
      <table className="tabela-detalhe tabela-pontos">
        <thead>
          <tr>
            <th>Fertilizante</th>
            <th className="c">kg/ha</th>
            {t.chaves.map((k) => (
              <th key={k} className="c">
                {simbolo(k)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.linhas.map((l) => (
            <tr key={l.nome + l.papel}>
              <td>
                {l.nome} <span className="muted small">· {papelMin(l.papel)}</span>
              </td>
              <td className="c num">{fmt(l.kgHa ?? 0, 0)}</td>
              {l.v.map(cel)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="total">
            <td>Total</td>
            <td className="c num">{fmt(t.total.kgHa ?? 0, 0)}</td>
            {t.total.v.map(cel)}
          </tr>
          <tr>
            <td>Recomendação</td>
            <td className="c">—</td>
            {t.recom.v.map(cel)}
          </tr>
          <tr>
            <td>Diferença (déficit − · excesso +)</td>
            <td className="c">—</td>
            {t.dif.v.map((v, j) => (
              <td key={j} className={`c num dif s-${sit[t.chaves[j]]}`}>
                {v === null ? '—' : `${v > 0 ? '+' : ''}${fmt(v, 1)}`}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function RecomendacaoSolo({ r, camadas }: { r: Rec; camadas?: Rec[] }) {
  const { db } = useApp();
  const [tecnico, setTecnico] = useState(false);
  const area = n((db.areas ?? []).find((a) => a.id === r.talhao)?.area);
  // camada de referência do manual: 0–10 cm no plantio direto consolidado, 0–20 cm (ou média 0–10/10–20) nos demais
  const ref = solo.amostraReferencia(camadas ?? camadasDaColeta(db, r));
  const base: Rec = ref ? { ...ref.rec, ...Object.fromEntries(COMUNS.map((k) => [k, r[k] ?? ''])) } : r;
  const { cal, adub, est, plano, principal, sugerida, naoReconhecida } = calcularRecomendacao(db, base, ref?.camada1020 ?? null, area, r.formulacao);
  const prnt = n(r.prnt) || 100;
  const memoria = solo.memoriaCalculo(base, cal, adub, ref?.descricao);
  const refCurta = (x: { tabela: string; pagina: number } | null) => (x ? `${/^\d/.test(x.tabela) ? 'Tab. ' : ''}${x.tabela}, p. ${x.pagina}` : '—');
  const classeCel = (c: solo.Interpretacao['classe']) => (c ? `c nivel nivel-${solo.NIVEL[c]}` : 'c');
  const interp = interpretacao(base);
  const semComp = est.semComposicao;
  let k = 0;
  return (
    <div className="recomendacao-solo empilhada memoria-secoes">
      <div className="rec-topo">
        <label className="interruptor">
          <input type="checkbox" checked={tecnico} onChange={(e) => setTecnico(e.target.checked)} /> Ver detalhes técnicos (fórmulas e critérios do manual)
        </label>
      </div>
      <Secao num={++k} titulo="Dados considerados">
        <table className="tabela-detalhe tabela-chave-valor">
          <tbody>
            {dadosConsiderados(base, adub, area, ref?.descricao).map(([a, b]) => (
              <tr key={a}>
                <th>{a}</th>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!r.sistema && <p className="small muted">Sistema não informado: considerado convencional.</p>}
      </Secao>
      <Secao num={++k} titulo="Interpretação do solo">
        {interp.length ? (
          <div className="tabela-wrap">
            <table className="tabela-detalhe">
              <thead>
                <tr>
                  <th>Atributo</th>
                  <th className="c">Valor</th>
                  <th className="c">Classe</th>
                  {tecnico && <th>Observação</th>}
                  <th>Referência</th>
                </tr>
              </thead>
              <tbody>
                {interp.map((x) => (
                  <tr key={x.nome}>
                    <td>{x.nome}</td>
                    <td className="c num">
                      {fmt(x.valor, x.un === 'mg/dm³' || x.un === '' ? 1 : x.un === '%' ? 1 : 2)} {x.un}
                    </td>
                    <td className={classeCel(x.classe)}>{x.rotulo || '—'}</td>
                    {tecnico && <td className="small">{x.nota || '—'}</td>}
                    <td className="small">{refCurta(x.ref)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">Informe os resultados da análise.</p>
        )}
      </Secao>
      <Secao num={++k} titulo="Critérios da calagem">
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
        <p className="ref-manual">Manual: {cal.refs.map(refTexto).join('; ')}</p>
      </Secao>
      <Secao num={++k} titulo="Necessidade de nutrientes (kg/ha)">
        {adub ? (
          <>
            <div className="tabela-wrap">
              <table className="tabela-detalhe tabela-adubacao">
                <thead>
                  <tr>
                    <th>Nutriente</th>
                    <th className="c">Teor no solo</th>
                    <th className="c">Classe</th>
                    <th>Tipo de adubação</th>
                    <th className="c">Correção</th>
                    <th className="c">Manutenção</th>
                    <th className="c">Reposição</th>
                    <th className="c">Total (kg/ha)</th>
                    <th>Referência</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>N</td>
                    <td className="c">{base.mo ? `MO ${fmt(n(base.mo), 1)}%` : '—'}</td>
                    <td className="c">—</td>
                    <td>{adub.n !== null ? 'Dose da cultura' : adub.cultura === 'Soja' || adub.cultura === 'Feijão' ? 'Não recomendado' : '—'}</td>
                    <td className="c">—</td>
                    <td className="c">—</td>
                    <td className="c">—</td>
                    <td className="c">
                      <strong>{adub.n !== null ? fmt(adub.n, 0) : '—'}</strong>
                    </td>
                    <td className="small">{refCurta(solo.CULTURAS_MANUAL[adub.cultura].ref)}</td>
                  </tr>
                  {[adub.detalheP, adub.detalheK].map((d) => {
                    const teor = d.nutriente === 'P₂O₅' ? base.p : base.k;
                    return (
                      <tr key={d.nutriente}>
                        <td>{d.nutriente}</td>
                        <td className="c">{teor ? `${d.nutriente === 'P₂O₅' ? 'P' : 'K'} ${fmt(n(teor), 1)} mg/dm³` : '—'}</td>
                        <td className={classeCel(d.classe)}>{d.classe ?? '—'}</td>
                        <td>{d.tipo ?? '—'}</td>
                        <td className="c">{d.correcao ? fmt(d.correcao, 0) : '—'}</td>
                        <td className="c">{d.manutencao ? fmt(d.manutencao, 0) : '—'}</td>
                        <td className="c">{d.reposicao ? fmt(d.reposicao, 0) : '—'}</td>
                        <td className="c">
                          <strong>
                            {d.ate ? 'até ' : ''}
                            {fmt(d.total, 0)}
                          </strong>
                        </td>
                        <td className="small">{refCurta(d.ref)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="lista-simples small">
              {tecnico &&
                [adub.detalheP, adub.detalheK]
                  .filter((d) => d.explicacao)
                  .map((d) => (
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
      </Secao>
      {adub && (
        <Secao num={++k} titulo="Recomendação agronômica">
          <div className="resultado-destaque">
            <div>
              <span>Calcário (PRNT {fmt(prnt, 0)}%)</span>
              <strong>{cal.indicada ? `${fmt(cal.doseT, 2)} t/ha` : 'dispensado'}</strong>
            </div>
            <div>
              <span>N</span>
              <strong>{adub.n !== null ? `${fmt(adub.n, 0)} kg/ha` : '—'}</strong>
            </div>
            <div>
              <span>P₂O₅</span>
              <strong>
                {adub.pAte ? 'até ' : ''}
                {fmt(adub.p, 0)} kg/ha
              </strong>
            </div>
            <div>
              <span>K₂O</span>
              <strong>
                {adub.kAte ? 'até ' : ''}
                {fmt(adub.k, 0)} kg/ha
              </strong>
            </div>
          </div>
          <p className="small muted">Doses de nutriente, independentes do produto comercial. A formulação que entrega essas doses está na próxima seção.</p>
        </Secao>
      )}
      {adub && (
        <Secao num={++k} titulo="Formulação comercial e pontos fornecidos">
          {plano && principal ? (
            <>
              <p className="small">
                {sugerida ? 'Sugestão automática (fertilizante com P do estoque de menor custo por hectare): ' : 'Formulação escolhida: '}
                <strong>{principal.nome}</strong> · {origemTexto(principal)}
                {sugerida && <span className="muted"> — escolha outra no campo “Formulação comercial”.</span>}
              </p>
              <PontosFornecidos plano={plano} />
              <h5 className="sub-secao">Atendimento da recomendação</h5>
              <BarrasAtendimento balanco={plano.balanco} />
            </>
          ) : (
            <p className="muted small">
              {naoReconhecida ? `“${r.formulacao}” não tem composição reconhecida: cadastre a garantia na compra ou digite a fórmula N-P-K (ex.: 05-30-15).` : 'Nenhum fertilizante com fósforo no estoque. Escolha a formulação comercial no formulário (campo “Formulação comercial”), ex.: 05-30-15.'}
            </p>
          )}
          {semComp.length > 0 && (
            <p className="aviso-rascunho small">
              Sem composição cadastrada (fora do cálculo): {semComp.map((e) => e.produto).join(', ')}. Informe a garantia ou a matéria-prima na compra.
            </p>
          )}
        </Secao>
      )}
      {plano && (
        <Secao num={++k} titulo="Custos">
          <TabelaCustos plano={plano} area={area} />
        </Secao>
      )}
      {plano && (
        <Secao num={++k} titulo="Conferência de estoque">
          <TabelaEstoque plano={plano} area={area} />
        </Secao>
      )}
      {tecnico && (
        <Secao num={++k} titulo="Fórmulas e memória de cálculo">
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
          {plano && (
            <div className="memoria-bloco">
              <h5>Formulação e pontos fornecidos</h5>
              <ol>
                {plano.memoria.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
                <li>Pontos de cada nutriente = dose do produto (kg/ha) × teor do nutriente (%) ÷ 100.</li>
                {plano.itens.map((i) => (
                  <li key={i.fonte.nome}>
                    {i.fonte.nome}: {Object.entries(i.fonte.teores).map(([c, v]) => `${simbolo(c)} ${fmt(i.kgHa, 0)} × ${fmt(v, 2)}% = ${fmt((i.kgHa * v) / 100, 1)}`).join(' · ')} kg/ha.
                  </li>
                ))}
              </ol>
            </div>
          )}
          <p className="ref-manual">{solo.FONTE}</p>
        </Secao>
      )}
    </div>
  );
}

const origemTexto = (f: FonteNutriente) =>
  ({ cadastro: 'composição da compra', formula: 'composição pela fórmula N-P-K do nome', 'materia-prima': `garantia típica de ${f.materiaPrima}`, padrao: 'garantia padrão' })[f.origem] +
  ` (${Object.entries(f.teores).map(([k, v]) => `${simbolo(k)} ${fmt(v, 2)}%`).join(' · ')})`;

function TabelaCustos({ plano, area }: { plano: PlanoAdubacao; area: number }) {
  const semPreco = plano.itens.filter((i) => !i.fonte.precoKg);
  return (
    <>
      <div className="tabela-wrap">
        <table className="tabela-detalhe">
          <thead>
            <tr>
              <th>Produto</th>
              <th>Papel</th>
              <th className="c">kg/ha</th>
              <th className="c">kg no talhão</th>
              <th className="c">R$/kg</th>
              <th className="c">R$/ha</th>
              <th className="c">R$ no talhão</th>
            </tr>
          </thead>
          <tbody>
            {plano.itens.map((i) => (
              <tr key={i.fonte.nome + i.papel}>
                <td>{i.fonte.nome}</td>
                <td>{i.papel}</td>
                <td className="c num">{fmt(i.kgHa, 0)}</td>
                <td className="c num">{area ? fmt(i.kgTotal, 0) : '—'}</td>
                <td className="c num">{i.fonte.precoKg ? money(i.fonte.precoKg) : 'sem preço'}</td>
                <td className="c num">{i.fonte.precoKg ? money(i.custoHa) : '—'}</td>
                <td className="c num">{i.fonte.precoKg && area ? money(i.custoTotal) : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="total">
              <td colSpan={2}>Total da adubação</td>
              <td className="c num">{fmt(plano.totalKgHa, 0)}</td>
              <td className="c num">{area ? fmt(plano.totalKgHa * area, 0) : '—'}</td>
              <td />
              <td className="c num">{money(plano.custoHa)}</td>
              <td className="c num">{area ? money(plano.custoTotal) : '—'}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {semPreco.length > 0 && <p className="small muted">Sem preço no estoque: {semPreco.map((i) => i.fonte.nome).join(', ')} (custo não somado). Registre a compra ou uma cotação em Compra X Preço.</p>}
    </>
  );
}

function TabelaEstoque({ plano, area }: { plano: PlanoAdubacao; area: number }) {
  if (!area) return <p className="muted small">Escolha o talhão para conferir o estoque.</p>;
  return (
    <div className="tabela-wrap">
      <table className="tabela-detalhe tabela-conferencia">
        <thead>
          <tr>
            <th>Produto</th>
            <th className="c">Necessário (kg)</th>
            <th className="c">Disponível (kg)</th>
            <th className="c">Saldo após (kg)</th>
            <th className="c">Falta (kg)</th>
            <th className="c">Situação</th>
          </tr>
        </thead>
        <tbody>
          {plano.itens.map((i) => (
            <tr key={i.fonte.nome + i.papel}>
              <td>{i.fonte.nome}</td>
              <td className="c num">{fmt(i.kgTotal, 0)}</td>
              <td className="c num">{i.fonte.doEstoque ? fmt(i.disponivel, 0) : '—'}</td>
              <td className={'c num' + (i.disponivel - i.kgTotal < 0 ? ' negativo' : '')}>{fmt(i.disponivel - i.kgTotal, 0)}</td>
              <td className="c num">{i.deficit > 0 ? fmt(i.deficit, 0) : '—'}</td>
              <td className="c">
                <span className={'etiqueta ' + (i.deficit > 0 ? 'alerta' : 'ok')}>{i.deficit > 0 ? (i.disponivel > 0 ? 'Insuficiente' : 'Sem estoque') : 'Suficiente'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------- PDF e Excel ----------------
const NIVEL_SITUACAO: Record<BalancoNutriente['situacao'], number | null> = { atendido: 5, excedente: 3, deficit: 1, 'nao-necessario': null, 'sem-dados': null };
const barraTexto = (b: BalancoNutriente) => {
  if (b.recomendado === null || b.recomendado <= 0) return '—';
  const pct = (b.fornecido / b.recomendado) * 100;
  const cheios = Math.max(0, Math.min(10, Math.round(pct / 10)));
  return `${'█'.repeat(cheios)}${'░'.repeat(10 - cheios)} ${fmt(pct, 0)}%`;
};

/** Recomendação e memória de cálculo para o PDF e o Excel, na mesma ordem da tela. */
export function secoesRecomendacao(base: Rec, c1020: Rec | null, camada: string | undefined, titulo: string, ctx?: { db: Db; area: number }): Secao[] {
  const area = ctx?.area ?? 0;
  const { cal, adub, plano, principal } = calcularRecomendacao(ctx?.db ?? {}, base, c1020, area, base.formulacao);
  const memoria = solo.memoriaCalculo(base, cal, adub, camada);
  const out: Secao[] = [];
  let k = 0;
  const t = (s: string) => `${titulo} — ${++k}. ${s}`;
  out.push({ titulo: t('Dados considerados'), colunas: [{ titulo: 'Item' }, { titulo: 'Valor' }], linhas: dadosConsiderados(base, adub, area, camada) });
  const interp = interpretacao(base);
  if (interp.length)
    out.push({
      titulo: t('Interpretação do solo'),
      colunas: [{ titulo: 'Atributo' }, { titulo: 'Valor', centro: true }, { titulo: 'Classe', centro: true }, { titulo: 'Referência' }],
      linhas: interp.map((x) => [x.nome, `${fmt(x.valor, x.un === 'cmolc/dm³' ? 2 : 1)} ${x.un}`.trim(), x.rotulo || '—', x.ref ? refTexto(x.ref) : '—']),
      cores: interp.map((x) => [null, null, x.classe ? solo.NIVEL[x.classe] : null]),
    });
  out.push({
    titulo: t('Critérios da calagem'),
    colunas: [{ titulo: 'Item' }, { titulo: 'Valor' }],
    linhas: [
      ['Decisão', cal.indicada ? 'Aplicar calcário' : 'Sem necessidade de calcário'],
      ['Critério', cal.motivo],
      ['Dose PRNT 100% (t/ha)', cal.doseT100 ? fmt(cal.doseT100, 2) : '0'],
      [`Dose com PRNT ${base.prnt || 100}% (t/ha)`, fmt(cal.doseT, 2)],
      ...(area ? [['Dose no talhão (t)', fmt(cal.doseT * area, 2)] as [string, string]] : []),
      ['Aplicação', cal.modo],
      ['Amostragem', cal.amostragem],
      ...cal.avisos.map((a) => ['Aviso', a] as [string, string]),
      ['Manual', cal.refs.map(refTexto).join('; ')],
    ],
  });
  if (adub) {
    out.push({
      titulo: t('Necessidade de nutrientes'),
      colunas: [{ titulo: 'Nutriente' }, { titulo: 'Classe', centro: true }, { titulo: 'Tipo de adubação' }, { titulo: 'Correção', tipo: 'numero', casas: 0 }, { titulo: 'Manutenção', tipo: 'numero', casas: 0 }, { titulo: 'Reposição', tipo: 'numero', casas: 0 }, { titulo: 'Total (kg/ha)', tipo: 'numero', casas: 0 }, { titulo: 'Referência' }],
      linhas: [
        ['N', '—', adub.n !== null ? 'Dose da cultura' : 'Não recomendado', null, null, null, adub.n, refTexto(solo.CULTURAS_MANUAL[adub.cultura].ref)],
        ...[adub.detalheP, adub.detalheK].map((d) => [d.nutriente, d.classe ?? '—', d.tipo ?? '—', d.correcao || null, d.manutencao || null, d.reposicao || null, Math.round(d.total), refTexto(d.ref)]),
        ...adub.notas.map((x) => ['Nota', '', x, null, null, null, null, '']),
      ],
      cores: [[], ...[adub.detalheP, adub.detalheK].map((d) => [null, d.classe ? solo.NIVEL[d.classe] : null])],
    });
    out.push({
      titulo: t('Recomendação agronômica'),
      colunas: [{ titulo: 'Insumo' }, { titulo: 'Dose' }, { titulo: 'No talhão' }],
      linhas: [
        [`Calcário (PRNT ${base.prnt || 100}%)`, cal.indicada ? `${fmt(cal.doseT, 2)} t/ha` : 'dispensado', area && cal.indicada ? `${fmt(cal.doseT * area, 2)} t` : '—'],
        ['N', adub.n !== null ? `${fmt(adub.n, 0)} kg/ha` : '—', area && adub.n ? `${fmt(adub.n * area, 0)} kg` : '—'],
        ['P₂O₅', `${adub.pAte ? 'até ' : ''}${fmt(adub.p, 0)} kg/ha`, area ? `${fmt(adub.p * area, 0)} kg` : '—'],
        ['K₂O', `${adub.kAte ? 'até ' : ''}${fmt(adub.k, 0)} kg/ha`, area ? `${fmt(adub.k * area, 0)} kg` : '—'],
      ],
    });
  }
  if (plano && principal) {
    const tp = tabelaPontos(plano);
    const cols = [{ titulo: 'Fertilizante' }, { titulo: 'kg/ha', tipo: 'numero' as const, casas: 0 }, ...tp.chaves.map((c) => ({ titulo: simbolo(c), tipo: 'numero' as const, casas: 1 }))];
    out.push({
      titulo: t(`Formulação comercial e pontos fornecidos (${principal.nome})`),
      colunas: cols,
      linhas: [...tp.linhas.map((l) => [`${l.nome} (${papelMin(l.papel)})`, l.kgHa, ...l.v]), ['Total', tp.total.kgHa, ...tp.total.v], ['Recomendação', null, ...tp.recom.v], ['Diferença', null, ...tp.dif.v]],
      cores: [...tp.linhas.map(() => []), [], [], [null, null, ...plano.balanco.map((b) => NIVEL_SITUACAO[b.situacao])]],
    });
    out.push({
      titulo: t('Atendimento da recomendação'),
      colunas: [{ titulo: 'Nutriente' }, { titulo: 'Fornecido (kg/ha)', tipo: 'numero', casas: 1 }, { titulo: 'Recomendado (kg/ha)', tipo: 'numero', casas: 0 }, { titulo: 'Atendimento' }, { titulo: 'Situação', centro: true }, { titulo: 'Observação' }],
      linhas: plano.balanco.map((b) => [b.nutriente.simbolo, b.fornecido, b.recomendado, barraTexto(b), SITUACAO[b.situacao], textoBalanco(b)]),
      cores: plano.balanco.map((b) => [null, null, null, null, NIVEL_SITUACAO[b.situacao]]),
    });
    out.push({
      titulo: t('Custos'),
      colunas: [{ titulo: 'Produto' }, { titulo: 'Papel' }, { titulo: 'kg/ha', tipo: 'numero', casas: 0 }, { titulo: 'kg no talhão', tipo: 'numero', casas: 0 }, { titulo: 'R$/kg', tipo: 'dinheiro' }, { titulo: 'R$/ha', tipo: 'dinheiro' }, { titulo: 'R$ no talhão', tipo: 'dinheiro' }],
      linhas: [...plano.itens.map((i) => [i.fonte.nome, i.papel, i.kgHa, area ? i.kgTotal : null, i.fonte.precoKg || null, i.fonte.precoKg ? i.custoHa : null, i.fonte.precoKg && area ? i.custoTotal : null]), ['Total', '', plano.totalKgHa, area ? plano.totalKgHa * area : null, null, plano.custoHa, area ? plano.custoTotal : null]],
    });
    if (area)
      out.push({
        titulo: t('Conferência de estoque'),
        colunas: [{ titulo: 'Produto' }, { titulo: 'Necessário (kg)', tipo: 'numero', casas: 0 }, { titulo: 'Disponível (kg)', tipo: 'numero', casas: 0 }, { titulo: 'Saldo após (kg)', tipo: 'numero', casas: 0 }, { titulo: 'Falta (kg)', tipo: 'numero', casas: 0 }, { titulo: 'Situação', centro: true }],
        linhas: plano.itens.map((i) => [i.fonte.nome, i.kgTotal, i.disponivel, i.disponivel - i.kgTotal, i.deficit || null, i.deficit > 0 ? (i.disponivel > 0 ? 'Insuficiente' : 'Sem estoque') : 'Suficiente']),
        cores: plano.itens.map((i) => [null, null, null, null, null, i.deficit > 0 ? 1 : 5]),
      });
  }
  out.push({
    titulo: t('Detalhes técnicos — fórmulas e memória de cálculo'),
    colunas: [{ titulo: 'Etapa' }, { titulo: 'Cálculo' }],
    linhas: [...memoria.flatMap((m) => m.linhas.map((l, i) => [i === 0 ? m.titulo : '', l])), ...(plano ? plano.memoria.map((l, i) => [i === 0 ? 'Formulação' : '', l]) : [])],
  });
  return out;
}


const papelMin = (p: string) => p.replace(/^Principal$/, 'principal').replace(/^Complemento/, 'complemento');
