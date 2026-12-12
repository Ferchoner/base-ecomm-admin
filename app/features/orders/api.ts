import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { MaybeRefOrGetter } from 'vue'
import type { ApiProblem } from '~/shared/api/problem'
import { QUERY_ROOT, invalidateRoots } from '~/shared/api/query-roots'
import { useApi } from '~/shared/api/use-api'
import type {
  AdminOrder,
  BlockedOrderData,
  CancelOrderInput,
  ManualCaptureInput,
  PartialPaymentInput,
  OrderListParams,
  OrderPage,
  ReorderResult,
  RestockInput,
  RestockResult,
  WarehouseOption,
  ManualPaymentSettings,
  BringStockInput,
  BroughtStock,
  BuyerCustomer,
  CountClassSuggestionList,
  SellableStock,
  StaffOrderInput,
  StaffQuote,
  StaffQuoteInput,
  StoreProfile,
  OpenPriceProduct,
  OpenPriceVariant,
  AdminOrderSummary,
  OpenPriceLine,
} from './types'
import type { Page } from '~/shared/api/types'

const BASE = '/v1/admin/orders'

export const orderKeys = {
  all: [QUERY_ROOT.orders] as const,
  list: (params: OrderListParams) => [...orderKeys.all, 'list', params] as const,
  detail: (id: string) => [...orderKeys.all, 'detail', id] as const,
}

export function useOrders(
  params: MaybeRefOrGetter<OrderListParams>,
  options: { enabled?: MaybeRefOrGetter<boolean> } = {},
) {
  const api = useApi()
  return useQuery<OrderPage, ApiProblem>({
    queryKey: computed(() => orderKeys.list(toValue(params))),
    queryFn: ({ signal }) => api<OrderPage>(BASE, { query: { ...toValue(params) }, signal }),
    placeholderData: keepPreviousData,
    enabled: computed(() => toValue(options.enabled ?? true)),
  })
}

export function useOrder(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useQuery<AdminOrder, ApiProblem>({
    queryKey: computed(() => orderKeys.detail(toValue(id))),
    queryFn: ({ signal }) => api<AdminOrder>(`${BASE}/${toValue(id)}`, { signal }),
    enabled: computed(() => !!toValue(id)),
  })
}

/**
 * Acciones que responden la orden. La respuesta se guarda en el detalle; cancelar cambia además el
 * pago y el envío en la misma operación (API_SPEC §2.5), y el pago manual los cambia después.
 */
function useOrderMutation<V>(
  fn: (vars: V) => Promise<AdminOrder>,
  options: { background?: boolean } = {},
) {
  const qc = useQueryClient()
  return useMutation<AdminOrder, ApiProblem, V>({
    mutationFn: fn,
    onSuccess: (order) => {
      qc.setQueryData(orderKeys.detail(order.id), order)
      invalidateRoots(
        qc,
        [QUERY_ROOT.orders, QUERY_ROOT.payments, QUERY_ROOT.shipping, QUERY_ROOT.cashClosings],
        options.background ? [QUERY_ROOT.orders, QUERY_ROOT.shipping] : [],
      )
    },
    onError: (error, _vars) => {
      if (error.type === 'version-conflict') void qc.invalidateQueries({ queryKey: orderKeys.all })
    },
  })
}

export function useCancelOrder(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useOrderMutation((input: CancelOrderInput) =>
    api<AdminOrder>(`${BASE}/${toValue(id)}/cancel`, { method: 'POST', body: { ...input } }),
  )
}

export function useRetryFulfillment(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useOrderMutation((version: number) =>
    api<AdminOrder>(`${BASE}/${toValue(id)}/retry-fulfillment`, {
      method: 'POST',
      body: { version },
    }),
  )
}

/** Registra el pago en tienda (API_SPEC §16.4); la orden cambia en segundo plano. */
export function useManualCapture(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useOrderMutation(
    (input: ManualCaptureInput) =>
      api<AdminOrder>(`${BASE}/${toValue(id)}/manual-capture`, {
        method: 'POST',
        body: { ...input },
      }),
    { background: true },
  )
}

/**
 * Registra un abono de una venta de mostrador (API_SPEC §16.7). Exige `Idempotency-Key`: quien llama
 * conserva la misma llave mientras el usuario reintenta el mismo abono. El que completa el total cobra
 * la venta, que cambia en segundo plano.
 */
export function usePartialPayment(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useOrderMutation(
    ({ input, idempotencyKey }: { input: PartialPaymentInput; idempotencyKey: string }) =>
      api<AdminOrder>(`${BASE}/${toValue(id)}/partial-payments`, {
        method: 'POST',
        body: { ...input },
        idempotencyKey,
      }),
    { background: true },
  )
}

