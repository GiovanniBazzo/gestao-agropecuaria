// Registro rápido da produção de leite: uma tabela com todas as vacas em lactação e as ordenhas do dia.
// Salva sozinho enquanto se digita (e guarda um rascunho no aparelho); cada ordenha pode ser preenchida em horários diferentes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { situacaoVaca, today, fmt, n, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Panel } from './ui.tsx';

type Campo = 'manha' | 'tarde' | 'noite' | 'descarte';
type Linha = Partial<Record<Campo, string>>;
const ORDENHAS: [Campo, string][] = [
  ['manha', 'Manhã'],
  ['tarde', 'Tarde'],
  ['noite', 'Noite'],
];
const vazio = (v?: string) => v === undefined || v === null || String(v).trim() === '';
const soma = (l: Linha, cols: Campo[]) => cols.reduce((s, c) => s + (vazio(l[c]) ? 0 : n(l[c])), 0);
const temAlgo = (l: Linha) => ORDENHAS.some(([c]) => !vazio(l[c]));

export function ProducaoRapida() {
  const { db, farm, farms, setFarms, reload, toast } = useApp();
  const [data, setData] = useState(today());
  const qtdOrdenhas = Math.min(3, Math.max(1, n(farm.propriedade?.ordenhasDia) || 2));
  const [verDescarte, setVerDescarte] = useState(false);
  const chave = `agro:leite-rapido:${farm.id}:${data}`;

  // vacas em lactação (pelos eventos) + as que já têm produção nesta data
  const existentes = useMemo(() => new Map((db.ordenhas ?? []).filter((o) => o.data === data).map((o) => [o.vaca, o])), [db.ordenhas, data]);
  const vacas = (db.vacas ?? [])
    .filter((v) => (v.situacao === 'Ativa' && situacaoVaca(db, v, data).emLactacao) || existentes.has(v.id!))
    .sort((a, b) => a.brinco.localeCompare(b.brinco, 'pt-BR', { numeric: true }));

  const doServidor = useMemo(() => {
    const m: Record<string, Linha> = {};
    for (const [vaca, o] of existentes) m[vaca] = { manha: o.manha ?? '', tarde: o.tarde ?? '', noite: o.noite ?? '', descarte: o.descarte ?? '' };
    return m;
  }, [existentes]);
  const [grade, setGrade] = useState<Record<string, Linha>>({});
  const [pendentes, setPendentes] = useState<Set<string>>(new Set());
  const [estado, setEstado] = useState<'' | 'salvando' | 'salvo' | 'erro'>('');
  const [erros, setErros] = useState<Record<string, string>>({});

  // ao trocar a data: valores do servidor + rascunho local ainda não enviado
  useEffect(() => {
    let rascunho: { grade: Record<string, Linha>; pendentes: string[] } | null = null;
    try {
      rascunho = JSON.parse(localStorage.getItem(chave) ?? 'null');
    } catch {
      rascunho = null;
    }
    setGrade({ ...doServidor, ...(rascunho?.grade ?? {}) });
    setPendentes(new Set(rascunho?.pendentes ?? []));
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  // valores novos do servidor entram nas linhas sem alteração pendente
  useEffect(() => {
    setGrade((g) => {
      const x = { ...g };
      for (const [k, v] of Object.entries(doServidor)) if (!pendentes.has(k)) x[k] = v;
      return x;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doServidor]);

  const mudar = (vaca: string, c: Campo, v: string) => {
    setGrade((g) => {
      const x = { ...g, [vaca]: { ...g[vaca], [c]: v.replace(',', '.') } };
      const p = new Set(pendentes).add(vaca);
      localStorage.setItem(chave, JSON.stringify({ grade: x, pendentes: [...p] }));
      return x;
    });
    setPendentes((p) => new Set(p).add(vaca));
    setEstado('');
  };

  const salvando = useRef(false);
  async function salvar() {
    if (salvando.current || !pendentes.size) return;
    const ids = [...pendentes];
    const registros = ids
      .map((vaca) => {
        const l = grade[vaca] ?? {};
        const atual = existentes.get(vaca);
        if (!temAlgo(l) && !atual) return null;
        if (!temAlgo(l) && atual) return null; // linha limpa: mantém o registro existente (exclua na lista abaixo)
        return { ...(atual ? { id: atual.id } : {}), data, vaca, manha: l.manha ?? '', tarde: l.tarde ?? '', noite: l.noite ?? '', descarte: l.descarte ?? '', motivoDescarte: atual?.motivoDescarte ?? (n(l.descarte) > 0 ? 'Outro' : '') } as Rec;
      })
      .filter((x): x is Rec => !!x);
    if (!registros.length) {
      setPendentes(new Set());
      localStorage.removeItem(chave);
      return;
    }
    salvando.current = true;
    setEstado('salvando');
    try {
      await api.saveMany(farm.id, 'ordenhas', registros);
      await reload();
      setPendentes(new Set());
      localStorage.removeItem(chave);
      setErros({});
      setEstado('salvo');
    } catch (e) {
      setEstado('erro');
      if (e instanceof ApiError && e.fields) {
        const porVaca: Record<string, string> = {};
        for (const [i, f] of Object.entries(e.fields as unknown as Record<string, Record<string, string>>)) porVaca[registros[Number(i)].vaca] = Object.values(f)[0];
        setErros(porVaca);
      } else toast(e instanceof ApiError ? e.message : 'Sem conexão: os valores ficam guardados neste aparelho.', 'erro');
    } finally {
      salvando.current = false;
    }
  }
  // salvamento automático: 2,5 s depois da última digitação
  useEffect(() => {
    if (!pendentes.size) return;
    const t = setTimeout(salvar, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grade, pendentes]);

  async function configurar(q: number) {
    const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, ordenhasDia: String(q) } });
    setFarms(farms.map((x) => (x.id === f.id ? f : x)));
  }

  const cols = ORDENHAS.slice(0, qtdOrdenhas).map(([c]) => c);
  // colunas ocultas que já têm valor continuam aparecendo
  const visiveis = ORDENHAS.filter(([c], i) => i < qtdOrdenhas || vacas.some((v) => !vazio(grade[v.id!]?.[c])));
  const todas: Campo[] = ['manha', 'tarde', 'noite'];
  const totalCol = (c: Campo) => vacas.reduce((s, v) => s + (vazio(grade[v.id!]?.[c]) ? 0 : n(grade[v.id!]![c])), 0);
  const comProducao = vacas.filter((v) => temAlgo(grade[v.id!] ?? {}));
  const totalDia = vacas.reduce((s, v) => s + soma(grade[v.id!] ?? {}, todas), 0);

  return (
    <Panel
      title="Registro rápido da produção"
      aside={
        <span className={'estado-salvo ' + estado}>
          {estado === 'salvando' ? 'Salvando…' : estado === 'salvo' && !pendentes.size ? 'Tudo salvo' : estado === 'erro' ? 'Não salvo — revise' : pendentes.size ? 'Alterações a salvar' : ''}
        </span>
      }
    >
      <div className="rapida-topo">
        <label className="campo">
          <span>Data</span>
          <input type="date" value={data} max={today()} onChange={(e) => e.target.value && setData(e.target.value)} />
        </label>
        <label className="campo">
          <span>Ordenhas por dia</span>
          <select value={qtdOrdenhas} onChange={(e) => configurar(Number(e.target.value))}>
            <option value={1}>1 (manhã)</option>
            <option value={2}>2 (manhã e tarde)</option>
            <option value={3}>3 (manhã, tarde e noite)</option>
          </select>
        </label>
        <label className="campo-check">
          <input type="checkbox" checked={verDescarte} onChange={(e) => setVerDescarte(e.target.checked)} /> Mostrar leite descartado
        </label>
      </div>
      {vacas.length ? (
        <div className="tabela-wrap rapida">
          <table>
            <thead>
              <tr>
                <th>Vaca</th>
                {visiveis.map(([c, t]) => (
                  <th key={c} className="c">
                    {t} (L)
                  </th>
                ))}
                {verDescarte && <th className="c">Descarte (L)</th>}
                <th className="c">Total do dia</th>
              </tr>
            </thead>
            <tbody>
              {vacas.map((v) => {
                const l = grade[v.id!] ?? {};
                return (
                  <tr key={v.id} className={(pendentes.has(v.id!) ? 'pendente ' : '') + (erros[v.id!] ? 'com-erro' : '')}>
                    <td>
                      <strong>{v.brinco}</strong> {v.nome && <span className="muted small">{v.nome}</span>}
                      {erros[v.id!] && <small className="msg">{erros[v.id!]}</small>}
                    </td>
                    {visiveis.map(([c, t]) => (
                      <td key={c} className="c">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          placeholder="—"
                          aria-label={`${t} de ${v.brinco}`}
                          value={l[c] ?? ''}
                          onChange={(e) => mudar(v.id!, c, e.target.value)}
                          onBlur={() => pendentes.size && salvar()}
                        />
                      </td>
                    ))}
                    {verDescarte && (
                      <td className="c">
                        <input type="number" inputMode="decimal" min={0} step="any" placeholder="—" aria-label={`Descarte de ${v.brinco}`} value={l.descarte ?? ''} onChange={(e) => mudar(v.id!, 'descarte', e.target.value)} />
                      </td>
                    )}
                    <td className="c">
                      <strong>{temAlgo(l) ? `${fmt(soma(l, todas), 1)} L` : '—'}</strong>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th>Total do rebanho</th>
                {visiveis.map(([c]) => (
                  <th key={c} className="c">
                    {fmt(totalCol(c), 1)} L
                  </th>
                ))}
                {verDescarte && <th className="c">{fmt(totalCol('descarte'), 1)} L</th>}
                <th className="c">{fmt(totalDia, 1)} L</th>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="muted small">Nenhuma vaca em lactação nesta data. Registre o parto em Reprodução ou ajuste a categoria em Animais.</p>
      )}
      <div className="rapida-rodape">
        <span>
          {comProducao.length} de {vacas.length} vaca(s) com produção · média {comProducao.length ? fmt(totalDia / comProducao.length, 1) : '—'} L por vaca
          {cols.length < 3 && ' · ordenhas não feitas ficam em branco'}
        </span>
        <button className="btn primario" disabled={!pendentes.size || estado === 'salvando'} onClick={salvar}>
          Salvar agora
        </button>
      </div>
      <p className="muted small">Campo em branco = ordenha não registrada; 0 = ordenha feita sem produção. Os valores são salvos automaticamente e guardados no aparelho se faltar internet.</p>
    </Panel>
  );
}
