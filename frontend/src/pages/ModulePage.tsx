import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams, Navigate, useNavigate } from 'react-router';
import { SECTIONS, type Rec } from '@agro/shared';
import { useApp, hasSafra } from '../state.tsx';
import { PageHeader, Panel, Tabs, printPage } from '../components/ui.tsx';
import { RecordForm } from '../components/RecordForm.tsx';
import { RecordTable } from '../components/RecordTable.tsx';
import { SectionExtras } from '../components/SectionExtras.tsx';
import { chaveEdicao, chaveRascunho, lerRascunho, ler, apagarRascunho } from '../rascunho.ts';
import { PesagemColetiva } from '../components/PesagemColetiva.tsx';

export function ModuleRoute() {
  const { section = '' } = useParams();
  if (!SECTIONS[section]) return <Navigate to="/" replace />;
  return <ModulePage key={section} section={section} antesDaTabela={section === 'pesagens' ? <PesagemColetiva /> : undefined} />;
}

export function ModulePage(props: {
  section: string;
  before?: ReactNode;
  onOpen?: (r: Rec) => void;
  hideTable?: boolean;
  /** Sem cadastro manual: o formulário só aparece para editar um registro existente. */
  semCadastro?: boolean;
  /** Mostra só parte dos registros (ex.: uma categoria de compra). */
  filtro?: (r: Rec) => boolean;
  /** Valores já preenchidos em registros novos. */
  defaults?: Rec;
  /** Conteúdo entre o formulário e a tabela (ex.: filtro por cultura). */
  antesDaTabela?: ReactNode;
  /** Dentro de outra página que já tem título (ex.: guia de um lote). */
  semTitulo?: boolean;
}) {
  const { section } = props;
  const s = SECTIONS[section];
  const { rows, safraFiltro, farm, loading } = useApp();
  const [editing, setEditing] = useState<Rec | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const list = props.filtro ? rows(section).filter(props.filtro) : rows(section);
  // Com registros já lançados, o formulário começa recolhido para a tabela aparecer primeiro.
  // um rascunho de registro novo reabre o formulário; uma edição em andamento volta a ser editada
  const [aberto, setAberto] = useState<boolean | null>(() => (lerRascunho(chaveRascunho(farm.id, section, undefined, props.defaults)) ? true : null));
  useEffect(() => {
    if (loading || editing) return;
    const id = ler(chaveEdicao(farm.id, section));
    if (!id) return;
    const r = (rows(section) ?? []).find((x) => x.id === id) ?? null;
    if (r && lerRascunho(chaveRascunho(farm.id, section, id))) setEditing(r);
    else apagarRascunho(chaveEdicao(farm.id, section));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);
  const showForm = !!editing || (!props.semCadastro && (aberto ?? (!loading && list.length === 0)));

  useEffect(() => {
    if (editing) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [editing]);

  const safraTxt = hasSafra(section)
    ? safraFiltro === '*'
      ? 'todas as safras'
      : safraFiltro === '-'
        ? 'registros sem safra'
        : `safra ${safraFiltro}`
    : '';

  return (
    <>
      {!props.semTitulo && (
      <PageHeader
        title={s.title}
        desc={s.desc}
        sector={s.sector}
        actions={
          <>
            <button className="btn" onClick={() => printPage(`${s.title} — ${farm.nome}`)}>
              Exportar PDF
            </button>
          </>
        }
      />
      )}
      {!props.semTitulo && ABAS_FINANCEIRO.some(([k]) => k === section) && <AbasFinanceiro atual={section} />}
      <div className="print-only" style={{ marginBottom: 12 }}>
        <strong>{farm.nome}</strong> · {s.title} {safraTxt && `· ${safraTxt}`} · emitido em {new Date().toLocaleDateString('pt-BR')}
      </div>
      {props.before}
      <div ref={formRef}>
        {showForm ? (
          <Panel
            title={editing ? 'Editar registro' : 'Novo registro'}
            className="no-print"
            aside={
              !editing &&
              list.length > 0 && (
                <button className="btn texto" onClick={() => setAberto(false)}>
                  Fechar formulário
                </button>
              )
            }
          >
            <RecordForm
              section={section}
              editing={editing}
              onDone={() => {
                apagarRascunho(chaveEdicao(farm.id, section));
                setEditing(null);
              }}
              defaults={props.defaults}
            />
          </Panel>
        ) : props.semCadastro ? null : (
          <div className="no-print" style={{ marginBottom: 16 }}>
            <button className="btn primario" onClick={() => setAberto(true)}>
              Novo registro
            </button>
          </div>
        )}
      </div>
      {props.antesDaTabela}
      {!props.hideTable && (
        <Panel title="Registros" aside={safraTxt && <span className="muted small">Mostrando {safraTxt}</span>}>
          <RecordTable section={section} rows={list} onEdit={setEditing} editingId={editing?.id} onOpen={props.onOpen} />
        </Panel>
      )}
      <SectionExtras section={section} rows={list} />
    </>
  );
}

/** Financeiro, financiamentos e receitas passivas: abas do mesmo módulo. */
const ABAS_FINANCEIRO: [string, string][] = [
  ['financeiro', 'Lançamentos'],
  ['financiamentos', 'Financiamentos'],
  ['receitas', 'Receitas passivas'],
];
function AbasFinanceiro({ atual }: { atual: string }) {
  const navigate = useNavigate();
  const { rows } = useApp();
  return <Tabs label="Financeiro" value={atual} onChange={(k) => navigate('/m/' + k)} options={ABAS_FINANCEIRO.map(([k, l]) => [k, l, rows(k).length])} />;
}
