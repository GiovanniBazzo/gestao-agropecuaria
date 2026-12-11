import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  SECTIONS,
  REF_TARGET,
  CULTURAS,
  UNIDADES_COMPRA,
  MICRONUTRIENTES,
  indicadores,
  normalizeRecord,
  validateRecord,
  itensCompra,
  linhasCompra,
  microsDe,
  today,
  money,
  n,
  type Field,
  type ItemCompra,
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
  if (section === 'aplicacoes') r.abrangencia = 'Área total';
  return r;
}

/**
 * Padroniza a foto: recorta no centro na proporção pedida e redimensiona para o tamanho exato,
 * assim todas as fotos (ex.: das máquinas) ficam iguais, independente do celular que tirou.
 */
async function padronizarFoto(file: File, largura: number, altura: number): Promise<string> {
  const img = await createImageBitmap(file);
  const escala = Math.max(largura / img.width, altura / img.height);
  const w = largura / escala;
  const h = altura / escala;
  const c = document.createElement('canvas');
  c.width = largura;
  c.height = altura;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, altura);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, largura, altura);
  return c.toDataURL('image/webp', 0.82);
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

  const areaDe = (id?: string) => (db.areas ?? []).find((a) => a.id === id)?.area ?? '';
  const set = (name: string, v: string) => {
    setRec((r) => {
      const next = { ...r, [name]: v };
      // plantio: ao escolher o talhão, a área semeada vem preenchida (se não foi alterada à mão)
      if (section === 'plantios' && name === 'talhao' && (!r.area || r.area === areaDe(r.talhao))) next.area = areaDe(v);
      return next;
    });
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
        for (const k of ['data', 'safra', 'talhao', 'cultura', 'animal', 'maquina', 'categoria', 'fornecedor']) if (rec[k] && s.fields.some((f) => f.name === k)) keep[k] = rec[k];
        if (section === 'plantios' && keep.talhao) keep.area = areaDe(keep.talhao);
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

  // condições olham também os campos calculados (ex.: preço encontrado em Compra X Preço)
  const visible = s.fields.filter((f) => !f.computed && (!f.showIf || f.showIf({ ...rec, ...preview })));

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
    case 'cultura': {
      const daPropriedade = Array.isArray(farm.propriedade?.culturas)
        ? (farm.propriedade.culturas as { cultura?: string }[]).map((c) => c.cultura?.trim() ?? '')
        : [];
      const opcoes = [...new Set([...CULTURAS, ...daPropriedade, value].filter(Boolean))];
      input = (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Selecione</option>
          {opcoes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
      break;
    }
    case 'itens':
      return <ItensEditor field={f} value={value} error={error} onChange={onChange} />;
    case 'micros':
      return <MicrosEditor field={f} value={value} error={error} onChange={onChange} />;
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
          {f.foto && <small className="dica">A foto é recortada e ajustada para {f.foto.largura}×{f.foto.altura} px, no mesmo padrão das outras.</small>}
          {value && <img src={value} alt="" className={f.foto ? 'foto-padrao' : ''} style={f.foto ? undefined : { maxWidth: 160, borderRadius: 6, border: '1px solid var(--linha)' }} />}
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) onChange(f.foto ? await padronizarFoto(file, f.foto.largura, f.foto.altura) : await toWebp(file));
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
      input = (
        <>
          <input id={id} type="text" value={value} list={f.sugestoes ? id + '-sug' : undefined} onChange={(e) => onChange(e.target.value)} />
          {f.sugestoes === 'insumos' && (
            <datalist id={id + '-sug'}>
              {[...new Set(linhasCompra(db).map((l) => l.produto.trim()).filter(Boolean))].map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          )}
        </>
      );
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

/** Custos: buscar preço unitário em Compra X Preço. */
function PrecoPicker(props: { onPick: (p: Rec) => void }) {
  const { db } = useApp();
  const linhas = linhasCompra(db)
    .filter((l) => n(l.quantidade) > 0 && n(l.preco) > 0)
    .sort((a, b) => b.data.localeCompare(a.data));
  if (!linhas.length) return null;
  return (
    <label className="campo" style={{ marginBottom: 12, maxWidth: 520 }}>
      <span>Usar preço de Compra X Preço (opcional)</span>
      <select
        value=""
        onChange={(e) => {
          const l = linhas[Number(e.target.value)];
          if (l)
            props.onPick({
              produto: l.produto,
              categoria: l.categoria,
              unidade: l.unidade,
              preco: String(Math.round(n(l.preco) * 10000) / 10000),
              ...(l.cultura ? { cultura: l.cultura } : {}),
            });
        }}
      >
        <option value="">Escolha um produto</option>
        {linhas.map((l, i) => (
          <option key={i} value={i}>
            {l.produto} · {money(n(l.preco))}/{l.unidade} · {l.tipo} {l.data}
          </option>
        ))}
      </select>
    </label>
  );
}

const ITEM_VAZIO: ItemCompra = { produto: '', quantidade: '', unidade: '', preco: '', total: '' };

/** Vários produtos numa compra: quantidade, unidade, preço unitário e total de cada um. */
function ItensEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void }) {
  const { db } = useApp();
  const itens = props.value ? itensCompra({ itens: props.value }) : [];
  const lista = itens.length ? itens : [ITEM_VAZIO];
  const salvar = (xs: ItemCompra[]) => props.onChange(JSON.stringify(xs));
  const mudar = (i: number, k: keyof ItemCompra, v: string) => salvar(lista.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const total = (x: ItemCompra) => n(x.quantidade) * n(x.preco);
  const produtos = [...new Set(linhasCompra(db).map((l) => l.produto.trim()).filter(Boolean))];
  return (
    <div className={'campo largo' + (props.error ? ' erro' : '')}>
      <span>
        {props.field.label}
        <span className="obrig" aria-hidden>
          *
        </span>
      </span>
      <div className="itens-compra">
        <div className="item-compra cabecalho" aria-hidden>
          <span>Produto</span>
          <span>Quantidade</span>
          <span>Unidade</span>
          <span>Preço unitário (R$)</span>
          <span>Total</span>
          <span />
        </div>
        {lista.map((x, i) => (
          <div className="item-compra" key={i}>
            <input aria-label={`Produto ${i + 1}`} placeholder="Produto" list="itens-produtos" value={x.produto} onChange={(e) => mudar(i, 'produto', e.target.value)} />
            <input aria-label={`Quantidade do produto ${i + 1}`} placeholder="Quantidade" type="number" inputMode="decimal" min={0} step="any" value={x.quantidade} onChange={(e) => mudar(i, 'quantidade', e.target.value)} />
            <select aria-label={`Unidade do produto ${i + 1}`} value={x.unidade} onChange={(e) => mudar(i, 'unidade', e.target.value)}>
              <option value="">Unidade</option>
              {UNIDADES_COMPRA.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
            <input aria-label={`Preço unitário do produto ${i + 1}`} placeholder="Preço unitário" type="number" inputMode="decimal" min={0} step="any" value={x.preco} onChange={(e) => mudar(i, 'preco', e.target.value)} />
            <output className="num" aria-label={`Total do produto ${i + 1}`}>
              {money(total(x))}
            </output>
            <button type="button" className="btn texto" disabled={lista.length === 1} onClick={() => salvar(lista.filter((_, j) => j !== i))}>
              Remover
            </button>
          </div>
        ))}
        <datalist id="itens-produtos">
          {produtos.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <div className="itens-rodape">
          <button type="button" className="btn" onClick={() => salvar([...lista, ITEM_VAZIO])}>
            Adicionar produto
          </button>
          <strong className="num">
            Total da compra: {money(lista.reduce((a, x) => a + total(x), 0))} · {lista.length} {lista.length === 1 ? 'produto' : 'produtos'}
          </strong>
        </div>
      </div>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

/** Micronutrientes presentes no fertilizante e a % de cada um. */
function MicrosEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void }) {
  const atuais = microsDe({ micros: props.value });
  const pct = (nome: string) => atuais.find((m) => m.nome === nome)?.pct;
  const salvar = (xs: { nome: string; pct: string }[]) =>
    props.onChange(xs.length ? JSON.stringify(MICRONUTRIENTES.flatMap((m) => xs.filter((x) => x.nome === m))) : '');
  return (
    <fieldset className={'campo largo micros' + (props.error ? ' erro' : '')}>
      <legend>{props.field.label}</legend>
      <div className="micros-lista">
        {MICRONUTRIENTES.map((m) => {
          const marcado = pct(m) !== undefined;
          return (
            <div key={m} className={'micro' + (marcado ? ' ativo' : '')}>
              <label>
                <input
                  type="checkbox"
                  checked={marcado}
                  onChange={(e) => salvar(e.target.checked ? [...atuais, { nome: m, pct: '' }] : atuais.filter((x) => x.nome !== m))}
                />
                {m}
              </label>
              {marcado && (
                <input
                  aria-label={`% de ${m}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="any"
                  placeholder="%"
                  value={pct(m) ?? ''}
                  onChange={(e) => salvar(atuais.map((x) => (x.nome === m ? { ...x, pct: e.target.value } : x)))}
                />
              )}
            </div>
          );
        })}
      </div>
      {props.error ? <small className="msg">{props.error}</small> : <small className="dica">Marque os presentes e informe a % de cada um.</small>}
    </fieldset>
  );
}

