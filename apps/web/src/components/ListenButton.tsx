'use client'

import type { Language } from '@lunas/care-guides'
import { CircleStop, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { T } from '@/components/T'
import { useLanguage } from '@/providers/Language'

/** Android writes "fil_PH" where others write "fil-PH". */
const VOICE: Record<Language, RegExp> = { en: /^en(?:[-_]|$)/i, fil: /^(?:fil|tl)(?:[-_]|$)/i }

export function voiceFor(language: Language): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis
    .getVoices()
    .filter((voice) => VOICE[language].test(voice.lang))
  // A voice on the device works without data and sends the text nowhere.
  return voices.find((voice) => voice.localService)
}

/**
 * Reads the page's [data-read] parts aloud, for people who do not read easily.
 * It appears only when the device itself has a voice for the chosen language.
 */
export function ListenButton() {
  const { language } = useLanguage()
  const [voice, setVoice] = useState<SpeechSynthesisVoice | undefined>()
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    const update = () => setVoice(voiceFor(language))
    update()
    synth.addEventListener('voiceschanged', update)
    return () => {
      synth.removeEventListener('voiceschanged', update)
      synth.cancel()
      setSpeaking(false)
    }
  }, [language])

  if (!voice) return null

  const toggle = () => {
    const synth = window.speechSynthesis
    synth.cancel()
    if (speaking) {
      setSpeaking(false)
      return
    }
    // One short piece at a time: some browsers cut off long speech.
    const lines = [...document.querySelectorAll<HTMLElement>('[data-read]')]
      .flatMap((part) => part.innerText.split('\n'))
      .map((line) => line.trim())
      .filter(Boolean)
    lines.forEach((line, index) => {
      const speech = new SpeechSynthesisUtterance(line)
      speech.voice = voice
      speech.lang = voice.lang.replace('_', '-')
      speech.rate = 0.9
      if (index === lines.length - 1) speech.onend = () => setSpeaking(false)
      synth.speak(speech)
    })
    setSpeaking(lines.length > 0)
  }
  return (
    <button
      className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-4 text-lg font-bold text-primary hover:bg-accent"
      data-no-print=""
      onClick={toggle}
      type="button"
    >
      {speaking ? (
        <CircleStop aria-hidden="true" className="size-6" />
      ) : (
        <Volume2 aria-hidden="true" className="size-6" />
      )}
      {speaking ? <T en="Stop" fil="Itigil" /> : <T en="Listen" fil="Pakinggan" />}
    </button>
  )
}
