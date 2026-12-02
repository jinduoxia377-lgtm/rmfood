/**
 * MarkdownRenderer URL 协议白名单测试（P1-11 XSS 纵深防御）
 *
 * 验证 renderInline / 块级图片在渲染前对 href·src 做协议校验：
 * - 链接仅放行 http/https/mailto；图片仅放行 http/https/data:image
 * - javascript: / data:text/html: / vbscript: 等危险协议 → 降级为纯文本，不渲染可点击 <a> 或 <img>
 * - 合法 http/https 正常渲染
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import React from 'react'
import MarkdownRenderer from '../../components/pro/MarkdownRenderer'

describe('MarkdownRenderer 链接协议白名单', () => {
  it('https 链接正常渲染为可点击 <a>，带 rel=noopener', () => {
    const { container } = render(<MarkdownRenderer content="[示例](https://example.com/a)" />)
    const a = container.querySelector('a.chat-md-link')
    expect(a).not.toBeNull()
    expect(a?.getAttribute('href')).toBe('https://example.com/a')
    expect(a?.getAttribute('rel')).toContain('noopener')
  })

  it('http 链接正常渲染', () => {
    const { container } = render(<MarkdownRenderer content="[示例](http://example.com)" />)
    const a = container.querySelector('a.chat-md-link')
    expect(a).not.toBeNull()
    expect(a?.getAttribute('href')).toBe('http://example.com')
  })

  it('mailto 链接正常渲染', () => {
    const { container } = render(<MarkdownRenderer content="[邮件](mailto:a@b.com)" />)
    const a = container.querySelector('a.chat-md-link')
    expect(a).not.toBeNull()
    expect(a?.getAttribute('href')).toBe('mailto:a@b.com')
  })

  it('javascript: 链接被降级为纯文本，不渲染 <a>', () => {
    const { container } = render(<MarkdownRenderer content="[点我](javascript:alert(1))" />)
    expect(container.querySelector('a.chat-md-link')).toBeNull()
    // 链接文字仍以纯文本呈现，不丢失信息
    expect(container.textContent).toContain('点我')
  })

  it('data:text/html 链接被降级为纯文本，不渲染 <a>', () => {
    const { container } = render(
      <MarkdownRenderer content="[恶意](data:text/html;base64,PHNjcmlwdD4=)" />
    )
    expect(container.querySelector('a.chat-md-link')).toBeNull()
    expect(container.textContent).toContain('恶意')
  })

  it('vbscript: 链接被降级为纯文本', () => {
    const { container } = render(<MarkdownRenderer content="[x](vbscript:msgbox(1))" />)
    expect(container.querySelector('a.chat-md-link')).toBeNull()
  })
})

describe('MarkdownRenderer 图片协议白名单', () => {
  it('https 块级图片正常渲染 <img>', () => {
    const { container } = render(<MarkdownRenderer content="![图](https://example.com/a.png)" />)
    const img = container.querySelector('img.chat-md-img')
    expect(img).not.toBeNull()
    expect(img?.getAttribute('src')).toBe('https://example.com/a.png')
  })

  it('data:image 块级图片放行（允许内联图片）', () => {
    const { container } = render(
      <MarkdownRenderer content="![图](data:image/png;base64,iVBORw0KGgo=)" />
    )
    const img = container.querySelector('img.chat-md-img')
    expect(img).not.toBeNull()
  })

  it('javascript: 块级图片被降级，不渲染 <img>', () => {
    const { container } = render(<MarkdownRenderer content="![图](javascript:alert(1))" />)
    expect(container.querySelector('img.chat-md-img')).toBeNull()
  })

  it('data:text/html 块级图片被降级（非 data:image），不渲染 <img>', () => {
    const { container } = render(
      <MarkdownRenderer content="![图](data:text/html;base64,PHNjcmlwdD4=)" />
    )
    expect(container.querySelector('img.chat-md-img')).toBeNull()
  })

  it('内联图片 javascript: 被降级，不渲染 <img>', () => {
    const { container } = render(
      <MarkdownRenderer content="前文 ![图](javascript:alert(1)) 后文" />
    )
    expect(container.querySelector('img.chat-md-inline-img')).toBeNull()
    expect(container.textContent).toContain('前文')
  })

  it('内联图片 data:image 放行', () => {
    const { container } = render(
      <MarkdownRenderer content="前文 ![图](data:image/gif;base64,R0lGODlh) 后文" />
    )
    expect(container.querySelector('img.chat-md-inline-img')).not.toBeNull()
  })
})