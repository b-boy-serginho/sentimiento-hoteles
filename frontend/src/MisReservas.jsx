// Reservas del usuario de la sesión, con la opción de cancelarlas.
import React, { useEffect, useState } from 'react'
import { pedir } from './api'
import { BOTON, BOTON_SECUNDARIO, Icono, NOTA, TARJETA, TituloSeccion, bolivianos, fechaDia, hoyISO } from './comunes'

export function EstadoReserva({ estado }) {
  return estado === 'confirmada'
    ? <span className="rounded-full bg-positivo/10 px-2.5 py-0.5 font-menu text-xs font-medium text-positivo">Confirmada</span>
    : <span className="rounded-full bg-slate-200 px-2.5 py-0.5 font-menu text-xs font-medium text-slate-600">Cancelada</span>
}

export default function MisReservas({ sesion, onAcceso, onIr }) {
  const [reservas, setReservas] = useState(null)
  const [error, setError] = useState('')
  const cargar = () => pedir('/reservas/mias').then(setReservas).catch((e) => setError(e.message))
  useEffect(() => {
    document.title = 'Mis reservas · Hotel Mirador'
    if (sesion) cargar(); else setReservas(null)
  }, [sesion?.usuario.id])

  async function cancelar(r) {
    if (!window.confirm(`¿Cancelar la reserva ${r.codigo} de ${r.habitacion.nombre}?`)) return
    try { await pedir(`/reservas/${r.id}/cancelar`, { metodo: 'POST' }); cargar() }
    catch (e) { window.alert(e.message) }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 pt-28 pb-16">
      <TituloSeccion descripcion="Tus estadías en el hotel. Puedes cancelar sin costo hasta un día antes de la entrada.">Mis reservas</TituloSeccion>
      {!sesion ? (
        <div className={`${TARJETA} text-center`}>
          <p className="text-slate-600">Inicia sesión para ver tus reservas.</p>
          <button onClick={() => onAcceso('login')} className={`${BOTON} mt-4`}>Iniciar sesión</button>
        </div>
      ) : error ? <div className={TARJETA}><p className="text-negativo">{error}</p></div>
        : reservas === null ? <p className={NOTA}>Cargando reservas…</p>
          : reservas.length === 0 ? (
            <div className={`${TARJETA} text-center`}>
              <p className="text-slate-600">Todavía no tienes reservas.</p>
              <button onClick={() => onIr('/#habitaciones')} className={`${BOTON} mt-4`}>Ver habitaciones</button>
            </div>
          ) : (
            <ul className="space-y-4">
              {reservas.map((r) => (
                <li key={r.id} className={`${TARJETA} flex flex-col gap-4 p-4 sm:flex-row ${r.estado === 'cancelada' ? 'opacity-70' : ''}`}>
                  <img src={r.habitacion.imagen} alt="" width="160" height="110" className="h-32 w-full rounded-md object-cover sm:h-auto sm:w-40" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-titulo text-lg font-bold text-titulo">{r.habitacion.nombre}</h3>
                      <EstadoReserva estado={r.estado} />
                      <span className="text-xs text-slate-400">{r.codigo}</span>
                    </div>
                    <p className="mt-1 flex items-center gap-2 text-sm text-slate-600">
                      <Icono nombre="calendario" className="size-4" />{fechaDia(r.entrada)} → {fechaDia(r.salida)} · {r.noches} {r.noches === 1 ? 'noche' : 'noches'}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">{r.huespedes} {r.huespedes === 1 ? 'persona' : 'personas'} · {r.camas} · desayuno {r.desayuno ? 'incluido' : 'no incluido'}</p>
                  </div>
                  <div className="flex flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <span className="font-titulo text-xl font-bold text-titulo">{bolivianos(r.total)}</span>
                    {r.estado === 'confirmada' && r.entrada > hoyISO() && (
                      <button onClick={() => cancelar(r)} className={`${BOTON_SECUNDARIO} px-4 py-1.5 text-sm hover:border-negativo hover:text-negativo`}>Cancelar</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
    </div>
  )
}
