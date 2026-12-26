import React, { useEffect, useRef, useState } from 'react';
import { Download, Minimize2, X, CircleCheck, CircleX } from 'lucide-react';
import { Button, Spinner } from '../UI';
import { apiFetch, authHeaders } from '../../services/api';
import { useStore } from '../../hooks/useStore';
import { useTmTr } from '../../contexts/TmTrContext';

/**
 * Popup global de las descargas bancarias sin navegador visible (13/12/2026, petición del usuario).
 *
 * Se monta en MainLayout, así que sale en cualquier pantalla. Aparece cuando hay una tanda en marcha
 * con «Ver proceso» apagado (o la tanda de prueba del Panel de control) y enseña:
 *   - «Desc. Bco Santander (1/7) · Tiempo para fin: 15 min» y una barra que avanza **por tiempo**
 *     (cada banco pesa lo que suele tardar: BACKEND services/tandaProgreso.js);
 *   - cuando un banco pide 2FA: la casilla del código y una **voz que lo repite** («ING pide el código
 *     del banco») hasta que se envía el código o se cancela. Si el código caduca, lo dice una vez y la
 *     tanda sigue con el siguiente banco;
 *   - «Cancelar» (deja el banco en curso y sigue) y «Cancelar todas» (deja también los pendientes);
 *   - «Minimizar»: se queda una pastilla con el porcentaje, que se vuelve a abrir sola con un 2FA;
 *   - al terminar, un resumen por banco y «Reintentar los que fallaron».
 *
 * Todo el texto es texto de verdad (seleccionable) para que lo lea el lector de pantalla.
 */
const CADA_MS_EN_MARCHA = 2500;
const CADA_MS_PARADA = 15000;
const REPETIR_VOZ_MS = 7000;
const LARGO_MINIMO = 4;
const LLAVE_CERRADO = 'descargas-resumen-cerrado';

function hablar(texto) {
  if (!texto || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const frase = new SpeechSynthesisUtterance(texto);
    frase.lang = document.documentElement.lang || 'es-ES';
    frase.rate = 0.95;
    // cancel() + speak() en el mismo tick se traga la frase en Chrome (ver useMenuSpeech).
    window.setTimeout(() => { try { window.speechSynthesis.speak(frase); } catch { /* sin voz */ } }, 40);
  } catch { /* la voz nunca tumba la interfaz */ }
}

const callarVoz = () => { try { window.speechSynthesis?.cancel(); } catch { /* nada */ } };

