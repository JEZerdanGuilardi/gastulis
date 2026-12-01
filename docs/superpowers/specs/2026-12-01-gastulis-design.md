# Gastulis — Diseño

Fecha: 2026-12-01 · Estado: borrador para aprobar

## Para qué y por qué

App personal (un solo usuario) para registrar toda la plata: ingresos, egresos, cuentas,
reservas y —sobre todo— la compra/venta de dólares con cálculo de ganancias. Contexto
argentino: conviven pesos y dólares, y varias cotizaciones (oficial, blue, MEP, CCL).
Se usa **en ambos dispositivos**: en el celular en el momento (cargar rápido con el dedo)
y en la compu para mirar con calma (tablas, gráficos). Lo que se carga en uno tiene que
aparecer en el otro sin hacer nada.

**Éxito:** cargar una compra de dólares o un gasto en < 15 segundos desde el celular, y
poder responder en cualquier momento "¿cuánto tengo?, ¿cuánto gané con los dólares?,
¿en qué se me va la plata?, ¿cómo vengo mes a mes?".

## Objetivos

1. Cuentas con moneda propia (ARS / USD; la lista de monedas es extensible) y saldo calculado.
2. Movimientos: ingreso, egreso, transferencia entre cuentas propias, compra de dólares,
   venta de dólares. Con categoría, cuenta, fecha, nota.
3. Dólares: compra (cantidad, precio, dónde, tipo de dólar, comisión) y venta (cantidad,
   precio, dónde). Ganancia/pérdida por venta y total, contra **precio promedio ponderado
   de compra (PPP)**. Tenencia actual, PPP actual, valuación a cotización de hoy y
   ganancia no realizada.
4. Cotizaciones en vivo (oficial, blue, MEP, CCL, tarjeta) e histórico, desde fuentes
   públicas gratuitas.
5. Reservas: plata apartada con meta opcional y barra de avance; se separa de lo "disponible".
6. Gastos/ingresos recurrentes (mensuales) con aviso para confirmarlos.
7. Presupuesto mensual por categoría con aviso al pasarse.
8. Panel: patrimonio total en ARS y USD, disponible vs reservas vs dólares, evolución
   mensual del patrimonio, gastos por categoría, ingresos vs egresos.
9. Buscador y filtros de movimientos; exportar a CSV/Excel.
10. Sincronización automática entre celular y compu; instalable en el celular.

## No-objetivos (por ahora)

- Cripto (USDT, BTC, etc.) — explícitamente fuera por ahora.
- Compartir la app / multiusuario — es solo para el dueño.
- Modo sin conexión (cargar sin internet y sincronizar después).
- Conexión automática con bancos o Mercado Pago.

## Anti-objetivos (sería un fracaso aunque "funcione")

- Que cargar algo en el celular sea lento o requiera muchos toques.
- Que los números no cierren (saldos o ganancias que no coinciden con la realidad).
- Que otra persona pueda ver o crear datos (registro abierto, tablas sin protección).
- Perder datos.

## Restricciones

- Gratis o casi: plan gratuito de Supabase y de un hosting estático.
- Supabase ya está conectado a Claude Code; crear el proyecto requiere aprobación del dueño.
- Todo en español (Argentina): formato `$ 1.234.567,89`, `US$ 1.234,00`, fechas dd/mm/aaaa.

## Enfoques considerados

| Enfoque | A favor | En contra |
|---|---|---|
| **A) PWA + Supabase** ✅ elegido | Sincroniza sola, instalable, login, gratis | Necesita internet para guardar; hay que crear la base |
| B) Solo local + backup en archivo | Cero cuentas | Celular y compu no se hablan: exportar/importar a mano |
| C) Web + Google Sheets de fondo | Datos en una planilla editable | Lenta, frágil si se toca la planilla, cálculos pobres |

Elegido **A** por el dueño: es el único que cumple "uso en ambos" sin pasos manuales.

## Decisiones del dueño

- Enfoque A (PWA + Supabase).
- Uso en celular y compu.
- Sin cripto por ahora; sin compartir, solo él/ella.
- Alcance de funciones: el listado de Objetivos (fue propuesto y aceptado sin cambios salvo cripto).

## Decisiones mías (corregibles)

