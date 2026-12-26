const STEP_MS = 80
const CODE_MS = 2 * STEP_MS

// Pause after the complete ellipsis. A line break at the same position
// shares the punctuation pause instead of adding another one.
function pauseBefore(letters, index, split) {
  const previous = letters[index - 1]
  const punctuation = previous === '…' && letters[index] !== '…' ? 300
    : previous === '。' ? 200 : previous === '，' ? 100 : 0
  return Math.max(punctuation, index === split ? 200 : 0)
}

function line(mood, text, stress, { nextLine } = {}) {
  // String searches count UTF-16 units, while each rendered span holds a code point.
  const charIndex = offset => Array.from(text.slice(0, offset)).length
  const position = (phrase, from = 0) => {
    const index = text.indexOf(phrase, from)
    if (index < 0) throw new Error('Missing caption phrase: ' + phrase)
    return index
  }
  let from = 0
  const accents = stress.map(phrase => {
    const start = position(phrase, from)
    from = start + phrase.length
    return { start: charIndex(start), end: charIndex(from) }
  })
  const last = accents.at(-1).start
  const split = nextLine ? charIndex(position(nextLine)) : -1
  let start = 0
  const glyphs = Array.from(text).map((letter, index, letters) => {
    if (index) start += STEP_MS + pauseBefore(letters, index, split)
    return {
      letter, start,
      stressed: accents.some(({ start, end }) => index >= start && index < end),
      breakBefore: index === split,
    }
  })
  const emphasis = glyphs[last].start + CODE_MS
  const decodeTime = glyphs.at(-1).start + CODE_MS
  return { mood, text, glyphs, decodeTime, emphasis }
}

export const LINES = [
  line('reunion', '好久不见。', ['好久']),
  line('farewell', '不准忘记我。', ['不准', '我']),
  line('concern', '等我。你也要等我。', ['等我', '等我']),
  line('longing', '我们也一样能再见面。', ['我们', '再']),
  line('hesitation', '但是很可惜……你已经不记得了，对吗？', ['可惜', '不记得'], { nextLine: '你已经' }),
  line('hesitation', '不过，我们总还是可以享受共事的时光，对吗？', ['我们', '共事'], { nextLine: '享受' }),
  line('longing', '你一直都相信我。', ['一直', '我']),
]
export const DISCONNECT = line('concern', '……暂时没办法借助PRTS来接入了。', ['暂时', 'PRTS'])

// Keep a recognisable part of the actual glyph in place while it resolves.
// A horizontal cut would erase 一, and punctuation has no strokes to split.
function fragment(letter) {
  if ('，。？…'.includes(letter)) return 'mark'
  if ('等再面是可总享受共事光直暂'.includes(letter)) return 'top'
  if ('久不见我也要能了还入来'.includes(letter)) return 'right'
  return 'left'
}

export function renderCaption(document, { glyphs }) {
  const caption = document.createElement('div')
  caption.setAttribute('data-prts-signal-caption', '')
  caption.lang = 'zh-CN'
  // Keep the real characters in the text flow. The temporary codes and
  // cursor follow their positions even when a line wraps mid-scan.
  const words = document.createElement('div')
  caption.style.setProperty('--prts-decode-step', STEP_MS + 'ms')
  caption.style.setProperty('--prts-code-time', CODE_MS + 'ms')
  let symbol = 0
  glyphs.forEach(({ letter, stressed, start, breakBefore }) => {
    if (breakBefore) words.append(document.createElement('br'))
    const glyph = document.createElement('span')
    if (stressed) glyph.setAttribute('data-prts-stress', '')
    // Advance by 1–7 cells on the eight-symbol strip, even on repeated letters.
    symbol = (symbol + 1 + letter.codePointAt(0) % 7) % 8
    glyph.dataset.prtsCode = fragment(letter)
    glyph.style.setProperty('--prts-symbol-x', -symbol + 'em')
    glyph.style.setProperty('--prts-letter-start', start + 'ms')
    glyph.textContent = letter
    words.append(glyph)
  })
  caption.append(words)
  return caption
}
