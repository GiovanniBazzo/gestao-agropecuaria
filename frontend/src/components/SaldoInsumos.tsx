// Estoque de insumos calculado: compras − uso em plantios e aplicações.
import { estoqueInsumos, textoSaldo, textoComposicao, money, fmt, type SaldoInsumo } from '@agro/shared';
import { useApp } from '../state.tsx';
import { Panel } from './ui.tsx';

const precoTexto = (e: SaldoInsumo) =>
  e.unidade === 'sementes' ? `${money(e.preco * 1000)} por mil sementes` : `${money(e.preco)}/${e.unidade}`;

export function SaldoInsumos(props: { categoria?: string; titulo?: string }) {
  const { db } = useApp();
  const lista = estoqueInsumos(db).filter((e) => !props.categoria || e.categoria === props.categoria);
  if (!lista.length) return null;
  const semente = props.categoria === 'Sementes';
  return (
    <Panel
      title={props.titulo ?? 'Estoque de insumos'}
      aside={<span className="muted small">Compras menos o usado em plantios e aplicações</span>}
    >
      <div className="tabela-wrap">
        <table className="tabela-saldo">
          <thead>
            <tr>
              <th>{semente ? 'Cultivar' : 'Produto'}</th>
              {!props.categoria && <th>Categoria</th>}
              {(semente || !props.categoria) && <th>Cultura</th>}
              {props.categoria === 'Fertilizantes' && <th>Composição</th>}
              <th className="n">Comprado</th>
              <th className="n">Usado</th>
              <th className="n">Saldo</th>
              <th className="n">Custo médio</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((e) => (
              <tr key={e.chave} className={e.saldo < -1e-6 ? 'negativo' : ''}>
                <td>{e.produto}</td>
                {!props.categoria && <td>{e.categoria}</td>}
                {(semente || !props.categoria) && <td>{e.culturas.join(', ') || '—'}</td>}
                {props.categoria === 'Fertilizantes' && <td className="small">{textoComposicao(e.composicao) || '—'}</td>}
                <td className="n">{textoSaldo(e, e.comprado)}</td>
                <td className="n">{e.usado ? textoSaldo(e, e.usado) : '—'}</td>
                <td className="n">
                  <strong>{textoSaldo(e, e.saldo)}</strong>
                  {e.comprado > 0 && <div className="muted small">{fmt((Math.max(0, e.saldo) / e.comprado) * 100, 0)}% do comprado</div>}
                </td>
                <td className="n">{precoTexto(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
