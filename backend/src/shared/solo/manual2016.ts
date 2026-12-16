// Dados técnicos do Manual de Calagem e Adubação para os Estados do RS e de SC, 11ª edição (CQFS-RS/SC, 2016),
// publicado pela SBCS – Núcleo Regional Sul. Cada tabela traz a página e o número da tabela do manual.
// Este arquivo contém só dados: correções futuras do manual são feitas aqui, sem mexer no restante do código.
//
// Direitos: "É proibida a reprodução total ou parcial desta obra por qualquer meio sem a autorização prévia do
// NRS-RS/SC - SBCS" (p. 4). Uso comercial depende de autorização: contato@sbcs-nrs.org.br.

export const FONTE = 'CQFS-RS/SC (2016). Manual de calagem e adubação para os Estados do RS e de SC, 11ª ed. SBCS-NRS.';

export interface Ref {
  tabela: string;
  pagina: number;
}
export type Classe = 'Muito baixo' | 'Baixo' | 'Médio' | 'Alto' | 'Muito alto';

/** Classe textural pelo teor de argila — Tabela 6.1, p. 91. */
export const ARGILA = { ref: { tabela: '6.1', pagina: 91 }, limites: [20, 40, 60] as const }; // ≤20 → 4; 21–40 → 3; 41–60 → 2; >60 → 1

/** Matéria orgânica (%) — Tabela 6.1, p. 91: ≤2,5 Baixo; 2,6–5,0 Médio; >5,0 Alto. */
export const MO = { ref: { tabela: '6.1', pagina: 91 }, baixo: 2.5, medio: 5.0 };

/** CTC pH 7 (cmolc/dm³) — Tabela 6.1, p. 91: ≤7,5 Baixa; 7,6–15 Média; 15,1–30 Alta; >30 Muito alta. */
export const CTC = { ref: { tabela: '6.1', pagina: 91 }, limites: [7.5, 15, 30] as const };

/** Fósforo Mehlich-1 (mg/dm³), grupo 2 (grãos e pastagens) — Tabela 6.4, p. 94. Limites superiores de MB, B, M e A por classe de argila. */
export const FOSFORO = {
  ref: { tabela: '6.4', pagina: 94 },
  porClasse: { 1: [3.0, 6.0, 9.0, 18.0], 2: [4.0, 8.0, 12.0, 24.0], 3: [6.0, 12.0, 18.0, 36.0], 4: [10.0, 20.0, 30.0, 60.0] } as Record<number, readonly number[]>,
};

/** Potássio Mehlich-1 (mg/dm³), grupo 2 — Tabela 6.9, p. 96. Limites superiores de MB, B, M e A por classe de CTC pH 7. */
export const POTASSIO = {
  ref: { tabela: '6.9', pagina: 96 },
  porCtc: [
    [20, 40, 60, 120], // CTC ≤ 7,5
    [30, 60, 90, 180], // 7,6–15
    [40, 80, 120, 240], // 15,1–30
    [45, 90, 135, 270], // > 30
  ] as readonly (readonly number[])[],
};

/** Ca, Mg (cmolc/dm³) e S (mg/dm³) — Tabela 6.11, p. 97: Baixo < limite inferior; Médio entre os limites (inclusive); Alto acima. */
export const CA = { ref: { tabela: '6.11', pagina: 97 }, faixa: [2.0, 4.0] as const };
export const MG = { ref: { tabela: '6.11', pagina: 97 }, faixa: [0.5, 1.0] as const };
export const ENXOFRE = { ref: { tabela: '6.11', pagina: 97 }, faixa: [2.0, 5.0] as const, leguminosas: 10 };

/** Micronutrientes (mg/dm³) — Tabela 6.12, p. 98. Boro: Baixo ≤0,1; Médio 0,2–0,3 (intervalo como impresso). Fe não é interpretado. */
export const MICRO = {
  ref: { tabela: '6.12', pagina: 98 },
  cu: [0.2, 0.4] as const,
  zn: [0.2, 0.5] as const,
  mn: [2.5, 5.0] as const,
  b: { baixoAte: 0.1, medio: [0.2, 0.3] as const },
};

