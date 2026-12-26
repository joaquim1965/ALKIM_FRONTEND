//App.jsx

import AvisoSinConexion from './components/UI/AvisoSinConexion';
import React, { useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

// Hooks, configs y context
import { useStore } from "./hooks/useStore";
import { TmTrProvider, useTmTr } from "./contexts/TmTrContext";

// Layout
import MainLayout from "./components/Layout/MainLayout";

// Componentes globales
// import Navbar from "./components/Navbar"; // Ahora en MainLayout

// Páginas
import HomePage from "./pages/HomePage";
import Muestra from "./pages/Muestra";
import ColorsList from "./pages/ColorsList";
import CssVarsDemo from "./pages/CssVarsDemo";
import ThemeEditor from "./pages/ThemeEditor";
import SQLConsole from "./pages/SQLConsole";
import TareasPage from "./pages/Sistema/TareasPage";
import PantallaRemotaPage from "./pages/Tesoreria/Extractos/PantallaRemotaPage";
import Consola from "./pages/Consola";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import VerifyEmail from "./pages/VerifyEmail";
import VerifyPhone from "./pages/VerifyPhone";
import Sessions from "./pages/Sessions";
import ControlPanel from "./pages/ControlPanel";
import UserSettings from "./pages/UserSettings";
import ControlPanelPrototype from "./pages/ControlPanelPrototype";
import MockupUserView from "./pages/MockupUserView";
import BancosPage from './pages/Conta/Bancos/BancosPage'; // Nueva página unificada (Gestión)
import ConciliacionesPage from './pages/Tesoreria/ConciliacionesPage'; // Tesorería ▸ Conciliaciones (13/12/2026)
import BeneficioAnualPage from './pages/Conta/BeneficioAnualPage'; // Contabilidad ▸ Beneficio anual (22/12/2026)
import RecibosBancoPage from './pages/Tesoreria/RecibosBancoPage'; // Tesorería ▸ Recibos a descargar (23/12/2026)
import GestionBancos from "./pages/Conta/Bancos/GestionBancos";
import ExtractosPage from "./pages/Tesoreria/Extractos/ExtractosPage";
import ExtractosLog from "./pages/Tesoreria/Extractos/ExtractosLog";
import ExtractosFiscalesPage from "./pages/Tesoreria/Extractos/ExtractosFiscalesPage";
import ProgramacionPage from "./pages/Tesoreria/Extractos/ProgramacionPage";
import ExtractosBancariosPage from "./pages/Fiscalidad/ExtractosBancariosPage";
import DocumentosIrpfPage from "./pages/Fiscalidad/DocumentosIrpfPage";
import ParametrosFiscalesPage from "./pages/Fiscalidad/ParametrosFiscalesPage";
import BancosCuentasPage from "./pages/Tesoreria/BancosCuentas/BancosCuentasPage";
import MovimientosPage from "./pages/Tesoreria/MovimientosPage";
import ExploradorArchivosPage from "./pages/Sistema/ExploradorArchivosPage";
import EntidadesPage from "./pages/Gestion/EntidadesPage";
import TercerosPage from "./pages/Gestion/TercerosPage";
import CalendarioPage from "./pages/Gestion/CalendarioPage";
import PropiedadesPage from "./pages/Cartera/PropiedadesPage";
import SuministrosPage from "./pages/Cartera/SuministrosPage";
import ContratosPage from "./pages/Cartera/ContratosPage";
import FirmasPage from "./pages/Cartera/FirmasPage"; // Cartera ▸ Firmas (19/12/2026)
import FirmarPage from "./pages/FirmarPage"; // «Leer y firmar»: página pública del firmante
import IaPage from "./pages/Sistema/IaPage";
import ParametrosSistemaPage from "./pages/Sistema/ParametrosSistemaPage";
import ElegirIa from "./components/IA/ElegirIa";
import ErrorLecturaIa from "./components/IA/ErrorLecturaIa";

/**
 * ProtectedRoute (Fase 1)
 * - Sin props extra: solo requiere autenticación.
 * - Con `table` (y opcionalmente `level`): además exige permiso sobre esa tabla
 *   (None < Read < Write < Full). Si el usuario navega por URL directa a un
 *   módulo sin permiso, se le redirige a la home.
 */
const ProtectedRoute = ({ children, table = null, level = 'Read', sysadmin = false }) => {
  const { isAuthenticated, permissionsLoaded, can, user } = useStore();

  if (!isAuthenticated) return <Navigate to="/login" />;

  // SEGURIDAD (27/11/2026): con `sysadmin` solo entran superadmin (3) o sysadmin (4).
  // Es la misma regla que aplica el backend en /api/sql/*; aquí solo evita mostrar la página.
  if (sysadmin) {
    if (!user) return null; // esperar a fetchMe() al recargar la página
    const rol = parseInt(user?.rol ?? user?.role, 10);
    if (!(rol >= 3)) return <Navigate to="/" replace />;
  }

  if (table) {
    // Esperar a que la matriz de permisos esté cargada (evita falsos rechazos al recargar)
    if (!permissionsLoaded) return null;
    if (!can(table, level)) return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};

function AppContent() {
  const { tr } = useTmTr();
  const { isAuthenticated, sessionChecked, fetchTheme, fetchMe, restoreSession } = useStore();

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchTheme();
      fetchMe();
    }
  }, [isAuthenticated, fetchTheme, fetchMe]);

  if (!sessionChecked) return null;

  return (
    <>
    {/* Aviso común «Conexión temporalmente interrumpida» (02/12/2026). */}
    <AvisoSinConexion />
    <Router>
      <MainLayout>
        <Routes>
          <Route path="/" element={<HomePage />} />

          {/* SEGURIDAD (27/11/2026): páginas de prueba/maquetas solo en desarrollo (npm run dev);
              en producción (build de Vite) estas rutas no existen. */}
          {import.meta.env.DEV && (
            <>
              <Route path="/muestra" element={<Muestra />} />
              <Route path="/mockup-user" element={<MockupUserView />} />
              <Route path="/colorslist" element={<ColorsList />} />
              <Route path="/cssvars" element={<CssVarsDemo />} />
            </>
          )}

          {/* Contabilidad / Bancos */}
          <Route
            path="/conta/ingresos"
            element={
              <ProtectedRoute table="m_ingresos">
                <div className="p-8">Módulo de Ingresos (Próximamente)</div>
              </ProtectedRoute>
            }
          />
          <Route
            path="/conta/gastos"
            element={
              <ProtectedRoute table="m_gastos">
                <div className="p-8">Módulo de Gastos (Próximamente)</div>
              </ProtectedRoute>
            }
          />
          {/* Contabilidad ▸ Beneficio anual (22/12/2026): P&L por piso y año con lo conciliado. */}
          <Route
            path="/conta/beneficio"
            element={
              <ProtectedRoute table="ban_conciliation">
                <BeneficioAnualPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/conta/bancos"
            element={
              <ProtectedRoute table="ban_account">
                <BancosPage />
              </ProtectedRoute>
            }
          />
          {/* Bancos y cuentas se mudó a Tesorería el 21/08/2026. La ruta vieja
              se conserva redirigida: estaba en enlaces y marcadores. */}
          <Route path="/conta/bancos/cuentas" element={<Navigate to="/tesoreria/bancos" replace />} />
          {/* Procesos ▸ Conciliación se sustituyó por Tesorería ▸ Conciliaciones (13/12/2026). */}
          <Route path="/procesos/conciliacion" element={<Navigate to="/tesoreria/conciliaciones" replace />} />

          {/* Tesorería */}
          <Route
            path="/tesoreria/bancos"
            element={
              <ProtectedRoute table="ban_account">
                <BancosCuentasPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tesoreria/extractos"
            element={
              <ProtectedRoute table="ban_transaction">
                <ExtractosPage />
              </ProtectedRoute>
            }
          />
          {/* Tesorería ▸ Extractos fiscales (04/12/2026): los PDF para Hacienda por piso */}
          <Route
            path="/tesoreria/extractos-fiscales"
            element={
              <ProtectedRoute table="ban_crawler_log">
                <ExtractosFiscalesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tesoreria/extractos/logs"
            element={
              <ProtectedRoute table="ban_crawler_log">
                <ExtractosLog />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tesoreria/extractos/programacion"
            element={
              <ProtectedRoute table="ban_crawler">
                <ProgramacionPage />
              </ProtectedRoute>
            }
          />
          {/* Fiscalidad */}
          {/* Parámetros fiscales (28/10/2026): % de amortización y plazos de garantía. */}
          <Route
            path="/fiscalidad/parametros"
            element={
              <ProtectedRoute table="im_property">
                <ParametrosFiscalesPage />
              </ProtectedRoute>
            }
          />
          {/* Fiscalidad ▸ Documentos IRPF (05/12/2026): soporte de la Renta por piso y año */}
          <Route
            path="/fiscalidad/documentos-irpf"
            element={
              <ProtectedRoute table="im_property">
                <DocumentosIrpfPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/fiscalidad/extractos"
            element={
              <ProtectedRoute table="ban_crawler_log">
                <ExtractosBancariosPage />
              </ProtectedRoute>
            }
          />
          <Route path="/themeeditor" element={<ThemeEditor />} />
          <Route
            path="/gestion/calendario"
            element={
              <ProtectedRoute table="m_event">
                <CalendarioPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/gestion/empresas"
            element={
              <ProtectedRoute table="m_company">
                <EntidadesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/gestion/terceros/:papel?"
            element={
              <ProtectedRoute table="m_party">
                <TercerosPage />
              </ProtectedRoute>
            }
          />
          {/* SEGURIDAD (27/11/2026): Consola SQL solo con sesión y rol superadmin/sysadmin */}
          <Route path="/sql-console" element={<ProtectedRoute sysadmin><SQLConsole /></ProtectedRoute>} />
          <Route path="/sistema/tareas" element={<ProtectedRoute sysadmin><TareasPage /></ProtectedRoute>} />
          {/* Editor de temas: requiere sesión (27/11/2026) */}
          <Route path="/coloreditor" element={<ProtectedRoute><ThemeEditor /></ProtectedRoute>} />
          {/* Auxiliares → Claves de IA (05/10/2026) */}
          <Route path="/aux/ia" element={<IaPage />} />
          {/* Auxiliares → Parámetros del sistema (01/11/2026) */}
          <Route path="/aux/parametros" element={<ParametrosSistemaPage />} />
          <Route path="/sistema/ia" element={<Navigate to="/aux/ia" replace />} />
          {/* Navegador del servidor al grabar guiones, en ventana aparte (27/09/2026) */}
          <Route path="/pantalla-remota" element={<ProtectedRoute><PantallaRemotaPage /></ProtectedRoute>} />
          {/* Cartera → Propiedades (fase 1, 01/10/2026) */}
          <Route
            path="/cartera/propiedades"
            element={
              <ProtectedRoute table="im_property">
                <PropiedadesPage />
              </ProtectedRoute>
            }
          />
          {/* Cartera ▸ Recibos quitada (21/12/2026): los cobros se justifican con el banco (transferencia, art. 17.4 LAU) */}
          {/* Cartera ▸ Suministros (21/12/2026) */}
          <Route
            path="/cartera/suministros"
            element={
              <ProtectedRoute table="im_supply">
                <SuministrosPage />
              </ProtectedRoute>
            }
          />
          {/* Cartera → Contratos (05/10/2026, sustituye a Unidades: ya no hay UF) */}
          <Route
            path="/cartera/contratos"
            element={
              <ProtectedRoute table="im_contract">
                <ContratosPage />
              </ProtectedRoute>
            }
          />
          {/* Cartera → Firmas (19/12/2026): preparar, enviar y firmar documentos */}
          <Route
            path="/cartera/firmas"
            element={
              <ProtectedRoute table="m_signature_request">
                <FirmasPage />
              </ProtectedRoute>
            }
          />
          <Route path="/cartera/unidades" element={<Navigate to="/cartera/contratos" replace />} />
          <Route path="/cartera/activos" element={<Navigate to="/cartera/propiedades" replace />} />
          {/* Explorador de archivos (fase 0c, 30/09/2026): sustituye a «Documentación → Archivos» */}
          <Route
            path="/sistema/archivos"
            element={
              <ProtectedRoute table="s_files">
                <ExploradorArchivosPage />
              </ProtectedRoute>
            }
          />
          <Route path="/documentacion" element={<Navigate to="/sistema/archivos" replace />} />
          {/* Los paneles de saldo viven en «Panel de control» (/consola).
              Estas dos puertas llevan allí en vez de repetir la pantalla. */}
          <Route path="/panel" element={<Navigate to="/consola" replace />} />
          <Route path="/tesoreria" element={<Navigate to="/consola" replace />} />
          <Route
            path="/tesoreria/movimientos"
            element={
              <ProtectedRoute table="ban_transaction">
                <MovimientosPage />
              </ProtectedRoute>
            }
          />
          {/* Tesorería ▸ Recibos a descargar (23/12/2026): recibos del banco de los movimientos marcados. */}
          <Route
            path="/tesoreria/recibos-banco"
            element={
              <ProtectedRoute table="ban_conciliation">
                <RecibosBancoPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tesoreria/conciliaciones"
            element={
              <ProtectedRoute table="ban_conciliation">
                <ConciliacionesPage />
              </ProtectedRoute>
            }
          />

          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />

          <Route
            path="/verify-phone"
            element={
              <ProtectedRoute>
                <VerifyPhone />
              </ProtectedRoute>
            }
          />
          <Route
            path="/consola"
            element={
              <ProtectedRoute>
                <Consola />
              </ProtectedRoute>
            }
          />
          <Route
            path="/sessions"
            element={
              <ProtectedRoute>
                <Sessions />
              </ProtectedRoute>
            }
          />
          <Route
            path="/control-panel"
            element={
              <ProtectedRoute>
                <ControlPanel />
              </ProtectedRoute>
            }
          />

          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <UserSettings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/control-panel-prototype"
            element={
              <ProtectedRoute>
                <ControlPanelPrototype />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MainLayout>
      {/* Ventana de error de lectura con IA (20/11/2026): la abre services/api.js. Dentro del Router: «Cambiar modelo» navega. */}
      <ErrorLecturaIa />
    </Router>
    {/* Ventana «La IA está saturada» (18/10/2026): la abre services/api.js. */}
    <ElegirIa />
    </>
  );
}

function App() {
  return (
    <TmTrProvider>
      {/* «Leer y firmar» (19/12/2026): el firmante no tiene sesión; ni menú ni petición de refresco. */}
      {/^\/firmar\/?$/.test(window.location.pathname) ? <FirmarPage /> : <AppContent />}
    </TmTrProvider>
  );
}

export default App;
