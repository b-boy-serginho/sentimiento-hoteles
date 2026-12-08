"""Doble de prueba del cliente de Claude: respuestas guionizadas, sin red ni llave.

Adaptado de patrones-agenticos/comun/pruebas.py. Las herramientas sí se
ejecutan de verdad (el clasificador del primer parcial, la base de datos):
solo se reemplazan las decisiones del modelo de lenguaje.
"""
from __future__ import annotations

from types import SimpleNamespace
from typing import Any

from api.agente.cliente import Uso


def _mensaje(bloques: list, stop_reason: str) -> SimpleNamespace:
    return SimpleNamespace(content=bloques, stop_reason=stop_reason,
                           usage=SimpleNamespace(input_tokens=0, output_tokens=0))


def texto(contenido: str) -> SimpleNamespace:
    """El modelo responde con texto (termina el bucle)."""
    return _mensaje([SimpleNamespace(type="text", text=contenido)], "end_turn")


def herramienta(nombre: str, entrada: dict, id_llamada: str = "toolu_prueba") -> SimpleNamespace:
    """El modelo pide ejecutar una herramienta."""
    return _mensaje([SimpleNamespace(type="tool_use", name=nombre, input=entrada, id=id_llamada)], "tool_use")


class ClienteGuion:
    """Imita a ClienteLLM: devuelve las respuestas preparadas en orden y anota cada llamada."""

    def __init__(self, respuestas: list) -> None:
        self._respuestas = list(respuestas)
        self.llamadas: list[dict] = []
        self.uso = Uso()
        self.config = SimpleNamespace(modelo="modelo-de-prueba", modelo_rapido="modelo-rapido-de-prueba")

    def nuevo_uso(self) -> Uso:
        self.uso = Uso()
        return self.uso

    def _siguiente(self, tipo: str, mensajes: Any, opciones: dict) -> Any:
        # Copia: el bucle de herramientas sigue agregando mensajes a la misma lista.
        copia = list(mensajes) if isinstance(mensajes, list) else mensajes
        self.llamadas.append({"tipo": tipo, "mensajes": copia, **opciones})
        self.uso.llamadas += 1
        if not self._respuestas:
            raise AssertionError("ClienteGuion se quedó sin respuestas preparadas.")
        respuesta = self._respuestas.pop(0)
        if isinstance(respuesta, Exception):
            raise respuesta
        return respuesta

    def completar(self, mensajes: Any, **opciones: Any) -> Any:
        return self._siguiente("completar", mensajes, opciones)

    def estructurado(self, esquema: type, mensajes: Any, **opciones: Any) -> Any:
        respuesta = self._siguiente("estructurado", mensajes, {"esquema": esquema.__name__, **opciones})
        return respuesta if isinstance(respuesta, esquema) else esquema.model_validate(respuesta)

    @property
    def pendientes(self) -> int:
        return len(self._respuestas)
