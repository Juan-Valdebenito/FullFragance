# Favoritos sin cuenta

Base: `origin/Juan-valdebenito`. Se reutilizan los favoritos de cuenta existentes (`GET /users/me/favorites`, `POST /users/me/favorites/:productId`), el almacenamiento local parcial y la página `/favoritos`. El código existente de “Avísame si baja” se conserva, pero sus controles, la franja personal de bajas y el texto que promete avisos quedan ocultos mientras las cuentas públicas están cerradas. `NEXT_PUBLIC_ACCOUNTS_ENABLED=true` vuelve a habilitarlos; el corazón local no depende del flag.

## Cambios

- Seguimiento de precios detrás del flag existente de cuentas públicas, sin borrar la función; no deja contenedores de campana vacíos en tarjetas ni espacios reservados en la caja de compra.
- Corazón accesible con estado presionado en CatalogCard, ProductCard y detalle; contador en el encabezado.
- Almacenamiento por ID con snapshot estable para SSR/hidratación, validación del JSON, deduplicación, soporte de aliases y respaldo en memoria si localStorage falla. Sin almacenamiento, los cambios duran esta visita.
- Suscripción a cambios de la misma pestaña y a eventos `storage`, incluido `clear()`.
- `/favoritos` reutiliza CatalogCard v2, incluye estado vacío con acceso al catálogo y descarta productos retirados solo después de una consulta exitosa. No borra datos ante errores de red.
- La API de frontend consulta el endpoint existente por lotes secuenciales de hasta 200 IDs; no consulta un producto por petición. Todos los enlaces nuevos conservan `prefetch={false}`; no hay reintentos automáticos.
- Al autenticar, combina los favoritos locales con la cuenta sin quitar los ya guardados, contempla aliases y conserva lo pendiente ante errores. Los proveedores de sesión simultáneos comparten una sola operación. Usa los endpoints existentes; no agrega backend.

## Validación

- `npm --prefix frontend test`: 55/55, incluidas regresiones de visibilidad con cuentas cerradas/abiertas y corazones presentes en tarjeta v2, tarjeta clásica y detalle con/sin stock.
- `npm --prefix backend test`: 268/268.
- `npm --prefix frontend run build`: correcto, incluido TypeScript.
- `npm --prefix frontend run lint`: únicamente el error preexistente autorizado `MonitoringSection.tsx:41`, `react-hooks/set-state-in-effect`.
- `git diff --check`: correcto.
- Navegador Orca, frontend local en puerto 3011 con proxy de desarrollo a datos públicos de la API: guardar desde tarjeta, mantenerlo al navegar al detalle y favoritos, persistir al cargar otra página y actualizar contador/lista desde otra pestaña sin recargar.
- Se añadió un ID inexistente desde otra pestaña: la lista lo omitió y el almacenamiento volvió a contener únicamente el ID vigente.
- Sin desbordamiento horizontal en escritorio de 1440 px y móvil de 390 px. Mercado Libre permanece primero en el detalle y pasan las pruebas existentes de ofertas. No se agregan etiquetas de afiliados.
- Ajuste solicitado por el propietario: con cuentas cerradas, cero controles de seguimiento en catálogo, detalle y favoritos; se comprobó quitar un favorito con teclado desde la colección y volver a guardarlo desde el detalle. Se renovaron las seis capturas de estas superficies sin campanas; los dos estados vacíos siguen vigentes.
- La fusión de cuenta se verificó con pruebas unitarias de duplicados, aliases, proveedores simultáneos y fallos parciales; no se inició sesión con una cuenta de producción.

## Capturas

Capturas reales del navegador local con el catálogo público; incluyen la decoración navideña existente. Escritorio: viewport de 1440 × 1000; móvil: 390 × 844–846. Algunas capturas desplazan el contenido para mostrar los controles completos; favoritos móvil captura la página completa.

| Vista | Escritorio | Móvil |
| --- | --- | --- |
| Tarjeta con corazón | [Ver](screenshots/favorites/catalog-desktop.png) | [Ver](screenshots/favorites/catalog-mobile.png) |
| Detalle | [Ver](screenshots/favorites/detail-desktop.png) | [Ver](screenshots/favorites/detail-mobile.png) |
| Mis favoritos | [Ver](screenshots/favorites/favorites-desktop.png) | [Ver](screenshots/favorites/favorites-mobile.png) |
| Estado vacío | [Ver](screenshots/favorites/empty-desktop.png) | [Ver](screenshots/favorites/empty-mobile.png) |

No se agregaron secretos ni archivos de entorno. No se cambió configuración ni datos de producción.
