// Página de una habitación como producto: galería, opciones, fechas, precio y reserva.
import React, { useCallback, useEffect, useState } from 'react'
import { pedir, pedirConReintentos } from './api'
import {
  BOTON, BOTON_SECUNDARIO, CAMPO, Icono, NOTA, TARJETA, bolivianos, diasEntre, fechaDia, hoyISO, sumarDias,
} from './comunes'
import { TarjetaResena } from './Landing'

const OPCION = 'rounded-md border px-3 py-1.5 text-sm transition-colors'
const opcion = (activa) => `${OPCION} ${activa ? 'border-acento bg-acento/10 text-acento-oscuro' : 'border-slate-300 text-slate-700 hover:border-acento'}`
const ETIQUETA = 'mb-2 block font-titulo text-sm font-bold text-titulo'

/** Mismo cálculo que bd.precio_por_noche en la API (la API recalcula el total al reservar). */
function precioPorNoche(h, huespedes, desayuno) {
  const t = h.tarifas
  return h.precio_noche + Math.max(0, huespedes - t.personas_incluidas) * t.persona_extra + (desayuno ? huespedes * t.desayuno_por_persona : 0)
}

/** Foto a pantalla completa: flechas, teclado (← → Esc) y deslizar con el dedo. */
function VisorFotos({ imagenes, nombre, actual, onMover, onElegir, onCerrar }) {
  const [inicioToque, setInicioToque] = useState(null)
  useEffect(() => {
    const teclas = (e) => {
      if (e.key === 'Escape') onCerrar()
      else if (e.key === 'ArrowLeft') onMover(-1)
      else if (e.key === 'ArrowRight') onMover(1)
    }
    window.addEventListener('keydown', teclas)
    // Sin desplazamiento de la página de fondo mientras el visor está abierto.
    const desborde = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', teclas); document.body.style.overflow = desborde }
  }, [onMover, onCerrar])

  function alSoltar(e) {
    if (inicioToque === null) return
    const distancia = e.changedTouches[0].clientX - inicioToque
    if (Math.abs(distancia) > 50) onMover(distancia > 0 ? -1 : 1)
    setInicioToque(null)
  }

  const sinCerrar = (accion) => (e) => { e.stopPropagation(); accion() }
  return (
    <div role="dialog" aria-modal="true" aria-label={`Fotos de ${nombre}`} onClick={onCerrar}
      onTouchStart={(e) => setInicioToque(e.touches[0].clientX)} onTouchEnd={alSoltar}
      className="fixed inset-0 z-50 flex flex-col bg-black/70 text-white">
      <button onClick={onCerrar} aria-label="Cerrar" autoFocus
        className="absolute top-3 right-3 z-10 p-1 drop-shadow transition-opacity hover:opacity-75">
        <Icono nombre="cerrar" className="size-7 stroke-[2.6]" />
      </button>
      <div className="relative flex min-h-0 flex-1 items-center justify-center sm:px-16">
        <img src={imagenes[actual]} alt={`${nombre}, foto ${actual + 1} de ${imagenes.length}`} onClick={(e) => e.stopPropagation()}
          className="max-h-full w-full object-contain sm:w-auto sm:max-w-full" />
        {['izquierda', 'derecha'].map((lado) => (
          <button key={lado} onClick={sinCerrar(() => onMover(lado === 'izquierda' ? -1 : 1))}
            aria-label={lado === 'izquierda' ? 'Foto anterior' : 'Foto siguiente'}
            className={`absolute top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded bg-black/40 transition-colors hover:bg-black/60 ${lado === 'izquierda' ? 'left-2' : 'right-2'}`}>
            <Icono nombre={lado} className="size-4" />
          </button>
        ))}
      </div>
      <div className="flex justify-center gap-2 px-3 pt-2 pb-6">
        {imagenes.map((src, i) => (
          <button key={src} onClick={sinCerrar(() => onElegir(i))} aria-label={`Ver foto ${i + 1}`} aria-current={i === actual}
            className={`overflow-hidden border-4 transition-opacity ${i === actual ? 'border-white' : 'border-white/60 opacity-70 hover:opacity-100'}`}>
            <img src={src} alt="" width="96" height="96" className="h-20 w-24 object-cover sm:h-24 sm:w-32" />
          </button>
        ))}
      </div>
    </div>
  )
}

