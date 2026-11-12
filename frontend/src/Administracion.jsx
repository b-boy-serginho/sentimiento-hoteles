// Secciones del administrador: reseñas de huéspedes, reservas y usuarios (datos de la base de datos).
import React, { useCallback, useEffect, useState } from 'react'
import { pedir } from './api'
import { Barras, Preprocesamiento } from './Analisis'
import { FONDO_CLASE, Icono, InsigniaSentimiento, Modal, NOTA, TARJETA, bolivianos, fecha, fechaDia, hoyISO } from './comunes'
import { EstadoReserva } from './MisReservas'

const BOTON_TABLA = 'rounded-md border border-slate-200 px-2.5 py-1 font-menu text-xs transition-colors'

/** Carga una ruta de la API y permite volver a cargarla tras un cambio. */
function useDatos(ruta) {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const cargar = () => pedir(ruta).then((d) => { setDatos(d); setError('') }).catch((e) => setError(e.message))
  useEffect(() => { cargar() }, [ruta])
  return [datos, error, cargar]
}

/** Modal con el análisis de una reseña: el resultado del modelo y su preprocesamiento paso a paso. */
function DetalleResena({ resena, onCerrar }) {
  const [analisis, setAnalisis] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    pedir('/predecir', { metodo: 'POST', cuerpo: { texto: resena.texto } }).then(setAnalisis).catch((e) => setError(e.message))
  }, [resena.texto])

  return (
    <Modal titulo={`Reseña de ${resena.autor.nombre}`} onCerrar={onCerrar} ancho="max-w-3xl" textoBoton="Cerrar">
      <p className="text-xs text-slate-400">{resena.autor.correo} · {fecha(resena.creado_en)}</p>
      <blockquote className="mt-2 border-l-4 border-acento/40 pl-4 text-slate-700 italic">«{resena.texto}»</blockquote>
      {error ? <p role="alert" className="mt-5 text-negativo">{error}</p>
        : !analisis ? <p className={`${NOTA} mt-5`}>Analizando la reseña…</p> : (
          <>
            <section className="mt-6 rounded-lg border border-slate-200 p-5">
              {analisis.sentimiento ? (
                <>
                  <h3 className="mb-5 flex items-center gap-3 font-titulo text-xl font-bold text-titulo">
                    Resultado
                    <span className={`rounded-full px-4 py-0.5 font-menu text-base font-medium text-white capitalize ${FONDO_CLASE[analisis.sentimiento]}`}>{analisis.sentimiento}</span>
                  </h3>
                  <Barras probabilidades={analisis.probabilidades} />
                  <p className={`${NOTA} mt-5`}>Las probabilidades son estimaciones del modelo, no una certeza.</p>
                </>
              ) : <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">{analisis.aviso}</p>}
            </section>
            <section className="mt-6 rounded-lg border border-slate-200 p-5">
              <Preprocesamiento datos={analisis.preprocesamiento} enTarjeta={false} />
            </section>
          </>
        )}
    </Modal>
  )
}

