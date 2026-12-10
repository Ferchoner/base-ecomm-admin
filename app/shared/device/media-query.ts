/** Pantalla grande: el breakpoint `lg` de Tailwind (1024 px). */
export const LARGE_SCREEN = '(min-width: 1024px)'

/**
 * Si la pantalla cumple una media query, y se actualiza al cambiar el tamaño de la ventana. Sirve para
 * no pedir a la API datos que solo se muestran en pantallas grandes; para solo ocultar, basta CSS.
 */
export function useMediaQuery(query: string) {
  const list = typeof window !== 'undefined' ? window.matchMedia?.(query) : undefined
  const matches = ref(list?.matches ?? false)
  const update = (event: MediaQueryListEvent) => (matches.value = event.matches)
  list?.addEventListener('change', update)
  if (getCurrentScope()) onScopeDispose(() => list?.removeEventListener('change', update))
  return readonly(matches)
}
