// Tabelas da análise de solo com coloração pela classe do Manual RS/SC 2016.
import { solo, fmt, type Rec } from '@agro/shared';
import type { Secao } from '../exportar.ts';

type Linha = [campo: string, nome: string, unidade: string, casas?: number];
export const TABELAS_SOLO: { titulo: string; linhas: Linha[] }[] = [
  {
    titulo: 'Tabela 1 — Acidez, matéria orgânica e CTC',
    linhas: [
      ['argila', 'Argila', '%', 0],
      ['mo', 'Matéria orgânica', '%', 1],
      ['phAgua', 'pH em água', '', 1],
      ['smp', 'Índice SMP', '', 1],
      ['al', 'Alumínio', 'cmolc/dm³', 2],
      ['hal', 'H+Al', 'cmolc/dm³', 2],
      ['ctcEfetiva', 'CTC efetiva', 'cmolc/dm³', 2],
      ['ctcPh7', 'CTC a pH 7', 'cmolc/dm³', 2],
      ['v', 'Saturação por bases (V)', '%', 0],
      ['m', 'Saturação por alumínio (m)', '%', 0],
    ],
  },
  {
    titulo: 'Tabela 2 — Macronutrientes',
    linhas: [
      ['p', 'Fósforo (Mehlich-1)', 'mg/dm³', 1],
      ['k', 'Potássio', 'mg/dm³', 0],
      ['ca', 'Cálcio', 'cmolc/dm³', 2],
      ['mg', 'Magnésio', 'cmolc/dm³', 2],
      ['s', 'Enxofre', 'mg/dm³', 1],
      ['satCa', 'Saturação por cálcio', '% da CTC pH 7', 0],
      ['satMg', 'Saturação por magnésio', '% da CTC pH 7', 0],
      ['satK', 'Saturação por potássio', '% da CTC pH 7', 1],
    ],
  },
  {
    titulo: 'Tabela 3 — Micronutrientes',
    linhas: [
      ['cu', 'Cobre', 'mg/dm³', 2],
      ['zn', 'Zinco', 'mg/dm³', 2],
      ['b', 'Boro', 'mg/dm³', 2],
      ['mn', 'Manganês', 'mg/dm³', 1],
      ['fe', 'Ferro', 'mg/dm³', 1],
    ],
  },
];
export const refTexto = (r: { tabela: string; pagina: number } | null) => (r ? `${/^\d/.test(r.tabela) ? 'Tabela ' : ''}${r.tabela}, p. ${r.pagina}` : '');

