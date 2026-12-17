// Etapas do cadastro de plantio: sementes (cultivares e tratamento), fertilização e resumo financeiro.
// Só aparecem insumos comprados e com saldo; os cálculos vêm de planejarPlantio (o mesmo usado na API).
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  estoqueInsumos,
  listaJSON,
  textoSaldo,
  textoComposicao,
  UNIDADES_DOSE_FERTILIZANTE,
  UNIDADES_TRATAMENTO,
  UNIDADES_INOCULACAO,
  fmt,
  money,
  qtdExtenso,
  unidadeExtenso,
  n,
  type Field,
  type PlanoPlantio,
  type Rec,
  type SaldoInsumo,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { Combo } from './Combo.tsx';

const lower = (s?: string) => (s ?? '').trim().toLocaleLowerCase('pt-BR');

interface EditorProps {
  field: Field;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  rec: Rec;
  plano: PlanoPlantio | null;
}

function useLinhas(value: string, onChange: (v: string) => void, vazia: Record<string, string> | null) {
  const linhas = listaJSON(value);
  const lista = linhas.length ? linhas : vazia ? [vazia] : [];
  const salvar = (xs: Record<string, string>[]) => onChange(xs.length ? JSON.stringify(xs) : '');
  return {
    lista,
    mudar: (i: number, patch: Record<string, string>) => salvar(lista.map((x, j) => (j === i ? { ...x, ...patch } : x))),
    remover: (i: number) => salvar(lista.filter((_, j) => j !== i)),
    adicionar: (x: Record<string, string>) => salvar([...lista, x]),
  };
}

/** Insumos com saldo (o próprio plantio em edição não conta como uso) + os já escolhidos. */
function useOpcoes(rec: Rec, filtro: (e: SaldoInsumo) => boolean, escolhidos: string[]) {
  const { db } = useApp();
  return estoqueInsumos(db, rec.id).filter(
    (e) => filtro(e) && (e.saldo > (e.unidade === 'sementes' ? 0.5 : 0.001) || escolhidos.some((p) => lower(p) === lower(e.produto))),
  );
}

function Cabecalho(props: { field: Field; error?: string; children?: ReactNode }) {
  return (
    <div className="linhas-topo">
      <span className="linhas-titulo">
        {props.field.label}
        {props.field.required && (
          <span className="obrig" aria-hidden>
            *
          </span>
        )}
      </span>
      {props.children}
    </div>
  );
}

