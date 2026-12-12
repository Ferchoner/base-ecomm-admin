import type { DropdownMenuItem } from '@nuxt/ui'

/**
 * Tema del backoffice (DECISIONS D-110): claro, oscuro o el del sistema operativo. Es del equipo, no
 * de la cuenta: el color mode de Nuxt UI lo guarda en este navegador (`localStorage`,
 * `nuxt-color-mode`) para todas las personas que lo usan, igual que el local del equipo (D-097).
 */
export type ThemePreference = 'system' | 'light' | 'dark'

export const THEME_OPTIONS: readonly { value: ThemePreference; label: string; icon: string }[] = [
  { value: 'system', label: 'Como el sistema', icon: 'i-lucide-monitor' },
  { value: 'light', label: 'Claro', icon: 'i-lucide-sun' },
  { value: 'dark', label: 'Oscuro', icon: 'i-lucide-moon' },
]

/** Un valor desconocido (guardado a mano o de otra versión) se trata como "Como el sistema". */
export function themeOption(preference: string) {
  return THEME_OPTIONS.find((o) => o.value === preference) ?? THEME_OPTIONS[0]!
}

/** Submenú "Tema" del menú de usuario: una opción marcada por cada tema. */
export function themeMenuItem(
  preference: string,
  select: (value: ThemePreference) => void,
): DropdownMenuItem {
  const current = themeOption(preference)
  return {
    label: 'Tema',
    icon: current.icon,
    children: THEME_OPTIONS.map((option) => ({
      label: option.label,
      icon: option.icon,
      type: 'checkbox' as const,
      checked: option.value === current.value,
      onUpdateChecked: () => select(option.value),
    })),
  }
}
