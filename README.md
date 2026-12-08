# Análisis de sentimiento en reseñas de hoteles — Parcial 1

Tópicos Avanzados de Programación · UAGRM · Gestión 2-2026

1.- **Datos y NLP** (dataset, análisis
exploratorio y pipeline de preprocesamiento).                                                                              2.- **Modelado** (entrenamiento,
ajuste y comparación de modelos) 

```
Datos  ->  Pipeline de NLP  ->  Modelos  ->  Artefactos  ->  Backend  ->  Frontend
└──── esta entrega ────┘      (Modelado)
```

## Estructura

```
data/                     Datos crudos y procesados
  corpus_coah.xml         Corpus original (SINAI, Universidad de Jaén)
  coah.csv                Dataset completo (1.816 reseñas)
  train.csv               Entrenamiento (1.433 reseñas, sin duplicados)
  test.csv                Prueba (359 reseñas) — BAJO LLAVE
  muestra_etiquetas.xlsx  Revisión manual de 60 reseñas (90 % de coincidencia)
notebooks/                Análisis exploratorio y experimentos
  eda.ipynb               Análisis exploratorio
  division_desbalance.ipynb  Duplicados, división, desbalance (prueba de concepto)
  modelado.ipynb          Modelado explicado paso a paso (gráficos y análisis de errores)
src/
  nlp/                    Pipeline de preprocesamiento
    preprocesamiento.py   Normalización + TF-IDF   <-- compartido con la API
    cargar_coah.py        XML original -> data/coah.csv (+ etiqueta sentimiento)
    preparar_datos.py     SCRIPT REPRODUCIBLE: datos crudos -> train/test -> artefactos
    experimentos_nlp.py   Compara texto normalizado, stemming y lematización
    demostracion_tecnicas_nlp.py  Ejemplos paso a paso de cada técnica
  models/                 Entrenamiento y evaluación
    entrenar.py           Script de un solo comando: datos crudos -> modelos guardados
api/                      Backend FastAPI (main.py), base de datos (bd.py), seguridad (seguridad.py) y su Dockerfile
frontend/                 Interfaz web React + Tailwind CSS (Vite) y su Dockerfile con nginx
tests/                    Pruebas (pytest) y scripts de verificación
docs/                     Informe técnico (informe_tecnico.md), guía de técnicas NLP y capturas
artefactos/               Salidas: preprocesador, matrices TF-IDF, modelo final y métricas
resultados_nlp/           Salidas de los experimentos de NLP
docker-compose.yml        Levanta PostgreSQL + API + frontend
render.yaml               Despliegue en Render (Blueprint)
requirements.txt          Dependencias
```

Todos los comandos se ejecutan **desde la raíz del proyecto**, como módulos
(`python -m ...`), para que `src` sea importable.

## Empezando

Con **un solo comando** se va desde los datos crudos (`data/corpus_coah.xml`)
hasta los modelos guardados en `artefactos/`:

```bash
pip install -r requirements.txt
python -m src.models.entrenar         # datos -> pipeline NLP -> modelos -> artefactos
python -m pytest                      # pruebas automatizadas
```

`entrenar` ejecuta primero `src/nlp/preparar_datos.py` (también se puede lanzar
solo con `python -m src.nlp.preparar_datos` y comprobar con `python -m tests.verificar_entrega`).

Con los mismos datos y versiones de librerías, el resultado es idéntico en cada
ejecución (semilla fija = 42).

Puntos a tener en cuenta:

- **Desbalance:** positivo 56 %, negativo 28 %, neutro 16 %. En la prueba de
  concepto, `class_weight='balanced'` subió el F1 macro de 0,590 a 0,714 y el
  recall de la clase neutra de 0,057 a 0,461 (regresión logística). Mirar
  siempre F1 macro y el rendimiento en la clase **neutro**, no solo la exactitud.
- **Validación cruzada:** hacerla sobre `train.csv` (p. ej. `StratifiedKFold`),
  nunca sobre `test.csv`.
- **Sin fuga de información:** al validar, meter el preprocesador DENTRO del
  `Pipeline` (así el TF-IDF se reajusta en cada pliegue).

## Aplicación web y Docker

La API carga `artefactos/modelo_final.joblib` y usa `src/nlp/preprocesamiento.py`, por eso
se ejecuta desde la raíz del repositorio. El frontend llama a la API mediante `/api`.

Con Docker (recomendado, también para desplegar en la nube):

```bash
docker compose up --build
```

