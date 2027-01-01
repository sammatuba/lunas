import { describe, expect, it, vi } from 'vitest'
import { voiceFor } from '../../src/components/ListenButton'

const offer = (...voices: Array<[lang: string, localService: boolean]>) =>
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => voices.map(([lang, localService]) => ({ lang, localService })),
  })

describe('the voice that reads a page aloud', () => {
  it('is found under the names Android gives it', () => {
    offer(['en_US', true], ['fil_PH', true])
    expect(voiceFor('en')?.lang).toBe('en_US')
    expect(voiceFor('fil')?.lang).toBe('fil_PH')
  })

  it('is on the device and speaks the language', () => {
    offer(['fil-PH', false], ['eno', true], ['tl', true])
    expect(voiceFor('fil')?.lang).toBe('tl')
    expect(voiceFor('en')).toBeUndefined()
  })
})
