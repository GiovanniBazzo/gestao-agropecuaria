// Páginas da agricultura com regras próprias: Compra X Preço (por categoria) e Aplicações (por cultura).
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CATEGORIAS_COMPRA, categoriaCompra, itensCompra, produtosAplicacao, talhoesAplicacao, aplicacaoNoTalhao, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Tabs } from '../components/ui.tsx';
import { SaldoInsumos } from '../components/SaldoInsumos.tsx';
import { ImportarNfe, NotasImportadas } from '../components/ImportarNfe.tsx';

/** Abas de Compra X Preço: cada aba reúne uma ou mais categorias (defensivos e adjuvantes ficam juntos). */
const ABAS_COMPRA: { rotulo: string; slug: string; categorias: string[] }[] = [
  { rotulo: 'Sementes', slug: 'sementes', categorias: ['Sementes'] },
  { rotulo: 'Fertilizantes', slug: 'fertilizantes', categorias: ['Fertilizantes'] },
  { rotulo: 'Defensivos e adjuvantes', slug: 'defensivos', categorias: ['Defensivos agrícolas', 'Adjuvantes'] },
  { rotulo: 'Inoculantes', slug: 'inoculantes', categorias: ['Inoculantes'] },
];
/** Endereços antigos (?categoria=adjuvantes) abrem a aba que reúne a categoria. */
const SLUG_ANTIGO: Record<string, string> = { adjuvantes: 'defensivos' };
const OUTRAS = 'Outras (registros antigos)';
/** Classificações do item; nos adjuvantes, cada função marcada (separadas por "; "). */
const classesDoItem = (c?: string) => (c ?? '').split(';').map((x) => x.trim()).filter(Boolean);

/** Compra X Preço por categoria; a importação de XML é geral e cada aba mostra só as notas e valores da sua categoria. */
export function Compras() {
  const { rows } = useApp();
  const [params, setParams] = useSearchParams();
  const todas = rows('precos');
  const dentro = (r: Rec) => CATEGORIAS_COMPRA.includes(categoriaCompra(r));
  const temOutras = todas.some((r) => !dentro(r));
  const slug = SLUG_ANTIGO[params.get('categoria') ?? ''] ?? params.get('categoria');
  const aba = ABAS_COMPRA.find((a) => a.slug === slug) ?? (slug === 'outras' && temOutras ? null : ABAS_COMPRA[0]);
  const ativa = aba ? aba.rotulo : OUTRAS;
  const filtroCat = aba ? (r: Rec) => aba.categorias.includes(categoriaCompra(r)) : (r: Rec) => !dentro(r);
  // filtro por classificação do produto (herbicidas, biológicos, antideriva…)
  const classes = [...new Set(todas.filter(filtroCat).flatMap((r) => itensCompra(r).flatMap((i) => classesDoItem(i.classificacao))))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const classe = classes.includes(params.get('classificacao') ?? '') ? params.get('classificacao')! : '';
  const filtro = (r: Rec) => filtroCat(r) && (!classe || itensCompra(r).some((i) => classesDoItem(i.classificacao).includes(classe)));
  const abas: [string, string, number][] = [
    ...ABAS_COMPRA.map((a): [string, string, number] => [a.rotulo, a.rotulo, todas.filter((r) => a.categorias.includes(categoriaCompra(r))).length]),
    ...(temOutras ? [[OUTRAS, OUTRAS, todas.filter((r) => !dentro(r)).length] as [string, string, number]] : []),
  ];
  return (
    <ModulePage
      key={ativa}
      section="precos"
      filtro={filtro}
      defaults={aba ? { categoria: aba.categorias[0] } : undefined}
      antesDaTabela={
        <>
          <ImportarNfe />
          <NotasImportadas categorias={aba?.categorias} />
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
          {aba && <SaldoInsumos categorias={aba.categorias} titulo={`Estoque de ${aba.rotulo.toLowerCase()}`} />}
        </>
      }
      before={
        <Tabs
          label="Categoria da compra"
          options={abas}
          value={ativa}
          onChange={(v) => setParams({ categoria: ABAS_COMPRA.find((a) => a.rotulo === v)?.slug ?? 'outras' }, { replace: true })}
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
