import { describe, expect, it } from 'vitest';
import {
  emptyGeoForm,
  extractGeoDraft,
  geoFromPartial,
  geoScore,
  geoToPayload,
  mergeGeoDraft,
  splitKeywordInput,
  stripInlineMarkdown,
} from '../newsGeo';

describe('geoFromPartial', () => {
  it('null / undefined 归一化为空表单', () => {
    expect(geoFromPartial(null)).toEqual(emptyGeoForm());
    expect(geoFromPartial(undefined)).toEqual(emptyGeoForm());
  });

  it('缺失字段按空值处理，已有字段原样保留', () => {
    const form = geoFromPartial({
      geo_answer: '答案',
      geo_takeaways: ['一', '二'],
      seo_keywords: ['肽'],
    });
    expect(form.geo_answer).toBe('答案');
    expect(form.geo_takeaways).toEqual(['一', '二']);
    expect(form.seo_keywords).toEqual(['肽']);
    expect(form.geo_faq).toEqual([]);
    expect(form.geo_entities).toEqual([]);
    expect(form.geo_target_queries).toEqual([]);
  });

  it('FAQ / 引用条目字段缺失时补空串', () => {
    const form = geoFromPartial({
      geo_faq: [{ question: 'Q' } as { question: string; answer: string }],
      geo_citations: [{ title: 'T' } as { title: string; url: string }],
    });
    expect(form.geo_faq[0]).toEqual({ question: 'Q', answer: '' });
    expect(form.geo_citations[0].url).toBe('');
  });
});

describe('geoToPayload', () => {
  it('空串转 null，数组去空白与空项', () => {
    const payload = geoToPayload({
      ...emptyGeoForm(),
      geo_answer: '   ',
      geo_takeaways: [' 一 ', '', '  '],
      geo_entities: [' 肽 ', ''],
    });
    expect(payload.geo_answer).toBeNull();
    expect(payload.geo_takeaways).toEqual(['一']);
    expect(payload.geo_entities).toEqual(['肽']);
  });

  it('FAQ 只保留问答齐全的条目', () => {
    const payload = geoToPayload({
      ...emptyGeoForm(),
      geo_faq: [
        { question: 'Q1', answer: 'A1' },
        { question: 'Q2', answer: '' },
        { question: '', answer: 'A3' },
      ],
    });
    expect(payload.geo_faq).toEqual([{ question: 'Q1', answer: 'A1' }]);
  });

  it('来源必须是 http(s) 且标题非空', () => {
    const payload = geoToPayload({
      ...emptyGeoForm(),
      geo_citations: [
        { title: '好来源', url: 'https://example.com/a' },
        { title: '坏来源', url: 'javascript:alert(1)' },
        { title: '', url: 'https://example.com/b' },
      ],
    });
    expect(payload.geo_citations).toEqual([
      { title: '好来源', url: 'https://example.com/a', publisher: null },
    ]);
  });
});

describe('geoScore', () => {
  it('空表单 0 分，全部检查未通过', () => {
    const result = geoScore(emptyGeoForm());
    expect(result.score).toBe(0);
    expect(result.level).toBe('weak');
    expect(result.checks.every((check) => !check.ok)).toBe(true);
    expect(result.checks.reduce((sum, check) => sum + check.weight, 0)).toBe(100);
  });

  it('全部满足 100 分，等级 excellent', () => {
    const result = geoScore({
      seo_keywords: ['a', 'b', 'c'],
      geo_answer: '答案',
      geo_takeaways: ['1', '2', '3'],
      geo_faq: [
        { question: 'Q1', answer: 'A1' },
        { question: 'Q2', answer: 'A2' },
      ],
      geo_citations: [{ title: 'T', url: 'https://example.com' }],
      geo_entities: ['x', 'y', 'z'],
      geo_target_queries: [],
    });
    expect(result.score).toBe(100);
    expect(result.level).toBe('excellent');
    expect(result.checks.every((check) => check.ok)).toBe(true);
  });

  it('部分满足按半分给分，但清单不打勾', () => {
    const result = geoScore({
      ...emptyGeoForm(),
      geo_answer: '答案',
      geo_takeaways: ['1'],
    });
    // 摘要 30 + 要点半分 round(25/2)=13
    expect(result.score).toBe(43);
    expect(result.level).toBe('weak');
    const takeaways = result.checks.find((check) => check.key === 'takeaways');
    expect(takeaways?.ok).toBe(false);
    expect(takeaways?.earned).toBe(13);
  });

  it('80 分及以上为 excellent，50 分及以上为 good', () => {
    // 30 + 25 + 15 + 15 = 85
    expect(
      geoScore({
        ...emptyGeoForm(),
        geo_answer: 'a',
        geo_takeaways: ['1', '2', '3'],
        geo_faq: [
          { question: 'Q1', answer: 'A1' },
          { question: 'Q2', answer: 'A2' },
        ],
        geo_citations: [{ title: 'T', url: 'https://e.com' }],
      }).level,
    ).toBe('excellent');
    // 30 + 25 = 55
    expect(
      geoScore({ ...emptyGeoForm(), geo_answer: 'a', geo_takeaways: ['1', '2', '3'] }).level,
    ).toBe('good');
  });
});

