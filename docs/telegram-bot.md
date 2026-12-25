# Bot de Telegram — FullFragance

El backend Express de Render recibe los mensajes de `@FullFraganceBot`. Reutiliza
el catálogo, búsqueda y comparador actuales, sin ejecutar scrapers. Los precios
están en CLP. Todos los enlaces de producto llevan al detalle en fullfragance.cl.
El bot responde en chats privados, grupos/supergrupos y canales donde es administrador.
En grupos y canales sólo reacciona a comandos o respuestas a @FullFraganceBot;
ignora conversación general, comandos dirigidos a otro bot y mensajes sin texto.

## Variables (sólo backend)

| Variable | Uso |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Token de BotFather; ya configurado en Render. Sin él, el bot se deshabilita y la app arranca normalmente. |
| `TELEGRAM_WEBHOOK_SECRET` | Secreto ya configurado en Render. Debe tener 1–256 caracteres `A-Z a-z 0-9 _ -`. Autentica ambos endpoints. |
| `BACKEND_PUBLIC_URL` | Origen HTTPS público del backend Render, sin rutas; se usa al registrar el webhook. |
| `TELEGRAM_CHANNEL_ID` | Opcional: usuario del canal, por ejemplo `@fullfragance_ofertas`, o ID numérico. Vacío mantiene el post diario inactivo. |

No copiar valores a Git, logs, capturas, Netlify ni variables `NEXT_PUBLIC_*`.
La conexión `DATABASE_URL` existente se conserva. No hace falta migración manual:
la exclusión diaria usa la tabla `app_metadata` que la aplicación ya crea.

## Pasos exactos después del deploy

1. Desplegar el PR en la rama de producción `Juan-valdebenito` en Render.
2. En las variables de Render, conservar token y secreto existentes y agregar
   `BACKEND_PUBLIC_URL` con el origen público del backend. Mantener
   `TELEGRAM_CHANNEL_ID` vacío hasta preparar el canal.
3. Desde el Shell de Render (en la carpeta `backend`, donde está `package.json`),
   ejecutar una vez `npm run telegram:set-webhook`. Si el plan no tiene Shell,
   ejecutar desde un equipo autorizado con esas tres variables cargadas mediante
   un gestor de secretos o un `.env` local ignorado por Git:

   ```sh
   cd backend
   npm ci
   npm run telegram:set-webhook
   ```

   El script registra `/api/telegram/webhook`, `secret_token`, actualizaciones
   `message` y `channel_post` y los comandos en español y por defecto. Repetir si cambia la URL
   pública o el secreto. **Tras este cambio hay que volver a registrar el webhook**
   para recibir publicaciones del canal. En grupos con privacidad activada, Telegram
   entrega comandos dirigidos al bot y respuestas al bot; se puede usar
   `/buscar@FullFraganceBot Yara`. El bot necesita permiso para enviar mensajes
   y fotos en cada destino. El script nunca muestra el token ni la URL de API que lo contiene.
4. Abrir el bot en Telegram y probar `/start`, `/buscar Yara`, `/precio Yara`,
   `/top`, `/nuevas` y `/tiendas`.
5. Crear/preparar el canal y agregar `@FullFraganceBot` como administrador con
   permiso para publicar mensajes. Configurar `TELEGRAM_CHANNEL_ID` en Render
   y aplicar el redeploy/restart solicitado por Render.
6. En GitHub → Settings → Secrets and variables → Actions, crear los **secrets**
   `BACKEND_PUBLIC_URL` (mismo origen Render) y `TELEGRAM_WEBHOOK_SECRET` (mismo
   secreto). No se necesita el token del bot en GitHub.
7. Habilitar la programación: crear la **variable** de repositorio
   `TELEGRAM_DAILY_ENABLED=true`. Ejecutar manualmente “Ofertas diarias Telegram”
   una vez para comprobar permisos del canal. La ejecución manual publica ese día;
   el próximo disparo del mismo día no vuelve a publicar.

GitHub ejecuta workflows programados desde la **rama predeterminada**. Si todavía
es `main`, cambiar la predeterminada a `Juan-valdebenito`, o incorporar este archivo
de workflow a la rama predeterminada antes de habilitarlo. No sustituir el código
de producción por el `main` antiguo. GitHub puede retrasar las ejecuciones; las
10:00 son la hora objetivo, no una garantía de entrega al minuto.

