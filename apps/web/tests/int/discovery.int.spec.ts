import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { directory } from '../../cf-worker/directory'
import registry from '../../deployed-artifacts/facilities.json'
import { FacilityDiscovery } from '../../src/components/FacilityDiscovery'
import { buildPlaces, type PlaceSource } from '../../src/utilities/places'
import { encodePlaces } from '../../src/utilities/placesFile'

// The real component against the real search Worker and the committed registry.
const placesFile = encodePlaces(buildPlaces(registry as unknown as PlaceSource[]).places)

// eslint-disable-next-line react/no-children-prop -- a .ts file has no JSX
const home = createElement(FacilityDiscovery, { hero: null, children: null })

let root: Root
let page: HTMLElement
let requests: Array<Record<string, unknown>>
let answerPosition: PositionCallback | null
let refusePosition: PositionErrorCallback | null | undefined

/** React shows an update only after act() ends, so look between short turns. */
const settle = async (check: () => void) => {
  for (const deadline = Date.now() + 20_000; ; ) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 25)))
    try {
      check()
      return
    } catch (error) {
      if (Date.now() > deadline) throw error
    }
  }
}
const button = (name: string) => {
  const found = [...page.querySelectorAll('button')].find((entry) =>
    entry.textContent?.startsWith(name),
  )
  if (!found) throw new Error(`no button ${name}`)
  return found
}
const tap = (name: string) => act(async () => button(name).click())
const listed = () => [...page.querySelectorAll('article h3')].map((entry) => entry.textContent)
const place = () => new URLSearchParams(window.location.search).get('place')

async function open(url: string) {
  window.history.replaceState(null, '', url)
  await act(async () => root.render(home))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.stubGlobal('fetch', async (url: string, init?: { body: string }) => {
    if (url === '/data/places.json') return Response.json(placesFile)
    const body = init?.body ?? ''
    requests.push(JSON.parse(body))
    return directory(
      new Request('https://lunas.test/api/directory', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      }),
    )
  })
  answerPosition = null
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (answer: PositionCallback, refuse?: PositionErrorCallback | null) => {
        answerPosition = answer
        refusePosition = refuse
      },
    },
  })
  requests = []
  window.sessionStorage.clear()
  page = document.body.appendChild(document.createElement('div'))
  root = createRoot(page)
})

afterEach(async () => {
  await act(async () => root.unmount())
  page.remove()
  vi.unstubAllGlobals()
})

