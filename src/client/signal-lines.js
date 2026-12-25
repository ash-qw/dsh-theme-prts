// Stress a phrase, not individual random characters. Split the two longest
// lines at a pause so the same wording reads well in either writing mode.
export const LINES = [
  { mood: 'reunion', text: '好久不见。', stress: '好久' },
  { mood: 'farewell', text: '不准忘记我。', stress: '忘记我' },
  { mood: 'concern', text: '等我。你也要等我。', stress: '等我' },
  { mood: 'longing', text: '我们也一样能再见面。', stress: '再见面' },
  { mood: 'hesitation', text: '但是很可惜……你已经不记得了，对吗？', stress: '不记得', nextLine: '你已经' },
  { mood: 'hesitation', text: '不过，我们总还是可以享受共事的时光，对吗？', stress: '时光', nextLine: '享受' },
  { mood: 'longing', text: '你一直都相信我。', stress: '相信我' },
]
export const DISCONNECT = { mood: 'concern', text: '……暂时没办法借助PRTS来接入了。', stress: 'PRTS' }
const CODE_GLYPHS = '◇01∷╳△┆+'

export function renderCaption(document, { text, stress, nextLine }) {
  const caption = document.createElement('div')
  caption.setAttribute('data-prts-signal-caption', '')
  caption.lang = 'zh-CN'
  // Keep the real characters in the text flow. The temporary codes and
  // cursor follow their positions even when a line wraps mid-scan.
  const words = document.createElement('div')
  const letters = Array.from(text)
  const accent = text.lastIndexOf(stress)
  const split = nextLine ? text.indexOf(nextLine) : -1
  caption.style.setProperty('--prts-decode-step', 720 / letters.length + 'ms')
  letters.forEach((letter, index) => {
    if (index === split) words.append(document.createElement('br'))
    const glyph = document.createElement('span')
    if (index >= accent && index < accent + stress.length) glyph.setAttribute('data-prts-stress', '')
    glyph.dataset.prtsCode = CODE_GLYPHS[index % CODE_GLYPHS.length]
    glyph.dataset.prtsNextCode = CODE_GLYPHS[(index + 3) % CODE_GLYPHS.length]
    glyph.style.setProperty('--prts-letter', index)
    glyph.textContent = letter
    words.append(glyph)
  })
  caption.append(words)
  return caption
}
