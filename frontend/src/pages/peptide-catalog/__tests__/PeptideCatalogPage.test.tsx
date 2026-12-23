/**
 * 食源活性多肽目录页测试
 *
 * 锁四件事：24 条全部渲染（分类分组不漏）、检索能收敛到命中项、空结果走空态并可一键清除、
 * 底部「数据说明」区把数据集级要素（标注图例 12 / 证据等级 4 / 数据边界 8 / 范围 / 快照日期）上屏。
 *
 * 注意：`src/tests/setup.ts` 全局把 react-router 的 Link 替换为「只渲染 children」，
 * 因此这里按 `.catalog-card__body` 计数，而不是 role="link" 或 `.catalog-card`。
 *
 * 数据说明区的三张表来自 loader 的 `loadPeptideCatalogMeta()`（读 JSON 的 `_meta`），
 * 这里直接走真实数据，锁住 7 / 4 / 15 的真实行数与范围声明。
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { loadPeptideCatalogMeta } from '@/knowledge/peptideCatalog';
import PeptideCatalogPage from '../PeptideCatalogPage';
import { findConfidentialHits, renderedText } from './confidentialDom';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/peptide-dictionary']}>
        <PeptideCatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const cardCount = (container: HTMLElement) =>
  container.querySelectorAll('.catalog-card__body').length;

afterEach(async () => {
  await i18n.changeLanguage('zh-CN');
});

describe('PeptideCatalogPage', () => {
  it('渲染全部 74 个条目卡片，并按来源分类分组', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    expect(cardCount(container)).toBe(74);

    // 多肽卡不再以「别名」语义展示 catalogItemAlias（它实际是代表序列/组成）
    expect(container.querySelectorAll('.catalog-card__alias')).toHaveLength(0);
    // 摘要两行截断但有 title，可悬停读全文
    const summaries = container.querySelectorAll('.catalog-card__summary');
    expect(summaries).toHaveLength(74);
    for (const summary of summaries) {
      expect(summary.getAttribute('title')).toBe(summary.textContent);
    }

    for (const category of ['乳源', '植物源', '动物源', '水产源', '其他与统称']) {
      expect(screen.getByRole('heading', { name: new RegExp(category) })).toBeInTheDocument();
    }
  });

  it('按代表序列检索：输入 YPFPGPI 后只剩 β-酪啡肽', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('检索食源活性多肽'), { target: { value: 'YPFPGPI' } });

    await waitFor(() => expect(cardCount(container)).toBe(1));
    expect(screen.getByText('β-酪啡肽')).toBeInTheDocument();
    expect(screen.queryByText('乳三肽')).not.toBeInTheDocument();
  });

  it('按来源分类筛选：选「植物源」后只剩该类条目', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /植物源/ }));

    await waitFor(() => expect(cardCount(container)).toBe(28));
    expect(screen.queryByText('乳三肽')).not.toBeInTheDocument();
  });

  it('无结果时显示空态，并可一键清除检索条件', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('检索食源活性多肽'), {
      target: { value: '不存在的关键词' },
    });

    await waitFor(() => expect(screen.getByText('没有匹配的条目')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '清除检索条件' }));

    await waitFor(() => expect(cardCount(container)).toBe(74));
  });

  it('数据说明区：三张表的行数为 12 / 4 / 8，高优先级行可见', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    const annotation = screen.getByRole('table', { name: '标注图例' });
    expect(annotation.querySelectorAll('tbody tr')).toHaveLength(12);

    const evidence = screen.getByRole('table', { name: '证据等级' });
    expect(evidence.querySelectorAll('tbody tr')).toHaveLength(4);

    const gaps = screen.getByRole('table', { name: '数据边界与更新' });
    expect(gaps.querySelectorAll('tbody tr')).toHaveLength(8);

    // 高优先级行有视觉强调，优先级原样渲染
    expect(gaps.querySelectorAll('.catalog-notes__row--p0').length).toBeGreaterThan(0);
    expect(within(gaps).getAllByText('高').length).toBeGreaterThan(0);

  });

  it('数据说明区：数据集范围、快照日期与分类描述都上屏', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    // 范围说明是数据值原文（中文），说明哪些纳入/不纳入
    expect(screen.getByText(/本目录以实验测定数据为准/)).toBeInTheDocument();
    expect(screen.getByText('2026-12-16')).toBeInTheDocument();
    // 分类描述（此前从未上屏的数据要素）
    expect(screen.getByText('牛乳来源的酪蛋白/乳清水解物与乳源活性肽。')).toBeInTheDocument();
  });

  it('口径说明：默认收起、可展开，正文披露口径与 LP-19，且排在数据集范围之后', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    const details = container.querySelector(
      '.catalog-notes__details',
    ) as HTMLDetailsElement | null;
    expect(details).not.toBeNull();
    // 默认收起
    expect(details!.open).toBe(false);

    const summary = details!.querySelector('summary')!;
    expect(summary.textContent).toBe('口径说明');

    const body = details!.querySelector('.catalog-notes__details-body')!;
    expect(body.getAttribute('lang')).toBe('zh-CN');
    // 审查报告点名的两处披露：未纳入 S8 / S2 只列 23 条（缺 LP-19）
    expect(body.textContent).toContain('实验测定数据');
    expect(body.textContent).toContain('LP-19');

    // 顺序：scope → note（快照日期在其后，不影响两者的先后）
    const scope = container.querySelector('.catalog-notes__scope')!;
    expect(
      scope.compareDocumentPosition(details!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // <details>/<summary> 原生展开（键盘 Enter/Space 走同一行为）
    fireEvent.click(summary);
    expect(details!.open).toBe(true);
  });

  it.each([
    ['en-US', ['Dairy source', 'Plant source', 'Animal source', 'Aquatic source', 'Other']],
    [
      'de-DE',
      ['Milchquelle', 'Pflanzliche Quelle', 'Tierische Quelle', 'Aquatische Quelle', 'Sonstige'],
    ],
  ])(
    '%s：分类标题走界面分区文案（三语齐全，不再回退英文数据名）',
    async (language, expected) => {
      await i18n.changeLanguage(language);
      const { container } = renderPage();
      await waitFor(() =>
        expect(container.querySelectorAll('.catalog-section__title')).toHaveLength(5),
      );

      for (const name of expected) {
        expect(screen.getByRole('heading', { name: new RegExp(name) })).toBeInTheDocument();
      }
      // 中文分类名不再出现在标题里
      expect(screen.queryByRole('heading', { name: /乳源/ })).not.toBeInTheDocument();
    },
  );

  it('三语 fields 均为 33 键（SAN-V1.0 键集 + sequenceTable + brochureClaim），内部口径键已删除', async () => {
    for (const language of ['zh-CN', 'en-US', 'de-DE']) {
      // 语言包按需加载，先切到该语言再取资源，避免依赖前一个用例的副作用
      await i18n.changeLanguage(language);
      const fields = i18n.getResource(
        language,
        'translation',
        'pages.peptideCatalog.fields',
      ) as Record<string, string>;
      // 33 = SAN-V1.0 的 31 键 + sequenceTable（「文献确证序列」表格字段）
      //      + brochureClaim（画册级条目的「企业画册宣称」表格字段，2026-12-23 新增）
      expect(Object.keys(fields)).toHaveLength(33);
      expect(fields).not.toHaveProperty('stabilityNote');
      // 内部决策与依据不上屏：conclusion / basis / basisSource 三个标签键同步删除
      for (const key of ['conclusion', 'basis', 'basisSource']) {
        expect(fields).not.toHaveProperty(key);
      }
      // SAN-V1.0 新增的三个公开字段
      for (const key of ['processOverview', 'processConstraintNote', 'confidentialityNote']) {
        expect(fields).toHaveProperty(key);
      }
    }
  });

  it('数据说明区：脱敏版本小节显示 SAN-V1.2、生成时间与披露声明', async () => {
    const meta = await loadPeptideCatalogMeta();
    const { container } = renderPage();
    await waitFor(() => expect(screen.getByText('乳三肽')).toBeInTheDocument());

    expect(screen.getByRole('heading', { name: '脱敏版本' })).toBeInTheDocument();
    expect(container.textContent).toContain(
      `脱敏版本：${meta.catalogSanitizationVersion}，生成于 ${meta.catalogSanitizedAt}`,
    );
    // 数据层固定披露文案一并上屏（中文原文）
    expect(screen.getByText(meta.catalogDisclosureNotice)).toBeInTheDocument();

    // 小节位于快照日期之后、标注图例之前
    const block = screen.getByRole('heading', { name: '脱敏版本' }).closest('.catalog-notes__block')!;
    const snapshot = container.querySelector('.catalog-notes__meta')!;
    const legendTitle = screen.getByRole('heading', { name: '标注图例' });
    expect(snapshot.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.compareDocumentPosition(legendTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('证据档刻度：档位与实心格数一一对应，卡片/图例/等级表三处同源', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(cardCount(container)).toBe(74));

    const byRank = new Map<number, number>();
    for (const chip of container.querySelectorAll('.catalog-card__tier[data-tier-rank]')) {
      const rank = Number(chip.getAttribute('data-tier-rank'));
      byRank.set(rank, (byRank.get(rank) ?? 0) + 1);
      // 实心格数必须等于档位，等级不靠颜色传达
      expect(chip.querySelectorAll('.evidence-gauge__seg--on')).toHaveLength(rank);
      expect(chip.querySelectorAll('.evidence-gauge__seg')).toHaveLength(4);
    }
    // 数据里的四档计数（success 22 / warning 19 / neutral 16 / info 3）
    expect([...byRank.entries()].sort((a, b) => b[0] - a[0])).toEqual([
      [4, 3],
      [3, 22],
      [2, 19],
      [1, 16],
    ]);

    // 刊头图例四档由高到低，各一处
    const legendRanks = [...container.querySelectorAll('.catalog-legend__item')].map((item) =>
      Number(item.getAttribute('data-tier-rank')),
    );
    expect(legendRanks).toEqual([4, 3, 2, 1]);

    // 数据说明「证据等级」表同样四档由高到低
    const gradeRanks = [...container.querySelectorAll('.catalog-notes__grade')].map((cell) =>
      Number(cell.getAttribute('data-tier-rank')),
    );
    expect(gradeRanks).toEqual([4, 3, 2, 1]);

    // 读屏文字与档位一致（视觉刻度的语义由它承担）
    const sr = container.querySelector('.catalog-legend__item .sr-only');
    expect(sr?.textContent).toBe('第 4 档，共 4 档');
  });

  it.each(['zh-CN', 'en-US', 'de-DE'])('%s：列表页渲染文本不含禁词', async (language) => {
    await i18n.changeLanguage(language);
    const { container } = renderPage();
    // en/de 卡片标题用英文名，不能以中文条目名等待；按卡片数量等待列表就绪
    await waitFor(() => expect(cardCount(container)).toBe(74));

    const hits = findConfidentialHits(renderedText(container));
    if (hits.length > 0) {
      console.error(`禁词命中 ${hits.length} 处：\n${hits.map((hit) => `  ${hit.term} => ${hit.matched}`).join('\n')}`);
    }
    expect(hits).toEqual([]);
  });

  it('en-US：数据说明区表头无 CJK（数据值除外）', async () => {
    await i18n.changeLanguage('en-US');
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Food-Derived Bioactive Peptides' })).toBeInTheDocument(),
    );

    for (const name of ['Annotation legend', 'Evidence grades', 'Data boundaries and updates']) {
      // 页头先于数据渲染，等表真正挂载后再检查表头
      await waitFor(() => expect(screen.getByRole('table', { name })).toBeInTheDocument());
      const table = screen.getByRole('table', { name });
      for (const th of within(table).getAllByRole('columnheader')) {
        expect(th.textContent ?? '').not.toMatch(/[\u4e00-\u9fff]/);
      }
    }
  });

  it('de-DE：数据说明区标题无 CJK', async () => {
    await i18n.changeLanguage('de-DE');
    renderPage();
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Bioaktive Peptide aus Lebensmitteln' }),
      ).toBeInTheDocument(),
    );

    expect(
      await screen.findByRole('heading', { name: 'Legende der Annotationen' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Evidenzstufen' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Datengrenzen und Aktualisierungen' })).toBeInTheDocument();
  });
});
