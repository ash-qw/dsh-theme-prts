import { glob } from 'node:fs/promises'
import { relative } from 'node:path'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'

// V8 only lists loaded modules. An untested new file would otherwise silently
// disappear from the denominator, even with coverageIncludeGlobs configured.
const missing = new Set(await Array.fromAsync(glob('src/**/*.{js,mjs,cjs}')))
const tests = run({
  files: (await Array.fromAsync(glob('tests/*.test.mjs'))).sort(),
  concurrency: 1,
  coverage: true,
  coverageIncludeGlobs: ['src/**'],
  lineCoverage: 90,
  branchCoverage: 83,
  functionCoverage: 85,
})

tests.on('test:summary', ({ success }) => {
  if (!success) process.exitCode = 1
})
tests.on('test:coverage', ({ summary }) => {
  for (const file of summary.files) missing.delete(relative(summary.workingDirectory, file.path))
})
tests.on('end', () => {
  if (!missing.size) return
  console.error('以下源码未出现在覆盖率报告中，请补充测试：\n' + [...missing].sort().join('\n'))
  process.exitCode = 1
})
tests.compose(spec).pipe(process.stdout)
