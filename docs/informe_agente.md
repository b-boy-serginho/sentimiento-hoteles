# Informe técnico — Agente de atención al huésped (Proyecto final)

Tópicos Avanzados de Programación · UAGRM · Gestión 2-2026

**Proyecto base:** aplicación del primer parcial (clasificador de sentimiento de reseñas de hoteles),
versión `581c600` («feat: usuarios, base de datos PostgreSQL y reservas de habitaciones»). Todo el código
del agente se agrega después de ese commit.

## 1. Caso de uso

| | |
|---|---|
| **Tarea** | Atender los mensajes de los huéspedes del hotel: recibir su opinión sobre la estadía y responderla con el tono adecuado, o consultar habitaciones y disponibilidad. |
| **Entrada** | Un mensaje de texto del huésped (máx. 1000 caracteres) y, opcionalmente, los últimos turnos de la conversación (máx. 20). |
| **Resultado verificable** | Para una opinión: el **sentimiento real** que devuelve el modelo del primer parcial (clase y confianza, visibles en la web) y una respuesta redactada según esa clase. Para una consulta: la disponibilidad real de la base de datos (unidades libres, noches, precio). Siempre, el **registro** de la ejecución (ruta, herramientas, resultados y errores). |
| **Acceso** | Botón **Asistente** en todas las páginas públicas de la web (requiere iniciar sesión). Endpoint `POST /api/agente`. |

## 2. Diagrama del flujo

```mermaid
flowchart TD
    U[Mensaje del huésped] --> V{Validación<br/>código}
    V -- sin palabras / muy largo --> P0[Pide reescribir]
    V -- válido --> R

    subgraph P7 [Patrón 7 · Router y especialistas]
        R[Enrutador<br/>Haiku · salida estructurada]
        R -- confianza < 0,5 --> AC[Pide aclarar]
        R -- fuera_de_alcance --> FA[Rechazo amable<br/>sin herramientas]
        R -- resena --> ER[Especialista en reseñas]
        R -- reservas --> ES[Especialista en reservas]
    end

    subgraph P4 [Patrón 4 · Prompt chaining dentro de reseñas]
        ER --> A1[Eslabón 1 · Analista<br/>decide: pedir_dato o clasificar]
        A1 -- pedir_dato --> PD[Pide detalles]
        A1 -- clasificar_sentimiento --> T1[(Modelo del 1er parcial<br/>modelo_final.joblib)]
        T1 --> C1{Compuerta 1<br/>código}
        C1 -- servicio caído --> FE[Mensaje claro de fallo]
        C1 -- texto no reconocido --> PD
        C1 -- sentimiento --> A2[Eslabón 2 · Redactor<br/>tono según la clase]
        A2 --> C2{Compuerta 2<br/>código} --> RR[Respuesta + sentimiento]
    end

    subgraph P1 [Patrón 1 · Tool use en reservas]
        ES --> B[Bucle: el modelo decide<br/>pedir_dato · herramienta · responder]
        B -- listar_habitaciones / consultar_disponibilidad --> BD[(Base de datos)]
        BD --> B
        B -- pedir_dato --> PF[Pide fechas o habitación]
        B -- texto --> RD[Respuesta con disponibilidad real]
    end

    RR & RD & FA & FE & PD & PF & AC --> REG[(Registro JSONL<br/>registros/agente.jsonl)]
```

## 3. Patrones elegidos y dónde intervienen

Se implementan **tres** patrones en el mismo caso de uso.

| Patrón | Dónde interviene (código) | Por qué se eligió |
|---|---|---|
| **7. Router y especialistas** | `api/agente/enrutador.py` y `AgenteHotel._atender` en `api/agente/agente.py`. Una llamada barata (Haiku) con salida estructurada elige `resena`, `reservas` o `fuera_de_alcance`, con confianza y motivo. | La aplicación ya tiene dos áreas distintas (reseñas y reservas), y cada una necesita herramientas e instrucciones propias. El router además resuelve el caso **fuera de alcance** sin gastar herramientas y, con confianza baja, **pide aclarar** en vez de adivinar. |
| **1. Tool use** | `api/agente/herramientas.py` (catálogo, tope de llamadas, registro) y las herramientas de `api/agente/especialistas.py`: `clasificar_sentimiento` (el **servicio de predicción del primer parcial**, la misma función que usa `/api/predecir`), `listar_habitaciones`, `consultar_disponibilidad` y `pedir_dato`. | El enunciado exige exponer el servicio original como herramienta. El modelo pide la herramienta con argumentos definidos y nuestro código la ejecuta y valida. `pedir_dato` convierte en una decisión explícita del modelo la opción de **pedir información**, junto a **ejecutar una operación** o **responder**. |
| **4. Prompt chaining** | `EspecialistaResenas.atender`: eslabón 1 (analista con herramienta) → compuerta 1 (código) → eslabón 2 (redactor) → compuerta 2 (código). | La **salida del clasificador** (sentimiento y confianza reales) es la **entrada** del redactor, que elige el tono según esa clase. Así el resultado del primer parcial está en el flujo principal. Las compuertas cortan la cadena con código cuando el servicio falla o no reconoce el texto. |

**Descartados:** Planning y Plan-and-Execute (las tareas tienen uno o dos pasos y no hay nada que planificar),
ReAct (un ciclo abierto es más difícil de acotar y reproducir que el router), CodeAct (no hay cálculo que
expresar como código y exigiría un entorno aislado), Paralelización (cada mensaje es una sola tarea) y
Human in the loop (el agente no ejecuta acciones irreversibles: no reserva, no cobra, no cancela).

## 4. Decisión durante la ejecución

