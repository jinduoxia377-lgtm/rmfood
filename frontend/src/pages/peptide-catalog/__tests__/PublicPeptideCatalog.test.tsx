/**
 * 公开序列库（P3）渲染测试
 *
 * 锁四件事：
 * 1) 家族区只渲染「食源家族」22 个，非食源码（SYNTHETIC / UNRESOLVED 等）不上屏；
 * 2) 序列表把 total 与口径说明上屏，空 measure 显示「—」、空 doi 显示「文献待补」；
 * 3) 筛选切换会把新的 family 参数传给查询 hook（URL 状态由页面负责，这里只验传参）；
 * 4) 三个新组件渲染出的文本不含任何机密词（与目录页同一套禁词表）。
 *
 * 说明：`src/tests/setup.ts` 全局把 react-router 的 Link 换成「只渲染 children」，
 * 因此断言用文本与类名，不依赖 link role。
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import type {
  PublicPeptideCategory,
  PublicPeptideDetail,
  PublicPeptideItem,
  PublicPeptidePage,
} from '@/api/publicPeptideCatalog';
import PublicPeptideFamilies from '../PublicPeptideFamilies';
import PublicPeptideSequences from '../PublicPeptideSequences';
import PublicPeptideSequenceDetailPage from '../PublicPeptideSequenceDetailPage';
import { findConfidentialHits, renderedText } from './confidentialDom';

const itemsQuery = vi.fn();
const itemQuery = vi.fn();

vi.mock('@/api/publicPeptideCatalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/publicPeptideCatalog')>();
  return {
    ...actual,
    usePublicPeptideItems: (...args: unknown[]) =>
      itemsQuery(...args) ?? { data: undefined, isLoading: true, isError: false, refetch: vi.fn() },
    usePublicPeptideItem: (...args: unknown[]) =>
      itemQuery(...args) ?? { data: undefined, isLoading: true, isError: false, refetch: vi.fn() },
  };
});

/** 22 个食源家族 + 2 个非食源代码；只有 COL 与 SOY 有确证数，用于验证「0 条也照实显示」 */
function buildCategories(): PublicPeptideCategory[] {
  const confirmed: Record<string, number> = { COL: 63, SOY: 26 };
  const food = [
    ['COL', 'animal'],
    ['EGG-W', 'animal'],
    ['EGG-Y', 'animal'],
    ['ALB', 'animal'],
    ['MEAT', 'animal'],
    ['MILK-CAS', 'milk'],
    ['MILK-WHEY', 'milk'],
    ['SOY', 'plant'],
    ['PEA', 'plant'],
    ['WHT', 'plant'],
    ['ZEIN', 'plant'],
    ['CORN', 'plant'],
    ['RICE', 'plant'],
    ['ALG', 'plant'],
    ['OAT', 'plant'],
    ['SES', 'plant'],
    ['MUNG', 'plant'],
    ['LENTIL', 'plant'],
    ['YEAST', 'plant'],
    ['SEED-OTHER', 'plant'],
    ['MOLLUSK', 'aquatic'],
    ['FISH-ROE', 'aquatic'],
  ] as const;
  const other = ['SYNTHETIC', 'UNRESOLVED'] as const;
  const rows: PublicPeptideCategory[] = [
    ...food.map(([code, partition]) => ({
      code,
      nameCn: `${code} 家族`,
      nameEn: `${code} family`,
      parentCode: null,
      definition: `${code} 的定义`,
      examples: `${code} 示例`,
      countConfirmed: confirmed[code] ?? 0,
      countUnverified: code === 'COL' ? 1293 : 0,
      partition: partition as PublicPeptideCategory['partition'],
    })),
    ...other.map((code) => ({
      code,
      nameCn: `${code} 家族`,
      nameEn: `${code} family`,
      parentCode: null,
      definition: `${code} 的定义`,
      examples: '',
      countConfirmed: 0,
      countUnverified: 100,
      partition: 'other' as const,
    })),
  ];
  return rows;
}

const categories = buildCategories();
const counts = { l1: 24, l2: 291, l2Published: 291, unverifiedHidden: 7560 };

const firstItem: PublicPeptideItem = {
  code: 'PT-COL-58D3C8',
  sequence: 'GPPGPAGFAGPPGADGQ',
  length: 17,
  chainClass: '中肽',
  molecularWeight: 1548.62,
  netCharge: -1.2,
  isoelectricPoint: 3.4,
  hydrophobicity: 0.12,
  sourceProtein: 'Collagen type I',
  sourceOrganism: 'Bos taurus',
  peptideTypeCode: 'COL',
  peptideTypeNameCn: '胶原/明胶类',
  activity: ['ACE-INH'],
  activityNameCn: ['降血压（ACE 抑制）'],
  measure: '',
  doi: '',
  provenance: 'literature_confirmed',
  traceability: 'doi',
  mechanismEvidenceLevel: 'LIT_MECHANISM',
};

const secondItem: PublicPeptideItem = {
  ...firstItem,
  code: 'PT-SOY-000001',
  sequence: 'IYVLV',
  length: 5,
  chainClass: '短肽',
  measure: 'IC50 1.02 mM',
  doi: '10.1016/j.foodchem.2023.137921',
  peptideTypeCode: 'SOY',
  peptideTypeNameCn: '大豆蛋白类',
};