describe('the search on the home page', () => {
  it('starts a filter from its first page again', async () => {
    await open('/?category=dialysis&place=cebu-province')
    await settle(() => expect(listed().length).toBe(24))
    const first = listed()
    await tap('Show more')
    await settle(() => expect(listed().length).toBeGreaterThan(24))
    await tap('Government')
    await settle(() => expect(requests.at(-1)?.ownership).toBe('Government'))
    await settle(() => expect(listed()).not.toEqual(first))
    await tap('All')
    await settle(() => expect(listed()).toEqual(first))
  })

  it('keeps a city chosen while the phone was still finding the visitor', async () => {
    await open('/?category=animal-bite')
    await settle(() => expect(page.textContent).toContain('Where are you?'))
    await tap('Near me')
    await settle(() => expect(button('Quezon City')).toBeTruthy())
    await tap('Quezon City')
    await act(async () =>
      answerPosition?.({ coords: { latitude: 10.3157, longitude: 123.8854 } } as never),
    )
    await settle(() => expect(listed().length).toBeGreaterThan(0))
    expect(place()).toBe('quezon-city')
    // The position itself never leaves the device.
    expect(JSON.stringify(requests)).not.toMatch(/latitude|10\.3157/)
  })

  it('keeps the list when the phone gives up after a city was chosen', async () => {
    await open('/?category=hospital')
    await settle(() => expect(button('Near me')).toBeTruthy())
    await tap('Near me')
    await settle(() => expect(button('Quezon City')).toBeTruthy())
    await tap('Quezon City')
    await settle(() => expect(listed().length).toBeGreaterThan(0))
    await act(async () => refusePosition?.({ code: 3, PERMISSION_DENIED: 1 } as never))
    expect(listed().length).toBeGreaterThan(0)
    expect(page.textContent).not.toContain('Where are you?')
  })

  it('shows no distances when the position is rough, and asks when it is a guess', async () => {
    const locate = async (accuracy: number) => {
      await open('/?category=hospital')
      await settle(() => expect(button('Near me')).toBeTruthy())
      await tap('Near me')
      const coords = { latitude: 10.3157, longitude: 123.8854, accuracy }
      await act(async () => answerPosition?.({ coords } as never))
    }
    await locate(5000)
    await settle(() => expect(listed().length).toBeGreaterThan(0))
    expect(place()).toMatch(/^cebu/)
    expect(page.textContent).not.toContain('away')
    expect(page.textContent).toContain('Around Cebu City')
    expect(page.textContent).toContain('We do not know which one is closest')
    await act(async () => root.unmount())
    window.sessionStorage.clear()
    root = createRoot(page)
    await locate(50_000)
    await settle(() => expect(page.textContent).toContain('could not match your location'))
    expect(place()).toBeNull()
  })

  it('says that the connection failed when the list of places is missing', async () => {
    const online = globalThis.fetch
    let down = true
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      down && url === '/data/places.json'
        ? Promise.reject(new Error('offline'))
        : online(url, init),
    )
    vi.resetModules()
    const fresh = await import('../../src/components/FacilityDiscovery')
    window.history.replaceState(null, '', '/?category=hospital')
    // eslint-disable-next-line react/no-children-prop -- a .ts file has no JSX
    const again = createElement(fresh.FacilityDiscovery, { hero: null, children: null })
    await act(async () => root.render(again))
    await settle(() => expect(page.textContent).toContain('No connection. Check your signal'))
    down = false
    await tap('Try again')
    await settle(() => expect(button('Quezon City')).toBeTruthy())
    expect(page.textContent).not.toContain('No connection')
  })

  it('asks where again after Back, and forgets "the whole Philippines"', async () => {
    await open('/?category=dialysis')
    await settle(() => expect(button('Show the whole Philippines')).toBeTruthy())
    await tap('Show the whole Philippines')
    expect(window.sessionStorage.getItem('lunas-place')).toBeNull()
    await settle(() => expect(listed().length).toBe(24))
    await act(async () => window.history.back())
    await settle(() => expect(page.textContent).toContain('Where are you?'))
    expect(listed()).toEqual([])
  })

  it('looks in the whole country when a region has none', async () => {
    await open('/?category=cancer-treatment&place=davao')
    await settle(() => expect(page.textContent).toContain('Showing the whole Philippines'))
    expect(listed().length).toBeGreaterThan(0)
  })

  it('names the city even when the list of places cannot be loaded', async () => {
    const online = globalThis.fetch
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url === '/data/places.json' ? Promise.reject(new Error('offline')) : online(url, init),
    )
    await open('/?category=dialysis&place=ozamiz-city')
    await settle(() =>
      expect(page.querySelector('h1')?.parentElement?.textContent).toMatch(/Ozamiz City/),
    )
  })

  const type = async (words: string) => {
    const field = page.querySelector<HTMLInputElement>('#facility-search')
    if (!field) throw new Error('no search field')
    await act(async () => {
      field.focus()
      // React listens to the native setter.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    return field
  }
  const search = async (words: string) => {
    const field = await type(words)
    await act(async () => field.form?.requestSubmit())
  }
  const suggestion = (name: string) =>
    [...page.querySelectorAll<HTMLElement>('[role=option]')].find((entry) =>
      entry.textContent?.startsWith(name),
    )

  it('answers "heart attack" with 911 and hospitals, not with "nothing found"', async () => {
    await open('/')
    await search('heart attack in Tagum')
    await settle(() =>
      expect(page.querySelector('[role=alert]')?.textContent).toContain('Call 911'),
    )
    expect(page.querySelector('[role=alert] a')?.getAttribute('href')).toBe('tel:911')
    await settle(() => expect(listed().length).toBeGreaterThan(0))
    expect(place()).toBe('tagum-city')
  })

  it('keeps 911 on top when the suggested hospital list is tapped', async () => {
    await open('/')
    await type('chest pain')
    await settle(() => expect(suggestion('Hospital')).toBeTruthy())
    await act(async () => suggestion('Hospital')?.click())
    expect(window.location.search).toContain('urgent=1')
    expect(page.querySelector('[role=alert]')?.textContent).toContain('Call 911')
  })

  describe('while the list of places is slow', () => {
    // A new copy of the page each time: the list loads once per page.
    const openFresh = async (url: string, milliseconds: number) => {
      const online = globalThis.fetch
      vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
        if (path === '/data/places.json') await new Promise((go) => setTimeout(go, milliseconds))
        return online(path, init)
      })
      vi.resetModules()
      const fresh = await import('../../src/components/FacilityDiscovery')
      window.history.replaceState(null, '', url)
      // eslint-disable-next-line react/no-children-prop -- a .ts file has no JSX
      const slow = createElement(fresh.FacilityDiscovery, { hero: null, children: null })
      await act(async () => root.render(slow))
    }

    it('answers the last words typed, and an emergency without waiting for it', async () => {
      await openFresh('/', 6000)
      await search('hospital')
      expect(page.textContent).toContain('Searching…')
      const started = Date.now()
      await search('heart attack')
      await settle(() =>
        expect(page.querySelector('[role=alert]')?.textContent).toContain('Call 911'),
      )
      expect(Date.now() - started).toBeLessThan(4000)
      expect(window.location.search).toContain('urgent=1')
    })

    it('reads a city again when the list arrives', async () => {
      await openFresh('/', 6000)
      await search('kagat ng aso sa cebu')
      await settle(() => expect(place()).toBe('cebu-province'))
      expect(new URLSearchParams(window.location.search).get('category')).toBe('animal-bite')
    })

    it('opens a linked city at once, and still looks around a town that has none', async () => {
      await openFresh('/?category=dialysis&place=cebu-city', 3000)
      const started = Date.now()
      await settle(() => expect(listed().length).toBeGreaterThan(0))
      expect(Date.now() - started).toBeLessThan(2500)
      await act(async () => root.unmount())
      root = createRoot(page)
      await openFresh('/?category=dialysis&place=basco', 1500)
      await settle(() => expect(page.textContent).toContain('Showing Cagayan Valley'))
    })
  })

  it('finds a hospital by its nickname, with a number that works', async () => {
    await open('/')
    await search('PGH')
    await settle(() => expect(listed()).toContain('UP-PHILIPPINE GENERAL HOSPITAL'))
    expect(page.querySelector('article a[href^="tel:"]')?.getAttribute('href')).toBe(
      'tel:0285237123',
    )
    await search('st lukes')
    await settle(() => expect(listed().join()).toContain("ST. LUKE'S MEDICAL CENTER"))
  })

  it('keeps the kind of care when only a city is typed', async () => {
    await open('/?category=gamot&place=tagum-city')
    await settle(() => expect(page.textContent).toContain('First get a GAMOT prescription'))
    await search('Davao City')
    await settle(() => expect(place()).toBe('davao-city'))
    expect(new URLSearchParams(window.location.search).get('category')).toBe('gamot')
  })

  it('offers the main needs when nothing is found', async () => {
    await open('/?q=zzzzzz')
    await settle(() => expect(page.textContent).toContain('Nothing found. Tap what you need:'))
    expect(page.querySelectorAll('[data-results] a[data-need]')).toHaveLength(8)
  })

  it('returns to the same card after a facility page', async () => {
    const scrolled: unknown[] = []
    vi.stubGlobal('scrollTo', (options: unknown) => scrolled.push(options))
    window.history.replaceState({ y: 4321, rows: 48 }, '', '/?category=dialysis&place=ncr')
    await act(async () => root.render(home))
    await settle(() => expect(listed().length).toBe(48))
    await settle(() => expect(scrolled).toContainEqual({ top: 4321 }))
  })
})
