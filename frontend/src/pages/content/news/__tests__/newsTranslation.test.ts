import { describe, expect, it } from 'vitest';
import type { ArticleTranslation } from '@/api/newsAdmin';
import {
  EMPTY_MT_INFO,
  copySourceIntoDraft,
  emptyTranslationForm,
  formatMtTime,
  EMPTY_MT_INFO,
  isMtInfoEqual,
  defaultTranslationSlug,
  isMtUnavailableCode,
  mtReplacesHumanDraft,
  isMtPending,
  isMtReviewed,
  mtBlocksPublish,
  mtInfoFrom,
  mtNeedsOverwriteConfirm,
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
    mt_status: null,
    mt_provider: null,
    mt_model: null,
    mt_generated_at: null,
    mt_reviewed_at: null,
    mt_reviewed_by: null,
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

describe('mtInfoFrom', () => {
  it('未生成机器翻译的译文一律视为空', () => {
    expect(mtInfoFrom(null)).toEqual(EMPTY_MT_INFO);
    expect(mtInfoFrom(undefined)).toEqual(EMPTY_MT_INFO);
    expect(mtInfoFrom(fullTranslation())).toEqual(EMPTY_MT_INFO);
  });

  it('机器稿投影出 provider / model / 时间，状态为待审', () => {
    const info = mtInfoFrom({
      ...fullTranslation(),
      mt_status: 'pending_review',
      mt_provider: 'openai',
      mt_model: 'agnes-3.0-flash',
      mt_generated_at: '2026-12-22T00:53:24Z',
      mt_reviewed_at: null,
    });
    expect(info.status).toBe('pending_review');
    expect(info.provider).toBe('openai');
    expect(info.model).toBe('agnes-3.0-flash');
    expect(info.generatedAt).toBe('2026-12-22T00:53:24Z');
    expect(info.reviewedAt).toBeNull();
  });

  it('已校订的机器稿带上校订时间', () => {
    const info = mtInfoFrom({
      ...fullTranslation(),
      mt_status: 'reviewed',
      mt_generated_at: '2026-12-22T00:53:24Z',
      mt_reviewed_at: '2026-12-22T01:10:00Z',
    });
    expect(info.status).toBe('reviewed');
    expect(info.reviewedAt).toBe('2026-12-22T01:10:00Z');
  });
});

describe('机器翻译发布闸门', () => {
  const pending = mtInfoFrom({
    ...fullTranslation(),
    mt_status: 'pending_review',
    mt_generated_at: '2026-12-22T00:53:24Z',
  });
  const reviewed = mtInfoFrom({
    ...fullTranslation(),
    mt_status: 'reviewed',
    mt_generated_at: '2026-12-22T00:53:24Z',
    mt_reviewed_at: '2026-12-22T01:10:00Z',
  });

  it('只有待审会挡住发布（与后端 409 TRANSLATION_NEEDS_REVIEW 对齐）', () => {
    expect(mtBlocksPublish(pending)).toBe(true);
    expect(mtBlocksPublish(reviewed)).toBe(false);
    expect(mtBlocksPublish(EMPTY_MT_INFO)).toBe(false);
  });

  it('只有已校订的稿重新机翻才需要二次确认', () => {
    expect(mtNeedsOverwriteConfirm(reviewed)).toBe(true);
    expect(mtNeedsOverwriteConfirm(pending)).toBe(false);
    expect(mtNeedsOverwriteConfirm(EMPTY_MT_INFO)).toBe(false);
  });

  it('isMtPending / isMtReviewed 互斥', () => {
    expect(isMtPending(pending)).toBe(true);
    expect(isMtReviewed(pending)).toBe(false);
    expect(isMtReviewed(reviewed)).toBe(true);
    expect(isMtPending(reviewed)).toBe(false);
    expect(isMtPending(EMPTY_MT_INFO)).toBe(false);
  });
});

describe('formatMtTime', () => {
  it('ISO 串格式化为本地 yyyy-MM-dd HH:mm', () => {
    const out = formatMtTime('2026-12-22T00:53:24Z');
    expect(out).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it('空值返回空串，非法值原样返回', () => {
    expect(formatMtTime(null)).toBe('');
    expect(formatMtTime('not-a-date')).toBe('not-a-date');
  });
});

describe('isMtInfoEqual', () => {
  const base = {
    status: 'pending_review' as const,
    provider: 'openai',
    model: 'agnes-3.0-flash',
    generatedAt: '2026-12-22T01:12:42Z',
    reviewedAt: null,
  };

  it('五个字段全等时相等（同步 props 时不触发无意义重渲染）', () => {
    expect(isMtInfoEqual(base, { ...base })).toBe(true);
    expect(isMtInfoEqual(EMPTY_MT_INFO, { ...EMPTY_MT_INFO })).toBe(true);
  });

  it('任一字段不同即不等', () => {
    expect(isMtInfoEqual(base, { ...base, status: 'reviewed' })).toBe(false);
    expect(isMtInfoEqual(base, { ...base, reviewedAt: '2026-12-22T01:12:43Z' })).toBe(false);
    expect(isMtInfoEqual(base, { ...base, model: 'gpt-4o-mini' })).toBe(false);
    expect(isMtInfoEqual(base, { ...base, generatedAt: null })).toBe(false);
  });
});

describe('mtReplacesHumanDraft', () => {
  it('人工稿（mt_status 为空）且已有内容 → 需要确认', () => {
    expect(mtReplacesHumanDraft(EMPTY_MT_INFO, true)).toBe(true);
  });

  it('机器稿（待审 / 已校订）→ 由机翻覆盖确认负责，这里不再重复拦截', () => {
    expect(mtReplacesHumanDraft({ ...EMPTY_MT_INFO, status: 'pending_review' }, true)).toBe(false);
    expect(
      mtReplacesHumanDraft({ ...EMPTY_MT_INFO, status: 'reviewed', reviewedAt: '2026-12-22T01:12:43Z' }, true),
    ).toBe(false);
  });

  it('没有落库内容 → 首次机翻不该弹确认', () => {
    expect(mtReplacesHumanDraft(EMPTY_MT_INFO, false)).toBe(false);
  });
});

describe('isMtUnavailableCode', () => {
  it('凭证失效 / 未配置模型 → 重试无用，要挡住入口', () => {
    expect(isMtUnavailableCode('MT_CREDENTIAL_INVALID')).toBe(true);
    expect(isMtUnavailableCode('MT_UNAVAILABLE')).toBe(true);
  });

  it('偶发上游错误 / 内容问题 → 不挡，用户该重试或改内容', () => {
    expect(isMtUnavailableCode('MT_UPSTREAM_ERROR')).toBe(false);
    expect(isMtUnavailableCode('MT_INVALID_OUTPUT')).toBe(false);
    expect(isMtUnavailableCode('MT_LINK_LOST')).toBe(false);
    expect(isMtUnavailableCode(null)).toBe(false);
  });
});

describe('defaultTranslationSlug', () => {
  it('常规文章 slug：直接拼语言后缀', () => {
    expect(defaultTranslationSlug('rhein-whitepaper-2026', 'en')).toBe('rhein-whitepaper-2026-en');
  });

  it('文章 slug 已经 80 字符时，后缀不能把总长顶出限制', () => {
    const base = 'a'.repeat(80);
    const slug = defaultTranslationSlug(base, 'de');
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-de')).toBe(true);
  });

  it('截断处落在连字符上时不留悬空连字符', () => {
    const base = `${'a'.repeat(76)}--tail`;
    const slug = defaultTranslationSlug(base, 'en');
    expect(slug).not.toContain('--');
    expect(slug.length).toBeLessThanOrEqual(80);
  });

  it('没有文章 slug 时返回空串（交给用户填写）', () => {
    expect(defaultTranslationSlug('   ', 'en')).toBe('');
  });
});
