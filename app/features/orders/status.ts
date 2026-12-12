import type { Money } from '~/shared/api/types'
import type { OrderStatus } from '~/shared/status/sales'
import type { AdminOrder, RestockReason } from './types'

export const ORDER_SORT_OPTIONS = [
  { value: '-placedAt', label: 'Más recientes' },
  { value: 'placedAt', label: 'Más antiguos' },
  { value: '-grandTotal', label: 'Total: mayor a menor' },
  { value: 'grandTotal', label: 'Total: menor a mayor' },
  { value: '-orderNumber', label: 'Número: mayor a menor' },
  { value: 'orderNumber', label: 'Número: menor a mayor' },
]

export const GUEST_OPTIONS = [
  { value: 'false', label: 'Solo clientes' },
  { value: 'true', label: 'Solo invitados' },
]

/** `channel` de `GET /v1/admin/orders` (API_SPEC §15.7, ADR-0161). */
export const CHANNEL_OPTIONS = [
  { value: 'ONLINE', label: 'En línea' },
  { value: 'STORE', label: 'En tienda' },
]

/**
 * Estados desde los que la API documenta cada acción (API_SPEC §15.7, §16.4, §14.3). Solo deciden
 * qué botón se ofrece; si la API la rechaza, se muestra su 409.
 */
export const ORDER_ACTIONS = {
  cancel: ['PENDING_PAYMENT', 'PAID', 'AWAITING_MANUAL_FULFILLMENT'],
  manualCapture: ['PENDING_PAYMENT', 'EXPIRED'],
  retryFulfillment: ['AWAITING_MANUAL_FULFILLMENT'],
  reorder: ['CANCELLED', 'REFUNDED'],
} as const satisfies Record<string, readonly OrderStatus[]>

export type OrderAction = keyof typeof ORDER_ACTIONS

export function canRun(action: OrderAction, status: string): boolean {
  return (ORDER_ACTIONS[action] as readonly string[]).includes(status)
}

/**
 * Lo abonado a una venta que todavía no se cobra completa (API_SPEC §16.7, ADR-0174 de base-shop):
 * el pago sigue PENDING con lo abonado en `capturedAmount`. `null` sin abonos.
 */
export function depositsOf(order: AdminOrder): Money | null {
  const p = order.payment
  return p && p.status === 'PENDING' && p.capturedAmount.amount > 0 ? p.capturedAmount : null
}

/** Lo que falta por cobrar de una venta sin pagar: su total menos lo abonado. */
export function balanceOf(order: AdminOrder): Money {
  const deposits = depositsOf(order)
  return {
    amount: order.grandTotal.amount - (deposits?.amount ?? 0),
    currency: order.grandTotal.currency,
  }
}

/** Solo una venta de mostrador (`IN_STORE`) que espera su pago acepta abonos (API_SPEC §16.7). */
export function takesPartialPayments(order: AdminOrder): boolean {
  return order.fulfillment === 'IN_STORE' && order.status === 'PENDING_PAYMENT'
}

/** Cancelar desde PAID o AWAITING_MANUAL_FULFILLMENT inicia el reembolso total (ADR-0051). */
export function cancelStartsRefund(status: string): boolean {
  return status === 'PAID' || status === 'AWAITING_MANUAL_FULFILLMENT'
}

/**
 * Motivo del reintegro que la orden admite (API_SPEC §15.7): cancelada o reembolsada con el stock
 * confirmado (tuvo pago), o con el envío devuelto. `null` si no admite ninguno.
 */
export function restockReason(order: AdminOrder): RestockReason | null {
  if (order.shipment?.status === 'RETURNED') return 'SHIPMENT_RETURNED'
  if ((order.status === 'CANCELLED' || order.status === 'REFUNDED') && order.paidAt)
    return 'ORDER_CANCELLED'
  return null
}

export const RESTOCK_REASON_LABEL: Record<RestockReason, string> = {
  ORDER_CANCELLED: 'Orden cancelada',
  SHIPMENT_RETURNED: 'Envío devuelto',
}

/** Por qué no aplica un cupón: `reason` de 409 `coupon-not-applicable` (API_SPEC §26.8). */
export const COUPON_REASON: Record<string, string> = {
  unavailable: 'No hay un cupón vigente con ese código para la tienda física.',
  minimumNotMet: 'La compra no alcanza el mínimo del cupón.',
  noEligibleLines: 'El cupón no aplica a ninguno de estos productos.',
  exhausted: 'El cupón ya no tiene usos disponibles.',
  alreadyUsed: 'Este comprador ya usó el cupón.',
  buyerRequired: 'Este cupón es de una vez por cliente: registra los datos del comprador.',
}

export function couponProblemMessage(reason: unknown): string {
  return COUPON_REASON[String(reason)] ?? 'El cupón no aplica a esta compra.'
}
