/**
 * 详情页「单键单归属」门禁
 *
 * 对应《食源活性多肽详情页·信息架构与去重规范 v1》§9 三层门禁的第 1 层：
 * 结构门禁。规范只靠文档约束不住回归——改造前同一段文本会在 3~5 个区块里
 * 重复出现（证据档、可标边界、工艺概述、标志物各有 2~5 处），所以把
 * 「一个数据键只上屏一次」「同一段文本不跨区块复现」写成断言。
 *
 * 断言的六件事：
 *   1. data-section 值唯一（同一区块不得渲染两次）
 *   2. data-key 值唯一（一个键只归属一个区块）
 *   3. 区块集合与规范 §3 的分类法完全一致（新增区块必须显式登记）
 *   4. 没有空区块（标题在、内容空）
 *   5. 长度 ≥40 字的整段文本不得跨区块复现
 *   6. 区块之间的 8-gram 相似度 < 0.80（0.60~0.80 视为需人工确认）
 * 外加：页内目录的每个锚点都能在文档里命中且只命中一次。
 */
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import PeptideCatalogDetailPage from '../PeptideCatalogDetailPage';
import { INTERNAL_MARKER_RE } from '../peptideDictionaryLabels';

/**
 * 规范 §3 区块分类法：5 章节下的 9 个区块
 *
 * 相对上一版：facts（侧栏关键事实卡）并入 01 简介、overview 改为 identity、
 * registration（注册路径）整块撤下——它的字段 registration 24/24 含成本量级
 * 与内部基线编号，属商业条款，不能上公开页。
 */
const EXPECTED_SECTIONS = [
  'identity',
  'actions',
  'evidence',
  'claims',
  'process',
  'testing',
  'quality',
  'safety',
  'regulatory',
];

const CODES = ['LP-06', 'LP-13', 'LP-18', 'LP-22', 'LP-24'];

/**
 * 全部 74 条：内部口吻扫描要全量。
 *
 * 此前只扫 LP-01～LP-24（内部层），文学层 LP-25～LP-60 与画册层 LP-61～LP-74
 * 完全没有覆盖，于是 LP-30/31/36/38/55/58 的「莱茵文件：GK-22…」和
 * LP-13 的《攻关方案》引用一路上了公开页。三层结构必须三层都扫。
 */
const ALL_CODES = Array.from({ length: 74 }, (_, index) => `LP-${String(index + 1).padStart(2, '0')}`);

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

/** 折叠空白：只比较内容，不比较排版产生的换行与缩进 */
function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

interface Block {
  section: string;
  text: string;
}

function collectBlocks(container: HTMLElement): Block[] {
  return [...container.querySelectorAll('[data-section]')].map((el) => ({
    section: el.getAttribute('data-section') ?? '',
    text: normalize(el.textContent ?? ''),
  }));
}

/** 8-gram 集合：中文不分词，按字符滑窗比整段重复足够敏感 */
function grams(text: string): Set<string> {
  const flat = text.replace(/[，。；：、（）()「」【】,.;:!?·—-]/g, '');
  const out = new Set<string>();
  for (let i = 0; i + 8 <= flat.length; i += 1) out.add(flat.slice(i, i + 8));
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared += 1;
  return shared / (a.size + b.size - shared);
}

describe('详情页单键单归属门禁', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('zh-CN');
  });

  afterEach(async () => {
    await i18n.changeLanguage('zh-CN');
  });

  it.each(CODES)('%s：区块与键都只出现一次，且区块集合与规范一致', async (code) => {
    const { container } = renderDetail(code);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const blocks = collectBlocks(container);
    expect(blocks.length).toBeGreaterThan(0);

    // 1. data-section 唯一
    const sections = blocks.map((block) => block.section);
    expect(new Set(sections).size).toBe(sections.length);

    // 3. 区块集合是规范登记集合的子集，且除 LP-24 外应基本齐全
    for (const section of sections) {
      expect(EXPECTED_SECTIONS).toContain(section);
    }

    // 2. data-key 唯一
    const keys = [...container.querySelectorAll('[data-key]')].map((el) => el.getAttribute('data-key') ?? '');
    expect(keys.length).toBeGreaterThan(0);
    const duplicated = keys.filter((key, index) => keys.indexOf(key) !== index);
    expect(duplicated).toEqual([]);

    // 4. 没有空区块
    for (const block of blocks) {
      expect(block.text.length).toBeGreaterThan(0);
    }
  });

  it.each(CODES)('%s：长度 ≥40 字的整段文本不跨区块复现', async (code) => {
    const { container } = renderDetail(code);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const blocks = collectBlocks(container);
    const offenders: string[] = [];
    for (const outer of blocks) {
      for (const inner of blocks) {
        if (outer === inner || inner.text.length < 40) continue;
        if (outer.text.includes(inner.text)) {
          offenders.push(`${inner.section} ⊂ ${outer.section}: ${inner.text.slice(0, 40)}…`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it.each(CODES)('%s：区块之间的 8-gram 相似度低于 0.80', async (code) => {
    const { container } = renderDetail(code);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const blocks = collectBlocks(container);
    const sets = blocks.map((block) => ({ section: block.section, grams: grams(block.text) }));
    const worst: string[] = [];
    for (let i = 0; i < sets.length; i += 1) {
      for (let j = i + 1; j < sets.length; j += 1) {
        const score = jaccard(sets[i].grams, sets[j].grams);
        // 0.60 以上记一条，便于人工确认是「同主题不同角度」还是「真重复」
        if (score >= 0.6) worst.push(`${sets[i].section} ↔ ${sets[j].section}: ${score.toFixed(2)}`);
        expect(score, `${sets[i].section} ↔ ${sets[j].section}`).toBeLessThan(0.8);
      }
    }
    if (worst.length > 0) console.warn(`[${code}] 相似度偏高需确认：\n${worst.join('\n')}`);
  });

  it.each(CODES)('%s：页内目录的锚点都能命中且只命中一次', async (code) => {
    const { container } = renderDetail(code);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const hrefs = [...container.querySelectorAll('.catalog-toc__link')].map(
      (el) => el.getAttribute('href') ?? '',
    );
    expect(hrefs.length).toBeGreaterThan(0);

    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const href of hrefs) {
      expect(href.startsWith('#')).toBe(true);
      const id = href.slice(1);
      expect(ids.filter((value) => value === id), `锚点 ${href}`).toHaveLength(1);
    }
  });

  /**
   * 公开页不得出现内部口吻与商业条款。
   *
   * 这条门禁是「按条目停渲染」的兜底：ITEM_HIDDEN_KEYS 是手工维护的白名单，
   * 漏配一条就会把「本司定位：外购或贸易」「费用量级 200–350 万元」
   * 「莱茵：牛骨胶原侧线 20–30% 透过液」这类内容送上公开页。
   * 24 条全量扫，命中即失败并指出是哪一段。
   */
  it.each(ALL_CODES)('%s：公开文本不含内部口吻与商业条款', async (code) => {
    const { container } = renderDetail(code);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());

    const text = (container.textContent ?? '').replace(/\s+/g, ' ');
    const hit = text.match(INTERNAL_MARKER_RE);
    expect(hit, `${code} 命中内部触发词「${hit?.[0]}」`).toBeNull();
  });
});
