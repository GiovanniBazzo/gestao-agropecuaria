import { NUTRIENTES, MATERIAS_PRIMAS, composicaoDoProduto, fmt, has, type ItemCompra } from '@agro/shared';

type Nutr = { nome: string; pct: string };
const NA_LISTA = ['Ca', 'Mg', 'B', 'Zn', 'Cu', 'Mn', 'Mo', 'Fe', 'Ni', 'Co'];
const simbolo = (k: string) => NUTRIENTES.find((x) => x.chave === k)?.simbolo ?? k;

/** Matéria-prima e garantia do fertilizante (% em massa): N, P₂O₅, K₂O, Ca, Mg, S, micronutrientes e outros. */
export function ComposicaoFertilizante(props: { item: ItemCompra; indice: number; onChange: (patch: Partial<ItemCompra>) => void }) {
  const x = props.item;
  const lista: Nutr[] = x.micros ?? [];
  const pct = (nome: string) => lista.find((m) => m.nome === nome)?.pct ?? '';
  const setLista = (nome: string, v: string) => {
    const resto = lista.filter((m) => m.nome !== nome);
    const nova = has(v) ? [...resto, { nome, pct: v }] : resto;
    // ordem fixa: Ca, Mg, micros e depois os outros
    const ordem = (m: Nutr) => (NA_LISTA.includes(m.nome) ? NA_LISTA.indexOf(m.nome) : 100);
    props.onChange({ micros: nova.sort((a, b) => ordem(a) - ordem(b)) });
  };
  const outros = lista.filter((m) => !NA_LISTA.includes(m.nome));
  const setOutro = (i: number, patch: Partial<Nutr>) => {
    const fixos = lista.filter((m) => NA_LISTA.includes(m.nome));
    props.onChange({ micros: [...fixos, ...outros.map((m, j) => (j === i ? { ...m, ...patch } : m))] });
  };
  const campo = (rotulo: string, valor: string, mudar: (v: string) => void) => (
    <label className="mini nutr" key={rotulo}>
      <span>{rotulo}</span>
      <input aria-label={`${rotulo} (%) do produto ${props.indice + 1}`} type="number" inputMode="decimal" min={0} max={100} step="any" placeholder="%" value={valor} onChange={(e) => mudar(e.target.value)} />
    </label>
  );
  const mp = MATERIAS_PRIMAS.find((m) => m.nome === x.materiaPrima) ?? MATERIAS_PRIMAS.find((m) => m.padrao.test(x.materiaPrima ?? ''));
  const vazio = ![x.n, x.p, x.k, x.s].some(has) && !lista.length;
  const usarGarantia = () => {
    if (!mp) return;
    const c = mp.comp;
    props.onChange({
      n: c.n ? String(c.n) : '',
      p: c.p ? String(c.p) : '',
      k: c.k ? String(c.k) : '',
      s: c.s ? String(c.s) : '',
      micros: NA_LISTA.filter((k) => c[k]).map((k) => ({ nome: k, pct: String(c[k]) })),
    });
  };
  const reconhecido = has(x.produto) ? composicaoDoProduto(x.produto, x, x.materiaPrima) : null;
  const origem = reconhecido && { cadastro: 'garantia informada', formula: 'fórmula N-P-K do nome', 'materia-prima': 'garantia típica da matéria-prima', padrao: '' }[reconhecido.origem];
  return (
    <fieldset className="composicao-fert">
      <legend>Matérias-primas e composição nutricional</legend>
      <div className="linha-campos">
        <label className="mini largo">
          <span>Matéria-prima</span>
          <input
            aria-label={`Matéria-prima do produto ${props.indice + 1}`}
            list="materias-primas"
            placeholder="ex.: Cloreto de potássio, MAP, Ureia"
            value={x.materiaPrima ?? ''}
            onChange={(e) => props.onChange({ materiaPrima: e.target.value })}
          />
          <datalist id="materias-primas">
            {MATERIAS_PRIMAS.map((m) => (
              <option key={m.nome} value={m.nome} />
            ))}
            <option value="Formulado N-P-K (mistura)" />
          </datalist>
        </label>
        {mp && (
          <button type="button" className="btn texto" onClick={usarGarantia} title={Object.entries(mp.comp).map(([k, v]) => `${simbolo(k)} ${v}%`).join(' · ')}>
            {vazio ? 'Usar garantia típica' : 'Substituir pela garantia típica'} ({Object.entries(mp.comp).map(([k, v]) => `${simbolo(k)} ${v}%`).join(' · ')})
          </button>
        )}
      </div>
      <div className="nutr-grupo">
        <span className="nutr-titulo">Macronutrientes (%)</span>
        <div className="linha-campos">
          {campo('N', x.n ?? '', (v) => props.onChange({ n: v }))}
          {campo('P₂O₅', x.p ?? '', (v) => props.onChange({ p: v }))}
          {campo('K₂O', x.k ?? '', (v) => props.onChange({ k: v }))}
          {campo('Ca', pct('Ca'), (v) => setLista('Ca', v))}
          {campo('Mg', pct('Mg'), (v) => setLista('Mg', v))}
          {campo('S', x.s ?? '', (v) => props.onChange({ s: v }))}
        </div>
      </div>
      <div className="nutr-grupo">
        <span className="nutr-titulo">Micronutrientes (%)</span>
        <div className="linha-campos">{NA_LISTA.slice(2).map((k) => campo(k, pct(k), (v) => setLista(k, v)))}</div>
      </div>
      <div className="nutr-grupo">
        <span className="nutr-titulo">Outros nutrientes e componentes (%)</span>
        {outros.map((m, i) => (
          <div className="linha-campos" key={i}>
            <label className="mini">
              <span>Nome</span>
              <input aria-label={`Nome do outro nutriente ${i + 1}`} placeholder="ex.: Si, Na, Cl" value={m.nome} onChange={(e) => setOutro(i, { nome: e.target.value })} />
            </label>
            {campo('%', m.pct, (v) => setOutro(i, { pct: v }))}
            <button type="button" className="btn texto" onClick={() => props.onChange({ micros: lista.filter((y) => y !== m) })}>
              Remover
            </button>
          </div>
        ))}
        <button type="button" className="btn texto" onClick={() => props.onChange({ micros: [...lista, { nome: '', pct: '' }] })}>
          Adicionar outro nutriente
        </button>
      </div>
      <small className={reconhecido ? 'dica' : 'dica alerta-txt'}>
        {reconhecido
          ? `Composição usada nos cálculos (${origem}): ${Object.entries(reconhecido.teores).map(([k, v]) => `${simbolo(k)} ${fmt(v, 2)}%`).join(' · ')}.`
          : 'Sem composição: informe a garantia ou a matéria-prima para o produto entrar no cálculo da adubação.'}
      </small>
    </fieldset>
  );
}