/** La orden no cambia; el comprador recibe las líneas en su carrito (API_SPEC §14.3). */
export function useReorder(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useMutation<ReorderResult, ApiProblem, undefined>({
    mutationFn: () => api<ReorderResult>(`${BASE}/${toValue(id)}/reorder`, { method: 'POST' }),
  })
}

/**
 * Reintegro de stock (API_SPEC §15.7). Exige `Idempotency-Key`: quien llama conserva la misma llave
 * mientras el usuario reintenta la misma solicitud.
 */
export function useRestock(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation<RestockResult, ApiProblem, { input: RestockInput; idempotencyKey: string }>({
    mutationFn: ({ input, idempotencyKey }) =>
      api<RestockResult>(`${BASE}/${toValue(id)}/restocks`, {
        method: 'POST',
        body: { ...input },
        idempotencyKey,
      }),
    onSuccess: () => invalidateRoots(qc, [QUERY_ROOT.inventory]),
  })
}

/**
 * Si el pago manual está habilitado (API_SPEC §16.6, ADR-0162). Comparte la llave de la feature de
 * pagos (`['payments', 'settings']`), que devuelve los mismos datos.
 */
export function useManualPaymentSettings(enabled: MaybeRefOrGetter<boolean>) {
  const api = useApi()
  return useQuery<ManualPaymentSettings, ApiProblem>({
    queryKey: [QUERY_ROOT.payments, 'settings'],
    queryFn: ({ signal }) => api<ManualPaymentSettings>('/v1/admin/payment-settings', { signal }),
    enabled: computed(() => toValue(enabled)),
  })
}

/**
 * Almacenes para el reintegro y los pedidos de la tienda (API_SPEC §15.7, ADR-0160). Comparte la llave del
 * listado de Inventario (`['inventory', 'warehouses']`), que devuelve los mismos datos.
 */
export function useWarehouseOptions(enabled: MaybeRefOrGetter<boolean>) {
  const api = useApi()
  return useQuery<WarehouseOption[], ApiProblem>({
    queryKey: [QUERY_ROOT.inventory, 'warehouses'],
    queryFn: async ({ signal }) =>
      (await api<{ data: WarehouseOption[] }>('/v1/admin/inventory/warehouses', { signal })).data,
    enabled: computed(() => toValue(enabled)),
  })
}

/**
 * Cotiza un pedido de la tienda física (UC-ORD-12). Es un POST sin efectos, así que se trata como
 * consulta: se repite al cambiar las líneas, el almacén o la entrega.
 */
export function useStaffQuote(input: MaybeRefOrGetter<StaffQuoteInput | null>) {
  const api = useApi()
  return useQuery<StaffQuote, ApiProblem>({
    queryKey: computed(() => [...orderKeys.all, 'quote', toValue(input)]),
    queryFn: ({ signal }) =>
      api<StaffQuote>(`${BASE}/quote`, { method: 'POST', body: { ...toValue(input)! }, signal }),
    enabled: computed(() => !!toValue(input)),
    placeholderData: keepPreviousData,
    staleTime: 0,
  })
}

/**
 * Coloca el pedido (UC-ORD-13). Exige `Idempotency-Key`: quien llama la conserva mientras el usuario
 * reintenta el mismo pedido, y la cambia si cambia el contenido.
 */
export function usePlaceStaffOrder() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation<AdminOrder, ApiProblem, { input: StaffOrderInput; idempotencyKey: string }>({
    mutationFn: ({ input, idempotencyKey }) =>
      api<AdminOrder>(BASE, { method: 'POST', body: { ...input }, idempotencyKey }),
    onSuccess: (order) => {
      qc.setQueryData(orderKeys.detail(order.id), order)
      invalidateRoots(qc, [QUERY_ROOT.orders, QUERY_ROOT.inventory, QUERY_ROOT.cashClosings])
    },
  })
}

/** Entrega en la tienda una orden `IN_STORE` pagada: de PAID a DELIVERED (UC-ORD-14). */
export function useHandOver(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useOrderMutation((version: number) =>
    api<AdminOrder>(`${BASE}/${toValue(id)}/hand-over`, { method: 'POST', body: { version } }),
  )
}

/**
 * Variantes con existencias en un almacén, por SKU o título (`GET …/inventory/stock-items`). Usa la
 * raíz de Inventario para que sus cambios la invaliden.
 */
