import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './styles.css';
import { api, ApiError, type Farm, type User } from './api.ts';
import { AppProvider } from './state.tsx';
import { Layout } from './components/Layout.tsx';
import { Login } from './pages/Login.tsx';
import { Overview } from './pages/Overview.tsx';
import { ModuleRoute } from './pages/ModulePage.tsx';
import { Contratos } from './pages/Contratos.tsx';
import { Propriedade } from './pages/Propriedade.tsx';
import { Safras } from './pages/Safras.tsx';
import { Inventario } from './pages/Inventario.tsx';
import { Rotacao } from './components/Planejamento.tsx';
import { Previsao } from './pages/Previsao.tsx';
import { ComparativoSafras, Cultivares, HistoricoPrecos, RankingTalhoes, Simulacao } from './pages/Comparativos.tsx';
import { Resultados, Comparacao, ResumoCustos } from './pages/Analises.tsx';
import { Talhoes, FichaTalhao } from './pages/Talhoes.tsx';
import { Rebanho, LoteRebanho, FichaAnimal } from './pages/Rebanho.tsx';
import { Backup } from './pages/Backup.tsx';
import { Compras, Aplicacoes } from './pages/Agricultura.tsx';
import { Lixeira } from './pages/Lixeira.tsx';
import { Leite, FichaVaca } from './pages/Leite.tsx';
import { Fertilidade, FichaAnalise } from './pages/Fertilidade.tsx';
import { instalarRolagemTabelas } from './rolagemTabelas.ts';
instalarRolagemTabelas();
import { ColetaSolo } from './pages/ColetaSolo.tsx';

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

function App() {
  const [session, setSession] = useState<{ user: User; farms: Farm[] } | null | undefined>(undefined);
  const [toastMsg, setToast] = useState<{ msg: string; kind: 'ok' | 'erro' } | null>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    api
      .me()
      .then(setSession)
      .catch((e) => setSession(e instanceof ApiError && e.status === 401 ? null : null));
  }, []);

  const toast = useCallback((msg: string, kind: 'ok' | 'erro' = 'ok') => {
    setToast({ msg, kind });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), kind === 'erro' ? 6000 : 2800);
  }, []);

  if (session === undefined) return <div className="vazio">Carregando…</div>;

  return (
    <>
      {session === null ? (
        <Login onLogin={(user, farms) => setSession({ user, farms })} />
      ) : (
        <AppProvider
          user={session.user}
          farms={session.farms}
          setFarms={(farms) => setSession((s) => (s ? { ...s, farms } : s))}
          onLogout={() => setSession(null)}
          toast={toast}
        >
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Overview />} />
              <Route path="propriedade" element={<Propriedade />} />
              <Route path="safras" element={<Safras />} />
              <Route path="inventario" element={<Inventario />} />
              <Route path="comparativo-safras" element={<ComparativoSafras />} />
              <Route path="ranking-talhoes" element={<RankingTalhoes />} />
              <Route path="cultivares" element={<Cultivares />} />
              <Route path="historico-precos" element={<HistoricoPrecos />} />
              <Route path="simulacao" element={<Simulacao />} />
              <Route path="rotacao" element={<Rotacao />} />
              <Route path="previsao" element={<Previsao />} />
              <Route path="resultados" element={<Resultados />} />
              <Route path="comparacao" element={<Comparacao />} />
              <Route path="resumo-custos" element={<ResumoCustos />} />
              <Route path="talhoes" element={<Talhoes />} />
              <Route path="talhoes/:id" element={<FichaTalhao />} />
              <Route path="rebanho" element={<Rebanho />} />
              <Route path="rebanho/lote/:nome" element={<LoteRebanho />} />
              <Route path="rebanho/:id" element={<FichaAnimal />} />
              <Route path="backup" element={<Backup />} />
              <Route path="compras" element={<Compras />} />
              <Route path="lixeira" element={<Lixeira />} />
              <Route path="leite" element={<Leite />} />
              <Route path="leite/vaca/:id" element={<FichaVaca />} />
              <Route path="leite/:guia" element={<Leite />} />
              <Route path="fertilidade" element={<Fertilidade />} />
              <Route path="fertilidade/talhao/:guia" element={<Fertilidade />} />
              <Route path="fertilidade/coleta/:chave" element={<ColetaSolo />} />
              <Route path="fertilidade/:id" element={<FichaAnalise />} />
              <Route path="m/analisesSolo" element={<Navigate to="/fertilidade" replace />} />
              <Route path="m/precos" element={<Navigate to="/compras" replace />} />
              <Route path="m/aplicacoes" element={<Aplicacoes />} />
              <Route path="m/areas" element={<Navigate to="/talhoes" replace />} />
              <Route path="m/rebanho" element={<Navigate to="/rebanho" replace />} />
              <Route path="contratos" element={<Contratos />} />
              <Route path="contratos/:guia" element={<Contratos />} />
              <Route path="m/contratos" element={<Navigate to="/contratos" replace />} />
              <Route path="m/arrendamentos" element={<Navigate to="/contratos/arrendamentos" replace />} />
              <Route path="m/:section" element={<ModuleRoute />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </AppProvider>
      )}
      {toastMsg && (
        <div className={'toast ' + toastMsg.kind} role="status">
          {toastMsg.msg}
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
