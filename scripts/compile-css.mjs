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

// Index before and after lowering nesting. esbuild generates the leaner
// selectors, but hoists declarations after nested rules. Use the modern
// PostCSS transform for those subtrees so their cascade order stays intact.
export async function compileThemeCss(source) {
  const parsed = postcss.parse(source)
  parsed.walkComments(comment => comment.remove())
  const indexed = postcss.parse(indexCssSelectors(parsed.toString()))
  const parts = await Promise.all(indexed.nodes.map(async node => {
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
