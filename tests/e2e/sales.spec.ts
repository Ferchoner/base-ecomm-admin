import { expect, test } from '@playwright/test'
import { login, mockAuthApi, staff } from './mock-api'
import { mockSalesApi, OTHER_LOCAL_ID } from './mock-sales'
import { scan } from './scan'

const ALL = [
  'orders.read',
  'orders.manage',
  'orders.read-blocked',
  'payments.manage',
  'inventory.write',
  'shipping.manage',
]

test('pedidos: filtrar, abrir y registrar el pago en tienda', async ({ page }) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [
      { code: 'K7M4-Q9XA', status: 'PENDING_PAYMENT', email: 'maria@example.com' },
      { code: 'B2C3-D4E5', status: 'DELIVERED', customer: true },
    ],
  })
  await login(page)
  await page.goto('/pedidos')
  await expect(page.getByRole('row', { name: /K7M4-Q9XA/ })).toContainText('Por cobrar')

  await page.getByLabel('Buscar pedidos').fill('k7m4q9xa')
  await expect(page).toHaveURL(/q=k7m4q9xa/)
  await expect(page.getByRole('row', { name: /B2C3-D4E5/ })).toHaveCount(0)

  await page.getByRole('link', { name: 'K7M4-Q9XA' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido K7M4-Q9XA' })).toBeVisible()
  await expect(page.getByText('maria@example.com')).toBeVisible()
  await expect(page.getByText('El comprador todavía no inicia el pago.')).toBeVisible()

  await page.getByRole('button', { name: 'Registrar pago' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(dialog.getByText('Escribe el comprobante de la tienda.')).toBeVisible()
  await dialog.getByLabel('Comprobante').fill('Ticket 00452')
  await dialog.getByRole('combobox', { name: 'Cómo se cobró' }).click()
  await page.getByRole('option', { name: 'Efectivo' }).click()
  await dialog.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Pago registrado', { exact: true })).toBeVisible()
  expect(api.calls.find((c) => c.path.endsWith('/manual-capture'))?.body).toEqual({
    reference: 'Ticket 00452',
    method: 'CASH',
  })

  // La orden pasa a PAID en segundo plano; la pantalla vuelve a consultarla (API_SPEC §2.5).
  const header = page.locator('header').filter({ hasText: 'Pedido K7M4-Q9XA' })
  await expect(header.getByText('Pagado', { exact: true })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('Por despachar', { exact: true })).toBeVisible()
})

test('pedidos: con el pago en tienda deshabilitado se avisa antes de registrar', async ({
  page,
}) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [{ code: 'K7M4-Q9XA', status: 'PENDING_PAYMENT' }],
    manualPaymentsDisabled: true,
  })
  await login(page)
  await page.goto(`/pedidos/${api.orders[0]!.id}`)
  await page.getByRole('button', { name: 'Registrar pago' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Pago en tienda deshabilitado')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Registrar pago' })).toBeDisabled()
})

test('pedidos: si se deshabilita mientras se registra, se explica el 403', async ({ page }) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [{ code: 'K7M4-Q9XA', status: 'PENDING_PAYMENT' }],
    manualPaymentsDisabled: true,
    staleSettings: true,
  })
  await login(page)
  await page.goto(`/pedidos/${api.orders[0]!.id}`)
  await page.getByRole('button', { name: 'Registrar pago' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Comprobante').fill('Ticket 1')
  await dialog.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Un superadministrador lo habilita')
})

test('pago en tienda: solo el superadministrador lo habilita (G-02)', async ({ page }) => {
  await mockAuthApi(page, staff([...ALL, 'payments.configure']))
  const api = await mockSalesApi(page, { orders: [], manualPaymentsDisabled: true })
  await login(page)
  await page.goto('/configuracion/pagos')
  await expect(page.getByText('Deshabilitado', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Habilitar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Habilitar' }).click()
  await expect(page.getByText('Pago en tienda habilitado', { exact: true })).toBeVisible()
  await expect(page.getByText('Habilitado', { exact: true })).toBeVisible()
  expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
    manualPaymentsEnabled: true,
    version: 1,
  })
})

