import { useState } from 'react';
import { SECTIONS, financeTotals, animaisAtivos, harvestGroups, sacas, scHa, fmt, money, sum } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { PageHeader, Panel, printPage } from '../components/ui.tsx';

export function Backup() {
  const { farm, setFarms, db, reload, toast, nameOf } = useApp();
  const [busy, setBusy] = useState(false);
  const total = Object.values(db).reduce((a, l) => a + l.length, 0);

  async function baixar() {
    const data = await api.backup(farm.id);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gestao-agropecuaria-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function restaurar(file: File) {
    if (!confirm(`Restaurar substitui TODOS os ${total} registros de "${farm.nome}" pelo conteúdo do arquivo. Continuar?`)) return;
    setBusy(true);
    try {
      let json = JSON.parse(await file.text());
      // backup do app antigo com várias propriedades: usa a propriedade ativa
      if (!json.format && Array.isArray(json.farms) && json.farms.length) {
        const ativa = json.farms.find((f: { id: string }) => f.id === json.activeFarm) ?? json.farms[0];
        json = ativa.data ?? json;
      }
      const r = await api.restore(farm.id, json);
      const me = await api.me();
      setFarms(me.farms);
      await reload();
      toast(`${r.count} registros restaurados.`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Arquivo inválido. Use um backup JSON deste sistema ou do app anterior.', 'erro');
    } finally {
      setBusy(false);
    }
  }

  const fin = financeTotals(db.financeiro ?? []);
  const colh = harvestGroups(db.colheitas ?? []);

  return (
    <>
      <PageHeader title="Backup e relatório" desc="Baixe uma cópia dos dados, restaure um backup ou gere o relatório completo da propriedade em PDF." sector="estoque" />
      <div className="grade no-print">
        <Panel title="Baixar backup">
          <p className="muted small" style={{ marginBottom: 12 }}>
            Arquivo JSON com a propriedade e os {total} registros. Guarde em local seguro.
          </p>
          <button className="btn primario" onClick={baixar}>
            Baixar backup
          </button>
        </Panel>
        <Panel title="Restaurar backup">
          <p className="muted small" style={{ marginBottom: 12 }}>
            Aceita backups deste sistema e do app anterior (gestao-agropecuaria-v3-backup). Substitui os dados da propriedade atual.
          </p>
          <label className="btn" style={{ cursor: 'pointer' }}>
            {busy ? 'Restaurando…' : 'Escolher arquivo'}
            <input type="file" accept="application/json,.json" className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && restaurar(e.target.files[0])} />
          </label>
        </Panel>
        <Panel title="Relatório em PDF">
          <p className="muted small" style={{ marginBottom: 12 }}>
            Resumo de toda a propriedade, pronto para imprimir ou salvar como PDF.
          </p>
          <button className="btn" onClick={() => printPage(`Relatório — ${farm.nome}`)}>
            Gerar relatório
          </button>
        </Panel>
      </div>

      <div className="print-only">
        <h1>{farm.nome}</h1>
        <p>
          {farm.propriedade.municipio} · Relatório emitido em {new Date().toLocaleDateString('pt-BR')}
        </p>
        <h2 style={{ marginTop: 16 }}>Resumo</h2>
        <p>
          Talhões: {(db.areas ?? []).length} ({fmt(sum(db.areas ?? [], 'area'))} ha) · Animais ativos: {animaisAtivos(db)} · Máquinas: {(db.maquinas ?? []).length}
        </p>
        <p>
          Receitas: {money(fin.receitas)} · Despesas: {money(fin.despesas)} · Saldo: {money(fin.saldo)} · A receber: {money(fin.aReceber)} · A pagar: {money(fin.aPagar)}
        </p>
        <h2 style={{ marginTop: 16 }}>Produção</h2>
        <table>
          <thead>
            <tr>
              <th>Safra</th>
              <th>Talhão</th>
              <th>Cultura</th>
              <th>Sacas</th>
              <th>sc/ha</th>
            </tr>
          </thead>
          <tbody>
            {colh.map((g) => (
              <tr key={g.safra + g.talhao + g.cultura}>
                <td>{g.safra}</td>
                <td>{nameOf('areas', g.talhao)}</td>
                <td>{g.cultura}</td>
                <td>{fmt(sacas(g.kg), 0)}</td>
                <td>{fmt(scHa(g), 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2 style={{ marginTop: 16 }}>Registros por módulo</h2>
        <table>
          <tbody>
            {Object.values(SECTIONS).map((s) => (
              <tr key={s.key}>
                <td>{s.title}</td>
                <td>{(db[s.key] ?? []).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