export function useSellableStock(
  params: MaybeRefOrGetter<{ warehouseId: string; q: string } | null>,
) {
  const api = useApi()
  return useQuery<Page<SellableStock>, ApiProblem>({
    queryKey: computed(() => [QUERY_ROOT.inventory, 'stock', 'sellable', toValue(params)]),
    queryFn: ({ signal }) =>
      api<Page<SellableStock>>('/v1/admin/inventory/stock-items', {
        query: { ...toValue(params)!, pageSize: 10 },
        signal,
      }),
    enabled: computed(() => !!toValue(params)),
    placeholderData: keepPreviousData,
  })
}

/**
 * Existencia de una variante en un almacén, para agregar lo escaneado (`inventory.read`); `null`
 * si nunca tuvo movimientos ahí. Siempre se consulta de nuevo.
 */
export function useStockInWarehouse() {
  const api = useApi()
  const qc = useQueryClient()
  return (variantId: string, warehouseId: string) =>
    qc.fetchQuery({
      queryKey: [QUERY_ROOT.inventory, 'stock', 'scan', variantId, warehouseId],
      queryFn: async ({ signal }) =>
        (
          await api<Page<SellableStock>>('/v1/admin/inventory/stock-items', {
            query: { variantId, warehouseId, pageSize: 1 },
            signal,
          })
        ).data[0] ?? null,
      staleTime: 0,
    })
}

/**
 * Existencias de una variante en todos los almacenes, para traerla de otro local cuando aquí no
 * alcanza (`inventory.read`). Se consulta al momento: lo disponible cambia con cada venta.
 */
export function useVariantStockEverywhere(variantId: MaybeRefOrGetter<string | null>) {
  const api = useApi()
  return useQuery<SellableStock[], ApiProblem>({
    queryKey: computed(() => [QUERY_ROOT.inventory, 'stock', 'everywhere', toValue(variantId)]),
    queryFn: async ({ signal }) =>
      (
        await api<Page<SellableStock>>('/v1/admin/inventory/stock-items', {
          query: { variantId: toValue(variantId)!, pageSize: 100 },
          signal,
        })
      ).data,
    enabled: computed(() => !!toValue(variantId)),
    staleTime: 0,
  })
}

/**
 * Trae unidades de otro almacén a este, para venderlas aquí y que el cobro quede en el corte de este
 * local (`POST /v1/admin/inventory/transfers`, `inventory.transfer`, ADR-0172 de base-shop). Lleva
 * `Idempotency-Key`; al terminar se vuelven a consultar las existencias y la cotización.
 */
export function useBringStock() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation<BroughtStock, ApiProblem, { input: BringStockInput; idempotencyKey: string }>({
    mutationFn: ({ input, idempotencyKey }) =>
      api<BroughtStock>('/v1/admin/inventory/transfers', {
        method: 'POST',
        body: { ...input },
        idempotencyKey,
      }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: [QUERY_ROOT.inventory] }),
        qc.invalidateQueries({ queryKey: [...orderKeys.all, 'quote'] }),
      ]),
  })
}

/**
 * Datos de la tienda para el ticket (`GET /v1/admin/store-profile`, `orders.read`, API_SPEC §15.8).
 * Salen de la configuración de la API y solo cambian al reiniciarla.
 */
export function useStoreProfile() {
  const api = useApi()
  return useQuery<StoreProfile, ApiProblem>({
    queryKey: [QUERY_ROOT.orders, 'store-profile'],
    queryFn: ({ signal }) => api<StoreProfile>('/v1/admin/store-profile', { signal }),
    staleTime: 60 * 60 * 1000,
  })
}

/** Clientes activos y verificados para colocar el pedido a su nombre (`customers.read`). */
export function useBuyerSearch(q: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useQuery<Page<BuyerCustomer>, ApiProblem>({
    queryKey: computed(() => [QUERY_ROOT.customers, 'buyers', toValue(q)]),
    queryFn: ({ signal }) =>
      api<Page<BuyerCustomer>>('/v1/admin/identity/customers', {
        query: { q: toValue(q), status: 'ACTIVE', emailVerified: true, pageSize: 10 },
        signal,
      }),
    enabled: computed(() => toValue(q).trim().length >= 2),
    placeholderData: keepPreviousData,
  })
}

/** Detalle del cliente, con sus direcciones guardadas (solo en el detalle, API_SPEC §9). */
export function useBuyer(id: MaybeRefOrGetter<string | undefined>) {
  const api = useApi()
  return useQuery<BuyerCustomer, ApiProblem>({
    queryKey: computed(() => [QUERY_ROOT.customers, 'detail', toValue(id)]),
    queryFn: ({ signal }) =>
      api<BuyerCustomer>(`/v1/admin/identity/customers/${toValue(id)}`, { signal }),
    enabled: computed(() => !!toValue(id)),
  })
}

