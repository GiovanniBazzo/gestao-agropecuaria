// Coleta de solo com várias profundidades: dados comuns uma vez (data, safra, talhão, laboratório, recomendação)
// e os resultados químicos de cada camada lado a lado, com a cor da classe enquanto se digita.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { SECTIONS, solo, today, fmtDate, n, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { PageHeader, Panel } from '../components/ui.tsx';
import { FieldInput } from '../components/RecordForm.tsx';
import { SoloTabelasMulti, TABELAS_SOLO, secoesSoloMulti } from '../components/SoloTabelas.tsx';
import { RecomendacaoSolo, secoesRecomendacao } from '../components/RecomendacaoSolo.tsx';
import { baixar, gerarXlsx, imprimirRelatorio } from '../exportar.ts';

const CAMPOS_COMUNS = ['data', 'safra', 'talhao', 'amostra', 'laboratorio', 'sistema', 'culturaRec', 'expectativa', 'cultivo', 'anterior', 'msAnterior', 'estrategia', 'muitoAlto', 'prnt', 'formulacao', 'situacao', 'responsavel', 'registro', 'parecer'];
interface Camada {
  id?: string;
  profundidade: string;
  valores: Rec;
}
const PARAMS = TABELAS_SOLO.flatMap((t) => t.linhas.filter(([c]) => solo.PARAMETROS_QUIMICOS.includes(c)));

