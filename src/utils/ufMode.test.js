import { describe, it, expect } from 'vitest'
import { isUfCompany, ufFreePeriod, UF_FREE_MONTHS } from './ufMode'

const uf = { id: 'c1', name: 'Solkraft UF', isUf: true }
const vanligt = { id: 'c2', name: 'Nordström Konsult AB' }

describe('isUfCompany', () => {
  it('bara företag som faktiskt är märkta som UF', () => {
    expect(isUfCompany(uf)).toBe(true)
    expect(isUfCompany(vanligt)).toBe(false)
    expect(isUfCompany(null)).toBe(false)
    expect(isUfCompany(undefined)).toBe(false)
  })
})

describe('ufFreePeriod', () => {
  it('räknar i hela månader från startdagen', () => {
    const p = ufFreePeriod('2026-01-15T09:00:00', new Date('2026-01-15T09:00:00'))
    expect(p.known).toBe(true)
    expect(p.endsAt.getMonth()).toBe(new Date('2026-01-15').getMonth() + UF_FREE_MONTHS)
    expect(p.expired).toBe(false)
  })

  it('sista dagen är fortfarande inte utgången', () => {
    // Dagar kvar räknas mellan kalenderdagar — annars visas "0 dagar
    // kvar" och expired=true redan under sista dygnet.
    const p = ufFreePeriod('2026-01-15T09:00:00', new Date('2026-04-15T23:00:00'))
    expect(p.daysLeft).toBe(0)
    expect(p.expired).toBe(false)
  })

  it('dagen efter är utgången', () => {
    const p = ufFreePeriod('2026-01-15T09:00:00', new Date('2026-04-16T00:30:00'))
    expect(p.expired).toBe(true)
  })

  it('saknad starttid låser inte ute någon', () => {
    const p = ufFreePeriod(null, new Date())
    expect(p.known).toBe(false)
    expect(p.expired).toBe(false)
  })

  it('oläsbar starttid låser inte heller ute någon', () => {
    expect(ufFreePeriod('inte-ett-datum', new Date()).expired).toBe(false)
  })
})