function Galeria({ imagenes, nombre }) {
  const [actual, setActual] = useState(0)
  const [ampliada, setAmpliada] = useState(false)
  const mover = useCallback((paso) => setActual((a) => (a + paso + imagenes.length) % imagenes.length), [imagenes.length])
  const cerrar = useCallback(() => setAmpliada(false), [])
  return (
    <div>
      <div className="relative overflow-hidden rounded-lg bg-slate-100">
        <button onClick={() => setAmpliada(true)} aria-label="Ver foto en grande" className="block w-full cursor-zoom-in">
          <img src={imagenes[actual]} alt={`${nombre}, foto ${actual + 1} de ${imagenes.length}`} width="1200" height="800"
            className="aspect-[4/3] w-full object-cover" />
        </button>
        {['izquierda', 'derecha'].map((lado) => (
          <button key={lado} onClick={() => mover(lado === 'izquierda' ? -1 : 1)} aria-label={lado === 'izquierda' ? 'Foto anterior' : 'Foto siguiente'}
            className={`absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/80 text-titulo shadow transition-colors hover:bg-white ${lado === 'izquierda' ? 'left-3' : 'right-3'}`}>
            <Icono nombre={lado} />
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-3">
        {imagenes.map((src, i) => (
          <button key={src} onClick={() => setActual(i)} aria-label={`Ver foto ${i + 1}`} aria-current={i === actual}
            className={`overflow-hidden rounded-md border-2 transition-colors ${i === actual ? 'border-acento' : 'border-transparent opacity-70 hover:opacity-100'}`}>
            <img src={src} alt="" width="96" height="64" className="h-16 w-24 object-cover" />
          </button>
        ))}
      </div>
      {ampliada && <VisorFotos imagenes={imagenes} nombre={nombre} actual={actual} onMover={mover} onElegir={setActual} onCerrar={cerrar} />}
    </div>
  )
}

function Confirmacion({ resumen, ocupado, error, onConfirmar, onCerrar }) {
  useEffect(() => {
    const cerrarConEscape = (e) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', cerrarConEscape)
    return () => window.removeEventListener('keydown', cerrarConEscape)
  }, [onCerrar])
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-lateral/70 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-confirmar" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-white p-8 shadow-2xl">
        <h2 id="titulo-confirmar" className="font-titulo text-2xl font-bold text-titulo">Confirma tu reserva</h2>
        <dl className="mt-5 divide-y divide-slate-100 text-sm">
          {resumen.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-500">{etiqueta}</dt><dd className="text-right font-medium text-titulo">{valor}</dd>
            </div>
          ))}
        </dl>
        {error && <p role="alert" className="mt-3 text-sm text-negativo">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onCerrar} className={BOTON_SECUNDARIO}>Volver</button>
          <button onClick={onConfirmar} disabled={ocupado} className={BOTON}>{ocupado ? 'Reservando…' : 'Confirmar reserva'}</button>
        </div>
      </div>
    </div>
  )
}

