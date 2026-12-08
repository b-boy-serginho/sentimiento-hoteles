// Asistente del hotel (proyecto final): chat flotante que habla con el agente en /api/agente.
// Cada respuesta muestra la ruta elegida y, según el flujo:
//   - opinión: el sentimiento y las probabilidades que devolvió la regresión logística (TF-IDF);
//   - reservas: una tarjeta con la disponibilidad real y el enlace a la habitación.
// En "Ver registro" están las decisiones, las herramientas ejecutadas y sus resultados.
import React, { useEffect, useRef, useState } from 'react'
import { pedir } from './api'
import {
  BOTON, CAMPO, CLASES, FONDO_CLASE, Icono, bolivianos, fechaDia, hoyISO, porcentaje, sumarDias,
} from './comunes'

const RUTAS = {
  resena: { texto: 'Opinión', icono: 'estrella' },
  reservas: { texto: 'Reservas', icono: 'calendario' },
  fuera_de_alcance: { texto: 'Fuera de alcance', icono: 'info' },
}
const TIPOS = { pregunta: 'Necesito un dato', rechazo: 'No disponible', error: 'Error' }
const TEXTO_CLASE = { negativo: 'text-negativo', neutro: 'text-neutro', positivo: 'text-positivo' }
const MAX_TURNOS = 10

function sugerencias() {
  const entrada = sumarDias(hoyISO(), 14)
  return [
    { icono: 'estrella', texto: 'La habitación estaba sucia, el aire acondicionado no funcionaba y nadie de recepción nos ayudó.' },
    { icono: 'calendario', texto: `¿Está disponible la Suite Mirador del ${entrada} al ${sumarDias(entrada, 3)}?` },
    { icono: 'mensaje', texto: 'Quiero dejar mi opinión sobre el hotel' },
  ]
}

// --- Texto con formato ligero (negritas y listas), sin mostrar los asteriscos ---------------

function enLinea(texto) {
  return texto.split(/(\*\*[^*]+\*\*)/g).map((parte, i) =>
    parte.startsWith('**') && parte.endsWith('**') && parte.length > 4
      ? <strong key={i} className="font-semibold text-titulo">{parte.slice(2, -2)}</strong>
      : parte)
}

function TextoEnriquecido({ texto }) {
  const bloques = []
  for (const linea of texto.split('\n')) {
    const vineta = linea.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/)
    const ultimo = bloques[bloques.length - 1]
    if (vineta) {
      if (ultimo?.tipo === 'lista') ultimo.items.push(vineta[1])
      else bloques.push({ tipo: 'lista', items: [vineta[1]] })
    } else if (linea.trim()) {
      if (ultimo?.tipo === 'parrafo') ultimo.lineas.push(linea.trim())
      else bloques.push({ tipo: 'parrafo', lineas: [linea.trim()] })
    } else {
      bloques.push({ tipo: 'corte' })
    }
  }
  return (
    <div className="space-y-2 leading-relaxed text-slate-700">
      {bloques.map((b, i) => {
        if (b.tipo === 'lista') {
          return (
            <ul key={i} className="space-y-1">
              {b.items.map((item, j) => (
                <li key={j} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-acento" />{enLinea(item)}</li>
              ))}
            </ul>
          )
        }
        if (b.tipo === 'parrafo') return <p key={i}>{enLinea(b.lineas.join(' '))}</p>
        return null
      })}
    </div>
  )
}

// --- Tarjetas con los resultados reales de las herramientas ---------------------------------

