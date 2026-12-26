/**
 * Layout/MainLayout.jsx
 *
 * LAYOUT PRINCIPAL DE LA APLICACIÓN
 * Integra el Navbar y el nuevo Sidebar dinámico gerenciado por estado.
 */

import React, { useState, useEffect } from 'react';
import Navbar from '../Navbar';
import Sidebar from '../UI/Sidebar';
import SidebarItem from '../UI/SidebarItem';
import SidebarGroup from '../UI/SidebarGroup';
import SidebarSubItem from '../UI/SidebarSubItem';
import AppBreadcrumbs from '../UI/AppBreadcrumbs';
import AsistenteFlotante from '../Asistente/AsistenteFlotante';
import { 
    LayoutDashboard, Briefcase, FileText, Wallet, CalendarClock, 
    Settings2, History, Building2, Sparkles, FileSignature,
    Receipt, Landmark, PiggyBank, TrendingUp, Calendar, Contact2, Key,
    ReceiptEuro, HelpCircle, Scale, FileDown, FileCheck, Percent, SlidersHorizontal, FolderOpen,
    PenLine, Calculator, Zap
} from 'lucide-react';
import { useStore } from '../../hooks/useStore';
import { useTmTr } from '../../contexts/TmTrContext';
import useMenuSpeech from '../../hooks/useMenuSpeech';
import useNumerosAutomaticos from '../../hooks/useNumerosAutomaticos';
import GlobalActionTooltip from '../UI/GlobalActionTooltip';
import AvisoJunto from '../UI/AvisoJunto';
import PopupDescargas from '../Descargas/PopupDescargas';
import PopupVerificacion from '../Descargas/PopupVerificacion';

