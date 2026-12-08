"""Los flujos especializados a los que deriva el enrutador.

EspecialistaResenas — patrón 1 (Tool use) + patrón 4 (Prompt chaining):

    Eslabón 1 · analista (LLM + herramientas): decide entre pedir detalles al huésped
                o llamar a clasificar_sentimiento (el modelo del primer parcial).
    Compuerta 1 (código): si el servicio falló o el modelo no reconoce el texto, la cadena se corta.
    Eslabón 2 · redactor (LLM): recibe el sentimiento REAL devuelto por el clasificador y
                redacta la respuesta con el tono que corresponde a esa clase.
    Compuerta 2 (código): revisa que la respuesta no esté vacía ni sea demasiado larga.

EspecialistaReservas — patrón 1 (Tool use): bucle en el que el modelo decide si pide un
dato (fechas, habitación), consulta habitaciones/disponibilidad o responde.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Any

from pydantic import BaseModel, Field

from api.agente.herramientas import (HERRAMIENTA_PEDIR_DATO, CajaHerramientas, Herramienta,
                                     bucle_herramientas)
from api.agente.registro import RegistroEjecucion
from api.agente.servicios import DatoInvalido, ServiciosHotel

MAX_RESPUESTA = 1500
CLASIFICAR = "clasificar_sentimiento"

MENSAJE_FALLO_SERVICIO = ("En este momento no puedo analizar tu opinión porque el servicio de análisis de "
                          "reseñas no está disponible. Tu mensaje no se perdió: inténtalo de nuevo en unos "
                          "minutos o escríbenos a recepción.")
MENSAJE_SIN_PALABRAS = ("No logré entender tu opinión. ¿Podrías contarme con más detalle cómo fue tu "
                        "estadía? Por ejemplo, la habitación, la limpieza, el personal o el desayuno.")
MENSAJE_LIMITE = ("No pude completar tu consulta dentro del límite de pasos permitido. ¿Podrías escribirla "
                  "de nuevo con un poco más de detalle?")


@dataclass
class Resultado:
    tipo: str                         # respuesta | pregunta | rechazo | error
    respuesta: str
    datos: dict = field(default_factory=dict)


# --- Especialista en reseñas -------------------------------------------------------------

SISTEMA_ANALISTA = """Eres el analista de opiniones de un hotel. Tienes dos herramientas y DEBES usar una:
- clasificar_sentimiento: si el último mensaje del huésped cuenta cómo fue su experiencia en el hotel,
  llámala con el texto de su opinión copiado tal como lo escribió (sin resumir ni corregir; si la opinión
  ocupa varios mensajes, únelos).
- pedir_dato: si el huésped solo dice que quiere opinar o quejarse, pero no cuenta qué pasó, pídele
  que describa su experiencia.
No clasifiques tú el sentimiento: eso lo hace el modelo del hotel."""

SISTEMA_REDACTOR = """Eres el responsable de relaciones con huéspedes de un hotel en Bolivia. Recibes la opinión
de un huésped y el sentimiento que le asignó el modelo de clasificación del hotel. Redacta la respuesta
al huésped en español, en 2 a 4 oraciones, con el tono que corresponde a ese sentimiento:
- positivo: agradece de forma concreta lo que destacó y lo invita a volver.
- neutro: agradece, reconoce lo bueno y lo mejorable, y pregunta qué podría mejorar su próxima estadía.
- negativo: discúlpate de forma concreta por cada problema que menciona, explica que se informará al
  área responsable e invita a contactar a recepción. No ofrezcas reembolsos, descuentos ni compensaciones.
