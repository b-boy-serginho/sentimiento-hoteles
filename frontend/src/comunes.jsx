// Piezas compartidas por la landing del hotel y el sistema del administrador.
import React, { useEffect } from 'react'

export const CLASES = ['negativo', 'neutro', 'positivo']
// Clases completas (no construidas por partes) para que Tailwind las detecte al compilar
export const FONDO_CLASE = { negativo: 'bg-negativo', neutro: 'bg-neutro', positivo: 'bg-positivo' }
export const TARJETA = 'rounded-lg bg-white p-6 shadow-[0_0_24px_rgba(4,11,20,0.08)]'
export const NOTA = 'text-sm text-slate-500'
export const CAMPO = 'w-full rounded-md border border-slate-300 px-3 py-2.5 placeholder:text-slate-400 focus:border-acento focus:ring-2 focus:ring-acento/25 focus:outline-none'
export const BOTON = 'rounded-full bg-acento px-7 py-2.5 font-menu font-medium text-white transition-colors hover:bg-acento-oscuro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento disabled:cursor-wait disabled:opacity-60'
export const BOTON_SECUNDARIO = 'rounded-full border border-slate-300 px-6 py-2.5 font-menu text-slate-600 transition-colors hover:border-acento hover:text-acento'

// Se redondea sobre el valor en milésimas para evitar errores de coma flotante (0.7855 -> 78.6 %)
export const porcentaje = (valor) => `${(Math.round(Number(valor) * 1000) / 10).toFixed(1)} %`
export const fecha = (iso) => new Date(iso).toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' })
// Fechas sin hora ("2026-12-20"): se leen en hora local para que no se corran un día por la zona horaria
export const fechaDia = (iso, opciones = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(`${iso}T00:00`).toLocaleDateString('es-BO', opciones)
export const hoyISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const sumarDias = (iso, dias) => {
  const d = new Date(`${iso}T00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}
export const diasEntre = (desde, hasta) => Math.round((new Date(`${hasta}T00:00Z`) - new Date(`${desde}T00:00Z`)) / 86400000)
export const bolivianos = (monto) => `${Number(monto).toLocaleString('es-BO')} Bs.`

export function Icono({ nombre, className = 'size-5' }) {
  const trazos = {
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    cerrar: <path d="M6 6l12 12M18 6 6 18" />,
    casa: <><path d="M4 11 12 4l8 7" /><path d="M6 10v10h12V10" /></>,
    mensaje: <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>,
    grafico: <path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
    codigo: <path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />,
    libro: <><path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z" /><path d="M5 16a4 4 0 0 1 4-4h10" /></>,
    github: <path d="M9 19c-4 1.3-4-2-6-2.5m12 5v-3.4a3 3 0 0 0-.8-2.3c2.7-.3 5.6-1.3 5.6-6a4.7 4.7 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.6 11.6 0 0 0-6 0C6.6 2.9 5.6 3.2 5.6 3.2a4.3 4.3 0 0 0-.1 3.2A4.7 4.7 0 0 0 4.2 9.6c0 4.6 2.9 5.7 5.6 6a3 3 0 0 0-.8 2.3V22" />,
    flecha: <path d="M12 5v14m-6-6 6 6 6-6" />,
    estrella: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
    usuarios: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" /></>,
    persona: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    salir: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
    cama: <path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5M7 11.5h.01" />,
    wifi: <path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01" />,
    taza: <path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3" />,
    piscina: <path d="M2 17c2 0 2-1.5 4-1.5S8 17 10 17s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M8 13V5a2 2 0 0 1 4 0M16 13V5a2 2 0 0 0-4 0M8 9h8" />,
    auto: <><path d="M5 16h14v-4l-2-5H7l-2 5z" /><path d="M5 12h14M7 19v-3M17 19v-3" /></>,
    reloj: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    ubicacion: <><path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
    basura: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
    ojo: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
    ojoTachado: <path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />,
    tv: <><rect x="3" y="5" width="18" height="12" rx="1" /><path d="M8 21h8" /></>,
    aire: <path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7" />,
    calendario: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
    izquierda: <path d="m15 5-7 7 7 7" />,
    derecha: <path d="m9 5 7 7-7 7" />,
    check: <path d="m5 12 5 5 9-10" />,
  }
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{trazos[nombre]}</svg>
  )
}

export function TituloSeccion({ children, descripcion, centrado }) {
  return (
    <div className={`mb-8 ${centrado ? 'text-center' : ''}`}>
      <h2 className={`relative pb-4 font-titulo text-3xl font-bold text-titulo after:absolute after:bottom-0 after:h-[3px] after:w-12 after:bg-acento ${centrado ? 'after:left-1/2 after:-translate-x-1/2' : 'after:left-0'}`}>
        {children}
      </h2>
      {descripcion && <p className={`mt-4 max-w-3xl text-slate-600 ${centrado ? 'mx-auto' : ''}`}>{descripcion}</p>}
    </div>
  )
}

export function Seccion({ id, alterna, ancho = 'max-w-5xl', children }) {
  return (
    <section id={id} className={`scroll-mt-16 px-6 py-16 sm:px-10 lg:px-16 ${alterna ? 'bg-fondo-alt' : 'bg-white'}`}>
      <div className={`mx-auto ${ancho}`}>{children}</div>
    </section>
  )
}

/** Etiqueta de color con el sentimiento que predijo el modelo. */
export function InsigniaSentimiento({ sentimiento, confianza }) {
  if (!sentimiento) return <span className="rounded-full bg-slate-200 px-3 py-0.5 font-menu text-xs font-medium text-slate-600">sin clasificar</span>
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 font-menu text-xs font-medium text-white capitalize ${FONDO_CLASE[sentimiento]}`}>
      {sentimiento}{confianza != null && <span className="opacity-80">· {porcentaje(confianza)}</span>}
    </span>
  )
}

/** Ventana modal: se cierra con la X, el botón Aceptar, Esc o tocando el fondo. */
export function Modal({ titulo, onCerrar, children, ancho = 'max-w-md', textoBoton = 'Aceptar' }) {
  useEffect(() => {
    const cerrarConEscape = (e) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', cerrarConEscape)
    const desborde = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', cerrarConEscape); document.body.style.overflow = desborde }
  }, [onCerrar])
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-lateral/70 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-modal" onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[90vh] w-full ${ancho} flex-col rounded-lg bg-white shadow-2xl`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <h2 id="titulo-modal" className="font-titulo text-xl font-bold text-titulo">{titulo}</h2>
          <button onClick={onCerrar} aria-label="Cerrar"
            className="-mr-2 grid size-9 shrink-0 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-titulo">
            <Icono nombre="cerrar" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        <div className="flex justify-end border-t border-slate-100 px-6 py-4">
          <button onClick={onCerrar} autoFocus className={BOTON}>{textoBoton}</button>
        </div>
      </div>
    </div>
  )
}
