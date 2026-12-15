import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { compileThemeCss } from '../../scripts/compile-css.mjs'

const names = ['prts', 'stabilization', 'refinement', 'theme-settings-workbench', 'facility-vector', 'session-preview', 'startup-sequence', 'right-sidebar', 'custom-background', 'menu-card', 'question-record', 'mission-dispatch', 'engineering-record', 'task-register', 'timeline', 'cursor']
const source = (await Promise.all(names.map(name => readFile(new URL(`../../src/styles/${name}.css`, import.meta.url), 'utf8')))).join('\n')
const compiled = await compileThemeCss(source)

async function compare(page, source, compiled) {
  return page.evaluate(({ source, compiled }) => {
    for (const style of document.querySelectorAll('style[data-plugin="dsh-theme-prts"], style[data-compile-test]')) style.remove()
    const style = document.createElement('style')
    style.setAttribute('data-compile-test', '')
    document.head.append(style)
    const stable = document.createElement('style')
    stable.setAttribute('data-compile-test', '')
    stable.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'
    document.head.append(stable)
    const nodes = [...document.querySelectorAll('body *')]
    const properties = ['display','position','width','height','min-width','max-width','padding','margin','color','background','border','border-radius','box-shadow','backdrop-filter','mask','clip-path','content','font','opacity','visibility','overflow','transform','box-sizing','z-index','cursor','grid-template-columns','gap','align-items','justify-content']
    const read = () => nodes.flatMap((node, index) => ['', '::before', '::after'].map(pseudo => {
      const css = getComputedStyle(node, pseudo || null)
      return { index, node: node.outerHTML.slice(0, 130), pseudo,
        values: Object.fromEntries(properties.map(property => [property, css.getPropertyValue(property)])) }
    }))
    style.textContent = source
    const before = read()
    style.textContent = compiled
    const after = read()
    return { count: before.length, differences: before.flatMap((item, index) =>
      JSON.stringify(item.values) === JSON.stringify(after[index].values) ? [] : [{ before:item, after:after[index] }]) }
  }, { source, compiled })
}

test('compiled nesting preserves mixed specificity, declaration order and conditional rules', async ({ page }) => {
  const source = `
    main .first { color:red }
    main, #unused { & > :is(.first, [data-second]) { color:green; &::before { content:"compiled" } } }
    main { padding:1px; & { padding:3px } padding:5px;
      @media (width > 1px) { & > .first { margin:7px } }
      & .scope { container: example / inline-size; @container example (width > 10px) { & > span { color:blue } } }
    }
  `
  await page.setContent('<main><h1 class="first">First</h1><div data-second>Second</div><section class="scope"><span>Child</span></section></main>')
  expect((await compare(page, source, await compileThemeCss(source))).differences).toEqual([])
})

for (const scheme of ['dark', 'light']) for (const conversationStyle of ['native', 'deck-chat']) {
  test(`compiled theme preserves computed surfaces and layout (${scheme}, ${conversationStyle})`, async ({ page }) => {
    await page.addInitScript(({ scheme, conversationStyle }) => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({version:12, enabled:true, bootAnimation:false, scheme, conversationStyle, motion:'reduced', cursor:'system'})), { scheme, conversationStyle })
    await page.goto('/tests/fixtures/rc2-harness.html')
    await expect(page.locator('[data-prts-session-row]').first()).toBeVisible()
    for (const width of [1440, 390]) {
      await page.setViewportSize({width, height:1000})
      const result = await compare(page, source, compiled)
      expect(result.count).toBeGreaterThan(100)
      expect(result.differences).toEqual([])
    }
  })
}
