# Seguridad del acceso administrativo

Validado el 11 de diciembre de 2026. Rama: `security/admin-login-mfa`, creada desde `origin/Juan-valdebenito` (`cdcb90dff717e6553b742f0cb9a5fa85df1cf3e8`). No se hizo push, no se abrió un PR y no se modificaron servicios desplegados.

## Commits

- Implementación y pruebas: `32fb904761771d27c186ce8796ca68dbf39a2f6c` — `feat(auth): proteger acceso admin con TOTP`.
- Este informe se agrega en un commit documental posterior; su SHA se entrega en el resumen al coordinador y puede consultarse con `git log -1 --format=%H -- docs/seguridad-login-admin.md`.

## Comportamiento implementado

- Los fallos de contraseña se guardan por correo normalizado, independiente de IP, en `app_metadata`, con clave `login-security:<sha256 del correo>`. No se agregan tablas, Redis ni servicios externos de almacenamiento.
- Fallos consecutivos 1–4: respuesta 401. Fallo 5: espera de 60 segundos; siguiente fallo una vez vencida esa espera: 300 segundos; siguientes: 900 segundos como máximo. Durante una espera se responde 429 con mensaje en español y `Retry-After`. Los intentos bloqueados no incrementan el contador ni mueven su vencimiento. Un acceso válido reinicia el contador correspondiente y treinta minutos sin un fallo efectivo reinician la escalada antes del siguiente fallo. No existe un estado de bloqueo permanente.
- Correos inexistentes atraviesan el mismo contador, mensajes y desafío, y realizan una comparación bcrypt de coste 12 con un hash ficticio. No se consulta primero la existencia de la cuenta para decidir la respuesta pública.
- Los limitadores IP existentes siguen activos: 20 solicitudes por IP y 5 por IP/correo en quince minutos para contraseña. TOTP comparte el límite IP y agrega 5 intentos por IP/correo extraído del token pendiente firmado. Por ello, desde la misma IP puede seguir aplicando una espera de quince minutos aunque la espera persistente de cuenta sea menor.
- Desde el tercer fallo, la API indica `captchaRequired: true` si Turnstile está configurado. El widget usa la acción `admin-login` en el acceso administrativo y `login` en el formulario público; el servidor acepta ambas acciones y consulta Siteverify para comprobar éxito y hostname permitido en `FRONTEND_ORIGINS`. Antes de exigir el desafío se aplica la caducidad del contador: tras más de treinta minutos sin un fallo efectivo, el acceso deja de requerir CAPTCHA. Un error de red o validación no autoriza el acceso. Cada token se renueva tras el intento. La CSP permite los scripts y marcos de Cloudflare.
- Contraseña correcta de administrador devuelve un token pendiente de cinco minutos, sin sesión. También se exige TOTP a administradores que accedan por Google. Los usuarios normales siguen recibiendo su sesión sin segundo factor.
- `POST /api/auth/totp` comprueba el código de seis dígitos o un código de recuperación y emite la sesión administrativa con `mfa: true`. Los tokens pendientes tienen audiencia y propósito distintos y no pueden usarse como sesiones. Las sesiones administrativas anteriores sin MFA se rechazan. Cambiar la contraseña desde una sesión administrativa conserva el indicador MFA y revoca la versión anterior de sesión.
- Los secretos TOTP se cifran con AES-256-GCM, IV aleatorio y el correo como datos autenticados. Durante la inscripción, el secreto provisional viaja cifrado dentro del token pendiente y no se guarda como factor activo hasta confirmar un código. El QR se genera localmente, sin enviar la clave a un proveedor de imágenes.
- La confirmación inicial entrega ocho códigos de recuperación aleatorios de 64 bits, mostrados una sola vez. Solo se guardan sus hashes SHA-256. Los bloqueos de fila transaccionales protegen los contadores y el consumo único de recuperación entre procesos. Se rechaza reutilizar un paso TOTP ya aceptado. Completar un segundo factor consume todos los desafíos pendientes anteriores; iniciar otro acceso por contraseña no cancela un desafío existente.
- Contraseña y segundo factor tienen contadores independientes con la misma escalada. Una contraseña correcta no borra los fallos TOTP ni permite eludir su espera. Si el token pendiente vence durante una espera, hay que volver al inicio de sesión después del plazo.
- Se conservan los últimos 500 fallos en `app_metadata`, con fecha, correo, `req.ip` y motivo, sin contraseñas, códigos ni tokens. `GET /api/auth/failed-attempts` exige sesión administrativa con MFA. El panel `/admin/monitoreo` permite consultar y actualizar esta lista.
- Ya existían `robots: { index: false, follow: false }` en `frontend/src/app/admin/layout.tsx` y `Disallow: /admin` en `frontend/src/app/robots.ts`. Se verificaron y se conservaron.

