import { useEffect, useState, type FormEvent } from 'react';
import { fmt, n, sum, culturaPadrao } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { PageHeader, Panel } from '../components/ui.tsx';
import { Donut } from '../components/charts.tsx';

const CAMPOS: [string, string, string?][] = [
  ['responsavel', 'Responsável'],
  ['municipio', 'Município / UF'],
  ['area', 'Área total (ha)', 'number'],
  ['app', 'APP (ha)', 'number'],
  ['reserva', 'Reserva legal (ha)', 'number'],
  ['outrasAreas', 'Outras áreas (ha)', 'number'],
  ['latitude', 'Latitude (ex.: -28,2628)', 'coord'],
  ['longitude', 'Longitude (ex.: -52,4067)', 'coord'],
];

async function cropSquare(file: File, size = 256) {
  const img = await createImageBitmap(file);
  const s = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/webp', 0.85);
}

export function Propriedade() {
  const { farm, farms, setFarms, selectFarm, db, rows, toast } = useApp();
  const [nome, setNome] = useState(farm.nome);
  const [prop, setProp] = useState<Record<string, any>>(farm.propriedade);
  const [logo, setLogo] = useState(farm.logo);
  const [erro, setErro] = useState('');
  const culturas: { cultura: string; area: string }[] = Array.isArray(prop.culturas) ? prop.culturas : [];

  useEffect(() => {
    setNome(farm.nome);
    setProp(farm.propriedade);
    setLogo(farm.logo);
  }, [farm]);

  const replaceFarm = (f: typeof farm) => setFarms(farms.map((x) => (x.id === f.id ? f : x)));

  async function save(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const nomes = culturas.map((c) => culturaPadrao(c.cultura)).filter(Boolean);
    if (new Set(nomes).size !== nomes.length) return setErro('Há culturas repetidas na lista (maiúsculas e minúsculas contam como a mesma cultura).');
    try {
      replaceFarm(await api.updateFarm(farm.id, { nome, propriedade: { ...prop, culturas: culturas.filter((c) => c.cultura.trim()) }, logo }));
      toast('Propriedade salva.');
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível salvar.');
    }
  }
  async function nova() {
    const nomeNova = prompt('Nome da nova propriedade:');
    if (!nomeNova?.trim()) return;
    const f = await api.createFarm({ nome: nomeNova.trim() });
    setFarms([...farms, f]);
    selectFarm(f.id);
    toast('Propriedade criada.');
  }
  async function excluir() {
    if (!confirm(`Excluir "${farm.nome}" e TODOS os registros dela? Esta ação não pode ser desfeita.`)) return;
    try {
      await api.deleteFarm(farm.id);
      const rest = farms.filter((f) => f.id !== farm.id);
      setFarms(rest);
      selectFarm(rest[0].id);
      toast('Propriedade excluída.');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Não foi possível excluir.', 'erro');
    }
  }
  const setCult = (i: number, k: 'cultura' | 'area', v: string) =>
    setProp((p) => ({ ...p, culturas: culturas.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));

  const areaCad = sum(rows('areas'), 'area');
  return (
    <>
      <PageHeader
        title="Propriedade"
        desc="Dados cadastrais, áreas legais e culturas da propriedade."
        sector="agricultura"
        actions={
          <>
            <button className="btn" onClick={nova}>
              Adicionar propriedade
            </button>
            {farms.length > 1 && (
              <button className="btn perigo" onClick={excluir}>
                Excluir propriedade
              </button>
            )}
          </>
        }
      />
      <form onSubmit={save}>
        <Panel title="Dados gerais">
          <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
              <div className="faixa-logo" style={{ background: 'var(--mata)', width: 96, height: 96 }}>
                {logo && <img src={logo} alt="Logo da propriedade" />}
              </div>
              <label className="btn texto" style={{ cursor: 'pointer' }}>
                {logo ? 'Trocar logo' : 'Enviar logo'}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setLogo(await cropSquare(f));
                  }}
                />
              </label>
              {logo && (
                <button type="button" className="btn texto" onClick={() => setLogo('')}>
                  Remover
                </button>
              )}
            </div>
            <div className="campos" style={{ flex: 1 }}>
              <label className="campo">
                <span>
                  Nome da propriedade<span className="obrig">*</span>
                </span>
                <input value={nome} onChange={(e) => setNome(e.target.value)} required />
              </label>
              {CAMPOS.map(([k, l, t]) => (
                <label className="campo" key={k}>
                  <span>{l}</span>
                  {t === 'coord' ? (
                    <input type="text" inputMode="decimal" placeholder="Vazio = centro dos talhões" value={prop[k] ?? ''} onChange={(e) => setProp((p) => ({ ...p, [k]: e.target.value.replace(',', '.') }))} />
                  ) : (
                    <input type={t ?? 'text'} step="any" min={0} value={prop[k] ?? ''} onChange={(e) => setProp((p) => ({ ...p, [k]: e.target.value }))} />
                  )}
                </label>
              ))}
              <label className="campo largo">
                <span>Observações</span>
                <textarea value={prop.obs ?? ''} onChange={(e) => setProp((p) => ({ ...p, obs: e.target.value }))} />
              </label>
            </div>
          </div>
          {n(prop.area) > 0 && (
            <p className="muted small">
              Área em talhões: {fmt(areaCad)} ha de {fmt(n(prop.area))} ha ({fmt((areaCad / n(prop.area)) * 100, 1)}%). Legal e outras:{' '}
              {fmt(n(prop.app) + n(prop.reserva) + n(prop.outrasAreas))} ha.
            </p>
          )}
        </Panel>
        <div className="grade">
          <Panel title="Culturas da propriedade">
            {culturas.map((c, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 130px auto', gap: 8, marginBottom: 8, alignItems: 'end' }}>
                <label className="campo">
                  <span>Cultura</span>
                  <input value={c.cultura} onChange={(e) => setCult(i, 'cultura', e.target.value)} />
                </label>
                <label className="campo">
                  <span>Área (ha)</span>
                  <input type="number" step="any" min={0} value={c.area} onChange={(e) => setCult(i, 'area', e.target.value)} />
                </label>
                <button type="button" className="btn texto" onClick={() => setProp((p) => ({ ...p, culturas: culturas.filter((_, j) => j !== i) }))}>
                  Remover
                </button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setProp((p) => ({ ...p, culturas: [...culturas, { cultura: '', area: '' }] }))}>
              Adicionar cultura
            </button>
          </Panel>
          <Panel title="Distribuição">
            <Donut title="Área por cultura" data={culturas.filter((c) => c.cultura).map((c) => ({ label: c.cultura, value: n(c.area) }))} format={(v) => fmt(v) + ' ha'} />
          </Panel>
        </div>
        <div className="form-acoes">
          <button className="btn primario">Salvar propriedade</button>
          {erro && <span className="form-erro">{erro}</span>}
        </div>
      </form>
    </>
  );
}
