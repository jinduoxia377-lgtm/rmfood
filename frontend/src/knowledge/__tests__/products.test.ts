/**
 * 产品主数据一致性测试
 *
 * 为什么必须测：/products 列表与详情都直接消费 PRODUCTS，
 * 一旦 slug 漏登记，categoryOf() 会静默回落到 'plant'，
 * 页面上就出现「牡蛎肽归到植物类」这种不会报错的错分类。
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CATEGORIES,
  CATEGORY_OF,
  PRODUCTS,
  categoryOf,
  countByCategory,
  posterFor,
  productsOf,
  productsWithDetail,
} from '../products';

// vitest 以 frontend/ 为 root 运行，public/ 就在进程工作目录下。
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

describe('产品主数据', () => {
  it('每个产品都显式登记了原料族', () => {
    const unmapped = PRODUCTS.filter((p) => !(p.slug in CATEGORY_OF)).map((p) => p.slug);
    expect(unmapped).toEqual([]);
  });

  it('slug 唯一且非空', () => {
    const slugs = PRODUCTS.map((p) => p.slug);
    expect(slugs.every((s) => typeof s === 'string' && s.length > 0)).toBe(true);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('分类计数之和等于总数', () => {
    const counts = countByCategory();
    const sum = CATEGORIES.reduce((acc, c) => acc + counts[c], 0);
    expect(sum).toBe(PRODUCTS.length);
  });

  it('productsOf 按族过滤，all 返回全量', () => {
    expect(productsOf('all')).toHaveLength(PRODUCTS.length);
    for (const c of CATEGORIES) {
      expect(productsOf(c).every((p) => categoryOf(p.slug) === c)).toBe(true);
    }
  });

  it('海报图路径在 public 下真实存在', () => {
    for (const p of PRODUCTS) {
      const poster = posterFor(p.slug);
      if (poster === null) continue;
      expect(poster.startsWith('/')).toBe(true);
      expect(fs.existsSync(path.join(PUBLIC_DIR, poster)), `${p.slug} 海报缺失: ${poster}`).toBe(true);
    }
  });

  it('有正文的产品数不超过总数', () => {
    expect(productsWithDetail()).toBeGreaterThanOrEqual(0);
    expect(productsWithDetail()).toBeLessThanOrEqual(PRODUCTS.length);
  });
});