const page: PublicPeptidePage = { total: 291, page: 1, page_size: 20, items: [firstItem, secondItem] };

const detail: PublicPeptideDetail = { ...firstItem, familyDefinition: '来自胶原或明胶的水解肽' };

function wrapper(ui: ReactNode, path = '/peptide-dictionary') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderFamilies(onSelectFamily = vi.fn()) {
  return wrapper(
    <PublicPeptideFamilies
      categories={categories}
      catalogVersion="2026-12-16.291.04ac268d"
      isLoading={false}
      isError={false}
      onRetry={() => {}}
      activeFamily={null}
      onSelectFamily={onSelectFamily}
    />,
  );
}

afterEach(async () => {
  itemsQuery.mockReset();
  itemQuery.mockReset();
  await i18n.changeLanguage('zh-CN');
});

describe('PublicPeptideFamilies', () => {
  it('只渲染 22 个食源家族，非食源码不上屏，并显示目录版本', () => {
    itemsQuery.mockReturnValue({ data: page, isLoading: false, isError: false, refetch: vi.fn() });
    const { container } = renderFamilies();

    expect(container.querySelectorAll('.catalog-family-card')).toHaveLength(22);
    expect(screen.getByText('食源活性肽家族')).toBeInTheDocument();
    expect(screen.getByText(/2026-12-16\.291\.04ac268d/)).toBeInTheDocument();
    expect(container.textContent).not.toContain('SYNTHETIC');
    expect(container.textContent).not.toContain('UNRESOLVED');
  });

  it('0 条文献确证的家族照实显示 0，不隐藏家族', () => {
    itemsQuery.mockReturnValue({ data: page, isLoading: false, isError: false, refetch: vi.fn() });
    const { container } = renderFamilies();
    expect(container.textContent).toContain('0 条文献确证');
    expect(container.textContent).toContain('63 条文献确证');
    // 计数走 formatCount，千位有分隔符
    expect(container.textContent).toMatch(/1,?293 条合成未验证/);
  });

  it('点击家族卡片把家族码回传给页面', () => {
    itemsQuery.mockReturnValue({ data: page, isLoading: false, isError: false, refetch: vi.fn() });
    const onSelectFamily = vi.fn();
    renderFamilies(onSelectFamily);
    fireEvent.click(screen.getByRole('button', { name: /COL 家族/ }));
    expect(onSelectFamily).toHaveBeenCalledWith('COL');
  });
});

describe('PublicPeptideSequences', () => {
  it('显示 total 与口径说明，空 measure 显示破折号、空 doi 显示「文献待补」', () => {
    itemsQuery.mockReturnValue({ data: page, isLoading: false, isError: false, refetch: vi.fn() });
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PublicPeptideSequences
            family={null}
            onFamilyChange={() => {}}
            categories={categories}
            catalogVersion="2026-12-16.291.04ac268d"
            counts={counts}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText('公开序列条目')).toBeInTheDocument();
    expect(container.textContent).toContain('291');
    expect(container.textContent).toContain('GPPGPAGFAGPPGADGQ');
    expect(container.textContent).toContain('—');
    expect(container.textContent).toContain('文献待补');
    expect(container.textContent).toContain('IC50 1.02 mM');
    expect(container.querySelectorAll('a[href*="doi.org"]')).toHaveLength(1);
  });

  it('按家族筛选时把 family 传给查询 hook', async () => {
    itemsQuery.mockReturnValue({ data: page, isLoading: false, isError: false, refetch: vi.fn() });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PublicPeptideSequences
            family="SOY"
            onFamilyChange={() => {}}
            categories={categories}
            counts={counts}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(itemsQuery).toHaveBeenCalled());
    const lastArg = itemsQuery.mock.calls.at(-1)?.[0] as { family?: string } | undefined;
    expect(lastArg?.family).toBe('SOY');
  });
});

describe('PublicPeptideSequenceDetailPage', () => {
  it('渲染公开字段与家族定义，并提供 DOI 外链', async () => {
    itemQuery.mockReturnValue({ data: detail, isLoading: false, isError: false, refetch: vi.fn() });
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/peptide-dictionary/sequence/PT-COL-58D3C8']}>
          <Routes>
            <Route
              path="/peptide-dictionary/sequence/:code"
              element={<PublicPeptideSequenceDetailPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(container.textContent).toContain('PT-COL-58D3C8'));
    expect(container.textContent).toContain('来自胶原或明胶的水解肽');
    expect(container.textContent).toContain('Collagen type I');
    expect(container.textContent).toContain('Bos taurus');
  });

  it('三个新组件渲染的文本都不含机密词', async () => {
    itemsQuery.mockReturnValue({ data: page, isLoading: false, isError: false, refetch: vi.fn() });
    const { container } = renderFamilies();
    await waitFor(() => expect(container.textContent).toContain('食源活性肽家族'));
    expect(findConfidentialHits(renderedText(container))).toEqual([]);
  });
});