/** Índice SMP → t/ha de calcário PRNT 100% (camada 0–20 cm) para pH 5,5 / 6,0 / 6,5 — Tabela 5.2, p. 70. */
export const SMP = {
  ref: { tabela: '5.2', pagina: 70 },
  tabela: [
    [4.4, 15.0, 21.0, 29.0], [4.5, 12.5, 17.3, 24.0], [4.6, 10.9, 15.1, 20.0], [4.7, 9.6, 13.3, 17.5], [4.8, 8.5, 11.9, 15.7],
    [4.9, 7.7, 10.7, 14.2], [5.0, 6.6, 9.9, 13.3], [5.1, 6.0, 9.1, 12.3], [5.2, 5.3, 8.3, 11.3], [5.3, 4.8, 7.5, 10.4],
    [5.4, 4.2, 6.8, 9.5], [5.5, 3.7, 6.1, 8.6], [5.6, 3.2, 5.4, 7.8], [5.7, 2.8, 4.8, 7.0], [5.8, 2.3, 4.2, 6.3],
    [5.9, 2.0, 3.7, 5.6], [6.0, 1.6, 3.2, 4.9], [6.1, 1.3, 2.7, 4.3], [6.2, 1.0, 2.2, 3.7], [6.3, 0.8, 1.8, 3.1],
    [6.4, 0.6, 1.4, 2.6], [6.5, 0.4, 1.1, 2.1], [6.6, 0.2, 0.8, 1.6], [6.7, 0, 0.5, 1.2], [6.8, 0, 0.3, 0.8],
    [6.9, 0, 0.2, 0.5], [7.0, 0, 0, 0.2], [7.1, 0, 0, 0],
  ] as readonly (readonly number[])[],
  /** Solos pouco tamponados (SMP > 6,3) — p. 72: NC = a + b·MO + c·Al, para pH 5,5 / 6,0 / 6,5. */
  poucoTamponado: { ref: { tabela: 'equações p. 72', pagina: 72 }, ph55: [-0.653, 0.48, 1.937], ph60: [-0.516, 0.805, 2.435], ph65: [-0.122, 1.193, 2.713] },
};

/** Critérios de calagem para grãos — Tabela 5.3, p. 75 (texto p. 72–74). pH de referência 6,0 para os grãos. */
export const CALAGEM = {
  ref: { tabela: '5.3', pagina: 75 },
  phDecisao: 5.5,
  pdConsolidado: { fracao: 0.25, maxT: 5, excecaoV: 65, excecaoM: 10 },
  restricao: { m: 30 },
  prnt: { ref: { tabela: 'Cap. 8', pagina: 298 } },
};

export type CulturaManual = 'Soja' | 'Milho' | 'Milho para silagem' | 'Trigo' | 'Feijão' | 'Aveia branca' | 'Aveia preta' | 'Aveia (forragem)';
export type Anterior = 'Leguminosa' | 'Consorciação ou pousio' | 'Gramínea';

export interface TabelaCultura {
  ref: Ref;
  /** Expectativa de referência (t/ha de grãos; silagem e forragem: t/ha de matéria seca). */
  referencia: number;
  unidadeRendimento: string;
  /** P₂O₅ e K₂O (kg/ha) por classe [MB, B, M, A, MA], 1º e 2º cultivo. "MA 2º" é "até" o valor. */
  p: { primeiro: readonly number[]; segundo: readonly number[] };
  k: { primeiro: readonly number[]; segundo: readonly number[] };
  incremento: { p: number; k: number };
  n?: {
    /** Classes de MO: limites superiores e doses (kg N/ha) por cultura anterior. */
    mo: readonly number[];
    doses: Partial<Record<Anterior, readonly (number | readonly [number, number])[]>> & { todas?: readonly (number | readonly [number, number])[] };
    incremento: Partial<Record<Anterior | 'todas', number>>;
    obs: string;
  };
  obs: string[];
}
const MO3 = [2.5, 5.0] as const;
const MO5 = [1.5, 2.5, 3.5, 4.5] as const; // <1,6; 1,6–2,5; 2,6–3,5; 3,6–4,5; >4,5

