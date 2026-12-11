// Páginas da agricultura com regras próprias: Compra X Preço (por categoria) e Aplicações (por cultura).
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CATEGORIAS_COMPRA, categoriaCompra, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Tabs } from '../components/ui.tsx';
import { SaldoInsumos } from '../components/SaldoInsumos.tsx';

const SLUG: Record<string, string> = {
  Sementes: 'sementes',
  Fertilizantes: 'fertilizantes',
  'Defensivos agrícolas': 'defensivos',
};
const OUTRAS = 'Outras (registros antigos)';

/** Compra X Preço: três categorias independentes (Sementes, Fertilizantes e Defensivos agrícolas). */
export function Compras() {
  const { rows } = useApp();
  const [params, setParams] = useSearchParams();
  const todas = rows('precos');
  const dentro = (r: Rec) => CATEGORIAS_COMPRA.includes(categoriaCompra(r));
  const temOutras = todas.some((r) => !dentro(r));
  const pedida = Object.entries(SLUG).find(([, v]) => v === params.get('categoria'))?.[0];
  const ativa = pedida ?? (params.get('categoria') === 'outras' && temOutras ? OUTRAS : CATEGORIAS_COMPRA[0]);
  const filtro = ativa === OUTRAS ? (r: Rec) => !dentro(r) : (r: Rec) => categoriaCompra(r) === ativa;
  const abas: [string, string, number][] = [
    ...CATEGORIAS_COMPRA.map((c): [string, string, number] => [c, c, todas.filter((r) => categoriaCompra(r) === c).length]),
    ...(temOutras ? [[OUTRAS, OUTRAS, todas.filter((r) => !dentro(r)).length] as [string, string, number]] : []),
  ];
  return (
    <ModulePage
      key={ativa}
      section="precos"
      filtro={filtro}
      defaults={ativa === OUTRAS ? undefined : { categoria: ativa }}
      antesDaTabela={ativa === OUTRAS ? undefined : <SaldoInsumos categoria={ativa} titulo={`Estoque de ${ativa.toLowerCase()}`} />}
      before={
        <Tabs
          label="Categoria da compra"
          options={abas}
          value={ativa}
          onChange={(v) => setParams(v === OUTRAS ? { categoria: 'outras' } : { categoria: SLUG[v] }, { replace: true })}
        />
      }
    />
  );
}

/** Aplicações separadas por cultura, dentro da safra em consulta. */
export function Aplicacoes() {
  const { rows } = useApp();
  const todas = rows('aplicacoes');
  const culturas = [...new Map(todas.map((r) => [(r.cultura ?? '').trim().toLowerCase(), (r.cultura ?? '').trim()])).values()].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );
  const [cultura, setCultura] = useState('');
  const ativa = culturas.includes(cultura) ? cultura : '';
  return (
    <ModulePage
      section="aplicacoes"
      filtro={ativa ? (r) => (r.cultura ?? '').trim() === ativa : undefined}
      antesDaTabela={
        culturas.length > 1 && (
          <Tabs
            label="Cultura"
            options={[
              ['', 'Todas as culturas', todas.length],
              ...culturas.map((c): [string, string, number] => [c, c || 'Sem cultura', todas.filter((r) => (r.cultura ?? '').trim() === c).length]),
            ]}
            value={ativa}
            onChange={setCultura}
          />
        )
      }
    />
  );
}