- Aplicación web: `http://localhost:8081` (landing del hotel; cada habitación en
  `/habitaciones/<nombre>`, las reservas del huésped en `/mis-reservas` y el sistema en `/sistema`)
- API (Swagger): `http://localhost:8002/docs`
- PostgreSQL: `localhost:5433` (usuario, contraseña y base: `hotel`)

### Usuarios y base de datos

La aplicación tiene dos roles, guardados en la base de datos (`api/bd.py`, tablas
`usuarios`, `resenas`, `habitaciones` y `reservas`):

| Rol | Qué puede hacer |
|---|---|
| **admin** | Entra al sistema de análisis (`/sistema`): analizar reseñas, ver el preprocesamiento y las métricas, y administrar usuarios, reseñas y reservas. |
| **portal** | Se registra desde la landing (nombre, correo y contraseña), ve la landing del hotel, publica reseñas (que el modelo clasifica al guardarlas) y reserva habitaciones. |

Al arrancar, la API crea las tablas y estos usuarios si no existen:

| Nombre | Correo | Contraseña | Rol |
|---|---|---|---|
| Administrador | `admin` | `admin` | admin |
| Joaquin Chumacero | `joaquin.chumacero@hotel.bo` | `portal123` | portal |
| Fabiola Mendez | `fabiola.mendez@hotel.bo` | `portal123` | portal |
| Saturnino Mamani | `saturnino.mamani@hotel.bo` | `portal123` | portal |

Cada usuario portal de ejemplo tiene dos reseñas ya clasificadas y una reserva. También se
crean dos tipos de habitación: **Suite Mirador** (650 Bs. por noche, 2 unidades) y **Doble
Clásica** (380 Bs., 5 unidades).

**Reservas.** En la página de cada habitación el huésped elige camas, desayuno, cantidad de
huéspedes y fechas; ve el precio y la disponibilidad al momento, y confirma la reserva (debe
iniciar sesión). El precio por noche incluye hasta 2 huéspedes; cada persona extra suma 60 Bs.
y el desayuno 25 Bs. por persona. La API recalcula el total, no acepta fechas pasadas ni más
de 30 noches, y rechaza la reserva (409) si todas las unidades de esa habitación ya están
reservadas en fechas que se cruzan. El huésped puede cancelar antes de la fecha de entrada;
el admin, cualquier reserva. Las contraseñas se
guardan con PBKDF2-SHA256 (nunca en texto plano) y la sesión es un token firmado con
`CLAVE_SECRETA` que dura 8 horas. La base se elige con `DATABASE_URL`: PostgreSQL en
Docker y en Render; sin la variable, un archivo SQLite (`datos_app.db`). Para borrar los
datos de Docker y volver a los usuarios iniciales: `docker compose down -v`.

> Las credenciales `admin` / `admin` son solo para la demostración: en un sistema real
> hay que cambiarlas.

Sin Docker, en dos terminales:

```bash
pip install -r api/requirements-docker.txt httpx pytest
uvicorn api.main:app --port 8000      # usa SQLite (datos_app.db) si no hay DATABASE_URL
```

```bash
cd frontend
npm ci
npm run dev
```

El frontend usa **React 19** y **Tailwind CSS 4.1** (plugin `@tailwindcss/vite`; estilos en
`frontend/src/styles.css`). Necesita Node.js 18 o superior. El diseño sigue el estilo de
la plantilla iPortfolio (BootstrapMade): menú lateral oscuro fijo (con botón de hamburguesa
en pantallas pequeñas) y una sola página con secciones —portada, análisis con el
preprocesamiento paso a paso, métricas, funcionamiento, reseñas de huéspedes, reservas y
usuarios—.
Desde el menú se enlaza la documentación de la API (`/docs` y `/redoc`), que nginx también
redirige al backend.

Archivos del frontend (`frontend/src/`): `main.jsx` decide qué ve cada usuario,
`Landing.jsx` es la landing del hotel, `Habitacion.jsx` la página para reservar cada
habitación, `MisReservas.jsx` las reservas del huésped, `Acceso.jsx` el inicio de sesión y
registro, `Sistema.jsx` el sistema del administrador, `Administracion.jsx` sus secciones de
reseñas, reservas y usuarios, `api.js` la comunicación con la API y `comunes.jsx` las piezas compartidas.

Pruebas: `python -m pytest`.

