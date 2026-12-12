<script setup lang="ts">
import {
  PAYMENT_METHOD,
  PAYMENT_PROVIDER,
  PAYMENT_STATUS,
  REFUND_STATUS,
} from '~/shared/status/sales'
import { formatDateTime } from '~/shared/utils/dates'
import { formatMoney } from '~/shared/utils/money'
import type { OrderPayment } from '../types'

/**
 * Pago dentro del detalle de la orden (`AdminOrder.payment`, API_SPEC §8.9). Con abonos, el pago sigue
 * pendiente con lo abonado en `capturedAmount` y muestra el saldo y cada cobro (§16.7).
 */
const props = defineProps<{ payment: OrderPayment | null }>()

const partial = computed(
  () =>
    !!props.payment &&
    (props.payment.status === 'PENDING' || props.payment.status === 'CANCELLED') &&
    props.payment.capturedAmount.amount > 0,
)
const balance = computed(() =>
  props.payment
    ? {
        amount: props.payment.amount.amount - props.payment.capturedAmount.amount,
        currency: props.payment.amount.currency,
      }
    : null,
)
</script>

<template>
  <div v-if="payment" class="space-y-2 text-sm">
    <div class="flex flex-wrap items-center gap-2">
      <StatusBadge :value="payment.status" :styles="PAYMENT_STATUS" />
      <span class="text-muted">{{ PAYMENT_PROVIDER[payment.provider] ?? payment.provider }}</span>
    </div>
    <DetailList
      :items="[
        { label: 'Monto', value: formatMoney(payment.amount) },
        { label: partial ? 'Abonado' : 'Cobrado', value: formatMoney(payment.capturedAmount) },
        ...(partial && payment.status === 'PENDING'
          ? [{ label: 'Saldo', value: formatMoney(balance) }]
          : []),
        { label: 'Reembolsado', value: formatMoney(payment.refundedAmount) },
        { label: 'Fecha de cobro', value: formatDateTime(payment.capturedAt) },
        ...(payment.method
          ? [{ label: 'Cobrado con', value: PAYMENT_METHOD[payment.method] ?? payment.method }]
          : []),
        ...(payment.note ? [{ label: 'Nota del cobro', value: payment.note }] : []),
      ]"
    />
    <ol
      v-if="payment.collections.length > 1 || partial"
      class="space-y-1"
      aria-label="Cobros del pago"
    >
      <li
        v-for="(c, i) in payment.collections"
        :key="i"
        class="flex flex-wrap items-center gap-x-2 text-muted"
      >
        <span class="font-medium text-default">{{ formatMoney(c.amount) }}</span>
        <span>{{ formatDateTime(c.collectedAt) }}</span>
        <span v-if="c.method">· {{ PAYMENT_METHOD[c.method] ?? c.method }}</span>
        <span v-if="c.reference">· {{ c.reference }}</span>
      </li>
    </ol>
    <ul v-if="payment.refunds.length" class="space-y-1">
      <li v-for="r in payment.refunds" :key="r.id" class="flex flex-wrap items-center gap-2">
        <StatusBadge :value="r.status" :styles="REFUND_STATUS" />
        <span>{{ formatMoney(r.amount) }}</span>
        <span v-if="r.note" class="text-muted">· {{ r.note }}</span>
      </li>
    </ul>
    <UButton :to="`/pagos/${payment.id}`" color="neutral" variant="link" class="px-0" size="sm"
      >Ver el pago</UButton
    >
  </div>
  <p v-else class="text-sm text-muted">El comprador todavía no inicia el pago.</p>
</template>