export function ColetaSolo() {
  const { chave = '' } = useParams();
  const [params] = useSearchParams();
  const { db, farm, safraFiltro, reload, toast, nameOf } = useApp();
  const nav = useNavigate();
  const nova = chave === 'nova' || !chave;
  const existentes = useMemo(() => (nova ? [] : solo.ordenarProfundidades((db.analisesSolo ?? []).filter((x) => solo.chaveColeta(x) === decodeURIComponent(chave)))), [db.analisesSolo, chave, nova]);
  const rascunhoKey = `agro:coleta:${farm.id}:${chave || 'nova'}`;
  const inicial = () => {
    try {
      const r = JSON.parse(localStorage.getItem(rascunhoKey) ?? 'null');
      if (r) return r as { comum: Rec; camadas: Camada[] };
    } catch {
      /* rascunho inválido */
    }
    if (existentes.length) {
      const comum: Rec = Object.fromEntries(CAMPOS_COMUNS.map((k) => [k, existentes[0][k] ?? '']));
      return { comum, camadas: existentes.map((e) => ({ id: e.id, profundidade: e.profundidade, valores: Object.fromEntries(solo.PARAMETROS_QUIMICOS.map((k) => [k, e[k] ?? ''])) })) };
    }
    const safra = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
    return { comum: { data: today(), safra, talhao: params.get('talhao') ?? '', situacao: 'Em revisão' } as Rec, camadas: [{ profundidade: '0–10 cm', valores: {} }, { profundidade: '10–20 cm', valores: {} }] };
  };
  const [estado, setEstado] = useState(inicial);
  const [busy, setBusy] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [nova0, setNova0] = useState('20–40 cm');
  useEffect(() => {
    if (!nova && existentes.length && !localStorage.getItem(rascunhoKey)) setEstado(inicial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existentes.length]);
  // rascunho automático
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(rascunhoKey, JSON.stringify(estado)), 300);
    return () => clearTimeout(t);
  }, [estado, rascunhoKey]);

  const { comum, camadas } = estado;
  const registros = camadas.map((c): Rec => ({ ...comum, ...c.valores, profundidade: c.profundidade, ...(c.id ? { id: c.id } : {}) }));
  const its = registros.map((r) => solo.interpretar(r));
  const setComum = (k: string, v: string) => setEstado((s) => ({ ...s, comum: { ...s.comum, [k]: v } }));
  const setValor = (i: number, k: string, v: string) => setEstado((s) => ({ ...s, camadas: s.camadas.map((c, j) => (j === i ? { ...c, valores: { ...c.valores, [k]: v } } : c)) }));
  const usadas = new Set(camadas.map((c) => c.profundidade));

  async function salvar() {
    setBusy(true);
    setErros({});
    try {
      const coleta = existentes[0]?.coleta || crypto.randomUUID();
      const lista = registros.map((r) => ({ ...r, coleta }));
      await api.saveMany(farm.id, 'analisesSolo', lista);
      const removidas = existentes.filter((e) => !camadas.some((c) => c.id === e.id)).map((e) => e.id!);
      if (removidas.length) await api.removeMany(farm.id, 'analisesSolo', removidas);
      localStorage.removeItem(rascunhoKey);
      await reload();
      toast('Coleta salva com todas as profundidades.');
      nav(`/fertilidade/coleta/${encodeURIComponent(coleta)}`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        const porCamada = e.fields as unknown as Record<string, Record<string, string>>;
        const m: Record<string, string> = {};
        for (const [i, f] of Object.entries(porCamada)) for (const [k, msg] of Object.entries(f)) m[CAMPOS_COMUNS.includes(k) ? k : `${i}:${k}`] = msg;
        setErros(m);
        toast('Revise os campos destacados.', 'erro');
      } else toast(e instanceof ApiError ? e.message : 'Não foi possível salvar.', 'erro');
    } finally {
      setBusy(false);
    }
  }
  const campos = SECTIONS.analisesSolo.fields.filter((f) => CAMPOS_COMUNS.includes(f.name));
  const titulo = nova ? 'Nova coleta de solo' : `Coleta ${comum.amostra || ''} · ${fmtDate(comum.data)}`;
  const exportar = () => [
    { titulo: 'Coleta', colunas: [{ titulo: 'Campo' }, { titulo: 'Valor' }], linhas: [['Propriedade', farm.nome], ['Talhão', nameOf('areas', comum.talhao)], ['Safra', comum.safra], ['Data da coleta', fmtDate(comum.data)], ['Amostra', comum.amostra], ['Laboratório', comum.laboratorio], ['Profundidades', camadas.map((c) => c.profundidade).join(', ')], ['Situação técnica', comum.situacao]] as [string, string][] },
    ...secoesSoloMulti(registros),
    ...(() => {
      const ref = solo.amostraReferencia(registros);
      return ref ? secoesRecomendacao({ ...ref.rec, formulacao: registros[0]?.formulacao ?? ref.rec.formulacao }, ref.camada1020, ref.descricao, 'Recomendação', { db, area: n((db.areas ?? []).find((a) => a.id === ref.rec.talhao)?.area) }) : [];
    })(),
  ];

  return (
    <>
      <PageHeader
        title={titulo}
        desc="Os dados comuns são informados uma vez; os resultados de cada profundidade ficam lado a lado. O rascunho é guardado enquanto você preenche."
        sector="agricultura"
        actions={
          <>
            {!nova && (
              <>
                <button className="btn" onClick={() => imprimirRelatorio(`Coleta de solo ${comum.amostra} — ${nameOf('areas', comum.talhao)} — ${farm.nome}`, `Manual RS/SC 2016 · módulo Beta · ${fmtDate(comum.data)}`, exportar()) || toast('Libere as janelas pop-up para gerar o PDF.', 'erro')}>
                  Exportar PDF
                </button>
                <button className="btn" onClick={() => baixar(gerarXlsx(exportar()), `coleta-solo-${comum.amostra || 'amostra'}.xlsx`)}>
                  Exportar Excel
                </button>
              </>
            )}
            <Link className="btn" to="/fertilidade">
              Voltar
            </Link>
          </>
        }
      />
      <Panel title="Dados da coleta">
        <div className="campos form-analisesSolo">
          {campos.map((f) => (
            <FieldInput key={f.name} field={f} value={comum[f.name] ?? ''} error={erros[f.name]} onChange={(v) => setComum(f.name, v)} ctx={{ rec: { ...comum, id: '' }, plano: null }} />
          ))}
        </div>
      </Panel>
      <Panel
        title="Resultados por profundidade"
        aside={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select aria-label="Profundidade a adicionar" value={nova0} onChange={(e) => setNova0(e.target.value)}>
              {solo.PROFUNDIDADES.filter((p) => !usadas.has(p) || p === 'Outra').map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const p = nova0 === 'Outra' ? (prompt('Profundidade (ex.: 40–60 cm)') ?? '').trim() : nova0;
                if (p && !usadas.has(p)) setEstado((s) => ({ ...s, camadas: [...s.camadas, { profundidade: p, valores: {} }] }));
              }}
            >
              Adicionar profundidade
            </button>
          </div>
        }
      >
        <div className="tabela-wrap">
          <table className="tabela-solo coleta-grade">
            <thead>
              <tr>
                <th>Parâmetro</th>
                {camadas.map((c, i) => (
                  <th key={i} className="c">
                    {c.profundidade}
                    {camadas.length > 1 && (
                      <button type="button" className="btn texto" aria-label={`Remover ${c.profundidade}`} onClick={() => setEstado((s) => ({ ...s, camadas: s.camadas.filter((_, j) => j !== i) }))}>
                        ×
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PARAMS.map(([campo, nome, un]) => (
                <tr key={campo}>
                  <td>
                    {nome} {un && <span className="muted small">({un})</span>}
                  </td>
                  {camadas.map((c, i) => {
                    const x = its[i][campo];
                    const nv = x?.classe ? solo.NIVEL[x.classe] : 0;
                    const erro = erros[`${i}:${campo}`];
                    return (
                      <td key={i} className={'c' + (nv ? ` campo-nivel nivel-${nv}` : '') + (erro ? ' com-erro' : '')}>
                        <input type="text" inputMode="decimal" autoComplete="off" aria-label={`${nome} ${c.profundidade}`} value={c.valores[campo] ?? ''} onChange={(e) => setValor(i, campo, e.target.value.replace(',', '.').replace(/[^\d.]/g, ''))} title={erro} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="form-acoes" style={{ marginTop: 12 }}>
          <button className="btn primario" disabled={busy || !comum.talhao} onClick={salvar}>
            {busy ? 'Salvando…' : 'Salvar coleta'}
          </button>
          <button
            type="button"
            className="btn texto"
            onClick={() => {
              localStorage.removeItem(rascunhoKey);
              setEstado(inicial());
            }}
          >
            Descartar alterações
          </button>
          {Object.values(erros).length > 0 && <span className="form-erro">{[...new Set(Object.values(erros))].join(' ')}</span>}
        </div>
      </Panel>
      <Panel title="Interpretação (Manual RS/SC 2016)">
        <SoloTabelasMulti camadas={registros} />
      </Panel>
      {comum.talhao && (
        <Panel title="Recomendação de calagem e adubação">
          <RecomendacaoSolo r={{ ...registros[0], id: registros[0]?.id ?? '' }} camadas={registros} />
        </Panel>
      )}
    </>
  );
}