const PopupDescargas = () => {
  const { isAuthenticated, can, user } = useStore();
  const { t } = useTmTr('Descargas');
  const puedeVer = isAuthenticated && [2, 3, 4].includes(Number(user?.rol)) && can('ban_crawler', 'Read');

  const [tanda, setTanda] = useState(null);
  const [minimizado, setMinimizado] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [error, setError] = useState(null);
  const [cerrado, setCerrado] = useState(() => {
    try { return window.localStorage.getItem(LLAVE_CERRADO); } catch { return null; }
  });

  const vistaEnMarcha = useRef(null);       // `inicio` de la tanda que este navegador ha visto en marcha
  const desafioPrevio = useRef(null);       // último 2FA visto, para notar que caduca
  const respondidos = useRef(new Set());    // 2FA contestados o cancelados desde aquí
  const temporizador = useRef(null);
  // Bancos terminados en la última consulta: si suben (o la tanda acaba) se avisa a quien
  // enseñe saldos para que los vuelva a pedir (evento «descargas-actualizadas», 13/12/2026).
  const terminadosAntes = useRef(null);
  // Sitio del panel de Saldo (13/12/2026, petición del usuario): si en la pantalla hay un
  // elemento con id «ancla-descargas» (PanelesSaldo), el popup se pone encima de él, con su
  // mismo ancho; si no, centrado.
  const [ancla, setAncla] = useState(null);

  // ── Consulta del estado: deprisa con tanda en marcha, despacio si no ─────────
  useEffect(() => {
    if (!puedeVer) return undefined;
    let vivo = true;
    const consultar = async () => {
      let enMarcha = false;
      try {
        const respuesta = await apiFetch('/crawler/schedule/run', { headers: authHeaders() });
        const res = await respuesta.json();
        if (vivo && res.success) {
          setTanda(res.data);
          enMarcha = Boolean(res.data?.enMarcha);
          const terminados = (res.data?.bancos || []).filter((b) => ['ok', 'error', 'cancelada'].includes(b.estado)).length;
          const firma = `${res.data?.inicio || ''}|${terminados}|${enMarcha ? 1 : 0}`;
          if (terminadosAntes.current !== null && terminadosAntes.current !== firma && res.data?.inicio) {
            window.dispatchEvent(new CustomEvent('descargas-actualizadas'));
          }
          terminadosAntes.current = firma;
          if (enMarcha && (res.data.sinVentana || res.data.simulada)) vistaEnMarcha.current = res.data.inicio;
        }
      } catch { /* sin red: se reintenta */ }
      if (vivo) temporizador.current = window.setTimeout(consultar, enMarcha ? CADA_MS_EN_MARCHA : CADA_MS_PARADA);
    };
    consultar();
    // El botón «Probar» del Panel de control avisa para no esperar 15 s.
    const ahora = () => { window.clearTimeout(temporizador.current); consultar(); };
    window.addEventListener('descargas-lanzadas', ahora);
    return () => { vivo = false; window.clearTimeout(temporizador.current); window.removeEventListener('descargas-lanzadas', ahora); };
  }, [puedeVer]);

  // Se mide el ancla mientras haya algo que enseñar (cada medio segundo y al mover la página).
  const hayAlgo = Boolean(tanda?.inicio);
  useEffect(() => {
    if (!hayAlgo) return undefined;
    const medir = () => {
      const el = document.getElementById('ancla-descargas');
      const r = el?.getBoundingClientRect();
      setAncla((previo) => {
        const nuevo = r && r.width > 0 ? { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width) } : null;
        return JSON.stringify(previo) === JSON.stringify(nuevo) ? previo : nuevo;
      });
    };
    medir();
    const reloj = window.setInterval(medir, 500);
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => { window.clearInterval(reloj); window.removeEventListener('resize', medir); window.removeEventListener('scroll', medir, true); };
  }, [hayAlgo]);

  const desafio = tanda?.enMarcha ? tanda.desafio : null;
  const nombreBanco = desafio?.banco || '';
  const textoDesafio = !desafio ? ''
    : desafio.type === 'approval' ? t('pide_aprobar', '{banco} pide aprobar el acceso en el móvil').replace('{banco}', nombreBanco)
      : desafio.type === 'firma' ? t('pide_firma', '{banco} pide la clave de firma en la ventana del banco.').replace('{banco}', nombreBanco)
        : t('pide_codigo', '{banco} pide el código del banco').replace('{banco}', nombreBanco);

  // ── Voz del 2FA: se repite hasta enviar el código o cancelar ─────────────────
  useEffect(() => {
    if (!desafio || respondidos.current.has(desafio.id)) return undefined;
    setMinimizado(false);                                   // un 2FA siempre se ve
    hablar(textoDesafio);
    const repetir = window.setInterval(() => {
      if (respondidos.current.has(desafio.id)) return;
      hablar(textoDesafio);
    }, REPETIR_VOZ_MS);
    return () => { window.clearInterval(repetir); callarVoz(); };
  }, [desafio?.id, textoDesafio]); // eslint-disable-line react-hooks/exhaustive-deps

  // El 2FA ha desaparecido sin que nadie lo contestara aquí y ya había pasado su hora: caducado.
  useEffect(() => {
    const previo = desafioPrevio.current;
    if (previo && (!desafio || desafio.id !== previo.id)) {
      if (!respondidos.current.has(previo.id) && Date.now() >= new Date(previo.expiresAt).getTime() - 3000) {
        hablar(t('caducado', '{banco}: código caducado, se salta').replace('{banco}', previo.banco || ''));
      }
      setCodigo('');
      setError(null);
    }
    desafioPrevio.current = desafio ? { id: desafio.id, expiresAt: desafio.expiresAt, banco: desafio.banco } : null;
  }, [desafio?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!puedeVer || !tanda?.inicio) return null;
  const sinNavegador = tanda.sinVentana || tanda.simulada;
  const terminada = !tanda.enMarcha;
  // Al terminar, el resumen solo si este navegador la vio en marcha y no se ha cerrado ya.
  const verResumen = terminada && sinNavegador && vistaEnMarcha.current === tanda.inicio && cerrado !== tanda.inicio;
  if (!(tanda.enMarcha && sinNavegador) && !verResumen) return null;

  const porcentaje = Math.round((tanda.progreso || 0) * 100);
  const min = Math.ceil((tanda.segundosRestantes || 0) / 60);
  const tiempo = (tanda.segundosRestantes || 0) < 60
    ? t('menos_minuto', 'menos de 1 min')
    : t('minutos', '{n} min').replace('{n}', min);
  const linea = tanda.actual
    ? `${t('descargando', 'Desc. Bco {banco} ({n}/{total})')
      .replace('{banco}', tanda.actual.banco).replace('{n}', tanda.actual.indice).replace('{total}', tanda.totalBancos)} · ${t('tiempo_fin', 'Tiempo para fin: {tiempo}').replace('{tiempo}', tiempo)}`
    : t('preparando', 'Preparando las descargas...');
  const titulo = tanda.simulada ? t('titulo_prueba', 'Descargas bancarias (prueba)') : t('titulo', 'Descargas bancarias');
  const textoEstado = (estado) => t(`estado_${estado}`, estado);

  const enviarCodigo = async (evento) => {
    evento?.preventDefault();
    if (!desafio) return;
    const conCodigo = !['approval', 'firma'].includes(desafio.type);
    if (conCodigo && codigo.length < LARGO_MINIMO) return;
    setEnviando(true);
    setError(null);
    try {
      const respuesta = await apiFetch(`/crawler/challenges/${desafio.id}/verify`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(conCodigo ? { code: codigo } : {}),
      });
      const res = await respuesta.json();
      if (!res.success) throw new Error(res.message);
      respondidos.current.add(desafio.id);
      callarVoz();
      setCodigo('');
    } catch (err) {
      setError(err.message);           // el popup sigue abierto para corregir
    } finally {
      setEnviando(false);
    }
  };

  const cancelar = async (todas) => {
    if (desafio) respondidos.current.add(desafio.id);
    callarVoz();
    setCancelando(true);
    setError(null);
    try {
      const respuesta = await apiFetch('/crawler/schedule/run/cancelar', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ todas }),
      });
      const res = await respuesta.json();
      if (!res.success) throw new Error(res.message);
      setTanda(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setCancelando(false);
    }
  };

  const cerrarResumen = () => {
    try { window.localStorage.setItem(LLAVE_CERRADO, tanda.inicio); } catch { /* modo privado */ }
    setCerrado(tanda.inicio);
  };

  const reintentar = async () => {
    setError(null);
    try {
      const respuesta = await apiFetch(tanda.simulada ? '/crawler/schedule/run/simular' : '/crawler/schedule/run', { method: 'POST', headers: authHeaders() });
      const res = await respuesta.json();
      if (!res.success) throw new Error(res.message);
      cerrarResumen();
      window.dispatchEvent(new CustomEvent('descargas-lanzadas'));
    } catch (err) {
      setError(err.message);
    }
  };

  // ── Minimizado: pastilla con el porcentaje bajo la barra superior ───────────
  if (minimizado && !desafio && !terminada) {
    return (
      <button
        type="button"
        onClick={() => setMinimizado(false)}
        title={t('ampliar', 'Ver las descargas')}
        className="fixed right-4 top-[4.5rem] z-50 flex items-center gap-2 rounded-full border-2 border-on-surface1 bg-surface1 px-3 py-1.5 text-sm font-black text-on-surface1 shadow-xl"
      >
        <Spinner size="xs" />
        <span>{titulo}</span>
        <span>{porcentaje}%</span>
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-label={titulo}
      // Con el panel de Saldo en pantalla, encima de él y con su ancho (el panel está pensado
      // para el móvil: 340 px). Sin panel, centrado. Ancho de móvil: como mucho 24rem y 0,75rem
      // de margen a cada lado (iPhone 17: 402 px → 378 px). Si no cabe en alto, se desplaza.
      style={ancla ? {
        left: Math.max(8, ancla.left),
        top: Math.max(72, ancla.top + 8),
        width: Math.min(ancla.width, window.innerWidth - 16),
        maxHeight: `calc(100dvh - ${Math.max(72, ancla.top + 8) + 8}px)`,
      } : undefined}
      className={`fixed z-50 overflow-y-auto select-text rounded-2xl border-2 border-on-surface1 bg-surface1 p-4 text-on-surface1 shadow-xl ${
        ancla ? '' : 'left-1/2 top-1/2 max-h-[calc(100dvh-5rem)] w-[min(24rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2'}`}
    >
      <div className="mb-2 flex items-start gap-2">
        <Download size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        <h2 className="flex-1 text-base font-black">{terminada ? t('terminadas', 'Descargas terminadas') : titulo}</h2>
        {!terminada && !desafio && (
          <button type="button" onClick={() => setMinimizado(true)} title={t('minimizar', 'Minimizar')} aria-label={t('minimizar', 'Minimizar')} className="rounded p-1 hover:bg-surface-hover">
            <Minimize2 size={16} />
          </button>
        )}
        {terminada && (
          <button type="button" onClick={cerrarResumen} title={t('cerrar', 'Cerrar')} aria-label={t('cerrar', 'Cerrar')} className="rounded p-1 hover:bg-surface-hover">
            <X size={16} />
          </button>
        )}
      </div>

      {!terminada && <p className="text-sm font-bold">{linea}</p>}
      {/* Qué se hace dentro del banco (23/12/2026): p. ej. «Recibos: 2 de 7 descargados · IBI del 01/06/2026». */}
      {!terminada && tanda.detalle && <p className="select-text text-sm">{tanda.detalle}</p>}
      {terminada && (
        <p className="text-sm font-bold">
          {t('resumen', '{ok} de {total} bien').replace('{ok}', tanda.resumen?.ok ?? 0).replace('{total}', tanda.resumen?.total ?? 0)}
        </p>
      )}

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={porcentaje}
        aria-label={`${porcentaje}%`}
        className="mt-2 flex items-center gap-2"
      >
        <div className="h-3 flex-1 overflow-hidden rounded-full border border-on-surface1">
          <div className="h-full bg-success-border transition-all duration-700" style={{ width: `${porcentaje}%` }} />
        </div>
        <span className="w-10 text-right text-sm font-black">{porcentaje}%</span>
      </div>

      {/* Bancos de la tanda, con su estado en palabras (el lector de pantalla las lee). */}
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {(tanda.bancos || []).map((b) => (
          <li key={b.banco} className={`inline-flex items-center gap-1 ${b.estado === 'error' ? 'text-destructive-text' : b.estado === 'ok' ? 'text-success-border' : ''}`}>
            {/* Bien y error con icono (21/12/2026, petición del usuario): tic verde en círculo o aspa roja en círculo;
                el estado en palabras sigue para el lector de pantalla (sr-only). */}
            {['ok', 'error'].includes(b.estado) ? (
              <>
                <span className="font-bold">{b.banco}</span>
                {b.estado === 'ok' ? <CircleCheck size={15} strokeWidth={2.5} aria-hidden="true" /> : <CircleX size={15} strokeWidth={2.5} aria-hidden="true" />}
                <span className="sr-only">: {textoEstado(b.estado)}</span>
              </>
            ) : (
              <><span className="font-bold">{b.banco}</span>: {textoEstado(b.estado)}</>
            )}
          </li>
        ))}
      </ul>

      {terminada && (tanda.bancos || []).some((b) => b.errores?.length) && (
        <ul className="mt-2 space-y-1 text-xs text-destructive-text">
          {tanda.bancos.flatMap((b) => (b.errores || []).map((e, i) => (
            <li key={`${b.banco}-${i}`}><span className="font-bold">{b.banco} · {e.alias}</span>: {e.error || textoEstado('error')}</li>
          )))}
        </ul>
      )}

      {desafio && (
        <form onSubmit={enviarCodigo} className="mt-4 rounded-xl border-2 border-warning-border p-3">
          <p className="text-sm font-black" role="alert">⚠ {textoDesafio}</p>
          <p className="mt-1 text-xs">
            {t('caduca', 'Caduca a las {hora}').replace('{hora}', new Date(desafio.expiresAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))}
          </p>
          {!['approval', 'firma'].includes(desafio.type) && (
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-sm font-bold">
                {t('codigo', 'Código')}
                <input
                  autoFocus
                  autoComplete="one-time-code"
                  value={codigo}
                  maxLength={12}
                  // ING: sus códigos van en mayúsculas; se convierten solas al escribir (25/12/2026, petición del usuario).
                  onChange={(e) => {
                    const limpio = e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
                    setCodigo(/\bING\b/i.test(nombreBanco) ? limpio.toUpperCase() : limpio);
                    if (error) setError(null);
                  }}
                  className="ml-2 w-[9rem] rounded border border-border bg-input px-2 py-1.5 text-center text-lg tracking-[0.25em] text-on-surface1"
                />
              </label>
              <Button type="submit" variant="primary" size="sm" disabled={enviando || codigo.length < LARGO_MINIMO}>
                {enviando ? <Spinner size="xs" /> : t('enviar', 'Enviar')}
              </Button>
            </div>
          )}
          {desafio.type === 'approval' && (
            <Button type="submit" variant="primary" size="sm" className="mt-2" disabled={enviando}>
              {enviando ? <Spinner size="xs" /> : t('ya_aprobado', 'Ya lo he aprobado')}
            </Button>
          )}
        </form>
      )}

      {error && <p className="mt-3 rounded border border-destructive px-2 py-1 text-sm text-destructive-text" role="alert">{error}</p>}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {!terminada && (
          <>
            {/* Los dos en rojo (13/12/2026, petición del usuario): los dos cortan descargas. */}
            <Button type="button" variant="danger" size="sm" disabled={cancelando} onClick={() => cancelar(false)} title={t('cancelar_hint', 'Deja este banco y sigue con el siguiente')}>
              {t('cancelar', 'Cancelar')}
            </Button>
            <Button type="button" variant="danger" size="sm" disabled={cancelando} onClick={() => cancelar(true)} title={t('cancelar_todas_hint', 'Deja este banco y todos los pendientes')}>
              {t('cancelar_todas', 'Cancelar todas')}
            </Button>
          </>
        )}
        {terminada && (tanda.resumen?.error > 0 || tanda.resumen?.cancelada > 0) && (
          <Button type="button" variant="primary" size="sm" onClick={reintentar}>{t('reintentar', 'Reintentar los que fallaron')}</Button>
        )}
        {terminada && <Button type="button" variant="secondary" size="sm" onClick={cerrarResumen}>{t('cerrar', 'Cerrar')}</Button>}
      </div>
    </section>
  );
};

export default PopupDescargas;
