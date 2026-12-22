import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  SECTIONS,
  REF_TARGET,
  CULTURAS,
  MICRONUTRIENTES,
  unidadesDaCategoria,
  categoriaCompra,
  sementesPorEmbalagemPadrao,
  kgPorEmbalagemPadrao,
  sementesDoItem,
  custoMilSementes,
  baseInsumo,
  textoComposicao,
  planejarPlantio,
  plantioNovo,
  produtosAplicacao,
  fmt,
  unidadeExtenso,
  qtdExtenso,
  culturasUnicas,
  talhaoNaSafra,
  estoqueInsumos,
  textoSaldo,
  CATEGORIAS_FINANCEIRO,
  CLASSIFICACOES_PRODUTO,
  UNIDADES_CONCENTRACAO,
  ehBiologico,
  ENTRADAS_APLICACAO,
  listaJSON,
  solo,
  nomesLotes,
  estoqueAlimentos,
  origemTravada,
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
  type PlanoPlantio,
  type Rec,
  SECOES_TIPO_SAFRA,
  OCORRENCIAS_COMUNS,
  talhoesAplicacao,
  fmtDate,
  ESTADIOS,
  tipoDoRegistro,
  cicloFinalizado,
  cultivaresDaCultura,
  TIPOS_FERTILIZANTE,
  cultivarOpcional,
  funcoesAdjuvante,
} from '@agro/shared';
import { FuncoesAdjuvante } from './FuncoesAdjuvante.tsx';
import { ProdutosAplicacaoEditor } from './ProdutosAplicacao.tsx';
import { InsumosPlanoEditor, MixPlanoEditor } from './Planejamento.tsx';
import { MaquinasEditor, PlanoTanquesPainel } from './Operacoes.tsx';
import { TalhoesAplicacaoEditor } from './TalhoesAplicacao.tsx';
import { ParcelasEditor, AntecipacoesEditor } from './Parcelas.tsx';
import { ParcelasArrendamentoEditor, TalhoesArrendamentoEditor } from './Arrendamento.tsx';
import { SoloTabelas } from './SoloTabelas.tsx';
import { ComposicaoFertilizante } from './ComposicaoFertilizante.tsx';
import { RecomendacaoSolo, formulacoesDoEstoque } from './RecomendacaoSolo.tsx';
import { Combo, type OpcaoCombo } from './Combo.tsx';
import { InoculantesEditor, CultivaresEditor, FertilizantesEditor, TratamentosEditor, ResumoPlantio } from './PlantioEditors.tsx';
import { api, ApiError } from '../api.ts';
import { chaveRascunho, chaveEdicao, lerRascunho, gravarRascunho, apagarRascunho, gravar } from '../rascunho.ts';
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
/** Pontos pluviométricos: os já usados, os cadastrados na propriedade e a localidade da fazenda. */
export function pontosPluviometricos(db: Record<string, Rec[]>, propriedade: Record<string, unknown>) {
  const xs = [String(propriedade?.municipio ?? '').trim(), ...((db.clima ?? []).map((r) => r.local?.trim() ?? ''))];
  return [...new Set(xs.filter(Boolean))];
}

