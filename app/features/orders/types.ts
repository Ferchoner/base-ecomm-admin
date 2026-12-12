import type { Page, Schemas } from '~/shared/api/types'

export type AdminOrder = Schemas['AdminOrderDto']
export type AdminOrderSummary = Schemas['AdminOrderSummaryDto']
export type OrderPage = Page<AdminOrderSummary>
/** Una línea cobrada a precio libre en la tienda física (`GET …/orders/open-price-lines`, ADR-0171). */
export type OpenPriceLine = Schemas['OpenPriceLineDto']
export type OrderLine = Schemas['AdminOrderLineDto']
export type StatusHistoryEntry = Schemas['StatusHistoryEntryDto']
export type CancelOrderInput = Schemas['CancelOrderDto']
export type ManualCaptureInput = Schemas['ManualCaptureDto']
/** Un abono de una venta de mostrador (API_SPEC §16.7, ADR-0174 de base-shop). */
export type PartialPaymentInput = Schemas['PartialPaymentDto']
export type RestockInput = Schemas['RestockOrderDto']
export type RestockReason = RestockInput['reasonCode']
export type RestockResult = Schemas['RestockDto']
export type BlockedOrderData = Schemas['BlockedOrderDataDto']
/** Datos de la tienda para el ticket (API_SPEC §15.8). */
export type StoreProfile = Schemas['StoreProfileDto']
export type WarehouseOption = Schemas['WarehouseDto']
export type ManualPaymentSettings = Schemas['PaymentSettingsDto']

// Pedidos en la tienda física (API_SPEC §15.7, UC-ORD-12 a 14, ADR-0161).
export type StaffQuoteInput = Schemas['StaffQuoteDto']
export type StaffOrderInput = Schemas['PlaceStaffOrderDto']
export type StaffOrderLine = Schemas['StaffOrderLineDto']
export type OrderFulfillment = NonNullable<StaffQuoteInput['fulfillment']>
export type StaffQuote = Schemas['CheckoutQuoteDto']
export type StaffQuoteLine = Schemas['CheckoutQuoteLineDto']
/** Existencias por almacén para elegir variantes (`GET …/inventory/stock-items`, `inventory.read`). */
export type SellableStock = Schemas['StockItemDto']
/** "Traer del otro local" antes de vender (ADR-0172 de base-shop): un traslado con motivo `SALE`. */
export type BringStockInput = Schemas['CreateTransferDto']
export type BroughtStock = Schemas['TransferDto']
/** Cliente registrado a nombre de quien se coloca el pedido (`customers.read`). */
export type BuyerCustomer = Schemas['AdminCustomerDto']
export type BuyerAddress = Schemas['AddressDto']
export type ManualPaymentMethod = NonNullable<ManualCaptureInput['method']>
export type ReorderResult = Schemas['ReorderDto']

/** Filtros de `GET /v1/admin/orders` (API_SPEC §15.7). */
export interface OrderListParams {
  page: number
  pageSize: number
  q?: string
  status?: string
  customerId?: string
  guest?: boolean
  hasPendingRefund?: boolean
  placedFrom?: string
  placedTo?: string
  channel?: string
  placedBy?: string
  sort?: string
}

/** Línea del 409 `restock-not-allowed` (API_SPEC §15.7, T-161). */
export interface RestockConflictLine {
  orderLineId: string
  sold: number
  restocked: number
  requested: number
}

/** Un producto de precio libre del catálogo, con sus variantes (ADR-0171 de base-shop). */
export type OpenPriceProduct = Schemas['AdminProductDto']

/** Una variante de precio libre, lista para agregar a la venta (D-098). */
export interface OpenPriceVariant {
  variantId: string
  sku: string
  productTitle: string
  /** Sus opciones (por ejemplo, "Juego"), o el título del producto sin opciones. */
  label: string
}

/** La clase de conteo sugerida por las ventas de 90 días (UC-ORD-18, ADR-0173 de base-shop). */
export type CountClassSuggestion = Schemas['CountClassSuggestionDto']
export type CountClassSuggestionList = Schemas['CountClassSuggestionListDto']
