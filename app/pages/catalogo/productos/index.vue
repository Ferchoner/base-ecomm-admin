<script setup lang="ts">
import type { TableColumn, TableRow } from '@nuxt/ui'
import { useBrands, useCategoryTree, useProducts } from '~/features/catalog/api'
import {
  PRODUCT_SORT_OPTIONS,
  PRODUCT_STATUS,
  PRODUCT_STATUS_OPTIONS,
  STORE_VISIBILITY,
} from '~/features/catalog/status'
import { flattenTree } from '~/features/catalog/tree'
import type { Product } from '~/features/catalog/types'
import { useListParams } from '~/shared/api/use-list-params'
import { isScanCode } from '~/shared/api/variant-lookup'
import { useVariantScan } from '~/shared/scanner/use-variant-scan'
import { useSessionStore } from '~/shared/auth/session.store'
import { COUNT_CLASS_OPTIONS } from '~/shared/status/count-class'
import { formatDateTime } from '~/shared/utils/dates'
import { useDebounced } from '~/shared/utils/debounce'

definePageMeta({ title: 'Productos', permission: 'catalog.read' })

const session = useSessionStore()
const canWrite = computed(() => session.can('catalog.write'))
const list = useListParams({
  filters: ['q', 'status', 'brandId', 'categoryId', 'storeOnly', 'countClass', 'sort'],
})
const filters = list.filters
const NO_CLASS = 'none'
/** En el filtro de canal, los productos de precio libre (`?openPrice=true`, ADR-0171). */
const OPEN_PRICE = 'open-price'

const search = ref(filters.value.q ?? '')
const debouncedSearch = useDebounced(search)
/** Al abrir lo escaneado, la búsqueda pendiente ya no debe cambiar la URL (cancelaría la navegación). */
let leaving = false
watch(debouncedSearch, (q) => {
  if (!leaving) void list.setFilter('q', q.trim() || undefined)
})

// Enter o el lector en el buscador: el código exacto abre el producto en su variante (§11.10).
const scan = useVariantScan({
  notFound: (code) => `Ninguna variante tiene el SKU o GTIN ${code}; abajo, lo que coincide.`,
  onFound: (v) => {
    leaving = true
    navigateTo({
      path: `/catalogo/productos/${v.product.id}`,
      query: { tab: 'variantes', variant: v.id },
    })
    return undefined
  },
})
watch(search, () => scan.clear())
async function onSearchEnter() {
  await list.setFilter('q', search.value.trim() || undefined)
  if (isScanCode(search.value)) await scan.scan(search.value)
}

const { data, isPending, error, refetch, isFetching } = useProducts(() => ({
  page: list.page.value,
  pageSize: list.pageSize.value,
  q: filters.value.q,
  status: filters.value.status,
  brandId: filters.value.brandId,
  categoryId: filters.value.categoryId,
  ...(filters.value.storeOnly === OPEN_PRICE
    ? { openPrice: 'true' }
    : { storeOnly: filters.value.storeOnly }),
  ...(filters.value.countClass === NO_CLASS
    ? { hasCountClass: 'false' }
    : { countClass: filters.value.countClass }),
  sort: filters.value.sort ?? '-updatedAt',
}))

// Filtros de marca y categoría: incluyen inactivas, porque un producto puede conservarlas.
const brandSearch = ref('')
const brandQuery = useDebounced(brandSearch)
const { data: brands } = useBrands(() => ({
  page: 1,
  pageSize: 50,
  sort: 'name',
  q: brandQuery.value.trim() || undefined,
}))
const brandOptions = computed(() =>
  (brands.value?.data ?? []).map((b) => ({ value: b.id, label: b.name })),
)
const { data: tree } = useCategoryTree()
const categoryOptions = computed(() =>
  flattenTree(tree.value ?? []).map(({ node, path }) => ({
    value: node.id,
    label: path.join(' › '),
  })),
)

const hasFilters = computed(
  () =>
    !!(
      filters.value.q ||
      filters.value.status ||
      filters.value.brandId ||
      filters.value.categoryId ||
      filters.value.storeOnly ||
      filters.value.countClass
    ),
)
function clearFilters() {
  search.value = ''
  list.resetFilters()
}

/** Filtro `storeOnly` del listado (API_SPEC §11.6, ADR-0165), más `openPrice` (ADR-0171). */
const STORE_ONLY_OPTIONS = [
  { value: 'true', label: 'Solo en tienda física' },
  { value: OPEN_PRICE, label: 'A precio libre' },
  { value: 'false', label: 'También en línea' },
]

/** Filtros `countClass` y `hasCountClass` (ADR-0173 de base-shop). */
const CLASS_FILTER_OPTIONS = [
  ...COUNT_CLASS_OPTIONS.map((o) => ({ value: o.value as string, label: `Clase ${o.label}` })),
  { value: 'none', label: 'Sin clase' },
]
const canSuggest = computed(() => session.can('orders.read'))

const columns: TableColumn<Product>[] = [
  { id: 'image', header: '' },
  { accessorKey: 'title', header: 'Producto' },
  { id: 'brand', header: 'Marca' },
  { accessorKey: 'status', header: 'Estado' },
  { accessorKey: 'storeVisibility', header: 'Tienda' },
  { id: 'variants', header: 'Variantes' },
  { accessorKey: 'countClass', header: 'Clase' },
  { accessorKey: 'updatedAt', header: 'Modificado' },
]

function mainImage(p: Product) {
  return [...p.images].sort((a, b) => a.position - b.position)[0]
}

