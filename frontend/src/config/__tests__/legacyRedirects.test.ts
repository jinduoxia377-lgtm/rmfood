/**
 * 旧站重定向配置的静态约束。
 *
 * 活体验证在 scripts/check-redirects.ts（需要 dev server）。
 * 这里只守住几条改配置时最容易破的规矩，成本低、跑得快。
 */
import { describe, expect, it } from 'vitest';
import { LEGACY_PATHS, LEGACY_REDIRECTS } from '@/config/legacyRedirects';

/** 新站确实存在的公开路径。新增目标页时同步这里，否则本测试会拦住你。 */
const EXISTING_TARGETS = new Set([
  '/',
  '/products',
  '/quality',
  '/partners',
  '/contact',
  '/about',
  '/news',
  '/privacy',
  '/terms',
]);

describe('legacyRedirects', () => {
  it('每条映射都有 from / to / 说明', () => {
    for (const r of LEGACY_REDIRECTS) {
      expect(r.from, 'from 为空').toBeTruthy();
      expect(r.to, 'to 为空').toBeTruthy();
      expect(r.note.trim().length, `${r.from} 缺说明`).toBeGreaterThan(8);
      expect(r.legacyTitle.trim().length, `${r.from} 缺旧页标题`).toBeGreaterThan(0);
    }
  });

  it('旧路径格式统一：前导斜杠、无尾斜杠、全小写', () => {
    for (const p of LEGACY_PATHS) {
      expect(p.startsWith('/'), `${p} 缺前导斜杠`).toBe(true);
      expect(p.endsWith('/'), `${p} 不该有尾斜杠`).toBe(false);
      expect(p, `${p} 应为小写`).toBe(p.toLowerCase());
    }
  });

  it('旧路径不重复', () => {
    expect(new Set(LEGACY_PATHS).size).toBe(LEGACY_PATHS.length);
  });

  it('目标页必须真实存在（否则等于把旧流量送到 404）', () => {
    for (const r of LEGACY_REDIRECTS) {
      expect(EXISTING_TARGETS.has(r.to), `${r.from} → ${r.to} 目标页不存在`).toBe(true);
    }
  });

  it('不得自指（旧路径不能重定向到自己）', () => {
    for (const r of LEGACY_REDIRECTS) {
      expect(r.from).not.toBe(r.to);
    }
  });

  it('保留旧站原始拼写 bolg（改回 blog 会漏掉旧链接）', () => {
    expect(LEGACY_PATHS).toContain('/bolg');
    expect(LEGACY_PATHS).not.toContain('/blog');
  });
});