/** Plantio antigo aberto para edição: a cultivar digitada vira a primeira linha de cultivares. */
function paraEdicao(section: string, r: Rec): Rec {
  if (section === 'aplicacoes') {
    const ps = produtosAplicacao(r);
    // registros antigos: talhão único vira a lista de talhões
    const ts = !r.talhoes && r.talhao ? JSON.stringify([{ talhao: r.talhao, abrangencia: r.abrangencia || 'Área total', area: r.area ?? '' }]) : r.talhoes;
    return { ...r, ...(ps.length && !r.produtos ? { produtos: JSON.stringify(ps) } : {}), ...(ts ? { talhoes: ts } : {}) };
  }
  if (section !== 'plantios' || plantioNovo(r) || !r.cultivar) return r;
  return { ...r, cultivares: JSON.stringify([{ cultivar: r.cultivar, sementesMetro: r.sementesMetro ?? '', pms: r.pms ?? '', area: '' }]) };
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
  const { farm, db, safraFiltro, reload, toast, ciclos } = useApp();
  const safraPadrao = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
  // rascunho automático: o que foi digitado volta ao trocar de aba, atualizar ou fechar a página
  const chave = chaveRascunho(farm.id, section, editing?.id, editing ? undefined : props.defaults);
  const limpo = () => {
    if (editing) return paraEdicao(section, editing);
    const r = { ...blank(section, safraPadrao), ...props.defaults };
    // chuva: o ponto vem com o último usado ou com a localidade da fazenda
    if (section === 'clima' && !r.local) {
      const ultimo = [...(db.clima ?? [])].sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))[0]?.local;
      r.local = ultimo || String(farm.propriedade?.municipio ?? '').trim() || farm.nome;
    }
    return r;
  };
  const base = useRef<Rec>(limpo());
  const [rec, setRec] = useState<Rec>(() => lerRascunho(chave)?.rec ?? base.current);
  const [restaurado, setRestaurado] = useState(() => !!lerRascunho(chave));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [geral, setGeral] = useState('');
  const first = useRef<HTMLFormElement>(null);

  useEffect(() => {
    base.current = limpo();
    const r = lerRascunho(chave);
    setRec(r?.rec ?? base.current);
    setRestaurado(!!r);
    setErrors({});
    setGeral('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, section]);

  const alterado = JSON.stringify(rec) !== JSON.stringify(base.current);
  useEffect(() => {
    const t = setTimeout(() => {
      if (alterado) {
        gravarRascunho(chave, rec);
        if (editing?.id) gravar(chaveEdicao(farm.id, section), editing.id);
      } else apagarRascunho(chave);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec, chave]);
  const esquecerRascunho = () => {
    apagarRascunho(chave);
    if (editing?.id) apagarRascunho(chaveEdicao(farm.id, section));
    setRestaurado(false);
  };
  const descartar = () => {
    esquecerRascunho();
    setRec(base.current);
    setErrors({});
    setGeral('');
    if (editing) props.onDone();
  };

  const areaDe = (id?: string) => (db.areas ?? []).find((a) => a.id === id)?.area ?? '';
  const set = (name: string, v: string) => {
    setRec((r) => {
      const next = { ...r, [name]: v };
      // plantio: ao escolher o talhão, a área semeada vem preenchida (se não foi alterada à mão)
      if ((section === 'plantios' || section === 'planejamentos') && name === 'talhao' && (!r.area || r.area === areaDe(r.talhao))) next.area = areaDe(v);
      // planejamento: trocar a cultura limpa a cultivar escolhida (ela era da cultura anterior)
      if (section === 'planejamentos' && name === 'cultura' && v !== r.cultura) next.cultivar = '';
      // compra de sementes: ao trocar a cultura, a saca padrão acompanha (soja 125 mil, milho 60 mil), se não foi alterada à mão
      if (section === 'precos' && name === 'cultura' && r.itens) {
        const xs = itensCompra({ itens: r.itens }).map((x) =>
          x.unidade === 'sc' && (!x.sementesEmb || n(x.sementesEmb) === sementesPorEmbalagemPadrao('sc', x.pms, r.cultura)) ? { ...x, sementesEmb: String(sementesPorEmbalagemPadrao('sc', x.pms, v)) } : x,
        );
        next.itens = JSON.stringify(xs);
      }
      return next;
    });
    if (errors[name]) setErrors((e) => ({ ...e, [name]: '' }));
  };

  const preview = useMemo(() => normalizeRecord(section, rec, db), [section, rec, db]);
  const plano = useMemo(() => (section === 'plantios' ? planejarPlantio(preview, db) : null), [section, preview, db]);
  const calc = section === 'plantios' ? [] : indicadores(section, preview, db);

  // ciclo de safra finalizado: os lançamentos ficam preservados até o ciclo ser reaberto
  const cicloFechado = (r?: Rec | null) => {
    if (!r || !SECOES_TIPO_SAFRA.includes(section) || !r.safra) return '';
    const t = tipoDoRegistro(section, r, db);
    return t && cicloFinalizado(ciclos, r.safra, t) ? `${t} ${r.safra}` : '';
  };
  const fechado = cicloFechado(editing) || cicloFechado({ ...rec, ...preview });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (fechado) {
      setGeral(`O ciclo ${fechado} está finalizado. Reabra-o em Safras e histórico para lançar ou alterar registros.`);
      return;
    }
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
      esquecerRascunho();
      await reload();
      toast(rec.id ? 'Alterações salvas.' : 'Registro salvo.');
      if (rec.id) props.onDone();
      else {
        // mantém data/safra/talhão para lançamentos em sequência
        const keep: Rec = blank(section, safraPadrao);
        for (const k of ['data', 'safra', 'talhao', 'cultura', 'animal', 'maquina', 'categoria', 'fornecedor']) if (rec[k] && s.fields.some((f) => f.name === k)) keep[k] = rec[k];
        if (section === 'plantios' && keep.talhao) keep.area = areaDe(keep.talhao);
        base.current = { ...keep, ...props.defaults };
        setRec(base.current);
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
  // etapas do formulário (ex.: plantio: Identificação, Sementes, Fertilização)
  const etapas: { titulo: string; campos: Field[] }[] = [];
  for (const f of visible) {
    if (!etapas.length || (f.grupo && f.grupo !== etapas[etapas.length - 1].titulo)) etapas.push({ titulo: f.grupo ?? '', campos: [] });
    etapas[etapas.length - 1].campos.push(f);
  }
  const ctx = { rec: { ...rec, ...preview, id: rec.id ?? '' }, plano, section };
  // análise de solo: a célula de cada parâmetro ganha a cor da classe enquanto é preenchida
  const niveis: Record<string, number> = {};
  if (section === 'analisesSolo') for (const [k, x] of Object.entries(solo.interpretar(preview))) if (x.classe) niveis[k] = solo.NIVEL[x.classe];

  return (
    <form ref={first} onSubmit={submit} noValidate className={'form-' + section}>
      {restaurado && alterado && (
        <p className="aviso-rascunho" role="status">
          Rascunho restaurado: os dados que você tinha preenchido voltaram. Nada foi salvo ainda.
        </p>
      )}
      {section === 'financeiro' && origemTravada(rec.origem) && (
        <p className="aviso-rascunho" role="status">
          Lançamento automático ({rec.descricao}, {money(n(rec.valor))}). Valor e categoria vêm do registro de origem; aqui você marca o pagamento ou recebimento.
        </p>
      )}
      {section === 'custos' && <PrecoPicker onPick={(p) => setRec((r) => ({ ...r, ...p }))} />}
      {etapas.map((et, i) => {
        const campos = (
          <div className="campos">
            {et.campos.map((f) => (
              <FieldInput key={f.name} field={f} value={rec[f.name] ?? ''} error={errors[f.name]} onChange={(v) => set(f.name, v)} ctx={ctx} nivel={niveis[f.name]} />
            ))}
          </div>
        );
        return et.titulo ? (
          <section className="form-etapa" key={et.titulo}>
            <h3>
              <span className="etapa-num">{i + 1}</span>
              {et.titulo}
            </h3>
            {campos}
          </section>
        ) : (
          <div key={i}>{campos}</div>
        );
      })}
      {section === 'aplicacoes' && <PlanoTanquesPainel r={preview} />}
      {section === 'colheitas' && rec.salvarSementes === 'Sim' && (
        <p className="aviso-rascunho">
          Sementes salvas: uso exclusivo na própria propriedade, para semear na safra seguinte, em quantidade compatível com a área a semear. Não podem ser vendidas nem cedidas.
          Em cultivar protegida, respeite a Lei de Proteção de Cultivares e faça a declaração de reserva exigida pelo MAPA. Elas entram no estoque da safra de destino como
          “Semente salva — produção própria” e contam na produtividade, não como produção vendida.
        </p>
      )}
      {section === 'analisesSolo' && (
        <section className="form-etapa">
          <h3>Interpretação (Manual RS/SC 2016)</h3>
          <SoloTabelas rec={preview} compacto />
        </section>
      )}
      {section === 'analisesSolo' && (
        <section className="form-etapa">
          <h3>Recomendação de calagem e adubação</h3>
          <RecomendacaoSolo r={{ ...preview, id: rec.id ?? '' }} />
        </section>
      )}
      {plano && (
        <section className="form-etapa">
          <h3>
            <span className="etapa-num">{etapas.length + 1}</span>
            Resumo financeiro
          </h3>
          <ResumoPlantio plano={plano} />
        </section>
      )}
      {calc.length > 0 && (
        <div className="form-calculos" aria-live="polite">
          {calc.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}
      {fechado && (
        <p className="aviso-rascunho" role="status">
          Ciclo <strong>{fechado}</strong> finalizado: os registros estão preservados. Para alterar, reabra o ciclo em Safras e histórico.
        </p>
      )}
      <div className="form-acoes">
        <button className="btn primario" disabled={busy || !!fechado}>
          {busy ? 'Salvando…' : rec.id ? 'Salvar alterações' : 'Salvar registro'}
        </button>
        {rec.id && (
          <button type="button" className="btn" onClick={() => (alterado ? descartar() : props.onDone())}>
            Cancelar edição
          </button>
        )}
        {alterado && !rec.id && (
          <button type="button" className="btn texto" onClick={descartar}>
            Descartar rascunho
          </button>
        )}
        {alterado && <small className="muted">Rascunho guardado neste navegador</small>}
        {geral && (
          <span className="form-erro" role="alert">
            {geral}
          </span>
        )}
      </div>
    </form>
  );
}

export type Ctx = { rec: Rec; plano: PlanoPlantio | null; section?: string };
/** Opções das listas com digitação livre (lotes, alimentos, entradas, pontos de chuva, categorias…). */
function opcoesSugestao(tipo: NonNullable<Field['sugestoes']>, db: Record<string, Rec[]>, propriedade: Record<string, unknown>, rec?: Rec): (string | OpcaoCombo)[] {
  const uniq = (xs: (string | undefined)[]) => [...new Set(xs.map((x) => x?.trim() ?? '').filter(Boolean))];
  switch (tipo) {
    case 'ocorrencias': {
      const cat = rec?.categoria ?? '';
      const anteriores = (db.monitoramentos ?? []).filter((m) => !cat || m.categoria === cat).map((m) => m.ocorrencia);
      return uniq([...anteriores, ...(cat ? (OCORRENCIAS_COMUNS[cat] ?? []) : Object.values(OCORRENCIAS_COMUNS).flat())]);
    }
    case 'estadios':
      return ESTADIOS;
    case 'aplicacoesTalhao':
      return (db.aplicacoes ?? [])
        .filter((a) => !rec?.talhao || a.talhao === rec.talhao || talhoesAplicacao(a).some((t) => t.talhao === rec.talhao))
        .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))
        .slice(0, 30)
        .map((a) => ({ valor: `${fmtDate(a.data)} · ${a.tipo ?? 'Aplicação'}`, detalhe: produtosAplicacao(a).map((p) => p.produto).join(', ') }));
    case 'lotesLeite':
      return uniq((db.vacas ?? []).map((v) => v.lote));
    case 'lotes':
      return nomesLotes(db).filter((l) => l !== 'Sem lote');
    case 'alimentos':
      return estoqueAlimentos(db).map((e) => ({ valor: e.produto, detalhe: `${qtdExtenso(Math.max(0, e.saldo), 'kg', 0)} disponíveis` }));
    case 'entradas':
      return uniq([...ENTRADAS_APLICACAO, ...(db.aplicacoes ?? []).map((a) => a.tipo)]);
    case 'pluviometros':
      return pontosPluviometricos(db, propriedade);
    case 'categoriasFinanceiro':
      return uniq([...CATEGORIAS_FINANCEIRO, ...(db.financeiro ?? []).map((r) => r.categoria)]);
    case 'insumos':
      return uniq(linhasCompra(db).map((l) => l.produto));
    case 'cultivaresCultura':
      // só cultivares da cultura escolhida (compradas, plantadas, colhidas ou planejadas)
      return cultivaresDaCultura(db, rec?.cultura);
    case 'cultivaresPlantio':
      // cultivares plantadas no talhão e safra da colheita
      return uniq((db.plantios ?? []).filter((p) => !rec || (p.talhao === rec.talhao && p.safra === rec.safra)).flatMap((p) => [p.cultivar, ...listaJSON(p.cultivares).map((c) => c.cultivar)]));
    case 'formulacoes':
      return [
        ...formulacoesDoEstoque(db).map((f) => ({ valor: f.nome, detalhe: `${f.n}-${f.p}-${f.k} · em estoque` })),
        ...['02-20-20', '05-20-20', '05-30-15', '08-20-20', '10-20-20', '00-20-20', '04-14-08', '09-33-12'].map((v) => ({ valor: v, detalhe: 'fórmula' })),
      ];
    default:
      return [];
  }
}
export function FieldInput(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; ctx: Ctx; nivel?: number }) {
  const { field: f, value, error, onChange, ctx } = props;
  const { db, farm, nameOf } = useApp();
  const id = 'f-' + f.name;
  let input;
  switch (f.type) {
    case 'cultura': {
      const daPropriedade = Array.isArray(farm.propriedade?.culturas)
        ? (farm.propriedade.culturas as { cultura?: string }[]).map((c) => c.cultura?.trim() ?? '')
        : [];
      const opcoes = culturasUnicas([...CULTURAS, ...daPropriedade, value]);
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
      return <ItensEditor field={f} value={value} error={error} onChange={onChange} categoria={categoriaCompra(ctx.rec)} cultura={ctx.rec.cultura} />;
    case 'insumo': {
      const lista = estoqueInsumos(db, ctx.rec.id).filter((e) => e.saldo > 1e-6 || e.chave === value);
      input = (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Selecione</option>
          {lista.map((e) => (
            <option key={e.chave} value={e.chave}>
              {e.produto} ({e.categoria}) — saldo {textoSaldo(e, e.saldo)}
            </option>
          ))}
        </select>
      );
      break;
    }
    case 'fotos':
      return <FotosEditor field={f} value={value} onChange={onChange} />;
    case 'documentos':
      return <DocumentosEditor field={f} value={value} error={error} onChange={onChange} />;
    case 'parcelas':
      return ctx.section === 'arrendamentos' ? (
        <ParcelasArrendamentoEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} />
      ) : (
        <ParcelasEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} section={ctx.section ?? ''} />
      );
    case 'talhoesArrendamento':
      return <TalhoesArrendamentoEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} />;
    case 'antecipacoes':
      return <AntecipacoesEditor field={f} value={value} error={error} onChange={onChange} />;
    case 'talhoesAplicacao':
      return <TalhoesAplicacaoEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} />;
    case 'maquinasOp':
      return <MaquinasEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} />;
    case 'produtosAplicacao':
      return <ProdutosAplicacaoEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} />;
    case 'cultivares':
      return <CultivaresEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} plano={ctx.plano} />;
    case 'inoculantes':
      return <InoculantesEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} plano={ctx.plano} />;
    case 'tratamentos':
      return <TratamentosEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} plano={ctx.plano} />;
    case 'fertilizantes':
      return <FertilizantesEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} plano={ctx.plano} />;
    case 'mixPlano':
      return <MixPlanoEditor field={f} value={value} error={error} onChange={onChange} />;
    case 'insumosPlano':
      return <InsumosPlanoEditor field={f} value={value} error={error} onChange={onChange} rec={ctx.rec} />;
    case 'micros':
      return <MicrosEditor field={f} value={value} error={error} onChange={onChange} />;
    case 'select':
      input = (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Selecione</option>
          {f.options!.map((o) => (
            <option key={o} value={o}>
              {/unidade/i.test(f.name) ? unidadeExtenso(o) : o}
            </option>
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
    case 'vaca':
    case 'machine': {
      const target = REF_TARGET[f.type]!;
      let opts = db[target] ?? [];
      if (f.type === 'animal') opts = opts.filter((a) => a.situacao === 'Ativo' || a.id === value);
      if (f.type === 'vaca') opts = opts.filter((a) => a.situacao === 'Ativa' || a.id === value);
      if (f.type === 'area' && ctx.rec.safra) opts = opts.filter((a) => a.id === value || talhaoNaSafra(a, ctx.rec.safra, db.areas ?? []));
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
      input = f.inicioDe ? <DataTermino id={id} value={value} onChange={onChange} inicio={ctx.rec[f.inicioDe] ?? ''} /> : <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} />;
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
    default: {
      const sugestoes = f.sugestoes ? opcoesSugestao(f.sugestoes, db, farm.propriedade, ctx.rec) : null;
      input = sugestoes ? <Combo id={id} value={value} onChange={onChange} opcoes={sugestoes} placeholder={f.sugestoes === 'cultivaresCultura' ? (ctx.rec?.cultura ? (cultivarOpcional(ctx.rec) ? 'Opcional na cobertura' : 'Escolha ou digite uma cultivar') : 'Escolha a cultura primeiro') : undefined} /> : <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} />;
    }
  }
  return (
    <div className={'campo' + (error ? ' erro' : '') + (f.type === 'textarea' ? ' largo' : '') + (props.nivel ? ` campo-nivel nivel-${props.nivel}` : '')}>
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


/**
 * Vários produtos numa compra. Sementes: embalagem (saca, big bag, t), sementes por embalagem e PMS;
 * fertilizantes: kg por embalagem e composição; o total de cada produto é quantidade × preço.
 */
function ItensEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; categoria: string; cultura?: string }) {
  const { db } = useApp();
  const cat = props.categoria;
  const semente = cat === 'Sementes';
  const adubo = cat === 'Fertilizantes';
  const defensivo = cat === 'Defensivos agrícolas';
  const inoculante = cat === 'Inoculantes';
  const adjuvante = cat === 'Adjuvantes';
  const comEmbalagem = defensivo || inoculante || adjuvante;
  const comDesconto = semente || adubo;
  const itens = props.value ? itensCompra({ itens: props.value }) : [];
  const lista = itens.length ? itens : [ITEM_VAZIO];
  const salvar = (xs: ItemCompra[]) => props.onChange(JSON.stringify(xs));
  // cadastro dos produtos: o que já foi informado em compras anteriores (princípio ativo, classificação, microrganismos)
  const anteriores = linhasCompra(db).filter((l) => l.categoria === cat);
  const catalogo = (p: string) => [...anteriores].reverse().find((l) => l.produto.trim().toLowerCase() === p.trim().toLowerCase());
  const mudar = (i: number, patch: Partial<ItemCompra>) =>
    salvar(
      lista.map((x, j) => {
        if (j !== i) return x;
        const y = { ...x, ...patch };
        // embalagem padrão ao trocar a unidade (ou o PMS, quando a embalagem é por peso); continua editável
        if (semente && ('unidade' in patch || ('pms' in patch && y.unidade !== 'sc'))) y.sementesEmb = String(sementesPorEmbalagemPadrao(y.unidade, y.pms, props.cultura) || '');
        if (adubo && 'unidade' in patch) y.kgEmb = y.unidade === 'sc' || y.unidade === 'big bag' ? String(kgPorEmbalagemPadrao(y.unidade)) : '';
        // produto conhecido: preenche e atualiza o cadastro ao trocar de produto
        if ('produto' in patch) {
          const c = catalogo(patch.produto ?? '');
          if (c) {
            if (defensivo) Object.assign(y, { principioAtivo: c.principioAtivo ?? '', classificacao: c.classificacao ?? '', microrganismos: c.microrganismos ?? '', concentracao: c.concentracao ?? '', unidadeConcentracao: c.unidadeConcentracao ?? '' });
            if (inoculante) y.microrganismos = c.microrganismos ?? '';
            // adjuvante já cadastrado: a classificação (funções) vem preenchida
            if (adjuvante && c.classificacao) y.classificacao = c.classificacao;
            if (adubo) Object.assign(y, { n: c.n ?? '', p: c.p ?? '', k: c.k ?? '', s: c.s ?? '', micros: c.micros ?? [] });
            if (comEmbalagem && !y.unidade) Object.assign(y, { unidade: c.unidade, tamEmb: c.tamEmb ?? '' });
          }
        }
        return y;
      }),
    );
  const bruto = (x: ItemCompra) => n(x.quantidade) * n(x.preco);
  const liquido = (x: ItemCompra) => bruto(x) - (comDesconto ? n(x.desconto) : 0);
  const produtos = [...new Set(anteriores.map((l) => l.produto.trim()).filter(Boolean))];
  const classificacoes = [...new Set([...CLASSIFICACOES_PRODUTO, ...linhasCompra(db).map((l) => l.classificacao?.trim() ?? '')].filter(Boolean))];
  const num = (i: number, k: keyof ItemCompra, rotulo: string, x: ItemCompra, extra: { placeholder?: string } = {}) => (
    <label className="mini">
      <span>{rotulo}</span>
      <input
        aria-label={`${rotulo} do produto ${i + 1}`}
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        placeholder={extra.placeholder}
        value={(x[k] as string | undefined) ?? ''}
        onChange={(e) => mudar(i, { [k]: e.target.value })}
      />
    </label>
  );
  const texto = (i: number, k: keyof ItemCompra, rotulo: string, x: ItemCompra, largo = false) => (
    <label className={'mini' + (largo ? ' largo' : '')}>
      <span>{rotulo}</span>
      <input aria-label={`${rotulo} do produto ${i + 1}`} value={(x[k] as string | undefined) ?? ''} onChange={(e) => mudar(i, { [k]: e.target.value })} />
    </label>
  );
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">
          {semente ? 'Sementes compradas' : adubo ? 'Fertilizantes comprados' : inoculante ? 'Inoculantes comprados' : adjuvante ? 'Adjuvantes comprados' : props.field.label}
          <span className="obrig" aria-hidden>
            *
          </span>
        </span>
      </div>
      {lista.map((x, i) => {
        const un = x.unidade ? unidadeExtenso(x.unidade, 1) : 'unidade';
        // defensivos e inoculantes: líquidos em galão, sólidos em embalagem
        const liquidoEmb = x.unidade === 'L' || x.unidade === 'mL';
        const nomeEmb = liquidoEmb ? 'galão' : 'embalagem';
        const sem = semente ? sementesDoItem(x, props.cultura) : 0;
        const embAdubo = adubo && (x.unidade === 'L' || x.unidade === 'kg');
        const b = !semente ? baseInsumo(x.unidade, x.kgEmb, comEmbalagem || embAdubo ? x.tamEmb : undefined) : null;
        const qtdBase = b ? n(x.quantidade) * b.fator : 0;
        return (
          <div className="linha-insumo" key={i}>
            <div className="linha-campos">
              <label className="mini largo">
                <span>{semente ? 'Cultivar' : 'Produto (nome comercial)'}</span>
                <Combo aria-label={`Produto ${i + 1}`} value={x.produto} onChange={(v) => mudar(i, { produto: v })} opcoes={produtos} />
              </label>
              {defensivo && texto(i, 'principioAtivo', /adjuv/i.test(x.classificacao ?? '') ? 'Composição (opcional)' : ehBiologico(x.classificacao) || /foliar|biol|bioestim|inocul/i.test(x.classificacao ?? '') ? 'Composição / princípio ativo (opcional)' : 'Princípio(s) ativo(s)', x, true)}
              {defensivo && (
                <label className="mini">
                  <span>Classificação</span>
                  <Combo aria-label={`Classificação do produto ${i + 1}`} value={x.classificacao ?? ''} onChange={(v) => mudar(i, { classificacao: v })} opcoes={classificacoes} />
                </label>
              )}
              {defensivo && ehBiologico(x.classificacao) && (
                <>
                  {texto(i, 'microrganismos', 'Microrganismo / agente biológico', x, true)}
                  <label className="mini">
                    <span>Concentração</span>
                    <input aria-label={`Concentração do produto ${i + 1}`} inputMode="decimal" placeholder="ex.: 1 x 10^9" value={x.concentracao ?? ''} onChange={(e) => mudar(i, { concentracao: e.target.value })} />
                  </label>
                  <label className="mini">
                    <span>Unidade da concentração</span>
                    <select aria-label={`Unidade da concentração do produto ${i + 1}`} value={x.unidadeConcentracao ?? ''} onChange={(e) => mudar(i, { unidadeConcentracao: e.target.value })}>
                      <option value="">Selecione</option>
                      {UNIDADES_CONCENTRACAO.map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {inoculante && texto(i, 'microrganismos', 'Microrganismos e estirpes', x, true)}
              {adubo && (
                <label className="mini">
                  <span>Tipo</span>
                  <select aria-label={`Tipo do fertilizante ${i + 1}`} value={x.classificacao ?? ''} onChange={(e) => mudar(i, { classificacao: e.target.value })}>
                    <option value="">Não informado</option>
                    {TIPOS_FERTILIZANTE.map((t) => (
                      <option key={t} value={t}>
                        {t.replace('Fertilizantes ', '').replace(/^./, (c) => c.toUpperCase())}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="mini">
                <span>Unidade</span>
                <select aria-label={`Unidade do produto ${i + 1}`} value={x.unidade} onChange={(e) => mudar(i, { unidade: e.target.value })}>
                  <option value="">Selecione</option>
                  {unidadesDaCategoria(cat).map((u) => (
                    <option key={u} value={u}>
                      {u === 'big bag' && semente ? 'Big Bag (1 t)' : unidadeExtenso(u, 1).replace(/^./, (c) => c.toUpperCase())}
                    </option>
                  ))}
                </select>
              </label>
              {comEmbalagem && x.unidade && !['un', 'dose'].includes(x.unidade) &&
                num(i, 'tamEmb', x.unidade === 'L' ? 'L por galão' : x.unidade === 'kg' ? 'kg por embalagem' : `${unidadeExtenso(x.unidade)} por ${nomeEmb}`, x, { placeholder: liquidoEmb ? 'ex.: 20' : 'ex.: 1' })}
              {num(i, 'quantidade', (comEmbalagem && x.unidade && !['un', 'dose'].includes(x.unidade)) || (embAdubo && n(x.tamEmb) > 0) ? (liquidoEmb ? 'Galões comprados' : 'Embalagens compradas') : 'Quantidade', x)}
              {semente && num(i, 'pms', 'PMS (g)', x)}
              {semente && num(i, 'sementesEmb', `Sementes por ${un}`, x, { placeholder: String(sementesPorEmbalagemPadrao(x.unidade, x.pms, props.cultura) || '') })}
              {embAdubo && num(i, 'tamEmb', x.unidade === 'L' ? 'L por embalagem (galão, bombona)' : 'kg por embalagem', x, { placeholder: 'vazio = avulso' })}
              {adubo && (x.unidade === 'sc' || x.unidade === 'big bag') && num(i, 'kgEmb', `kg por ${un}`, x, { placeholder: String(kgPorEmbalagemPadrao(x.unidade)) })}
              {num(i, 'preco', (comEmbalagem && x.unidade && !['un', 'dose'].includes(x.unidade)) || (embAdubo && n(x.tamEmb) > 0) ? `Preço por ${nomeEmb} (R$)` : `Preço por ${un} (R$)`, x)}
              {comDesconto && num(i, 'desconto', 'Desconto (R$)', x, { placeholder: 'opcional' })}
              {texto(i, 'nota', 'Nota fiscal', x)}
              {texto(i, 'lote', 'Lote', x)}
              <label className="mini">
                <span>Validade</span>
                <input aria-label={`Validade do produto ${i + 1}`} type="date" value={x.validade ?? ''} onChange={(e) => mudar(i, { validade: e.target.value })} />
              </label>
              <div className="mini">
                <span>{comDesconto && n(x.desconto) > 0 ? 'Bruto → líquido' : 'Total'}</span>
                <output className="num">
                  {comDesconto && n(x.desconto) > 0 ? (
                    <>
                      <s className="muted">{money(bruto(x))}</s> {money(liquido(x))}
                    </>
                  ) : (
                    money(liquido(x))
                  )}
                </output>
              </div>
              <button type="button" className="btn texto" disabled={lista.length === 1} onClick={() => salvar(lista.filter((_, j) => j !== i))}>
                Remover
              </button>
            </div>
            {adubo && <ComposicaoFertilizante item={x} indice={i} onChange={(p) => mudar(i, p)} />}
            {adjuvante && <FuncoesAdjuvante value={funcoesAdjuvante(x.classificacao)} onChange={(v) => mudar(i, { classificacao: v.join('; ') })} />}
            {x.descricaoNota && <p className="muted small">Descrição na nota fiscal: {x.descricaoNota}</p>}
            {semente && sem > 0 && (
              <p className="item-resumo">
                {fmt(sem, 0)} sementes{n(x.pms) > 0 ? ` · ${qtdExtenso((sem * n(x.pms)) / 1e6, 'kg', 1)}` : ''}
                {liquido(x) > 0 && <> · <strong>{money(custoMilSementes({ ...x, total: String(liquido(x)) }, props.cultura))}/mil sementes</strong>{n(x.desconto) > 0 ? ' (com desconto)' : ''}</>}
              </p>
            )}
            {b && qtdBase > 0 && (
              <p className="item-resumo">
                Total adquirido: {qtdExtenso(qtdBase, b.unidade, 2)}
                {liquido(x) > 0 && <> · <strong>{money(liquido(x) / qtdBase)}/{b.unidade}</strong>{comDesconto && n(x.desconto) > 0 ? ' (com desconto)' : ''}</>}
                {adubo && textoComposicao(x) && <> · {textoComposicao(x)}</>}
              </p>
            )}
          </div>
        );
      })}
      <div className="linhas-rodape">
        <button type="button" className="btn" onClick={() => salvar([...lista, { ...ITEM_VAZIO, nota: lista.at(-1)?.nota ?? '' }])}>
          {semente ? 'Adicionar cultivar' : 'Adicionar produto'}
        </button>
        <strong className="num">
          Total da compra: {money(lista.reduce((a, x) => a + liquido(x), 0))} · {lista.length} {lista.length === 1 ? 'produto' : 'produtos'}
          {comDesconto && lista.some((x) => n(x.desconto) > 0) && <span className="muted small"> (descontos: {money(lista.reduce((a, x) => a + n(x.desconto), 0))})</span>}
        </strong>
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


const lerLista = <T,>(v: string): T[] => {
  try {
    const x = JSON.parse(v || '[]');
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
};

/** Várias fotos do bem, padronizadas no mesmo tamanho. */
function FotosEditor(props: { field: Field; value: string; onChange: (v: string) => void }) {
  const fotos = lerLista<string>(props.value).filter((x) => typeof x === 'string');
  const { largura = 800, altura = 600 } = props.field.foto ?? {};
  return (
    <div className="campo largo">
      <span>{props.field.label}</span>
      <div className="galeria">
        {fotos.map((src, i) => (
          <figure key={i}>
            <img src={src} alt={`Foto ${i + 1}`} />
            <button type="button" className="btn texto" onClick={() => props.onChange(JSON.stringify(fotos.filter((_, j) => j !== i)))}>
              Remover
            </button>
          </figure>
        ))}
      </div>
      {fotos.length < 6 && (
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={async (e) => {
            const novas: string[] = [];
            for (const file of [...(e.target.files ?? [])].slice(0, 6 - fotos.length)) novas.push(await padronizarFoto(file, largura, altura));
            e.target.value = '';
            props.onChange(JSON.stringify([...fotos, ...novas]));
          }}
        />
      )}
      <small className="dica">Até 6 fotos, ajustadas para {largura}×{altura} px.</small>
    </div>
  );
}

interface Documento {
  nome: string;
  tipo: string;
  url: string;
}
const lerArquivo = (f: File) =>
  new Promise<string>((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => erro(r.error);
    r.readAsDataURL(f);
  });

/** Documentos anexados (PDF ou imagem), guardados com o registro. */
function DocumentosEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void }) {
  const docs = lerLista<Documento>(props.value).filter((d) => d && d.url);
  const [msg, setMsg] = useState('');
  return (
    <div className={'campo largo' + (props.error ? ' erro' : '')}>
      <span>{props.field.label}</span>
      {docs.length > 0 && (
        <ul className="documentos">
          {docs.map((d, i) => (
            <li key={i}>
              <a href={d.url} download={d.nome}>
                {d.nome}
              </a>
              <button type="button" className="btn texto" onClick={() => props.onChange(JSON.stringify(docs.filter((_, j) => j !== i)))}>
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        type="file"
        accept="application/pdf,image/*"
        multiple
        onChange={async (e) => {
          setMsg('');
          const novos: Documento[] = [];
          for (const file of [...(e.target.files ?? [])]) {
            if (file.size > 1_200_000) {
              setMsg(`${file.name} passa de 1,2 MB. Envie uma versão menor (ex.: PDF comprimido ou foto).`);
              continue;
            }
            novos.push({ nome: file.name, tipo: file.type, url: await lerArquivo(file) });
          }
          e.target.value = '';
          if (novos.length) props.onChange(JSON.stringify([...docs, ...novos]));
        }}
      />
      {props.error || msg ? <small className="msg">{props.error || msg}</small> : <small className="dica">PDF ou imagem, até 1,2 MB cada.</small>}
    </div>
  );
}

/**
 * Data de término: o calendário abre no mês e ano da data de início (só escolher o dia) e não aceita data anterior.
 * Enquanto o produtor não escolher, o campo continua em branco (plantio em andamento).
 */
function DataTermino(props: { id: string; value: string; inicio: string; onChange: (v: string) => void }) {
  const [sugerido, setSugerido] = useState('');
  const mostrado = props.value || sugerido;
  return (
    <input
      id={props.id}
      type="date"
      min={props.inicio || undefined}
      value={mostrado}
      onFocus={() => {
        // posiciona o calendário no mês do início sem gravar nada
        // usa outro dia do mesmo mês, para que escolher o próprio dia de início também registre a data
        if (!props.value && props.inicio) setSugerido(props.inicio.slice(0, 8) + (props.inicio.slice(8) === '01' ? '02' : '01'));
      }}
      onBlur={() => setSugerido('')}
      onChange={(e) => {
        setSugerido('');
        props.onChange(e.target.value);
      }}
      onKeyDown={(e) => {
        if ((e.key === 'Backspace' || e.key === 'Delete') && !props.value) setSugerido('');
      }}
    />
  );
}
