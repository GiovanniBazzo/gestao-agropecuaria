// Contratos da propriedade, com os arrendamentos em uma guia própria (as mesmas regras, cálculos e integrações).
import { useNavigate, useParams } from 'react-router';
import { SECTIONS } from '@agro/shared';
import { useApp } from '../state.tsx';
import { PageHeader, Tabs, printPage } from '../components/ui.tsx';
import { ModulePage } from './ModulePage.tsx';

const GUIAS = ['contratos', 'arrendamentos'] as const;
type Guia = (typeof GUIAS)[number];

export function Contratos() {
  const { guia } = useParams();
  const nav = useNavigate();
  const { farm, rows, safraFiltro } = useApp();
  const atual: Guia = GUIAS.includes(guia as Guia) ? (guia as Guia) : 'contratos';
  const s = SECTIONS[atual];
  return (
    <>
      <PageHeader
        title="Contratos"
        desc={s.desc}
        sector="financeiro"
        actions={
          <button className="btn" onClick={() => printPage(`${atual === 'arrendamentos' ? 'Arrendamentos' : 'Contratos'} — ${farm.nome}`, safraFiltro === '*' ? 'todas as safras' : `safra ${safraFiltro}`)}>
            Exportar PDF
          </button>
        }
      />
      <Tabs
        label="Tipo de contrato"
        value={atual}
        onChange={(v) => nav(v === 'contratos' ? '/contratos' : `/contratos/${v}`)}
        options={[
          ['contratos', 'Contratos', rows('contratos').length],
          ['arrendamentos', 'Arrendamentos', rows('arrendamentos').length],
        ]}
      />
      <ModulePage key={atual} section={atual} semTitulo />
    </>
  );
}
