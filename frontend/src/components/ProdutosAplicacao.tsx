// Produtos de uma entrada de aplicação: tipo, classificação (defensivos), produto do estoque, dose, quantidade e custo.
import {
  TIPOS_APLICACAO,
  CLASSES_DEFENSIVO,
  CLASSES_BIOLOGICO,
  ehBiologico,
  UNIDADES_DOSE_APLICACAO,
  estoqueInsumos,
  listaJSON,
  produtosAplicacao,
  pulverizacao,
  tipoPelaClassificacao,
  textoSaldo,
  conferenciaEstoqueAplicacao,
  baseInsumo,
  unidadeExtenso,
  qtdExtenso,
  fmt,
  money,
  n,
  type Field,
  type Rec,
  type SaldoInsumo,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { Combo } from './Combo.tsx';

const low = (s?: string) => (s ?? '').trim().toLowerCase();
/** Produtos do estoque que combinam com o tipo de aplicação. */
function combina(e: SaldoInsumo, tipo: string) {
  const cls = e.classificacoes.join(' ').toLowerCase();
  if (e.unidade === 'sementes') return false;
  switch (tipo) {
    case 'Fertilizantes sólidos':
      return e.categoria === 'Fertilizantes' && e.unidade === 'kg';
    case 'Fertilizantes líquidos':
      return e.categoria === 'Fertilizantes' && e.unidade === 'L' && !/foliar/.test(cls);
    case 'Fertilizantes foliares':
      return /foliar/.test(cls) || /foliar/i.test(e.produto);
    case 'Defensivos agrícolas':
      return e.categoria === 'Defensivos agrícolas' && !e.classificacoes.some(ehBiologico) && !/biol|inocul|bioestim|foliar|adjuv/.test(cls);
    case 'Adjuvantes':
      return e.categoria === 'Adjuvantes' || /adjuv/.test(cls);
    case 'Produtos biológicos':
      return e.classificacoes.some(ehBiologico) || /biol|inocul|bioestim/.test(cls);
    case 'Corretivos de solo':
      return /corretiv|calc|gesso/.test(cls + ' ' + low(e.produto));
    default:
      return true;
  }
}

export function ProdutosAplicacaoEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec }) {
  const { db } = useApp();
  const { rec } = props;
  const lidos: Record<string, string>[] = props.value ? listaJSON(props.value) : (produtosAplicacao(rec) as unknown as Record<string, string>[]);
  const vazio: Record<string, string> = { tipoAplicacao: '', classe: '', produto: '', dose: '', unidade: 'L' };
  const lista = lidos.length ? lidos : [vazio];
  const salvar = (xs: Record<string, string>[]) => props.onChange(JSON.stringify(xs));
  const estoque = estoqueInsumos(db, rec.id);
  const tiposUsados = (db.aplicacoes ?? []).flatMap((a) => produtosAplicacao(a).map((p) => p.tipoAplicacao)).filter(Boolean);
  const tipos = [...new Set([...TIPOS_APLICACAO, ...tiposUsados])];
  const area = n(rec.area);
  const porTanque = rec.modoDose === 'Quantidade por tanque' && pulverizacao(rec);
  const calc = listaJSON(rec.produtos);
  const mudar = (i: number, patch: Record<string, string>) =>
    salvar(
      lista.map((x, j) => {
        if (j !== i) return x;
        const y = { ...x, ...patch };
        if ('produto' in patch) {
          const est = estoque.find((e) => low(e.produto) === low(patch.produto));
          if (est) {
            // unidade e classificação vêm do produto comprado
            if (est.unidade === 'kg' && !['kg', 'g'].includes(y.unidade)) y.unidade = 'kg';
            if (est.unidade === 'L' && !['L', 'mL'].includes(y.unidade)) y.unidade = 'L';
            // tipo de aplicação e classificação vêm do cadastro da compra (sem chutar "defensivo")
            const t = tipoPelaClassificacao(est.classificacoes[0], est.categoria, est.unidade);
            y.tipoAplicacao = t?.tipo ?? 'Outros';
            y.classe = t?.classe ?? '';
          }
        }
        if ('tipoAplicacao' in patch) y.unidade = /sólidos|corretivos/i.test(patch.tipoAplicacao) ? 'kg' : y.unidade || 'L';
        return y;
      }),
    );
  const total = calc.reduce((a, p) => a + n(p.custo), 0);
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">
          {props.field.label}
          <span className="obrig" aria-hidden>
            *
          </span>
        </span>
      </div>
      {lista.map((p, i) => {
        const opcoes = estoque.filter((e) => combina(e, p.tipoAplicacao) && (e.saldo > 1e-6 || low(e.produto) === low(p.produto)));
        const est = estoque.find((e) => low(e.produto) === low(p.produto));
        const unidades = est?.unidade === 'kg' ? ['kg', 'g'] : est?.unidade === 'L' ? ['L', 'mL'] : UNIDADES_DOSE_APLICACAO;
        const c = calc[i];
        // no modo por tanque, a dose por hectare é a calculada (para conferir com a bula)
        const dose = porTanque ? n(c?.dose) : n(p.dose);
        const qtd = dose * area;
        return (
          <div className="linha-insumo" key={i}>
            <div className="linha-campos">
              <label className="mini largo">
                <span>Produto (nome comercial)</span>
                <Combo aria-label={`Produto ${i + 1}`} value={p.produto ?? ''} onChange={(v) => mudar(i, { produto: v })} opcoes={opcoes.map((e) => ({ valor: e.produto, detalhe: `saldo ${textoSaldo(e, e.saldo)}` }))} />
              </label>
              <label className="mini">
                <span>Tipo de aplicação</span>
                <Combo aria-label={`Tipo de aplicação do produto ${i + 1}`} value={p.tipoAplicacao ?? ''} onChange={(v) => mudar(i, { tipoAplicacao: v })} opcoes={tipos} />
              </label>
              {/biol/i.test(p.tipoAplicacao ?? '') && (
                <label className="mini">
                  <span>Classificação</span>
                  <select aria-label={`Classificação do produto ${i + 1}`} value={p.classe ?? ''} onChange={(e) => mudar(i, { classe: e.target.value })}>
                    <option value="">Selecione</option>
                    {[...new Set([...CLASSES_BIOLOGICO, ...(p.classe ? [p.classe] : [])])].map((c2) => (
                      <option key={c2}>{c2}</option>
                    ))}
                  </select>
                </label>
              )}
              {/defensiv|adjuv/i.test(p.tipoAplicacao ?? '') && (
                <label className="mini">
                  <span>Classificação</span>
                  <select aria-label={`Classificação do produto ${i + 1}`} value={p.classe ?? ''} onChange={(e) => mudar(i, { classe: e.target.value })}>
                    <option value="">Selecione</option>
                    {[...new Set([...CLASSES_DEFENSIVO, ...estoque.flatMap((e) => e.classificacoes)])].map((c2) => (
                      <option key={c2}>{c2}</option>
                    ))}
                  </select>
                </label>
              )}

              {porTanque ? (
                <label className="mini">
                  <span>Quantidade por tanque</span>
                  <input aria-label={`Quantidade por tanque do produto ${i + 1}`} type="number" inputMode="decimal" min={0} step="any" value={p.qtdTanque ?? ''} onChange={(e) => mudar(i, { qtdTanque: e.target.value })} />
                </label>
              ) : (
                <label className="mini">
                  <span>Dose/ha</span>
                  <input aria-label={`Dose do produto ${i + 1}`} type="number" inputMode="decimal" min={0} step="any" value={p.dose ?? ''} onChange={(e) => mudar(i, { dose: e.target.value })} />
                </label>
              )}
              <label className="mini">
                <span>Unidade</span>
                <select aria-label={`Unidade do produto ${i + 1}`} value={p.unidade ?? ''} onChange={(e) => mudar(i, { unidade: e.target.value })}>
                  {unidades.map((u) => (
                    <option key={u} value={u}>
                      {u}/ha
                    </option>
                  ))}
                </select>
              </label>
              {!est && (
                <label className="mini">
                  <span>Preço (R$/{p.unidade || 'un'})</span>
                  <input aria-label={`Preço do produto ${i + 1}`} type="number" inputMode="decimal" min={0} step="any" value={p.preco ?? ''} onChange={(e) => mudar(i, { preco: e.target.value })} />
                </label>
              )}
              {!/s[óo]lido|corretiv/i.test(p.tipoAplicacao ?? '') && (
                <label className="mini">
                  <span>Carência (dias)</span>
                  <input aria-label={`Carência do produto ${i + 1}`} type="number" min={0} step="any" value={p.carencia ?? ''} onChange={(e) => mudar(i, { carencia: e.target.value })} />
                </label>
              )}
              <button type="button" className="btn texto" disabled={lista.length === 1} onClick={() => salvar(lista.filter((_, j) => j !== i))}>
                Remover
              </button>
            </div>
            {qtd > 0 && (
              <dl className="dados-calc">
                <div>
                  <dt>Dose ({p.unidade}/ha)</dt>
                  <dd>
                    {fmt(dose, 3)}
                    {porTanque ? ' (calculada; confira com a bula)' : ''}
                  </dd>
                </div>
                <div>
                  <dt>Quantidade total ({p.unidade})</dt>
                  <dd>{fmt(qtd, 3)}</dd>
                </div>
                {c && n(c.preco) > 0 && (
                  <div>
                    <dt>Preço (R$/{p.unidade})</dt>
                    <dd>
                      {money(n(c.preco))}
                      {c.precoFonte === 'compra' ? <small className="fonte-preco">média de Compra X Preço</small> : null}
                    </dd>
                  </div>
                )}
                {c && n(c.preco) > 0 && area > 0 && (
                  <div>
                    <dt>Custo (R$/ha)</dt>
                    <dd>{money(n(c.custo) / area)}</dd>
                  </div>
                )}
                {c && n(c.preco) > 0 && (
                  <div className="destaque">
                    <dt>Custo total (R$)</dt>
                    <dd>{money(n(c.custo))}</dd>
                  </div>
                )}
                {est && (
                  <div>
                    <dt>Estoque disponível</dt>
                    <dd>{textoSaldo(est, Math.max(0, est.saldo))}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        );
      })}
      <div className="linhas-rodape">
        <button type="button" className="btn" onClick={() => salvar([...lista, { ...vazio }])}>
          Adicionar outro produto
        </button>
        {total > 0 && (
          <strong className="num">
            Custo da entrada: {money(total)}
            {area ? ` · ${money(total / area)}/ha` : ''}
          </strong>
        )}
      </div>
      <ConferenciaEstoque rec={rec} />
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

/** Conferência de estoque: todos os produtos, na área somada dos talhões; a baixa só acontece ao salvar. */
function ConferenciaEstoque({ rec }: { rec: Rec }) {
  const { db } = useApp();
  const itens = conferenciaEstoqueAplicacao(rec, db);
  if (!itens.length) return null;
  const q = (i: (typeof itens)[number], v: number) => textoSaldo(i.item ?? { unidade: baseInsumo(i.unidadeDose).unidade, emb: { quantidade: 0, unidade: '' } }, v);
  const faltam = itens.filter((i) => i.situacao !== 'suficiente');
  return (
    <div className="conferencia-estoque">
      <strong className="small">Conferência de estoque · {fmt(itens[0].area, 2)} ha nos talhões escolhidos</strong>
      <div className="tabela-wrap">
        <table className="tabela-detalhe tabela-conferencia">
          <thead>
            <tr>
              <th>Produto</th>
              <th>Dose/ha</th>
              <th>Necessário</th>
              <th>Disponível</th>
              <th>Saldo após</th>
              <th>Falta</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.produto} className={i.situacao === 'suficiente' ? 'ok' : 'falta'}>
                <td>{i.produto}</td>
                <td>{qtdExtenso(i.dose, i.unidadeDose, 3)}</td>
                <td>{q(i, i.necessario)}</td>
                <td>{i.item ? q(i, i.disponivel) : '—'}</td>
                <td>{i.item ? q(i, i.saldoApos) : '—'}</td>
                <td>{i.falta > 1e-6 ? q(i, i.falta) : i.situacao === 'sem estoque' ? q(i, i.necessario) : '—'}</td>
                <td>
                  <span className={'etiqueta ' + (i.situacao === 'suficiente' ? 'ok' : 'alerta')}>{i.situacao === 'suficiente' ? 'Suficiente' : i.situacao === 'sem estoque' ? 'Sem estoque' : 'Insuficiente'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={'estoque-situacao ' + (faltam.length ? 'insuficiente' : 'suficiente')} role="status">
        {faltam.length
          ? `Estoque insuficiente para ${faltam.map((i) => i.produto).join(', ')}. Registre a compra em Compra X Preço.`
          : 'Estoque suficiente para todos os produtos. A baixa do estoque acontece ao salvar a aplicação.'}
      </p>
    </div>
  );
}