test('pago en tienda: sin payments.configure es solo lectura', async ({ page }) => {
  await mockAuthApi(page, staff(['orders.read']))
  await mockSalesApi(page, { orders: [] })
  await login(page)
  await page.goto('/configuracion/pagos')
  await expect(page.getByText('Habilitado', { exact: true })).toBeVisible()
  await expect(page.getByText('Solo lectura')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Deshabilitar' })).toHaveCount(0)
})

test('pedidos: cancelar uno pagado inicia el reembolso y puede reintegrar', async ({ page }) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'K7M4-Q9XA',
        status: 'PAID',
        payment: { status: 'CAPTURED' },
        shipment: { status: 'PENDING' },
      },
    ],
  })
  await login(page)
  await page.goto(`/pedidos/${api.orders[0]!.id}`)
  await page.getByRole('button', { name: 'Cancelar pedido' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Se inicia el reembolso total')).toBeVisible()
  await dialog.getByLabel('Motivo').fill('Cliente se arrepintió')
  await dialog.getByLabel('Reintegrar todas las unidades al inventario').check()
  await dialog.getByRole('button', { name: 'Cancelar pedido' }).click()
  await expect(dialog).toBeHidden()
  expect(api.calls.find((c) => c.path.endsWith('/cancel'))?.body).toEqual({
    reason: 'Cliente se arrepintió',
    restock: true,
    version: 3,
  })
  await expect(page.getByText('Reembolso pendiente', { exact: true })).toBeVisible()
  await expect(page.getByText('Cliente se arrepintió')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(0)
})

test('pagos: registrar el reembolso manual de un pedido cancelado', async ({ page }) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'K7M4-Q9XA',
        status: 'CANCELLED',
        payment: { status: 'CAPTURED', refund: 'PENDING' },
      },
    ],
  })
  await login(page)
  await page.goto('/pagos')
  await page.getByRole('link', { name: 'K7M4-Q9XA' }).click()
  await expect(page.getByText('Reembolso pendiente', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Registrar reembolso' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Comprobante').fill('Devolución 77')
  await dialog.getByRole('button', { name: 'Registrar reembolso' }).click()
  await expect(dialog).toBeHidden()
  expect(api.calls.find((c) => c.path.endsWith('/refunds/manual'))?.body).toEqual({
    reference: 'Devolución 77',
    version: 2,
  })
  await expect(page.getByText('Reembolso completado', { exact: true })).toBeVisible()
  await expect(page.getByText('Comprobante: Devolución 77')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Registrar reembolso' })).toHaveCount(0)
})