export const CULTURAS_MANUAL: Record<CulturaManual, TabelaCultura> = {
  Soja: {
    ref: { tabela: '6.1.18', pagina: 130 },
    referencia: 3,
    unidadeRendimento: 't/ha de grãos',
    p: { primeiro: [155, 95, 85, 45, 0], segundo: [95, 75, 45, 45, 45] },
    k: { primeiro: [155, 115, 105, 75, 0], segundo: [115, 95, 75, 75, 75] },
    incremento: { p: 15, k: 25 },
    obs: ['Nitrogênio: não recomendado (fixação biológica; inocular as sementes).', 'Enxofre: se S no solo < 10 mg/dm³, aplicar 20 kg/ha de S-SO₄.', 'Molibdênio: 12–25 g/ha nas sementes ou 25–50 g/ha foliar quando pH < 5,5.'],
  },
  Milho: {
    ref: { tabela: '6.1.14', pagina: 125 },
    referencia: 6,
    unidadeRendimento: 't/ha de grãos',
    p: { primeiro: [200, 140, 130, 90, 0], segundo: [140, 120, 90, 90, 90] },
    k: { primeiro: [140, 100, 90, 60, 0], segundo: [100, 80, 60, 60, 60] },
    incremento: { p: 15, k: 10 },
    n: {
      mo: MO3,
      doses: { Leguminosa: [70, 50, 40], 'Consorciação ou pousio': [80, 60, 40], Gramínea: [90, 70, 50] },
      incremento: { todas: 15 },
      obs: 'N na semeadura: 10–30 kg/ha (convencional) ou 20–40 kg/ha sobre gramínea / 10–20 kg/ha sobre leguminosa (plantio direto); o restante em cobertura entre V4 e V6. MO > 5%: até o valor indicado.',
    },
    obs: ['Ajustes de N do manual (p. 126–127): massa seca de leguminosa > 3 t/ha até −20 kg; gramínea > 4 t/ha +20 a 40 kg; população acima de 65 mil plantas +10 kg por 5 mil plantas.'],
  },
  'Milho para silagem': {
    ref: { tabela: '6.2.8', pagina: 149 },
    referencia: 12,
    unidadeRendimento: 't/ha de matéria seca',
    p: { primeiro: [220, 160, 150, 110, 110], segundo: [160, 140, 110, 110, 110] },
    k: { primeiro: [300, 260, 250, 220, 220], segundo: [260, 240, 220, 220, 220] },
    incremento: { p: 10, k: 20 },
    n: {
      mo: MO5,
      doses: { todas: [[160, 170], [150, 160], [140, 150], [130, 140], [120, 130]] },
      incremento: { todas: 15 },
      obs: 'Após leguminosa (> 3 t/ha de massa seca) ou nabo (> 4 t/ha): reduzir 20 a 30 kg N/ha. Muito alto: até o valor indicado (a tabela não zera o 1º cultivo).',
    },
    obs: ['Expectativa em toneladas de matéria seca por hectare.'],
  },
  Trigo: {
    ref: { tabela: '6.1.21', pagina: 132 },
    referencia: 3,
    unidadeRendimento: 't/ha de grãos',
    p: { primeiro: [155, 95, 85, 45, 0], segundo: [95, 75, 45, 45, 45] },
    k: { primeiro: [110, 70, 60, 30, 0], segundo: [70, 50, 30, 30, 30] },
    incremento: { p: 15, k: 10 },
    n: {
      mo: MO3,
      doses: { Leguminosa: [60, 40, 20], Gramínea: [80, 60, 20], 'Consorciação ou pousio': [80, 60, 20] },
      incremento: { Leguminosa: 20, Gramínea: 30, 'Consorciação ou pousio': 30 },
      obs: '15–20 kg N/ha na semeadura e o restante entre o afilhamento e o alongamento. Nas Missões, após soja, limitar a 40 kg N/ha.',
    },
    obs: [],
  },
  Feijão: {
    ref: { tabela: '6.1.11', pagina: 123 },
    referencia: 2,
    unidadeRendimento: 't/ha de grãos',
    p: { primeiro: [140, 80, 70, 30, 0], segundo: [80, 60, 30, 30, 30] },
    k: { primeiro: [120, 80, 70, 40, 0], segundo: [80, 60, 40, 40, 40] },
    incremento: { p: 15, k: 20 },
    n: { mo: MO3, doses: { todas: [70, 50, 30] }, incremento: { todas: 20 }, obs: 'Inocular; 10–20 kg N/ha na semeadura e o restante em cobertura entre V3 e V4.' },
    obs: [],
  },
  'Aveia branca': {
    ref: { tabela: '6.1.4', pagina: 117 },
    referencia: 3,
    unidadeRendimento: 't/ha de grãos',
    p: { primeiro: [155, 95, 85, 45, 0], segundo: [95, 75, 45, 45, 45] },
    k: { primeiro: [110, 70, 60, 30, 0], segundo: [70, 50, 30, 30, 30] },
    incremento: { p: 15, k: 10 },
    n: { mo: MO3, doses: { Leguminosa: [60, 40, 20], Gramínea: [80, 60, 20], 'Consorciação ou pousio': [80, 60, 20] }, incremento: { Leguminosa: 20, Gramínea: 30, 'Consorciação ou pousio': 30 }, obs: 'Mesmo critério do trigo.' },
    obs: [],
  },
  'Aveia preta': {
    ref: { tabela: '6.1.5', pagina: 118 },
    referencia: 3,
    unidadeRendimento: 't/ha de grãos',
    p: { primeiro: [155, 95, 85, 45, 0], segundo: [95, 75, 45, 45, 45] },
    k: { primeiro: [110, 70, 60, 30, 0], segundo: [70, 50, 30, 30, 30] },
    incremento: { p: 15, k: 10 },
    n: { mo: MO3, doses: { Leguminosa: [60, 40, 20], Gramínea: [80, 60, 20], 'Consorciação ou pousio': [80, 60, 20] }, incremento: { Leguminosa: 20, Gramínea: 30, 'Consorciação ou pousio': 30 }, obs: 'Mesmo critério do trigo.' },
    obs: [],
  },
  'Aveia (forragem)': {
    ref: { tabela: '6.2.2', pagina: 141 },
    referencia: 6,
    unidadeRendimento: 't/ha de matéria seca',
    p: { primeiro: [170, 110, 100, 60, 0], segundo: [110, 90, 60, 60, 60] },
    k: { primeiro: [140, 100, 90, 60, 0], segundo: [100, 80, 60, 60, 60] },
    incremento: { p: 10, k: 10 },
    n: { mo: MO5, doses: { todas: [[160, 180], [140, 160], [120, 140], [100, 120], [80, 100]] }, incremento: { todas: 30 }, obs: 'Após leguminosa, usar o menor valor da faixa. Se a forragem for cortada (feno, silagem), somar 20 kg K₂O por tonelada de matéria seca retirada.' },
    obs: ['Gramíneas de estação fria. Os sinais "≤" desta página não foram conferidos na imagem do manual.'],
  },
};

