import { useState } from 'react';
import { useNavigate } from 'react-router';
import { SECTIONS, isValidSafra, nextSafra, talhaoNaSafra, fmt, n, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp, hasSafra } from '../state.tsx';
import { PageHeader, Panel } from '../components/ui.tsx';

/** Talhões que aparecem numa safra (os da safra e os antigos, sem safra, ainda não copiados). */
const talhoesDa = (areas: Rec[], safra: string) => areas.filter((t) => talhaoNaSafra(t, safra, areas)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));

export function Safras() {
  const { farm, farms, setFarms, db, safraFiltro, setSafraFiltro, toast, reload } = useApp();
  const nav = useNavigate();
  const ultima = farm.safras.at(-1);
  const [nova, setNova] = useState(nextSafra(ultima));
  const [erro, setErro] = useState('');
  const [origem, setOrigem] = useState(ultima ?? '');
  const [marcados, setMarcados] = useState<Set<string> | null>(null);
  const [excluir, setExcluir] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [busy, setBusy] = useState(false);
  const [importarPara, setImportarPara] = useState('');
  const areas = db.areas ?? [];
  const secoes = Object.keys(SECTIONS).filter(hasSafra);
  const porSecao = (s: string) => secoes.map((k) => [k, (db[k] ?? []).filter((r) => r.safra === s).length] as const).filter(([, q]) => q > 0);
  const count = (s: string) => porSecao(s).reduce((a, [, q]) => a + q, 0);
  const candidatos = origem ? talhoesDa(areas, origem) : [];
  const selecionados = marcados ?? new Set(candidatos.map((t) => t.id!));
  const replaceFarm = (f: typeof farm) => setFarms(farms.map((x) => (x.id === f.id ? f : x)));
  const update = async (d: Parameters<typeof api.updateFarm>[1]) => {
    const f = await api.updateFarm(farm.id, d);
    replaceFarm(f);
    return f;
  };

  /** Copia os talhões para a safra: a cópia pode ser alterada sem mexer no histórico da safra anterior. */
  async function copiarTalhoes(destino: string, ids: Set<string>) {
    const jaTem = new Set(talhoesDa(areas, destino).filter((t) => t.safra === destino).map((t) => t.nome.trim().toLowerCase()));
    let copiados = 0;
    const falhas: string[] = [];
    for (const t of candidatos.filter((x) => ids.has(x.id!))) {
      if (jaTem.has(t.nome.trim().toLowerCase())) continue;
      try {
        await api.create(farm.id, 'areas', { nome: t.nome, safra: destino, area: t.area, posse: t.posse ?? '', uso: t.uso ?? '', obs: t.obs ?? '', geo: t.geo ?? '', origem: t.id! });
        copiados++;
      } catch (e) {
        falhas.push(`${t.nome}: ${e instanceof ApiError ? Object.values(e.fields ?? {})[0] || e.message : 'erro'}`);
      }
    }
    await reload();
    if (falhas.length) toast(`Não copiados: ${falhas.join('; ')}`, 'erro');
    return copiados;
  }

  async function criar() {
    setErro('');
    if (!isValidSafra(nova)) return setErro('Use o formato 2026/27, com anos consecutivos.');
    if (farm.safras.includes(nova)) return setErro('Essa safra já existe.');
    setBusy(true);
    try {
      await update({ safras: [...farm.safras, nova], safra_ativa: nova });
      const copiados = selecionados.size ? await copiarTalhoes(nova, selecionados) : 0;
      setSafraFiltro(nova);
      setNova(nextSafra(nova));
      setMarcados(null);
      toast(`Safra ${nova} iniciada${copiados ? ` com ${copiados} talhão(ões) da safra ${origem}` : ''}.`);
    } catch (e) {
      setErro(e instanceof ApiError ? e.message : 'Erro ao criar safra.');
    } finally {
      setBusy(false);
    }
  }
  async function importar(destino: string) {
    setBusy(true);
    try {
      const q = await copiarTalhoes(destino, selecionados);
      toast(q ? `${q} talhão(ões) importados para ${destino}.` : 'Nenhum talhão novo para importar.');
      setImportarPara('');
      setMarcados(null);
    } finally {
      setBusy(false);
    }
  }
  async function confirmarExclusao() {
    setBusy(true);
    try {
      const r = await api.excluirSafra(farm.id, excluir);
      replaceFarm(r.farm);
      setSafraFiltro(r.farm.safra_ativa);
      await reload();
      toast(`Safra ${excluir} excluída${r.removidos ? ` com ${r.removidos} registro(s)` : ''}.`);
      setExcluir('');
      setConfirmacao('');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível excluir.', 'erro');
    } finally {
      setBusy(false);
    }
  }

  const seletor = (
    <div className="importar-talhoes">
      <label className="campo" style={{ maxWidth: 220 }}>
        <span>Copiar talhões da safra</span>
        <select
          value={origem}
          onChange={(e) => {
            setOrigem(e.target.value);
            setMarcados(null);
          }}
        >
          <option value="">Não copiar</option>
          {farm.safras.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {candidatos.length > 0 && (
        <fieldset className="lista-talhoes">
          <legend>
            {selecionados.size} de {candidatos.length} talhões ·{' '}
            <button type="button" className="btn texto" onClick={() => setMarcados(new Set(candidatos.map((t) => t.id!)))}>
              todos
            </button>{' '}
            <button type="button" className="btn texto" onClick={() => setMarcados(new Set())}>
              nenhum
            </button>
          </legend>
          {candidatos.map((t) => (
            <label key={t.id}>
              <input
                type="checkbox"
                checked={selecionados.has(t.id!)}
                onChange={(e) => {
                  const s = new Set(selecionados);
                  if (e.target.checked) s.add(t.id!);
                  else s.delete(t.id!);
                  setMarcados(s);
                }}
              />
              {t.nome} <span className="muted small">{fmt(n(t.area))} ha</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Safras e histórico"
        desc="Cada safra agrupa talhões, plantios, aplicações, custos, colheitas, grãos e diesel. A safra em consulta, no topo, filtra todos esses módulos."
        sector="agricultura"
      />
      <Panel title="Iniciar nova safra">
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label className="campo" style={{ width: 180 }}>
            <span>Safra</span>
            <input value={nova} onChange={(e) => setNova(e.target.value)} placeholder="2026/27" />
          </label>
          <button className="btn primario" disabled={busy} onClick={criar}>
            {busy ? 'Criando…' : `Iniciar safra ${nova}`}
          </button>
          {erro && <span className="form-erro">{erro}</span>}
        </div>
        {!importarPara && seletor}
        <p className="muted small" style={{ marginTop: 8 }}>
          A safra nova passa a ser a ativa. Os talhões marcados são copiados para ela: você pode alterá-los sem mudar o histórico da safra anterior.
        </p>
      </Panel>
      <Panel title="Safras cadastradas">
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Safra</th>
                <th className="n">Talhões</th>
                <th className="n">Registros</th>
                <th>Situação</th>
                <th className="acoes" />
              </tr>
            </thead>
            <tbody>
              {[...farm.safras].reverse().map((s) => (
                <tr key={s} className={safraFiltro === s ? 'em-consulta' : ''}>
                  <td>
                    <strong>{s}</strong> {safraFiltro === s && <span className="etiqueta grao">Em consulta</span>}
                  </td>
                  <td className="n">{talhoesDa(areas, s).length}</td>
                  <td className="n">{count(s)}</td>
                  <td>{farm.safra_ativa === s ? <span className="etiqueta ok">Ativa</span> : <span className="etiqueta">Histórico</span>}</td>
                  <td className="acoes">
                    <button
                      className="btn texto"
                      onClick={() => {
                        setSafraFiltro(s);
                        toast(`Consultando a safra ${s}. Todas as abas mostram os dados dela.`);
                        nav('/');
                      }}
                    >
                      Consultar
                    </button>
                    {farm.safra_ativa !== s && (
                      <button
                        className="btn texto"
                        onClick={async () => {
                          await update({ safra_ativa: s });
                          setSafraFiltro(s);
                          toast(`Safra ${s} agora é a ativa: novos lançamentos vêm com ela.`);
                        }}
                      >
                        Tornar ativa
                      </button>
                    )}
                    <button
                      className="btn texto"
                      onClick={() => {
                        setImportarPara(s);
                        setOrigem(farm.safras.filter((x) => x < s).at(-1) ?? '');
                        setMarcados(null);
                      }}
                    >
                      Importar talhões
                    </button>
                    {farm.safras.length > 1 && (
                      <button className="btn texto perigo" onClick={() => setExcluir(s)}>
                        Excluir
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {importarPara && (
        <Panel title={`Importar talhões para a safra ${importarPara}`} aside={<button className="btn texto" onClick={() => setImportarPara('')}>Fechar</button>}>
          {seletor}
          <button className="btn primario" disabled={busy || !selecionados.size || origem === importarPara} onClick={() => importar(importarPara)}>
            {busy ? 'Importando…' : `Importar ${selecionados.size} talhão(ões)`}
          </button>
          <p className="muted small">Talhões com o mesmo nome que já existem na safra {importarPara} são ignorados.</p>
        </Panel>
      )}

      {excluir && (
        <div className="dialogo-fundo" role="presentation" onClick={() => !busy && setExcluir('')}>
          <div className="dialogo" role="alertdialog" aria-modal="true" aria-labelledby="excluir-safra-titulo" onClick={(e) => e.stopPropagation()}>
            <h2 id="excluir-safra-titulo">Excluir a safra {excluir}?</h2>
            {count(excluir) ? (
              <>
                <p>Estes registros da safra serão excluídos definitivamente, junto com os lançamentos financeiros gerados por eles:</p>
                <ul>
                  {porSecao(excluir).map(([k, q]) => (
                    <li key={k}>
                      {SECTIONS[k].title}: {q}
                    </li>
                  ))}
                </ul>
                <p>
                  Para confirmar, digite <strong>{excluir}</strong>:
                </p>
                <input aria-label="Digite a safra para confirmar" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoFocus />
              </>
            ) : (
              <p>A safra não tem registros.</p>
            )}
            <p className="muted small">Faça um backup antes, se quiser guardar esses dados. Esta ação não pode ser desfeita.</p>
            <div className="form-acoes">
              <button className="btn perigo-solido" disabled={busy || (count(excluir) > 0 && confirmacao.trim() !== excluir)} onClick={confirmarExclusao}>
                {busy ? 'Excluindo…' : 'Excluir safra'}
              </button>
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  setExcluir('');
                  setConfirmacao('');
                }}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
