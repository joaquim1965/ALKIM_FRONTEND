/**
 * SelectLista — desplegable propio que NUNCA se sale de la ventana (06/10/2026).
 *
 * La lista de un <select> del navegador la pinta el sistema y no se le puede
 * limitar la altura: con muchas opciones bajaba fuera de la pantalla. Aquí la
 * lista se abre hacia abajo (o hacia arriba si abajo no cabe), se limita al
 * hueco que queda en la ventana y se desplaza con la barra o con la rueda.
 *
 * El ancho de la lista es el de su opción más larga (20/12/2026, petición del usuario), no el del campo.
 *
 * Teclado: flechas, Inicio/Fin, Re Pág/Av Pág, Intro o Espacio para elegir,
 * Esc para cerrar, y escribir letras salta a la opción que empieza así.
 *
 *   <SelectLista id="x" value={v} onChange={setV} opciones={[{ value: '', label: 'Todos' }, ...]} />
 *
 * Una opción puede llevar `resumen`: es lo que se ve con el desplegable CERRADO (p. ej. la ruta
 * entera «Contrato de alquiler › Plantillas»); la lista abierta sigue enseñando `label` (22/11/2026).
 *
 * `buscador` (23/12/2026, petición del usuario): la primera fila de la lista abierta es un campo de texto; al teclear
 * solo quedan las opciones que contienen ese texto (sin distinguir mayúsculas ni acentos). Flechas e Intro siguen valiendo.
 *
 * Y `icono` (04/12/2026): algo que se pinta delante del texto, en la lista y en el botón
 * (p. ej. el círculo con la letra del grupo en Terceros). La búsqueda por letras sigue usando `label`.
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { speakMenuLabel, hablarAlPasar, cancelarAlPasar } from '../../hooks/useMenuSpeech';
import { ajustarLista } from '../../utils/listaDesplegable';

const normal = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function SelectLista({ id, value, onChange, opciones = [], className = '', ariaLabel, disabled = false, buscador = false, textoBuscar = 'Buscar…' }) {
  const auto = useId();
  const idLista = `${id || auto}-lista`;
  const boton = useRef(null);
  const lista = useRef(null);
  const busqueda = useRef({ texto: '', hasta: 0 });
  const [abierta, setAbierta] = useState(false);
  const [activa, setActiva] = useState(0);
  const [pos, setPos] = useState(null);
  const [filtro, setFiltro] = useState('');
  const campo = useRef(null);
  // Índices (en `opciones`) de las que se ven: todas, o las que contienen el texto del buscador.
  const visibles = opciones.map((_, i) => i).filter((i) => !buscador || !filtro.trim() || normal(opciones[i].label).includes(normal(filtro.trim())));

  const elegida = Math.max(0, opciones.findIndex((o) => String(o.value) === String(value)));

  const colocar = () => {
    const r = boton.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ left: r.left, top: r.top, bottom: r.bottom });
  };

  const abrir = () => { if (disabled) return; conRaton.current = false; setFiltro(''); setActiva(elegida); colocar(); setAbierta(true); };
  const cerrar = (devolverFoco = true) => { setAbierta(false); if (devolverFoco) boton.current?.focus(); };
  const elegir = (i) => { const o = opciones[i]; if (o && !o.disabled) onChange?.(o.value); cerrar(); };

  // Recolocar al hacer scroll o cambiar el tamaño; cerrar al pulsar fuera.
  useEffect(() => {
    if (!abierta) return undefined;
    const fuera = (e) => { if (!boton.current?.contains(e.target) && !lista.current?.contains(e.target)) cerrar(false); };
    const mover = (e) => { if (lista.current?.contains(e.target)) return; colocar(); };
    document.addEventListener('mousedown', fuera);
    window.addEventListener('resize', colocar);
    window.addEventListener('scroll', mover, true);
    return () => { document.removeEventListener('mousedown', fuera); window.removeEventListener('resize', colocar); window.removeEventListener('scroll', mover, true); };
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  // Voz (03/11/2026, petición del usuario): al moverse por la lista (flechas, ratón, letras) se lee
  // deprisa la opción en la que se está. Una pausa corta: al pasar rápido solo se lee donde se para.
  // Con el ratón (04/11/2026, petición del usuario): solo si se queda 1 s sobre la fila.
  const conRaton = useRef(false);
  useEffect(() => {
    if (!abierta) { cancelarAlPasar(); return undefined; }
    if (conRaton.current) { hablarAlPasar(opciones[activa]?.label); return undefined; }
    const reloj = window.setTimeout(() => speakMenuLabel(opciones[activa]?.label, { rapido: true }), 120);
    return () => window.clearTimeout(reloj);
  }, [abierta, activa]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sitio, ancho y alto de la lista, antes de que se vea.
  useLayoutEffect(() => { if (abierta && pos && lista.current) ajustarLista(lista.current, pos); }, [abierta, pos, opciones]);

  // Con buscador: el cursor va al campo al abrir, y al teclear se marca la primera opción que queda.
  useEffect(() => { if (abierta && buscador) campo.current?.focus(); }, [abierta, buscador]);
  useEffect(() => { if (buscador && abierta && visibles.length && !visibles.includes(activa)) setActiva(visibles[0]); }, [filtro]); // eslint-disable-line react-hooks/exhaustive-deps

  // La opción activa siempre a la vista.
  useLayoutEffect(() => {
    if (!abierta) return;
    lista.current?.querySelector(`[data-i="${activa}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [abierta, activa, pos]);

  const mover = (d) => setActiva((a) => {
    if (!visibles.length) return a;
    const k = Math.max(0, visibles.indexOf(a));
    return visibles[Math.min(visibles.length - 1, Math.max(0, k + d))];
  });
  // Teclas del campo del buscador: flechas, páginas, Intro, Esc y Tab mueven o eligen; lo demás se escribe.
  const tecladoBuscador = (e) => {
    conRaton.current = false;
    const pagina = Math.max(1, Math.floor((lista.current?.clientHeight || 300) / 36));
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); mover(1); break;
      case 'ArrowUp': e.preventDefault(); mover(-1); break;
      case 'PageDown': e.preventDefault(); mover(pagina); break;
      case 'PageUp': e.preventDefault(); mover(-pagina); break;
      case 'Enter': e.preventDefault(); if (visibles.includes(activa)) elegir(activa); break;
      case 'Escape': e.preventDefault(); cerrar(); break;
      case 'Tab': cerrar(false); break;
      default:
    }
  };
  const teclado = (e) => {
    if (disabled) return;
    conRaton.current = false;
    if (!abierta) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); abrir(); }
      return;
    }
    const pagina = Math.max(1, Math.floor((lista.current?.clientHeight || 300) / 36));
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); mover(1); break;
      case 'ArrowUp': e.preventDefault(); mover(-1); break;
      case 'PageDown': e.preventDefault(); mover(pagina); break;
      case 'PageUp': e.preventDefault(); mover(-pagina); break;
      case 'Home': e.preventDefault(); setActiva(visibles[0] ?? 0); break;
      case 'End': e.preventDefault(); setActiva(visibles[visibles.length - 1] ?? 0); break;
      case 'Enter': case ' ': e.preventDefault(); elegir(activa); break;
      case 'Escape': e.preventDefault(); cerrar(); break;
      case 'Tab': cerrar(false); break;
      default:
        if (e.key.length === 1) {
          const ahora = Date.now();
          const b = busqueda.current;
          b.texto = (ahora < b.hasta ? b.texto : '') + e.key.toLowerCase(); b.hasta = ahora + 700;
          const i = opciones.findIndex((o) => String(o.label).toLowerCase().startsWith(b.texto));
          if (i >= 0) setActiva(i);
        }
    }
  };

  return (
    <>
      <button
        ref={boton} id={id} type="button" disabled={disabled}
        role="combobox" aria-haspopup="listbox" aria-expanded={abierta} aria-controls={idLista} aria-label={ariaLabel}
        aria-activedescendant={abierta ? `${idLista}-${activa}` : undefined}
        onClick={() => (abierta ? cerrar() : abrir())} onKeyDown={teclado}
        className={`flex items-center gap-3 text-left ${className}`}
      >
        <ChevronDown size={16} strokeWidth={2.5} className={`shrink-0 transition-transform ${abierta ? 'rotate-180' : ''}`} aria-hidden="true" />
        {opciones[elegida]?.icono}
        <span className="min-w-0 flex-1 truncate">{opciones[elegida]?.resumen ?? opciones[elegida]?.label}</span>
      </button>
      {abierta && pos && createPortal(
        <ul
          ref={lista} id={idLista} role="listbox" tabIndex={-1}
          style={{ position: 'fixed', zIndex: 1000 }}
          className="custom-scrollbar overscroll-contain rounded-xl border border-border bg-background py-1 text-sm font-bold text-on-background shadow-2xl"
        >
          {buscador && (
            <li role="presentation" className="sticky top-0 z-10 bg-background px-2 pb-1 pt-1">
              <input ref={campo} type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} onKeyDown={tecladoBuscador}
                placeholder={textoBuscar} aria-label={textoBuscar} aria-controls={idLista} aria-activedescendant={`${idLista}-${activa}`}
                className="input-base h-8 w-full rounded-lg border border-border bg-background px-2 text-sm font-bold text-on-background" />
            </li>
          )}
          {buscador && !visibles.length && <li role="presentation" className="select-text px-4 py-2">—</li>}
          {visibles.map((i) => opciones[i]).map((o, k) => { const i = visibles[k]; return (
            <li
              key={`${o.value}-${i}`} id={`${idLista}-${i}`} data-i={i} role="option" aria-selected={i === elegida} aria-disabled={o.disabled || undefined}
              onMouseEnter={() => { conRaton.current = true; setActiva(i); }} onMouseLeave={cancelarAlPasar} onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(i)}
              // La opción elegida (08/12/2026, petición del usuario): fondo azul del tema (primary) en lugar de subrayada.
              className={`flex cursor-pointer items-center gap-2 px-4 py-2 ${i === elegida ? 'bg-primary font-black text-on-primary' : (i === activa ? 'bg-surface-hover text-on-surface-hover' : '')} ${i === elegida && i === activa ? 'ring-2 ring-inset ring-current' : ''} ${o.disabled ? 'opacity-60' : ''}`}
            >
              {o.icono}
              <span>{o.label}</span>
            </li>
          ); })}
        </ul>,
        document.body,
      )}
    </>
  );
}
