<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { notifyProblem, notifySuccess } from '~/shared/api/feedback'
import { keepsIdempotencyKey } from '~/shared/api/problem'
import type { ApiProblem } from '~/shared/api/problem'
import { BACKGROUND_NOTICE } from '~/shared/api/query-roots'
import { problemFieldErrors } from '~/shared/utils/form-errors'
import { PESOS_PATTERN, formatMoney, pesosTextToCents } from '~/shared/utils/money'
import { PAYMENT_METHOD } from '~/shared/status/sales'
import { useManualPaymentSettings, usePartialPayment } from '../api'
import { partialPaymentSchema } from '../schemas'
import type { PartialPaymentForm } from '../schemas'
import { balanceOf, depositsOf } from '../status'
import type { AdminOrder } from '../types'

/**
 * Registrar un abono (anticipo o pago parcial) de una venta de mostrador (API_SPEC §16.7, D-111). El
 * que completa el total cobra la venta; mientras tanto la venta queda apartada y no vence.
 */
const props = defineProps<{ order: AdminOrder }>()
const open = defineModel<boolean>('open', { required: true })

const balance = computed(() => balanceOf(props.order))
const deposits = computed(() => depositsOf(props.order))
const schema = computed(() => partialPaymentSchema(balance.value.amount))
const state = reactive<PartialPaymentForm>({
  amount: '',
  reference: '',
  method: 'CASH',
  note: '',
})
const form = useTemplateRef('form')
const problem = ref<ApiProblem | null>(null)
const pay = usePartialPayment(() => props.order.id)
const toast = useToast()

// Una llave por solicitud: si el usuario reintenta tras un error de red, la API no cobra dos veces.
let idempotencyKey = crypto.randomUUID()

watch(open, (isOpen) => {
  if (!isOpen) return
  Object.assign(state, { amount: '', reference: '', method: 'CASH', note: '' })
  problem.value = null
  idempotencyKey = crypto.randomUUID()
})
watch(
  () => ({ ...state }),
  () => (idempotencyKey = crypto.randomUUID()),
)

// Se avisa antes de enviar si el pago manual está deshabilitado (API_SPEC §16.6); la API decide.
const settings = useManualPaymentSettings(open)
const disabled = computed(() => settings.data.value?.manualPaymentsEnabled === false)
const DISABLED_TEXT =
  'El pago en tienda está deshabilitado. Un superadministrador lo habilita en Administración > Pago en tienda.'
const METHODS = Object.entries(PAYMENT_METHOD).map(([value, label]) => ({ value, label }))

/** Lo que quedaría por cobrar con el monto escrito, si es válido. */
const remaining = computed(() => {
  const cents = PESOS_PATTERN.test(state.amount.trim()) ? pesosTextToCents(state.amount) : 0
  return balance.value.amount - cents
})

async function onSubmit(event: FormSubmitEvent<PartialPaymentForm>) {
  problem.value = null
  const amount = pesosTextToCents(event.data.amount)
  // El saldo de antes: la respuesta actualiza el pedido, y con él `balance`.
  const before = balance.value
  try {
    await pay.mutateAsync({
      input: {
        amount,
        reference: event.data.reference,
        ...(event.data.method ? { method: event.data.method } : {}),
        ...(event.data.note ? { note: event.data.note } : {}),
      },
      idempotencyKey,
    })
    const rest = { amount: before.amount - amount, currency: before.currency }
    notifySuccess(
      toast,
      rest.amount === 0 ? 'Venta cobrada' : 'Abono registrado',
      rest.amount === 0 ? BACKGROUND_NOTICE : `Queda por cobrar ${formatMoney(rest)}.`,
    )
    open.value = false
  } catch (e) {
    if (!keepsIdempotencyKey(e)) idempotencyKey = crypto.randomUUID()
    const p = e as ApiProblem
    if (p.type === 'invalid-state-transition') {
      notifyProblem(toast, p)
      open.value = false
      return
    }
    if (p.type === 'manual-payments-disabled') void settings.refetch()
    const { fieldErrors, otherMessages } = problemFieldErrors(p, [
      'amount',
      'reference',
      'method',
      'note',
    ])
    form.value?.setErrors(fieldErrors)
    if (fieldErrors.length === 0 || otherMessages.length > 0) problem.value = p
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Registrar abono"
    :description="`Pedido ${order.publicCode} · Total ${formatMoney(order.grandTotal)}`"
  >
    <template #body>
      <UForm
        id="partial-payment-form"
        ref="form"
        :schema="schema"
        :state="state"
        :validate-on="['input', 'change']"
        class="space-y-4"
        @submit="onSubmit"
      >
        <ProblemAlert v-if="problem" :problem="problem" />
        <UAlert
          v-else-if="disabled"
          color="warning"
          variant="subtle"
          icon="i-lucide-ban"
          title="Pago en tienda deshabilitado"
          :description="DISABLED_TEXT"
        />
        <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt class="text-muted">Total</dt>
          <dd class="text-right">{{ formatMoney(order.grandTotal) }}</dd>
          <dt class="text-muted">Abonado</dt>
          <dd class="text-right">{{ formatMoney(deposits ?? { amount: 0, currency: 'MXN' }) }}</dd>
          <dt class="font-medium">Saldo</dt>
          <dd class="text-right font-medium">{{ formatMoney(balance) }}</dd>
        </dl>
        <p class="text-sm text-muted">
          La venta queda apartada y no vence hasta que se cobre el resto o se cancele. El abono que
          completa el total cobra la venta.
        </p>
        <UFormField label="Monto del abono" name="amount" required help="En pesos.">
          <UInput
            v-model="state.amount"
            inputmode="decimal"
            placeholder="0.00"
            class="w-full"
            autofocus
          >
            <template #leading><span class="text-muted">$</span></template>
          </UInput>
          <template v-if="remaining >= 0 && state.amount" #hint>
            Quedan {{ formatMoney({ amount: remaining, currency: balance.currency }) }}
          </template>
        </UFormField>
        <UFormField
          label="Comprobante"
          name="reference"
          required
          help="Por ejemplo, el número de ticket de la tienda."
        >
          <UInput v-model="state.reference" :maxlength="100" class="w-full" />
        </UFormField>
        <UFormField label="Cómo se cobró" name="method">
          <USelect v-model="state.method" :items="METHODS" class="w-full" />
        </UFormField>
        <UFormField label="Nota" name="note" help="Opcional. Queda en la auditoría.">
          <UTextarea v-model="state.note" :maxlength="500" autoresize class="w-full" />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="open = false">Cancelar</UButton>
        <UButton
          type="submit"
          form="partial-payment-form"
          :loading="pay.isPending.value"
          :disabled="disabled"
          >Registrar abono</UButton
        >
      </div>
    </template>
  </UModal>
</template>
