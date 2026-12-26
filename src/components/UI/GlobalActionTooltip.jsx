import { useEffect, useState } from 'react';
import { speakMenuLabel, hablarAlPasar, cancelarAlPasar } from '../../hooks/useMenuSpeech';

// Cualquier elemento con `title` entra (26/09/2026): los contadores del Panel
// (■ 3, ● 9, ◆ 1) son <div title=…>, no botones, y su tooltip ni se dibujaba
// con este sistema ni se leía en voz alta.
// Títulos (03/11/2026, petición del usuario): h1–h3, legend y [data-speech-only] se leen al
// pasar el ratón, sin dibujar recuadro (el texto ya se ve).
const selector = '[data-speech-label], [title], button[aria-label], a[aria-label], [role="button"][aria-label], h1, h2, h3, legend, [data-speech-only]';
const esTitulo = (el) => el?.matches?.('h1, h2, h3, legend, [data-speech-only]') && !el.hasAttribute('title') && !el.dataset.speechLabel;
// Solo con data-speech-label (17/12/2026, petición del usuario: las opciones del menú no se leían, ni con el
// panel flotante del menú colapsado): se leen en voz alta, pero sin dibujar recuadro (el texto ya se ve).
const soloVoz = (el) => Boolean(el?.dataset?.speechLabel) && !el.hasAttribute('title') && !el.dataset.globalTooltipTitle
  && !el.dataset.tooltip && !el.getAttribute('aria-label');

export default function GlobalActionTooltip() {
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => {
    let activeTarget = null;

    // Si el control ya va envuelto en <Tooltip>, ese se encarga: dibuja y lee.
    // Sin esta salida se pintaban DOS tooltips a la vez, uno de cada sistema, y
    // la voz decia el texto largo del aria-label ademas del corto.
    const getTarget = (node) => {
      if (!(node instanceof Element)) return null;
      if (node.closest('[data-alkim-tooltip]')) return null;
      // data-sin-voz (26/12/2026): ni globo ni voz al pasar (p. ej. el altavoz de las respuestas de Clip, que ya lee al pulsarlo).
      if (node.closest('[data-sin-voz]')) return null;
      return node.closest(selector);
    };
    const getText = (target) => target?.dataset.globalTooltipTitle || target?.dataset.tooltip || target?.getAttribute('title') || target?.getAttribute('aria-label')
      || (esTitulo(target) ? String(target.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean)[0]?.slice(0, 80) : '')
      || target?.dataset.speechLabel || '';
    const restoreTitle = () => {
      if (activeTarget?.dataset.globalTooltipTitle) {
        activeTarget.setAttribute('title', activeTarget.dataset.globalTooltipTitle);
        delete activeTarget.dataset.globalTooltipTitle;
      }
      activeTarget = null;
    };
    const hide = () => {
      cancelarAlPasar();
      restoreTitle();
      setTooltip(null);
    };
    const show = (target, { conRaton = false } = {}) => {
      const text = getText(target);
      if (!text) return;
      if (activeTarget === target) return;
      if (activeTarget && activeTarget !== target) restoreTitle();
      activeTarget = target;
      if (target.hasAttribute('title')) {
        target.dataset.globalTooltipTitle = target.getAttribute('title');
        target.removeAttribute('title');
      }
      if (esTitulo(target) || soloVoz(target)) setTooltip(null);
      else {
        const rect = target.getBoundingClientRect();
        const top = Math.min(window.innerHeight - 36, Math.max(8, rect.bottom + 8));
        const left = Math.min(window.innerWidth - 12, Math.max(12, rect.left + (rect.width / 2)));
        setTooltip({ text, top, left });
      }
      // Con el ratón, la voz espera 1 s encima; si sale antes, no dice nada (03/11/2026).
      if (conRaton) hablarAlPasar(text);
      else speakMenuLabel(text);
    };
    const onPointerOver = (event) => {
      const target = getTarget(event.target);
      if (!target) { if (activeTarget) hide(); return; }
      show(target, { conRaton: true });
    };
    const onPointerOut = (event) => {
      const from = getTarget(event.target);
      const to = getTarget(event.relatedTarget);
      if (from && from !== to) hide();
    };
    const onFocus = (event) => show(getTarget(event.target));
    const onFocusOut = () => hide();

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      hide();
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerout', onPointerOut);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  if (!tooltip) return null;
  return (
    <div
      role="tooltip"
      className="fixed z-[9999] -translate-x-1/2 rounded bg-surface1 border border-border px-2 py-1 text-xs text-on-surface1 shadow-xl pointer-events-none"
      style={{ top: tooltip.top, left: tooltip.left }}
    >
      {tooltip.text}
    </div>
  );
}
