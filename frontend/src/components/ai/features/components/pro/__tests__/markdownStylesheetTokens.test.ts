/**
 * MarkdownRenderer `.chat-md-*` 注入式样式表主题合规断言。
 *
 * THEME_TOKEN_RULES 禁止 hex/rgba 字面色：样式表只能引用 base.css/dark.css
 * 已定义的语义 token（--color-neutral-* / --color-primary-* 等）。这里直接读
 * MarkdownRenderer.tsx 源文件、切片出 MDStyles 模板字符串做 grep 断言，避免为了
 * 断言 CSS 文本而真正渲染组件（注入 <style> 有副作用）。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SOURCE_PATH = resolve(__dirname, '..', 'MarkdownRenderer.tsx')
const BASE_TOKENS_PATH = resolve(__dirname, '..', '..', '..', '..', '..', '..', 'styles', 'tokens', 'base.css')
const DARK_TOKENS_PATH = resolve(__dirname, '..', '..', '..', '..', '..', '..', 'styles', 'tokens', 'dark.css')

/** 从组件源码里切出 `const MDStyles = \`...\`` 模板字符串 */
function extractMdStyles(source: string): string {
  const marker = 'const MDStyles = `'
  const start = source.indexOf(marker)
  expect(start).toBeGreaterThanOrEqual(0)
  const bodyStart = start + marker.length
  const end = source.indexOf('`', bodyStart)
  expect(end).toBeGreaterThan(bodyStart)
  return source.slice(bodyStart, end)
}

function readSource(): string {
  return readFileSync(SOURCE_PATH, 'utf8')
}

function readTokenFiles(): string {
  return readFileSync(BASE_TOKENS_PATH, 'utf8') + '\n' + readFileSync(DARK_TOKENS_PATH, 'utf8')
}

describe('MarkdownRenderer .chat-md-* 样式表主题合规（THEME_TOKEN_RULES）', () => {
  const source = readSource()
  const mdStyles = extractMdStyles(source)

  it('MDStyles 样式表存在（切片成功）', () => {
    expect(mdStyles.length).toBeGreaterThan(500)
    expect(mdStyles).toContain('.chat-md-root')
  })

  it('不包含裸 hex 颜色（禁 #RGB / #RRGGBB / #RRGGBBAA）', () => {
    const hexMatches = mdStyles.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
    expect(hexMatches).toEqual([])
  })

  it('不包含 rgba()/rgb() 字面色（含暗色兜底）', () => {
    const rgbaMatches = mdStyles.match(/rgba?\(\s*\d/g) ?? []
    expect(rgbaMatches).toEqual([])
  })

  it('引用的每一个 --color-* token 都在 base.css 或 dark.css 中有定义', () => {
    const tokens = mdStyles.match(/var\(--color-[a-z0-9-]+\)/g) ?? []
    expect(tokens.length).toBeGreaterThan(0)
    const defined = readTokenFiles()
    const missing = [...new Set(tokens)]
      .map((t) => t.replace(/^var\(|\)$/g, ''))
      // token 定义可能一行多个（如 `--color-warning-600: #d97706; --color-warning-700: #b45309;`），
      // 故不锚定行首，只要 token 名后紧跟冒号即在 token 文件里有定义。
      .filter((tok) => !new RegExp(`${tok}\\s*:`).test(defined))
    expect(missing).toEqual([])
  })

  it('引用的非 color 语义 token（text-*/bg-*/border-color/card-bg-solid）也均有定义', () => {
    const tokens = mdStyles.match(
      /var\(--(text-primary|text-secondary|text-muted|bg-canvas|bg-tertiary|bg-surface-container|bg-surface-container-low|bg-surface-raised|border-color|card-bg-solid)\)/g,
    ) ?? []
    expect(tokens.length).toBeGreaterThan(0)
    const defined = readTokenFiles()
    const missing = [...new Set(tokens)]
      .map((t) => t.replace(/^var\(|\)$/g, ''))
      .filter((tok) => !new RegExp(`${tok}\\s*:`).test(defined))
    expect(missing).toEqual([])
  })
})
