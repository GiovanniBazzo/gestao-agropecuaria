import { useState } from 'react';
import { SECTIONS, isValidSafra, nextSafra } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp, hasSafra } from '../state.tsx';
import { PageHeader, Panel } from '../components/ui.tsx';

export function Safras() {
  const { farm, farms, setFarms, db, setSafraFiltro, toast } = useApp();
  const ultima = farm.safras.at(-1);
  const [nova, setNova] = useState(nextSafra(ultima));
  const [erro, setErro] = useState('');
  const secoes = Object.keys(SECTIONS).filter(hasSafra);
  const count = (s: string) => secoes.reduce((a, k) => a + (db[k] ?? []).filter((r) => r.safra === s).length, 0);
  const update = async (d: Parameters<typeof api.updateFarm>[1]) => {
    const f = await api.updateFarm(farm.id, d);
    setFarms(farms.map((x) => (x.id === f.id ? f : x)));
    return f;
  };

  async function criar() {
    setErro('');
    if (!isValidSafra(nova)) return setErro('Use o formato 2026/27, com anos consecutivos.');
    if (farm.safras.includes(nova)) return setErro('Essa safra já existe.');
    try {
      await update({ safras: [...farm.safras, nova], safra_ativa: nova });
      setSafraFiltro(nova);
      setNova(nextSafra(nova));
      toast(`Safra ${nova} iniciada.`);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao criar safra.');
    }
  }
  async function remover(s: string) {
    if (count(s)) return toast('Essa safra tem registros. Exclua ou mova os registros antes.', 'erro');
    await update({ safras: farm.safras.filter((x) => x !== s), safra_ativa: farm.safra_ativa === s ? (farm.safras.find((x) => x !== s) ?? '') : farm.safra_ativa });
  }

  return (
    <>
      <PageHeader
        title="Safras e histórico"
        desc="Cada safra agrupa plantios, aplicações, custos, colheitas, grãos e diesel. A safra em consulta, no topo, filtra todos esses módulos."
        sector="agricultura"
      />
      <Panel title="Iniciar nova safra">
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label className="campo" style={{ width: 180 }}>
            <span>Safra</span>
            <input value={nova} onChange={(e) => setNova(e.target.value)} placeholder="2026/27" />
          </label>
          <button className="btn primario" onClick={criar}>
            Iniciar safra {nova}
          </button>
          {erro && <span className="form-erro">{erro}</span>}
        </div>
        <p className="muted small" style={{ marginTop: 8 }}>
          A safra nova passa a ser a ativa: os novos lançamentos já vêm com ela preenchida. As safras anteriores continuam disponíveis para consulta.
        </p>
      </Panel>
      <Panel title="Safras cadastradas">
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Safra</th>
                <th className="n">Registros</th>
                <th>Situação</th>
                <th className="acoes" />
              </tr>
            </thead>
            <tbody>
              {[...farm.safras].reverse().map((s) => (
                <tr key={s}>
                  <td>
                    <strong>{s}</strong>
                  </td>
                  <td className="n">{count(s)}</td>
                  <td>{farm.safra_ativa === s ? <span className="etiqueta ok">Ativa</span> : <span className="etiqueta">Histórico</span>}</td>
                  <td className="acoes">
                    <button className="btn texto" onClick={() => setSafraFiltro(s)}>
                      Consultar
                    </button>
                    {farm.safra_ativa !== s && (
                      <button className="btn texto" onClick={() => update({ safra_ativa: s })}>
                        Tornar ativa
                      </button>
                    )}
                    {!count(s) && (
                      <button className="btn texto" style={{ color: 'var(--alerta)' }} onClick={() => remover(s)}>
                        Remover
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
