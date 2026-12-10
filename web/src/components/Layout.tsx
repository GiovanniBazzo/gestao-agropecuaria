import type { CSSProperties } from 'react';
import { NavLink, Outlet } from 'react-router';
import { SECTORS, SECTIONS, fmt, sum, type SectorKey } from '@agro/shared';
import { useApp } from '../state.tsx';

interface Item {
  to: string;
  label: string;
  sector: SectorKey;
}
const m = (key: string, label?: string, to?: string): Item => ({
  to: to ?? `/m/${key}`,
  label: label ?? SECTIONS[key].title,
  sector: SECTIONS[key].sector,
});

export const MENU: { title: string; items: Item[] }[] = [
  {
    title: 'Gestão',
    items: [
      { to: '/', label: 'Visão geral', sector: 'agricultura' },
      { to: '/propriedade', label: 'Propriedade', sector: 'agricultura' },
      { to: '/safras', label: 'Safras e histórico', sector: 'agricultura' },
      { to: '/resultados', label: 'Resultados', sector: 'financeiro' },
    ],
  },
  {
    title: 'Agricultura',
    items: [
      m('areas', 'Talhões', '/talhoes'),
      m('plantios'),
      m('aplicacoes'),
      m('precos'),
      { to: '/comparacao', label: 'Comparação de preços', sector: 'agricultura' },
      m('custos'),
      { to: '/resumo-custos', label: 'Resumo de custos', sector: 'agricultura' },
      m('colheitas'),
      m('graos', 'Grãos'),
      m('clima'),
    ],
  },
  {
    title: 'Pecuária',
    items: [m('rebanho', 'Rebanho', '/rebanho'), m('pesagens'), m('crias'), m('manejos'), m('forragens'), m('alimentacao')],
  },
  {
    title: 'Administração',
    items: [
      m('financeiro'),
      m('estoque'),
      m('maquinas'),
      m('diesel'),
      m('abastecimentos'),
      m('manutencoes'),
      m('operacoes'),
      m('contratos'),
      m('patrimonio'),
      m('tarefas'),
      { to: '/backup', label: 'Backup e relatório', sector: 'estoque' },
    ],
  },
];

export function Layout() {
  const { farm, farms, selectFarm, safraFiltro, setSafraFiltro, user, logout, db } = useApp();
  const areaTotal = Number(farm.propriedade.area) || sum(db.areas ?? [], 'area');
  return (
    <div className="app">
      <header className="faixa">
        <div className="faixa-logo" aria-hidden>
          {farm.logo ? (
            <img src={farm.logo} alt="" />
          ) : (
            <svg width="34" height="34" viewBox="0 0 32 32">
              <path d="M16 27V10m0 7c-3.4-.6-5.6-2.9-6-6 3.3.3 5.5 2.5 6 6zm0-3c3.4-.6 5.6-2.9 6-6-3.3.3-5.5 2.5-6 6zm0 8c-3.6-.6-6-3.1-6.4-6.4 3.5.3 5.9 2.7 6.4 6.4zm0 0c3.6-.6 6-3.1 6.4-6.4-3.5.3-5.9 2.7-6.4 6.4z" fill="none" stroke="#D9B45A" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          )}
        </div>
        <div>
          <div className="faixa-nome">{farm.nome}</div>
          <div className="faixa-sub">
            {farm.propriedade.municipio && <span>{farm.propriedade.municipio}</span>}
            {areaTotal > 0 && <span>{fmt(areaTotal)} ha</span>}
            {farms.length > 1 && (
              <label>
                <span className="sr-only">Trocar propriedade</span>
                <select className="seletor-fazenda" value={farm.id} onChange={(e) => selectFarm(e.target.value)}>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <span className="faixa-acoes">
              <span title={user.email}>{user.nome || user.email}</span>
              <button className="btn-faixa" onClick={logout}>
                Sair
              </button>
            </span>
          </div>
        </div>
        <div className="faixa-safra">
          <label htmlFor="safra-consulta">Safra em consulta</label>
          <select id="safra-consulta" value={safraFiltro} onChange={(e) => setSafraFiltro(e.target.value)}>
            {[...farm.safras].reverse().map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value="*">Todas</option>
            <option value="-">Sem safra</option>
          </select>
        </div>
      </header>
      <div className="corpo">
        <nav className="menu" aria-label="Módulos">
          {MENU.map((g) => (
            <div className="menu-grupo" key={g.title}>
              <h2>{g.title}</h2>
              {g.items.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.to === '/'}
                  className={({ isActive }) => (isActive ? 'ativo' : '')}
                  style={{ '--setor': SECTORS[it.sector].color } as CSSProperties}
                >
                  <span className="ponto" aria-hidden />
                  {it.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <main className="conteudo">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