## Post diario y horario chileno

`POST /api/telegram/daily` requiere el header
`X-Telegram-Bot-Api-Secret-Token`. Devuelve `disabled` con un log claro cuando
falta canal o token; `empty` si aún no hay ofertas; `posted` si publicó;
`already_claimed` si ya se reservó ese día. Los errores devuelven 503 con un
mensaje sin datos sensibles. Envía primero «🛒 Ofertas FullFragance — se encontraron
N ofertas hoy 🔥», luego hasta 10 publicaciones individuales numeradas con nombre,
mejor precio/tienda, ahorro en CLP y porcentaje, enlace UTM y llamada al bot.
Cada producto con imagen usa `sendPhoto` con caption menor a 1024 caracteres;
si falta la imagen se publica el mismo contenido como texto. Cada envío tras el
encabezado espera 3500 ms (menos de 20 mensajes por minuto por chat).
Si falla cualquier envío, se detiene la secuencia y conserva la reserva del día:
no se repite automáticamente ni se completa parcialmente al reintentar.

El workflow `.github/workflows/telegram-daily.yml` está inactivo hasta configurar
la variable de habilitación. Programa 13:00 y 14:00 UTC, y usa la zona IANA
`America/Santiago` para ejecutar sólo a las 10 locales, adaptándose al horario
de verano. Incluye timeout y reintentos para despertar Render free.
Como alternativa, un Render Cron Job puede llamar el mismo endpoint a las
10:00 `America/Santiago`; si sólo admite UTC, utilizar ambos horarios con el
mismo filtro de zona que el workflow. Usar un único programador.

La reserva por fecha chilena se hace con `INSERT ... ON CONFLICT DO NOTHING`
en Neon **antes** del envío. Sobrevive reinicios y evita dos publicaciones por
disparos concurrentes. Telegram no ofrece una clave de idempotencia para
`sendMessage` ni `sendPhoto`: tras un timeout no se reenvía automáticamente, porque Telegram
podría haber publicado. Puede perderse un post si el proceso cae tras reservar.
Ante un 503, revisar el canal y el log; sólo si se verifica que no se publicó,
un administrador puede borrar la clave `telegram:daily:AAAA-MM-DD` de
`app_metadata` para permitir un nuevo intento. Nunca liberar la clave sin revisar.

## Comportamiento y límites

- `/buscar nombre` y texto libre: hasta cinco resultados, un mensaje y botón
  por producto, con nombre limpio (marca + perfume + concentración y volumen),
  mejor tienda/precio, ahorro conservador en CLP y porcentaje y cantidad de tiendas.
  Reutiliza los normalizadores de marca, concentración y volumen del catálogo;
  elimina prefijos comerciales y presentación repetida. Primero envía la acción
  `typing` y «🔍 Buscando nombre en todas las tiendas…», luego los resultados.
  Las filas de tiendas muestran emoji, nombre, CLP, stock y enlace «Ver →» al
  detalle de FullFragance con UTM (no a la tienda). Mercado Libre va primero con
  «Ver precio». Se solicita una vista previa grande debajo del texto del detalle,
  que ya ofrece `og:title` y `og:image` cuando hay imagen de producto.
- `/precio nombre`: primera coincidencia de la búsqueda existente; Mercado Libre primero,
  después tiendas con stock de menor a mayor precio y finalmente agotadas.
- `/top`: las primeras diez ofertas de la misma función que utiliza la web,
  incluidos sus filtros de stock, precios atípicos y alternativa sin descuentos.
  Se compara con la segunda tienda más barata con stock (una oferta por tienda)
  o la mediana con 3+ tiendas, la referencia menor. Se descartan pares con una
  relación mayor a 2,5 y se mantiene el filtro por mediana para 3+ tiendas.
  El API mantiene `product`/`deal`, `minPrice`, `maxPrice`, `savings`, `savingsPct`;
  `maxPrice` es ahora la referencia conservadora que se tacha en la web, por lo
  que `savings = maxPrice - minPrice` sigue siendo coherente.
  Cuando no hay comparación válida se indica «Sin ahorro comparable».
