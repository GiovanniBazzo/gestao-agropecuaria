// Páginas da agricultura com regras próprias: Compra X Preço (por categoria) e Aplicações (por cultura).
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CATEGORIAS_COMPRA, categoriaCompra, itensCompra, produtosAplicacao, talhoesAplicacao, aplicacaoNoTalhao, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Tabs } from '../components/ui.tsx';
import { SaldoInsumos } from '../components/SaldoInsumos.tsx';
import { ImportarNfe, NotasImportadas } from '../components/ImportarNfe.tsx';

const SLUG: Record<string, string> = {
  Sementes: 'sementes',
  Fertilizantes: 'fertilizantes',
  'Defensivos agrícolas': 'defensivos',
  Adjuvantes: 'adjuvantes',
  Inoculantes: 'inoculantes',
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
  const filtroCat = ativa === OUTRAS ? (r: Rec) => !dentro(r) : (r: Rec) => categoriaCompra(r) === ativa;
  // filtro por classificação do produto (herbicidas, TS, foliares…)
  const classes = [...new Set(todas.filter(filtroCat).flatMap((r) => itensCompra(r).map((i) => i.classificacao?.trim() ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const classe = classes.includes(params.get('classificacao') ?? '') ? params.get('classificacao')! : '';
  const filtro = (r: Rec) => filtroCat(r) && (!classe || itensCompra(r).some((i) => i.classificacao?.trim() === classe));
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
      antesDaTabela={
        <>
          <ImportarNfe />
          <NotasImportadas />
          {classes.length > 0 && (
            <label className="campo filtro-classe no-print">
              <span>Classificação do produto</span>
              <select
                value={classe}
                onChange={(e) => {
                  const p = new URLSearchParams(params);
                  if (e.target.value) p.set('classificacao', e.target.value);
                  else p.delete('classificacao');
                  setParams(p, { replace: true });
                }}
              >
                <option value="">Todas</option>
                {classes.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          {ativa !== OUTRAS && <SaldoInsumos categoria={ativa} titulo={`Estoque de ${ativa.toLowerCase()}`} />}
        </>
      }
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

/** Aplicações separadas por cultura, com filtros por entrada, tipo de aplicação, produto e talhão. */
export function Aplicacoes() {
  const { rows, nameOf } = useApp();
  const todas = rows('aplicacoes');
  const culturas = [...new Map(todas.map((r) => [(r.cultura ?? '').trim().toLowerCase(), (r.cultura ?? '').trim()])).values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const [cultura, setCultura] = useState('');
  const [f, setF] = useState({ entrada: '', tipo: '', produto: '', talhao: '' });
  const ativa = culturas.includes(cultura) ? cultura : '';
  const prods = (r: Rec) => produtosAplicacao(r);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  const opcoes = {
    entrada: uniq(todas.map((r) => r.tipo ?? '')),
    tipo: uniq(todas.flatMap((r) => prods(r).map((p) => p.tipoAplicacao))),
    produto: uniq(todas.flatMap((r) => prods(r).map((p) => p.produto))),
    talhao: uniq(todas.flatMap((r) => talhoesAplicacao(r).map((x) => x.talhao))),
  };
  const filtro = (r: Rec) =>
    (!ativa || (r.cultura ?? '').trim() === ativa) &&
    (!f.entrada || r.tipo === f.entrada) &&
    (!f.tipo || prods(r).some((p) => p.tipoAplicacao === f.tipo)) &&
    (!f.produto || prods(r).some((p) => p.produto === f.produto)) &&
    (!f.talhao || aplicacaoNoTalhao(r, f.talhao));
  const sel = (k: keyof typeof f, label: string, rotulo: (v: string) => string = (v) => v) =>
    opcoes[k].length > 1 && (
      <label className="campo">
        <span>{label}</span>
        <select value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))}>
          <option value="">Todos</option>
          {opcoes[k].map((v) => (
            <option key={v} value={v}>
              {rotulo(v)}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <ModulePage
      section="aplicacoes"
      filtro={filtro}
      antesDaTabela={
        <>
          {culturas.length > 1 && (
            <Tabs
              label="Cultura"
              options={[
                ['', 'Todas as culturas', todas.length],
                ...culturas.map((c): [string, string, number] => [c, c || 'Sem cultura', todas.filter((r) => (r.cultura ?? '').trim() === c).length]),
              ]}
              value={ativa}
              onChange={setCultura}
            />
          )}
          <div className="campos filtros-aplicacao no-print">
            {sel('entrada', 'Entrada')}
            {sel('tipo', 'Tipo de aplicação')}
            {sel('produto', 'Produto')}
            {sel('talhao', 'Talhão', (v) => nameOf('areas', v))}
          </div>
        </>
      }
    />
  );
}