export function SoloTabelas({ rec, compacto }: { rec: Rec; compacto?: boolean }) {
  const it = solo.interpretar(rec);
  return (
    <>
    <LegendaSolo />
    <div className={'solo-tabelas' + (compacto ? ' compacto' : '')}>
      {TABELAS_SOLO.map((t) => (
        <div key={t.titulo} className="tabela-wrap">
          <table className="tabela-solo">
            <caption>{t.titulo}</caption>
            <thead>
              <tr>
                <th>Parâmetro</th>
                <th className="c">Valor</th>
                <th>Interpretação</th>
                {!compacto && <th>Manual (2016)</th>}
              </tr>
            </thead>
            <tbody>
              {t.linhas.map(([campo, nome, un, casas]) => {
                const x = it[campo];
                const nv = x?.classe ? solo.NIVEL[x.classe] : 0;
                return (
                  <tr key={campo}>
                    <td>
                      {nome} {un && <span className="muted small">({un})</span>}
                    </td>
                    <td className={'c' + (nv ? ` nivel nivel-${nv}` : '')} title={[x?.rotulo || x?.classe, x?.nota, x?.ref ? refTexto(x.ref) : ''].filter(Boolean).join(' · ') || undefined}>{x?.valor !== null && x?.valor !== undefined ? fmt(x.valor, casas ?? 2) : '—'}</td>
                    <td className={nv ? `nivel nivel-${nv}` : ''}>
                      {(x?.rotulo || x?.classe || '') || (x?.valor !== null && x?.valor !== undefined ? '' : '')}
                      {x?.nota && <small className="nota-solo">{x.nota}</small>}
                    </td>
                    {!compacto && <td className="muted small">{refTexto(x?.ref ?? null)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
    </>
  );
}

/** Legenda das cores de classificação (as mesmas das células). */
export function LegendaSolo() {
  return (
    <ul className="legenda-solo" aria-label="Legenda das cores de classificação">
      {(['Muito baixo', 'Baixo', 'Médio', 'Alto', 'Muito alto'] as const).map((c, i) => (
        <li key={c}>
          <span className={`bolinha nivel nivel-${i + 1}`} aria-hidden />
          {c}
        </li>
      ))}
      <li>
        <span className="bolinha sem-cor" aria-hidden />
        Sem cor (dados insuficientes ou sem classe no manual)
      </li>
    </ul>
  );
}

/** As três tabelas para exportação (PDF/Excel), com a cor de cada célula. */
export function secoesSolo(rec: Rec): Secao[] {
  const it = solo.interpretar(rec);
  return TABELAS_SOLO.map((t) => {
    const linhas = t.linhas.map(([campo, nome, un, casas]) => {
      const x = it[campo];
      const v = x?.valor !== null && x?.valor !== undefined ? Number(x.valor.toFixed(casas ?? 2)) : null;
      return [nome + (un ? ` (${un})` : ''), v, (x?.rotulo || x?.classe || '') + (x?.nota ? ` — ${x.nota}` : ''), refTexto(x?.ref ?? null)];
    });
    const cores = t.linhas.map(([campo]) => {
      const c = it[campo]?.classe;
      const nv = c ? solo.NIVEL[c] : null;
      return [null, nv, nv, null];
    });
    return { titulo: t.titulo, colunas: [{ titulo: 'Parâmetro' }, { titulo: 'Valor', tipo: 'numero' as const, centro: true }, { titulo: 'Interpretação', centro: true }, { titulo: 'Manual RS/SC 2016' }], linhas, cores };
  });
}

/** Várias profundidades da mesma coleta lado a lado, cada célula com a cor da sua classe. */
export function SoloTabelasMulti({ camadas }: { camadas: Rec[] }) {
  const its = camadas.map((c) => solo.interpretar(c));
  return (
    <>
      <LegendaSolo />
      <div className="solo-tabelas">
        {TABELAS_SOLO.map((t) => (
          <div key={t.titulo} className="tabela-wrap">
            <table className="tabela-solo">
              <caption>{t.titulo}</caption>
              <thead>
                <tr>
                  <th>Parâmetro</th>
                  {camadas.map((c, i) => (
                    <th key={i} className="c">
                      {c.profundidade}
                    </th>
                  ))}
                  <th>Manual (2016)</th>
                </tr>
              </thead>
              <tbody>
                {t.linhas.map(([campo, nome, un, casas]) => (
                  <tr key={campo}>
                    <td>
                      {nome} {un && <span className="muted small">({un})</span>}
                    </td>
                    {its.map((it, i) => {
                      const x = it[campo];
                      const nv = x?.classe ? solo.NIVEL[x.classe] : 0;
                      return (
                        <td key={i} className={'c' + (nv ? ` nivel nivel-${nv}` : '')} title={[x?.rotulo || x?.classe, x?.nota, x?.ref ? refTexto(x.ref) : ''].filter(Boolean).join(' · ') || undefined}>
                          {x?.valor !== null && x?.valor !== undefined ? fmt(x.valor, casas ?? 2) : '—'}
                          {(x?.rotulo || x?.classe) && <small className="nota-solo">{x.rotulo || x.classe}</small>}
                        </td>
                      );
                    })}
                    <td className="muted small">{refTexto(its.map((it) => it[campo]?.ref ?? null).find(Boolean) ?? null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </>
  );
}

/** Exportação da coleta: uma tabela por grupo, com uma coluna (colorida) por profundidade. */
export function secoesSoloMulti(camadas: Rec[]): Secao[] {
  const its = camadas.map((c) => solo.interpretar(c));
  return TABELAS_SOLO.map((t) => ({
    titulo: t.titulo,
    colunas: [{ titulo: 'Parâmetro' }, ...camadas.flatMap((c) => [{ titulo: c.profundidade, tipo: 'numero' as const, centro: true }, { titulo: `Classe ${c.profundidade}`, centro: true }]), { titulo: 'Manual RS/SC 2016' }],
    linhas: t.linhas.map(([campo, nome, un, casas]) => [
      nome + (un ? ` (${un})` : ''),
      ...its.flatMap((it) => {
        const x = it[campo];
        return [x?.valor !== null && x?.valor !== undefined ? Number(x.valor.toFixed(casas ?? 2)) : null, x?.rotulo || x?.classe || ''];
      }),
      refTexto(its.map((it) => it[campo]?.ref ?? null).find(Boolean) ?? null),
    ]),
    cores: t.linhas.map(([campo]) => [
      null,
      ...its.flatMap((it) => {
        const c = it[campo]?.classe;
        const nv = c ? solo.NIVEL[c] : null;
        return [nv, nv];
      }),
      null,
    ]),
  }));
}
