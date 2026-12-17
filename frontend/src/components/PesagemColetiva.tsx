// Registro coletivo de pesagens: uma aba por lote com todos os animais ativos, peso anterior, peso atual,
// ganho, dias desde a última pesagem e GMD. Rascunho salvo no aparelho; "Salvar pesagens" grava todas de uma vez.
import { useEffect, useMemo, useState } from 'react';
import { pontosPeso, addDays, daysBetween, today, fmt, fmtDate, n, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Panel, Tabs } from './ui.tsx';

const SEM_LOTE = '(sem lote)';
const FREQUENCIAS = [7, 14, 15, 21, 28, 30, 45, 60, 90];
const vazio = (v?: string) => v === undefined || String(v).trim() === '';

export function PesagemColetiva() {
  const { db, farm, farms, setFarms, reload, toast } = useApp();
  const [data, setData] = useState(today());
  const ativos = useMemo(
    () => (db.rebanho ?? []).filter((a) => a.situacao === 'Ativo').sort((a, b) => (a.idAnimal ?? '').localeCompare(b.idAnimal ?? '', 'pt-BR', { numeric: true })),
    [db.rebanho],
  );
  const lotes = [...new Set(ativos.map((a) => a.lote?.trim() || SEM_LOTE))].sort((a, b) => (a === SEM_LOTE ? 1 : b === SEM_LOTE ? -1 : a.localeCompare(b, 'pt-BR', { numeric: true })));
  const [lote, setLote] = useState('');
  const loteAtual = lotes.includes(lote) ? lote : (lotes[0] ?? '');
  const animais = ativos.filter((a) => (a.lote?.trim() || SEM_LOTE) === loteAtual);
  const freqs: Record<string, string> = useMemo(() => {
    try {
      return JSON.parse(farm.propriedade?.freqPesagem || '{}');
    } catch {
      return {};
    }
  }, [farm.propriedade?.freqPesagem]);
  const freq = n(freqs[loteAtual]) || 30;

  const chave = `agro:pesagem-coletiva:${farm.id}:${data}`;
  const existentes = useMemo(() => new Map((db.pesagens ?? []).filter((p) => p.data === data).map((p) => [p.animal, p])), [db.pesagens, data]);
  const [grade, setGrade] = useState<Record<string, string>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  // ao trocar a data: pesos já gravados nesta data + rascunho do aparelho
  useEffect(() => {
    let rascunho: Record<string, string> = {};
    try {
      rascunho = JSON.parse(localStorage.getItem(chave) ?? '{}');
    } catch {
      rascunho = {};
    }
    const servidor = Object.fromEntries([...existentes].map(([a, p]) => [a, p.peso ?? '']));
    setGrade({ ...servidor, ...rascunho });
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  const rascunho = (g: Record<string, string>) => {
    const pend = Object.fromEntries(Object.entries(g).filter(([a, v]) => (existentes.get(a)?.peso ?? '') !== v));
    if (Object.keys(pend).length) localStorage.setItem(chave, JSON.stringify(pend));
    else localStorage.removeItem(chave);
  };
  const mudar = (animal: string, v: string) =>
    setGrade((g) => {
      const x = { ...g, [animal]: v.replace(',', '.') };
      rascunho(x);
      return x;
    });
  const pendentes = Object.entries(grade).filter(([a, v]) => !vazio(v) && (existentes.get(a)?.peso ?? '') !== v);

  // peso anterior: último ponto antes da data (pesagem ou peso de entrada)
  const linha = (a: Rec) => {
    const ant = pontosPeso(db, a).filter((p) => p.data < data).at(-1) ?? null;
    const v = grade[a.id!];
    const peso = vazio(v) ? null : n(v);
    const dias = ant ? daysBetween(ant.data, data) : null;
    const ganho = peso !== null && ant ? peso - ant.peso : null;
    const gmd = ganho !== null && dias ? ganho / dias : null;
    return { a, ant, peso, dias, ganho, gmd };
  };
  const linhas = animais.map(linha);
  const pesados = linhas.filter((l) => l.peso !== null);
  const cab = (l: (typeof linhas)[number]) => Math.max(1, n(l.a.quantidade) || 1);
  const pesoTotal = pesados.reduce((s, l) => s + l.peso! * cab(l), 0);
  const cabPesadas = pesados.reduce((s, l) => s + cab(l), 0);
  const comGmd = pesados.filter((l) => l.gmd !== null);
  const gmdMedio = comGmd.length ? comGmd.reduce((s, l) => s + l.gmd! * cab(l), 0) / comGmd.reduce((s, l) => s + cab(l), 0) : null;
  const ultimaDoLote = (db.pesagens ?? [])
    .filter((p) => animais.some((a) => a.id === p.animal))
    .map((p) => p.data)
    .sort()
    .at(-1);

  async function definirFrequencia(dias: number) {
    const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, freqPesagem: JSON.stringify({ ...freqs, [loteAtual]: String(dias) }) } });
    setFarms(farms.map((x) => (x.id === f.id ? f : x)));
  }

  async function salvar() {
    if (!pendentes.length) return;
    const registros = pendentes.map(([animal, peso]) => {
      const a = ativos.find((x) => x.id === animal);
      const fq = n(freqs[a?.lote?.trim() || SEM_LOTE]) || 30;
      const atual = existentes.get(animal);
      return { ...(atual ? { id: atual.id } : {}), data, animal, peso, frequencia: String(fq), proximo: addDays(data, fq) } as Rec;
    });
    setSalvando(true);
    try {
      await api.saveMany(farm.id, 'pesagens', registros);
      await reload();
      localStorage.removeItem(chave);
      setErros({});
      toast(`${registros.length} pesagem(ns) salva(s). Pesos atuais e históricos atualizados.`);
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        const porAnimal: Record<string, string> = {};
        for (const [i, f] of Object.entries(e.fields as unknown as Record<string, Record<string, string>>)) porAnimal[registros[Number(i)].animal] = Object.values(f)[0];
        setErros(porAnimal);
        toast('Revise as linhas destacadas.', 'erro');
      } else toast(e instanceof ApiError ? e.message : 'Sem conexão: os pesos ficam guardados neste aparelho.', 'erro');
    } finally {
      setSalvando(false);
    }
  }

  if (!ativos.length) return null;
  const tom = (x: number | null) => (x === null ? '' : x > 0 ? 'ganho' : x < 0 ? 'perda' : '');
  const sinal = (x: number, d: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${fmt(Math.abs(x), d)}`;
  return (
    <Panel
      title="Registro coletivo de pesagens"
      aside={<span className={'estado-salvo ' + (pendentes.length ? '' : 'salvo')}>{pendentes.length ? `${pendentes.length} peso(s) a salvar · rascunho guardado no aparelho` : ''}</span>}
    >
      <Tabs label="Lotes" value={loteAtual} onChange={setLote} options={lotes.map((l) => [l, l, ativos.filter((a) => (a.lote?.trim() || SEM_LOTE) === l).length] as [string, string, number])} />
      <div className="rapida-topo">
        <label className="campo">
          <span>Data da pesagem</span>
          <input type="date" value={data} max={today()} onChange={(e) => e.target.value && setData(e.target.value)} />
        </label>
        <label className="campo">
          <span>Frequência do lote</span>
          <select value={freq} onChange={(e) => definirFrequencia(Number(e.target.value))}>
            {[...new Set([...FREQUENCIAS, freq])].sort((a, b) => a - b).map((d) => (
              <option key={d} value={d}>
                a cada {d} dias
              </option>
            ))}
          </select>
        </label>
        <div className="small muted proxima-pesagem">
          Última pesagem do lote: {ultimaDoLote ? fmtDate(ultimaDoLote) : '—'}
          <br />
          Próxima pesagem: <strong>{fmtDate(addDays(pesados.length ? data : (ultimaDoLote ?? data), freq))}</strong>
        </div>
      </div>
      <div className="tabela-wrap rapida pesagem-coletiva">
        <table>
          <thead>
            <tr>
              <th>Animal</th>
              <th className="c">Categoria</th>
              <th className="c">Peso anterior</th>
              <th className="c">Peso atual (kg)</th>
              <th className="c">Ganho (kg)</th>
              <th className="c">Dias</th>
              <th className="c">GMD (kg/dia)</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.a.id} className={(grade[l.a.id!] !== undefined && (existentes.get(l.a.id!)?.peso ?? '') !== grade[l.a.id!] && !vazio(grade[l.a.id!]) ? 'pendente ' : '') + (erros[l.a.id!] ? 'com-erro' : '')}>
                <td>
                  <strong>{l.a.idAnimal}</strong>
                  <span className="muted small"> {[l.a.raca, l.a.sexo, n(l.a.quantidade) > 1 ? `${l.a.quantidade} cab. (peso médio)` : ''].filter(Boolean).join(' · ')}</span>
                  {erros[l.a.id!] && <small className="msg">{erros[l.a.id!]}</small>}
                </td>
                <td className="c small">{l.a.finalidade || l.a.especie || '—'}</td>
                <td className="c">
                  {l.ant ? (
                    <>
                      {fmt(l.ant.peso, 1)} kg
                      <br />
                      <span className="muted small">{fmtDate(l.ant.data)}</span>
                    </>
                  ) : (
                    <span className="muted small">sem pesagem</span>
                  )}
                </td>
                <td className="c">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    placeholder="—"
                    aria-label={`Peso atual de ${l.a.idAnimal}`}
                    value={grade[l.a.id!] ?? ''}
                    onChange={(e) => mudar(l.a.id!, e.target.value)}
                  />
                </td>
                <td className={'c num ' + tom(l.ganho)}>{l.ganho !== null ? sinal(l.ganho, 1) : '—'}</td>
                <td className="c num">{l.dias ?? '—'}</td>
                <td className={'c num ' + tom(l.gmd)}>
                  <strong>{l.gmd !== null ? sinal(l.gmd, 3) : '—'}</strong>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>
                Lote {loteAtual} · {pesados.length} de {animais.length} pesado(s)
              </th>
              <th />
              <th />
              <th className="c">
                Total {fmt(pesoTotal, 0)} kg
                <br />
                <span className="small">média {cabPesadas ? fmt(pesoTotal / cabPesadas, 1) : '—'} kg</span>
              </th>
              <th />
              <th />
              <th className={'c ' + tom(gmdMedio)}>GMD médio {gmdMedio !== null ? sinal(gmdMedio, 3) : '—'}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="rapida-rodape">
        <span>Pesagem parcial é permitida: só os animais com peso informado são gravados. Os pesos digitados ficam guardados no aparelho até salvar.</span>
        <button className="btn primario" disabled={!pendentes.length || salvando} onClick={salvar}>
          {salvando ? 'Salvando…' : `Salvar pesagens${pendentes.length ? ` (${pendentes.length})` : ''}`}
        </button>
      </div>
    </Panel>
  );
}