/** Correção total do solo (kg/ha), somar à manutenção — Tabela 6.1.1, p. 105. */
export const CORRECAO_TOTAL = { ref: { tabela: '6.1.1', pagina: 105 }, p: { 'Muito baixo': 160, Baixo: 80, Médio: 40 }, k: { 'Muito baixo': 120, Baixo: 60, Médio: 30 } };

/** Exportação de nutrientes pelos grãos (kg de P₂O₅ e K₂O por tonelada) — Tabela 6.1.3, p. 107. Só para adubação de reposição (teor muito alto). */
export const EXPORTACAO = {
  ref: { tabela: '6.1.3', pagina: 107 },
  porCultura: {
    Soja: { p: 14, k: 20 },
    Milho: { p: 8, k: 6 },
    Trigo: { p: 10, k: 6 },
    Feijão: { p: 10, k: 15 },
    'Aveia branca': { p: 7, k: 5 },
    'Aveia preta': { p: 7, k: 5 },
  } as Partial<Record<CulturaManual, { p: number; k: number }>>,
};
/** Culturas de grãos (capítulo 6.1), às quais se aplicam a correção total (Tabela 6.1.1) e as estratégias da Tabela 6.1.4. */
export const GRAOS: CulturaManual[] = ['Soja', 'Milho', 'Trigo', 'Feijão', 'Aveia branca', 'Aveia preta'];
/** Estratégias de correção de P e K — Tabela 6.1.4, p. 108, e texto p. 104–110. */
export const ESTRATEGIA = { ref: { tabela: '6.1.4', pagina: 108 } };

/** Adubação de manutenção dos grãos (kg/ha de P₂O₅ e K₂O) na expectativa de referência — Tabela 6.1.2, p. 106. */
export const MANUTENCAO = {
  ref: { tabela: '6.1.2', pagina: 106 },
  porCultura: {
    Soja: { p: 45, k: 75, referencia: 3, incP: 15, incK: 25 },
    Milho: { p: 90, k: 60, referencia: 6, incP: 15, incK: 10 },
    Trigo: { p: 45, k: 30, referencia: 3, incP: 15, incK: 10 },
    Feijão: { p: 30, k: 40, referencia: 2, incP: 15, incK: 20 },
    'Aveia branca': { p: 45, k: 30, referencia: 3, incP: 15, incK: 10 },
    'Aveia preta': { p: 45, k: 30, referencia: 3, incP: 15, incK: 10 },
  } as Partial<Record<CulturaManual, { p: number; k: number; referencia: number; incP: number; incK: number }>>,
};
