<script setup lang="ts">
import { THEME_OPTIONS, themeOption } from '~/shared/ui/theme'
import type { ThemePreference } from '~/shared/ui/theme'

const colorMode = useColorMode()
const items = THEME_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
  description:
    o.value === 'system' ? 'Cambia solo cuando el equipo pasa a modo oscuro.' : undefined,
}))
const value = computed<ThemePreference>({
  get: () => themeOption(colorMode.preference).value,
  set: (v) => (colorMode.preference = v),
})
</script>

<template>
  <UCard>
    <template #header>
      <h2 class="font-semibold">Tema de este equipo</h2>
      <p class="text-sm text-muted">
        Se guarda en este navegador para todas las cuentas que lo usan, no en tu usuario. También se
        cambia desde tu nombre, abajo en el menú.
      </p>
    </template>
    <URadioGroup v-model="value" :items="items" orientation="horizontal" legend="Tema" />
  </UCard>
</template>
