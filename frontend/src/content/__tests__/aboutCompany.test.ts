/**
 * /about 文案契约的三语一致性。
 *
 * 这一页的文案不走 i18n 命名空间，而是 content/aboutCompany 下的三个 TS 对象，
 * 因此 i18n:guard 管不到它 —— 只能靠这里守住：
 *   - 三语结构必须完全同形（组件按字段名与数组下标取值，缺一个字段就渲染空白）；
 *   - 英德不得残留中文（翻译漏句是这一页最容易出的错）；
 *   - 免责声明必须存在且没被译丢。
 */
import { describe, expect, it } from 'vitest';
import { aboutCompanyZhCN } from '../aboutCompany/zh-CN';
import { aboutCompanyEnUS } from '../aboutCompany/en-US';
import { aboutCompanyDeDE } from '../aboutCompany/de-DE';
import type { AboutCompanyCopy } from '../aboutCompany/types';

type Shape = Record<string, unknown>;

/** 把文案对象压成「路径 → 类型/长度」的形状描述 */
function shapeOf(node: unknown, prefix = ''): Shape {
  if (Array.isArray(node)) {
    return { [prefix]: `array(${node.length})` };
  }
  if (node !== null && typeof node === 'object') {
    return Object.entries(node as Record<string, unknown>).reduce<Shape>(
      (acc, [k, v]) => ({ ...acc, ...shapeOf(v, prefix ? `${prefix}.${k}` : k) }),
      {},
    );
  }
  return { [prefix]: typeof node };
}

/** 收集全部字符串值 */
function strings(node: unknown, prefix = ''): [string, string][] {
  if (typeof node === 'string') return [[prefix, node]];
  if (node === null || typeof node !== 'object') return [];
  if (Array.isArray(node)) {
    return node.flatMap((v, i) => strings(v, `${prefix}[${i}]`));
  }
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    strings(v, prefix ? `${prefix}.${k}` : k),
  );
}

const copies: [string, AboutCompanyCopy][] = [
  ['zh-CN', aboutCompanyZhCN],
  ['en-US', aboutCompanyEnUS],
  ['de-DE', aboutCompanyDeDE],
];

const zhShape = shapeOf(aboutCompanyZhCN);

describe('aboutCompany copy', () => {
  it('英德结构（字段名 + 数组长度）与中文完全一致', () => {
    expect(shapeOf(aboutCompanyEnUS)).toEqual(zhShape);
    expect(shapeOf(aboutCompanyDeDE)).toEqual(zhShape);
  });

  it('数组长度符合组件预期（照片与图片 import 按下标对齐）', () => {
    expect(aboutCompanyZhCN.photos).toHaveLength(4);
    expect(aboutCompanyZhCN.products).toHaveLength(8);
    expect(aboutCompanyZhCN.applications).toHaveLength(6);
    expect(aboutCompanyZhCN.processSteps).toHaveLength(6);
    expect(aboutCompanyZhCN.advantages).toHaveLength(4);
    expect(aboutCompanyZhCN.facts).toHaveLength(3);
  });

  it('英德文案不得残留中文', () => {
    for (const [lang, copy] of copies) {
      if (lang === 'zh-CN') continue;
      for (const [key, value] of strings(copy)) {
        expect(/[\u4e00-\u9fff]/.test(value), `${lang}:${key} 含中文：${value.slice(0, 40)}`).toBe(false);
      }
    }
  });

  it('任何一语文案都不为空、不含感叹号', () => {
    for (const [lang, copy] of copies) {
      for (const [key, value] of strings(copy)) {
        expect(value.trim(), `${lang}:${key} 为空`).not.toBe('');
        expect(value.includes('！') || value.includes('!'), `${lang}:${key} 含感叹号`).toBe(false);
      }
    }
  });

  it('免责声明三语齐全（不得译丢）', () => {
    for (const [lang, copy] of copies) {
      expect(copy.productsSection.disclaimer.trim().length, `${lang} disclaimer`).toBeGreaterThan(20);
      expect(copy.qualitySection.qualNote.trim().length, `${lang} qualNote`).toBeGreaterThan(20);
      expect(copy.productsSection.stripNote.trim().length, `${lang} stripNote`).toBeGreaterThan(10);
      expect(copy.qualitySection.processNote.trim().length, `${lang} processNote`).toBeGreaterThan(10);
      expect(copy.colophon.note.trim().length, `${lang} colophon.note`).toBeGreaterThan(20);
    }
  });

  it('SEO description 长度落在合理区间', () => {
    for (const [lang, copy] of copies) {
      const len = copy.seo.description.length;
      expect(len, `${lang} seo.description 过短`).toBeGreaterThan(70);
      expect(len, `${lang} seo.description 过长`).toBeLessThan(220);
    }
  });

  it('照片尺寸三语一致（尺寸是数据不是文案）', () => {
    const sizes = (c: AboutCompanyCopy) => c.photos.map((p) => `${p.width}x${p.height}`).join(',');
    expect(sizes(aboutCompanyEnUS)).toBe(sizes(aboutCompanyZhCN));
    expect(sizes(aboutCompanyDeDE)).toBe(sizes(aboutCompanyZhCN));
  });
});