function openRow(_: Event, row: TableRow<Product>) {
  navigateTo(`/catalogo/productos/${row.original.id}`)
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end gap-2">
      <UInput
        v-model="search"
        icon="i-lucide-search"
        placeholder="Buscar por título, SKU o GTIN"
        aria-label="Buscar productos"
        class="w-full sm:w-64"
        :loading="scan.pending.value"
        @keydown.enter.prevent="onSearchEnter"
      />
      <USelect
        :model-value="filters.status"
        :items="PRODUCT_STATUS_OPTIONS"
        placeholder="Todos los estados"
        aria-label="Filtrar por estado"
        class="w-full sm:w-40"
        @update:model-value="(v) => list.setFilter('status', v as string)"
      />
      <USelectMenu
        v-model:search-term="brandSearch"
        :model-value="filters.brandId"
        :items="brandOptions"
        value-key="value"
        label-key="label"
        ignore-filter
        placeholder="Todas las marcas"
        aria-label="Filtrar por marca"
        class="w-full sm:w-44"
        @update:model-value="(v: string) => list.setFilter('brandId', v)"
      />
      <USelectMenu
        :model-value="filters.categoryId"
        :items="categoryOptions"
        value-key="value"
        label-key="label"
        placeholder="Todas las categorías"
        aria-label="Filtrar por categoría"
        class="w-full sm:w-52"
        @update:model-value="(v: string) => list.setFilter('categoryId', v)"
      />
      <USelect
        :model-value="filters.storeOnly"
        :items="STORE_ONLY_OPTIONS"
        placeholder="Todos los canales"
        aria-label="Filtrar por canal de venta"
        class="w-full sm:w-48"
        @update:model-value="(v) => list.setFilter('storeOnly', v as string)"
      />
      <USelect
        :model-value="filters.countClass"
        :items="CLASS_FILTER_OPTIONS"
        placeholder="Cualquier clase de conteo"
        aria-label="Filtrar por clase de conteo"
        class="w-full sm:w-52"
        @update:model-value="(v) => list.setFilter('countClass', v as string)"
      />
      <USelect
        :model-value="filters.sort ?? '-updatedAt'"
        :items="PRODUCT_SORT_OPTIONS"
        aria-label="Ordenar"
        class="w-full sm:w-56"
        @update:model-value="
          (v) => list.setFilter('sort', v === '-updatedAt' ? undefined : (v as string))
        "
      />
      <UButton
        v-if="hasFilters"
        color="neutral"
        variant="ghost"
        icon="i-lucide-x"
        @click="clearFilters"
        >Limpiar</UButton
      >
      <div class="flex-1" />
      <UButton
        v-if="canSuggest"
        icon="i-lucide-chart-column"
        color="neutral"
        variant="outline"
        to="/catalogo/productos/clases"
        >Clases de conteo</UButton
      >
      <UButton
        v-if="canWrite"
        icon="i-lucide-file-up"
        color="neutral"
        variant="outline"
        to="/catalogo/productos/importar"
        >Cargar CSV</UButton
      >
      <UButton v-if="canWrite" icon="i-lucide-plus" to="/catalogo/productos/nuevo"
        >Nuevo producto</UButton
      >
    </div>

    <ScanResult
      :feedback="scan.feedback.value"
      :choices="scan.choices.value"
      @choose="scan.choose"
    />

    <QueryState
      :loading="isPending"
      :error="error"
      :empty="data?.data.length === 0"
      empty-title="No hay productos"
      :empty-description="hasFilters ? 'Prueba con otros filtros.' : undefined"
      @retry="refetch()"
    >
      <UTable
        :data="data?.data ?? []"
        :columns="columns"
        :loading="isFetching"
        class="rounded-md border border-default"
        :ui="{ tr: 'cursor-pointer' }"
        @select="openRow"
      >
        <template #image-cell="{ row }">
          <img
            v-if="mainImage(row.original)"
            :src="mainImage(row.original)!.url"
            alt=""
            loading="lazy"
            class="size-10 rounded object-cover"
          />
          <div v-else class="flex size-10 items-center justify-center rounded bg-elevated">
            <UIcon name="i-lucide-image-off" class="size-4 text-muted" />
          </div>
        </template>
        <template #title-cell="{ row }">
          <NuxtLink
            :to="`/catalogo/productos/${row.original.id}`"
            class="font-medium hover:underline"
            @click.stop
          >
            {{ row.original.title }}
          </NuxtLink>
          <div class="text-xs text-muted">{{ row.original.slug }}</div>
        </template>
        <template #brand-cell="{ row }">{{ row.original.brand?.name ?? '—' }}</template>
        <template #status-cell="{ row }">
          <StatusBadge :value="row.original.status" :styles="PRODUCT_STATUS" />
        </template>
        <template #storeVisibility-cell="{ row }">
          <StatusBadge :value="row.original.storeVisibility" :styles="STORE_VISIBILITY" />
          <UBadge
            v-if="row.original.openPrice"
            color="info"
            variant="subtle"
            label="Precio libre"
            class="ml-1"
          />
        </template>
        <template #variants-cell="{ row }">{{ row.original.variants.length }}</template>
        <template #countClass-cell="{ row }">
          <span v-if="row.original.countClass" class="font-medium">{{
            row.original.countClass
          }}</span>
          <span v-else class="text-muted">—</span>
        </template>
        <template #updatedAt-cell="{ row }">{{ formatDateTime(row.original.updatedAt) }}</template>
      </UTable>
      <ListPagination class="mt-3" :meta="data?.meta" @update:page="list.setPage" />
    </QueryState>
  </div>
</template>
