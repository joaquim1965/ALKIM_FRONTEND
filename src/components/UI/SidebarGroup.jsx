/**
 * UI/SidebarGroup.jsx
 *
 * Grupo colapsable dentro del Sidebar.
 * Soporta iconos y sub-items.
 *
 * Menú colapsado (17/12/2026, petición del usuario): al pulsar el icono de un grupo con el menú estrecho se abre a
 * su derecha un panel flotante con el nombre del grupo y sus opciones, para ir a la página sin desplegar el menú.
 *   · Se cierra al elegir una opción, al pulsar fuera, con Escape (vuelve el foco al icono) o al cambiar de página.
 *   · Con el teclado: al abrirse, el foco va a la primera opción; ↑ ↓ pasan de una a otra.
 *   · Voz: al pulsar el icono se dice el nombre del grupo y cada opción al pasar el ratón (1 s) o al llegar con el
 *     teclado (GlobalActionTooltip lee los data-speech-label sin dibujar recuadro).
 *   · El icono del grupo de la página en la que estás queda marcado también con el menú colapsado.
 * El panel va en un portal (fuera del menú) para que no lo recorte el desplazamiento de la barra lateral.
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';

/** Rutas (`to`) de los sub-items, para saber si la página actual es de este grupo. */
const rutasDe = (children) => React.Children.toArray(children).map((c) => c?.props?.to).filter(Boolean);

export const SidebarGroup = ({
    icon,
    label,
    children,
    collapsed = false,
    defaultOpen = false
}) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    const [flotante, setFlotante] = useState(null);   // { top, left } con el panel abierto
    const boton = useRef(null);
    const panel = useRef(null);
    const { pathname } = useLocation();
    const activo = rutasDe(children).some((r) => pathname === r || pathname.startsWith(`${r}/`));

    const toggle = (e) => {
        if (collapsed) {
            if (flotante) { setFlotante(null); return; }
            const caja = boton.current.getBoundingClientRect();
            // Que no se salga por abajo: si el grupo está muy abajo, el panel sube lo que haga falta.
            const alto = 48 + React.Children.count(children) * 32;
            // Con el teclado (detail 0) el foco va a la primera opción; con el ratón no, para que la voz diga primero
            // el nombre del grupo (al pulsar) y luego cada opción al pasar por encima (17/12/2026).
            setFlotante({ top: Math.max(8, Math.min(caja.top, window.innerHeight - alto - 8)), left: caja.right + 6, teclado: e?.detail === 0 });
            return;
        }
        setIsOpen(!isOpen);
    };

    // Cerrar el panel: al cambiar de página, al expandir el menú, al pulsar fuera o con Escape.
    useEffect(() => { setFlotante(null); }, [pathname, collapsed]);
    useEffect(() => {
        if (!flotante) return undefined;
        const fuera = (e) => {
            if (panel.current?.contains(e.target) || boton.current?.contains(e.target)) return;
            setFlotante(null);
        };
        const tecla = (e) => {
            if (e.key === 'Escape') { setFlotante(null); boton.current?.focus(); return; }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const enlaces = [...(panel.current?.querySelectorAll('a') || [])];
            if (!enlaces.length) return;
            e.preventDefault();
            const i = enlaces.indexOf(document.activeElement);
            const j = e.key === 'ArrowDown' ? (i + 1) % enlaces.length : (i <= 0 ? enlaces.length - 1 : i - 1);
            enlaces[j].focus();
        };
        document.addEventListener('mousedown', fuera);
        document.addEventListener('keydown', tecla);
        // Al abrirse, el foco a la primera opción (o a la de la página actual).
        if (flotante.teclado) window.setTimeout(() => (panel.current?.querySelector('a.active') || panel.current?.querySelector('a'))?.focus(), 0);
        return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); };
    }, [flotante]);

    return (
        <div className="flex flex-col">
            {/* Header del grupo */}
            <button
                ref={boton}
                onClick={toggle}
                className={`
                    w-full px-4 py-3 flex items-center gap-4 transition-all duration-200
                    hover:bg-navbar-hover hover:text-on-navbar-hover text-on-navbar
                    ${collapsed ? 'justify-center' : 'justify-start'}
                    ${collapsed && (activo || flotante) ? 'bg-navbar-hover text-on-navbar-hover border-r-4 border-tab-indicator' : ''}
                `}
                title={collapsed ? label : ''}
                data-speech-label={label}
                aria-expanded={collapsed ? Boolean(flotante) : isOpen}
                aria-haspopup={collapsed ? 'true' : undefined}
            >
                {/* Flecha a la izquierda, dentro del título (05/10/2026, petición del usuario). */}
                <div className="flex items-center gap-3 min-w-0">
                    {!collapsed && (
                        <span className="shrink-0" aria-hidden="true">
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </span>
                    )}
                    <span className="shrink-0">{icon}</span>
                    {!collapsed && <span className="font-medium truncate">{label}</span>}
                </div>
            </button>

            {/* Sub-items (solo si no está colapsado y está abierto) */}
            {isOpen && !collapsed && (
                <div className="bg-navbar-hover/20 flex flex-col animate-in slide-in-from-top-1 duration-200">
                    {children}
                </div>
            )}

            {/* Panel flotante con el menú colapsado (17/12/2026). Elegir una opción lo cierra. */}
            {collapsed && flotante && createPortal(
                <nav ref={panel} aria-label={label}
                    style={{ top: flotante.top, left: flotante.left }}
                    onClick={(e) => { if (e.target.closest('a')) setFlotante(null); }}
                    className="fixed z-[60] w-max max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border bg-navbar py-1 text-on-navbar shadow-xl animate-in fade-in duration-150">
                    <p className="select-text border-b border-border px-4 py-2 text-sm font-black">{label}</p>
                    <div className="flex flex-col py-1">{children}</div>
                </nav>,
                document.body
            )}
        </div>
    );
};

export default SidebarGroup;