test('envíos: capturar la guía, despachar y entregar', async ({ page }) => {
  await mockAuthApi(page, staff(['shipping.manage', 'orders.read']))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'K7M4-Q9XA',
        status: 'PAID',
        payment: { status: 'CAPTURED' },
        shipment: { status: 'PENDING' },
      },
      { code: 'B2C3-D4E5', status: 'DELIVERED', shipment: { status: 'DELIVERED' } },
    ],
  })
  await login(page)
  await page.goto('/envios')
  // Por defecto, solo los pendientes (UC-SHI-08).
  await expect(page.getByRole('row', { name: /K7M4-Q9XA/ })).toContainText('Sin guía')
  await expect(page.getByRole('row', { name: /B2C3-D4E5/ })).toHaveCount(0)

  await page.getByRole('link', { name: 'K7M4-Q9XA' }).click()
  await page.getByRole('button', { name: 'Despachar' }).click()
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Primero captura la paquetería y la guía.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  await page.getByRole('button', { name: 'Capturar guía' }).click()
  await page.getByLabel('Paquetería').fill('Estafeta')
  await page.getByLabel('Número de guía').fill('EST123456')
  await page.getByRole('button', { name: 'Guardar guía' }).click()
  await expect(page.getByText('EST123456')).toBeVisible()
  expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
    carrierName: 'Estafeta',
    trackingNumber: 'EST123456',
    version: 1,
  })

  await page.getByRole('button', { name: 'Despachar' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Despachar' }).click()
  await expect(dialog).toBeHidden()
  expect(api.calls.find((c) => c.path.endsWith('/dispatch'))?.body).toEqual({
    ownDelivery: false,
    version: 2,
  })
  await expect(page.getByText('En camino', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Marcar entregado' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Marcar entregado' }).click()
  await expect(page.locator('header').getByText('Entregado', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Marcar entregado' })).toHaveCount(0)
})

test('pedidos: reintegrar stock con llave de idempotencia y límite de lo vendido', async ({
  page,
}) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'K7M4-Q9XA',
        status: 'CANCELLED',
        payment: { status: 'REFUNDED', refund: 'COMPLETED' },
        lines: [{ sku: 'CAM-M', quantity: 2, unit: 59900 }],
      },
    ],
  })
  api.orders[0]!.restocked[api.orders[0]!.lines[0]!.id] = 1
  await login(page)
  await page.goto(`/pedidos/${api.orders[0]!.id}`)
  await page.getByRole('button', { name: 'Reintegrar stock' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Todas las unidades vendidas' }).click()
  await dialog.getByRole('button', { name: 'Reintegrar' }).click()
  // Ya se había reintegrado una: la API responde 409 con lo vendido y lo reintegrado.
  await expect(dialog.getByRole('alert')).toContainText(
    'CAM-M: vendidas 2, ya reintegradas 1, pedidas 2.',
  )
  const first = api.calls.find((c) => c.path.endsWith('/restocks'))!
  expect(first.headers['idempotency-key']).toBeTruthy()
  expect(first.body).toEqual({
    reasonCode: 'ORDER_CANCELLED',
    lines: [{ orderLineId: api.orders[0]!.lines[0]!.id, quantity: 2 }],
  })

  await dialog.getByLabel('Unidades de CAM-M').fill('1')
  await dialog.getByRole('button', { name: 'Reintegrar' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('1 unidades volvieron al inventario.', { exact: true })).toBeVisible()
  const second = api.calls.filter((c) => c.path.endsWith('/restocks'))[1]!
  expect(second.headers['idempotency-key']).not.toBe(first.headers['idempotency-key'])
})

test('pedidos: los datos bloqueados se ven solo con motivo', async ({ page }) => {
  await mockAuthApi(page, staff(['orders.read', 'orders.read-blocked']))
  const api = await mockSalesApi(page, {
    orders: [{ code: 'K7M4-Q9XA', status: 'DELIVERED', email: 'maria@example.com', blocked: true }],
  })
  await login(page)
  await page.goto('/pedidos')
  await expect(page.getByRole('row', { name: /K7M4-Q9XA/ })).toContainText('Datos bloqueados')
  await page.goto(`/pedidos/${api.orders[0]!.id}`)
  await expect(page.getByText('maria@example.com')).toHaveCount(0)
  await page.getByRole('button', { name: 'Ver datos bloqueados' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Motivo').fill('Reclamación 2026-118')
  await dialog.getByRole('button', { name: 'Ver datos' }).click()
  await expect(dialog.getByText('maria@example.com')).toBeVisible()
  expect(api.calls.find((c) => c.path.endsWith('/blocked-data'))?.body).toEqual({
    reason: 'Reclamación 2026-118',
  })
  await dialog.getByRole('button', { name: 'Cerrar' }).first().click()
  await expect(page.getByText('maria@example.com')).toHaveCount(0)
})

test('pedidos: una venta de mostrador sin datos del comprador se muestra completa', async ({
  page,
}) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [
      { code: 'K7M4-Q9XA', status: 'PENDING_PAYMENT' },
      {
        code: 'S7T8-U9V0',
        status: 'PAID',
        payment: { status: 'CAPTURED' },
        store: { fulfillment: 'IN_STORE', anonymousBuyer: true },
      },
    ],
  })
  await login(page)
  await page.goto('/pedidos')
  await page.getByLabel('Filtrar por canal').click()
  await page.getByRole('option', { name: 'En tienda' }).click()
  await expect(page).toHaveURL(/channel=STORE/)
  const row = page.getByRole('row', { name: /S7T8-U9V0/ })
  await expect(row).toContainText('Sin datos')
  await expect(page.getByRole('row', { name: /K7M4-Q9XA/ })).toHaveCount(0)

  await page.getByRole('link', { name: 'S7T8-U9V0' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido S7T8-U9V0' })).toBeVisible()
  await expect(page.getByText('Venta de mostrador: el comprador no dio sus datos.')).toBeVisible()
  await expect(page.getByText('Se entrega en la tienda al pagarse')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Envío', exact: true })).toHaveCount(0)
  await expect(page.getByText('Colocado por')).toBeVisible()
  await expect(page.getByText('Tú', { exact: true })).toBeVisible()
  expect(api.calls.some((c) => c.query.includes('channel=STORE'))).toBe(true)
})

const SELLER = ['orders.read', 'orders.place', 'inventory.read', 'catalog.read', 'customers.read']

test('vender en tienda: venta de mostrador con cambio de precio, sin duplicar el pedido', async ({
  page,
}) => {
  await mockAuthApi(page, staff(SELLER))
  const api = await mockSalesApi(page, { orders: [], storeCatalog: true, priceChangeOnPlace: true })
  await login(page)
  await page.goto('/pedidos')
  await page.getByRole('link', { name: 'Nuevo pedido' }).click()
  await expect(page).toHaveURL(/\/pedidos\/nuevo$/)

  await page.getByRole('radio', { name: /Venta de mostrador/ }).click()
  await page.getByLabel('Buscar productos').fill('cam')
  await page.getByRole('button', { name: 'Agregar CAM-M' }).click()
  await expect(page.getByText('Sin datos del comprador')).toBeVisible()
  // Sin la versión del aviso de privacidad configurada no se ofrecen invitados (GAPS G-19).
  await expect(page.getByRole('radio', { name: 'Invitado' })).toBeDisabled()
  await page.getByRole('radio', { name: 'Sin datos del comprador' }).click()
  await expect(page.getByText('$599.00').last()).toBeVisible()

  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect(page.getByText(/El total cambió a \$609\.00/)).toBeVisible()
  await expect(page.getByText('$609.00').last()).toBeVisible()

  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido T5N8-W2RP' })).toBeVisible()

  const places = api.calls.filter((c) => c.method === 'POST' && c.path === '/v1/admin/orders')
  expect(places).toHaveLength(2)
  expect(places[1]!.body).toEqual({
    lines: [{ variantId: expect.any(String), quantity: 1 }],
    warehouseId: expect.any(String),
    fulfillment: 'IN_STORE',
    expectedTotal: 60900,
  })
  expect(places.every((c) => !!c.headers['idempotency-key'])).toBe(true)
})

test('vender en tienda: tras un error de negocio, el mismo pedido va con otra llave', async ({
  page,
}) => {
  await mockAuthApi(page, staff(SELLER))
  const api = await mockSalesApi(page, { orders: [], storeCatalog: true, outOfStockOnPlace: true })
  await login(page)
  await page.goto('/pedidos/nuevo')
  await page.getByLabel('Buscar productos').fill('cam')
  await page.getByRole('button', { name: 'Agregar CAM-M' }).click()
  await page.getByRole('radio', { name: 'Sin datos del comprador' }).click()
  await expect(page.getByText('$599.00').last()).toBeVisible()
  const places = () => api.calls.filter((c) => c.method === 'POST' && c.path === '/v1/admin/orders')

  // La API guarda el 409 con la llave (API_SPEC §2): con la misma, el reintento lo repetiría.
  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect.poll(() => places().length).toBe(1)
  await expect(page.getByRole('button', { name: 'Colocar pedido' })).toBeEnabled()

  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido T5N8-W2RP' })).toBeVisible()
  const [first, second] = places()
  expect(second!.body).toEqual(first!.body)
  expect(second!.headers['idempotency-key']).not.toBe(first!.headers['idempotency-key'])
})

test('vender en tienda: cupón que no aplica y cupón aplicado', async ({ page }) => {
  await mockAuthApi(page, staff(SELLER))
  const api = await mockSalesApi(page, { orders: [], storeCatalog: true })
  await login(page)
  await page.goto('/pedidos/nuevo')
  await page.getByLabel('Buscar productos').fill('cam')
  await page.getByRole('button', { name: 'Agregar CAM-M' }).click()
  await page.getByRole('radio', { name: 'Sin datos del comprador' }).click()
  await expect(page.getByText('$599.00').last()).toBeVisible()

  await page.getByLabel('Cupón').fill('nope')
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(
    page.getByText('No hay un cupón vigente con ese código para la tienda física.'),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Quitar cupón' }).click()
  await page.getByLabel('Cupón').fill('buenfin')
  await page.getByLabel('Cupón').press('Enter')
  await expect(page.getByText('Descuento (Buen Fin 10%, cupón BUENFIN)')).toBeVisible()
  await expect(page.getByText('$539.10').last()).toBeVisible()

  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido T5N8-W2RP' })).toBeVisible()
  const place = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/admin/orders')!
  expect(place.body).toMatchObject({ couponCode: 'BUENFIN', expectedTotal: 53910 })
})

test('vender en tienda: traer del otro local lo que aquí no hay, y luego cobrarlo aquí', async ({
  page,
}) => {
  await mockAuthApi(page, staff([...SELLER, 'inventory.transfer']))
  const api = await mockSalesApi(page, {
    orders: [],
    storeCatalog: true,
    otherLocalStock: { 'CIN-01': 3, 'PAN-32': 1 },
  })
  await login(page)
  await page.goto('/pedidos/nuevo')
  await expect(page.getByLabel('Buscar productos')).toBeFocused()

  // Aquí no hay: con permiso de traslado se agrega igual, para traerlo.
  await scan(page, 'CIN-01')
  await expect(
    page.getByText('No hay CIN-01 en este almacén: tráelo de otro local desde la línea.'),
  ).toBeVisible()
  await expect(page.getByText('No alcanza en este almacén junto con lo demás.')).toBeVisible()
  await page.getByRole('button', { name: 'Traer 1 de Local 206' }).click()
  await expect(page.getByText('Traslado T-000001 registrado', { exact: true })).toBeVisible()
  await expect(page.getByText('No alcanza en este almacén junto con lo demás.')).toBeHidden()
  const bring = api.calls.find((c) => c.path === '/v1/admin/inventory/transfers')!
  expect(bring.body).toEqual({
    kind: 'TRANSFER',
    reason: 'SALE',
    fromWarehouseId: OTHER_LOCAL_ID,
    toWarehouseId: '0192a3b4-0000-7000-8000-00000000b001',
    lines: [{ variantId: expect.any(String), quantity: 1 }],
    note: 'Para vender en mostrador',
  })
  expect(bring.headers['idempotency-key']).toBeTruthy()

  // Si el otro local no tiene todo lo que falta, trae lo que hay y lo dice.
  await page.getByLabel('Buscar productos').fill('pan')
  await page.getByRole('button', { name: 'Agregar PAN-32' }).click()
  await page.getByLabel('Unidades de PAN-32').fill('4')
  await page.getByLabel('Unidades de PAN-32').press('Tab')
  await expect(page.getByRole('button', { name: 'Traer 1 de Local 206' })).toBeVisible()
  await expect(page.getByText('Faltan 3: ningún almacén tiene todas.')).toBeVisible()

  await page.getByLabel('Unidades de PAN-32').fill('1')
  await page.getByLabel('Unidades de PAN-32').press('Tab')
  await expect(page.getByText('No alcanza en este almacén junto con lo demás.')).toBeHidden()
  await page.getByRole('radio', { name: 'Sin datos del comprador' }).click()
  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido T5N8-W2RP' })).toBeVisible()
  const place = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/admin/orders')!
  expect(place.body).toMatchObject({ warehouseId: '0192a3b4-0000-7000-8000-00000000b001' })
})

test('vender en tienda: sin permiso de traslado no se ofrece traer del otro local', async ({
  page,
}) => {
  await mockAuthApi(page, staff(SELLER))
  await mockSalesApi(page, { orders: [], storeCatalog: true, otherLocalStock: { 'PAN-32': 5 } })
  await login(page)
  await page.goto('/pedidos/nuevo')
  await page.getByLabel('Buscar productos').fill('pan')
  await page.getByRole('button', { name: 'Agregar PAN-32' }).click()
  await page.getByLabel('Unidades de PAN-32').fill('3')
  await page.getByLabel('Unidades de PAN-32').press('Tab')
  await expect(page.getByText('No alcanza en este almacén junto con lo demás.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Traer/ })).toHaveCount(0)
})

test('vender en tienda: cliente registrado con su dirección guardada', async ({ page }) => {
  await mockAuthApi(page, staff(SELLER))
  const api = await mockSalesApi(page, { orders: [], storeCatalog: true })
  await login(page)
  await page.goto('/pedidos/nuevo')

  // La venta de mostrador es la opción inicial; este pedido se envía.
  await expect(page.getByRole('radio', { name: /Venta de mostrador/ })).toBeChecked()
  await page.getByRole('radio', { name: 'Envío a domicilio' }).click()
  await page.getByLabel('Buscar productos').fill('pan')
  await page.getByRole('button', { name: 'Agregar PAN-32' }).click()
  await page.getByPlaceholder('Nombre o email').fill('luc')
  await page.getByRole('button', { name: /Lucía Ramírez/ }).click()
  await expect(page.getByText('lucia@example.com')).toBeVisible()
  await expect(page.getByRole('combobox', { name: /Dirección guardada/ })).toContainText(
    'Av. Madero Poniente 123',
  )
  await expect(page.getByText('$998.00').last()).toBeVisible()

  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido T5N8-W2RP' })).toBeVisible()
  const body = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/admin/orders')?.body
  expect(body).toMatchObject({
    fulfillment: 'SHIPPING',
    customerId: expect.any(String),
    addressId: expect.any(String),
    expectedTotal: 99800,
  })
  expect(body).not.toHaveProperty('contactEmail')
  expect(body).not.toHaveProperty('shippingAddress')
})

test('vender en tienda: entregar una venta de mostrador pagada', async ({ page }) => {
  await mockAuthApi(page, staff(SELLER))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'S7T8-U9V0',
        status: 'PAID',
        payment: { status: 'CAPTURED' },
        store: { fulfillment: 'IN_STORE', anonymousBuyer: true },
      },
    ],
    storeCatalog: true,
  })
  await login(page)
  await page.goto('/pedidos')
  await page.getByRole('link', { name: 'S7T8-U9V0' }).click()
  await page.getByRole('button', { name: 'Entregar en tienda' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Entregar' }).click()
  const header = page.locator('header').filter({ hasText: 'Pedido S7T8-U9V0' })
  await expect(header.getByText('Entregado', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Entregar en tienda' })).toHaveCount(0)
  expect(api.calls.find((c) => c.path.endsWith('/hand-over'))?.body).toEqual({ version: 3 })
})

test('vender en tienda: un artículo sin registrar a precio libre (ADR-0171 de base-shop)', async ({
  page,
}) => {
  await mockAuthApi(page, staff([...SELLER, 'orders.open-price']))
  const api = await mockSalesApi(page, { orders: [], storeCatalog: true })
  await login(page)
  await page.goto('/pedidos/nuevo')

  await page.getByRole('button', { name: 'Agregar artículo sin registrar: Juego' }).click()
  await expect(page.getByText(/se cotiza al escribir el precio/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Colocar pedido' })).toBeDisabled()
  await page.getByLabel('Precio de SR-JUEGO').fill('349.50')
  await page.getByLabel('Qué se vendió en SR-JUEGO').fill('Juego usado de carreras')
  await expect(page.getByText('$349.50').last()).toBeVisible()
  // Cada variante va una vez por venta.
  await expect(
    page.getByRole('button', { name: 'Agregar artículo sin registrar: Juego' }),
  ).toBeDisabled()
  await page.getByRole('radio', { name: 'Sin datos del comprador' }).click()

  await page.getByRole('button', { name: 'Colocar pedido' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Colocar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido T5N8-W2RP' })).toBeVisible()
  const place = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/admin/orders')
  expect(place!.body).toMatchObject({
    lines: [
      {
        variantId: expect.any(String),
        quantity: 1,
        unitPrice: 34950,
        note: 'Juego usado de carreras',
      },
    ],
    expectedTotal: 34950,
  })
})

test('vender en tienda: sin orders.open-price no se ofrece el artículo sin registrar', async ({
  page,
}) => {
  await mockAuthApi(page, staff(SELLER))
  await mockSalesApi(page, { orders: [], storeCatalog: true })
  await login(page)
  await page.goto('/pedidos/nuevo')
  await expect(page.getByLabel('Buscar productos')).toBeVisible()
  await expect(page.getByText('Artículo sin registrar:')).toHaveCount(0)
})

test('pedidos: la nota del artículo sin registrar se ve solo en pantallas grandes', async ({
  page,
}) => {
  await mockAuthApi(page, staff(['orders.read']))
  const api = await mockSalesApi(page, {
    orders: [
      { code: 'K7M4-Q9XA', status: 'PAID' },
      {
        code: 'S7T8-U9V0',
        status: 'PAID',
        store: { fulfillment: 'IN_STORE', anonymousBuyer: true },
        lines: [
          { sku: 'CAM-M', quantity: 1, unit: 59900 },
          { sku: 'SR-JUEGO', quantity: 1, unit: 34950, note: 'Juego usado de carreras' },
          { sku: 'SR-CABLE', quantity: 2, unit: 5000, note: 'Cable HDMI' },
        ],
      },
    ],
  })
  await login(page)
  await page.goto('/pedidos')
  const row = page.getByRole('row', { name: /S7T8-U9V0/ })
  await expect(row).toBeVisible()

  const large = page.viewportSize()!.width >= 1024
  const asked = () => api.calls.some((c) => c.path.endsWith('/open-price-lines'))
  if (large) {
    await expect(page.getByRole('columnheader', { name: 'Nota' })).toBeVisible()
    await expect(row).toContainText('Juego usado de carreras · Cable HDMI')
    const call = api.calls.find((c) => c.path.endsWith('/open-price-lines'))!
    expect(call.query).toContain('placedFrom=2026-10-04T11')
    expect(call.query).toContain('placedTo=2026-10-04T11')
  } else {
    // En una pantalla chica la columna no existe y la nota ni se pide a la API.
    await expect(page.getByRole('columnheader', { name: 'Nota' })).toHaveCount(0)
    await expect(page.getByText('Juego usado de carreras')).toHaveCount(0)
    expect(asked()).toBe(false)
  }
})

test('pedidos: abonos a una venta de mostrador, el saldo y el abono que la cobra (§16.7)', async ({
  page,
}) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'K7M4-Q9XA',
        status: 'PENDING_PAYMENT',
        store: { fulfillment: 'IN_STORE' },
        lines: [{ sku: 'REP-1', quantity: 1, unit: 35000 }],
      },
    ],
  })
  await login(page)
  await page.goto(`/pedidos/${api.orders[0]!.id}`)

  await page.getByRole('button', { name: 'Registrar abono' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('$350.00').first()).toBeVisible()
  await dialog.getByLabel('Monto del abono').fill('400')
  await dialog.getByLabel('Comprobante').fill('Ticket 1')
  await dialog.getByRole('button', { name: 'Registrar abono' }).click()
  await expect(dialog.getByText('No puede pasar del saldo: $350.00.')).toBeVisible()
  expect(api.calls.some((c) => c.path.endsWith('/partial-payments'))).toBe(false)
  await dialog.getByLabel('Monto del abono').fill('100')
  await expect(dialog.getByText('Quedan $250.00')).toBeVisible()
  await dialog.getByRole('button', { name: 'Registrar abono' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Queda por cobrar $250.00.', { exact: true })).toBeVisible()
  const first = api.calls.find((c) => c.path.endsWith('/partial-payments'))
  expect(first?.body).toEqual({ amount: 10000, reference: 'Ticket 1', method: 'CASH' })
  expect(first?.headers['idempotency-key']).toBeTruthy()

  // El pago sigue pendiente con lo abonado y el saldo.
  const payment = page.getByRole('list', { name: 'Cobros del pago' })
  await expect(payment).toContainText('$100.00')
  await expect(page.getByText('Abonado', { exact: true })).toBeVisible()
  await expect(page.getByText('$250.00', { exact: true })).toBeVisible()

  // El resto se cobra con "Cobrar el resto", por el saldo.
  await page.getByRole('button', { name: 'Cobrar el resto' }).click()
  await expect(dialog.getByText('Se registra el cobro del saldo: $250.00.')).toBeVisible()
  await dialog.getByLabel('Comprobante').fill('Ticket 2')
  await dialog.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(dialog).toBeHidden()
  const header = page.locator('header').filter({ hasText: 'Pedido K7M4-Q9XA' })
  await expect(header.getByText('Pagado', { exact: true })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('button', { name: 'Registrar abono' })).toHaveCount(0)
})

test('pedidos: al cancelar una venta con abonos se elige devolverlos o conservarlos', async ({
  page,
}) => {
  await mockAuthApi(page, staff(ALL))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'K7M4-Q9XA',
        status: 'PENDING_PAYMENT',
        store: { fulfillment: 'IN_STORE' },
        lines: [{ sku: 'REP-1', quantity: 1, unit: 35000 }],
        payment: { status: 'PENDING', deposits: [10000] },
      },
    ],
  })
  await login(page)
  await page.goto(`/pedidos/${api.orders[0]!.id}`)
  await page.getByRole('button', { name: 'Cancelar pedido' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('La venta tiene $100.00 abonados')).toBeVisible()
  await dialog.getByLabel('Motivo').fill('Ya no lo quiso')
  await dialog.getByRole('button', { name: 'Cancelar pedido' }).click()
  await expect(dialog.getByText('Elige si se devuelve lo abonado.')).toBeVisible()
  expect(api.calls.some((c) => c.path.endsWith('/cancel'))).toBe(false)

  await dialog.getByLabel('Devolver lo abonado').check()
  await dialog.getByRole('button', { name: 'Cancelar pedido' }).click()
  await expect(dialog).toBeHidden()
  await expect(
    page.getByText('Se inició el reembolso de lo abonado.', { exact: true }),
  ).toBeVisible()
  expect(api.calls.find((c) => c.path.endsWith('/cancel'))?.body).toEqual({
    reason: 'Ya no lo quiso',
    version: 3,
    refundDeposits: true,
  })
})

test('pedidos: sin payments.manage no se decide sobre los abonos al cancelar', async ({ page }) => {
  await mockAuthApi(page, staff(['orders.read', 'orders.manage']))
  const api = await mockSalesApi(page, {
    orders: [
      {
        code: 'K7M4-Q9XA',
        status: 'PENDING_PAYMENT',
        store: { fulfillment: 'IN_STORE' },
        payment: { status: 'PENDING', deposits: [10000] },
      },
    ],
  })
  await login(page)
  await page.goto(`/pedidos/${api.orders[0]!.id}`)
  await expect(page.getByRole('button', { name: 'Registrar abono' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Cancelar pedido' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('La venta tiene abonos')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancelar pedido' })).toBeDisabled()
})