## Variables y despliegue

| Variable | Lugar | Valor / configuración |
| --- | --- | --- |
| `TOTP_ENCRYPTION_KEY` | Render, backend | Obligatoria en producción: exactamente 64 caracteres hexadecimales, correspondientes a 32 bytes aleatorios. |
| `TURNSTILE_SECRET_KEY` | Render, backend | Secreto del widget de Cloudflare. Opcional. Nunca usar una variable `NEXT_PUBLIC_` para este secreto. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Vercel, frontend | Clave pública del mismo widget. Opcional; requiere un nuevo build para quedar incorporada al frontend. |

1. Generar la clave de cifrado fuera del repositorio:

   ```sh
   openssl rand -hex 32
   ```

2. **El backend se niega a arrancar en producción hasta configurar `TOTP_ENCRYPTION_KEY` en Render.** Abrir el servicio backend → Environment y guardar la salida de `openssl rand -hex 32` como valor de esa variable antes de desplegar este código. Conservar esa misma clave entre reinicios y despliegues: sustituirla sin recifrar los datos impediría descifrar los factores ya inscritos. Producción también rechaza una clave mal formada. En desarrollo sin clave explícita se usa una clave derivada del secreto JWT de desarrollo; esa alternativa no está permitida en producción.
3. En Cloudflare: crear un widget Turnstile y permitir los hostnames del frontend. En Render guardar `TURNSTILE_SECRET_KEY`. En Vercel → proyecto frontend → Settings → Environment Variables guardar `NEXT_PUBLIC_TURNSTILE_SITE_KEY` para los entornos que correspondan y volver a desplegar. Configurar ambas claves juntas o dejar ambas vacías. No usar las claves de prueba de Cloudflare en producción.
4. Mantener `FRONTEND_ORIGINS` con los orígenes exactos de Vercel/dominio propio que se usarán: la validación de Turnstile compara el hostname devuelto contra esta lista. Mantener `TRUST_PROXY=true` detrás de Render, según la configuración ya existente. La IP registrada es la que Express obtiene mediante esa política; con el proxy de sesiones de Vercel puede corresponder al proxy. El contador persistente por cuenta no depende de esa IP.
5. Sin secreto Turnstile, el backend omite la validación y emite una advertencia una vez por proceso. Sin clave pública, el frontend no monta el widget y emite una advertencia una vez al cargar su módulo en el navegador. La ausencia de Turnstile no detiene la aplicación.

Los ejemplos están en `backend/.env.example`, `backend/.env.production.example` y `frontend/.env.example`. No se agregaron secretos ni claves reales al repositorio.

## Primer acceso de un administrador

1. Abrir `/admin/login` e ingresar las credenciales de la cuenta administrativa existente, o usar Google si esa cuenta ya usa Google verificado. Este cambio no crea cuentas ni concede roles administrativos.
2. Si se solicita, completar Turnstile.
3. Escanear el QR con una aplicación autenticadora compatible con TOTP, o ingresar la clave manual mostrada como cuenta FullFragance. El desafío vence a los cinco minutos; si vence, volver a iniciar sesión.
4. Ingresar el código actual de seis dígitos. Solo al confirmarlo se guarda el factor cifrado y se crea la cookie de sesión HttpOnly.
5. Copiar los ocho códigos de recuperación a un lugar seguro y pulsar «Ya guardé mis códigos». No se pueden volver a consultar desde el servidor.
6. En accesos posteriores, ingresar el código del autenticador o uno de recuperación en el mismo campo. Cada código de recuperación funciona una sola vez y sigue requiriendo previamente la contraseña o Google. Si se pierden tanto el autenticador como todos los códigos, se requiere intervención del operador tras verificar la identidad; no se agregó un acceso alternativo que omita MFA.

## Archivos cambiados

Backend:

```text
backend/.env.example
backend/.env.production.example
backend/package.json
backend/package-lock.json
backend/src/app.js
backend/src/config/env.js
backend/src/controllers/authController.js
backend/src/controllers/userController.js
backend/src/data/pgDatabase.js
backend/src/middleware/authMiddleware.js
backend/src/models/loginSecurityRepository.js
backend/src/routes/authRoutes.js
backend/src/services/loginSecurity.js
backend/src/utils/jwt.js
backend/test/adminLoginSecurity.test.js
backend/test/affiliates.test.js
backend/test/dupes.test.js
```

