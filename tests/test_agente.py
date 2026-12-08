"""Pruebas del agente de atención al huésped (proyecto final), sin red ni llave.

Las decisiones del modelo de lenguaje están guionizadas (tests/guion_llm.py), pero
las herramientas se ejecutan de verdad: el clasificador del primer parcial y la
base de datos de habitaciones. Cubren los cinco escenarios del enunciado:

    1. Solicitud válida que usa el modelo del primer parcial.
    2. Solicitud válida que activa otra ruta (reservas).
    3. Solicitud incompleta que exige pedir información.
    4. Solicitud fuera de alcance.
    5. Fallo del servicio de predicción con una respuesta clara.
"""
import json
from datetime import date, timedelta

import pytest

from api import main
from api.agente.especialistas import MENSAJE_FALLO_SERVICIO, MENSAJE_SIN_PALABRAS
from api.agente.agente import MENSAJE_ACLARAR, MENSAJE_FALLO_AGENTE, MENSAJE_FUERA_DE_ALCANCE
from api.agente.herramientas import MAX_LLAMADAS
from tests.conftest import iniciar_sesion
from tests.guion_llm import ClienteGuion, herramienta, texto

PORTAL = ("joaquin.chumacero@hotel.bo", "portal123")
QUEJA = "La habitación estaba sucia, el aire acondicionado no funcionaba y nadie de recepción nos ayudó."
FELICITACION = "Hotel excelente, el desayuno riquísimo y el personal muy amable. Volveremos."


def ruta(nombre, confianza=0.95, motivo="prueba"):
    return {"ruta": nombre, "confianza": confianza, "motivo": motivo}


def redaccion(respuesta, aspectos=("limpieza",)):
    return {"aspectos": list(aspectos), "respuesta": respuesta}


@pytest.fixture(autouse=True)
def registro_temporal(tmp_path, monkeypatch):
    archivo = tmp_path / "agente.jsonl"
    monkeypatch.setenv("AGENTE_REGISTRO", str(archivo))
    return archivo


@pytest.fixture()
def huesped(anonimo):
    """Cliente HTTP con la sesión de un usuario portal."""
    anonimo.headers.update(iniciar_sesion(anonimo, *PORTAL))
    return anonimo


@pytest.fixture()
def guion():
    """Instala un ClienteGuion como cliente de Claude de la API y lo devuelve para cargarle respuestas."""
    cliente = ClienteGuion([])
    main.app.dependency_overrides[main.cliente_agente] = lambda: cliente
    yield cliente
    main.app.dependency_overrides.pop(main.cliente_agente, None)


def conversar(http, mensaje, historial=()):
    r = http.post("/api/agente", json={"mensaje": mensaje, "historial": list(historial)})
    assert r.status_code == 200, r.text
    return r.json()


# --- Los cinco escenarios del enunciado ------------------------------------------------

def test_caso1_resena_usa_el_modelo_del_primer_parcial(huesped, guion):
    guion._respuestas += [
        ruta("resena", motivo="queja de limpieza"),
        herramienta("clasificar_sentimiento", {"texto": QUEJA}),
        redaccion("Lamentamos mucho la limpieza y el aire acondicionado…"),
    ]
    datos = conversar(huesped, QUEJA)
    registro = datos["registro"]

    assert datos["tipo"] == "respuesta" and datos["datos"]["ruta"] == "resena"
    # El sentimiento sale del modelo real (artefactos/modelo_final.joblib), no del guion.
    esperado = main.clasificar(QUEJA)
    assert datos["datos"]["sentimiento"] == esperado["sentimiento"] == "negativo"
    assert [h["nombre"] for h in registro["herramientas"]] == ["clasificar_sentimiento"]
    assert registro["herramientas"][0]["resultado"]["probabilidades"] == esperado["probabilidades"]
    # Prompt chaining: el sentimiento real es la entrada del eslabón redactor.
    entrada_redactor = guion.llamadas[-1]["mensajes"]
    assert "Sentimiento según el modelo del hotel: negativo" in entrada_redactor
    assert [p["paso"] for p in registro["pasos"]] == [
        "validacion", "enrutador", "analista", "compuerta_clasificacion", "redactor", "compuerta_respuesta"]


def test_caso1b_el_sentimiento_real_cambia_el_tono(huesped, guion):
    guion._respuestas += [ruta("resena"), herramienta("clasificar_sentimiento", {"texto": FELICITACION}),
                          redaccion("¡Gracias por elegirnos!", ["desayuno", "personal"])]
    datos = conversar(huesped, FELICITACION)
    assert datos["datos"]["sentimiento"] == "positivo"
    assert "Sentimiento según el modelo del hotel: positivo" in guion.llamadas[-1]["mensajes"]