No contradigas el sentimiento recibido ni inventes hechos que el huésped no mencionó.
En aspectos, lista los temas que menciona (por ejemplo «limpieza», «personal», «desayuno»)."""


class RespuestaResena(BaseModel):
    aspectos: list[str] = Field(description="Temas que menciona el huésped, en pocas palabras.")
    respuesta: str = Field(description="Respuesta para el huésped.")


class EspecialistaResenas:
    def __init__(self, cliente: Any, servicios: ServiciosHotel) -> None:
        self.cliente = cliente
        self.servicios = servicios

    def _herramienta_clasificar(self) -> Herramienta:
        def clasificar_sentimiento(texto: str) -> dict:
            texto = (texto or "").strip()
            if len(texto) < 3:
                raise DatoInvalido("El texto de la opinión está vacío.")
            if len(texto) > 5000:
                raise DatoInvalido("La opinión supera los 5000 caracteres.")
            return self.servicios.clasificar(texto)

        return Herramienta(
            nombre=CLASIFICAR,
            descripcion=("Clasifica el sentimiento de una opinión de un huésped con el modelo del hotel "
                         "(negativo, neutro o positivo). Devuelve el sentimiento, la confianza y las "
                         "probabilidades de cada clase, o un aviso si no reconoce el texto."),
            funcion=clasificar_sentimiento,
            parametros={"texto": {"type": "string", "description": "La opinión del huésped, tal como la escribió."}},
        )

    def atender(self, mensajes: list[dict], registro: RegistroEjecucion) -> Resultado:
        caja = CajaHerramientas([self._herramienta_clasificar(), HERRAMIENTA_PEDIR_DATO], registro)

        # Eslabón 1 · analista: el modelo decide si pide detalles o clasifica.
        decision = bucle_herramientas(self.cliente, caja, sistema=SISTEMA_ANALISTA, mensajes=mensajes,
                                      modelo=self.cliente.config.modelo_rapido, nombre_paso="analista",
                                      forzar_herramienta=True, parar_tras={CLASIFICAR})
        if decision.tipo == "pregunta":
            return Resultado("pregunta", decision.texto or MENSAJE_SIN_PALABRAS)
        clasificacion = next((h for h in reversed(registro.herramientas) if h.nombre == CLASIFICAR), None)
        if clasificacion is None:
            registro.error("analista: el modelo no llamó a clasificar_sentimiento.")
            return Resultado("error", MENSAJE_LIMITE)

        # Compuerta 1 (código): sin resultado real del clasificador, la cadena no sigue.
        resultado = clasificacion.resultado
        if clasificacion.error:
            motivo = resultado.get("error")
            registro.paso("compuerta_clasificacion", continuar=False, motivo=motivo)
            if motivo == "servicio_no_disponible":
                return Resultado("error", MENSAJE_FALLO_SERVICIO)
            return Resultado("pregunta", MENSAJE_SIN_PALABRAS)
        if not resultado.get("sentimiento"):
            registro.paso("compuerta_clasificacion", continuar=False, motivo="texto_no_reconocido")
            return Resultado("pregunta", MENSAJE_SIN_PALABRAS)
        registro.paso("compuerta_clasificacion", continuar=True, sentimiento=resultado["sentimiento"])

        # Eslabón 2 · redactor: la salida del eslabón 1 (sentimiento real) es su entrada.
        opinion = clasificacion.entrada["texto"]
        entrada_redactor = (f"Opinión del huésped:\n{opinion}\n\n"
                            f"Sentimiento según el modelo del hotel: {resultado['sentimiento']} "
                            f"(confianza {resultado['confianza']:.0%}).")
        redaccion = self.cliente.estructurado(RespuestaResena, entrada_redactor, sistema=SISTEMA_REDACTOR,
                                              modelo=self.cliente.config.modelo, max_tokens=800)
        registro.paso("redactor", sentimiento_usado=resultado["sentimiento"], aspectos=redaccion.aspectos)

        # Compuerta 2 (código): la respuesta debe existir y tener un largo razonable.
        texto = redaccion.respuesta.strip()
        valida = 0 < len(texto) <= MAX_RESPUESTA
        registro.paso("compuerta_respuesta", continuar=valida, caracteres=len(texto))
        if not valida:
            registro.error("redactor: respuesta vacía o demasiado larga.")
            texto = "Gracias por compartir tu opinión. La hemos registrado y la revisará nuestro equipo."
        return Resultado("respuesta", texto, {"sentimiento": resultado["sentimiento"],
                                              "confianza": resultado["confianza"],
                                              "probabilidades": resultado.get("probabilidades", {}),
                                              "aspectos": redaccion.aspectos})


# --- Especialista en reservas ------------------------------------------------------------

SISTEMA_RESERVAS = """Eres el asistente de reservas de un hotel en Bolivia. Hoy es {hoy}.
Puedes consultar las habitaciones y su disponibilidad con las herramientas. Reglas:
- Para consultar disponibilidad necesitas la habitación y las fechas de entrada y salida (AAAA-MM-DD).
  Si falta alguno de esos datos y no se deduce de la conversación, usa pedir_dato. No inventes fechas.
