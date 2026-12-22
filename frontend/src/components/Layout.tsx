import { useEffect, useState, type CSSProperties } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { BRAND, LogoMark, Wordmark } from './Brand.tsx';
import { useTela } from '../tela.ts';
import { SECTORS, SECTIONS, TIPOS_SAFRA, fmt, sum, type SectorKey } from '@agro/shared';
import { useApp } from '../state.tsx';
import { SinoNotificacoes } from './Notificacoes.tsx';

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
      { to: '/comparativo-safras', label: 'Comparativo entre safras', sector: 'financeiro' },
      { to: '/simulacao', label: 'Simulação de rentabilidade', sector: 'financeiro' },
    ],
  },
  {
    title: 'Agricultura',
    items: [
      m('areas', 'Talhões', '/talhoes'),
      m('analisesSolo', 'Fertilidade do Solo', '/fertilidade'),
      m('planejamentos', 'Planejamento de safras'),
      { to: '/rotacao', label: 'Rotação de culturas', sector: 'agricultura' },
      m('plantios'),
      m('aplicacoes'),
      m('monitoramentos', 'Pragas e doenças'),
      m('precos', 'Compra X Preço', '/compras'),
      { to: '/comparacao', label: 'Comparação de preços', sector: 'agricultura' },
      { to: '/historico-precos', label: 'Histórico de preços', sector: 'agricultura' },
      m('custos'),
      { to: '/resumo-custos', label: 'Resumo de custos', sector: 'agricultura' },
      m('colheitas'),
      { to: '/ranking-talhoes', label: 'Ranking de talhões', sector: 'agricultura' },
      { to: '/cultivares', label: 'Desempenho de cultivares', sector: 'agricultura' },
      m('graos', 'Grãos'),
      m('clima'),
      { to: '/previsao', label: 'Previsão do tempo', sector: 'clima' },
    ],
  },
  {
    title: 'Pecuária',
    items: [m('rebanho', 'Rebanho e lotes', '/rebanho'), m('pesagens'), m('crias'), m('manejos'), m('ocupacoes', 'Utilização das pastagens'), m('forragens'), m('alimentacao'), m('perdasAlimento'), { to: '/leite', label: 'Gado de leite', sector: 'pecuaria' }],
  },
  {
    title: 'Administração',
    items: [
      m('financeiro'),
      m('financiamentos'),
      m('receitas'),
      m('estoque'),
      m('ajustes'),
      { to: '/inventario', label: 'Inventário de estoque', sector: 'estoque' },
      m('maquinas'),
      m('diesel'),
      m('abastecimentos'),
      m('manutencoes'),
      m('operacoes'),
      m('contratos', 'Contratos e arrendamentos', '/contratos'),
      m('patrimonio'),
      m('tarefas'),
      { to: '/backup', label: 'Backup e relatório', sector: 'estoque' },
      { to: '/lixeira', label: 'Lixeira', sector: 'estoque' },
    ],
  },
];

export function Layout() {
  const { farm, farms, selectFarm, safraFiltro, setSafraFiltro, tipoFiltro, setTipoFiltro, user, logout, rows } = useApp();
  const areaTotal = Number(farm.propriedade.area) || sum(rows('areas'), 'area');
  const [menuAberto, setMenuAberto] = useState(false);
  const loc = useLocation();
  const tela = useTela();
  // ao passar para tela ampla (ex.: girar o tablet), o menu vira lateral fixo: fecha a gaveta
  useEffect(() => {
    if (tela.ampla) setMenuAberto(false);
  }, [tela.ampla]);
  useEffect(() => setMenuAberto(false), [loc.pathname]);
  useEffect(() => {
    document.body.classList.toggle('menu-aberto', menuAberto);
    if (!menuAberto) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenuAberto(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [menuAberto]);
  return (
    <div className="app">
      <header className="faixa">
        {tela.compacta && (
        <button className="btn-menu" aria-label="Abrir menu" aria-expanded={menuAberto} aria-controls="menu" onClick={() => setMenuAberto(true)}>
          <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden><path d="M3.5 6.5h17M3.5 12h17M3.5 17.5h17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
        )}
        <div className="faixa-logo" aria-hidden>
          {farm.logo ? (
            <img src={farm.logo} alt="" />
          ) : (
            <LogoMark size={40} tone="escuro" />
          )}
        </div>
        <div>
          <div className="faixa-nome">{farm.nome}</div>
          <div className="faixa-sub">
            {farm.propriedade.municipio && !tela.celular && <span>{farm.propriedade.municipio}</span>}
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
            {tela.ampla && (
            <span className="faixa-acoes">
              <SinoNotificacoes />
              <span title={user.email}>{user.nome || user.email}</span>
              <button className="btn-faixa" onClick={logout}>
                Sair
              </button>
            </span>
            )}
          </div>
        </div>
        {tela.compacta && (
          <div className="sino-flutuante">
            <SinoNotificacoes />
          </div>
        )}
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
          <label htmlFor="tipo-consulta" className="sr-only">Tipo de safra</label>
          <select id="tipo-consulta" value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value)} title="Tipo de safra em consulta">
            <option value="">Todos os tipos</option>
            {TIPOS_SAFRA.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </header>
      <div className="corpo">
        {tela.compacta && menuAberto && <div className="menu-fundo" onClick={() => setMenuAberto(false)} />}
        <nav id="menu" className={'menu' + (menuAberto ? ' aberto' : '')} aria-label="Módulos">
          <div className="menu-marca">
            <Wordmark />
            {tela.compacta && (
            <button className="fechar-menu" onClick={() => setMenuAberto(false)} aria-label="Fechar menu">
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
            )}
          </div>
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
          {tela.compacta && (
            <div className="menu-conta">
              <span>
                <strong>{user.nome || 'Minha conta'}</strong>
                <small>{user.email}</small>
              </span>
              <button className="btn" onClick={logout}>
                Sair
              </button>
            </div>
          )}
        </nav>
        <main className="conteudo">
          {safraFiltro !== farm.safra_ativa && (
            <div className="faixa-consulta no-print" role="status">
              <span>
                {safraFiltro === '*' ? 'Consultando todas as safras' : safraFiltro === '-' ? 'Consultando registros sem safra' : <>Consultando a safra <strong>{safraFiltro}</strong> (histórico)</>}. A safra ativa continua sendo{' '}
                <strong>{farm.safra_ativa}</strong>.
              </span>
              <button type="button" className="btn" onClick={() => setSafraFiltro(farm.safra_ativa)}>
                Voltar à safra ativa
              </button>
            </div>
          )}
          <Outlet />
          <footer className="rodape no-print">
            {BRAND.nome} · {BRAND.slogan}
          </footer>
        </main>
      </div>
    </div>
  );
}