describe('stripInlineMarkdown', () => {
  it('去掉标题、列表、强调与链接语法', () => {
    expect(stripInlineMarkdown('## 标题')).toBe('标题');
    expect(stripInlineMarkdown('- 列表项')).toBe('列表项');
    expect(stripInlineMarkdown('**加粗** 与 `代码`')).toBe('加粗 与 代码');
    expect(stripInlineMarkdown('[文字](https://example.com)')).toBe('文字');
    expect(stripInlineMarkdown('![图](https://e.com/a.png)')).toBe('');
  });
});

describe('extractGeoDraft', () => {
  it('优先使用摘要作为 AI 摘要', () => {
    const draft = extractGeoDraft({
      summary: '这是摘要。',
      content_markdown: '## 标题\n\n正文第一段。',
    });
    expect(draft.geo_answer).toBe('这是摘要。');
  });

  it('无摘要时取正文第一段非标题内容', () => {
    const draft = extractGeoDraft({
      content_markdown: '## 小标题\n\n正文第一段内容。\n\n第二段。',
    });
    expect(draft.geo_answer).toBe('正文第一段内容。');
  });

  it('长摘要截断到 160 字以内', () => {
    const draft = extractGeoDraft({ summary: '字'.repeat(400) });
    expect((draft.geo_answer ?? '').length).toBeLessThanOrEqual(161);
  });

  it('优先用列表项作为要点，没有列表则用标题', () => {
    expect(
      extractGeoDraft({ content_markdown: '- 要点一\n- 要点二\n- 要点三' }).geo_takeaways,
    ).toEqual(['要点一', '要点二', '要点三']);
    expect(
      extractGeoDraft({ content_markdown: '## 一\n## 二\n### 三' }).geo_takeaways,
    ).toEqual(['一', '二', '三']);
  });

  it('忽略围栏代码块里的内容', () => {
    const draft = extractGeoDraft({
      content_markdown: '```\n# 代码里的标题\n- 代码里的列表\n```\n\n正文。',
    });
    expect(draft.geo_takeaways ?? []).toEqual([]);
    expect(draft.geo_answer).toBe('正文。');
  });

  it('提取加粗与反引号实体，并同步前 5 个关键词', () => {
    const draft = extractGeoDraft({
      content_markdown: '**活性肽** 与 `GLP-1` 相关。',
    });
    expect(draft.geo_entities).toEqual(['活性肽', 'GLP-1']);
    expect(draft.seo_keywords).toEqual(['活性肽', 'GLP-1']);
  });

  it('空输入不返回任何字段', () => {
    expect(extractGeoDraft({})).toEqual({});
    expect(extractGeoDraft({ content_markdown: '' })).toEqual({});
  });
});

describe('mergeGeoDraft', () => {
  it('已有非空值不被草稿覆盖', () => {
    const current = {
      ...emptyGeoForm(),
      geo_answer: '我写的',
      geo_takeaways: ['保留'],
    };
    const merged = mergeGeoDraft(current, {
      geo_answer: '草稿',
      geo_takeaways: ['草稿1', '草稿2'],
    });
    expect(merged.geo_answer).toBe('我写的');
    expect(merged.geo_takeaways).toEqual(['保留']);
  });

  it('空字段用草稿填补', () => {
    const merged = mergeGeoDraft(emptyGeoForm(), {
      geo_answer: '草稿',
      geo_takeaways: ['草稿1'],
    });
    expect(merged.geo_answer).toBe('草稿');
    expect(merged.geo_takeaways).toEqual(['草稿1']);
  });

  it('不修改入参', () => {
    const current = emptyGeoForm();
    const merged = mergeGeoDraft(current, { geo_takeaways: ['x'] });
    merged.geo_takeaways.push('y');
    expect(current.geo_takeaways).toEqual([]);
  });
});

describe('splitKeywordInput', () => {
  it('支持中英文逗号、顿号与换行分隔，并去重', () => {
    expect(splitKeywordInput('肽, GLP-1，药食同源、肽')).toEqual(['肽', 'GLP-1', '药食同源']);
    expect(splitKeywordInput('a\nb')).toEqual(['a', 'b']);
  });

  it('空输入返回空数组', () => {
    expect(splitKeywordInput('   ')).toEqual([]);
  });
});
