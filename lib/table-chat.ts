export interface ChatMember {
  name: string
  seat: number | null
}

export interface ChatMessage extends ChatMember {
  /** Set by the server only for model speech generated from a public-only board. */
  publicSpeech?: true
  seq: number
  kind: 'human' | 'model' | 'spectator'
  text: string
  mentions: number[]
  mentionNames: string[]
  at: number
}

export const chatLimit = 160

/** NFKC would change nicknames and card punctuation. Preserve their form while disallowing invisible controls. */
export function tidyChat(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input.normalize('NFC')
    .replace(/\r\n?/gu,'\n').replace(/\t+/gu,' ').replace(/\n{3,}/gu,'\n\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu,'')
    .trim()
}

export function modelSpeech(input: unknown): string {
  const text=tidyChat(input)
  if (!text || /\b(?:sk-[\w-]{12,}|bearer\s+[\w./-]{12,}|ROOM_KEY_ENCRYPTION|reasoning_content|authorization\s*[:=])/i.test(text)) return ''
  return Array.from(text).slice(0,chatLimit).join('')
}
