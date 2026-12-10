# Clics hacia tiendas

Los botones de compra del detalle, la tabla comparadora y los enlaces de Mercado
Libre registran un evento por activación normal, con teclado o clic central. Las
tarjetas y los listados actuales enlazan al detalle interno: no generan clics de
salida hasta que se abre una tienda. Para nuevas superficies con enlaces externos
se reutiliza `OutboundLink`, indicando tienda, perfume y contexto de página.

El enlace conserva su `href`, `target` y `rel`; no hay redirección ni espera de la
API. Se usa `sendBeacon` y, si no está disponible o no acepta el envío,
`fetch` con `keepalive`. Respeta Do Not Track. El envío es de mejor esfuerzo:
bloqueadores, falta de conexión o límites de frecuencia pueden perder eventos.

`POST /api/analytics/outbound-click` acepta JSON como `application/json` o
`text/plain;charset=UTF-8` (evita preflight al enviar beacons entre orígenes):

```json
{"store":"silk-online","productId":"silk-123","page":"comparison"}
```

Se aceptan las fuentes del catálogo (`silk-cl`, etc.), sus identificadores de
tienda (`silk-online`, etc.) y `mercadolibre`. Las tiendas se guardan con su fuente
canónica. El ID de perfume admite letras, números, punto, guion y guion bajo,
hasta 255 caracteres. Los contextos son `detail`, `comparison`, `listing`, `card`,
`favorites`, `home` y `recommendations`. El servidor asigna la hora; no guarda URL,
IP, usuario, correo ni otros campos del cliente. Analytics no tenía identificador
anónimo de sesión, por lo que no se crea uno. No existe un helper general de bots
en el repositorio; se conserva el limitador público compartido de analytics
(60 eventos/minuto por IP), además del límite general de la API.

En **Admin → Monitoreo → Clics hacia tiendas**, el selector muestra los últimos
7 o 30 días corridos. Incluye totales, desglose por tienda, desglose por perfume
con enlace al detalle y clics de Mercado Libre separados tanto en el total como
por perfume. Son clics de afiliados, no ventas ni comisiones confirmadas. Las
agregaciones se hacen en Postgres y reutilizan el caché de métricas existente;
cada clic recibido invalida ese caché. Las visitas no incluyen los clics.

## Migración

`backend/scripts/migrations/001-outbound-clicks.sql` crea la tabla
`analytics_outbound_clicks` y su índice por fecha. Es aditiva e idempotente y no
modifica ni borra tablas existentes. No se ejecutó contra producción durante
este cambio. Antes de desplegar puede aplicarse sólo este SQL al destino deseado:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/scripts/migrations/001-outbound-clicks.sql
```

También se integra en `initDatabase`, como los demás cambios del esquema: al
arrancar la nueva versión o ejecutar `cd backend && npm run migrate:postgres`
se aplica de forma automática. Ese comando ejecuta también el resto de la
inicialización existente. En pruebas se conserva el respaldo en memoria y su
persistencia local; los tests de clics aíslan ese respaldo sin tocar una BD.
