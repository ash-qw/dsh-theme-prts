import {test,expect} from '@playwright/test'

for(const style of ['native','deck-chat'])test(`submission copy keeps its appearance when confirmed: ${style}`,async({page})=>{
  await page.addInitScript(style=>localStorage.setItem('dsh.ui.prts.v1',JSON.stringify({version:12,enabled:true,bootAnimation:false,conversationStyle:style})),style)
  await page.goto('/tests/fixtures/rc2-harness.html')
  await page.evaluate(()=>{
    const node=document.createElement('div')
    node.id='submission-copy-probe'
    node.className='host_userRow'
    node.setAttribute('data-submission-echo','')
    node.innerHTML='<div class="host_bubble">测试消息</div><div><button aria-label="复制">复制</button></div>'
    document.querySelector('[data-prts-region="operation"]').append(node)
  })
  const button=page.locator('#submission-copy-probe button')
  await expect(button).toHaveAttribute('data-prts-conversation-control','micro')
  const appearance=()=>button.evaluate(node=>{
    const css=getComputedStyle(node)
    return Object.fromEntries(['backgroundColor','color','border','borderRadius','clipPath','transform','position'].map(key=>[key,css[key]]))
  })
  const before=await appearance()
  await page.evaluate(()=>{
    const echo=document.querySelector('#submission-copy-probe')
    const durable=echo.cloneNode(true)
    durable.removeAttribute('data-submission-echo')
    durable.setAttribute('data-chat-flow-kind','user')
    durable.querySelector('button').removeAttribute('data-prts-conversation-control')
    echo.replaceWith(durable)
  })
  await expect(button).toHaveAttribute('data-prts-conversation-control','micro')
  expect(await appearance()).toEqual(before)
})

for (const style of ['native', 'deck-chat']) test(`user copy stays under the pointer when its tooltip opens: ${style}`, async ({ page }) => {
  await page.addInitScript(style => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({ version: 12, enabled: true, bootAnimation: false, conversationStyle: style })), style)
  await page.goto('/tests/fixtures/rc2-harness.html')
  await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', style)
  await page.addStyleTag({ content: '.host_tooltip_bubble { position: fixed; pointer-events: none; width: max-content; padding: 3px 7px; border-radius: 4px; }' })
  await page.evaluate(() => {
    const row = document.createElement('div')
    row.id = 'copy-hover-probe'
    row.dataset.chatFlowKind = 'user'
    row.style.cssText = 'position:fixed;inset:240px 200px auto auto;width:400px;z-index:100'
    row.innerHTML = `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">
      <div data-message-bubble>测试消息</div>
      <div data-clock="start" style="display:flex;align-items:center;gap:8px;height:28px">
        <span>23:59</span><button type="button" aria-label="复制" style="width:28px;height:28px;padding:0">▣</button>
      </div>
    </div>`
    const button = row.querySelector('button')
    let tooltip
    button.addEventListener('pointerenter', () => {
      const bounds = button.getBoundingClientRect()
      tooltip = document.createElement('span')
      tooltip.className = 'host_tooltip_bubble'
      tooltip.setAttribute('role', 'tooltip')
      tooltip.style.cssText = `left:${bounds.left}px;top:${bounds.bottom + 8}px`
      tooltip.textContent = '复制'
      button.after(tooltip)
    })
    button.addEventListener('pointerleave', () => tooltip?.remove())
    button.addEventListener('click', () => {
      tooltip?.remove()
      button.setAttribute('aria-label', '已复制')
    })
    document.querySelector('[data-prts-region="operation"]').append(row)
  })
  const row = page.locator('#copy-hover-probe')
  const button = row.getByRole('button')
  await expect(button).toHaveAttribute('data-prts-conversation-control', 'micro')
  const before = await button.boundingBox()
  await button.hover()
  const tooltip = row.getByRole('tooltip')
  await expect(tooltip).toHaveCSS('position', 'fixed')
  await expect(tooltip).toHaveCSS('border-radius', '4px')
  await expect(tooltip).toBeVisible()
  expect(await button.boundingBox()).toEqual(before)
  await button.click()
  await expect(button).toHaveAccessibleName('已复制')
})