export default function Habitacion({ slug, sesion, onAcceso, onIr }) {
  const [habitacion, setHabitacion] = useState(null)
  const [errorCarga, setErrorCarga] = useState('')
  const [camas, setCamas] = useState('')
  const [desayuno, setDesayuno] = useState(true)
  const [huespedes, setHuespedes] = useState(2)
  const [entrada, setEntrada] = useState(() => sumarDias(hoyISO(), 1))
  const [salida, setSalida] = useState(() => sumarDias(hoyISO(), 2))
  const [disponibilidad, setDisponibilidad] = useState(null)
  const [confirmando, setConfirmando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [reserva, setReserva] = useState(null)
  const [resenas, setResenas] = useState([])

  useEffect(() => {
    pedirConReintentos(`/habitaciones/${slug}`)
      .then((h) => { setHabitacion(h); setCamas(h.opciones_camas[0]); setHuespedes(Math.min(2, h.capacidad)); document.title = `${h.nombre} · Hotel Mirador` })
      .catch((e) => setErrorCarga(e.message))
    pedir('/resenas/recientes').then(setResenas).catch(() => setResenas([]))
  }, [slug])

  const noches = diasEntre(entrada, salida)
  const fechasValidas = entrada >= hoyISO() && noches >= 1 && noches <= 30
  useEffect(() => {
    if (!habitacion || !fechasValidas) { setDisponibilidad(null); return }
    let vigente = true
    pedir(`/habitaciones/${slug}/disponibilidad?entrada=${entrada}&salida=${salida}`)
      .then((d) => { if (vigente) setDisponibilidad(d) })
      .catch(() => { if (vigente) setDisponibilidad(null) })
    return () => { vigente = false }
  }, [habitacion, slug, entrada, salida, fechasValidas, reserva])     // tras reservar, vuelve a consultar

  if (errorCarga) return <div className={`${TARJETA} mx-auto mt-10 max-w-xl text-center`}><p className="text-negativo">{errorCarga}</p></div>
  if (!habitacion) return <p className={`${NOTA} py-20 text-center`}>Cargando habitación…</p>

  const porNoche = precioPorNoche(habitacion, huespedes, desayuno)
  const total = porNoche * Math.max(noches, 0)

  function cambiarEntrada(valor) {
    setEntrada(valor)
    if (valor && diasEntre(valor, salida) < 1) setSalida(sumarDias(valor, 1))
  }
  function pedirReserva() {
    setError('')
    if (!sesion) { onAcceso('login'); return }
    setConfirmando(true)
  }
  async function confirmar() {
    setOcupado(true); setError('')
    try {
      setReserva(await pedir('/reservas', { metodo: 'POST', cuerpo: { habitacion: slug, entrada, salida, huespedes, camas, desayuno } }))
      setConfirmando(false)
    } catch (e) { setError(e.message) }
    finally { setOcupado(false) }
  }

  const resumen = [
    ['Habitación', habitacion.nombre],
    ['Entrada', fechaDia(entrada, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })],
    ['Salida', fechaDia(salida, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })],
    ['Noches', noches],
    ['Huéspedes', huespedes],
    ['Camas', camas],
    ['Desayuno', desayuno ? 'Incluido' : 'No incluido'],
    ['Total', bolivianos(total)],
  ]

  return (
    <div className="mx-auto max-w-6xl px-6 pt-24 pb-16">
      <nav aria-label="Ruta" className="mb-6 flex items-center gap-2 text-sm text-slate-500">
        <a href="/#habitaciones" onClick={(e) => { e.preventDefault(); onIr('/#habitaciones') }} className="hover:text-acento">Habitaciones</a>
        <Icono nombre="derecha" className="size-3.5" /><span className="text-titulo">{habitacion.nombre}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2">
        <Galeria imagenes={habitacion.imagenes} nombre={habitacion.nombre} />

        <div>
          <h1 className="font-titulo text-3xl font-bold text-titulo">{habitacion.nombre}</h1>
          <p className="mt-1 flex gap-0.5 text-acento" aria-label={`${habitacion.estrellas} estrellas`}>
            {Array.from({ length: habitacion.estrellas }, (_, k) => <Icono key={k} nombre="estrella" className="size-4 fill-current" />)}
          </p>
          <p className="mt-4 leading-relaxed text-slate-600">{habitacion.descripcion}</p>
          <hr className="my-6 border-slate-200" />

          <fieldset className="mb-5">
            <legend className={ETIQUETA}>Camas</legend>
            <div className="flex flex-wrap gap-2">
              {habitacion.opciones_camas.map((c) => <button key={c} type="button" aria-pressed={camas === c} onClick={() => setCamas(c)} className={opcion(camas === c)}>{c}</button>)}
            </div>
          </fieldset>
          <fieldset className="mb-5">
            <legend className={ETIQUETA}>Desayuno</legend>
            <div className="flex flex-wrap gap-2">
              {[[true, 'Incluido'], [false, 'No incluido']].map(([valor, etiqueta]) => (
                <button key={etiqueta} type="button" aria-pressed={desayuno === valor} onClick={() => setDesayuno(valor)} className={opcion(desayuno === valor)}>{etiqueta}</button>
              ))}
            </div>
          </fieldset>
          <div className="mb-6">
            <label htmlFor="huespedes" className={ETIQUETA}>Huéspedes</label>
            <select id="huespedes" value={huespedes} onChange={(e) => setHuespedes(Number(e.target.value))} className={`${CAMPO} max-w-xs`}>
              {Array.from({ length: habitacion.capacidad }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? 'persona' : 'personas'}</option>)}
            </select>
          </div>

          <hr className="mb-6 border-slate-200" />
          <p className={ETIQUETA}>Periodo de estadía</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500" htmlFor="entrada">Entrada</label>
              <input id="entrada" type="date" min={hoyISO()} value={entrada} onChange={(e) => cambiarEntrada(e.target.value)} className={`${CAMPO} px-2`} />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500" htmlFor="salida">Salida</label>
              <input id="salida" type="date" min={sumarDias(entrada || hoyISO(), 1)} value={salida} onChange={(e) => setSalida(e.target.value)} className={`${CAMPO} px-2`} />
            </div>
          </div>
          <p className="mt-2 flex items-center gap-2 text-sm" aria-live="polite">
            {!fechasValidas ? <span className="text-negativo">Elige una entrada desde hoy y entre 1 y 30 noches.</span>
              : !disponibilidad ? <span className="text-slate-400">Consultando disponibilidad…</span>
                : disponibilidad.disponible
                  ? <><span className="size-2 rounded-full bg-positivo" />Disponible · {disponibilidad.libres === 1 ? 'queda 1 habitación' : `quedan ${disponibilidad.libres} habitaciones`}</>
                  : <><span className="size-2 rounded-full bg-negativo" /><span className="text-negativo">Sin disponibilidad en esas fechas</span></>}
          </p>

          <div className={`${TARJETA} mt-6 border border-slate-100`}>
            {reserva ? (
              <div aria-live="polite">
                <p className="flex items-center gap-2 font-titulo text-xl font-bold text-positivo"><Icono nombre="check" className="size-6" />¡Reserva confirmada!</p>
                <p className="mt-2 text-slate-600">
                  Código <strong className="text-titulo">{reserva.codigo}</strong> · {reserva.noches} {reserva.noches === 1 ? 'noche' : 'noches'} · total <strong className="text-titulo">{bolivianos(reserva.total)}</strong>
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button onClick={() => onIr('/mis-reservas')} className={BOTON}>Ver mis reservas</button>
                  <button onClick={() => setReserva(null)} className={BOTON_SECUNDARIO}>Hacer otra reserva</button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-baseline justify-between">
                  <span className="text-slate-500">Precio</span>
                  <span><span className="font-titulo text-3xl font-bold text-titulo">{bolivianos(porNoche)}</span> <span className="text-sm text-slate-500">/ noche</span></span>
                </div>
                <dl className="mt-4 space-y-1 border-t border-slate-100 pt-4 text-sm text-slate-600">
                  <div className="flex justify-between"><dt>Habitación ({huespedes > habitacion.tarifas.personas_incluidas ? `${huespedes} personas` : `hasta ${habitacion.tarifas.personas_incluidas} personas`})</dt>
                    <dd>{bolivianos(porNoche - (desayuno ? huespedes * habitacion.tarifas.desayuno_por_persona : 0))}</dd></div>
                  {desayuno && <div className="flex justify-between"><dt>Desayuno ({huespedes} × {habitacion.tarifas.desayuno_por_persona} Bs.)</dt><dd>{bolivianos(huespedes * habitacion.tarifas.desayuno_por_persona)}</dd></div>}
                  <div className="flex justify-between font-medium text-titulo"><dt>{Math.max(noches, 0)} {noches === 1 ? 'noche' : 'noches'}</dt><dd>{bolivianos(total)}</dd></div>
                </dl>
                <button onClick={pedirReserva} disabled={!fechasValidas || disponibilidad?.disponible === false}
                  className={`${BOTON} mt-5 flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed`}>
                  <Icono nombre="calendario" className="size-5" />{sesion ? 'Reservar' : 'Inicia sesión para reservar'}
                </button>
                <p className={`${NOTA} mt-3 text-center`}>Pagas en el hotel. Cancelación sin costo hasta un día antes de la entrada.</p>
              </>
            )}
          </div>
        </div>
      </div>

      <section className="mt-14 grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="font-titulo text-2xl font-bold text-titulo">Especificaciones</h2>
          <dl className="mt-4 divide-y divide-slate-200 border-y border-slate-200 text-sm">
            {[['Capacidad', `Hasta ${habitacion.capacidad} personas`], ...habitacion.especificaciones].map(([nombre, valor]) => (
              <div key={nombre} className="flex justify-between gap-4 py-3"><dt className="text-titulo">{nombre}</dt><dd className="text-right text-slate-600">{valor}</dd></div>
            ))}
          </dl>
        </div>
        <details className="group h-fit rounded-lg border border-slate-200 p-5" open>
          <summary className="flex cursor-pointer list-none items-center justify-between font-titulo text-2xl font-bold text-titulo">
            Reseñas de los huéspedes
            <span className="text-2xl text-slate-400 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
          </summary>
          {resenas.length === 0 ? <p className={`${NOTA} mt-4`}>Aún no hay reseñas.</p> : (
            <div className="mt-4 grid max-h-[32rem] gap-4 overflow-y-auto pr-1">
              {resenas.slice(0, 4).map((r) => <TarjetaResena key={r.id} resena={r} />)}
            </div>
          )}
        </details>
      </section>

      {confirmando && <Confirmacion resumen={resumen} ocupado={ocupado} error={error} onConfirmar={confirmar} onCerrar={() => setConfirmando(false)} />}
    </div>
  )
}