export const MainLayout = ({ children }) => {
    const { isAuthenticated, can, user } = useStore();
    // Claves de IA: solo superadmin y sysadmin (05/10/2026).
    const verClavesIa = Number(user?.rol) >= 3;
    // Parámetros del sistema: solo administradores (01/11/2026).
    const verParametrosSistema = [2, 3, 4].includes(Number(user?.rol));
    const { t } = useTmTr('Sidebar');
    useMenuSpeech();
    useNumerosAutomaticos();   // Intro o salir de un campo numérico → número con punto de millares (26/12/2026)

    /**
     * Filtrado por permisos (Fase 1).
     * Cada entrada del menú vinculada a datos declara su tabla de s_table;
     * solo se muestra si el usuario tiene al menos nivel 'Read'.
     * Las entradas sin tabla asociada (módulos aún no implementados) se muestran siempre.
     */
    const canSee = (tabla) => !tabla || can(tabla, 'Read');

    // Visibilidad de sub-ítems con tabla asociada
    const verIngresos = canSee('m_ingresos');
    const verGastos = canSee('m_gastos');
    const verBancos = canSee('ban_account');
    const verConciliacion = canSee('ban_conciliation');
    const verExtractos = canSee('ban_crawler');
    const verHistorialExtractos = canSee('ban_crawler_log');
    const verParametrosFiscales = canSee('im_property');
    const verMovimientos = canSee('ban_transaction');

    // Visibilidad de grupos: ocultos si no queda ningún sub-ítem visible
    // Beneficio anual (22/12/2026): lo conciliado de los pisos.
    const verBeneficio = canSee('ban_conciliation') && canSee('im_property');
    const verGrupoContabilidad = verIngresos || verGastos || verBancos || verBeneficio;
    const verGrupoTesoreria = verExtractos || verHistorialExtractos || verMovimientos || verBancos || verConciliacion;
    
    // Estado PERSISTENTE del sidebar
    const [sidebarOpen, setSidebarOpen] = useState(() => {
        const saved = localStorage.getItem('sidebar-open');
        return saved !== null ? saved === 'true' : true;
    });

    const toggleSidebar = () => {
        const nextState = !sidebarOpen;
        setSidebarOpen(nextState);
        localStorage.setItem('sidebar-open', nextState);
    };

    if (!isAuthenticated) {
        return (
            <div className="min-h-screen bg-background text-on-background">
                <Navbar />
                <main className="pt-16 p-6">{children}</main>
            </div>
        );
    }

    return (
        <div className="h-screen flex flex-col bg-background text-on-background overflow-hidden">
            <GlobalActionTooltip />
            {/* Los avisos (window.alert) salen al lado de lo pulsado (17/12/2026). */}
            <AvisoJunto />
            {/* Descargas bancarias sin navegador visible: avance, 2FA con voz y cancelar (13/12/2026). */}
            <PopupDescargas />
            <PopupVerificacion />
            {/* Cabecera Superior Fija */}
            <Navbar />

            <div className="flex flex-1 pt-16 overflow-hidden">
                
                {/* Sidebar Dinámico (Controlado) */}
                <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar}>
                    <div className="flex flex-col gap-1 w-full h-full">
                        
                        {/* 1. Panel de control: lo primero al entrar, cómo están
                            las cuentas de un vistazo (26/08/2026). */}
                        <SidebarItem 
                            to="/consola" 
                            icon={<LayoutDashboard size={18} />} 
                            label="Panel de control" 
                            collapsed={!sidebarOpen} 
                        />

                        {/* 2. Gestión: el punto de partida es crear la empresa. */}
                        <SidebarGroup
                            icon={<Building2 size={18} />}
                            label="Gestión"
                            collapsed={!sidebarOpen}
                        >
                            <SidebarSubItem to="/gestion/empresas" icon={<Building2 size={13}/>} label="Entidades" />
                            <SidebarSubItem to="/gestion/terceros/todos" icon={<Contact2 size={13}/>} label="Contactos" />
                            <SidebarSubItem to="/gestion/calendario" icon={<Calendar size={13}/>} label="Calendario" />
                            {/* «Impuestos (Saldo/Recibos)» quitado del menú el 13/12/2026 (petición del usuario): no llevaba a ninguna página. */}
                        </SidebarGroup>

                        {/* 3. Cartera */}
                        <SidebarGroup 
                            icon={<Briefcase size={18} />} 
                            label="Cartera" 
                            collapsed={!sidebarOpen}
                        >
                            {/* Cartera y Documentación unidas (04/10/2026). Los inquilinos
                                están en Gestión ▸ Terceros; Plantillas e Historial volverán
                                cuando existan sus pantallas. */}
                            <SidebarSubItem to="/cartera/propiedades" icon={<Building2 size={13}/>} label="Propiedades" />
                            <SidebarSubItem to="/cartera/contratos" icon={<FileSignature size={13}/>} label="Contratos" />
                            {canSee('m_signature_request') && <SidebarSubItem to="/cartera/firmas" icon={<PenLine size={13}/>} label="Firmas" />}
                            {canSee('im_supply') && <SidebarSubItem to="/cartera/suministros" icon={<Zap size={13}/>} label="Suministros" />}
                        </SidebarGroup>

                        {/* 6. Tesorería (filtrado por permisos) */}
                        {verGrupoTesoreria && (
                            <SidebarGroup
                                icon={<Landmark size={18} />}
                                label="Tesorería"
                                collapsed={!sidebarOpen}
                            >
                                {verBancos && <SidebarSubItem to="/tesoreria/bancos" icon={<Landmark size={13}/>} label="Bancos, cuentas y tarjetas" />}
                                {verExtractos && <SidebarSubItem to="/tesoreria/extractos" icon={<Receipt size={13}/>} label="Extractos" />}
                                {verMovimientos && <SidebarSubItem to="/tesoreria/movimientos" icon={<ReceiptEuro size={13}/>} label="Movimientos" />}
                                {verConciliacion && <SidebarSubItem to="/tesoreria/conciliaciones" icon={<Scale size={13}/>} label="Conciliaciones" />}
                                {verConciliacion && <SidebarSubItem to="/tesoreria/recibos-banco" icon={<FileDown size={13}/>} label="Recibos a descargar" />}
                                {verExtractos && <SidebarSubItem to="/tesoreria/extractos/programacion" icon={<CalendarClock size={13}/>} label="Descargas programadas" />}
                                {verHistorialExtractos && <SidebarSubItem to="/tesoreria/extractos/logs" icon={<History size={13}/>} label="Historial de extractos" />}
                                {verHistorialExtractos && <SidebarSubItem to="/tesoreria/extractos-fiscales" icon={<FileCheck size={13}/>} label="Extractos fiscales" />}
                            </SidebarGroup>
                        )}

                        {/* Contabilidad: justo delante de Fiscalidad (24/12/2026, petición del usuario; antes antes de Tesorería) */}
                        {verGrupoContabilidad && (
                            <SidebarGroup
                                icon={<Wallet size={18} />}
                                label="Contabilidad"
                                collapsed={!sidebarOpen}
                            >
                                {verBeneficio && <SidebarSubItem to="/conta/beneficio" icon={<TrendingUp size={13}/>} label="Beneficio anual" />}
                                {verIngresos && <SidebarSubItem to="/conta/ingresos" icon={<PiggyBank size={13}/>} label="Ingresos" />}
                                {verGastos && <SidebarSubItem to="/conta/gastos" icon={<Receipt size={13}/>} label="Gastos" />}
                                {verBancos && <SidebarSubItem to="/conta/bancos" icon={<Landmark size={13}/>} label="Contactos y préstamos" />}
                            </SidebarGroup>
                        )}

                        {/* Fiscalidad: lo que se entrega a Hacienda (25/09/2026) */}
                        {(verHistorialExtractos || verParametrosFiscales) && (
                            <SidebarGroup
                                icon={<Calculator size={18} />}
                                label="Fiscalidad"
                                collapsed={!sidebarOpen}
                            >
                                {/* Declaración IRPF (05/12/2026; antes «Documentos IRPF», renombrada el 06/12/2026) */}
                                {verParametrosFiscales && <SidebarSubItem to="/fiscalidad/documentos-irpf" icon={<FolderOpen size={13}/>} label="Declaración IRPF" />}
                                {verHistorialExtractos && <SidebarSubItem to="/fiscalidad/extractos" icon={<FileCheck size={13}/>} label="Extractos bancarios" />}
                                {/* Parámetros fiscales (28/10/2026) */}
                                {verParametrosFiscales && <SidebarSubItem to="/fiscalidad/parametros" icon={<Percent size={13}/>} label="Parámetros fiscales" />}
                            </SidebarGroup>
                        )}

                        {/* 7. Procesos: su única opción (Conciliación) pasó a Tesorería ▸ Conciliaciones el 13/12/2026. */}

                        {/* 8. Auxiliares (Contactos filtrado por permisos) */}
                        <SidebarGroup
                            icon={<Settings2 size={18} />}
                            label="Auxiliares"
                            collapsed={!sidebarOpen}
                        >
                            {/* Documentos: primera opción de Auxiliares (09/10/2026; antes en Cartera). */}
                            <SidebarSubItem to="/sistema/archivos" icon={<FileText size={13}/>} label="Documentos" />
                            <SidebarSubItem to="/aux/llaves" icon={<Key size={13}/>} label="Control de llaves" />
                            {verClavesIa && <SidebarSubItem to="/aux/ia" icon={<Sparkles size={13}/>} label="Claves de IA" />}
                            {verParametrosSistema && <SidebarSubItem to="/aux/parametros" icon={<SlidersHorizontal size={13}/>} label="Parámetros del sistema" />}
                        </SidebarGroup>

                        {/* Espaciado / Ayuda */}
                        <div className="mt-auto border-t border-border/30 pt-2">
                             <SidebarItem 
                                to="/helper" 
                                icon={<HelpCircle size={18} />} 
                                label="Ayuda y Soporte" 
                                collapsed={!sidebarOpen} 
                            />
                        </div>
                    </div>
                </Sidebar>

                {/* Contenedor de Contenido Principal Scrolleable */}
                <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-8 bg-surface2/10 relative custom-scrollbar">
                    <AppBreadcrumbs />
                    {children}
                </main>
                {/* Asistente de IA (24/12/2026, petición del usuario): botón flotante en todas las pantallas. */}
                <AsistenteFlotante />
            </div>
        </div>
    );
};

export default MainLayout;