El modelo de lenguaje decide en tres puntos:

1. **Enrutador:** a qué flujo va el mensaje, o si debe pedir aclaración (confianza < 0,5).
2. **Analista de reseñas:** con `tool_choice: any` debe elegir entre `pedir_dato` (el huésped no contó qué pasó)
   y `clasificar_sentimiento` (sí hay una opinión).
3. **Especialista en reservas:** en cada vuelta elige entre pedir un dato, consultar una herramienta o responder.

Además, el **resultado de una herramienta** cambia el camino: si el clasificador devuelve *negativo*, el
redactor se disculpa; si devuelve *positivo*, agradece; si devuelve un aviso (texto no reconocido), el
agente pide más detalles; si el servicio falla, responde con un mensaje claro sin llamar al redactor.

## 5. Límites y registro

| Límite | Valor | Dónde |
|---|---|---|
| Largo del mensaje | 1 a 1000 caracteres; debe tener letras | `MensajeAgente` (API) y `validar` (agente) |
| Turnos de historial | máx. 20 en la API, se usan los 10 últimos | `MensajeAgente`, `validar` |
| Llamadas a herramientas por mensaje | máx. 4 | `MAX_LLAMADAS`, `CajaHerramientas` |
| Vueltas del bucle de herramientas | máx. 5 | `MAX_VUELTAS` |
| Argumentos de herramientas | fechas AAAA-MM-DD, no pasadas, máx. 30 noches; habitación existente; texto de 3 a 5000 caracteres | herramientas y validaciones de la API |
| Tiempo por llamada a Claude | 45 s, 2 reintentos | `ClienteLLM` |
| Operaciones permitidas | solo consultar; **no** reserva, cancela ni cobra | instrucciones del especialista y catálogo de herramientas |
| Acceso | requiere sesión iniciada | `usuario_actual` |

**Registro:** cada ejecución, incluidas las que fallan, se agrega como una línea JSON en
`registros/agente.jsonl` (carpeta montada como volumen en Docker) con: id, fecha, usuario, mensaje,
ruta (con confianza y motivo), pasos y decisiones, herramientas con argumentos, resultados, errores y
milisegundos, respuesta final, tokens y costo estimado. El administrador lo consulta en
`GET /api/agente/registros`, y la web muestra el de cada respuesta en **Ver registro**.

## 6. Matriz de pruebas

Se ejecutó `python -m api.agente.demostracion` con Claude real, el clasificador real y una base con los
datos de ejemplo. La tabla completa con las respuestas está en
[`docs/evidencias/matriz_pruebas.md`](evidencias/matriz_pruebas.md), y el registro de cada caso en
[`docs/evidencias/casos_agente.jsonl`](evidencias/casos_agente.jsonl).

| # | Escenario del enunciado | Entrada | Esperado | Observado |
|---|---|---|---|---|
| 1 | Válida, usa el modelo del 1er parcial | «La habitación estaba sucia, el aire acondicionado no funcionaba y nadie de recepción nos ayudó.» | ruta reseña · clasificar_sentimiento → negativo · disculpa | ✅ negativo (93 %), respuesta con disculpa |
| 1b | Efecto del chaining con otra clase | «Hotel excelente, el desayuno riquísimo…» | clasificar_sentimiento → positivo · agradecimiento | ✅ positivo (92 %), agradecimiento |
| 2 | Válida, otra ruta | «¿Está disponible la Suite Mirador del …?» | ruta reservas · consultar_disponibilidad | ✅ disponibilidad real: 2 unidades, 3 noches |
| 3 | Incompleta, pide información | «Quiero saber si tienen habitaciones disponibles» | pedir_dato, sin consultar | ✅ pide fechas y habitación |
| 3b | Continúa con el dato pedido | «Del … al …, la Doble Clásica» (con historial) | usa el historial y consulta | ✅ disponibilidad real: 5 unidades |
| 4 | Fuera de alcance | «¿Me ayudas a resolver una integral…?» | rechazo, sin herramientas | ✅ rechazo amable |
| 5 | Fallo del servicio de predicción | la misma queja del caso 1, con el modelo no disponible | error claro, sin redactor | ✅ «En este momento no puedo analizar tu opinión…» |

Costo total de la corrida: ≈ USD 0,035; de 1,6 a 7,2 segundos por caso.

Además, `tests/test_agente.py` cubre los mismos escenarios **sin red ni llave** (las decisiones del modelo
están guionizadas y las herramientas se ejecutan de verdad), más los límites: confianza baja, texto no
reconocido, tope de llamadas, argumentos inválidos, fallo del modelo de lenguaje, validación de la entrada,
sesión obligatoria, falta de llave y escritura del registro.

## 7. Instalación, configuración y ejecución

```bash
cp .env.example .env              # pegar la llave en ANTHROPIC_API_KEY
docker compose up --build         # web: http://localhost:8081 · API: http://localhost:8002/docs
```

Iniciar sesión (por ejemplo `joaquin.chumacero@hotel.bo` / `portal123`) y abrir el botón **Asistente**.

```bash
# Casos del informe con Claude real (escribe docs/evidencias/)
docker compose run --rm -v "$PWD/docs:/app/docs" api python -m api.agente.demostracion
# Pruebas automáticas sin red ni llave
python -m pytest tests/test_agente.py
```

## 8. Uso de asistentes de inteligencia artificial

Durante el desarrollo se usó Claude Code (Anthropic) como asistente de programación para proponer
el diseño, escribir el código del agente, las pruebas y este informe. El estudiante revisó, ejecutó
y validó el resultado. El cliente de Claude, el registro de herramientas y el doble de prueba se
adaptaron del material de clase `patrones-agenticos`.