def test_caso2_reservas_activa_otra_ruta_y_consulta_la_base(huesped, guion):
    entrada = (date.today() + timedelta(days=40)).isoformat()
    salida = (date.today() + timedelta(days=43)).isoformat()
    guion._respuestas += [
        ruta("reservas", motivo="disponibilidad"),
        herramienta("consultar_disponibilidad", {"habitacion": "suite-mirador", "entrada": entrada, "salida": salida}),
        texto("Sí, quedan 2 Suites Mirador libres para esas 3 noches."),
    ]
    datos = conversar(huesped, f"¿Hay Suite Mirador del {entrada} al {salida}?")

    assert datos["tipo"] == "respuesta" and datos["datos"]["ruta"] == "reservas"
    llamada = datos["registro"]["herramientas"][0]
    assert llamada["nombre"] == "consultar_disponibilidad" and not llamada["error"]
    assert llamada["resultado"]["disponible"] is True and llamada["resultado"]["noches"] == 3
    assert "sentimiento" not in datos["datos"]        # esta ruta no usa el clasificador


def test_caso3_solicitud_incompleta_pide_informacion(huesped, guion):
    guion._respuestas += [
        ruta("reservas"),
        herramienta("pedir_dato", {"pregunta": "¿Para qué fechas y qué habitación?", "dato_faltante": "fechas"}),
    ]
    datos = conversar(huesped, "Quiero saber si tienen habitaciones disponibles")
    assert datos["tipo"] == "pregunta" and datos["respuesta"] == "¿Para qué fechas y qué habitación?"
    assert datos["registro"]["herramientas"] == []
    assert datos["registro"]["pasos"][-1]["decision"] == "pedir_informacion"


def test_caso3b_conversacion_continua_con_el_dato_pedido(huesped, guion):
    entrada = (date.today() + timedelta(days=40)).isoformat()
    salida = (date.today() + timedelta(days=42)).isoformat()
    guion._respuestas += [
        ruta("reservas"),
        herramienta("consultar_disponibilidad", {"habitacion": "doble-clasica", "entrada": entrada, "salida": salida}),
        texto("Sí hay Doble Clásica disponible."),
    ]
    historial = [{"rol": "huesped", "contenido": "¿Tienen la Doble Clásica libre?"},
                 {"rol": "asistente", "contenido": "¿Para qué fechas?"}]
    datos = conversar(huesped, f"Del {entrada} al {salida}", historial)
    assert datos["tipo"] == "respuesta" and datos["registro"]["turnos_previos"] == 2
    # El enrutador y el especialista ven la conversación previa.
    assert "¿Para qué fechas?" in guion.llamadas[0]["mensajes"]
    assert [m["role"] for m in guion.llamadas[1]["mensajes"]] == ["user", "assistant", "user"]


def test_caso3c_resena_sin_detalles_pide_la_experiencia(huesped, guion):
    guion._respuestas += [ruta("resena"),
                          herramienta("pedir_dato", {"pregunta": "¿Qué tal fue tu estadía?", "dato_faltante": "opinión"})]
    datos = conversar(huesped, "Quiero dejar mi opinión")
    assert datos["tipo"] == "pregunta" and datos["registro"]["herramientas"] == []


def test_caso4_fuera_de_alcance_no_usa_herramientas(huesped, guion):
    guion._respuestas += [ruta("fuera_de_alcance", motivo="tarea escolar")]
    datos = conversar(huesped, "¿Me ayudas a resolver una integral para mi tarea?")
    assert datos["tipo"] == "rechazo" and datos["respuesta"] == MENSAJE_FUERA_DE_ALCANCE
    assert datos["registro"]["herramientas"] == [] and len(guion.llamadas) == 1


def test_caso5_fallo_del_servicio_de_prediccion(huesped, guion, monkeypatch):
    monkeypatch.setattr(main, "_modelo", None)       # el modelo no está cargado: el servicio responde 503
    guion._respuestas += [ruta("resena"), herramienta("clasificar_sentimiento", {"texto": QUEJA})]
    datos = conversar(huesped, QUEJA)

    assert datos["tipo"] == "error" and datos["respuesta"] == MENSAJE_FALLO_SERVICIO
    llamada = datos["registro"]["herramientas"][0]
    assert llamada["error"] and llamada["resultado"]["error"] == "servicio_no_disponible"
    assert datos["registro"]["errores"]
    assert guion.pendientes == 0 and len(guion.llamadas) == 2   # la cadena se cortó: no hubo redactor


