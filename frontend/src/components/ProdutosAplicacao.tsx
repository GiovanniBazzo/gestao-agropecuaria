// Produtos de uma entrada de aplicação: tipo, classificação (defensivos), produto do estoque, dose, quantidade e custo.
import {
  TIPOS_APLICACAO,
  CLASSES_DEFENSIVO,
  UNIDADES_DOSE_APLICACAO,
  estoqueInsumos,
  listaJSON,
  produtosAplicacao,
  pulverizacao,
  textoSaldo,
  unidadeExtenso,
  qtdExtenso,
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
      return (e.categoria === 'Fertilizantes' && e.unidade === 'L') || /foliar/.test(cls);
    case 'Defensivos agrícolas':
      return e.categoria === 'Defensivos agrícolas' && !/biol|inocul|bioestim|foliar/.test(cls);
    case 'Produtos biológicos':
      return /biol|inocul|bioestim/.test(cls);
    case 'Corretivos de solo':
      return /corretiv|calc|gesso/.test(cls + ' ' + low(e.produto));
    default:
      return true;
  }
}
const CLASSE_DA_COMPRA: Record<string, string> = { herbicidas: 'Herbicida', fungicidas: 'Fungicida', inseticidas: 'Inseticida', acaricidas: 'Acaricida', nematicidas: 'Nematicida' };

export function ProdutosAplicacaoEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec }) {
  const { db } = useApp();
  const { rec } = props;
  const lidos: Record<string, string>[] = props.value ? listaJSON(props.value) : (produtosAplicacao(rec) as unknown as Record<string, string>[]);
  const vazio: Record<string, string> = { tipoAplicacao: 'Defensivos agrícolas', classe: '', produto: '', dose: '', unidade: 'L' };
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
            const c = est.classificacoes.map((k) => CLASSE_DA_COMPRA[low(k)] ?? (/^ts/i.test(k) ? 'Outros' : '')).find(Boolean);
            y.classe = c ?? '';
            // tipo de aplicação pela categoria da compra
            if (est.categoria === 'Fertilizantes') y.tipoAplicacao = est.unidade === 'kg' ? 'Fertilizantes sólidos' : 'Fertilizantes líquidos';
            else if (est.categoria === 'Defensivos agrícolas' && !/biol/i.test(y.tipoAplicacao)) y.tipoAplicacao = 'Defensivos agrícolas';
            else if (est.categoria === 'Inoculantes') y.tipoAplicacao = 'Produtos biológicos';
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
              {/defensiv/i.test(p.tipoAplicacao ?? '') && (
                <label className="mini">
                  <span>Classificação</span>
                  <select aria-label={`Classificação do produto ${i + 1}`} value={p.classe ?? ''} onChange={(e) => mudar(i, { classe: e.target.value })}>
                    <option value="">Selecione</option>
                    {CLASSES_DEFENSIVO.map((c2) => (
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
                  <span>Dose por hectare</span>
                  <input aria-label={`Dose do produto ${i + 1}`} type="number" inputMode="decimal" min={0} step="any" value={p.dose ?? ''} onChange={(e) => mudar(i, { dose: e.target.value })} />
                </label>
              )}
              <label className="mini">
                <span>Unidade</span>
                <select aria-label={`Unidade do produto ${i + 1}`} value={p.unidade ?? ''} onChange={(e) => mudar(i, { unidade: e.target.value })}>
                  {unidades.map((u) => (
                    <option key={u} value={u}>
                      {unidadeExtenso(u)} por hectare
                    </option>
                  ))}
                </select>
              </label>
              {!est && (
                <label className="mini">
                  <span>Preço por {unidadeExtenso(p.unidade, 1) || 'unidade'} (R$)</span>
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
              <p className="item-resumo">
                {porTanque && <>Dose calculada: <strong>{qtdExtenso(dose, p.unidade, 3)} por hectare</strong> (confira com a bula) · </>}
                {qtdExtenso(qtd, p.unidade, 3)} no total
                {c && n(c.preco) > 0 && (
                  <>
                    {' '}· {money(n(c.preco))} por {unidadeExtenso(p.unidade, 1)}
                    {c.precoFonte === 'compra' ? ' (Compra X Preço)' : ''} · <strong>{money(n(c.custo))}</strong>
                  </>
                )}
                {est && <> · estoque disponível {textoSaldo(est, Math.max(0, est.saldo))}</>}
              </p>
            )}
          </div>
        );
      })}
      <div className="linhas-rodape">
        <button type="button" className="btn" onClick={() => salvar([...lista, { ...vazio, tipoAplicacao: lista.at(-1)?.tipoAplicacao || vazio.tipoAplicacao }])}>
          Adicionar outro produto
        </button>
        {total > 0 && (
          <strong className="num">
            Custo da entrada: {money(total)}
            {area ? ` · ${money(total / area)} por hectare` : ''}
          </strong>
        )}
      </div>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}
