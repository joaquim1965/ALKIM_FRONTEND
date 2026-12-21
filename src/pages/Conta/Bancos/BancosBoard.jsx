import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Landmark, UploadCloud, RefreshCw, AlertCircle, Settings2 } from 'lucide-react';
import Button from '../../../components/UI/Button';
import bancosService from '../../../services/bancosService';
import { formatSaldoConFecha } from '../../../utils/format';
import ImportBankModal from './ImportBankModal';

const BancosBoard = () => {
    const [cuentas, setCuentas] = useState([]);
    const [isImportOpen, setIsImportOpen] = useState(false);
    const [loading, setLoading] = useState(true);

    const loadData = async () => {
        setLoading(true);
        try {
            // Fetch accounts inside first request or parallel
            const dashRes = await bancosService.getDashboard();
            if (dashRes.success) setCuentas(dashRes.accounts);
        } catch (error) {
            console.error('Error fetching dashboard', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, []);

    const handleImport = async (cuentaId, movements) => {
        await bancosService.uploadMovements(cuentaId, movements);
        await loadData();
    };

    if (loading && cuentas.length === 0) {
        return <div className="p-8 flex justify-center"><span className="animate-spin text-primary"><RefreshCw size={32}/></span></div>;
    }

    return (
        <div className="flex flex-col h-full space-y-6 animate-in fade-in">
                <div className="flex justify-end gap-3">
                    <Button variant="secondary" onClick={loadData} leftIcon={<RefreshCw size={16} />}>
                        Actualizar
                    </Button>
                    <Button variant="primary" onClick={() => setIsImportOpen(true)} leftIcon={<UploadCloud size={16} />}>
                        Importar CSV
                    </Button>
                </div>

            {/* Resumen Cuentas */}
            <div className="flex gap-4 overflow-x-auto pb-2 custom-scrollbar">
                {cuentas.length === 0 && (
                    <div className="bg-warning/10 px-4 py-3 rounded-xl border border-warning/20 flex items-center gap-2">
                        <AlertCircle size={18} /> No tienes cuentas bancarias configuradas.
                    </div>
                )}
                {cuentas.map(c => (
                    <div key={c.id} className="min-w-[280px] bg-surface1 border border-border p-5 rounded-2xl shadow-sm flex flex-col justify-between">
                        <div className="flex justify-between items-start">
                            <div className="bg-primary/10 text-primary p-2 rounded-lg">
                                <Landmark size={20} />
                            </div>
                            <span className="text-xs font-bold text-success bg-success/10 px-2 py-1 rounded-md">Activa</span>
                        </div>
                        <div className="mt-4">
                            <h3 className="font-bold text-lg text-on-surface1">{c.alias}</h3>
                            <p className="text-sm font-mono text-on-surface2">{c.iban}</p>
                            <p className="mt-2 text-sm text-on-surface2">{c.banco_nombre || c.entidad}</p>
                            <div className="mt-3 flex items-end justify-between gap-3">
                                <div>
                                    <p className="text-[11px] uppercase tracking-wide text-on-surface2">BIC / SWIFT</p>
                                    <p className="font-mono text-sm text-on-surface1">{c.banco_bic_swift || 'No informado'}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-[11px] uppercase tracking-wide text-on-surface2">Saldo extracto</p>
                                    <p className="font-mono font-bold text-lg text-on-surface1">
                                        {formatSaldoConFecha(c.saldo_ultima_consulta, c.fecha_ultima_consulta)
                                            || <span className="font-sans text-sm font-normal text-on-surface2">Sin datos</span>}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {/* La conciliación que había aquí (contra m_ingresos / m_gastos) se quitó el 13/12/2026:
                ahora es Tesorería ▸ Conciliaciones. */}

            {/* Modal de Importación */}
            <ImportBankModal 
                isOpen={isImportOpen} 
                onClose={() => setIsImportOpen(false)} 
                onImport={handleImport}
                cuentas={cuentas}
            />
        </div>
    );
};

export default BancosBoard;
