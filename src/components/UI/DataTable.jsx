/**
 * UI/DataTable.jsx
 *
 * COMPONENTE GENÉRICO DE TABLA CON FUNCIONALIDADES AVANZADAS
 *
 * CARACTERÍSTICAS:
 * ✅ Toolbar: botón añadir (+), filtro avanzado, buscador, contador
 * ✅ Cabeceras ordenables (sort tri-estado: asc → desc → sin orden)
 * ✅ Columnas reordenables con drag-and-drop
 * ✅ Separadores verticales entre columnas
 * ✅ Filas compactas
 * ✅ Acciones por fila en 2 filas: ver/editar / eliminar
 * ✅ Popover de confirmación de borrado (sin blur, posicionado junto al botón)
 * ✅ Boundary detection del popover en los 4 bordes de pantalla
 * ✅ Paginación completa: |◀ ‹ páginas › ▶|  + contador
 * ✅ Modal de filtros avanzados genérico (definido por props)
 *
 * USO:
 * import DataTable from '@/components/UI/DataTable';
 *
 * <DataTable
 *   columns={[
 *     { id: 'nombre', label: 'Nombre', sortField: 'nombre', render: (row) => <span>{row.nombre}</span> },
 *     { id: 'email',  label: 'Email',  sortField: 'email',  render: (row) => row.email },
 *   ]}
 *   data={users}
 *   keyField="uid"
 *   onAdd={() => setShowAddModal(true)}
 *   onView={(row) => setDetail(row)}
 *   onEdit={(row) => setEdit(row)}
 *   onDelete={(row) => deleteUser(row.uid)}
 *   searchFn={(row, q) => row.nombre.toLowerCase().includes(q)}
 *   filterFields={[
 *     { id: 'rol', label: 'Rol', type: 'select', options: [[1,'Usuario'],[2,'Admin']] },
 *   ]}
 *   filterFn={(row, f) => !f.rol || row.rol === parseInt(f.rol)}
 * />
 */

import React, { useState, useMemo, useRef } from 'react';
import {
    Plus, Filter, Search,
    ChevronUp, ChevronDown, ChevronsUpDown,
    ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
    GripVertical, Eye, Edit, Trash2, Settings, X as CloseIcon,
} from 'lucide-react';
import Button from './Button';
import Dropdown from './Dropdown';
import { speakMenuLabel } from '../../hooks/useMenuSpeech';

/**
 * Nombre de una fila para la voz (03/11/2026, petición del usuario): al pulsar Ver, Editar o
 * Eliminar se dice la acción y de qué fila, p. ej. «Editar Severo Ochoa». Lo da `nombreFila`
 * o, si no, el nombre/razón social de la fila. En MAYÚSCULAS se pasa a «Tipo Título» para que
 * la voz no lo deletree.
 */
