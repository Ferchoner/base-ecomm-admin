<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { notifyProblem, notifySuccess } from '~/shared/api/feedback'
import type { ApiProblem } from '~/shared/api/problem'
import { useSessionStore } from '~/shared/auth/session.store'
import { PAYMENT_METHOD } from '~/shared/status/sales'
import { formatMoney } from '~/shared/utils/money'
import { problemFieldErrors } from '~/shared/utils/form-errors'
import {
  useChangeWorkOrderStatus,
  useHandOverSale,
  usePayWorkOrderSales,
  useReloadWorkOrder,
} from '../api'
import { collectSchema } from '../schemas'
import type { CollectForm } from '../schemas'
import { deliveryPlan, saleBalance } from '../status'
import type { WorkOrder } from '../types'

/**
 * Cobrar y entregar en un paso (API_SPEC §25.13, ADR-0174): cobra todas las ventas pendientes de la
 * orden de trabajo con un comprobante y un método, o ninguna; espera a verlas pagadas (§2.5), las
 * entrega en la tienda y marca la orden entregada. Cada paso se envía una vez: si uno falla, se
 * muestra y se vuelve a intentar a mano, desde lo que falte.
 */
const props = defineProps<{ workOrder: WorkOrder }>()
const open = defineModel<boolean>('open', { required: true })

const session = useSessionStore()
const canPay = computed(() => session.can('payments.manage'))
const canHandOver = computed(() => session.can('orders.place'))
const plan = computed(() => deliveryPlan(props.workOrder))
// Con abonos se cobra el saldo de cada venta (API_SPEC §25.13, §16.7).
const toPayTotal = computed(() => plan.value.toPay.reduce((t, s) => t + saleBalance(s).amount, 0))
const METHODS = Object.entries(PAYMENT_METHOD).map(([value, label]) => ({ value, label }))

const state = reactive<CollectForm>({ reference: '', method: 'CASH', note: '', deliver: true })
const form = useTemplateRef('form')
const problem = ref<ApiProblem | null>(null)
const messages = ref<string[]>([])
const step = ref<'idle' | 'paying' | 'waiting' | 'handing-over' | 'delivering'>('idle')
const busy = computed(() => step.value !== 'idle')

const pay = usePayWorkOrderSales(() => props.workOrder.id)
const handOver = useHandOverSale()
const deliver = useChangeWorkOrderStatus(() => props.workOrder.id)
const reload = useReloadWorkOrder(() => props.workOrder.id)
const toast = useToast()

watch(open, (isOpen) => {
  if (!isOpen) return
  Object.assign(state, {
    reference: props.workOrder.folio,
    method: 'CASH',
    note: '',
    deliver: true,
  })
  problem.value = null
  messages.value = []
})