# --- Decisiones, límites y registro ----------------------------------------------------

def test_confianza_baja_pide_aclarar(huesped, guion):
    guion._respuestas += [ruta("resena", confianza=0.2)]
    datos = conversar(huesped, "hola")
    assert datos["tipo"] == "pregunta" and datos["respuesta"] == MENSAJE_ACLARAR


def test_texto_que_el_modelo_no_reconoce_pide_detalles(huesped, guion):
    guion._respuestas += [ruta("resena"), herramienta("clasificar_sentimiento", {"texto": "jajjaja"})]
    datos = conversar(huesped, "jajjaja")
    assert datos["tipo"] == "pregunta" and datos["respuesta"] == MENSAJE_SIN_PALABRAS


def test_limite_de_llamadas_a_herramientas(huesped, guion):
    guion._respuestas += [ruta("reservas")] + [herramienta("listar_habitaciones", {}) for _ in range(MAX_LLAMADAS + 1)]
    datos = conversar(huesped, "¿Qué habitaciones tienen?")
    assert datos["tipo"] == "error"
    assert len(datos["registro"]["herramientas"]) == MAX_LLAMADAS
    assert any("máximo" in e for e in datos["registro"]["errores"])


def test_argumentos_invalidos_se_devuelven_al_modelo(huesped, guion):
    guion._respuestas += [
        ruta("reservas"),
        herramienta("consultar_disponibilidad", {"habitacion": "no-existe", "entrada": "2030-01-01", "salida": "2030-01-03"}),
        texto("No encontré esa habitación."),
    ]
    datos = conversar(huesped, "¿Hay habitación no-existe?")
    llamada = datos["registro"]["herramientas"][0]
    assert llamada["error"] and llamada["resultado"]["error"] == "dato_invalido"
    # El error vuelve al modelo como tool_result para que decida qué hacer.
    devuelto = guion.llamadas[-1]["mensajes"][-1]["content"][0]
    assert devuelto["is_error"] is True and "no existe" in devuelto["content"]


def test_fallo_del_modelo_de_lenguaje_da_respuesta_clara(huesped, guion):
    guion._respuestas += [RuntimeError("sin conexión")]
    datos = conversar(huesped, QUEJA)
    assert datos["tipo"] == "error" and datos["respuesta"] == MENSAJE_FALLO_AGENTE
    assert "sin conexión" in datos["registro"]["errores"][0]


def test_mensaje_sin_palabras_no_llama_al_modelo(huesped, guion):
    datos = conversar(huesped, "?? 123 !!")
    assert datos["tipo"] == "pregunta" and guion.llamadas == []


@pytest.mark.parametrize("cuerpo", [{"mensaje": ""}, {"mensaje": "a" * 1001}, {},
                                    {"mensaje": "hola", "historial": [{"rol": "otro", "contenido": "x"}]}])
def test_valida_la_entrada(huesped, guion, cuerpo):
    assert huesped.post("/api/agente", json=cuerpo).status_code == 422


def test_requiere_sesion(anonimo, guion):
    assert anonimo.post("/api/agente", json={"mensaje": "hola"}).status_code == 401


def test_sin_llave_responde_503(huesped):
    main.app.dependency_overrides[main.cliente_agente] = lambda: None
    try:
        r = huesped.post("/api/agente", json={"mensaje": "hola"})
    finally:
        main.app.dependency_overrides.pop(main.cliente_agente, None)
    assert r.status_code == 503 and "ANTHROPIC_API_KEY" in r.json()["detail"]


def test_cada_ejecucion_queda_registrada(huesped, guion, registro_temporal, cliente):
    guion._respuestas += [ruta("fuera_de_alcance")]
    datos = conversar(huesped, "Escríbeme un poema")
    linea = json.loads(registro_temporal.read_text(encoding="utf-8").splitlines()[-1])
    assert linea["id"] == datos["registro"]["id"] and linea["ruta"]["ruta"] == "fuera_de_alcance"
    assert linea["mensaje"] == "Escríbeme un poema" and linea["tipo"] == "rechazo"
    # El administrador puede leer los registros desde la API.
    r = cliente.get("/api/agente/registros")
    assert r.status_code == 200 and r.json()[0]["id"] == linea["id"]