function Mini(props: { label: string; children: ReactNode; largo?: boolean }) {
  return (
    <label className={'mini' + (props.largo ? ' largo' : '')}>
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}

const Num = (props: { value?: string; onChange: (v: string) => void; label: string; placeholder?: string }) => (
  <input type="number" inputMode="decimal" min={0} step="any" aria-label={props.label} placeholder={props.placeholder} value={props.value ?? ''} onChange={(e) => props.onChange(e.target.value)} />
);

function Dados(props: { itens: [string, string | false | null | undefined, boolean?][] }) {
  return (
    <dl className="dados-calc">
      {props.itens
        .filter(([, v]) => v)
        .map(([k, v, destaque]) => (
          <div key={k} className={destaque ? 'destaque' : k === 'Composição' ? 'largo' : ''}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Situação do estoque de um insumo do plantio. */
function SituacaoEstoque(props: { item?: SaldoInsumo; disponivel: number; necessario: number; falta: number; comprar: string }) {
  const { item } = props;
  if (!item || !(props.necessario > 0)) return null;
  return props.falta > 0 ? (
    <p className="estoque-situacao insuficiente" role="status">
      <strong>Estoque insuficiente.</strong> Disponível {textoSaldo(item, props.disponivel)}. Faltam {textoSaldo(item, props.falta)}. {props.comprar}
    </p>
  ) : (
    <p className="estoque-situacao suficiente" role="status">
      <strong>Estoque suficiente.</strong> Disponível {textoSaldo(item, props.disponivel)}; depois do plantio sobram {textoSaldo(item, props.disponivel - props.necessario)}.
    </p>
  );
}

const SemCompra = (props: { texto: string; categoria: string }) => (
  <p className="muted small" style={{ margin: 0 }}>
    {props.texto}{' '}
    <Link to={`/compras?categoria=${props.categoria}`}>Cadastrar compra em Compra X Preço</Link>
  </p>
);

// ---------------- Cultivares ----------------
export function CultivaresEditor(props: EditorProps) {
  const { rec, plano } = props;
  const { lista, mudar, remover, adicionar } = useLinhas(props.value, props.onChange, { cultivar: '', sementesMetro: '', pms: '', area: '' });
  const opcoes = useOpcoes(
    rec,
    (e) => e.unidade === 'sementes' && (!e.culturas.length || e.culturas.some((c) => lower(c) === lower(rec.cultura))),
    lista.map((l) => l.cultivar),
  );
  const inc = n(rec.incremento);
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <Cabecalho field={props.field} error={props.error} />
      {!rec.cultura ? (
        <p className="muted small" style={{ margin: 0 }}>Escolha a cultura para ver as cultivares compradas e com saldo.</p>
      ) : !opcoes.length ? (
        <SemCompra texto={`Nenhuma cultivar de ${rec.cultura} com saldo em estoque.`} categoria="sementes" />
      ) : null}
      {lista.map((l, i) => {
        const c = plano?.cultivares[i];
        const item = opcoes.find((e) => lower(e.produto) === lower(l.cultivar));
        return (
          <div className="linha-insumo" key={i}>
            <div className="linha-campos">
              <Mini label="Cultivar" largo>
                <select
                  value={l.cultivar ?? ''}
                  onChange={(e) => {
                    const est = opcoes.find((o) => o.produto === e.target.value);
                    mudar(i, { cultivar: e.target.value, ...(est?.pms && !n(l.pms) ? { pms: String(est.pms) } : {}) });
                  }}
                >
                  <option value="">Selecione</option>
                  {opcoes.map((e) => (
                    <option key={e.chave} value={e.produto}>
                      {e.produto} — saldo {textoSaldo(e, e.saldo)}
                    </option>
                  ))}
                  {l.cultivar && !item && <option value={l.cultivar}>{l.cultivar} (sem compra)</option>}
                </select>
              </Mini>
              <Mini label="Área (ha)">
                <Num label={`Área da cultivar ${i + 1}`} value={l.area} placeholder={lista.length === 1 ? rec.area || 'Área semeada' : ''} onChange={(v) => mudar(i, { area: v })} />
              </Mini>
              <Mini label="Sementes por metro">
                <Num label={`Sementes por metro da cultivar ${i + 1}`} value={l.sementesMetro} onChange={(v) => mudar(i, { sementesMetro: v })} />
              </Mini>
              <Mini label="PMS (g)">
                <Num label={`PMS da cultivar ${i + 1}`} value={l.pms} placeholder={item?.pms ? String(item.pms) : ''} onChange={(v) => mudar(i, { pms: v })} />
              </Mini>
              <button type="button" className="btn texto" disabled={lista.length === 1} onClick={() => remover(i)}>
                Remover
              </button>
            </div>
            {c && c.sementes > 0 && (
              <>
                <Dados
                  itens={[
                    ['Metros lineares/ha', `${fmt(c.metrosHa, 0)} metros`],
                    ['Metros lineares no talhão', `${fmt(c.metros, 0)} metros`],
                    ['Sementes/ha sem incremento', fmt(c.sementesHa, 0)],
                    [`Sementes adicionais (${fmt(inc, 2)}%)`, inc ? fmt(c.adicionais, 0) : null],
                    ['Total de sementes necessárias', fmt(c.sementes, 0), true],
                    ['Consumo (kg/ha)', c.pms ? `${qtdExtenso(c.kgHa, 'kg', 1)}/ha` : 'informe o PMS'],
                    ['Consumo total', c.pms ? qtdExtenso(c.kg, 'kg', 1) : null],
                    [c.sementesSaca === 60000 ? 'Sacas necessárias (60 mil)' : `Sacas necessárias (${fmt(c.sementesSaca, 0)} sementes)`, fmt(c.sacas, 2)],
                    ['Big Bags de 1 tonelada', fmt(c.bigBags, 3)],
                    ['Custo por mil sementes', c.custoMil ? money(c.custoMil) : null],
                    ['Custo de sementes (R$/ha)', c.custo ? money(c.custoHa) : null],
                    ['Custo de sementes no talhão', c.custo ? money(c.custo) : null, true],
                  ]}
                />
                <SituacaoEstoque item={c.item} disponivel={c.disponivel} necessario={c.sementes} falta={c.falta} comprar={c.comprar} />
              </>
            )}
          </div>
        );
      })}
      <div className="linhas-rodape">
        <button type="button" className="btn" onClick={() => adicionar({ cultivar: '', sementesMetro: '', pms: '', area: '' })}>
          Adicionar outra cultivar
        </button>
        {lista.length > 1 && <small className="dica">Com mais de uma cultivar, informe a área de cada uma.</small>}
      </div>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

// ---------------- Tratamento de sementes ----------------
/** Cobrado em R$ por kg de semente tratada; os kg vêm das cultivares (PMS), podendo ser informados. */
export function TratamentosEditor(props: EditorProps) {
  const { rec, plano } = props;
  const { db } = useApp();
  const { lista, mudar, remover, adicionar } = useLinhas(props.value, props.onChange, null);
  const sugestoes = [...new Set(estoqueInsumos(db).filter((e) => e.categoria !== 'Sementes' && e.categoria !== 'Fertilizantes').map((e) => e.produto))];
  const kgSementes = plano?.kgSementes ?? 0;
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <Cabecalho field={props.field} />
      {!lista.length && <p className="muted small" style={{ margin: 0 }}>Opcional. Informe o produto ou serviço e o preço por kg de semente tratada.</p>}
      {lista.map((l, i) => {
        const t = plano?.tratamentos[i];
        return (
          <div className="linha-insumo" key={i}>
            <div className="linha-campos">
              <Mini label="Produto / serviço" largo>
                <Combo aria-label={`Produto do tratamento ${i + 1}`} value={l.produto ?? ''} onChange={(v) => mudar(i, { produto: v })} opcoes={sugestoes} />
              </Mini>
              <Mini label="Preço (R$/kg de semente)">
                <Num label={`Preço por kg do tratamento ${i + 1}`} value={l.precoKg} onChange={(v) => mudar(i, { precoKg: v })} />
              </Mini>
              <Mini label="kg de sementes tratadas">
                <Num
                  label={`kg tratados no tratamento ${i + 1}`}
                  value={l.kgInformado ? l.kg : ''}
                  placeholder={kgSementes ? fmt(kgSementes, 1) : 'informe o PMS'}
                  onChange={(v) => mudar(i, { kg: v, kgInformado: v ? '1' : '' })}
                />
              </Mini>
              <button type="button" className="btn texto" onClick={() => remover(i)}>
                Remover
              </button>
            </div>
            {t && t.aviso && <p className="estoque-situacao insuficiente">{t.aviso}</p>}
            {t && t.kg > 0 && (
              <Dados
                itens={[
                  ['Sementes tratadas', qtdExtenso(t.kg, 'kg', 1)],
                  ['Preço', t.precoKg ? `${money(t.precoKg)}/kg` : null],
                  ['Custo (R$/ha)', t.custo ? money(t.custoHa) : null],
                  ['Custo no talhão', t.custo ? money(t.custo) : null, true],
                ]}
              />
            )}
          </div>
        );
      })}
      <div className="linhas-rodape">
        <button type="button" className="btn" onClick={() => adicionar({ produto: '', precoKg: '', kg: '' })}>
          {lista.length ? 'Adicionar outro tratamento' : 'Adicionar tratamento de sementes'}
        </button>
      </div>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

// ---------------- Fertilizantes ----------------
export function FertilizantesEditor(props: EditorProps) {
  const { rec, plano } = props;
  const { lista, mudar, remover, adicionar } = useLinhas(props.value, props.onChange, null);
  const opcoes = useOpcoes(rec, (e) => e.categoria === 'Fertilizantes' && e.unidade === 'kg', lista.map((l) => l.produto));
  const nova = { produto: '', dose: '', unidade: 'kg/ha', area: '' };
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <Cabecalho field={props.field} />
      {!lista.length && <p className="muted small" style={{ margin: 0 }}>Fertilizantes aplicados no plantio. Preço e composição vêm da compra.</p>}
      <SugestaoSolo rec={rec} temLinha={(p) => lista.some((l) => (l.produto ?? '').toLowerCase() === p.toLowerCase())} onUsar={(x) => adicionar(x)} />
      {lista.map((l, i) => {
        const f = plano?.fertilizantes[i];
        return (
          <div className="linha-insumo" key={i}>
            <div className="linha-campos">
              <Mini label="Fertilizante" largo>
                <select value={l.produto ?? ''} onChange={(e) => mudar(i, { produto: e.target.value })}>
                  <option value="">Selecione</option>
                  {opcoes.map((e) => (
                    <option key={e.chave} value={e.produto}>
                      {e.produto} — saldo {textoSaldo(e, e.saldo)}
                    </option>
                  ))}
                </select>
              </Mini>
              <Mini label="Dose">
                <Num label={`Dose do fertilizante ${i + 1}`} value={l.dose} onChange={(v) => mudar(i, { dose: v })} />
              </Mini>
              <Mini label="Unidade">
                <select value={l.unidade || 'kg/ha'} onChange={(e) => mudar(i, { unidade: e.target.value })}>
                  {UNIDADES_DOSE_FERTILIZANTE.map((u) => (
                    <option key={u} value={u}>{unidadeExtenso(u)}</option>
                  ))}
                </select>
              </Mini>
              <Mini label="Área adubada (ha)">
                <Num label={`Área do fertilizante ${i + 1}`} value={l.area} placeholder={rec.area || 'Área semeada'} onChange={(v) => mudar(i, { area: v })} />
              </Mini>
              <button type="button" className="btn texto" onClick={() => remover(i)}>
                Remover
              </button>
            </div>
            {f && f.produto && (
              <>
                <Dados
                  itens={[
                    ['Composição', textoComposicao(f.composicao) || 'não informada na compra'],
                    ['Preço (R$/kg)', f.preco ? money(f.preco) : null],
                    ['Dose (kg/ha)', f.kgHa ? fmt(f.kgHa, 1) : null],
                    ['Quantidade total (kg)', f.kg ? fmt(f.kg, 1) : null],
                    ['Custo (R$/ha)', f.custo ? money(f.custoHa) : null],
                    ['Custo no talhão (R$)', f.custo ? money(f.custo) : null, true],
                  ]}
                />
                {f.kg > 0 && f.nutrientes.length > 0 && <TabelaNutrientes linhas={f.nutrientes} />}
                <SituacaoEstoque item={f.item} disponivel={f.disponivel} necessario={f.kg} falta={f.falta} comprar={f.comprar} />
              </>
            )}
          </div>
        );
      })}
      <div className="linhas-rodape">
        <button type="button" className="btn" onClick={() => adicionar(nova)}>
          {lista.length ? 'Adicionar outro fertilizante' : 'Adicionar fertilizante'}
        </button>
        {!opcoes.length && <SemCompra texto="Nenhum fertilizante com saldo." categoria="fertilizantes" />}
      </div>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

function TabelaNutrientes(props: { linhas: { nome: string; kgHa: number; kg: number }[] }) {
  return (
    <div className="tabela-wrap">
      <table className="tabela-nutrientes tabela-padrao">
        <thead>
          <tr>
            <th>Nutriente</th>
            <th className="c">kg/ha</th>
            <th className="c">kg no talhão</th>
          </tr>
        </thead>
        <tbody>
          {props.linhas.map((x) => (
            <tr key={x.nome}>
              <td>{x.nome}</td>
              <td className="c">{fmt(x.kgHa, 2)}</td>
              <td className="c">{fmt(x.kg, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------- Resumo financeiro ----------------
export function ResumoPlantio({ plano }: { plano: PlanoPlantio }) {
  const { custos, area } = plano;
  const faltas = [...plano.cultivares.map((c) => [c.cultivar, c.falta, c.item] as const), ...plano.fertilizantes.map((f) => [f.produto, f.falta, f.item] as const), ...plano.inoculantes.map((f) => [f.produto, f.falta, f.item] as const)].filter(
    ([, falta]) => falta > 0,
  );
  const linha = (nome: string, v: number) => (
    <tr key={nome}>
      <td>{nome}</td>
      <td className="c">{money(v)}</td>
      <td className="c">{area ? money(v / area) : '—'}</td>
    </tr>
  );
  return (
    <div className="resumo-plantio">
      <div className="tabela-wrap">
        <table className="tabela-padrao tabela-resumo-plantio">
          <thead>
            <tr>
              <th>Item</th>
              <th className="c">Total (R$)</th>
              <th className="c">R$/ha</th>
            </tr>
          </thead>
          <tbody>
            {linha('Sementes', custos.sementes)}
            {custos.tratamento > 0 && linha('Tratamento de sementes', custos.tratamento)}
            {custos.inoculantes > 0 && linha('Inoculantes', custos.inoculantes)}
            {linha('Fertilizantes', custos.fertilizantes)}
          </tbody>
          <tfoot>
            <tr>
              <th>Custo total do plantio</th>
              <th className="c">
                <strong>{money(custos.total)}</strong>
              </th>
              <th className="c">
                <strong>{area ? money(custos.porHa) : '—'}</strong>
              </th>
            </tr>
          </tfoot>
        </table>
      </div>
      {plano.nutrientes.length > 0 && (
        <div>
          <strong className="small titulo-tabela">Nutrientes aplicados</strong>
          <TabelaNutrientes linhas={plano.nutrientes} />
        </div>
      )}
      <p className={'estoque-situacao ' + (faltas.length ? 'insuficiente' : 'suficiente')} role="status">
        {faltas.length
          ? `Estoque insuficiente para: ${faltas.map(([p, f, item]) => `${p} (faltam ${item ? textoSaldo(item, f) : fmt(f)})`).join('; ')}. Registre a compra antes de salvar.`
          : 'Estoque suficiente. Ao salvar, os insumos são baixados do estoque e o custo vai para Resultados.'}
      </p>
    </div>
  );
}

/** Recomendação aprovada da análise de solo do talhão e safra: sugere a formulação e a dose no plantio. */
function SugestaoSolo(props: { rec: Rec; temLinha: (produto: string) => boolean; onUsar: (linha: Record<string, string>) => void }) {
  const { db } = useApp();
  const { rec } = props;
  if (!rec.talhao || !rec.safra) return null;
  const a = (db.analisesSolo ?? [])
    .filter((x) => x.talhao === rec.talhao && x.safra === rec.safra && x.situacao === 'Aprovada' && x.plano)
    .sort((x, y) => (y.data ?? '').localeCompare(x.data ?? ''))[0];
  if (!a) return null;
  const pl = JSON.parse(a.plano) as Record<string, string>;
  if (!pl.formula) return null;
  const noEstoque = estoqueInsumos(db).some((e) => e.categoria === 'Fertilizantes' && e.produto.toLowerCase() === pl.formula.toLowerCase());
  return (
    <p className="aviso-rascunho" style={{ margin: 0 }}>
      <span>
        Análise de solo aprovada ({a.amostra}): {pl.doseHa} kg/ha de <strong>{pl.formula}</strong>
        {n(pl.kclHa) ? ` + ${pl.kclHa} kg/ha de KCl` : ''}
        {n(pl.ureiaHa) ? ` + ${pl.ureiaHa} kg/ha de ureia em cobertura` : ''}
        {n(pl.calcarioTHa) ? ` · calcário ${fmt(n(pl.calcarioTHa), 2)} t/ha` : ''}.
      </span>
      {!props.temLinha(pl.formula) &&
        (noEstoque ? (
          <button type="button" className="btn" onClick={() => props.onUsar({ produto: pl.formula, dose: pl.doseHa, unidade: 'kg/ha', area: '' })}>
            Usar no plantio
          </button>
        ) : (
          <small>Sem {pl.formula} no estoque: registre a compra em Compra X Preço.</small>
        ))}
    </p>
  );
}

// ---------------- Inoculação e coinoculação ----------------
const ROTULO_DOSE: Record<string, string> = { 'mL/50 kg': 'mL/50 kg de sementes', 'g/50 kg': 'g/50 kg de sementes', 'L/ha': 'L/ha', 'mL/ha': 'mL/ha', 'dose/ha': 'doses/ha', 'dose/50 kg': 'doses/50 kg de sementes' };
export function InoculantesEditor(props: EditorProps) {
  const { rec, plano } = props;
  const { db } = useApp();
  const { lista, mudar, remover, adicionar } = useLinhas(props.value, props.onChange, { produto: '', dose: '', unidade: 'mL/50 kg' });
  const estoque = estoqueInsumos(db, rec.id).filter((e) => e.categoria === 'Inoculantes');
  const opcoes = estoque.map((e) => ({ valor: e.produto, detalhe: `${e.microrganismos || 'inoculante'} · saldo ${textoSaldo(e, Math.max(0, e.saldo))}` }));
  const unico = rec.inoculacao === 'Coinoculação com produto único';
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <Cabecalho field={props.field} />
      <p className="muted small" style={{ margin: 0 }}>
        {unico ? 'Um único produto comercial com dois ou mais microrganismos.' : rec.inoculacao === 'Coinoculação com produtos separados' ? 'Adicione cada produto comercial (ex.: Bradyrhizobium e Azospirillum).' : 'Produto usado na inoculação das sementes.'}
        {!estoque.length && (
          <>
            {' '}
            <Link to="/compras?categoria=inoculantes">Cadastre a compra do inoculante</Link> para baixar o estoque e calcular o custo.
          </>
        )}
      </p>
      {lista.map((l, i) => {
        const x = plano?.inoculantes[i];
        const est = estoque.find((e) => e.produto.toLowerCase() === (l.produto ?? '').toLowerCase());
        return (
          <div className="linha-insumo" key={i}>
            <div className="linha-campos">
              <Mini label="Produto comercial" largo>
                <Combo aria-label={`Inoculante ${i + 1}`} value={l.produto ?? ''} onChange={(v) => mudar(i, { produto: v, microrganismos: estoque.find((e) => e.produto === v)?.microrganismos ?? l.microrganismos ?? '' })} opcoes={opcoes} />
              </Mini>
              <Mini label="Microrganismos e estirpes" largo>
                <input aria-label={`Microrganismos do inoculante ${i + 1}`} value={l.microrganismos ?? est?.microrganismos ?? ''} onChange={(e) => mudar(i, { microrganismos: e.target.value })} />
              </Mini>
              <Mini label="Dose">
                <Num label={`Dose do inoculante ${i + 1}`} value={l.dose} onChange={(v) => mudar(i, { dose: v })} />
              </Mini>
              <Mini label="Unidade da dose">
                <select aria-label={`Unidade da dose do inoculante ${i + 1}`} value={l.unidade || 'mL/50 kg'} onChange={(e) => mudar(i, { unidade: e.target.value })}>
                  {UNIDADES_INOCULACAO.map((u) => (
                    <option key={u} value={u}>
                      {ROTULO_DOSE[u]}
                    </option>
                  ))}
                </select>
              </Mini>
              <button type="button" className="btn texto" disabled={lista.length === 1} onClick={() => remover(i)}>
                Remover
              </button>
            </div>
            {x && x.aviso && <p className="estoque-situacao insuficiente">{x.aviso}</p>}
            {x && x.quantidade > 0 && (
              <>
                <Dados
                  itens={[
                    ['Quantidade total', qtdExtenso(x.quantidade, x.unidadeBase, 3)],
                    ['Preço', x.preco ? `${money(x.preco)}/${x.unidadeBase}` : 'sem compra'],
                    ['Custo (R$/ha)', x.custo && plano?.area ? money(x.custo / plano.area) : null],
                    ['Custo no talhão', x.custo ? money(x.custo) : null, true],
                  ]}
                />
                <SituacaoEstoque item={x.item} disponivel={x.disponivel} necessario={x.quantidade} falta={x.falta} comprar={x.comprar} />
              </>
            )}
          </div>
        );
      })}
      {!unico && (
        <div className="linhas-rodape">
          <button type="button" className="btn" onClick={() => adicionar({ produto: '', dose: '', unidade: 'mL/50 kg' })}>
            Adicionar outro inoculante
          </button>
        </div>
      )}
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}
