import { useState } from 'react';
import { useNavigate } from 'react-router';
import { SECTIONS, TIPOS_SAFRA, isValidSafra, nextSafra, talhaoNaSafra, tipoDoPlantio, fmt, fmtDate, n, type Rec, type TipoSafra } from '@agro/shared';
import { useCiclos } from '../ciclos.ts';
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
  const [tiposNova, setTiposNova] = useState<TipoSafra[]>(['Verão']);
  const [finalizar, setFinalizar] = useState<{ safra: string; tipo: TipoSafra } | null>(null);
  const ciclos = useCiclos();
  const safraCiclos = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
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
      await ciclos.definirTipos(nova, tiposNova.length ? tiposNova : ['Verão']);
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

  async function concluir(conferir: boolean) {
    if (!finalizar) return;
    setBusy(true);
    try {
      await ciclos.finalizar(finalizar.safra, finalizar.tipo);
      toast(`Ciclo ${finalizar.tipo} ${finalizar.safra} finalizado.`);
      if (conferir) nav(`/inventario?safra=${encodeURIComponent(finalizar.safra)}&ciclo=${encodeURIComponent(finalizar.tipo)}`);
      setFinalizar(null);
    } catch {
      toast('Não foi possível finalizar o ciclo.', 'erro');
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
        <fieldset className="lista-talhoes" style={{ marginTop: 10 }}>
          <legend>Tipos de safra (ciclos) desta safra</legend>
          {TIPOS_SAFRA.map((t) => (
            <label key={t}>
              <input type="checkbox" checked={tiposNova.includes(t)} onChange={(e) => setTiposNova(e.target.checked ? TIPOS_SAFRA.filter((x) => x === t || tiposNova.includes(x)) : tiposNova.filter((x) => x !== t))} />
              {t}
            </label>
          ))}
        </fieldset>
        {!importarPara && seletor}
        <p className="muted small" style={{ marginTop: 8 }}>
          A safra nova passa a ser a ativa. Os talhões marcados são copiados para ela: você pode alterá-los sem mudar o histórico da safra anterior.
        </p>
      </Panel>
      {safraCiclos && <CiclosPainel safra={safraCiclos} onFinalizar={(tipo) => setFinalizar({ safra: safraCiclos, tipo })} />}
      <Panel title="Safras cadastradas">
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Safra</th>
                <th className="n">Talhões</th>
                <th className="n">Registros</th>
                <th>Ciclos</th>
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
                  <td>
                    {ciclos.da(s).tipos.map((t) => {
                      const e = ciclos.da(s).estado[t];
                      return (
                        <span key={t} className={'etiqueta ' + (e?.status === 'finalizada' ? (e.estoque === 'conferido' ? '' : 'alerta') : 'ok')} style={{ marginRight: 4 }} title={e?.status === 'finalizada' ? `Finalizado em ${fmtDate(e.finalizadaEm)} · estoque ${e.estoque === 'conferido' ? 'conferido' : 'não conferido'}` : 'Em andamento'}>
                          {t}
                          {e?.status === 'finalizada' ? ' · finalizado' : ''}
                        </span>
                      );
                    })}
                  </td>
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

      {finalizar && (
        <div className="dialogo-fundo" role="presentation" onClick={() => !busy && setFinalizar(null)}>
          <div className="dialogo" role="alertdialog" aria-modal="true" aria-labelledby="finalizar-titulo" onClick={(e) => e.stopPropagation()}>
            <h2 id="finalizar-titulo">
              Finalizar o ciclo {finalizar.tipo} da safra {finalizar.safra}?
            </h2>
            <p>
              <strong>Confira o estoque antes de encerrar.</strong> Conte os produtos que sobraram na propriedade e os comprados que ainda estão na cooperativa ou revenda. A diferença em relação ao sistema vira ajuste, e o saldo conferido passa para a próxima safra.
            </p>
            <p className="muted small">
              Os registros do ciclo continuam guardados e o ciclo pode ser reaberto. Se finalizar sem conferir, o saldo do sistema continua valendo e fica um aviso de inventário pendente na visão geral.
            </p>
            <div className="form-acoes">
              <button className="btn primario" disabled={busy} onClick={() => concluir(true)}>
                Conferir estoque agora
              </button>
              <button className="btn" disabled={busy} onClick={() => concluir(false)}>
                Finalizar sem conferir
              </button>
              <button className="btn texto" disabled={busy} onClick={() => setFinalizar(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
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

/** Ciclos (Verão, Safrinha, Inverno) de uma safra: plantios, área, situação e estoque. */
function CiclosPainel({ safra, onFinalizar }: { safra: string; onFinalizar: (t: TipoSafra) => void }) {
  const { db, toast, setTipoFiltro } = useApp();
  const nav = useNavigate();
  const ciclos = useCiclos();
  const c = ciclos.da(safra);
  const plantios = (db.plantios ?? []).filter((p) => p.safra === safra);
  const faltando = TIPOS_SAFRA.filter((t) => !c.tipos.includes(t));
  const acao = (f: () => Promise<unknown>, msg: string) => f().then(() => toast(msg), () => toast('Não foi possível salvar.', 'erro'));
  return (
    <Panel
      title={`Ciclos da safra ${safra}`}
      aside={
        faltando.length > 0 && (
          <select aria-label="Adicionar ciclo" value="" onChange={(e) => e.target.value && acao(() => ciclos.adicionar(safra, e.target.value as TipoSafra), `Ciclo ${e.target.value} adicionado.`)}>
            <option value="">+ Adicionar ciclo</option>
            {faltando.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )
      }
    >
      <div className="ciclos">
        {c.tipos.map((t) => {
          const e = c.estado[t];
          const fin = e?.status === 'finalizada';
          const pl = plantios.filter((p) => tipoDoPlantio(p) === t);
          const area = pl.reduce((a, p) => a + n(p.area), 0);
          const culturas = [...new Set(pl.map((p) => p.cultura))].join(', ');
          return (
            <div key={t} className={'ciclo' + (fin ? ' finalizada' : '')}>
              <h4>
                {t}
                <span className={'etiqueta ' + (fin ? '' : 'ok')}>{fin ? 'Finalizado' : 'Em andamento'}</span>
              </h4>
              <div className="small">
                {pl.length ? `${pl.length} plantio(s) · ${fmt(area)} ha` : 'Sem plantios'}
                {culturas && <div className="muted">{culturas}</div>}
                {fin && <div className="muted">Finalizado em {fmtDate(e.finalizadaEm)}</div>}
                {e?.reabertaEm && !fin && <div className="muted">Reaberto em {fmtDate(e.reabertaEm)}</div>}
                {fin && (
                  <div style={{ marginTop: 4 }}>
                    Estoque:{' '}
                    {e.estoque === 'conferido' ? <span className="etiqueta ok">Conferido em {fmtDate(e.conferidoEm)}</span> : <span className="etiqueta alerta">Não conferido</span>}
                  </div>
                )}
              </div>
              <div className="acoes-ciclo">
                <button className="btn texto" onClick={() => { setTipoFiltro(t); nav('/m/plantios'); }}>
                  Ver registros
                </button>
                {fin ? (
                  <>
                    {e.estoque !== 'conferido' && (
                      <button className="btn texto" onClick={() => nav(`/inventario?safra=${encodeURIComponent(safra)}&ciclo=${encodeURIComponent(t)}`)}>
                        Conferir estoque
                      </button>
                    )}
                    <button className="btn texto" onClick={() => confirm(`Reabrir o ciclo ${t} da safra ${safra}? Os lançamentos voltam a poder ser editados.`) && acao(() => ciclos.reabrir(safra, t), `Ciclo ${t} reaberto.`)}>
                      Reabrir
                    </button>
                  </>
                ) : (
                  <>
                    <button className="btn" onClick={() => onFinalizar(t)}>
                      Finalizar ciclo
                    </button>
                    {!pl.length && c.tipos.length > 1 && (
                      <button className="btn texto perigo" onClick={() => acao(() => ciclos.remover(safra, t), `Ciclo ${t} removido.`)}>
                        Remover
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>
        Cada ciclo é finalizado separadamente. O estoque não é zerado: o saldo passa sozinho para a safra seguinte, sem duplicar lançamentos. Use o filtro de tipo no topo para ver custos, produtividade e resultados de um ciclo só.
      </p>
    </Panel>
  );
}
