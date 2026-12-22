/**
 * 食源活性多肽详情页测试
 *
 * 锁这些事：
 * - 信息架构规范 v1 的两级标题：5 个 h2 章节 + 10 个 h3 区块（取代改造前 15 个同级 h2）；
 * - 首屏三个结论（证据档 / 本汇编判定 / 可标档位）与字段组按原文渲染；
 * - 停渲染键不再上屏（marker / claimRedline / evidenceRaw 等 10 个）；
 * - 同页去重：英文名与摘要各只出现一次，originNote 不再作为字段行重复；
 * - 未知编号走「未找到」态；
 * - en/de 标题与表头无 CJK（数据值除外）。
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import { loadPeptideCatalog } from '@/knowledge/peptideCatalog';
import PeptideCatalogDetailPage from '../PeptideCatalogDetailPage';
import { findConfidentialHits, renderedText } from './confidentialDom';

/**
 * 全部 60 条辞条现在都有图，真实数据里已找不到「无图」样本。
 * 这里只把 LP-13 的图位摘掉，专门覆盖「无图兜底」分支；
 * 其余数据仍走真实 JSON（LP-22 的有图用例不受影响）。
 */
vi.mock('@/knowledge/peptideCatalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/knowledge/peptideCatalog')>();
  return {
    ...actual,
    loadPeptideCatalog: async () => {
      const data = await actual.loadPeptideCatalog();
      return {
        ...data,
        catalogCategories: data.catalogCategories.map((category) => ({
          ...category,
          catalogCategoryItems: category.catalogCategoryItems.map((item) =>
            item.catalogItemId === 'LP-13'
              ? { ...item, catalogItemImageUrl: undefined, catalogItemHeroImageUrl: undefined }
              : item,
          ),
        })),
      };
    },
  };
});

/** LP-13 的真实数据值（用于去重断言） */
const LP13_SUMMARY =
  '明胶酶解多肽混合物，约 300–3000 Da；含羟脯氨酸二肽 Pro-Hyp、Hyp-Gly 可经 PEPT1 吸收；证据集中于皮肤水分与弹性';
const LP13_NAME_EN = 'Collagen peptides';
/** SAN-V1.0 后 process 组的真实数据值 */
const LP13_PROCESS_OVERVIEW =
  '工艺类型：酶解；段数：两段；DH：12–15%；单元操作：脱脂→提胶→酶解→灭酶→膜分级→树脂脱臭→喷雾干燥；其余工艺参数属企业机密。';
const LP13_CONFIDENTIALITY_NOTE =
  '本页工艺信息为概括表述：酶种、加酶量、温度/pH/时间、膜截留分子量与商业条款属企业机密，未予披露。';
/** 8 条带 processConstraintNote 的条目之一（LP-13 无该字段）；残缺列表的孤立圈码已在数据侧清理 */
const LP02_PROCESS_CONSTRAINT =
  '刻意富集在合规上无收益（EFSA 未确立因果关系，中国侧亦无可标功能）';