- **Stack:** Vite + React + TypeScript, Tailwind CSS, Recharts para gráficos,
  `@supabase/supabase-js`, `vite-plugin-pwa`. Hosting estático (Netlify o Vercel, gratis).
- **Login:** email + contraseña de Supabase Auth. Se crea un único usuario y se
  **desactiva el registro público**. Todas las tablas con RLS `user_id = auth.uid()`.
- **Reservas = cuentas marcadas como reserva** (`is_reserve`), con meta opcional
  (monto + fecha). Apartar plata = transferencia a esa cuenta. "Disponible" = suma de
  cuentas no-reserva. Simple y los saldos siempre cierran.
- **Compra de dólares = un movimiento** que resta ARS de una cuenta en pesos y suma USD
  a una cuenta en dólares, guardando precio, lugar, tipo de dólar y comisión. La venta es
  lo inverso. Comisión: en pesos, se suma al costo (compra) o resta del ingreso (venta).
- **Ganancia por PPP:** se recalcula en el cliente recorriendo las operaciones en USD en
  orden cronológico. Ganancia de una venta = (precio venta − PPP al momento) × cantidad − comisión.
  Ingresos que entran directo en USD (ej. cobro en dólares) suman a la tenencia con costo
  = cotización indicada en el movimiento (por defecto, MEP del día). Gastos pagados en USD
  reducen tenencia sin cambiar el PPP.
- **Cotizaciones:** DolarApi (`dolarapi.com/v1/dolares`) para hoy; ArgentinaDatos
  (`api.argentinadatos.com/v1/cotizaciones/dolares/{casa}`) para histórico. Si fallan,
  se muestra la última conocida (cacheada) y se puede cargar a mano.
- **Valuación del patrimonio en USD/ARS:** con dólar **MEP** por defecto, configurable
  (blue/oficial) en Ajustes.
- **Recurrentes:** no hay servidor que corra tareas; al abrir la app se listan los
  recurrentes vencidos para confirmar con un toque (y editar monto si cambió).
- **Navegación:** barra inferior en celular (Inicio · Movimientos · Dólares · Más) con
  botón grande "+ Cargar"; barra lateral en compu.
- **Categorías iniciales** precargadas (Comida, Súper, Alquiler, Servicios, Transporte,
  Salud, Salidas, Ropa, Educación, Regalos, Otros / Sueldo, Ventas, Changas, Intereses,
  Otros ingresos), editables, con ícono y color.
- **Borrar** un movimiento pide confirmación; se puede editar cualquier movimiento y todo
  se recalcula.

## Modelo de datos (Supabase / Postgres)

- `accounts`: id, user_id, name, currency (`ARS`|`USD`|…), kind (`cash`|`bank`|`wallet`|`other`),
  is_reserve, goal_amount, goal_date, initial_balance, archived, color, icon, created_at.
- `categories`: id, user_id, name, type (`income`|`expense`), icon, color, archived.
- `transactions`: id, user_id, date, type (`income`|`expense`|`transfer`|`fx_buy`|`fx_sell`),
  account_id, amount (siempre positivo, en la moneda de la cuenta), to_account_id,
  to_amount, rate (ARS por USD), fx_kind (`oficial`|`blue`|`mep`|`ccl`|`tarjeta`|`otro`),
  place (texto libre: "Cueva Florida", "Banco Galicia"…), fee, category_id, note,
  recurring_id, created_at.
- `recurring`: id, user_id, type, account_id, category_id, amount, day_of_month, note,
  active, last_generated.
- `budgets`: id, user_id, category_id, monthly_amount (ARS).
- `settings`: user_id, valuation_rate (`mep`|`blue`|`oficial`), etc.

Saldos, tenencia USD, PPP y ganancias se **calculan** desde `transactions` (no se guardan),
para que nunca queden desincronizados.

## Pantallas

1. **Inicio:** patrimonio total (ARS y USD), cotizaciones del día, tarjetas
   Disponible / Reservas / Dólares, gráfico de evolución, recurrentes pendientes,
   alertas de presupuesto, últimos movimientos.
2. **Movimientos:** lista agrupada por día, buscador, filtros (tipo, cuenta, categoría,
   rango de fechas), totales del filtro, exportar CSV.
