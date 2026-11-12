// Piezas que muestran cómo el modelo analizó una reseña: probabilidades y preprocesamiento.
import React from 'react'
import { CLASES, FONDO_CLASE, NOTA, TARJETA, porcentaje } from './comunes'

export function Barras({ probabilidades }) {
  return (
    <div className="space-y-4">
      {CLASES.map((c) => (
        <div key={c}>
          <div className="mb-1 flex justify-between font-menu text-sm font-medium uppercase tracking-wide text-titulo">
            <span>{c}</span><span className="tabular-nums">{porcentaje(probabilidades[c])}</span>
          </div>
          <div className="h-2.5 overflow-hidden bg-slate-200">
            <div className={`h-full transition-[width] duration-700 ${FONDO_CLASE[c]}`} style={{ width: `${probabilidades[c] * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function Fichas({ items, tipo, vacio }) {
  if (!items.length) return <span className={NOTA}>{vacio}</span>
  const estilo = {
    quitada: 'border-slate-200 bg-slate-50 text-slate-400 line-through',
    raiz: 'border-acento/30 bg-acento/10 text-acento-oscuro',
  }[tipo] || 'border-slate-200 bg-slate-100 text-slate-700'
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t, i) => <span key={`${t}-${i}`} className={`rounded border px-2 py-0.5 font-mono text-sm ${estilo}`}>{t}</span>)}
    </div>
  )
}

export function Preprocesamiento({ datos, enTarjeta = true }) {
  const etapas = [
    ['Texto normalizado', 'Minúsculas, sin tildes, números, signos ni URLs.',
      <code key="n" className="font-mono text-sm break-words text-slate-700">{datos.normalizado || '—'}</code>],
    ['Tokens', 'Palabras separadas (se descartan las de una letra).', <Fichas key="t" items={datos.tokens} vacio="Sin tokens" />],
    ['Stop words eliminadas', 'Palabras funcionales; se conservan negaciones como «no».',
      <Fichas key="s" items={datos.stopwords_eliminadas} tipo="quitada" vacio="Ninguna" />],
    ['Raíces (stemming)', 'Lo que recibe el TF-IDF del modelo.', <Fichas key="r" items={datos.raices} tipo="raiz" vacio="Sin raíces" />],
  ]
  return (
    <div className={enTarjeta ? `${TARJETA} mt-6` : ''}>
      <h3 className="mb-5 font-titulo text-xl font-bold text-titulo">Preprocesamiento paso a paso</h3>
      {/* Línea de tiempo vertical, como la sección "Resume" de la plantilla */}
      <ol className="border-l-2 border-acento">
        {etapas.map(([titulo, ayuda, contenido]) => (
          <li key={titulo} className="relative pb-6 pl-6 last:pb-0 before:absolute before:top-1 before:-left-[9px] before:size-4 before:rounded-full before:border-2 before:border-acento before:bg-white">
            <p className="font-titulo font-bold text-titulo uppercase">{titulo}</p>
            <p className={`${NOTA} mb-2 italic`}>{ayuda}</p>
            {contenido}
          </li>
        ))}
      </ol>
    </div>
  )
}