function TarjetaSentimiento({ datos }) {
  const { sentimiento, probabilidades = {}, aspectos = [] } = datos
  return (
    <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-menu text-[11px] tracking-wide text-slate-500 uppercase">Sentimiento detectado</p>
        <p className={`font-titulo text-base font-bold capitalize ${TEXTO_CLASE[sentimiento]}`}>{sentimiento}</p>
      </div>
      <div className="mt-2 space-y-1.5">
        {CLASES.map((clase) => {
          const valor = probabilidades[clase] ?? 0
          return (
            <div key={clase} className="grid grid-cols-[4.5rem_1fr_3.2rem] items-center gap-2 text-xs">
              <span className={`capitalize ${clase === sentimiento ? 'font-semibold text-slate-700' : 'text-slate-500'}`}>{clase}</span>
              <span className="h-2 overflow-hidden rounded-full bg-slate-200">
                <span className={`block h-full rounded-full ${FONDO_CLASE[clase]} ${clase === sentimiento ? '' : 'opacity-40'}`}
                  style={{ width: `${Math.round(valor * 100)}%` }} />
              </span>
              <span className="text-right tabular-nums text-slate-600">{porcentaje(valor)}</span>
            </div>
          )
        })}
      </div>
      {aspectos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {aspectos.map((a) => <span key={a} className="rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-600 ring-1 ring-slate-200">{a}</span>)}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">Clasificado con regresión logística sobre TF-IDF.</p>
    </div>
  )
}

function Dato({ etiqueta, valor }) {
  return (
    <div>
      <p className="text-[11px] text-slate-500">{etiqueta}</p>
      <p className="font-medium text-slate-700">{valor}</p>
    </div>
  )
}

function TarjetaDisponibilidad({ d, onIr }) {
  const opciones = { day: 'numeric', month: 'short' }
  return (
    <div className="mt-3 overflow-hidden rounded-md border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2">
        <p className="flex items-center gap-1.5 font-titulo font-bold text-titulo"><Icono nombre="cama" className="size-4" />{d.nombre}</p>
        <span className={`rounded-full px-2 py-0.5 font-menu text-[11px] font-medium text-white ${d.disponible ? 'bg-positivo' : 'bg-negativo'}`}>
          {d.disponible ? `${d.libres} libre${d.libres === 1 ? '' : 's'}` : 'Sin disponibilidad'}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-3 px-3 py-2.5 text-sm">
        <Dato etiqueta="Entrada" valor={fechaDia(d.entrada, opciones)} />
        <Dato etiqueta="Salida" valor={fechaDia(d.salida, opciones)} />
        <Dato etiqueta="Noches" valor={d.noches} />
        <Dato etiqueta="Por noche" valor={bolivianos(d.precio_noche)} />
        <div className="col-span-2">
          <p className="text-[11px] text-slate-500">Total estimado</p>
          <p className="font-titulo text-base font-bold text-titulo">{bolivianos(d.precio_noche * d.noches)}</p>
        </div>
      </div>
      {d.disponible && (
        <button onClick={() => onIr(`/habitaciones/${d.habitacion}`)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-slate-200 py-2 font-menu text-sm font-medium text-acento transition-colors hover:bg-acento/5">
          Ver habitación y reservar <Icono nombre="derecha" className="size-4" />
        </button>
      )}
    </div>
  )
}

// --- Registro de la ejecución --------------------------------------------------------------

function Registro({ registro }) {
  const json = (valor) => JSON.stringify(valor, null, 1)
  return (
    <details className="group mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
      <summary className="flex cursor-pointer list-none items-center gap-1 select-none hover:text-acento">
        <Icono nombre="derecha" className="size-3.5 transition-transform group-open:rotate-90" />
        Ver registro · {registro.herramientas.length} herramienta{registro.herramientas.length === 1 ? '' : 's'} · {registro.segundos} s
      </summary>
      <div className="mt-2 space-y-2 rounded-md bg-slate-50 p-2">
        {registro.ruta && (
          <p><b>Ruta:</b> {registro.ruta.ruta} · confianza {porcentaje(registro.ruta.confianza)} · {registro.ruta.motivo}</p>
        )}
        <ol className="space-y-0.5">
          {registro.pasos.map((p, i) => (
            <li key={i}><span className="text-slate-400">{i + 1}.</span> {p.paso}{p.decision && <> → <b>{p.decision}</b></>}</li>
          ))}
        </ol>
        {registro.herramientas.map((h, i) => (
          <div key={i} className={`rounded border p-1.5 ${h.error ? 'border-negativo/40 bg-negativo/5' : 'border-slate-200 bg-white'}`}>
            <p className="font-medium text-slate-700">🔧 {h.nombre}{h.error && ' (error)'} · {h.milisegundos} ms</p>
            <pre className="mt-1 whitespace-pre-wrap break-words">entrada: {json(h.entrada)}</pre>
            <pre className="whitespace-pre-wrap break-words">resultado: {json(h.resultado)}</pre>
          </div>
        ))}
        {registro.errores.length > 0 && <p className="text-negativo"><b>Errores:</b> {registro.errores.join(' · ')}</p>}
        <p>{registro.uso.llamadas ?? 0} llamadas al modelo · ≈ ${(registro.uso.costo_usd ?? 0).toFixed(4)} · id {registro.id}</p>
      </div>
    </details>
  )
}

// --- Mensajes --------------------------------------------------------------------------------

function Burbuja({ mensaje, onIr }) {
  if (mensaje.rol === 'huesped') {
    return <div className="ml-12 rounded-2xl rounded-br-sm bg-acento px-3.5 py-2 text-sm leading-relaxed text-white shadow-sm">{mensaje.texto}</div>
  }
  const { datos = {}, tipo, registro } = mensaje
  const ruta = RUTAS[datos.ruta]
  const marco = tipo === 'error' ? 'border-negativo/40 bg-negativo/5'
    : tipo === 'pregunta' ? 'border-acento/40 bg-acento/5' : 'border-slate-200 bg-white'
  return (
    <div className="mr-4 flex gap-2">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-lateral font-titulo text-xs font-bold text-white">H</span>
      <div className={`min-w-0 flex-1 rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-sm shadow-sm ${marco}`}>
        {(ruta || TIPOS[tipo]) && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            {ruta && (
              <span className="inline-flex items-center gap-1 rounded-full bg-titulo/10 px-2 py-0.5 font-menu text-[11px] text-titulo">
                <Icono nombre={ruta.icono} className="size-3" />{ruta.texto}
              </span>
            )}
            {TIPOS[tipo] && (
              <span className={`rounded-full px-2 py-0.5 font-menu text-[11px] ${tipo === 'error' ? 'bg-negativo/15 text-negativo' : 'bg-acento/15 text-acento-oscuro'}`}>
                {TIPOS[tipo]}
              </span>
            )}
          </div>
        )}
        <TextoEnriquecido texto={mensaje.texto} />
        {datos.sentimiento && <TarjetaSentimiento datos={datos} />}
        {datos.disponibilidad && <TarjetaDisponibilidad d={datos.disponibilidad} onIr={onIr} />}
        {registro && <Registro registro={registro} />}
      </div>
    </div>
  )
}

function Escribiendo() {
  return (
    <div className="flex items-center gap-2 text-xs text-slate-400">
      <span className="grid size-7 place-items-center rounded-full bg-lateral font-titulo text-xs font-bold text-white">H</span>
      <span className="flex gap-1 rounded-2xl bg-white px-3 py-2.5 shadow-sm" aria-label="El asistente está escribiendo">
        {[0, 150, 300].map((retraso) => (
          <span key={retraso} className="size-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${retraso}ms` }} />
        ))}
      </span>
    </div>
  )
}

export default function Asistente({ sesion, onAcceso, onIr }) {
  const [abierto, setAbierto] = useState(false)
  const [mensajes, setMensajes] = useState([])
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const fin = useRef(null)

  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [mensajes, enviando])
  // Al cerrar sesión se borra la conversación.
  useEffect(() => { if (!sesion) setMensajes([]) }, [sesion])

  async function enviar(contenido) {
    const mensaje = contenido.trim()
    if (!mensaje || enviando) return
    const historial = mensajes.slice(-MAX_TURNOS).map((m) => ({ rol: m.rol, contenido: m.texto }))
    setMensajes((previos) => [...previos, { rol: 'huesped', texto: mensaje }])
    setTexto('')
    setEnviando(true)
    try {
      const r = await pedir('/agente', { metodo: 'POST', cuerpo: { mensaje, historial } })
      setMensajes((previos) => [...previos, { rol: 'asistente', texto: r.respuesta, tipo: r.tipo, datos: r.datos, registro: r.registro }])
    } catch (e) {
      const texto = e.reintentable ? 'El asistente no está disponible en este momento. Inténtalo más tarde.' : e.message
      setMensajes((previos) => [...previos, { rol: 'asistente', texto, tipo: 'error' }])
    } finally {
      setEnviando(false)
    }
  }

  if (!abierto) {
    return (
      <button onClick={() => setAbierto(true)} aria-label="Abrir el asistente del hotel"
        className="fixed right-5 bottom-5 z-[60] flex items-center gap-2 rounded-full bg-acento px-5 py-3 font-menu text-sm font-medium text-white shadow-lg transition-colors hover:bg-acento-oscuro">
        <Icono nombre="mensaje" />Asistente
      </button>
    )
  }

  return (
    <section aria-label="Asistente del hotel"
      className="fixed right-3 bottom-3 z-[60] flex h-[min(640px,calc(100vh-1.5rem))] w-[min(420px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl bg-fondo-alt shadow-2xl ring-1 ring-black/5">
      <header className="flex items-center justify-between gap-2 bg-lateral px-4 py-3 text-white">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-acento"><Icono nombre="mensaje" className="size-5" /></span>
          <div>
            <h2 className="font-titulo text-base leading-tight font-bold">Asistente del hotel</h2>
            <p className="text-xs text-lateral-texto">Opiniones · habitaciones · disponibilidad</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {mensajes.length > 0 && (
            <button onClick={() => setMensajes([])} className="rounded-full px-2.5 py-1 font-menu text-xs text-white/70 hover:bg-white/10 hover:text-white">Nueva</button>
          )}
          <button onClick={() => setAbierto(false)} aria-label="Cerrar el asistente" className="grid size-8 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
            <Icono nombre="cerrar" />
          </button>
        </div>
      </header>

      {!sesion ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center text-sm text-slate-600">
          <p>Inicia sesión para conversar con el asistente.</p>
          <button onClick={() => onAcceso('login')} className={BOTON}>Iniciar sesión</button>
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-4 overflow-y-auto p-3">
            {mensajes.length === 0 && (
              <div className="space-y-2 text-sm text-slate-600">
                <p className="px-1">Hola, {sesion.usuario.nombre.split(' ')[0]} 👋 Cuéntame cómo fue tu estadía o pregúntame por la disponibilidad de una habitación.</p>
                {sugerencias().map((s) => (
                  <button key={s.texto} onClick={() => enviar(s.texto)}
                    className="flex w-full items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-600 transition-colors hover:border-acento hover:text-acento">
                    <Icono nombre={s.icono} className="mt-0.5 size-4 shrink-0 text-acento" />{s.texto}
                  </button>
                ))}
              </div>
            )}
            {mensajes.map((m, i) => <Burbuja key={i} mensaje={m} onIr={onIr} />)}
            {enviando && <Escribiendo />}
            <div ref={fin} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); enviar(texto) }} className="flex gap-2 border-t border-slate-200 bg-white p-3">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} disabled={enviando}
              placeholder="Escribe tu mensaje…" aria-label="Mensaje para el asistente" className={`${CAMPO} py-2 text-sm`} />
            <button type="submit" disabled={enviando || !texto.trim()} className={`${BOTON} px-4`}>Enviar</button>
          </form>
        </>
      )}
    </section>
  )
}
