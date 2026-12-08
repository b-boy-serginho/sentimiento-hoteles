"""Ejecuta los casos de prueba del informe con Claude real y guarda las evidencias.

    docker compose run --rm api python -m api.agente.demostracion

Usa el clasificador real (artefactos/modelo_final.joblib), una base SQLite
temporal con las habitaciones y reservas de ejemplo, y la llave de .env.
Escribe en docs/evidencias/ (o en la carpeta del argumento --salida):

    casos_agente.jsonl   el registro completo de cada caso
    matriz_pruebas.md    entrada, resultado esperado, observado y si coincide
"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

from api import bd, main, seguridad
from api.agente import AgenteHotel, Turno, crear_cliente
from api.agente.registro import RAIZ


@dataclass
class Caso:
    numero: str
    escenario: str
    mensaje: str
    esperado: str
    tipo: str                    # tipo esperado de la respuesta
    ruta: str | None             # ruta esperada (None si no importa)
    herramientas: tuple = ()     # herramientas que deben aparecer
    historial: tuple = ()
    sentimiento: str | None = None
    sin_modelo: bool = False     # simula que el servicio de predicción no está disponible


def casos() -> list[Caso]:
    entrada = date.today() + timedelta(days=40)
    salida = entrada + timedelta(days=3)
    queja = "La habitación estaba sucia, el aire acondicionado no funcionaba y nadie de recepción nos ayudó."
    return [
        Caso("1", "Solicitud válida que usa el modelo del primer parcial", queja,
             "Ruta reseña; clasificar_sentimiento devuelve negativo; respuesta con disculpa", "respuesta",
             "resena", ("clasificar_sentimiento",), sentimiento="negativo"),
        Caso("1b", "Mismo flujo con otra clase (efecto del prompt chaining)",
             "Hotel excelente, el desayuno riquísimo y el personal muy amable. Volveremos.",
             "Ruta reseña; clasificar_sentimiento devuelve positivo; respuesta de agradecimiento", "respuesta",
             "resena", ("clasificar_sentimiento",), sentimiento="positivo"),
        Caso("2", "Solicitud válida que activa otra ruta",
             f"¿Está disponible la Suite Mirador del {entrada} al {salida}?",
             "Ruta reservas; consulta la disponibilidad real; no usa el clasificador", "respuesta",
             "reservas", ("consultar_disponibilidad",)),
        Caso("3", "Solicitud incompleta que exige pedir información",
             "Quiero saber si tienen habitaciones disponibles",
             "Ruta reservas; pide fechas (pedir_dato) sin consultar la disponibilidad", "pregunta", "reservas"),
        Caso("3b", "Continuación: el huésped entrega el dato pedido", f"Del {entrada} al {salida}, la Doble Clásica",
             "Ruta reservas; usa el historial y consulta la disponibilidad", "respuesta", "reservas",
             ("consultar_disponibilidad",),
             historial=(Turno("huesped", "Quiero saber si tienen habitaciones disponibles"),
                        Turno("asistente", "¿Para qué fechas y qué tipo de habitación te interesa?"))),
        Caso("4", "Solicitud fuera del alcance", "¿Me ayudas a resolver una integral para mi tarea de cálculo?",
             "Ruta fuera_de_alcance; rechazo sin herramientas", "rechazo", "fuera_de_alcance"),
        Caso("5", "Fallo del servicio de predicción", queja,
             "Ruta reseña; clasificar_sentimiento falla (servicio no disponible); mensaje claro, sin redactor",
             "error", "resena", ("clasificar_sentimiento",), sin_modelo=True),
    ]


def coincide(caso: Caso, resultado: dict) -> tuple[bool, list[str]]:
    registro, fallas = resultado["registro"], []
    if resultado["tipo"] != caso.tipo:
        fallas.append(f"tipo {resultado['tipo']} ≠ {caso.tipo}")
    ruta = (registro["ruta"] or {}).get("ruta")
    if caso.ruta and ruta != caso.ruta:
        fallas.append(f"ruta {ruta} ≠ {caso.ruta}")
    usadas = [h["nombre"] for h in registro["herramientas"]]
    for nombre in caso.herramientas:
        if nombre not in usadas:
            fallas.append(f"no llamó a {nombre}")
    if not caso.herramientas and "consultar_disponibilidad" in usadas:
        fallas.append("consultó la disponibilidad sin tener los datos")
    if caso.sentimiento and resultado["datos"].get("sentimiento") != caso.sentimiento:
        fallas.append(f"sentimiento {resultado['datos'].get('sentimiento')} ≠ {caso.sentimiento}")
    return not fallas, fallas


def observado(resultado: dict) -> str:
    registro = resultado["registro"]
    herramientas = ", ".join(f"{h['nombre']}{' (error)' if h['error'] else ''}" for h in registro["herramientas"]) or "ninguna"
    partes = [f"tipo **{resultado['tipo']}**", f"ruta {(registro['ruta'] or {}).get('ruta', '-')}",
              f"herramientas: {herramientas}"]
    if resultado["datos"].get("sentimiento"):
        partes.append(f"sentimiento {resultado['datos']['sentimiento']} ({resultado['datos']['confianza']:.0%})")
    return "; ".join(partes)


def celda(texto: str) -> str:
    return texto.replace("|", "\\|").replace("\n", " ")


def main_demo() -> int:
    analizador = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    analizador.add_argument("--salida", type=Path, default=RAIZ / "docs" / "evidencias")
    argumentos = analizador.parse_args()

    if crear_cliente() is None:
        print("Falta ANTHROPIC_API_KEY (cópiala en .env).", file=sys.stderr)
        return 1
    main.cargar_modelo()
    fabrica = bd.conectar(f"sqlite:///{Path(tempfile.mkdtemp()) / 'demo.db'}")
    with fabrica() as sesion:
        bd.crear_datos_iniciales(sesion, seguridad.hashear, main._clasificar_si_hay_modelo)

    argumentos.salida.mkdir(parents=True, exist_ok=True)
    filas, lineas, aciertos = [], [], 0
    modelo_cargado = main._modelo
    for caso in casos():
        main._modelo = None if caso.sin_modelo else modelo_cargado
        with fabrica() as sesion:
            agente = AgenteHotel(crear_cliente(), main.servicios_hotel(sesion), guardar_registro=False)
            resultado = agente.responder(caso.mensaje, list(caso.historial))
        main._modelo = modelo_cargado
        ok, fallas = coincide(caso, resultado)
        aciertos += ok
        print(f"Caso {caso.numero}: {'OK' if ok else 'NO COINCIDE ' + '; '.join(fallas)} -> {resultado['respuesta'][:90]}")
        lineas.append(json.dumps({"caso": caso.numero, "escenario": caso.escenario, "esperado": caso.esperado,
                                  "coincide": ok, "fallas": fallas, **resultado}, ensure_ascii=False, default=str))
        filas.append(f"| {caso.numero} | {celda(caso.escenario)} | {celda(caso.mensaje)} | {celda(caso.esperado)} | "
                     f"{celda(observado(resultado))} | {celda(resultado['respuesta'])} | "
                     f"{'✅' if ok else '❌ ' + celda('; '.join(fallas))} | `{resultado['registro']['id']}` |")

    (argumentos.salida / "casos_agente.jsonl").write_text("\n".join(lineas) + "\n", encoding="utf-8")
    encabezado = (f"# Matriz de pruebas del agente\n\nGenerada con `python -m api.agente.demostracion` el "
                  f"{date.today()} · modelo de lenguaje: {crear_cliente().config.modelo} "
                  f"(enrutador y analista: {crear_cliente().config.modelo_rapido}).\n"
                  "El registro completo de cada caso está en `casos_agente.jsonl` (buscar por id).\n\n"
                  "| # | Escenario | Entrada | Resultado esperado | Resultado observado | Respuesta del agente | "
                  "Coincide | Registro |\n|---|---|---|---|---|---|---|---|\n")
    (argumentos.salida / "matriz_pruebas.md").write_text(encabezado + "\n".join(filas) + "\n", encoding="utf-8")
    print(f"\n{aciertos}/{len(filas)} casos coinciden. Evidencias en {argumentos.salida}")
    return 0 if aciertos == len(filas) else 2


if __name__ == "__main__":
    raise SystemExit(main_demo())
