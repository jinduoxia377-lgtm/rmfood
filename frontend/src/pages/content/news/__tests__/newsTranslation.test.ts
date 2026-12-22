import { describe, expect, it } from 'vitest';
import type { ArticleTranslation } from '@/api/newsAdmin';
import {
  copySourceIntoDraft,
  emptyTranslationForm,
  isTranslationFormEqual,
  toTranslationPayload,
  translationCompleteness,
  translationMissingFields,
  translationToForm,
  type TranslationSource,
} from '../newsTranslation';

const SOURCE: TranslationSource = {
  slug: 'rhein-summit',
  title: '莱茵峰会',
  subtitle: '副标题',
  summary: '摘要内容',
  content_markdown: '## 正文\n\n内容',
};

function fullTranslation(): ArticleTranslation {
  return {
    locale: 'en',
    slug: 'rhein-summit-en',
    title: 'Rhein Summit',
    subtitle: 'Subtitle',
    summary: 'Summary',
    content_markdown: '# Body',
    seo_title: 'SEO title',
    seo_description: 'SEO description',
    seo_keywords: ['peptide'],
    geo_answer: 'Answer',
    geo_takeaways: ['one'],
    geo_faq: [{ question: 'Q', answer: 'A' }],
    geo_citations: [{ title: 'T', url: 'https://example.com', publisher: 'P' }],
    geo_entities: ['entity'],
    geo_target_queries: ['query'],
    is_published: false,
    published_at: null,
    updated_at: '2026-12-21T10:00:00',
    created_at: '2026-12-20T10:00:00',
  };
}

describe('emptyTranslationForm', () => {
  it('按中文 slug 派生本地化 slug，其余字段为空', () => {
    const form = emptyTranslationForm('de', 'rhein-summit');
    expect(form.locale).toBe('de');
    expect(form.slug).toBe('rhein-summit-de');
    expect(form.title).toBe('');
    expect(form.base_updated_at).toBeNull();
    expect(form.geo.geo_takeaways).toEqual([]);
  });

  it('没有中文 slug 时 slug 留空', () => {
    expect(emptyTranslationForm('en', '').slug).toBe('');
  });
});

describe('translationToForm', () => {
  it('映射全部字段（含 geo）并带上 base_updated_at', () => {
    const form = translationToForm(fullTranslation());
    expect(form.locale).toBe('en');
    expect(form.slug).toBe('rhein-summit-en');
    expect(form.seo_title).toBe('SEO title');
    expect(form.base_updated_at).toBe('2026-12-21T10:00:00');
    expect(form.geo.geo_answer).toBe('Answer');
    expect(form.geo.geo_faq).toEqual([{ question: 'Q', answer: 'A' }]);
    expect(form.geo.seo_keywords).toEqual(['peptide']);
  });

  it('null 字段归一化为空串', () => {
    const form = translationToForm({
      ...fullTranslation(),
      subtitle: null,
      summary: null,
      seo_title: null,
      seo_description: null,
      updated_at: null,
    });
    expect(form.subtitle).toBe('');
    expect(form.summary).toBe('');
    expect(form.seo_title).toBe('');
    expect(form.base_updated_at).toBeNull();
  });
});

describe('toTranslationPayload', () => {
  it('展开 geo 字段并保留 base_updated_at', () => {
    const form = {
      ...translationToForm(fullTranslation()),
      base_updated_at: '2026-12-21T11:00:00',
    };
    const payload = toTranslationPayload(form);
    expect(payload.slug).toBe('rhein-summit-en');
    expect(payload.geo_answer).toBe('Answer');
    expect(payload.geo_takeaways).toEqual(['one']);
    expect(payload.seo_keywords).toEqual(['peptide']);
    expect(payload.base_updated_at).toBe('2026-12-21T11:00:00');
  });

  it('空字符串转 null，slug 去首尾空白', () => {
    const payload = toTranslationPayload({
      ...emptyTranslationForm('en', 'x'),
      slug: '  x-en  ',
      subtitle: '',
      summary: '',
    });
    expect(payload.slug).toBe('x-en');
    expect(payload.subtitle).toBeNull();
    expect(payload.summary).toBeNull();
    expect(payload.geo_answer).toBeNull();
  });
});

describe('translationMissingFields', () => {
  it('按固定顺序返回缺失字段', () => {
    const form = { ...emptyTranslationForm('en', ''), title: 'Only title' };
    expect(translationMissingFields(form)).toEqual(['slug', 'content_markdown']);
  });

  it('全部齐全时返回空数组', () => {
    expect(
      translationMissingFields({
        ...emptyTranslationForm('en', 'x'),
        title: 'T',
        content_markdown: 'B',
      }),
    ).toEqual([]);
  });
});

describe('translationCompleteness', () => {
  it('0 / 25 / 50 / 75 / 100 逐级递增', () => {
    const base = { ...emptyTranslationForm('en', ''), slug: '', title: '', content_markdown: '' };
    expect(translationCompleteness(base)).toBe(0);
    expect(translationCompleteness({ ...base, slug: 'a' })).toBe(25);
    expect(translationCompleteness({ ...base, slug: 'a', title: 'b' })).toBe(50);
    expect(translationCompleteness({ ...base, slug: 'a', content_markdown: 'c' })).toBe(75);
    expect(
      translationCompleteness({ ...base, slug: 'a', title: 'b', content_markdown: 'c' }),
    ).toBe(100);
  });
});

describe('copySourceIntoDraft', () => {
  it('只填空字段，不覆盖已有内容', () => {
    const form = { ...emptyTranslationForm('en', 'rhein-summit'), title: 'My title' };
    const next = copySourceIntoDraft(form, SOURCE);
    expect(next.title).toBe('My title');
    expect(next.summary).toBe('摘要内容');
    expect(next.content_markdown).toBe('## 正文\n\n内容');
    expect(next.subtitle).toBe('副标题');
    expect(next.slug).toBe('rhein-summit-en');
  });

  it('slug 已有内容时不改', () => {
    const form = { ...emptyTranslationForm('en', 'rhein-summit'), slug: 'custom-slug' };
    expect(copySourceIntoDraft(form, SOURCE).slug).toBe('custom-slug');
  });
});

describe('isTranslationFormEqual', () => {
  it('相同内容判等', () => {
    const a = translationToForm(fullTranslation());
    const b = translationToForm(fullTranslation());
    expect(isTranslationFormEqual(a, b)).toBe(true);
  });

  it('任一字段不同即不等', () => {
    const a = translationToForm(fullTranslation());
    expect(isTranslationFormEqual(a, { ...a, title: 'x' })).toBe(false);
    expect(
      isTranslationFormEqual(a, { ...a, geo: { ...a.geo, geo_answer: 'x' } }),
    ).toBe(false);
    expect(isTranslationFormEqual(a, { ...a, base_updated_at: 'other' })).toBe(false);
    expect(isTranslationFormEqual(a, { ...a, locale: 'de' })).toBe(false);
  });

  it('geo 列表长度不同即不等', () => {
    const a = translationToForm(fullTranslation());
    expect(
      isTranslationFormEqual(a, { ...a, geo: { ...a.geo, geo_faq: [] } }),
    ).toBe(false);
  });
});
