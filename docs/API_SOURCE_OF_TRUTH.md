# API_SOURCE_OF_TRUTH

Fuente de verdad del backend para el backoffice. Fecha de lectura: 2026-10-05; actualizada el 2026-10-06 a `ff10406`, el 2026-10-17 a `7af0f1d` (v1.7.0), el 2026-11-08 a `3af8641` (API 1.10, en `main`) y el mismo día a `a57d27c` (API 1.11, en `main`) y a `e8985fa` (API 1.12, en `main`); el 2026-12-12 a `86d8323` y `ca55bcb` (rama `claude/project-thread-ayziio`, PR #158) y, al fusionarse, a `2f74813` (API 1.13, en `main`).

## Fuentes localizadas

| Prioridad | Fuente                                | Ubicación                                                                                        | Versión fijada                |
| --------- | ------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------- |
| 1         | Documentación oficial de la API       | `docs/API_SPEC.md` del repo `Ferchoner/base-shop` (estado: aprobado, ADR-0071)                   | commit `2f74813` (2026-12-12) |
| 2         | OpenAPI 3.0 generado desde NestJS     | `docs/openapi/v1.json` del mismo repo (175 operaciones, 240 esquemas)                            | commit `2f74813`              |
| —         | Contexto complementario (no contrato) | `docs/BUSINESS_RULES.md`, `REQUIREMENTS.md`, `SECURITY.md`, `DECISIONS.md` (ADRs) del mismo repo | commit `2f74813`              |

La carpeta de contexto "docs" del proyecto solo contiene los prompts de gobierno (00–08); no contiene documentación de API. La documentación se encontró en el repositorio del backend.

Relación entre fuentes: `API_SPEC.md` declara que el OpenAPI versionado debe coincidir con la especificación y que una prueba de contrato lo verifica en cada CI (ADR-0155). No se detectaron contradicciones (DOCUMENTATION CONFLICT) entre ambas en lo revisado. La única diferencia es esperada: `POST /v1/admin/payments/{paymentId}/refunds/retry` figura en la especificación como **pendiente (T-192)** y no existe en el OpenAPI → se trata como NO DISPONIBLE.

## Cambios desde `e8985fa` (2026-12-12)

Copia de `openapi/v1.json` tomada de `main` de base-shop en `2f74813` (2026-12-12), con el PR #158 fusionado; es la misma que la de su rama en `ca55bcb`. Se vuelve a fijar al tag `v1.13.0` cuando se publique. Sin operaciones eliminadas ni campos quitados.

- **1.13 (ADR-0174), cobrar al entregar:** `POST /v1/admin/work-orders/{workOrderId}/sales/payment` (`work-orders.manage` y `payments.manage`, esquema `PayWorkOrderSalesDto`: `reference`, `method`, `note`, `version`), que cobra todas las ventas pendientes de la orden de trabajo o ninguna; `heldAt` en `AdminOrder` y en su resumen, con `paymentDueAt` en `null` mientras la venta está apartada por una orden de trabajo abierta.
- **1.13 (ADR-0174), abonos:** `POST /v1/admin/orders/{orderId}/partial-payments` (`payments.manage`, `Idempotency-Key`, esquema `PartialPaymentDto`: `amount` en centavos, `reference`, `method`, `note`), solo para ventas `IN_STORE` en `PENDING_PAYMENT`, hasta el saldo; `payment.collections` (`amount`, `method`, `reference`, `collectedAt`) en `AdminOrder`; `amount` en los intentos de pago; `paidAmount` en las ventas de la orden de trabajo, que ahora cuentan lo abonado en `paidTotal` y el saldo en `unpaidTotal`; `refundDeposits` en `CancelOrderDto`, obligatorio si la venta tiene abonos y solo con `payments.manage`.

## Cambios desde `a57d27c` (2026-11-08)

Copia de `openapi/v1.json` tomada de `main` de base-shop en `e8985fa` (2026-11-08), con los PR #151 (paso 0 y T-165) y #152 (T-166) fusionados; es la misma que la de la rama de T-166 en `4fdf545`. Se vuelve a fijar al tag `v1.12.0` cuando se publique. Sin operaciones eliminadas ni campos quitados.

- **1.12 (ADR-0173), ubicaciones:** `location` en las existencias, filtros `location` (exacta o con `*` al final, por prefijo) y `hasLocation`, y `PUT /v1/admin/inventory/locations`, que la pone o la quita aunque la variante no tenga unidades; permiso `inventory.count` (Vendedor y Administrador).
- **1.12 (ADR-0173), hojas de conteo:** `GET`/`POST /v1/admin/inventory/counts`, `GET …/counts/{countId}`, `PUT …/{countId}/lines/{variantId}` (capturar, `inventory.count`, sin `version`), `POST …/lines/{variantId}/recount`, `POST …/{countId}/apply` (con `Idempotency-Key`) y `POST …/{countId}/cancel`; problema `variant-in-open-count` (409, con `lines`); `countId` en los movimientos. Sin `inventory.write`, la hoja llega a ciegas (`blind`, sin `expected` ni `difference`).
- **1.12 (ADR-0173), clase de conteo:** `countClass` (`A`, `B`, `C` o `null`) en los productos, filtros `countClass` y `hasCountClass`, columna `countClass` en la carga de productos y `PUT /v1/admin/catalog/count-classes` (hasta 500, todo o nada); `GET /v1/admin/orders/count-class-suggestions` (`orders.read`) con la clase sugerida por las ventas de 90 días.

## Cambios desde `3af8641` (2026-11-08)

Copia de `openapi/v1.json` tomada de `main` de base-shop en `a57d27c` (2026-11-08), con los PR #147 (T-163) y #148 (T-164) fusionados; se vuelve a fijar al tag `v1.11.0` cuando se publique. Sin operaciones eliminadas ni campos quitados.

- **1.11 (ADR-0172):** `GET`/`POST /v1/admin/inventory/transfers`, `GET …/transfers/{transferId}`, `POST …/{transferId}/cancel` y `POST …/{transferId}/close`; tipo de movimiento `TRANSFER` y `transferId` en los movimientos; permiso `inventory.transfer` (Vendedor y Administrador). El ajuste `WAREHOUSE_TRANSFER` sigue en el contrato, pero el backoffice ya no lo envía.

## Cambios desde `7af0f1d` (2026-11-07)

Copia de `openapi/v1.json` tomada de `main` de base-shop en `3af8641` (2026-11-08), con los PR #142 (T-182) y #143 (T-183) fusionados; se vuelve a fijar al tag `v1.10.0` cuando se publique. Sin operaciones eliminadas ni campos quitados.

- **1.8.0 (ADR-0169):** solo variables de los correos; nada cambia para el backoffice.
- **1.9.0 (ADR-0170):** `POST /v1/admin/catalog/products/{productId}/description-draft`; sin pantalla por ahora (GAPS G-30).
- **1.10 (ADR-0171):** `openPrice` en los productos (filtro y campo); `unitPrice` y `note` en las líneas de precio libre de la cotización y la orden del staff, y `note` en sus líneas; `GET /v1/admin/orders/open-price-lines`; corte de caja en `/v1/admin/cash-closings`; permisos `orders.open-price`, `cash-closings.read` y `cash-closings.manage`.

## Cambios desde `ff10406` (2026-10-17)

`7af0f1d` es el tag `v1.7.0` de base-shop. Sin operaciones eliminadas ni campos quitados. Detalle y plan en PLAN_API_1.7.md.

- **1.4.0, ticket y GTIN (ADR-0163):** `gtin` en variantes; `GET /v1/admin/catalog/variants/lookup` (SKU o GTIN exactos, para el lector); `q` de productos busca GTIN; `GET /v1/admin/store-profile`; `AdminOrder.fulfilledFrom`; notas del pago y del reembolso manual.
- **1.5.0, cargas masivas (ADR-0164):** `POST /v1/admin/catalog/product-imports` y `POST /v1/admin/inventory/receipt-imports` (CSV, `dryRun`, todo o nada).
- **1.6.0, servicios y órdenes de trabajo (ADR-0165 a 0167):** `storeOnly` y `STORE_ONLY`; módulo `/v1/admin/work-orders` con nota de servicio, ventas ligadas y conservación de datos; permisos `work-orders.*`; error `sale-not-linkable`.
- **1.7.0, promociones (ADR-0168):** módulo `/v1/admin/promotions`; `promotion` y `discountAmount` en cotizaciones y órdenes; `couponCode`; permisos `promotions.*`; error `coupon-not-applicable`.

## Cambios desde `a46829b` (2026-10-06)

`ff10406` es `main` de base-shop después de la versión 1.2.0, con T-194 (versión 1.3 sin publicar). Detalle y plan en PLAN_API_1.2.md.

- **1.1.0, varios almacenes (ADR-0160):** `Warehouse.priority`; crear y desactivar almacenes; ajustes en almacenes inactivos y motivo `WAREHOUSE_TRANSFER`; reintegro con `warehouseId`; `AdminOrder.shipment.warehouseId` y filtro `warehouseId` en envíos.
- **1.2.0, ventas en la tienda física (ADR-0161):** permiso `orders.place` y rol Vendedor; `POST /v1/admin/orders/quote`, `POST /v1/admin/orders` (con `Idempotency-Key`) y `POST …/{orderId}/hand-over`; `channel`, `fulfillment`, `placedBy` y `warehouseId` en `AdminOrder`; en `IN_STORE`, `shippingAddress` y `estimatedDelivery` son `null`; `method` en la captura manual.
- **1.3 (sin publicar), pago manual desde la API (ADR-0162):** `GET`/`PUT /v1/admin/payment-settings` y permiso `payments.configure`, solo del superadministrador; `superadminOnly` en el catálogo de permisos. Resuelve G-02.
- **Correcciones del OpenAPI (#100):** `CursorMetaDto`, `cursor`/`limit` y `AdjustmentDto.quantity`. Resuelven G-10 y G-11.

## Resumen del contrato relevante para el backoffice

| Tema                     | Contrato                                                                                                                                                                                                                         | Referencia     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Base                     | `/v1`, JSON UTF-8, camelCase, UUID en rutas                                                                                                                                                                                      | API_SPEC §2.1  |
| Autenticación            | `POST /v1/auth/login` → JWT de acceso (15 min) + refresh token opaco (7 días, rotado en cada uso). Acceso en `Authorization: Bearer`; refresh en el cuerpo de `/v1/auth/refresh` y `/v1/auth/logout`. **La API no usa cookies.** | §3.1, ADR-0023 |
| Reutilización de refresh | Presentar un refresh ya rotado revoca toda la sesión. Dos renovaciones simultáneas cuentan como reutilización: el cliente debe renovar de una en una.                                                                            | §9.6           |
| Autorización             | Rutas `/v1/admin/*` exigen cuenta STAFF activa + permiso. Permiso por operación en `x-required-permissions` del OpenAPI. 17 permisos en catálogo.                                                                                | §3.2, §3.3     |
| Permisos del usuario     | `GET /v1/me` → `Account { type, roles[], permissions[], mustChangePassword }`. Los permisos se leen en cada request: un cambio de roles aplica desde la siguiente solicitud.                                                     | §8.10, §3.1    |
| Cambio obligatorio       | Staff con `mustChangePassword`: solo `GET /v1/me`, `POST /v1/me/password`, `POST /v1/auth/logout`; el resto 403 `password-change-required`.                                                                                      | §3.2           |
| Errores                  | Problem Details (RFC 9457), `application/problem+json`; decidir por `type`; `correlationId` siempre; `errors[]` en validación con `field` en notación de ruta. 35 tipos catalogados.                                             | §6             |
| Paginación               | Por página: `page`, `pageSize` (1–100, defecto 20) → `{ data, meta: { page, pageSize, totalItems, totalPages } }`. Por cursor solo en auditoría y movimientos de stock: `cursor`, `limit` → `meta.nextCursor`.                   | §5             |
| Orden y filtros          | `sort=campo,-campo`; listas por coma; rangos `From`/`To`. Parámetro no declarado → 400.                                                                                                                                          | §5.3           |
| Concurrencia             | Recursos versionados exigen `version` en PATCH y acciones; desactualizada → 409 `version-conflict` con `currentVersion`. Categorías y marcas sin `version`.                                                                      | §2.3           |
| Transiciones             | Nunca por PATCH de `status`: cada transición es un `POST` a subruta de acción con su permiso.                                                                                                                                    | §2.2           |
| Idempotencia             | `Idempotency-Key` obligatoria en el backoffice solo en `POST /v1/admin/orders/{orderId}/restocks`.                                                                                                                               | §4             |
| Consistencia eventual    | Captura manual, despacho, entrega y reembolso tienen efectos en segundo plano: la respuesta llega antes. El cliente debe avisar y volver a consultar.                                                                            | §2.5           |
| Rate limiting            | 100/min por IP general; login 20 fallidos por IP en 15 min. 429 con `Retry-After`. **Cuenta por IP del cliente.**                                                                                                                | §7             |
| CORS                     | Solo orígenes en `CORS_ALLOWED_ORIGINS` (vacía por defecto); permite `Authorization`, `Content-Type`, `Idempotency-Key`; expone `Location`, `Retry-After`, `X-Correlation-Id`.                                                   | §2.4, ADR-0085 |
| Dinero                   | `Money { amount (centavos), currency: "MXN" }`; solicitudes en centavos enteros.                                                                                                                                                 | §8.1           |
| Fechas                   | ISO 8601 UTC con milisegundos.                                                                                                                                                                                                   | §2.1           |
| Enumeraciones            | MAYÚSCULAS; **los clientes deben tolerar valores desconocidos**.                                                                                                                                                                 | §2.1           |
| Opcionales               | Se devuelven como `null`, no se omiten. Campos desconocidos en el cuerpo → 400.                                                                                                                                                  | §2.1           |
| Imágenes                 | `multipart/form-data`, JPEG/PNG/WebP, 5 MB, 20 por producto; URL absoluta en `Image.url`.                                                                                                                                        | §11.8          |
| Swagger                  | Solo en entorno local (`/docs/v1`). Para el frontend se usará la copia versionada `docs/openapi/v1.json`.                                                                                                                        | §24            |

## Ambientes

- Local del backend: `PORT=3000`, `IMAGE_BASE_URL=http://localhost:3000/media`, `docker-compose.yml` disponible (ver README del backend).
- Staging / producción: NO DOCUMENTADO (ver GAPS.md G-07).

## Regla

Ante cualquier cambio del backend, se actualiza el commit fijado aquí y se regeneran los tipos desde el OpenAPI antes de tocar features.