3. **Cargar (+):** formulario rápido con pestañas Gasto / Ingreso / Transferencia /
   Comprar USD / Vender USD; recuerda la última cuenta usada; teclado numérico.
4. **Dólares:** tenencia, PPP, valuación hoy, ganancia no realizada, ganancia realizada
   total; historial de compras/ventas con ganancia por venta; gráfico del dólar elegido vs
   tus precios de compra; resumen por lugar (dónde compré/vendí y a qué promedio).
5. **Reservas:** cuentas-reserva con meta y barra de avance; apartar / retirar.
6. **Informes:** gastos por categoría (mes / rango), ingresos vs egresos por mes,
   evolución del patrimonio, presupuesto vs real.
7. **Más / Ajustes:** cuentas, categorías, presupuestos, recurrentes, cotización de
   valuación, exportar todo, cerrar sesión.

## Pruebas

- Lógica pura (saldos, PPP, ganancia por venta, presupuesto, recurrentes) en módulos
  aislados con tests unitarios (Vitest), escritos antes del código.
- Verificación manual en el navegador (vista celular y escritorio) antes de dar por terminado.

## Queda a criterio del constructor

Estilo visual (oscuro/claro, paleta), íconos, detalles de animaciones, estructura de
carpetas, cómo cachear cotizaciones, formato exacto del CSV.

## Pasos que necesitan al dueño

1. Aprobar la creación del proyecto en Supabase (y confirmar que es gratis).
2. Elegir email/contraseña del único usuario (los escribe él/ella, no Claude).
3. Crear/entrar a la cuenta del hosting para publicar (Netlify o Vercel).

## Cambios pedidos durante la implementación (2026-12-01)

- **Primero una versión local para probar:** los datos se guardan en el navegador (detrás de la
  interfaz `Repo`), con respaldo JSON. Supabase y la publicación quedan para la fase 2.
- **Visualmente llamativa:** tarjeta de patrimonio dorada con monedas y lluvia de billetes cuando
  vas bien; destello rojo y flechas cayendo cuando perdés. Celebración al guardar (venta con
  ganancia → "¡Ganaste $X!" con lluvia de plata; venta con pérdida o mes en rojo → animación
  roja). Números que cuentan hasta el valor. Niveles de patrimonio en USD (Arrancando →
  Magnate). Respeta "reducir movimiento" del sistema.

## Fase 2 (decidida 2026-12-01): compu completa + celular simple, sin nube

El dueño descartó Supabase: el detalle vive en la compu; el celular es para anotar rápido y
consultar. Se pasan datos con **código QR** (la compu tiene cámara).

- **Modo de dispositivo** (por navegador, cambiable): "Compu" = app completa; "Celular" = pantalla
  simple. Se elige solo la primera vez según el ancho de pantalla.
- **Celular → compu:** lo que se anota en el celular queda como *pendiente*. "Pasar a la compu"
  muestra un QR (varios seguidos si no entra en uno, ~20 movimientos c/u). La compu lo escanea con
  "Recibir del celular" y crea los movimientos. Cada uno tiene id propio: escanear dos veces no
  duplica. En el celular, "Listo, ya lo pasé" vacía los pendientes. Alternativa sin cámara: el
  mismo contenido como código de texto para compartir por WhatsApp y pegar en la compu.
- **Compu → celular:** la compu muestra un QR con un *resumen* (patrimonio, disponible, reservas,
  dólares y precio promedio, rulitos abiertos) y el *catálogo* (cuentas, categorías, operaciones
  abiertas) para que el celular cargue con los mismos nombres. Si el celular no tiene catálogo o
  un nombre no existe en la compu, al recibir se usa la primera cuenta de esa moneda / "Otros gastos".
- **Publicación:** para abrirla en el celular (y que la cámara funcione) la app se publica en un
  hosting estático gratuito. Solo se sube el programa; los datos quedan en cada dispositivo.

Decisiones mías: formato del QR = JSON compacto → deflate → base64, con prefijo `G1` y partes
`n/total` + id de lote; librerías `qrcode` (generar) y `jsqr` (leer, funciona en Chrome de
Windows donde no hay BarcodeDetector).
