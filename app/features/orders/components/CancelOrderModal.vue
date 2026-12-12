<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { notifyProblem, notifySuccess } from '~/shared/api/feedback'
import type { ApiProblem } from '~/shared/api/problem'
import { problemFieldErrors } from '~/shared/utils/form-errors'
import { useCancelOrder } from '../api'
import { cancelSchema } from '../schemas'
import type { CancelForm } from '../schemas'
import { formatMoney } from '~/shared/utils/money'
import { cancelStartsRefund, depositsOf } from '../status'
import type { AdminOrder } from '../types'

/** Cancelar una orden (API_SPEC §15.7). */
const props = defineProps<{
  order: AdminOrder
  canRestock: boolean
  /** `payments.manage`: decidir si se devuelven los abonos (API_SPEC §15.7, ADR-0174 de base-shop). */
  canDecideDeposits: boolean
}>()
const open = defineModel<boolean>('open', { required: true })

const state = reactive<CancelForm>({ reason: '', restock: false, deposits: undefined })
const form = useTemplateRef('form')
const problem = ref<ApiProblem | null>(null)
const cancel = useCancelOrder(() => props.order.id)
const toast = useToast()

watch(open, (isOpen) => {
  if (!isOpen) return
  Object.assign(state, { reason: '', restock: false, deposits: undefined })
  problem.value = null
})

// `restock` solo en PAID y con `inventory.write` (ADR-0052).
const offerRestock = computed(() => props.order.status === 'PAID' && props.canRestock)
const refund = computed(() => cancelStartsRefund(props.order.status))
// Una venta con abonos exige decidir si se devuelven, y solo con `payments.manage`.
const deposits = computed(() => depositsOf(props.order))
const DEPOSIT_CHOICES = [
  {
    value: 'refund',
    label: 'Devolver lo abonado',
    description: 'Se inicia el reembolso; el pedido pasa a Reembolsado al registrarlo en Pagos.',
  },
  {
    value: 'keep',
    label: 'La tienda conserva lo abonado',
    description: 'No se devuelve nada y el pedido queda cancelado.',
  },
]
const blocked = computed(() => !!deposits.value && !props.canDecideDeposits)

async function onSubmit(event: FormSubmitEvent<CancelForm>) {
  problem.value = null
  if (deposits.value && !event.data.deposits) {
    form.value?.setErrors([{ name: 'deposits', message: 'Elige si se devuelve lo abonado.' }])
    return
  }
  const refundDeposits = deposits.value ? event.data.deposits === 'refund' : undefined
  try {
    await cancel.mutateAsync({
      reason: event.data.reason,
      version: props.order.version,
      ...(offerRestock.value && event.data.restock ? { restock: true } : {}),
      ...(refundDeposits === undefined ? {} : { refundDeposits }),
    })
    notifySuccess(
      toast,
      'Pedido cancelado',
      refund.value
        ? 'Se inició el reembolso total del pago.'
        : refundDeposits
          ? 'Se inició el reembolso de lo abonado.'
          : undefined,
    )
    open.value = false
  } catch (e) {
    const p = e as ApiProblem
    if (p.type === 'version-conflict') {
      notifyProblem(toast, p)
      open.value = false
      return
    }
    const { fieldErrors, otherMessages } = problemFieldErrors(p, ['reason', 'deposits'], {
      refundDeposits: 'deposits',
    })
    form.value?.setErrors(fieldErrors)
    if (fieldErrors.length === 0 || otherMessages.length > 0) problem.value = p
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="`Cancelar el pedido ${order.publicCode}`">
    <template #body>
      <UForm
        id="cancel-order-form"
        ref="form"
        :schema="cancelSchema"
        :state="state"
        :validate-on="['input', 'change']"
        class="space-y-4"
        @submit="onSubmit"
      >
        <ProblemAlert v-if="problem" :problem="problem" />
        <UAlert
          v-if="refund"
          color="warning"
          variant="subtle"
          icon="i-lucide-undo-2"
          title="Se inicia el reembolso total"
          description="El pedido ya está pagado: al cancelarlo se inicia el reembolso de todo lo cobrado y se cancela su envío."
        />
        <p v-else class="text-sm text-muted">
          Se libera el stock apartado y se cancela el pago iniciado.
        </p>
        <template v-if="deposits">
          <UAlert
            v-if="blocked"
            color="warning"
            variant="subtle"
            icon="i-lucide-lock"
            title="La venta tiene abonos"
            :description="`Se abonaron ${formatMoney(deposits)}. Solo quien registra pagos decide si se devuelven: pídele que la cancele.`"
          />
          <UFormField
            v-else
            :label="`La venta tiene ${formatMoney(deposits)} abonados`"
            name="deposits"
            required
          >
            <URadioGroup v-model="state.deposits" :items="DEPOSIT_CHOICES" />
          </UFormField>
        </template>
        <UFormField label="Motivo" name="reason" required help="Hasta 500 caracteres.">
          <UTextarea v-model="state.reason" :maxlength="500" autoresize class="w-full" />
        </UFormField>
        <UCheckbox
          v-if="offerRestock"
          v-model="state.restock"
          name="restock"
          label="Reintegrar todas las unidades al inventario"
          description="Vuelven a estar disponibles para la venta."
        />
      </UForm>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="open = false">Volver</UButton>
        <UButton
          type="submit"
          form="cancel-order-form"
          color="error"
          :loading="cancel.isPending.value"
          :disabled="blocked"
          >Cancelar pedido</UButton
        >
      </div>
    </template>
  </UModal>
</template>