const nombrePorDefecto = (r) => r?.razon_social || [r?.nombre, r?.apellidos].filter(Boolean).join(' ') || r?.descripcion || r?.codigo || '';
const legible = (t) => {
  const s = String(t || '').trim();
  return s && s === s.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(s) ? s.toLowerCase().replace(/(^|[\s·(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s;
};

// ============================================================================
// SORT ICON — tres estados: asc / desc / sin orden
// ============================================================================

const SortIcon = ({ state }) => {
    if (state === 'asc')  return <ChevronUp   size={12} className="shrink-0" style={{ color: 'var(--color-primary)' }} />;
    if (state === 'desc') return <ChevronDown size={12} className="shrink-0" style={{ color: 'var(--color-primary)' }} />;
    return <ChevronsUpDown size={12} className="text-secondary shrink-0" />;
};

// ============================================================================
// PAGINATION — primera / anterior / páginas / siguiente / última + contador
// ============================================================================

const Pagination = ({ total, page, perPage, onChange }) => {
    const totalPages = Math.ceil(total / perPage);
    if (totalPages <= 1) return null;

    const from = (page - 1) * perPage + 1;
    const to   = Math.min(page * perPage, total);

    const allPages = Array.from({ length: totalPages }, (_, i) => i + 1);
    const visible  = allPages.filter(p =>
        p === 1 || p === totalPages || (p >= page - 1 && p <= page + 1)
    );

    const btnCls = "p-1.5 rounded-md bg-surface2 border border-border text-on-surface2 hover:bg-surface-hover hover:text-on-surface-hover disabled:cursor-not-allowed transition-all";

    return (
        <div className="flex items-center gap-3 px-3 py-2 border-t border-border bg-surface1 flex-wrap">
            <div className="flex items-center gap-1">
                <button onClick={() => onChange(1)}            disabled={page === 1}          className={btnCls} title="Primera página"><ChevronsLeft  size={13}/></button>
                <button onClick={() => onChange(page - 1)}     disabled={page === 1}          className={btnCls} title="Anterior"><ChevronLeft    size={13}/></button>

                {visible.map((p, i) => {
                    const prev = visible[i - 1];
                    return (
                        <React.Fragment key={p}>
                            {prev && p - prev > 1 && <span className="px-1 text-xs text-secondary">…</span>}
                            <button onClick={() => onChange(p)}
                                className={`min-w-[26px] h-6 px-1 rounded-md text-xs font-medium border transition-all
                                    ${p === page
                                        ? 'bg-primary text-on-primary border-primary'
                                        : 'bg-surface2 border-border text-on-surface2 hover:bg-surface-hover hover:text-on-surface-hover'
                                    }`}>
                                {p}
                            </button>
                        </React.Fragment>
                    );
                })}

                <button onClick={() => onChange(page + 1)}     disabled={page === totalPages} className={btnCls} title="Siguiente"><ChevronRight   size={13}/></button>
                <button onClick={() => onChange(totalPages)}   disabled={page === totalPages} className={btnCls} title="Última página"><ChevronsRight size={13}/></button>
            </div>

            <span className="text-xs text-on-surface2">
                <span className="font-medium text-on-surface1">{from}–{to}</span> de{' '}
                <span className="font-medium text-on-surface1">{total}</span>
                <span className="mx-2 text-secondary">·</span>
                Pág. <span className="font-medium text-primary">{page}</span>
                {' '}/ <span className="font-medium text-on-surface1">{totalPages}</span>
            </span>
        </div>
    );
};

// ============================================================================
// DELETE CONFIRM POPOVER — posicionado junto al botón, sin blur
// ============================================================================

const DeletePopover = ({ row, pos, onConfirm, onClose }) => {
    const [deleting, setDeleting] = useState(false);

    // Boundary detection — 4 bordes
    const popW   = 220;
    const popH   = 88;
    const margin = 8;

    const left = Math.max(margin, Math.min(pos.left, window.innerWidth - popW - margin));

    const spaceBelow = window.innerHeight - pos.bottom;
    const spaceAbove = pos.top;
    let top;
    if (spaceBelow >= popH + margin)       top = pos.bottom + 6;
    else if (spaceAbove >= popH + margin)  top = pos.top - popH - 6;
    else top = spaceBelow >= spaceAbove ? window.innerHeight - popH - margin : margin;

    const handle = () => {
        setDeleting(true);
        setTimeout(() => { setDeleting(false); onConfirm(row); }, 700);
    };

    return (
        <>
            <div className="fixed inset-0 z-[69]" onClick={onClose} />
            <div style={{ position: 'fixed', top, left, zIndex: 70, width: popW }}
                className="bg-surface1 border border-border rounded-md shadow-2xl p-4 flex flex-col gap-3 animate-in zoom-in-95 duration-150">
                <p className="text-xs text-on-surface1 text-center leading-relaxed">
                    ¿Confirma que quiere eliminar el registro?
                </p>
                <div className="flex justify-center gap-2">
                    <Button variant="ghost" size="sm" onClick={onClose} disabled={deleting}>Cancelar</Button>
                    <button autoFocus onClick={handle} disabled={deleting}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-destructive
                            text-on-destructive text-xs font-semibold ring-2 ring-destructive
                            disabled:text-disabled disabled:cursor-not-allowed transition-all focus:outline-none">
                        {deleting
                            ? <><span className="w-3 h-3 border-2 border-on-destructive border-t-on-destructive rounded-full animate-spin"/> Eliminando…</>
                            : <><Trash2 size={11}/> Eliminar</>
                        }
                    </button>
                </div>
            </div>
        </>
    );
};

// ============================================================================
// FILTER MODAL — genérico por filterFields prop
// ============================================================================

const FilterModal = ({ filterFields = [], filters, onApply, onClose }) => {
    const [local, setLocal] = useState({ ...filters });

    const groupedFields = useMemo(() => {
        const groups = {};
        filterFields.forEach(f => {
            const cat = f.category || 'General';
            if (!groups[cat]) groups[cat] = [];
            groups[cat].push(f);
        });
        return groups;
    }, [filterFields]);

    const tabs = Object.keys(groupedFields);
    const hasTabs = tabs.length > 1;
    const [activeTab, setActiveTab] = useState(tabs[0] || 'General');

    const inputCls = "input-base w-full px-3 py-2 text-sm transition-all";

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-modal-backdrop/80 backdrop-blur-sm"
            onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="bg-surface1 border border-border rounded-xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200 overflow-hidden">
                {/* Cabecera Fija */}
                <div className="flex items-center justify-between p-4 border-b border-border bg-surface1 shrink-0 z-10">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                            <Filter size={16}/>
                        </div>
                        <div>
                            <h3 className="font-semibold text-on-background text-base">Filtros Avanzados</h3>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-surface-hover hover:text-on-surface-hover rounded-full transition-colors text-on-surface2">
                        <CloseIcon size={18}/>
                    </button>
                </div>

                {/* Contenido (Tabs + Campos) */}
                <div className="flex flex-1 overflow-hidden">
                    {/* Tabs Sidebar */}
                    {hasTabs && (
                        <div className="w-48 border-r border-border bg-surface2/30 p-4 overflow-y-auto hidden sm:block shrink-0">
                            <div role="tablist" className="tab-bar-vertical">
                                {tabs.map(tab => (
                                    <button
                                        key={tab}
                                        onClick={() => setActiveTab(tab)}
                                        role="tab" aria-selected={activeTab === tab}
                                        className={`tab-base w-full ${activeTab === tab ? 'tab-active' : ''}`}
                                    >
                                        {tab}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Campos */}
                    <div className="flex-1 overflow-y-auto px-6 py-6 custom-scrollbar bg-surface1">
                        {filterFields.length === 0 ? (
                            <p className="text-center text-sm text-on-surface2 mt-10">No hay filtros configurados.</p>
                        ) : (
                            <>
                                {hasTabs && <h4 className="text-lg font-bold mb-6 text-on-background border-b border-border pb-2 sm:hidden">{activeTab}</h4>}
                                <div className="space-y-4 max-w-2xl">
                                    {(groupedFields[activeTab] || []).map(field => (
                                        <div key={field.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-6 items-center">
                                            <div className="sm:col-span-1">
                                                <label className="text-sm font-semibold text-on-surface1">{field.label}</label>
                                            </div>
                                            <div className="sm:col-span-2">
                                                {field.type === 'select' ? (
                                                    <Dropdown
                                                        options={[
                                                            { value: '', label: 'Todos' },
                                                            ...(field.options || []).map(([v, l]) => ({ value: v, label: l }))
                                                        ]}
                                                        onSelect={(v) => setLocal({ ...local, [field.id]: v })}
                                                        selectedValue={local[field.id] ?? ''}
                                                        className="w-full"
                                                        triggerClassName="input-base w-full px-3 py-2 text-sm justify-between font-normal"
                                                        showChevron={true}
                                                        position="left"
                                                    />
                                                ) : (
                                                    <input
                                                        type={field.type || 'text'}
                                                        placeholder={field.placeholder || ''}
                                                        value={local[field.id] || ''}
                                                        onChange={e => setLocal({ ...local, [field.id]: e.target.value })}
                                                        className={inputCls}
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* Pie Fijo */}
                <div className="flex justify-end gap-3 p-4 border-t border-border bg-surface2/50 relative z-10 shrink-0">
                    <Button variant="ghost" onClick={() => { onApply({}); onClose(); }}>Limpiar Filtros</Button>
                    <Button variant="secondary" onClick={onClose}>Cancelar</Button>
                    <Button onClick={() => { onApply(local); onClose(); }}>Aplicar Filtros</Button>
                </div>
            </div>
        </div>
    );
};

// ============================================================================
// DATA TABLE — componente principal
// ============================================================================

/**
 * DataTable
 *
 * @param {Array}    columns       - [{id, label, sortField?, render}]
 * @param {Array}    data          - Filas de datos
 * @param {string}   keyField      - Campo clave única (default: 'id')
 * @param {number}   rowsPerPage   - Filas por página (default: 5)
 * @param {Function} searchFn      - (row, query) => bool
 * @param {Function} onAdd         - () => void
 * @param {Function} onView        - (row) => void
 * @param {Function} onEdit        - (row) => void
 * @param {Function} onDelete      - (row) => void  (llamado tras confirmar)
 * @param {Array}    filterFields  - [{id, label, type, options?, placeholder?}]
 * @param {Function} filterFn      - (row, filters) => bool
 * @param {Function} extraActions  - (row) => ReactNode  (acciones extra opcionales)
 * @param {string}   emptyMessage  - Texto cuando no hay resultados
 * @param {boolean}  sinBarra      - true = sin la fila de buscador y contador (04/10/2026)
 * @param {Function} nombreFila    - (row) => texto que dice la voz tras «Ver/Editar/Eliminar» (03/11/2026)
 * @param {string}   tableId       - nombre con el que se guarda el ancho de las columnas (24/11/2026); si falta, sale de los ids de las columnas
 * @param {Object}   defaultSort   - { field, dir: 'asc'|'desc' } orden con el que se abre la tabla (24/11/2026)
 *
 * Ancho de columnas (24/11/2026, petición del usuario): se arrastra el borde derecho de la
 * cabecera; el ancho queda guardado en este navegador (localStorage) y se recupera al volver a
 * entrar. Doble clic en el borde = volver al ancho automático.
 */
// Columna estrecha (04/12/2026): `estrecha: true` en la columna → ancho de 3 cifras, sin
// relleno lateral ni asa de arrastre (p. ej. la casilla «SEL» de Terceros).
const ANCHO_ESTRECHA = { width: 'calc(3ch + 0.5rem)', minWidth: 'calc(3ch + 0.5rem)', maxWidth: 'calc(3ch + 0.5rem)' };

export function DataTable({
    columns       = [],
    data          = [],
    keyField      = 'id',
    rowsPerPage   = 5,
    searchFn,
    onAdd,
    onView,
    onEdit,
    onDelete,
    filterFields  = [],
    filterFn,
    extraActions,
    emptyMessage  = 'Sin resultados',
    striped       = true,
    hoverable     = true,
    selectedId,               // si se pasa (aunque sea null), la tabla pinta su fila elegida y el clic no marca otra (31/12/2026)
    sinBarra      = false,
    nombreFila,
    tableId,
    defaultSort,
}) {
    const decir = (accion, row) => speakMenuLabel(`${accion} ${legible((nombreFila || nombrePorDefecto)(row))}`.trim());
    // ── Estado ────────────────────────────────────────────
    const [searchInput, setSearchInput] = useState('');
    const [sortField,   setSortField]   = useState(defaultSort?.field ?? null);
    const [sortDir,     setSortDir]     = useState(defaultSort?.field ? (defaultSort.dir || 'asc') : null);
    const [page,        setPage]        = useState(1);
    const [advFilters,  setAdvFilters]  = useState({});
    const [showFilter,  setShowFilter]  = useState(false);
    const [confirmDel,  setConfirmDel]  = useState(null);   // { row, pos }
    const [colOrder,    setColOrder]    = useState(columns.map(c => c.id));

    // ── Ancho de columnas guardado (24/11/2026) ──────────
    const claveAnchos = `alkim.tabla.anchos.${tableId || columns.map(c => c.id).join('|')}`;
    const [anchos, setAnchos] = useState(() => {
        try { return JSON.parse(localStorage.getItem(claveAnchos)) || {}; } catch { return {}; }
    });
    const thRefs = useRef({});

    // Sincronizar colOrder si columns cambia desde fuera
    const orderedCols = useMemo(() => {
        const map = Object.fromEntries(columns.map(c => [c.id, c]));
        return colOrder.map(id => map[id]).filter(Boolean);
    }, [colOrder, columns]);

    const tieneAcciones = Boolean(onView || onEdit || onDelete || extraActions);
    const ANCHO_ACCIONES = 48;
    // Solo se usan los anchos guardados si hay uno para CADA columna (si cambian las columnas, vuelve el ancho automático).
    const anchoFijo = orderedCols.length > 0 && orderedCols.every(c => Number(anchos[c.id]) > 0);
    const anchoTotal = (tieneAcciones ? ANCHO_ACCIONES : 0) + orderedCols.reduce((a, c) => a + Number(anchos[c.id] || 0), 0);

    // ── Drag-and-drop de columnas ─────────────────────────
    const dragId  = useRef(null);
    const overIdx = useRef(null);

    const onDragStart = (id) => { dragId.current = id; };
    const onDragOver  = (id) => { overIdx.current = id; };
    const onDrop      = () => {
        if (!dragId.current || dragId.current === overIdx.current) return;
        const next = [...colOrder];
        const from = next.indexOf(dragId.current);
        const to   = next.indexOf(overIdx.current);
        if (from < 0 || to < 0) return;
        next.splice(to, 0, next.splice(from, 1)[0]);
        setColOrder(next);
        dragId.current = null;
    };

    const guardarAnchos = (valor) => {
        setAnchos(valor);
        try {
            if (Object.keys(valor).length) localStorage.setItem(claveAnchos, JSON.stringify(valor));
            else localStorage.removeItem(claveAnchos);
        } catch { /* sin almacenamiento: el ancho vale solo para esta visita */ }
    };
    const iniciarAjuste = (e, id) => {
        e.preventDefault(); e.stopPropagation();
        // Al primer ajuste se fijan TODAS las columnas con su ancho actual: el resto no se mueve.
        const base = {};
        orderedCols.forEach(c => { base[c.id] = anchos[c.id] ?? Math.round(thRefs.current[c.id]?.getBoundingClientRect().width || 120); });
        const x0 = e.clientX; const w0 = base[id];
        const calcula = (ev) => ({ ...base, [id]: Math.max(50, Math.round(w0 + ev.clientX - x0)) });
        const mover = (ev) => setAnchos(calcula(ev));
        const soltar = (ev) => {
            window.removeEventListener('mousemove', mover);
            window.removeEventListener('mouseup', soltar);
            guardarAnchos(calcula(ev));
        };
        window.addEventListener('mousemove', mover);
        window.addEventListener('mouseup', soltar);
    };

    // ── Sort tri-estado ───────────────────────────────────
    const handleSort = (field) => {
        if (!field) return;
        if (sortField !== field)    { setSortField(field); setSortDir('asc');  }
        else if (sortDir === 'asc') { setSortDir('desc'); }
        else                        { setSortField(null);  setSortDir(null);   }
        setPage(1);
    };

    // ── Datos procesados ──────────────────────────────────
    const processed = useMemo(() => {
        const q = searchInput.toLowerCase();
        let list = data.filter(row => {
            const matchSearch = !q || (searchFn
                ? searchFn(row, q)
                : Object.values(row).some(v => String(v ?? '').toLowerCase().includes(q))
            );
            const matchFilter = !filterFn || filterFn(row, advFilters);
            return matchSearch && matchFilter;
        });
        if (sortField && sortDir) {
            list = [...list].sort((a, b) => {
                let va = a[sortField] ?? '', vb = b[sortField] ?? '';
                if (typeof va === 'string') va = va.toLowerCase();
                if (typeof vb === 'string') vb = vb.toLowerCase();
                if (va < vb) return sortDir === 'asc' ? -1 : 1;
                if (va > vb) return sortDir === 'asc' ?  1 : -1;
                return 0;
            });
        }
        return list;
    }, [data, searchInput, sortField, sortDir, advFilters, searchFn, filterFn]);

    const paginated = useMemo(() =>
        processed.slice((page - 1) * rowsPerPage, page * rowsPerPage),
    [processed, page, rowsPerPage]);

    const hasFilters = Object.values(advFilters).some(v => v !== '' && v != null);

    const handleSearch = (v) => { setSearchInput(v); setPage(1); };
    const handleApplyFilters = (f) => { setAdvFilters(f); setPage(1); };

    // ── Render ────────────────────────────────────────────
    return (
        <div className="flex flex-col gap-3">
            {/* Toolbar */}
            {!sinBarra && (
            <div className="bg-surface1 border border-border rounded-lg p-2 flex items-center gap-2 shadow-sm flex-wrap">

                {/* Añadir */}
                {onAdd && (
                    <button onClick={onAdd} title="Añadir"
                        className="w-8 h-8 rounded-full bg-surface2 border border-border text-on-surface2
                            flex items-center justify-center shrink-0
                            hover:bg-surface-hover hover:text-on-surface-hover active:scale-95 transition-all">
                        <Plus size={15} strokeWidth={2.5}/>
                    </button>
                )}

                {/* Filtro avanzado */}
                {filterFields.length > 0 && (
                    <button onClick={() => setShowFilter(true)} title="Filtros avanzados"
                        className={`relative w-8 h-8 rounded-full border flex items-center justify-center shrink-0 transition-all
                            ${hasFilters
                                ? 'bg-primary border-primary text-on-primary hover:bg-primary-hover'
                                : 'bg-surface2 border-border text-on-surface2 hover:bg-surface-hover hover:text-on-surface-hover'
                            }`}>
                        <Filter size={13}/>
                        {hasFilters && <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-success"/>}
                    </button>
                )}

                {/* Separador */}
                {(onAdd || filterFields.length > 0) && (
                    <div className="w-px h-5 bg-border shrink-0"/>
                )}

                {/* Buscador */}
                <input type="text" placeholder="Buscar..."
                    value={searchInput} onChange={e => handleSearch(e.target.value)}
                    className="input-base w-40 md:w-52 px-3 py-1.5 text-sm transition-all"/>

                {/* Contador */}
                <span className="text-xs text-on-surface2 font-medium whitespace-nowrap shrink-0">
                    {processed.length} {processed.length === 1 ? 'registro' : 'registros'}
                </span>
            </div>
            )}

            {/* Tabla */}
            <div className="bg-surface1 border border-border rounded-lg shadow-sm overflow-hidden">
                <div className="overflow-x-auto custom-scrollbar relative">
                    <table data-marca-propia={selectedId !== undefined || undefined} className={anchoFijo ? '' : 'w-full min-w-max table-auto'}
                        style={anchoFijo ? { tableLayout: 'fixed', width: anchoTotal } : undefined}>
                        {anchoFijo && (
                            <colgroup>
                                {tieneAcciones && <col style={{ width: ANCHO_ACCIONES }} />}
                                {orderedCols.map(c => <col key={c.id} style={{ width: anchos[c.id] }} />)}
                            </colgroup>
                        )}
                        <thead>
                            <tr className="uppercase tracking-wider border-b border-border font-bold"
                                style={{ backgroundColor: 'var(--color-table-header)', color: 'var(--color-on-table-header)' }}>
                                {/* Columna de acciones fija */}
                                {(onView || onEdit || onDelete || extraActions) && (
                                    <th className="px-3 py-2 text-center border-r border-border w-12 shrink-0"
                                        style={{ color: 'var(--color-on-table-header)' }}>
                                        <div className="flex justify-center items-center h-full">
                                            <Settings size={14}/>
                                        </div>
                                    </th>
                                )}

                                {/* Cabeceras arrastrables */}
                                {orderedCols.map((col, idx) => (
                                    <th key={col.id}
                                        ref={(el) => { thRefs.current[col.id] = el; }}
                                        draggable
                                        onDragStart={() => onDragStart(col.id)}
                                        onDragOver={e => { e.preventDefault(); onDragOver(col.id); }}
                                        onDrop={onDrop}
                                        onClick={() => handleSort(col.sortField)}
                                        className={`relative ${col.estrecha ? 'px-1 text-center' : 'px-4'} py-2 font-bold whitespace-nowrap border-b border-border ${anchoFijo ? 'overflow-hidden' : ''}
                                            outline-none select-none transition-colors
                                            ${col.sortField ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}
                                            ${idx < orderedCols.length - 1 ? 'border-r' : ''}
                                            group`}
                                        style={{ color: sortField === col.sortField ? 'var(--color-on-table-header-active)' : 'var(--color-on-table-header)', ...(col.estrecha ? ANCHO_ESTRECHA : {}) }}>
                                        <span className="inline-flex items-center gap-2">
                                            {!col.estrecha && <GripVertical size={10} className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"/>}
                                            {col.label}
                                            {col.sortField && (
                                                <SortIcon state={sortField === col.sortField ? sortDir : null}/>
                                            )}
                                        </span>
                                        <span draggable={false} onMouseDown={(e) => iniciarAjuste(e, col.id)} onClick={(e) => e.stopPropagation()}
                                            onDoubleClick={(e) => { e.stopPropagation(); guardarAnchos({}); }}
                                            title="Arrastra para cambiar el ancho. Doble clic: ancho automático."
                                            className="absolute right-0 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-white/30" />
                                    </th>
                                ))}
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-border">
                            {paginated.length === 0 ? (
                                <tr>
                                    <td colSpan={(onView || onEdit || onDelete || extraActions ? 1 : 0) + orderedCols.length} className="text-center py-12" style={{ color: 'var(--color-on-table-row)' }}>
                                        <Search size={26} className="mx-auto mb-2 text-disabled"/>
                                        <p className="text-sm">{emptyMessage}</p>
                                    </td>
                                </tr>
                            ) : paginated.map((row, idx) => {
                                const isSelected = selectedId != null && row[keyField] === selectedId;
                                const isStriped = striped && idx % 2 === 1;
                                
                                // Determinar colores base según estado
                                let bgColor = 'var(--color-table-row)';
                                let textColor = 'var(--color-on-table-row)';
                                
                                if (isSelected) {
                                    bgColor = 'var(--color-table-row-selected)';
                                    textColor = 'var(--color-on-table-row-selected)';
                                } else if (isStriped) {
                                    bgColor = 'var(--color-table-row-striped)';
                                    textColor = 'var(--color-on-table-row-striped)';
                                }

                                return (
                                    <tr key={row[keyField]} 
                                        className="transition-colors duration-100 group"
                                        style={{ 
                                            backgroundColor: bgColor,
                                            color: textColor
                                        }}
                                        onMouseEnter={(e) => {
                                            if (hoverable) {
                                                e.currentTarget.style.backgroundColor = 'var(--color-table-row-hover)';
                                                e.currentTarget.style.color = 'var(--color-on-table-row-hover)';
                                            }
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.backgroundColor = bgColor;
                                            e.currentTarget.style.color = textColor;
                                        }}
                                    >

                                        {/* Acciones */}
                                        {(onView || onEdit || onDelete || extraActions) && (
                                            <td className="px-2 py-1 text-center border-r border-border">
                                                <div className="flex flex-col items-center">
                                                    <div className="flex items-center gap-0.5">
                                                        {onView && (
                                                            <button onClick={() => { decir('Ver', row); onView(row); }} title="Ver"
                                                                className="p-1 rounded hover:bg-surface-hover hover:text-on-surface-hover transition-all">
                                                                <Eye size={12}/>
                                                            </button>
                                                        )}
                                                        {onEdit && (
                                                            <button onClick={() => { decir('Editar', row); onEdit(row); }} title="Editar"
                                                                className="p-1 rounded hover:bg-surface-hover hover:text-on-surface-hover transition-all">
                                                                <Edit size={12}/>
                                                            </button>
                                                        )}
                                                        {extraActions?.(row)}
                                                    </div>
                                                    {onDelete && (
                                                        <button
                                                            onClick={e => {
                                                                decir('Eliminar', row);
                                                                const r = e.currentTarget.getBoundingClientRect();
                                                                setConfirmDel({ row, pos: r });
                                                            }}
                                                            title="Eliminar"
                                                            className="p-1 rounded hover:bg-surface-hover hover:text-on-surface-hover transition-all">
                                                                <Trash2 size={12}/>
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        )}

                                        {/* Celdas de datos */}
                                        {orderedCols.map((col, cidx) => (
                                            <td key={col.id} style={col.estrecha ? ANCHO_ESTRECHA : undefined} className={`${col.estrecha ? 'px-1 text-center' : 'px-4'} py-1.5 ${cidx < orderedCols.length - 1 ? 'border-r' : ''} border-border ${anchoFijo ? 'overflow-hidden text-ellipsis' : ''}`}>
                                                {col.render ? col.render(row) : (row[col.id] ?? '')}
                                            </td>
                                        ))}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <Pagination
                    total={processed.length}
                    page={page}
                    perPage={rowsPerPage}
                    onChange={setPage}
                />
            </div>



            {/* Modales */}
            {showFilter && (
                <FilterModal
                    filterFields={filterFields}
                    filters={advFilters}
                    onApply={handleApplyFilters}
                    onClose={() => setShowFilter(false)}
                />
            )}

            {confirmDel && (
                <DeletePopover
                    row={confirmDel.row}
                    pos={confirmDel.pos}
                    onConfirm={row => { onDelete?.(row); setConfirmDel(null); }}
                    onClose={() => setConfirmDel(null)}
                />
            )}
        </div>
    );
}

export default DataTable;