function renderDetail(code: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/peptide-dictionary/${code}`]}>
        <Routes>
          <Route path="/peptide-dictionary/:code" element={<PeptideCatalogDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(async () => {
  await i18n.changeLanguage('zh-CN');
});

describe('PeptideCatalogDetailPage', () => {
  it('LP-13 详情：五章九个区块与相似条目都渲染', async () => {
    renderDetail('LP-13');

    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('胶原蛋白肽');

    // 信息架构规范 v2：5 个 h2 章节 + 9 个 h3 区块
    // 相对 v1：01 由「本篇要点」改为「简介」，注册路径整块撤下
    const chapters = ['简介', '作用与证据', '可标与验收', '工艺与质量', '安全与法规'];
    const blocks = [
      '身份概览',
      '作用与证据等级',
      '人体证据评述',
      '可写与禁写',
      '莱茵工艺',
      '工艺与检测要点',
      '质量与放行',
      '安全性与注意事项',
      '法规与定位',
    ];
    for (const title of chapters) {
      expect(screen.getByRole('heading', { name: new RegExp(title), level: 2 })).toBeInTheDocument();
    }
    for (const title of blocks) {
      expect(screen.getByRole('heading', { name: title, level: 3 })).toBeInTheDocument();
    }
    // 改造前的旧分组标题一律不再出现
    for (const legacy of ['分层与判定', '证据与合规', '合规与宣称', '结论与依据', '本篇要点', '要点与判断']) {
      expect(screen.queryByRole('heading', { name: legacy })).not.toBeInTheDocument();
    }

    expect(screen.getByRole('heading', { name: '相似条目' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '本页目录' })).toBeInTheDocument();
    // 免责声明必现（数据来源与「不构成法律/注册意见」口径）
    expect(screen.getByText('数据来源与免责声明')).toBeInTheDocument();
  });

  it('chinaFoodUse 以 chips 原文渲染（是 / 【待核】 / 否，不压成 true/false）', async () => {
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    // 可作食品原料的判定已并入「法规与定位」区块，不再单独成组
    const compliance = screen.getByRole('heading', { name: '法规与定位', level: 3 }).closest('section') as HTMLElement;

    expect(within(compliance).getByText('中国可作食品原料')).toBeInTheDocument();
    expect(within(compliance).getByText('是')).toBeInTheDocument();
    // 三值之一以字符串原样输出，不能被渲染成布尔值
    expect(within(compliance).queryByText('true')).not.toBeInTheDocument();
    expect(within(compliance).queryByText('false')).not.toBeInTheDocument();
  });

  it('01 简介：导语用辞条摘要原文，身份要素只出四行，productLine 不再上屏', async () => {
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const identity = screen.getByRole('heading', { name: '身份概览', level: 3 }).closest('section') as HTMLElement;

    // 导语段 = catalogItemSummary 原文，不再是编者裁决句
    expect(identity.querySelector('.catalog-dict__lead')?.textContent).toBe(
      '明胶酶解多肽混合物，约 300–3000 Da；含羟脯氨酸二肽 Pro-Hyp、Hyp-Gly 可经 PEPT1 吸收；证据集中于皮肤水分与弹性',
    );
    // 四行身份要素：原料来源 / 序列 / 分子量 / 中国类别
    const labels = within(identity)
      .getAllByRole('term')
      .map((cell) => cell.textContent);
    expect(labels).toEqual(['原料来源', '序列 / 组成', '分子量（Da）', '中国类别']);

    // productLine 只在 2/24 有值，且带工艺参数，已移出简介、也不再渲染成表格
    expect(screen.queryByRole('table', { name: '产品线事实' })).not.toBeInTheDocument();
  });

  it('marker 已停渲染：只留更精确的「放行用标志物」，避免同一事实写两遍', async () => {
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    // 19/24 条 releaseMarker ⊂ marker（LP-06「肽含量」对「肽含量（TCA 可溶氮）；分子量分布」），
    // 规范 §5 主题 15 决定停渲染 fact.marker，只保留 releaseMarker。
    expect(screen.queryByText('标志物', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.getByText('放行用标志物', { selector: 'dt' })).toBeInTheDocument();
  });

  it('分析放行规格（spec）提供复制按钮', async () => {
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const spec = document.querySelector('.catalog-value__spec') as HTMLElement;
    expect(spec).not.toBeNull();
    expect(within(spec).getByRole('button', { name: '复制' })).toBeInTheDocument();
  });

  it('同页去重：英文名与摘要各只出现一次，originNote 不再重复成字段行', async () => {
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    expect(screen.getAllByText(LP13_NAME_EN)).toHaveLength(1);
    expect(screen.getAllByText(LP13_SUMMARY)).toHaveLength(1);
    // originNote 与摘要同文，已从 conclusion 组移除，标签不应出现
    expect(screen.queryByText('原辞条要点')).not.toBeInTheDocument();
  });

  it('LP-13 工艺组：processOverview 全文渲染，confidentialityNote 降为区块尾注', async () => {
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const process = screen.getByRole('heading', { name: '莱茵工艺' }).closest('section') as HTMLElement;
    expect(within(process).getByText('工艺概述')).toBeInTheDocument();
    expect(within(process).getByText(LP13_PROCESS_OVERVIEW)).toBeInTheDocument();

    // 披露说明是免责声明，不是工艺属性：以「标签：原文」的形式落在区块尾注，不占键值行
    const footnote = process.querySelector('.catalog-group__footnote') as HTMLElement | null;
    expect(footnote).not.toBeNull();
    expect(footnote!.textContent).toContain('披露说明');
    expect(footnote!.textContent).toContain(LP13_CONFIDENTIALITY_NOTE);

    // LP-13 没有 processConstraintNote → 该行整行不渲染
    expect(within(process).queryByText('工艺约束')).not.toBeInTheDocument();
  });

  it('空值字段整行不渲染：LP-13 的 economics 为空串，标签不上屏', async () => {
    const { container } = renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    // 20/24 条 economics 为空串，LP-13 即其一
    expect(screen.queryByText('经济性')).not.toBeInTheDocument();

    // 所有已渲染字段行的值都必须非空（空串字段已被过滤，不留空白行）
    const values = [...container.querySelectorAll('.catalog-group__row dd')].map(
      (dd) => dd.textContent?.trim() ?? '',
    );
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) expect(value.length).toBeGreaterThan(0);
  });

  it('processConstraintNote 条件渲染：LP-02 有、LP-13 无', async () => {
    const first = renderDetail('LP-02');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const process = screen.getByRole('heading', { name: '莱茵工艺' }).closest('section') as HTMLElement;
    expect(within(process).getByText('工艺约束')).toBeInTheDocument();
    expect(within(process).getByText(LP02_PROCESS_CONSTRAINT)).toBeInTheDocument();
    first.unmount();

    const second = renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    const process13 = screen.getByRole('heading', { name: '莱茵工艺' }).closest('section') as HTMLElement;
    expect(within(process13).queryByText('工艺约束')).not.toBeInTheDocument();
    expect(second.container.textContent).not.toContain(LP02_PROCESS_CONSTRAINT);
  });

  it.each([
    ['zh-CN', 'LP-13'],
    ['zh-CN', 'LP-02'],
    ['en-US', 'LP-13'],
    ['de-DE', 'LP-13'],
  ])('%s %s：渲染出的 DOM 文本不含任何禁词', async (language, code) => {
    await i18n.changeLanguage(language);
    const { container } = renderDetail(code);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const hits = findConfidentialHits(renderedText(container));
    if (hits.length > 0) {
      console.error(`禁词命中 ${hits.length} 处：\n${hits.map((hit) => `  ${hit.term} => ${hit.matched}`).join('\n')}`);
    }
    expect(hits).toEqual([]);
  });

  it('未知编号走「未找到」态，并给出返回目录入口', async () => {
    renderDetail('LP-99');

    await waitFor(() => expect(screen.getByText('未找到该条目')).toBeInTheDocument());
    // setup.ts 把 Link 桩成只渲染 children，故按文案断言返回入口
    expect(screen.getByText('返回目录')).toBeInTheDocument();
  });

  it('「同上」脚注：数据里仅 3 条，LP-02 显示脚注且不改值，LP-13 不显示', async () => {
    const dataset = await loadPeptideCatalog();
    const sameAsAbove = dataset.catalogCategories
      .flatMap((category) => category.catalogCategoryItems)
      .flatMap((item) => item.catalogItemDetailFields)
      .filter(
        (field) =>
          field.catalogFieldKey === 'importExportGate' &&
          field.catalogFieldValue.trim().startsWith('同上'),
      );
    expect(sameAsAbove.map((field) => field.catalogFieldValue)).toEqual(['同上', '同上', '同上']);

    const { container } = renderDetail('LP-02');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    // 数据值原样渲染，不改成 LP-01 的文本
    expect(screen.getByText('同上')).toBeInTheDocument();

    // 工艺区块也带尾注（披露说明），故把查询限定在法规定位区块内
    const regulatory = container.querySelector('[data-section="regulatory"]') as HTMLElement;
    const footnote = regulatory.querySelector('.catalog-group__footnote');
    expect(footnote).not.toBeNull();
    expect(footnote!.textContent).toContain('同上');
    expect(footnote!.textContent).toContain('LP-01');

    // 脚注挂在进出口门槛所在区块内、排在字段列表之后
    const gateRow = screen.getByText('进出口门槛').closest('.catalog-group__row');
    expect(gateRow).not.toBeNull();
    expect(gateRow!.closest('section')).toBe(footnote!.closest('section'));
  });

  it('LP-13 的进出口门槛不是「同上」，法规定位区块不显示该脚注', async () => {
    const { container } = renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const regulatory = container.querySelector('[data-section="regulatory"]') as HTMLElement;
    expect(regulatory.querySelector('.catalog-group__footnote')).toBeNull();
  });

  it('en-US：数据值按当前语言本地化，分类名用英文名', async () => {
    await i18n.changeLanguage('en-US');
    const { container } = renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    // 面包屑里的条目名用英文名
    const breadcrumb = container.querySelector('.catalog-detail__breadcrumb');
    expect(breadcrumb?.textContent).toContain('Collagen peptides');

    // hero 的数据值（证据档 / 判定 / 可标范围）已本地化，标当前语言且无 CJK
    const heroTags = container.querySelectorAll('.catalog-hero__verdicts [lang="en-US"]');
    expect(heroTags.length).toBeGreaterThan(0);
    for (const tag of heroTags) {
      expect(tag.textContent).not.toMatch(/[\u4e00-\u9fff]/);
    }

    // 分类名用数据自带英文名，因此不需要（也不应）标 zh-CN
    const eyebrow = container.querySelector('.catalog-hero__eyebrow');
    expect(eyebrow?.textContent).toContain('Animal source');
    expect(eyebrow?.querySelector('[lang="zh-CN"]')).toBeNull();
    const breadcrumbCategory = container.querySelector('.catalog-detail__breadcrumb');
    expect(breadcrumbCategory?.textContent).toContain('Animal source');
  });

  it.each([
    ['en-US', 'Process and quality', 'Safety and regulation', 'Entry overview'],
    ['de-DE', 'Verfahren und Qualität', 'Sicherheit und Recht', 'Eintragsübersicht'],
  ])('%s：章节标题与简介标签无 CJK', async (language, processChapter, safetyChapter, identityBlock) => {
    await i18n.changeLanguage(language);
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    expect(screen.getByRole('heading', { name: processChapter, level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: safetyChapter, level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: identityBlock, level: 3 })).toBeInTheDocument();

    // 标题来自 i18n，en/de 页面的标题不应出现中文
    for (const heading of screen.getAllByRole('heading')) {
      expect(heading.textContent ?? '').not.toMatch(/[\u4e00-\u9fff]/);
    }
  });

  it.each([
    ['en-US', 'Rhein process', 'Process overview', 'Process constraints', 'Disclosure'],
    ['de-DE', 'Rhein-Prozess', 'Prozessüberblick', 'Prozessrestriktionen', 'Offenlegungshinweis'],
  ])(
    '%s：process 组字段标签已本地化且无 CJK',
    async (language, groupTitle, overview, constraint, disclosure) => {
      await i18n.changeLanguage(language);
      renderDetail('LP-02');
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

      const process = screen.getByRole('heading', { name: groupTitle }).closest('section') as HTMLElement;
      expect(within(process).getByText(overview)).toBeInTheDocument();
      expect(within(process).getByText(constraint)).toBeInTheDocument();

      const footnote = process.querySelector('.catalog-group__footnote') as HTMLElement | null;
      expect(footnote?.textContent).toContain(disclosure);

      for (const dt of process.querySelectorAll('dt')) {
        expect(dt.textContent ?? '').not.toMatch(/[\u4e00-\u9fff]/);
      }
    },
  );

  it('LP-06：十个区块全部渲染，作用表按原文逐行给出证据阶段', async () => {
    renderDetail('LP-06');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('大豆肽'));

    for (const title of ['身份概览', '作用与证据等级', '人体证据评述', '可写与禁写']) {
      expect(screen.getByRole('heading', { name: title, level: 3 })).toBeInTheDocument();
    }
    for (const title of ['安全性与注意事项', '法规与定位', '工艺与检测要点', '莱茵工艺', '质量与放行']) {
      expect(screen.getByRole('heading', { name: title, level: 3 })).toBeInTheDocument();
    }
    // 注册路径整块撤下：registration 字段含成本量级与内部基线编号，属商业条款
    expect(screen.queryByRole('heading', { name: '注册路径', level: 3 })).not.toBeInTheDocument();

    // LP-06 作用表 5 行 + 表头；阶段列逐行给出，不被压成布尔值
    const table = screen.getByRole('table', { name: '作用与证据等级' });
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expect(within(table).getByText('抑制胆固醇吸收（soystatin）')).toBeInTheDocument();
    expect(within(table).getAllByText('仅临床前研究')).toHaveLength(3);
    expect(within(table).getByText('临床证据有限（阴性）')).toBeInTheDocument();

    // 法规卡与字段组合并成「法规与定位」，安全区块独立（过敏原/添加剂/稳定性）
    const compliance = screen.getByRole('heading', { name: '法规与定位', level: 3 }).closest('section') as HTMLElement;
    expect(compliance.querySelectorAll('dt').length).toBeGreaterThanOrEqual(5);
    // 宣称红线已停渲染：它与禁写清单同义，规范 §5 主题 9
    expect(within(compliance).queryByText('宣称红线')).not.toBeInTheDocument();
    expect(within(compliance).getByText('原料合法性')).toBeInTheDocument();

    const safety = screen.getByRole('heading', { name: '安全性与注意事项', level: 3 }).closest('section') as HTMLElement;
    expect(safety.querySelectorAll('dt')).toHaveLength(3);
    expect(within(safety).getByText('过敏原')).toBeInTheDocument();
    expect(within(safety).getByText('稳定性与货架期')).toBeInTheDocument();
    const process = screen.getByRole('heading', { name: '工艺与检测要点', level: 3 }).closest('section') as HTMLElement;
    expect(process.querySelectorAll('dt')).toHaveLength(2);
    expect(within(process).getByText('标志物选择')).toBeInTheDocument();
  });

  it('LP-18（不作食品原料）：只有禁写清单，简介只给身份事实', async () => {
    renderDetail('LP-18');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const claims = screen.getByRole('heading', { name: '可写与禁写', level: 3 }).closest('section') as HTMLElement;
    expect(within(claims).getByText('禁写')).toBeInTheDocument();
    // 无「可写」子标题：数据层 claimWritable 为空数组，组件不渲染空清单
    expect(within(claims).queryByText('可写')).not.toBeInTheDocument();

    // 01 简介只给身份事实与辞条摘要；claimNote（含《基线》编号）已停渲染
    const identity = screen.getByRole('heading', { name: '身份概览', level: 3 }).closest('section') as HTMLElement;
    expect(identity.querySelector('.catalog-dict__lead')?.textContent).toContain('胎盘');
    expect(identity.querySelectorAll('dt')).toHaveLength(4);
    expect(within(identity).queryByText(/基线/)).not.toBeInTheDocument();
  });

  it.each([
    ['en-US', 'Introduction', 'Regulatory position', 'Process and testing points', 'Permitted and forbidden', 'Safety and precautions'],
    ['de-DE', 'Einführung', 'Rechtslage und Positionierung', 'Verfahren und Prüfpunkte', 'Zulässig und unzulässig', 'Sicherheit und Hinweise'],
  ])('%s：章节与区块标题本地化，无 CJK 残留', async (language, overview, compliance, process, claims, safety) => {
    await i18n.changeLanguage(language);
    renderDetail('LP-06');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    // 章节点题在 h2，区块在 h3
    expect(screen.getByRole('heading', { name: overview, level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: compliance, level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: process, level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: claims, level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: safety, level: 3 })).toBeInTheDocument();

    const complianceSection = screen.getByRole('heading', { name: compliance, level: 3 }).closest('section') as HTMLElement;
    for (const dt of complianceSection.querySelectorAll('dt')) {
      expect(dt.textContent ?? '').not.toMatch(/[\u4e00-\u9fff]/);
    }

    // 安全区块跨两张卡取键（过敏原/添加剂 + 稳定性），标签同样不能回落中文
    const safetySection = screen.getByRole('heading', { name: safety, level: 3 }).closest('section') as HTMLElement;
    expect(safetySection.querySelectorAll('dt')).toHaveLength(3);
    for (const dt of safetySection.querySelectorAll('dt')) {
      expect(dt.textContent ?? '').not.toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

/**
 * hero 图位（标本位方案）。
 *
 * 有 4:3 图的条目出图；没有图的条目不出图、也不留空容器。
 * 真实数据 60 条已全部有图，无图分支由文件顶部的 mock 摘掉 LP-13 图位来覆盖。
 */
describe('PeptideCatalogDetailPage hero 图位', () => {
  it('有产品图的条目渲染 4:3 标本位图，且不带文本', async () => {
    renderDetail('LP-22');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const img = document.querySelector('.catalog-hero__image--plate') as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src')).toMatch(/^\/peptides\/[^/]+_4x3\.webp$/);
    // 装饰图：alt 必须为空，否则会把未翻译的中文漏进 en/de 页面
    expect(img!.getAttribute('alt')).toBe('');
    // 固定尺寸，避免图片加载时把下方正文顶下去
    expect(img!.getAttribute('width')).toBe('320');
    expect(img!.getAttribute('height')).toBe('240');
    expect(img!.getAttribute('loading')).toBe('eager');
  });

  it('没有产品图的条目不出图位，也不留空容器', async () => {
    renderDetail('LP-13');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    expect(document.querySelector('.catalog-hero__image--plate')).toBeNull();
    // 双栏容器整体不渲染，标题回落到 header 的直接子节点（原单栏版式）
    expect(document.querySelector('.catalog-hero__head')).toBeNull();
    expect(document.querySelector('.catalog-hero__main')).toBeNull();
    const header = document.querySelector('header.catalog-hero')!;
    expect(header.querySelector(':scope > h1.catalog-hero__title')).not.toBeNull();
    expect(header.querySelector(':scope > p.catalog-hero__eyebrow')).not.toBeNull();
  });
});