/**
 * Datos personales de una orden bloqueada (API_SPEC §15.7). Se auditan con el motivo: no se guardan
 * en cache y quien los muestra los descarta al cerrar.
 */
export function useBlockedData(id: MaybeRefOrGetter<string>) {
  const api = useApi()
  return useMutation<BlockedOrderData, ApiProblem, string>({
    mutationFn: (reason) =>
      api<BlockedOrderData>(`${BASE}/${toValue(id)}/blocked-data`, {
        method: 'POST',
        body: { reason },
      }),
  })
}

/**
 * Las variantes de precio libre (ADR-0171 de base-shop, D-098): de los productos publicados con
 * `openPrice`, que solo se venden en la tienda. Se leen del catálogo (`catalog.read`) para ofrecer
 * "Artículo sin registrar" en la venta; son pocas (una por tipo de artículo), así que basta una página.
 */
export function useOpenPriceVariants(enabled: MaybeRefOrGetter<boolean>) {
  const api = useApi()
  return useQuery<OpenPriceVariant[], ApiProblem>({
    queryKey: [QUERY_ROOT.orders, 'open-price-variants'],
    queryFn: async ({ signal }) => {
      const page = await api<Page<OpenPriceProduct>>('/v1/admin/catalog/products', {
        query: { openPrice: true, status: 'PUBLISHED', pageSize: 100 },
        signal,
      })
      return page.data.flatMap((product) =>
        product.variants
          .filter((v) => v.status === 'ACTIVE')
          .map((v) => ({
            variantId: v.id,
            sku: v.sku,
            productTitle: product.title,
            label: Object.values(v.options).join(' / ') || product.title,
          })),
      )
    },
    enabled: computed(() => toValue(enabled)),
    staleTime: 5 * 60_000,
  })
}

/** Páginas de líneas de precio libre que se leen como máximo para un listado (100 por página). */
const OPEN_PRICE_NOTE_PAGES = 5

/**
 * Qué se vendió en las líneas de precio libre de las ventas de mostrador de una página del listado
 * de pedidos, por pedido (D-109). El listado no trae líneas: se leen de
 * `GET …/orders/open-price-lines` (`orders.read`, ADR-0171) en el rango de fechas de esas ventas, de
 * 100 en 100 y hasta 500 líneas, y se quedan las de los pedidos de la página.
 */
export function useOpenPriceNotes(
  orders: MaybeRefOrGetter<AdminOrderSummary[]>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  const api = useApi()
  const store = computed(() => toValue(orders).filter((o) => o.channel === 'STORE'))
  const range = computed(() => {
    const dates = store.value.map((o) => o.placedAt).sort()
    return dates.length ? { placedFrom: dates[0]!, placedTo: dates.at(-1)! } : null
  })
  const query = useQuery<OpenPriceLine[], ApiProblem>({
    queryKey: computed(() => [QUERY_ROOT.orders, 'open-price-notes', range.value]),
    queryFn: async ({ signal }) => {
      const lines: OpenPriceLine[] = []
      for (let page = 1; page <= OPEN_PRICE_NOTE_PAGES; page++) {
        const result = await api<Page<OpenPriceLine>>(`${BASE}/open-price-lines`, {
          query: { ...range.value, page, pageSize: 100 },
          signal,
        })
        lines.push(...result.data)
        if (page >= result.meta.totalPages) break
      }
      return lines
    },
    enabled: computed(() => toValue(enabled) && range.value !== null),
    placeholderData: keepPreviousData,
  })
  return computed(() => {
    const ids = new Set(store.value.map((o) => o.id))
    const notes = new Map<string, string[]>()
    for (const line of query.data.value ?? []) {
      if (!ids.has(line.orderId)) continue
      notes.set(line.orderId, [...(notes.get(line.orderId) ?? []), line.note])
    }
    return notes
  })
}

/**
 * La clase de conteo sugerida de cada producto por lo vendido en los últimos 90 días
 * (`GET /v1/admin/orders/count-class-suggestions`, `orders.read`, ADR-0173 de base-shop). Se aplica
 * en Catálogo: Catálogo no depende de las ventas.
 */
export function useCountClassSuggestions(enabled: MaybeRefOrGetter<boolean> = true) {
  const api = useApi()
  return useQuery<CountClassSuggestionList, ApiProblem>({
    queryKey: [...orderKeys.all, 'count-class-suggestions'],
    queryFn: ({ signal }) =>
      api<CountClassSuggestionList>(`${BASE}/count-class-suggestions`, { signal }),
    enabled: computed(() => toValue(enabled)),
  })
}
