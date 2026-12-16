// Rolagem horizontal das tabelas em qualquer altura: cada tabela larga ganha uma barra de rolagem
// presa ao rodapé da tela (enquanto a tabela está visível), arraste com o mouse e roda do mouse/touchpad.
// Toque em celular e tablet usa a rolagem nativa. Vale para todas as tabelas (.tabela-wrap) do sistema.
const FEITO = 'rolagemPronta';

function preparar(wrap: HTMLElement) {
  if (wrap.dataset[FEITO]) return;
  wrap.dataset[FEITO] = '1';
  const barra = document.createElement('div');
  barra.className = 'barra-rolagem no-print';
  barra.setAttribute('aria-hidden', 'true');
  const miolo = document.createElement('div');
  barra.appendChild(miolo);
  wrap.after(barra);

  let sincronizando = false;
  const atualizar = () => {
    miolo.style.width = wrap.scrollWidth + 'px';
    const precisa = wrap.scrollWidth > wrap.clientWidth + 2;
    barra.style.display = precisa ? '' : 'none';
    wrap.classList.toggle('rolavel', precisa);
    barra.scrollLeft = wrap.scrollLeft;
  };
  barra.addEventListener('scroll', () => {
    if (sincronizando) return;
    sincronizando = true;
    wrap.scrollLeft = barra.scrollLeft;
    sincronizando = false;
  });
  wrap.addEventListener('scroll', () => {
    if (sincronizando) return;
    sincronizando = true;
    barra.scrollLeft = wrap.scrollLeft;
    sincronizando = false;
  });
  // roda do mouse sobre a barra move para os lados
  barra.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      wrap.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });
  // arrastar com o mouse (fora de campos, botões e links)
  let inicio: { x: number; left: number } | null = null;
  let arrastou = false;
  wrap.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || wrap.scrollWidth <= wrap.clientWidth + 2) return;
    if ((e.target as HTMLElement).closest('input, select, textarea, button, a, label, .combo')) return;
    inicio = { x: e.clientX, left: wrap.scrollLeft };
    arrastou = false;
  });
  window.addEventListener('mousemove', (e) => {
    if (!inicio) return;
    const dx = e.clientX - inicio.x;
    if (!arrastou && Math.abs(dx) < 6) return;
    arrastou = true;
    wrap.classList.add('arrastando');
    wrap.scrollLeft = inicio.left - dx;
    e.preventDefault();
  });
  window.addEventListener('mouseup', () => {
    inicio = null;
    wrap.classList.remove('arrastando');
  });
  // depois de arrastar, não dispara o clique na célula
  wrap.addEventListener('click', (e) => {
    if (arrastou) {
      e.stopPropagation();
      e.preventDefault();
      arrastou = false;
    }
  }, true);
  new ResizeObserver(atualizar).observe(wrap);
  const tabela = wrap.querySelector('table');
  if (tabela) new ResizeObserver(atualizar).observe(tabela);
  atualizar();
}

export function instalarRolagemTabelas() {
  const varrer = () => document.querySelectorAll<HTMLElement>('.tabela-wrap').forEach(preparar);
  varrer();
  let pendente = false;
  new MutationObserver(() => {
    if (pendente) return;
    pendente = true;
    requestAnimationFrame(() => {
      pendente = false;
      varrer();
      // barras de tabelas que saíram da tela
      document.querySelectorAll<HTMLElement>('.barra-rolagem').forEach((b) => {
        if (!b.previousElementSibling?.classList.contains('tabela-wrap')) b.remove();
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
}
