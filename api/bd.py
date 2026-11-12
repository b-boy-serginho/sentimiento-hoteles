"""
Base de datos de usuarios, reseñas de huéspedes, habitaciones y reservas (SQLAlchemy).

La dirección se lee de la variable DATABASE_URL:
  - docker compose y Render: PostgreSQL (postgresql://usuario:clave@host:5432/base).
  - Sin la variable (desarrollo y pruebas): un archivo SQLite en la raíz del proyecto.

Al conectar se crean las tablas, y luego los usuarios, habitaciones y reservas
iniciales que falten (ver crear_datos_iniciales).
"""
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import JSON, Date, DateTime, ForeignKey, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

RAIZ = Path(__file__).resolve().parents[1]
URL_POR_DEFECTO = f"sqlite:///{RAIZ / 'datos_app.db'}"


def ahora() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Usuario(Base):
    __tablename__ = "usuarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(120))
    correo: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    contrasena_hash: Mapped[str] = mapped_column(String(200))
    rol: Mapped[str] = mapped_column(String(10))            # "admin" o "portal"
    activo: Mapped[bool] = mapped_column(default=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora)

    resenas: Mapped[list["ResenaHuesped"]] = relationship(back_populates="usuario", cascade="all, delete-orphan")
    reservas: Mapped[list["Reserva"]] = relationship(back_populates="usuario", cascade="all, delete-orphan")


class ResenaHuesped(Base):
    """Reseña escrita por un usuario en la landing, con el sentimiento que predijo el modelo."""
    __tablename__ = "resenas"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    texto: Mapped[str] = mapped_column(Text)
    sentimiento: Mapped[str | None] = mapped_column(String(10))   # None: el modelo no reconoció ninguna palabra
    confianza: Mapped[float | None]
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora)

    usuario: Mapped[Usuario] = relationship(back_populates="resenas")


class Habitacion(Base):
    """Tipo de habitación que se ofrece en la landing; "unidades" es cuántas hay de ese tipo."""
    __tablename__ = "habitaciones"

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    nombre: Mapped[str] = mapped_column(String(80))
    descripcion: Mapped[str] = mapped_column(Text)
    precio_noche: Mapped[int]                       # Bs., para hasta PERSONAS_INCLUIDAS huéspedes
    estrellas: Mapped[int]
    unidades: Mapped[int]
    capacidad: Mapped[int]
    opciones_camas: Mapped[list] = mapped_column(JSON)
    imagenes: Mapped[list] = mapped_column(JSON)
    comodidades: Mapped[list] = mapped_column(JSON)          # [[icono, etiqueta], ...]
    especificaciones: Mapped[list] = mapped_column(JSON)     # [[nombre, valor], ...]


class Reserva(Base):
    __tablename__ = "reservas"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    habitacion_id: Mapped[int] = mapped_column(ForeignKey("habitaciones.id"), index=True)
    entrada: Mapped[date] = mapped_column(Date)
    salida: Mapped[date] = mapped_column(Date)
    huespedes: Mapped[int]
    camas: Mapped[str] = mapped_column(String(40))
    desayuno: Mapped[bool]
    noches: Mapped[int]
    total: Mapped[int]                              # Bs., calculado por la API al reservar
    estado: Mapped[str] = mapped_column(String(12), default="confirmada")   # "confirmada" o "cancelada"
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora)

    usuario: Mapped[Usuario] = relationship(back_populates="reservas")
    habitacion: Mapped[Habitacion] = relationship()


# Tarifas: el precio por noche incluye hasta 2 huéspedes; el desayuno se cobra por persona y noche.
PERSONAS_INCLUIDAS = 2
PERSONA_EXTRA = 60
DESAYUNO_POR_PERSONA = 25


def precio_por_noche(habitacion: Habitacion, huespedes: int, desayuno: bool) -> int:
    extra = max(0, huespedes - PERSONAS_INCLUIDAS) * PERSONA_EXTRA
    return habitacion.precio_noche + extra + (huespedes * DESAYUNO_POR_PERSONA if desayuno else 0)


HABITACIONES = [
    {
        "slug": "suite-mirador", "nombre": "Suite Mirador", "precio_noche": 650, "estrellas": 5,
        "unidades": 2, "capacidad": 4, "opciones_camas": ["Cama king", "Cama king + sofá cama"],
        "descripcion": "Nuestra habitación más amplia: cama king, sala de estar y ventanales de piso a techo con vista "
                       "a la ciudad. La decoración contemporánea, la ropa de cama de primera calidad y una iluminación "
                       "cálida crean el ambiente perfecto para una escapada especial o una estancia larga.",
        "imagenes": ["/portada-suite.jpg", "/bathroom.webp", "/brunch.webp"],
        "comodidades": [["tv", "Televisión"], ["wifi", "Wi-Fi"], ["aire", "Aire acondicionado"], ["taza", "Cafetera"]],
        "especificaciones": [["Tamaño", "48 m²"], ["Vista", "Ciudad"], ["Aire acondicionado", "Disponible"],
                             ["Baño", "Privado con tina"], ["Televisión de pantalla plana", "Disponible"],
                             ["Cafetera", "Disponible"], ["Minibar", "Disponible"], ["Internet gratis", "Disponible"],
                             ["Toallas y ropa de cama", "Incluido"], ["Secadora de cabello", "Disponible"]],
    },
    {
        "slug": "doble-clasica", "nombre": "Doble Clásica", "precio_noche": 380, "estrellas": 4,
        "unidades": 5, "capacidad": 4, "opciones_camas": ["Dos camas dobles", "Cama matrimonial"],
        "descripcion": "Dos camas dobles, escritorio de trabajo y baño privado. Cómoda y luminosa, pensada para "
                       "familias o viajes de trabajo, con acceso directo a los jardines y la piscina del hotel.",
        "imagenes": ["/habitacion-doble.jpg", "/bathroom-2.jpg", "/brunch.webp"],
        "comodidades": [["tv", "Televisión"], ["wifi", "Wi-Fi"], ["aire", "Aire acondicionado"], ["cama", "Dos camas"]],
        "especificaciones": [["Tamaño", "32 m²"], ["Vista", "Jardín"], ["Aire acondicionado", "Disponible"],
                             ["Baño", "Privado"], ["Televisión de pantalla plana", "Disponible"],
                             ["Escritorio", "Disponible"], ["Internet gratis", "Disponible"],
                             ["Toallas y ropa de cama", "Incluido"], ["Secadora de cabello", "Disponible"]],
    },
]


