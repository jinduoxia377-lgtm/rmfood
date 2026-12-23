/**
 * geoFiles.test.ts — GEO / AI 爬虫入口文件的静态守门测试
 *
 * 目的：llms.txt、llms-full.txt、robots.txt、sitemap.xml、index.html 是构建期静态资产，
 * 改动后没有任何运行时路径会报错。本测试把它们的关键约束钉死，防止回归：
 *   1. llms*.txt 符合 llmstxt.org 骨架（H1 + blockquote + Markdown 链接列表），
 *      且协议统一 https://、不含受保护路由、不出现裸 URL；
 *   2. robots.txt 声明 llms.txt / llms-full.txt 并放行 AI 与中文搜索引擎；
 *   3. sitemap.xml 只含公开可索引页面，且三语页面带 hreflang 互指；
 *   4. index.html 带站点级 JSON-LD 与 llms 发现链接（不执行 JS 的爬虫也能读到）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const PUBLIC = path.join(ROOT, 'public');
const read = (p: string) => readFileSync(path.join(PUBLIC, p), 'utf8');

const FORBIDDEN_PATHS = ['/formulas', '/databases', '/dashboard', '/login', '/billing', '/admin'];

describe('llms.txt 规范', () => {
  const llms = read('llms.txt');

  it('以 H1 项目名开头，并带 blockquote 摘要', () => {
    const lines = llms.split(/\r?\n/);
    expect(lines[0]).toMatch(/^# \S/);
    expect(llms).toMatch(/^> /m);
  });

  it('分节使用 ##，链接列表为 Markdown 语法且绝对 https://', () => {
    expect(llms).toMatch(/^## /m);
    const linkLines = llms.split(/\r?\n/).filter((l) => l.startsWith('- '));
    expect(linkLines.length).toBeGreaterThan(5);
    for (const line of linkLines) {
      expect(line).toMatch(/^- \[[^\]]+\]\(https:\/\/rmfood\.cn[^)]*\): \S/);
    }
  });

  it('不出现裸 URL、明文 http:// 与受保护路由', () => {
    const lines = llms.split(/\r?\n/);
    for (const line of lines) {
      expect(line.trim()).not.toMatch(/^https?:\/\//);
    }
    expect(llms).not.toMatch(/http:\/\/rmfood\.cn/);
    for (const p of FORBIDDEN_PATHS) expect(llms).not.toContain(p);
  });
});

describe('llms-full.txt 完整说明', () => {
  const full = read('llms-full.txt');

  it('存在且具备 H1 / blockquote / 分节', () => {
    expect(full.length).toBeGreaterThan(1000);
    expect(full).toMatch(/^# \S/m);
    expect(full).toMatch(/^> /m);
    expect(full).toMatch(/^## /m);
  });

  it('协议统一 https:// 且不含受保护路由', () => {
    expect(full).not.toMatch(/http:\/\/rmfood\.cn/);
    for (const p of FORBIDDEN_PATHS) expect(full).not.toContain(p);
  });
});

describe('robots.txt 声明', () => {
  const robots = read('robots.txt');

  it('指向 llms.txt / llms-full.txt 与两份 sitemap', () => {
    expect(robots).toContain('https://rmfood.cn/llms.txt');
    expect(robots).toContain('https://rmfood.cn/llms-full.txt');
    expect(robots).toContain('Sitemap: https://rmfood.cn/sitemap.xml');
    expect(robots).toContain('Sitemap: https://rmfood.cn/sitemap-news.xml');
  });

  it('放行生成式引擎与中文搜索引擎', () => {
    for (const ua of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Baiduspider', 'Sogou web spider']) {
      expect(robots).toContain(`User-agent: ${ua}`);
    }
    expect(robots).toContain('Allow: /llms.txt');
    expect(robots).toContain('Allow: /llms-full.txt');
  });
});

describe('sitemap.xml 内容', () => {
  const sitemap = read('sitemap.xml');

  it('仅 https://rmfood.cn，且不含受保护或不存在路由', () => {
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBeGreaterThan(20);
    expect(new Set(locs).size).toBe(locs.length);
    for (const loc of locs) expect(loc).toMatch(/^https:\/\/rmfood\.cn(\/|$)/);
    for (const p of FORBIDDEN_PATHS) expect(sitemap).not.toContain(p);
    expect(sitemap).not.toContain('http://rmfood.cn');
  });

  it('三语页面带 xhtml:link hreflang 互指', () => {
    expect(sitemap).toContain('xmlns:xhtml');
    expect(sitemap).toContain('hreflang="zh-CN"');
    expect(sitemap).toContain('hreflang="en"');
    expect(sitemap).toContain('hreflang="de"');
    expect(sitemap).toContain('hreflang="x-default"');
  });
});

describe('index.html 静态 GEO 信号', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  it('带 llms 发现链接与 noscript 兜底', () => {
    expect(html).toMatch(/rel="llms"/);
    expect(html).toContain('/llms-full.txt');
    expect(html).toContain('<noscript>');
  });

  it('站点级 JSON-LD 可解析且包含三大实体', () => {
    const m = html.match(/<script type="application\/ld\+json" data-site-jsonld>\s*(\{[\s\S]*?\})\s*<\/script>/);
    expect(m).toBeTruthy();
    const data = JSON.parse(m![1]) as { '@graph': Array<{ '@type': string }> };
    const types = data['@graph'].map((n) => n['@type']);
    expect(types).toContain('Organization');
    expect(types).toContain('WebSite');
    expect(types).toContain('SoftwareApplication');
    expect(html).not.toMatch(/http:\/\/rmfood\.cn/);
  });
});
