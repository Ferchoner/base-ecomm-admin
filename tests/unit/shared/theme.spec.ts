import { describe, expect, it, vi } from 'vitest'
import { THEME_OPTIONS, themeMenuItem, themeOption } from '~/shared/ui/theme'

describe('tema del equipo', () => {
  it('ofrece sistema, claro y oscuro', () => {
    expect(THEME_OPTIONS.map((o) => o.value)).toEqual(['system', 'light', 'dark'])
  })

  it('un valor desconocido se trata como "Como el sistema"', () => {
    expect(themeOption('sepia').value).toBe('system')
    expect(themeOption('dark').value).toBe('dark')
  })

  it('el submenú marca solo el tema actual y elige el que se toca', () => {
    const select = vi.fn()
    const item = themeMenuItem('dark', select)
    expect(item.label).toBe('Tema')
    expect(item.icon).toBe('i-lucide-moon')
    const children = item.children as {
      label: string
      checked: boolean
      onUpdateChecked: (v: boolean) => void
    }[]
    expect(children.map((c) => [c.label, c.checked])).toEqual([
      ['Como el sistema', false],
      ['Claro', false],
      ['Oscuro', true],
    ])
    children[1]!.onUpdateChecked(true)
    expect(select).toHaveBeenCalledWith('light')
  })
})