def normalizar_url(url: str) -> str:
    """Render y Heroku entregan "postgres://..."; SQLAlchemy necesita indicar el driver psycopg."""
    for prefijo in ("postgres://", "postgresql://"):
        if url.startswith(prefijo):
            return "postgresql+psycopg://" + url[len(prefijo):]
    return url


_fabrica_sesiones: sessionmaker | None = None


def conectar(url: str | None = None) -> sessionmaker:
    """Conecta con la base (DATABASE_URL o SQLite por defecto) y crea las tablas que falten."""
    global _fabrica_sesiones
    url = normalizar_url(url or os.environ.get("DATABASE_URL") or URL_POR_DEFECTO)
    # SQLite: la API atiende peticiones en varios hilos con la misma conexión.
    opciones = {"connect_args": {"check_same_thread": False}} if url.startswith("sqlite") else {"pool_pre_ping": True}
    motor = create_engine(url, **opciones)
    Base.metadata.create_all(motor)
    _fabrica_sesiones = sessionmaker(motor, expire_on_commit=False)
    return _fabrica_sesiones


def obtener_sesion():
    """Dependencia de FastAPI: una sesión por petición."""
    with _fabrica_sesiones() as sesion:
        yield sesion


def crear_datos_iniciales(sesion: Session, hashear, clasificar) -> None:
    """Crea el administrador y los usuarios portal de ejemplo si no existen.

    Cada usuario portal nuevo recibe dos reseñas de ejemplo, clasificadas por el
    modelo (clasificar devuelve el sentimiento y la confianza, o None sin modelo).
    """
    usuarios = [
        ("Administrador", "admin", "admin", "admin", []),
        ("Joaquin Chumacero", "joaquin.chumacero@hotel.bo", "portal123", "portal", [
            "Excelente atención del personal, la habitación muy limpia y el desayuno riquísimo. Volveré sin duda.",
            "La ubicación es buena, pero el wifi fallaba seguido y el aire acondicionado hacía ruido.",
        ]),
        ("Fabiola Mendez", "fabiola.mendez@hotel.bo", "portal123", "portal", [
            "Las vistas desde la terraza son preciosas y la cama comodísima. Muy recomendable.",
            "El hotel está bien, aunque el desayuno era normalito y algo caro para lo que ofrecen.",
        ]),
        ("Saturnino Mamani", "saturnino.mamani@hotel.bo", "portal123", "portal", [
            "Habitación sucia, el baño olía mal y en recepción nos atendieron de mala gana. No volvería.",
            "Personal amable y servicial, buena relación calidad precio.",
        ]),
    ]
    for nombre, correo, contrasena, rol, resenas in usuarios:
        if sesion.query(Usuario).filter_by(correo=correo).first():
            continue
        usuario = Usuario(nombre=nombre, correo=correo, contrasena_hash=hashear(contrasena), rol=rol)
        for texto in resenas:
            resultado = clasificar(texto) or {}
            usuario.resenas.append(ResenaHuesped(texto=texto, sentimiento=resultado.get("sentimiento"),
                                                 confianza=resultado.get("confianza")))
        sesion.add(usuario)
    for datos in HABITACIONES:
        existente = sesion.query(Habitacion).filter_by(slug=datos["slug"]).first()
        if not existente:
            sesion.add(Habitacion(**datos))
        else:
            existente.imagenes = datos["imagenes"]   # las fotos pueden cambiar entre versiones
    sesion.flush()

    # Reservas de ejemplo (solo si todavía no hay ninguna), con fechas a partir de hoy.
    if sesion.query(Reserva).count() == 0:
        hoy = date.today()
        ejemplos = [
            ("joaquin.chumacero@hotel.bo", "suite-mirador", 7, 3, 2, "Cama king", True),
            ("fabiola.mendez@hotel.bo", "doble-clasica", 3, 2, 3, "Dos camas dobles", True),
            ("saturnino.mamani@hotel.bo", "doble-clasica", 14, 4, 2, "Cama matrimonial", False),
        ]
        for correo, slug, dentro_de, noches, huespedes, camas, desayuno in ejemplos:
            usuario = sesion.query(Usuario).filter_by(correo=correo).first()
            habitacion = sesion.query(Habitacion).filter_by(slug=slug).one()
            if usuario is None:
                continue
            entrada = hoy + timedelta(days=dentro_de)
            sesion.add(Reserva(usuario=usuario, habitacion=habitacion, entrada=entrada,
                               salida=entrada + timedelta(days=noches), huespedes=huespedes, camas=camas,
                               desayuno=desayuno, noches=noches,
                               total=noches * precio_por_noche(habitacion, huespedes, desayuno)))
    sesion.commit()
