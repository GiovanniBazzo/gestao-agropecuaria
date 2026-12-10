import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  SECTIONS,
  REF_TARGET,
  indicadores,
  normalizeRecord,
  validateRecord,
  today,
  money,
  n,
  type Field,
  type Rec,
} from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';

function blank(section: string, safra: string): Rec {
  const r: Rec = {};
  for (const f of SECTIONS[section].fields) {
    if (f.type === 'date' && f.required) r[f.name] = today();
    if (f.type === 'safra' && safra) r[f.name] = safra;
  }
  if (section === 'rebanho') {
    r.quantidade = '1';
    r.situacao = 'Ativo';
  }
  if (section === 'financeiro') r.status = 'Realizado';
  if (section === 'tarefas') r.status = 'Pendente';
  if (section === 'precos') r.tipo = 'Compra';
  return r;
}

/** Reduz a foto para no máximo 640px e converte para WebP (data URL). */
async function toWebp(file: File, max = 640): Promise<string> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.8);
}

export function RecordForm(props: { section: string; editing?: Rec | null; onDone: () => void; defaults?: Rec }) {
  const { section, editing } = props;
  const s = SECTIONS[section];
  const { farm, db, safraFiltro, reload, toast } = useApp();
  const safraPadrao = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
  const [rec, setRec] = useState<Rec>(() => editing ?? { ...blank(section, safraPadrao), ...props.defaults });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [geral, setGeral] = useState('');
  const first = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setRec(editing ?? { ...blank(section, safraPadrao), ...props.defaults });
    setErrors({});
    setGeral('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, section]);

  const set = (name: string, v: string) => {
    setRec((r) => ({ ...r, [name]: v }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: '' }));
  };

  const preview = useMemo(() => normalizeRecord(section, rec, db), [section, rec, db]);
  const calc = indicadores(section, preview, db);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local = validateRecord(section, rec.id ? { ...preview, id: rec.id } : preview, db, farm.safras);
    if (Object.keys(local).length) {
      setErrors(local);
      setGeral('Revise os campos destacados.');
      first.current?.querySelector<HTMLElement>('.campo.erro input, .campo.erro select')?.focus();
      return;
    }
    setBusy(true);
    setGeral('');
    try {
      const body = { ...rec, ...preview };
      if (rec.id) await api.update(farm.id, section, rec.id, body);
      else await api.create(farm.id, section, body);
      await reload();
      toast(rec.id ? 'Alterações salvas.' : 'Registro salvo.');
      if (rec.id) props.onDone();
      else {
        // mantém data/safra/talhão para lançamentos em sequência
        const keep: Rec = blank(section, safraPadrao);
        for (const k of ['data', 'safra', 'talhao', 'cultura', 'animal', 'maquina']) if (rec[k] && s.fields.some((f) => f.name === k)) keep[k] = rec[k];
        setRec({ ...keep, ...props.defaults });
        props.onDone();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields ?? {});
        setGeral(err.message);
      } else setGeral('Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }

  const visible = s.fields.filter((f) => !f.computed && (!f.showIf || f.showIf(rec)));

  return (
    <form ref={first} onSubmit={submit} noValidate>
      {section === 'custos' && <PrecoPicker onPick={(p) => setRec((r) => ({ ...r, ...p }))} />}
      <div className="campos">
        {visible.map((f) => (
          <FieldInput key={f.name} field={f} value={rec[f.name] ?? ''} error={errors[f.name]} onChange={(v) => set(f.name, v)} />
        ))}
      </div>
      {calc.length > 0 && (
        <div className="form-calculos" aria-live="polite">
          {calc.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}
      <div className="form-acoes">
        <button className="btn primario" disabled={busy}>
          {busy ? 'Salvando…' : rec.id ? 'Salvar alterações' : 'Salvar registro'}
        </button>
        {rec.id && (
          <button type="button" className="btn" onClick={props.onDone}>
            Cancelar edição
          </button>
        )}
        {geral && (
          <span className="form-erro" role="alert">
            {geral}
          </span>
        )}
      </div>
    </form>
  );
}

function FieldInput(props: { field: Field; value: string; error?: string; onChange: (v: string) => void }) {
  const { field: f, value, error, onChange } = props;
  const { db, farm, nameOf } = useApp();
  const id = 'f-' + f.name;
  let input;
  switch (f.type) {
    case 'select':
      input = (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Selecione</option>
          {f.options!.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
      break;
    case 'safra':
      input = (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{f.required ? 'Selecione' : 'Sem safra'}</option>
          {farm.safras.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
      break;
    case 'area':
    case 'animal':
    case 'machine': {
      const target = REF_TARGET[f.type]!;
      let opts = db[target] ?? [];
      if (f.type === 'animal') opts = opts.filter((a) => a.situacao === 'Ativo' || a.id === value);
      input = (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Selecione</option>
          {opts
            .map((o) => [o.id!, nameOf(target, o.id) + (f.type === 'area' ? ` (${o.area} ha)` : o.lote ? ` · ${o.lote}` : '')])
            .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR', { numeric: true }))
            .map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
        </select>
      );
      break;
    }
    case 'textarea':
      input = <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} />;
      break;
    case 'date':
      input = <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} />;
      break;
    case 'number':
    case 'positive':
    case 'integer':
    case 'year':
      input = (
        <input
          id={id}
          type="number"
          inputMode={f.type === 'integer' || f.type === 'year' ? 'numeric' : 'decimal'}
          step={f.type === 'integer' || f.type === 'year' ? 1 : 'any'}
          min={0}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case 'photo':
      return (
        <div className="campo largo">
          <span>{f.label}</span>
          {value && <img src={value} alt="" style={{ maxWidth: 160, borderRadius: 6, border: '1px solid var(--linha)' }} />}
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) onChange(await toWebp(file));
              }}
            />
            {value && (
              <button type="button" className="btn texto" onClick={() => onChange('')}>
                Remover foto
              </button>
            )}
          </div>
        </div>
      );
    default:
      input = <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className={'campo' + (error ? ' erro' : '') + (f.type === 'textarea' ? ' largo' : '')}>
      <span>
        <label htmlFor={id}>{f.label}</label>
        {f.required && (
          <span className="obrig" aria-hidden>
            *
          </span>
        )}
      </span>
      {input}
      {error ? <small className="msg">{error}</small> : f.hint ? <small className="dica">{f.hint}</small> : null}
    </div>
  );
}

/** Custos: buscar preço unitário em Preços e cotações. */
function PrecoPicker(props: { onPick: (p: Rec) => void }) {
  const { db } = useApp();
  const precos = (db.precos ?? []).filter((p) => n(p.quantidade) > 0).sort((a, b) => b.data.localeCompare(a.data));
  if (!precos.length) return null;
  return (
    <label className="campo" style={{ marginBottom: 12, maxWidth: 520 }}>
      <span>Usar preço cadastrado (opcional)</span>
      <select
        value=""
        onChange={(e) => {
          const p = precos.find((x) => x.id === e.target.value);
          if (p)
            props.onPick({
              produto: p.produto,
              categoria: p.categoria,
              unidade: p.unidade,
              preco: String(Math.round((n(p.valor) / n(p.quantidade)) * 10000) / 10000),
            });
        }}
      >
        <option value="">Escolha um preço</option>
        {precos.map((p) => (
          <option key={p.id} value={p.id}>
            {p.produto} · {money(n(p.valor) / n(p.quantidade))}/{p.unidade} · {p.tipo ?? ''} {p.data}
          </option>
        ))}
      </select>
    </label>
  );
}
