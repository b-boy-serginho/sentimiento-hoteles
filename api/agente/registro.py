"""Registro de cada ejecución del agente, para reproducir la demostración.

Guarda, por cada mensaje atendido: la ruta que eligió el enrutador, las
decisiones del modelo, las herramientas ejecutadas con sus argumentos y
resultados, los errores, la respuesta final y el uso de tokens.

Se escribe una línea JSON por ejecución (formato JSONL) en el archivo de la
variable AGENTE_REGISTRO (por defecto registros/agente.jsonl en la raíz).
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

RAIZ = Path(__file__).resolve().parents[2]
ARCHIVO_POR_DEFECTO = RAIZ / "registros" / "agente.jsonl"

logger = logging.getLogger("agente")
_candado = threading.Lock()


@dataclass
class LlamadaHerramienta:
    nombre: str
    entrada: dict
    resultado: Any
    error: bool
    milisegundos: int


@dataclass
class RegistroEjecucion:
    mensaje: str
    usuario_id: int | None = None
    turnos_previos: int = 0
    id: str = field(default_factory=lambda: uuid.uuid4().hex[:12])
    fecha: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat(timespec="seconds"))
    ruta: dict | None = None                     # {"ruta", "confianza", "motivo"} del enrutador
    pasos: list[dict] = field(default_factory=list)   # decisiones y eslabones, en orden
    herramientas: list[LlamadaHerramienta] = field(default_factory=list)
    errores: list[str] = field(default_factory=list)
    tipo: str = ""                               # respuesta | pregunta | rechazo | error
    respuesta: str = ""
    uso: dict = field(default_factory=dict)
    segundos: float = 0.0
    _inicio: float = field(default_factory=time.perf_counter, repr=False)

    def paso(self, nombre: str, **datos: Any) -> None:
        self.pasos.append({"paso": nombre, **datos})

    def error(self, texto: str) -> None:
        self.errores.append(texto)

    def herramienta(self, nombre: str, entrada: dict, resultado: Any, error: bool, milisegundos: int) -> None:
        self.herramientas.append(LlamadaHerramienta(nombre, entrada, resultado, error, milisegundos))

    def cerrar(self, tipo: str, respuesta: str, uso: dict | None = None) -> None:
        self.tipo, self.respuesta = tipo, respuesta
        self.uso = uso or {}
        self.segundos = round(time.perf_counter() - self._inicio, 2)

    def a_dict(self) -> dict:
        datos = asdict(self)
        datos.pop("_inicio", None)
        return datos


def archivo_registro() -> Path:
    return Path(os.environ.get("AGENTE_REGISTRO") or ARCHIVO_POR_DEFECTO)


def guardar(registro: RegistroEjecucion, archivo: Path | None = None) -> None:
    """Agrega el registro al archivo JSONL y lo resume en el log de la aplicación."""
    datos = registro.a_dict()
    ruta = (registro.ruta or {}).get("ruta", "-")
    herramientas = ", ".join(h.nombre + ("(error)" if h.error else "") for h in registro.herramientas) or "-"
    logger.info("agente %s ruta=%s herramientas=%s tipo=%s errores=%d",
                registro.id, ruta, herramientas, registro.tipo, len(registro.errores))
    archivo = archivo or archivo_registro()
    try:
        archivo.parent.mkdir(parents=True, exist_ok=True)
        with _candado, archivo.open("a", encoding="utf-8") as f:
            f.write(json.dumps(datos, ensure_ascii=False, default=str) + "\n")
    except OSError:
        # Sin permiso de escritura (p. ej. disco de solo lectura): el log de arriba queda igual.
        logger.exception("No se pudo escribir el registro del agente en %s", archivo)


def leer_ultimos(cantidad: int = 50, archivo: Path | None = None) -> list[dict]:
    """Últimos registros guardados, del más reciente al más antiguo."""
    archivo = archivo or archivo_registro()
    if not archivo.exists():
        return []
    lineas = archivo.read_text(encoding="utf-8").splitlines()[-cantidad:]
    registros = []
    for linea in reversed(lineas):
        try:
            registros.append(json.loads(linea))
        except ValueError:
            continue
    return registros