| Método | Ruta | Quién | Descripción |
|---|---|---|---|
| GET | `/api/salud` | público | Estado de la API y del modelo (503 si no hay modelo) |
| POST | `/api/auth/registro` | público | Crea una cuenta portal y devuelve el token |
| POST | `/api/auth/login` | público | `{"correo", "contrasena"}` → token y datos del usuario |
| GET | `/api/auth/yo` | con sesión | Usuario de la sesión |
| GET | `/api/resenas/recientes` | público | Últimas 6 reseñas clasificadas (para la landing) |
| POST | `/api/resenas` | con sesión | Publica una reseña; el modelo la clasifica y se guarda |
| GET | `/api/resenas/mias` | con sesión | Reseñas del usuario |
| GET | `/api/habitaciones` | público | Habitaciones con precio, fotos, opciones y especificaciones |
| GET | `/api/habitaciones/{slug}` | público | Detalle de una habitación y sus tarifas |
| GET | `/api/habitaciones/{slug}/disponibilidad` | público | `?entrada=AAAA-MM-DD&salida=AAAA-MM-DD` → disponible, unidades libres y noches |
| POST | `/api/reservas` | con sesión | Reserva una habitación; la API calcula el total |
| GET | `/api/reservas/mias` | con sesión | Reservas del usuario |
| POST | `/api/reservas/{id}/cancelar` | dueño o admin | Cancela una reserva antes de su fecha de entrada |
| POST | `/api/predecir` | admin | `{"texto": "..."}` → sentimiento, confianza, probabilidades y preprocesamiento |
| POST | `/api/preprocesar` | admin | `{"texto": "..."}` → texto normalizado, tokens, stop words eliminadas y raíces |
| GET | `/api/metricas` | admin | Métricas de `artefactos/metricas_modelado.json` |
| GET | `/api/admin/usuarios` | admin | Usuarios con su cantidad de reseñas |
| PATCH / DELETE | `/api/admin/usuarios/{id}` | admin | Activar o desactivar / eliminar un usuario |
| GET | `/api/admin/resenas` | admin | Todas las reseñas con su autor y un resumen por sentimiento |
| DELETE | `/api/admin/resenas/{id}` | admin | Eliminar una reseña |
| GET | `/api/admin/reservas` | admin | Todas las reservas con su huésped y un resumen (ingresos, noches) |

Las rutas con sesión piden la cabecera `Authorization: Bearer <token>` (en `/docs`, botón
**Authorize**). Sin sesión responden **401**; un usuario portal en una ruta de admin, **403**.

Errores: texto vacío, solo signos o números, más de 5000 caracteres o JSON sin el
campo `texto` responden **422** con un mensaje en español en `detail`; si el modelo
no está cargado, **503**. Si ninguna palabra de la reseña está en el vocabulario,
`/api/predecir` no clasifica y devuelve un `aviso`. La documentación de cada
endpoint está en `/docs` (Swagger) y `/redoc`.

En la nube, cada contenedor respeta la variable `PORT` de la plataforma y el
frontend usa `BACKEND_URL` para saber dónde está la API.

### Despliegue en Render

`render.yaml` describe la base PostgreSQL y los dos servicios (plan gratuito):