Frontend e informe:

```text
frontend/.env.example
frontend/next.config.ts
frontend/src/app/session-api/[...path]/route.ts
frontend/src/features/admin/components/AdminLogin.tsx
frontend/src/features/admin/components/MonitoringSection.tsx
frontend/src/features/auth/components/TurnstileChallenge.tsx
frontend/src/features/admin/components/admin.module.css
frontend/src/features/auth/components/GoogleAuthButton.tsx
frontend/src/features/auth/components/AuthPanel.tsx
frontend/src/shared/api/client.ts
frontend/test/session-security.test.cjs
frontend/test/public-login-captcha.test.cjs
docs/seguridad-login-admin.md
```

Las pruebas existentes de afiliados y dupes solo ajustan sus sesiones administrativas simuladas para incluir el segundo factor exigido.

## Pruebas y salida

Suite completa del backend (`cd backend && npm test`):

```text
ℹ tests 259
ℹ suites 0
ℹ pass 259
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 12564.757575
```

Incluye 15 pruebas nuevas de seguridad: correo normalizado entre IPs, persistencia al recargar el repositorio, esperas fijas y escalada, reinicio por éxito/inactividad, misma respuesta y coste bcrypt para desconocidos, Turnstile omitido/configurado/fallo cerrado, caducidad del requisito CAPTCHA antes de verificar el token y acceso público con acción `login`, token pendiente, inscripción y cifrado, código TOTP incorrecto, anti-replay, recuperación y consumo concurrente, expiración/revocación, Google administrativo/cliente, rechazo de sesiones administrativas sin MFA, retención de registros y configuración obligatoria de producción. Las dos regresiones de caducidad y acción pública fallaron antes del parche y pasan después.

Suite del frontend (`cd frontend && npm test`):

```text
ℹ tests 33
ℹ suites 0
ℹ pass 33
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

Incluye pruebas del proxy que verifican que el token pendiente no cree una sesión, que TOTP configure la cookie HttpOnly sin exponer el JWT en JSON, y que `Retry-After`/`captchaRequired` lleguen al navegador. Una prueba del formulario público ejecuta el rechazo con CAPTCHA requerido, muestra el widget con acción `login`, recibe su token, lo envía al reintentar y comprueba la redirección al dashboard.

Build del frontend (`cd frontend && npm run build`), Next.js 16.4.5:

```text
Creating an optimized production build ...
✓ Compiled successfully in 239ms
Running TypeScript ...
Finished TypeScript in 3.8s ...
Collecting page data using 11 workers ...
✓ Generating static pages using 11 workers (54/54) in 775ms
Finalizing page optimization ...
```

Comprobaciones adicionales:

- `git diff --check`: sin errores.
- Instalación de las dependencias `otplib@13.6.0` y `qrcode@1.5.4`: auditoría npm del backend con 0 vulnerabilidades.
- PostgreSQL local aislado, sin conectarse a producción: cuatro procesos independientes actualizaron 40 veces la misma cuenta, sin perder actualizaciones. Después de reiniciar PostgreSQL se leyó nuevamente el contador persistente de cinco fallos. El servidor de prueba fue detenido al terminar.
- Navegador integrado de Orca con backend y PostgreSQL locales: contraseña → QR/clave manual → código real calculado con otplib → ocho códigos de recuperación → acceso al panel; luego un intento incorrecto apareció en la tabla de Monitoreo con fecha, correo, IP y motivo. Se revisó visualmente la pantalla de inscripción. La prueba local usó un build sin `NEXT_PUBLIC_API_URL`; las llamadas públicas de temporada generaron advertencias CSP por el valor localhost de desarrollo, mientras el flujo autenticado mediante `API_INTERNAL_URL` se completó correctamente.

## Pendiente fuera de este cambio

No se configuraron variables en Render/Vercel ni se probó el widget real con una cuenta Cloudflare o un acceso Google real: no se recibieron credenciales para esos proveedores. Siteverify y las identidades Google se verificaron con respuestas controladas en pruebas, incluyendo rechazo de hostname/acción incorrectos y fallos de red. El coordinador debe revisar los commits, configurar los entornos y efectuar el despliegue y su comprobación con las claves reales.
