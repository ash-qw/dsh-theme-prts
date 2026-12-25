// Keep live labels in place. Replacing even one text node can force Chromium
// to repaint the document behind a modal on every slider step.
export function setText(node, value) {
  if (!node) return
  const text = String(value ?? '')
  if (node.textContent === text) return
  const child = node.firstChild
  if (child?.nodeType === 3 && !child.nextSibling) child.data = text
  else node.textContent = text
}
