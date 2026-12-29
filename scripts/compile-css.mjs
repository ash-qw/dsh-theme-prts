import { transform } from 'esbuild'
import postcss from 'postcss'
import postcssNesting from 'postcss-nesting'
import { indexCssSelectors } from './css-selector-index.mjs'

function hasInterleavedDeclarations(node) {
  let nested = false
  for (const child of node.nodes ?? []) {
    if (nested && child.type === 'decl') return true
    if (child.type === 'rule' || (child.type === 'atrule' && child.nodes)) nested = true
    if (hasInterleavedDeclarations(child)) return true
  }
  return false
}

// Index only after lowering nesting. Expanding a parent list earlier makes
// the compiler repeat its entire scope in :is() around each nested rule.
// Use PostCSS where esbuild would hoist declarations past nested rules.
export async function compileThemeCss(source) {
  const parsed = postcss.parse(source)
  parsed.walkComments(comment => comment.remove())
  const parts = await Promise.all(parsed.nodes.map(async node => {
    if (!hasInterleavedDeclarations(node)) return node.toString() + (node.type === 'atrule' && !node.nodes ? ';' : '')
    return (await postcss([postcssNesting({ edition: '2024-02' })])
      .process(node.toString(), { from: undefined })).css
  }))
  const { code, warnings } = await transform(parts.join('\n'), {
    loader: 'css', supported: { nesting: false }, minifyWhitespace: true, legalComments: 'none',
  })
  if (warnings.length) throw new Error(warnings.map(warning => warning.text).join('\n'))
  return indexCssSelectors(code.trim())
}
