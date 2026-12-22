// Classificação do adjuvante: várias funções ao mesmo tempo (antideriva, óleo mineral…) e outras digitadas pelo produtor.
import { useState } from 'react';
import { CLASSES_ADJUVANTE, funcoesAdjuvante, linhasCompra } from '@agro/shared';
import { useApp } from '../state.tsx';

/** Funções já usadas nas compras da propriedade (inclui as digitadas pelo produtor). */
export function useFuncoesAdjuvante() {
  const { db } = useApp();
  const usadas = linhasCompra(db)
    .filter((l) => l.categoria === 'Adjuvantes')
    .flatMap((l) => funcoesAdjuvante(l.classificacao));
  const extras = [...new Set(usadas)].filter((f) => !CLASSES_ADJUVANTE.some((c) => c.toLowerCase() === f.toLowerCase())).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  // "Outros" fica no fim, depois das classificações criadas pelo produtor
  return [...CLASSES_ADJUVANTE.filter((c) => c !== 'Outros'), ...extras, 'Outros'];
}

export function FuncoesAdjuvante(props: { value: string[]; onChange: (v: string[]) => void; rotulo?: string }) {
  const opcoes = useFuncoesAdjuvante();
  const [nova, setNova] = useState('');
  const todas = [...opcoes, ...props.value.filter((v) => !opcoes.includes(v))];
  const alternar = (f: string) => props.onChange(props.value.includes(f) ? props.value.filter((x) => x !== f) : [...props.value, f]);
  const adicionar = () => {
    const t = nova.trim().replace(/;/g, ',');
    if (!t) return;
    if (!props.value.some((v) => v.toLowerCase() === t.toLowerCase())) props.onChange([...props.value, t]);
    setNova('');
  };
  return (
    <fieldset className="funcoes-adjuvante">
      <legend>
        {props.rotulo ?? 'Classificação do adjuvante'} ({props.value.length})
      </legend>
      <div className="funcoes-lista">
        {todas.map((f) => (
          <label key={f} className={props.value.includes(f) ? 'marcada' : ''}>
            <input type="checkbox" checked={props.value.includes(f)} onChange={() => alternar(f)} />
            {f}
          </label>
        ))}
      </div>
      <div className="funcoes-nova">
        <input
          aria-label="Nova classificação"
          placeholder="Outra classificação…"
          value={nova}
          onChange={(e) => setNova(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              adicionar();
            }
          }}
        />
        <button type="button" className="btn texto" onClick={adicionar} disabled={!nova.trim()}>
          Adicionar
        </button>
      </div>
    </fieldset>
  );
}