- Si el huésped nombra la habitación por su nombre, usa listar_habitaciones para obtener su identificador.
- Responde solo con datos que devolvieron las herramientas. Los precios están en bolivianos (Bs.) por noche.
- No puedes reservar, cancelar ni cobrar: si el huésped quiere reservar, indícale que lo haga desde la
  página de la habitación en la web (sección Habitaciones).
- Responde en español, en 1 a 3 oraciones de texto simple, sin listas ni Markdown: la web muestra
  los datos de la consulta (fechas, noches, unidades libres, precio y total) en una tarjeta aparte."""


class EspecialistaReservas:
    def __init__(self, cliente: Any, servicios: ServiciosHotel) -> None:
        self.cliente = cliente
        self.servicios = servicios

    def _herramientas(self) -> list[Herramienta]:
        def listar_habitaciones() -> list[dict]:
            campos = ("slug", "nombre", "precio_noche", "capacidad", "opciones_camas")
            return [{c: h.get(c) for c in campos} for h in self.servicios.listar_habitaciones()]

        def consultar_disponibilidad(habitacion: str, entrada: str, salida: str) -> dict:
            for nombre, valor in (("entrada", entrada), ("salida", salida)):
                try:
                    date.fromisoformat(valor)
                except (TypeError, ValueError):
                    raise DatoInvalido(f"La fecha de {nombre} debe tener el formato AAAA-MM-DD.")
            return {"habitacion": habitacion, "entrada": entrada, "salida": salida,
                    **self.servicios.disponibilidad(habitacion, entrada, salida)}

        return [
            Herramienta("listar_habitaciones",
                        "Lista las habitaciones del hotel: identificador (slug), nombre, precio por noche "
                        "en Bs., capacidad y opciones de camas.", listar_habitaciones),
            Herramienta("consultar_disponibilidad",
                        "Consulta si quedan habitaciones libres de un tipo entre dos fechas. Devuelve "
                        "disponible, unidades libres y número de noches.", consultar_disponibilidad,
                        {"habitacion": {"type": "string", "description": "Identificador (slug) de la habitación."},
                         "entrada": {"type": "string", "description": "Fecha de entrada, AAAA-MM-DD."},
                         "salida": {"type": "string", "description": "Fecha de salida, AAAA-MM-DD."}}),
            HERRAMIENTA_PEDIR_DATO,
        ]

    def atender(self, mensajes: list[dict], registro: RegistroEjecucion) -> Resultado:
        caja = CajaHerramientas(self._herramientas(), registro)
        decision = bucle_herramientas(self.cliente, caja, sistema=SISTEMA_RESERVAS.format(hoy=date.today()),
                                      mensajes=mensajes, modelo=self.cliente.config.modelo,
                                      nombre_paso="reservas")
        if decision.tipo == "limite":
            return Resultado("error", MENSAJE_LIMITE)
        if decision.tipo == "pregunta":
            return Resultado("pregunta", decision.texto or "¿Para qué fechas y qué habitación quieres consultar?")
        disponibilidad = next((h.resultado for h in reversed(registro.herramientas)
                               if h.nombre == "consultar_disponibilidad" and not h.error), None)
        return Resultado("respuesta", decision.texto, {"disponibilidad": disponibilidad} if disponibilidad else {})
