"""Patrón 1 · Tool use: herramientas que el modelo pide y nuestro código ejecuta.

Una herramienta tiene nombre, descripción y esquema de argumentos (lo que lee
el modelo) y una función de Python (lo que ejecuta el programa). El modelo
nunca ejecuta nada: devuelve un bloque `tool_use` y este módulo lo resuelve.

Límites: cada ejecución del agente tiene un tope de llamadas a herramientas
(MAX_LLAMADAS). Cada llamada, con su resultado o error, queda en el registro.

La herramienta especial `pedir_dato` no ejecuta nada: representa la decisión
del modelo de pedir información al huésped, y termina el bucle.
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from typing import Any, Callable

from api.agente.cliente import llamadas_de, texto_de
from api.agente.registro import RegistroEjecucion
from api.agente.servicios import DatoInvalido, ServicioNoDisponible

MAX_LLAMADAS = 4          # herramientas por mensaje del huésped
MAX_VUELTAS = 5           # llamadas al modelo dentro de un bucle de herramientas
PEDIR_DATO = "pedir_dato"


@dataclass
class Herramienta:
    nombre: str
    descripcion: str
    funcion: Callable[..., Any] | None
    parametros: dict[str, dict] = field(default_factory=dict)

    def a_api(self) -> dict:
        return {"name": self.nombre, "description": self.descripcion,
                "input_schema": {"type": "object", "properties": self.parametros,
                                 "required": list(self.parametros), "additionalProperties": False}}


HERRAMIENTA_PEDIR_DATO = Herramienta(
    nombre=PEDIR_DATO,
    descripcion=("Pide al huésped un dato que falta para poder atenderlo (por ejemplo las fechas, la "
                 "habitación o los detalles de su experiencia). Úsala en lugar de suponer datos."),
    funcion=None,
    parametros={"pregunta": {"type": "string", "description": "Pregunta breve y amable para el huésped."},
                "dato_faltante": {"type": "string", "description": "Qué dato falta, en pocas palabras."}},
)


class LimiteHerramientas(RuntimeError):
    """Se alcanzó el máximo de llamadas a herramientas en una ejecución."""


class CajaHerramientas:
    """Catálogo de herramientas de un especialista, con tope de llamadas y registro."""

    def __init__(self, herramientas: list[Herramienta], registro: RegistroEjecucion,
                 maximo: int = MAX_LLAMADAS) -> None:
        self._por_nombre = {h.nombre: h for h in herramientas}
        self.registro = registro
        self.maximo = maximo

    def a_api(self) -> list[dict]:
        return [h.a_api() for h in self._por_nombre.values()]

    @property
    def usadas(self) -> int:
        return len(self.registro.herramientas)

    def ejecutar(self, nombre: str, entrada: dict) -> tuple[Any, bool]:
        """Ejecuta una herramienta y devuelve (resultado, es_error). Nunca lanza, salvo por el límite."""
        if self.usadas >= self.maximo:
            raise LimiteHerramientas(f"Se alcanzó el máximo de {self.maximo} llamadas a herramientas.")
        inicio = time.perf_counter()
        herramienta = self._por_nombre.get(nombre)
        if herramienta is None or herramienta.funcion is None:
            resultado, es_error = {"error": f"La herramienta '{nombre}' no existe."}, True
        else:
            try:
                resultado, es_error = herramienta.funcion(**entrada), False
            except ServicioNoDisponible as e:
                resultado, es_error = {"error": "servicio_no_disponible", "detalle": str(e)}, True
            except (DatoInvalido, TypeError, ValueError) as e:
                resultado, es_error = {"error": "dato_invalido", "detalle": str(e)}, True
            except Exception as e:  # cualquier otro fallo se registra y se informa al modelo
                resultado, es_error = {"error": "fallo_inesperado", "detalle": f"{type(e).__name__}: {e}"}, True
        milisegundos = round((time.perf_counter() - inicio) * 1000)
        self.registro.herramienta(nombre, entrada, resultado, es_error, milisegundos)
        if es_error:
            self.registro.error(f"{nombre}: {resultado.get('detalle') or resultado['error']}")
        return resultado, es_error


@dataclass
class Decision:
    """Cómo terminó un bucle de herramientas."""

    tipo: str                    # "respuesta" (texto final) | "pregunta" (pedir_dato) | "limite"
    texto: str
    dato_faltante: str = ""


def bucle_herramientas(cliente: Any, caja: CajaHerramientas, *, sistema: str, mensajes: list[dict],
                       modelo: str, nombre_paso: str, forzar_herramienta: bool = False,
                       parar_tras: set[str] | None = None) -> Decision:
    """El modelo decide en cada vuelta: pedir un dato, ejecutar una herramienta o responder.

    - `pedir_dato`  -> termina con Decision("pregunta").
    - otra herramienta -> se ejecuta, el resultado vuelve al modelo y sigue el bucle
      (o termina, si su nombre está en `parar_tras`: el resto lo decide el código).
    - texto final   -> termina con Decision("respuesta").
    """
    mensajes = list(mensajes)
    for vuelta in range(1, MAX_VUELTAS + 1):
        mensaje = cliente.completar(mensajes, sistema=sistema, herramientas=caja.a_api(), modelo=modelo,
                                    forzar_herramienta=forzar_herramienta and vuelta == 1)
        llamadas = llamadas_de(mensaje)
        if not llamadas:
            caja.registro.paso(nombre_paso, vuelta=vuelta, decision="responder")
            return Decision("respuesta", texto_de(mensaje))

        pedido = next((l for l in llamadas if l.name == PEDIR_DATO), None)
        if pedido is not None:
            entrada = dict(pedido.input)
            caja.registro.paso(nombre_paso, vuelta=vuelta, decision="pedir_informacion",
                               dato_faltante=entrada.get("dato_faltante", ""))
            return Decision("pregunta", entrada.get("pregunta", "").strip(), entrada.get("dato_faltante", ""))

        caja.registro.paso(nombre_paso, vuelta=vuelta, decision="ejecutar_herramientas",
                           herramientas=[l.name for l in llamadas])
        mensajes.append({"role": "assistant", "content": mensaje.content})
        resultados = []
        for llamada in llamadas:
            try:
                resultado, es_error = caja.ejecutar(llamada.name, dict(llamada.input))
            except LimiteHerramientas as e:
                caja.registro.error(str(e))
                return Decision("limite", str(e))
            bloque = {"type": "tool_result", "tool_use_id": llamada.id,
                      "content": json.dumps(resultado, ensure_ascii=False, default=str)}
            if es_error:
                bloque["is_error"] = True
            resultados.append(bloque)
        if parar_tras and any(l.name in parar_tras for l in llamadas):
            return Decision("respuesta", "")
        mensajes.append({"role": "user", "content": resultados})

    caja.registro.error(f"{nombre_paso}: se alcanzó el máximo de {MAX_VUELTAS} vueltas.")
    return Decision("limite", f"Se alcanzó el máximo de {MAX_VUELTAS} vueltas.")