export function ResenasHuespedes() {
  const [datos, error, recargar] = useDatos('/admin/resenas')
  const [filtro, setFiltro] = useState('todas')
  const [detalle, setDetalle] = useState(null)
  const cerrarDetalle = useCallback(() => setDetalle(null), [])

  if (error) return <div className={TARJETA}><p className="text-negativo">{error}</p></div>
  if (!datos) return <div className={TARJETA}><p className={NOTA}>Cargando reseñas…</p></div>

  async function eliminar(resena) {
    if (!window.confirm(`¿Eliminar la reseña de ${resena.autor.nombre}? No se puede deshacer.`)) return
    try { await pedir(`/admin/resenas/${resena.id}`, { metodo: 'DELETE' }); recargar() }
    catch (e) { window.alert(e.message) }
  }

  const total = datos.resenas.length
  const visibles = datos.resenas.filter((r) => filtro === 'todas' || (r.sentimiento || 'sin_clasificar') === filtro)
  const opciones = [['todas', 'Todas'], ['negativo', 'Negativas'], ['neutro', 'Neutras'], ['positivo', 'Positivas']]
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className={`${TARJETA} p-5 text-center`}>
          <dd className="font-titulo text-3xl font-bold text-titulo tabular-nums">{total}</dd>
          <dt className="mt-1 font-menu text-sm text-slate-500">Reseñas</dt>
        </div>
        {['negativo', 'neutro', 'positivo'].map((c) => (
          <div key={c} className={`${TARJETA} p-5 text-center`}>
            <dd className="font-titulo text-3xl font-bold text-titulo tabular-nums">{datos.resumen[c]}</dd>
            <dt className="mt-1 flex items-center justify-center gap-2 font-menu text-sm text-slate-500 capitalize">
              <span className={`size-2.5 rounded-full ${FONDO_CLASE[c]}`} />{c}
            </dt>
          </div>
        ))}
      </dl>

      <div className={`${TARJETA} mt-6`}>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por sentimiento">
          {opciones.map(([valor, etiqueta]) => (
            <button key={valor} onClick={() => setFiltro(valor)} aria-pressed={filtro === valor}
              className={`rounded-full border px-4 py-1 font-menu text-sm transition-colors ${filtro === valor ? 'border-acento bg-acento text-white' : 'border-slate-200 text-slate-600 hover:border-acento hover:text-acento'}`}>
              {etiqueta}
            </button>
          ))}
        </div>
        {visibles.length === 0 ? <p className={NOTA}>No hay reseñas con este filtro.</p> : (
          <ul className="divide-y divide-slate-100">
            {visibles.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:gap-4">
                <button onClick={() => setDetalle(r)} title="Ver el análisis del modelo"
                  className="-mx-2 min-w-0 flex-1 rounded-md px-2 py-1 text-left transition-colors hover:bg-fondo-alt">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-menu text-sm font-medium text-titulo">{r.autor.nombre}</span>
                    <span className="text-xs text-slate-400">{r.autor.correo} · {fecha(r.creado_en)}</span>
                  </span>
                  <span className="mt-1 block text-slate-700">{r.texto}</span>
                  <span className="mt-1 inline-flex items-center gap-1 font-menu text-xs text-acento">Ver análisis <Icono nombre="derecha" className="size-3" /></span>
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  <InsigniaSentimiento sentimiento={r.sentimiento} confianza={r.confianza} />
                  <button onClick={() => eliminar(r)} aria-label={`Eliminar reseña de ${r.autor.nombre}`} title="Eliminar"
                    className={`${BOTON_TABLA} text-slate-500 hover:border-negativo hover:text-negativo`}>
                    <Icono nombre="basura" className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {detalle && <DetalleResena resena={detalle} onCerrar={cerrarDetalle} />}
    </>
  )
}

export function Reservas() {
  const [datos, error, recargar] = useDatos('/admin/reservas')

  if (error) return <div className={TARJETA}><p className="text-negativo">{error}</p></div>
  if (!datos) return <div className={TARJETA}><p className={NOTA}>Cargando reservas…</p></div>

  async function cancelar(r) {
    if (!window.confirm(`¿Cancelar la reserva ${r.codigo} de ${r.autor.nombre}?`)) return
    try { await pedir(`/reservas/${r.id}/cancelar`, { metodo: 'POST' }); recargar() }
    catch (e) { window.alert(e.message) }
  }

  const cifras = [
    ['Confirmadas', datos.resumen.confirmadas],
    ['Canceladas', datos.resumen.canceladas],
    ['Noches reservadas', datos.resumen.noches],
    ['Ingresos previstos', bolivianos(datos.resumen.ingresos)],
  ]
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cifras.map(([etiqueta, valor]) => (
          <div key={etiqueta} className={`${TARJETA} p-5 text-center`}>
            <dd className="font-titulo text-2xl font-bold text-titulo tabular-nums sm:text-3xl">{valor}</dd>
            <dt className="mt-1 font-menu text-sm text-slate-500">{etiqueta}</dt>
          </div>
        ))}
      </dl>
      <div className={`${TARJETA} mt-6`}>
        {datos.reservas.length === 0 ? <p className={NOTA}>Todavía no hay reservas.</p> : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-acento text-left font-menu text-titulo">
                  <th className="py-2 pr-4 font-medium">Reserva</th>
                  <th className="px-2 py-2 font-medium">Huésped</th>
                  <th className="px-2 py-2 font-medium">Fechas</th>
                  <th className="px-2 py-2 text-right font-medium">Total</th>
                  <th className="px-2 py-2 font-medium">Estado</th>
                  <th className="py-2 pl-2 text-right font-medium"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {datos.reservas.map((r) => (
                  <tr key={r.id} className={r.estado === 'cancelada' ? 'text-slate-400' : ''}>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-titulo">{r.habitacion.nombre}</p>
                      <p className="text-xs text-slate-500">{r.codigo} · {r.huespedes} pers. · {r.camas}{r.desayuno ? ' · con desayuno' : ''}</p>
                    </td>
                    <td className="px-2 py-3">
                      <p className="whitespace-nowrap">{r.autor.nombre}</p>
                      <p className="text-xs text-slate-500">{r.autor.correo}</p>
                    </td>
                    <td className="px-2 py-3 whitespace-nowrap">{fechaDia(r.entrada)} → {fechaDia(r.salida)}<p className="text-xs text-slate-500">{r.noches} {r.noches === 1 ? 'noche' : 'noches'}</p></td>
                    <td className="px-2 py-3 text-right whitespace-nowrap tabular-nums">{bolivianos(r.total)}</td>
                    <td className="px-2 py-3"><EstadoReserva estado={r.estado} /></td>
                    <td className="py-3 pl-2 text-right">
                      {r.estado === 'confirmada' && r.entrada > hoyISO() && (
                        <button onClick={() => cancelar(r)} className={`${BOTON_TABLA} whitespace-nowrap text-slate-600 hover:border-negativo hover:text-negativo`}>Cancelar</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

export function Usuarios({ usuarioActual }) {
  const [usuarios, error, recargar] = useDatos('/admin/usuarios')

  if (error) return <div className={TARJETA}><p className="text-negativo">{error}</p></div>
  if (!usuarios) return <div className={TARJETA}><p className={NOTA}>Cargando usuarios…</p></div>

  async function cambiarEstado(usuario) {
    try { await pedir(`/admin/usuarios/${usuario.id}`, { metodo: 'PATCH', cuerpo: { activo: !usuario.activo } }); recargar() }
    catch (e) { window.alert(e.message) }
  }
  async function eliminar(usuario) {
    if (!window.confirm(`¿Eliminar a ${usuario.nombre} y sus ${usuario.resenas} reseñas? No se puede deshacer.`)) return
    try { await pedir(`/admin/usuarios/${usuario.id}`, { metodo: 'DELETE' }); recargar() }
    catch (e) { window.alert(e.message) }
  }

  const portal = usuarios.filter((u) => u.rol === 'portal').length
  return (
    <div className={TARJETA}>
      <p className={`${NOTA} mb-4`}>{usuarios.length} cuentas: {usuarios.length - portal} administrador y {portal} usuarios portal.</p>
      {/* relative: el encabezado sr-only (posición absoluta) no debe salirse del área con scroll y ensanchar la página */}
      <div className="relative overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-acento text-left font-menu text-titulo">
              <th className="py-2 pr-4 font-medium">Usuario</th>
              <th className="px-2 py-2 font-medium">Rol</th>
              <th className="px-2 py-2 text-right font-medium">Reseñas</th>
              <th className="px-2 py-2 text-right font-medium">Reservas</th>
              <th className="px-2 py-2 font-medium">Alta</th>
              <th className="px-2 py-2 font-medium">Estado</th>
              <th className="py-2 pl-2 text-right font-medium"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {usuarios.map((u) => {
              const propio = u.id === usuarioActual.id
              return (
                <tr key={u.id} className={u.activo ? '' : 'text-slate-400'}>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-titulo">{u.nombre}{propio && <span className="ml-2 text-xs font-normal text-slate-400">(tú)</span>}</p>
                    <p className="text-xs text-slate-500">{u.correo}</p>
                  </td>
                  <td className="px-2 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 font-menu text-xs font-medium ${u.rol === 'admin' ? 'bg-titulo text-white' : 'bg-acento/10 text-acento-oscuro'}`}>{u.rol}</span>
                  </td>
                  <td className="px-2 py-3 text-right tabular-nums">{u.resenas}</td>
                  <td className="px-2 py-3 text-right tabular-nums">{u.reservas}</td>
                  <td className="px-2 py-3 whitespace-nowrap">{fecha(u.creado_en)}</td>
                  <td className="px-2 py-3">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span className={`size-2 rounded-full ${u.activo ? 'bg-positivo' : 'bg-slate-300'}`} />{u.activo ? 'Activo' : 'Desactivado'}
                    </span>
                  </td>
                  <td className="py-3 pl-2">
                    {!propio && (
                      <div className="flex justify-end gap-2">
                        <button onClick={() => cambiarEstado(u)}
                          className={`${BOTON_TABLA} whitespace-nowrap text-slate-600 hover:border-acento hover:text-acento`}>
                          {u.activo ? 'Desactivar' : 'Activar'}
                        </button>
                        <button onClick={() => eliminar(u)} aria-label={`Eliminar a ${u.nombre}`} title="Eliminar"
                          className={`${BOTON_TABLA} text-slate-500 hover:border-negativo hover:text-negativo`}>
                          <Icono nombre="basura" className="size-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
