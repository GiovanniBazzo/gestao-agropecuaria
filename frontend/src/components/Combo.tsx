// Lista de seleção do Integrare (substitui o <datalist> do navegador).
// - A seta (ou o clique no campo) abre sempre a lista completa, mesmo com o campo preenchido.
// - Digitar filtra as opções só enquanto se digita; o valor escolhido não filtra a lista depois.
// - Escolher uma opção substitui a anterior. Abrir e fechar sem escolher mantém o valor.
// - Com `livre`, o texto digitado vira uma opção nova ao sair do campo ou apertar Enter.
import { useId, useRef, useState, type KeyboardEvent } from 'react';

export interface OpcaoCombo {
  valor: string;
  rotulo?: string;
  detalhe?: string;
}
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function Combo(props: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  opcoes: (string | OpcaoCombo)[];
  livre?: boolean;
  placeholder?: string;
  'aria-label'?: string;
  className?: string;
}) {
  const auto = useId();
  const id = props.id ?? 'combo' + auto;
  const opcoes: OpcaoCombo[] = props.opcoes.map((o) => (typeof o === 'string' ? { valor: o } : o)).filter((o, i, a) => o.valor && a.findIndex((x) => x.valor === o.valor) === i);
  const livre = props.livre ?? true;
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const visiveis = busca === null || busca.trim() === '' ? opcoes : opcoes.filter((o) => semAcento(`${o.rotulo ?? o.valor} ${o.detalhe ?? ''}`).includes(semAcento(busca.trim())));
  const rotulo = (v: string) => opcoes.find((o) => o.valor === v)?.rotulo ?? v;

  const abrir = () => {
    setAberto(true);
    setBusca(null);
    setAtivo(Math.max(0, opcoes.findIndex((o) => o.valor === props.value)));
  };
  const fechar = (confirmar: boolean) => {
    if (confirmar && busca !== null) {
      const t = busca.trim();
      const igual = opcoes.find((o) => semAcento(o.rotulo ?? o.valor) === semAcento(t) || semAcento(o.valor) === semAcento(t));
      if (igual) props.onChange(igual.valor);
      else if (t === '') props.onChange('');
      else if (livre) props.onChange(t);
      // sem opção livre, texto que não corresponde a nada é descartado (volta o valor anterior)
    }
    setAberto(false);
    setBusca(null);
    setAtivo(-1);
  };
  const escolher = (o: OpcaoCombo) => {
    props.onChange(o.valor);
    setAberto(false);
    setBusca(null);
    setAtivo(-1);
  };
  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!aberto) return abrir();
      const n = visiveis.length;
      if (!n) return;
      const prox = e.key === 'ArrowDown' ? (ativo + 1) % n : (ativo - 1 + n) % n;
      setAtivo(prox);
      lista.current?.children[prox]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      if (!aberto) return;
      e.preventDefault();
      if (ativo >= 0 && visiveis[ativo]) escolher(visiveis[ativo]);
      else fechar(true);
    } else if (e.key === 'Escape') {
      if (aberto) {
        e.preventDefault();
        fechar(false);
      }
    } else if (e.key === 'Tab') fechar(true);
  };

  return (
    <div
      className={'combo' + (aberto ? ' aberto' : '') + (props.className ? ' ' + props.className : '')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) fechar(true);
      }}
    >
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={aberto}
        aria-controls={id + '-lista'}
        aria-autocomplete="list"
        aria-label={props['aria-label']}
        autoComplete="off"
        placeholder={props.placeholder}
        value={busca ?? rotulo(props.value)}
        onChange={(e) => {
          setBusca(e.target.value);
          setAberto(true);
          // em campos livres, Enter confirma o texto digitado; as setas escolhem uma opção
          setAtivo(livre ? -1 : 0);
        }}
        onClick={() => !aberto && abrir()}
        onKeyDown={tecla}
      />
      <button
        type="button"
        className="combo-seta"
        tabIndex={-1}
        aria-label={aberto ? 'Fechar lista' : 'Abrir lista'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (aberto) fechar(false);
          else {
            abrir();
            input.current?.focus();
          }
        }}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {aberto && (
        <ul ref={lista} id={id + '-lista'} role="listbox" className="combo-lista">
          {visiveis.map((o, i) => (
            <li
              key={o.valor}
              role="option"
              aria-selected={o.valor === props.value}
              className={(i === ativo ? 'ativo ' : '') + (o.valor === props.value ? 'escolhido' : '')}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setAtivo(i)}
              onClick={() => escolher(o)}
            >
              <span>{o.rotulo ?? o.valor}</span>
              {o.detalhe && <small>{o.detalhe}</small>}
            </li>
          ))}
          {!visiveis.length && (
            <li className="combo-vazio" aria-disabled>
              {livre && busca?.trim() ? `Usar “${busca.trim()}” (nova opção)` : 'Nenhuma opção encontrada'}
            </li>
          )}
          {livre && busca?.trim() && visiveis.length > 0 && !visiveis.some((o) => semAcento(o.valor) === semAcento(busca.trim())) && (
            <li className="combo-vazio" onMouseDown={(e) => e.preventDefault()} onClick={() => fechar(true)}>
              Usar “{busca.trim()}” (nova opção)
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