- `/nuevas`: mayores bajas porcentuales entre los dos últimos días observados
  de la misma tienda/SKU; el precio actual debe coincidir con la última observación.
  Excluye precios simulados y bajas superiores al 80%. Se muestra el ahorro
  respecto al registro anterior, no a la tienda más cara. No inventa historial;
  cuando faltan bajas comparables muestra `/top` con una nota.
- `/tiendas`: cuenta perfumes únicos por tienda en el catálogo vigente.
- `/start`, `/ayuda`: bienvenida y comandos.

El webhook se monta antes del limitador público por IP y autentica el secreto
en tiempo constante mediante hashes de longitud fija. Las consultas válidas
se reconocen con 200 sin esperar a la base de datos o Telegram. Cada actualización
se procesa con manejo de errores. Límite de diez consultas por chat privado por
minuto y deduplicación de actualizaciones por cinco minutos, ambos en memoria
para el despliegue de una instancia de Render. Las consultas que superan el
límite se descartan con 200. Si se escala a múltiples instancias, compartir ese
límite y deduplicación. El procesamiento del webhook es de mejor esfuerzo:
si Render reinicia después del 200 puede perderse una respuesta; no hay cola durable.

## Pruebas locales sin Telegram real

```sh
cd backend
npm ci
ALLOW_MEMORY_FALLBACK=true npm test
```

Las pruebas unitarias inyectan el cliente Telegram y usan datos de ejemplo;
ninguna llama la API real. Cubren comandos, escape HTML, precios, límite por
chat, secreto, reconocimiento rápido, registro y exclusión diaria concurrente,
reinicios y reintentos ambiguos. Para ejecutar sólo el bot:

```sh
ALLOW_MEMORY_FALLBACK=true node --test test/telegram.test.js
```

Para probar el endpoint local sin enviar mensajes, dejar el token y canal vacíos,
configurar un secreto de prueba local en `backend/.env` y arrancar `npm run dev`.
Con las variables locales cargadas en la terminal:

```sh
curl --request POST http://localhost:3000/api/telegram/webhook \
  --header "X-Telegram-Bot-Api-Secret-Token: $TELEGRAM_WEBHOOK_SECRET" \
  --header 'Content-Type: application/json' --data '{}'
curl --request POST http://localhost:3000/api/telegram/daily \
  --header "X-Telegram-Bot-Api-Secret-Token: $TELEGRAM_WEBHOOK_SECRET"
```

Se espera 200 y `disabled`, respectivamente; sin header se espera 401.
Para un ensayo completo usar un bot/canal de pruebas y un túnel HTTPS con
`BACKEND_PUBLIC_URL` temporal. Registrar ese bot con el script; no redirigir
el webhook del bot de producción al equipo local.

## Ejemplos de texto (datos ilustrativos)

`/buscar Yara`:

```text
🔍 Buscando Yara en todas las tiendas…

🔎 Resultado de tu búsqueda

Lattafa Yara · EDP 100 ml
$24.990 en Alisha Perfumes
Ahorras $5.000 · -17% · 3 tiendas

🛒 Mercado Libre: Ver precio · Ver →
🏪 Alisha Perfumes: $24.990 · Ver →
🏪 Silk Perfumes: $29.990 · Ver →
🏪 Paris: $39.990 · Ver →
[Ver en FullFragance]
[Vista previa grande del producto debajo del texto]
```

`/top` (extracto ilustrativo; se muestran hasta diez):

**🔥 Las mejores ofertas de hoy**

1. **Lattafa Yara · EDP 100 ml**
   $24.990
   Ahorras $5.000 · -17%
   [Ver en FullFragance](https://fullfragance.cl/perfumes/yara-100?utm_source=telegram&utm_medium=bot)

2. **Lattafa Asad · EDP 100 ml**
   $29.990
   Ahorras $6.000 · -17%
   [Ver en FullFragance](https://fullfragance.cl/perfumes/asad-100?utm_source=telegram&utm_medium=bot)

Busca tu perfume con @FullFraganceBot

Cada producto lleva un enlace al detalle en FullFragance con UTM de Telegram.
El post diario envía el encabezado indicado y cada entrada de esta lista como
una publicación individual con foto. Los ejemplos usan precios ilustrativos; el contenido real se genera con el catálogo
vigente. Las pruebas cubren captions, límite de 10, pausas, alternativa sin foto,
canales/grupos, progreso y fallo parcial manteniendo la reserva diaria.
