import { useMemo, useState } from 'react';
import { SECTIONS, REF_TARGET, indicadores, fmtDate, money, fmt, n, type Field, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Empty } from './ui.tsx';

const isMoney = (f: Field) => /R\$/.test(f.label);
const isNum = (f: Field) => ['number', 'positive', 'integer'].includes(f.type);

export function useFormat() {
  const { nameOf } = useApp();
  return (f: Field, r: Rec): string => {
    const v = r[f.name];
    if (v === undefined || v === '') return '';
    if (f.type === 'date') return fmtDate(v);
    if (REF_TARGET[f.type]) return nameOf(REF_TARGET[f.type]!, v);
    if (isMoney(f)) return money(n(v));
    if (isNum(f)) return fmt(n(v), 3);
    if (f.type === 'photo') return 'foto';
    return v;
  };
}

export function RecordTable(props: {
  section: string;
  rows: Rec[];
  onEdit?: (r: Rec) => void;
  editingId?: string;
  onOpen?: (r: Rec) => void;
}) {
  const { section, rows } = props;
  const s = SECTIONS[section];
  const { farm, db, reload, toast } = useApp();
  const format = useFormat();
  const [q, setQ] = useState('');
  const statusField = s.fields.find((f) => f.name === 'status' || f.name === 'situacao');
  const [status, setStatus] = useState('');
  const cols = (s.columns ?? s.fields.filter((f) => !f.computed && f.type !== 'textarea' && f.type !== 'photo').slice(0, 6).map((f) => f.name))
    .map((c) => s.fields.find((f) => f.name === c)!)
    .filter(Boolean);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows
      .filter((r) => !status || r[statusField!.name] === status)
      .filter((r) => !term || s.fields.some((f) => format(f, r).toLowerCase().includes(term)))
      .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? '') || (a[s.labelField] ?? '').localeCompare(b[s.labelField] ?? '', 'pt-BR', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, status, db]);

  const showInd = ['plantios', 'aplicacoes', 'custos', 'colheitas', 'graos', 'precos', 'rebanho', 'forragens', 'alimentacao', 'diesel', 'estoque'].includes(section);

  async function remove(r: Rec) {
    if (!confirm(`Excluir este registro de ${s.title.toLowerCase()}? Esta ação não pode ser desfeita.`)) return;
    try {
      await api.remove(farm.id, section, r.id!);
      await reload();
      toast('Registro excluído.');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível excluir.', 'erro');
    }
  }

  const moneyCols = section === 'rebanho' ? [] : cols.filter((c) => isMoney(c) || ['kg', 'litros', 'horas', 'mm'].includes(c.name));

  return (
    <>
      <div className="filtros no-print">
        <label className="filtro">
          <span className="sr-only">Buscar</span>
          <input type="search" placeholder={`Buscar em ${s.title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {statusField && (
          <label className="filtro">
            <span className="sr-only">{statusField.label}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todas as situações</option>
              {statusField.options!.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        )}
        <span className="muted small">
          {filtered.length} de {rows.length} registro(s)
        </span>
      </div>
      {filtered.length === 0 ? (
        <Empty title={rows.length ? 'Nenhum registro encontrado com esse filtro.' : 'Nenhum registro ainda.'}>
          {!rows.length && <span>Preencha o formulário acima para lançar o primeiro.</span>}
        </Empty>
      ) : (
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.name} className={isNum(c) ? 'n' : ''}>
                    {c.label.replace(/\s*\(.*\)$/, '')}
                  </th>
                ))}
                {showInd && <th>Indicadores</th>}
                <th className="acoes">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className={props.editingId === r.id ? 'editando' : ''}>
                  {cols.map((c, i) => (
                    <td key={c.name} className={isNum(c) ? 'n' : ''}>
                      {i === 0 && props.onOpen ? (
                        <button className="btn texto" style={{ padding: 0 }} onClick={() => props.onOpen!(r)}>
                          {format(c, r) || '—'}
                        </button>
                      ) : c.name === 'status' || c.name === 'situacao' ? (
                        <span className={'etiqueta ' + tone(r[c.name])}>{r[c.name]}</span>
                      ) : (
                        format(c, r)
                      )}
                    </td>
                  ))}
                  {showInd && (
                    <td>
                      {indicadores(section, r, db).map((x) => (
                        <span key={x} className="ind">
                          {x}
                        </span>
                      ))}
                    </td>
                  )}
                  <td className="acoes">
                    {props.onEdit && (
                      <button className="btn texto" onClick={() => props.onEdit!(r)}>
                        Editar
                      </button>
                    )}
                    <button className="btn texto" style={{ color: 'var(--alerta)' }} onClick={() => remove(r)}>
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            {moneyCols.length > 0 && filtered.length > 1 && (
              <tfoot>
                <tr>
                  {cols.map((c, i) => (
                    <td key={c.name} className={isNum(c) ? 'n' : ''}>
                      {i === 0 ? 'Total' : moneyCols.includes(c) ? (isMoney(c) ? money(sumCol(filtered, c.name)) : fmt(sumCol(filtered, c.name))) : ''}
                    </td>
                  ))}
                  {showInd && <td />}
                  <td className="acoes" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </>
  );
}

const sumCol = (rows: Rec[], k: string) => rows.reduce((a, r) => a + n(r[k]), 0);
export function tone(v?: string) {
  if (['Realizado', 'Concluída', 'Ativo', 'Entregue', 'Viva'].includes(v ?? '')) return 'ok';
  if (['Pendente', 'Contratado', 'Armazenado'].includes(v ?? '')) return 'grao';
  if (['Óbito', 'Natimorta'].includes(v ?? '')) return 'alerta';
  return '';
}