1. En [render.com](https://render.com): **New → Blueprint** y elegir este repositorio.
2. Render crea la base `sentimiento-hotel-db` y construye `sentimiento-hotel-api` y
   `sentimiento-hotel-web` con sus Dockerfile. La API recibe `DATABASE_URL` de la base y
   una `CLAVE_SECRETA` aleatoria.
3. Abrir la URL del frontend (`https://sentimiento-hotel-web.onrender.com`).

Si Render asigna a la API otra URL porque el nombre ya estaba en uso, hay que
actualizar `BACKEND_URL` del frontend (en `render.yaml` o en el panel). En el plan
gratuito los servicios se duermen tras 15 minutos sin uso; la primera visita tarda
entre 30 y 60 segundos. La base PostgreSQL gratuita expira a los 30 días: hay que
recrearla (los usuarios iniciales se vuelven a crear solos al arrancar la API).

## Decisiones de preprocesamiento

- Minúsculas, sin acentos (se conserva la ñ), sin URLs, números ni signos.
- Alargamientos reducidos (`buenooo` → `bueno`).
- Tokenización por palabras; se descartan las de una sola letra.
- Stopwords en español, **conservando negaciones e intensificadores** (`no`, `sin`,
  `nada`, `nunca`, `muy`, `poco`, `pero`...), porque cambian el sentimiento.
- **Stemming** Snowball en español (`recomiendo` → `recom`). Se eligió frente a la
  lematización y a no reducir porque obtuvo el mejor F1 macro en validación cruzada
  en `resultados_nlp/informe_comparaciones.md`.
- TF-IDF con `sublinear_tf=True`. Por defecto usa unigramas y bigramas (`no recom`) con
  `min_df=2`; el modelo final usa los valores elegidos por validación cruzada (unigramas, `min_df=1`).
- La misma función (`src.nlp.preprocesamiento.pasos`) prepara el texto al entrenar,
  al predecir y en la vista paso a paso del frontend; una prueba automática lo comprueba.

## Limitaciones conocidas

- La etiqueta se deriva de las estrellas (1-2 negativo, 3 neutro, 4-5 positivo).
  En la revisión manual, la clase neutra coincidió en solo un 80 % de los casos.
- El corpus es de reseñas de hoteles de Granada (España): el modelo puede
  funcionar peor con otros dominios o con español de otras regiones.

## Modelado (resultados)

Notebook: `notebooks/modelado.ipynb` (script equivalente: `python -m src.models.entrenar`). Compara dos modelos sobre el pipeline de
`src/nlp/preprocesamiento.py`, con validación cruzada estratificada de 5 particiones sobre `data/train.csv`.

| Modelo | Accuracy (CV) | F1 macro (CV) | F1 neutro (CV) |
|---|---|---|---|
| Línea base (clase más frecuente) | 0,562 | 0,240 | 0,000 |
| Regresión logística | 0,794 | 0,720 | 0,446 |
| Naive Bayes (Complement) | 0,812 | 0,651 | 0,227 |

**Modelo en producción: regresión logística** (`C=1`, unigramas, `min_df=1`,
`class_weight='balanced'`, sobre las raíces del stemming). Mayor F1 macro y mucho
mejor recall en la clase neutra (0,457 frente a 0,137 de Naive Bayes), que es la
más difícil. Naive Bayes tiene algo más de exactitud solo porque acierta más la
clase mayoritaria (positivo).

Evaluación única en `data/test.csv`: accuracy 0,786 y F1 macro 0,707 (línea base: 0,563 y 0,240).
F1 por clase: negativo 0,83, neutro 0,42, positivo 0,88. De los 77 errores, 70 involucran a la clase neutra.

Antes de añadir el stemming al pipeline, el mismo proceso daba F1 macro 0,719 en
validación cruzada y 0,686 en prueba (neutro 0,37).

Artefactos generados por el notebook o el script:
- `artefactos/modelo_final.joblib`: pipeline completo (preprocesamiento + modelo), listo para `modelo.predict([texto])`.
- `artefactos/metricas_modelado.json` y `artefactos/tabla_comparativa_modelos.csv`: métricas para el backend y el informe.

## Proyecto final: agente de atención al huésped

Sobre la aplicación del primer parcial (versión base `581c600`) se agregó un **agente de IA** que atiende
los mensajes de los huéspedes desde el botón **Asistente** de la web. El agente usa el clasificador de
sentimiento como herramienta y el sentimiento que devuelve define el tono de la respuesta. También puede
consultar las habitaciones y su disponibilidad. Patrones: **Router y especialistas**, **Tool use** y
**Prompt chaining**. El informe con el diagrama, la justificación y la matriz de pruebas está en
[`docs/informe_agente.md`](docs/informe_agente.md).

```
api/agente/
  agente.py          Orquestador: valida, enruta, delega y registra
  enrutador.py       Patrón 7: identifica la intención (resena | reservas | fuera_de_alcance)
  especialistas.py   Reseñas (patrones 1 + 4) y reservas (patrón 1)
  herramientas.py    Patrón 1: catálogo, bucle de herramientas, tope de llamadas
  servicios.py       Adaptador de los servicios del hotel (clasificador, habitaciones)
  registro.py        Registro JSONL de cada ejecución
  cliente.py         Cliente mínimo de Claude
  demostracion.py    Ejecuta los casos del informe con Claude real
docs/evidencias/     Matriz de pruebas y registros de la última demostración
```

Configuración y ejecución:

```bash
cp .env.example .env        # pegar la llave en ANTHROPIC_API_KEY
docker compose up --build   # web: http://localhost:8081 → iniciar sesión → botón «Asistente»
```

- `POST /api/agente` (usuario con sesión): `{"mensaje": "...", "historial": [{"rol": "huesped", "contenido": "..."}]}`.
- `GET /api/agente/registros` (admin): últimas ejecuciones. El registro completo queda en `registros/agente.jsonl`.
- Pruebas sin red ni llave: `python -m pytest tests/test_agente.py`.
- Casos con Claude real: `docker compose run --rm -v "$PWD/docs:/app/docs" api python -m api.agente.demostracion`.