const STEP_TEXT: Record<string, string> = {
  paying: 'Registrando el pago…',
  waiting: 'Esperando a que las ventas queden pagadas…',
  'handing-over': 'Entregando las ventas…',
  delivering: 'Marcando la orden como entregada…',
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Lee la orden hasta ver pagadas estas ventas; cada una cambia en segundo plano (§2.5). */
async function waitUntilPaid(orderIds: string[]): Promise<WorkOrder> {
  let current = await reload()
  for (let i = 0; i < 20; i++) {
    const pending = current.sales.filter(
      (s) => orderIds.includes(s.orderId) && s.status === 'PENDING_PAYMENT',
    )
    if (pending.length === 0) return current
    await sleep(500)
    current = await reload()
  }
  return current
}

function explain(p: ApiProblem): string[] {
  if (p.type === 'manual-payments-disabled')
    return [
      'El pago en tienda está deshabilitado. Un superadministrador lo habilita en Administración > Pago en tienda.',
    ]
  if (p.type === 'invalid-state-transition')
    return [
      'Alguna venta ya se pagó, venció o cambió mientras tanto, o la orden ya se cerró. No se cobró nada: revisa las ventas e intenta de nuevo.',
    ]
  return []
}

async function onSubmit(event: FormSubmitEvent<CollectForm>) {
  problem.value = null
  messages.value = []
  const data = event.data
  let current = props.workOrder
  try {
    const toPay = plan.value.toPay.map((s) => s.orderId)
    if (toPay.length > 0) {
      step.value = 'paying'
      await pay.mutateAsync({
        reference: data.reference,
        method: data.method,
        ...(data.note ? { note: data.note } : {}),
        version: current.version,
      })
      step.value = 'waiting'
      current = await waitUntilPaid(toPay)
      if (current.sales.some((s) => toPay.includes(s.orderId) && s.status === 'PENDING_PAYMENT')) {
        notifySuccess(
          toast,
          'Pago registrado',
          'Las ventas tardan en verse pagadas. Entrégalas en un momento desde aquí mismo.',
        )
        open.value = false
        return
      }
    }
    if (!data.deliver) {
      notifySuccess(toast, 'Pago registrado')
      open.value = false
      return
    }
    if (canHandOver.value) {
      step.value = 'handing-over'
      for (const sale of deliveryPlan(current).toHandOver) await handOver.mutateAsync(sale.orderId)
    }
    step.value = 'delivering'
    current = await reload()
    await deliver.mutateAsync({ status: 'DELIVERED', version: current.version })
    notifySuccess(toast, `Orden ${current.folio} entregada`)
    open.value = false
  } catch (e) {
    const p = e as ApiProblem
    if (p.type === 'version-conflict') {
      notifyProblem(toast, p)
      open.value = false
      return
    }
    const { fieldErrors, otherMessages } = problemFieldErrors(p, ['reference', 'method', 'note'])
    form.value?.setErrors(fieldErrors)
    messages.value = [...otherMessages, ...explain(p)]
    if (fieldErrors.length === 0 || messages.value.length > 0) problem.value = p
  } finally {
    step.value = 'idle'
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="
      plan.toPay.length > 0 ? `Cobrar y entregar ${workOrder.folio}` : `Entregar ${workOrder.folio}`
    "
    :dismissible="!busy"
  >
    <template #body>
      <UForm
        id="collect-deliver-form"
        ref="form"
        :schema="collectSchema"
        :state="state"
        :validate-on="['input', 'change']"
        class="space-y-4"
        @submit="onSubmit"
      >
        <ProblemAlert v-if="problem" :problem="problem" :messages="messages" />

        <template v-if="plan.toPay.length > 0">
          <ul class="divide-y divide-default text-sm" aria-label="Ventas por cobrar">
            <li
              v-for="sale in plan.toPay"
              :key="sale.orderId"
              class="flex items-center justify-between py-1.5"
            >
              <span class="font-mono">{{ sale.publicCode }}</span>
              <span class="tabular-nums">
                <span v-if="sale.paidAmount.amount > 0" class="text-xs text-muted"
                  >Abonado {{ formatMoney(sale.paidAmount) }} · saldo
                </span>
                {{ formatMoney(saleBalance(sale)) }}
              </span>
            </li>
          </ul>
          <div class="flex items-center justify-between text-base font-semibold">
            <span>Total a cobrar</span>
            <span class="tabular-nums" data-testid="collect-total">{{
              formatMoney({ amount: toPayTotal, currency: 'MXN' })
            }}</span>
          </div>
          <UAlert
            v-if="!canPay"
            color="warning"
            variant="subtle"
            icon="i-lucide-ban"
            title="No puedes registrar pagos"
            description="Hace falta el permiso de pagos (payments.manage). Pídeselo al administrador en Roles."
          />
          <UFormField label="Cómo se cobró" name="method" required>
            <USelect v-model="state.method" :items="METHODS" class="w-full" />
          </UFormField>
          <UFormField
            label="Comprobante"
            name="reference"
            required
            help="Va en el pago de cada venta. Por defecto, el folio de la orden."
          >
            <UInput v-model="state.reference" :maxlength="100" class="w-full" />
          </UFormField>
          <UFormField label="Nota" name="note" help="Opcional. Queda en la auditoría.">
            <UTextarea v-model="state.note" :maxlength="500" autoresize class="w-full" />
          </UFormField>
        </template>
        <p v-else class="text-sm text-muted">
          No tiene ventas por cobrar. Se entregan sus ventas pagadas y se marca la orden como
          entregada.
        </p>

        <UCheckbox
          v-if="plan.toPay.length > 0"
          v-model="state.deliver"
          label="Entregar las ventas y marcar la orden como entregada"
          description="Es un estado final: después ya no cambian sus datos ni sus ventas."
        />
        <p v-if="busy" class="text-sm text-muted" role="status">{{ STEP_TEXT[step] }}</p>
      </UForm>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" :disabled="busy" @click="open = false"
          >Volver</UButton
        >
        <UButton
          type="submit"
          form="collect-deliver-form"
          icon="i-lucide-hand-coins"
          :loading="busy"
          :disabled="plan.toPay.length > 0 && !canPay"
          >{{
            plan.toPay.length === 0 ? 'Entregar' : state.deliver ? 'Cobrar y entregar' : 'Cobrar'
          }}</UButton
        >
      </div>
    </template>
  </UModal>
</template>
