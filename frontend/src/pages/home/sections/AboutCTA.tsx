/**
 * AboutCTA — /about-platform 页尾双 CTA（M5）
 *
 * 美学重设计：从"又一段灰底文字"升级为**全出血深色渐变带**——
 *   主色深绿 135° 渐变底 + 右侧超大半透明分子母题（白色低对比）+ 白字 + 白底主 CTA，
 *   形成强收尾视觉锚点（与 Hero 分子图腾首尾呼应）。
 * 主 CTA「进入平台 → /login」，次 CTA「了解研发体系 → /innovation」。
 * i18n 复用现有键（不新建）。语气纪律：辅助研发定位，不加任何疗效话术。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import '../about.css';
import '../hero-graphics.css';

/**
 * CTA 母题 —— 真正的龟背纹/冰裂纹场（美术总监验收版）。
 *
 * 与 Hero 的关系是"变奏"而非"旋转复制"：Hero 讲"一味配方"（单个菲式分子 +
 * 君臣佐使节点），CTA 讲"体系/网络"——把同一六边形基因铺成**不规则 Voronoi
 * 龟背纹场**，疏密有致、真出血、冰裂纹是真裂纹（非错位副本）。
 *
 *   V1 Voronoi 不规则六边形网络：抖动种子点 → 最近邻采样算胞 → 天然不规则六边形，
 *      部分填充 / 部分描边 / 部分缺失 = 疏密节奏（实心·描边·缺失三态）。
 *   V2 真出血：lattice 种子铺满并溢出 viewBox，容器放大右下出血 + band
 *      overflow:hidden → 右下彻底裁切，"体系延展"体量感。
 *   V3 去掉装饰叶尖（被裁切 = 双重业余），改用冰裂纹承担有机感。
 *   V4 真裂纹：取共享顶点，从顶点出发的 3 段抖动折线（分叉）→ 读得出"裂"。
 *   V5 恢复双色语义：白色 lattice 里点 3-5 枚绿/紫实心节点（呼应 Hero 君臣佐使）。
 * 纯装饰，绝对定位右侧出血；几何在模块级预计算一次（约 20 胞，开销可忽略）。
 */

const CTA_W = 520;
const CTA_H = 320;

/** 确定性伪随机（固定种子 → 每次 render 几何一致，无 hydration 抖动） */
function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pt = { x: number; y: number };

/** 用近邻采样近似 Voronoi：对栅格点取最近种子，收集每胞的栅格点，取凸包成胞多边形。 */
function buildCells(sites: Pt[], w: number, h: number): Pt[][] {
  const step = 3;
  const pts: Pt[][] = sites.map(() => []);
  for (let gx = -step; gx <= w + step; gx += step) {
    for (let gy = -step; gy <= h + step; gy += step) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < sites.length; i++) {
        const dx = sites[i].x - gx, dy = sites[i].y - gy;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
      pts[best].push({ x: gx, y: gy });
    }
  }
  // 凸包（Andrew monotone chain）
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  return pts.map((cell) => {
    const s = [...cell].sort((a, b) => a.x - b.x || a.y - b.y);
    const lower: Pt[] = [], upper: Pt[] = [];
    for (const p of s) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (let i = s.length - 1; i >= 0; i--) { const p = s[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  });
}

// 抖动种子：列×行网格 + 随机偏移 → 不规则六边形网络
// （5×4 网格：胞更大更疏，母题退为安静的水印而非密集焦点）
const sites: Pt[] = (() => {
  const rnd = mulberry(20261204);
  const out: Pt[] = [];
  const cols = 5, rows = 4;
  const dx = (CTA_W + 160) / cols, dy = (CTA_H + 120) / rows;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const offset = (r % 2) * dx * 0.5; // 六边形错列
      out.push({
        x: +(c * dx + offset - 80 + (rnd() - 0.5) * dx * 0.55).toFixed(1),
        y: +(r * dy - 60 + (rnd() - 0.5) * dy * 0.55).toFixed(1),
      });
    }
  }
  return out;
})();

const cells: Pt[][] = buildCells(sites, CTA_W, CTA_H);
const polyPath = (poly: Pt[]) =>
  poly.length ? poly.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ') + ' Z' : '';

/** 单元格三态分类（实心·描边·缺失）——索引固定，几何稳定 */
function cellClass(i: number): 'fill-strong' | 'fill' | 'anchor' | 'edge' | 'omit' {
  if (i % 9 === 2) return 'fill-strong';
  if (i % 5 === 1) return 'fill';
  if (i % 7 === 3) return 'anchor';
  if (i % 11 === 7) return 'omit'; // 缺失 → 疏密节奏
  return 'edge';
}

/** 真冰裂纹：从一条边的公共顶点出发，往邻胞内走 3 段抖动折线（真分叉，非错位副本） */
function crackFrom(start: Pt, ang: number): string {
  const rnd = mulberry(Math.round(start.x * 13 + start.y * 7));
  let x = start.x, y = start.y, a = ang;
  const seg = [8, 11, 9];
  const cmds: string[] = [`M${x.toFixed(1)} ${y.toFixed(1)}`];
  for (const len of seg) {
    a += (rnd() - 0.5) * 0.9; // 抖动转角 → 折线感
    x += Math.cos(a) * len; y += Math.sin(a) * len;
    cmds.push(`L${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return cmds.join(' ');
}

// 取若干胞的顶点作裂纹起点（确定性），朝邻胞方向劈开
const cracks: string[] = (() => {
  const out: string[] = [];
  const picks = [0, 1, 4, 8, 12, 16, 20];
  for (const ci of picks) {
    const poly = cells[ci];
    if (!poly || poly.length < 3) continue;
    const v = poly[ci % poly.length];
    out.push(crackFrom(v, (ci * 1.7) % (Math.PI * 2)));
  }
  return out;
})();

/** 龟背纹里的双色语义节点（呼应 Hero 君臣佐使）：绿=本草根基，紫=分子活性位点 */
const ctaNodes: { cx: number; cy: number; kind: 'root' | 'site' }[] = (() => {
  const out: { cx: number; cy: number; kind: 'root' | 'site' }[] = [];
  const spec: [number, 'root' | 'site'][] = [[1, 'root'], [5, 'site'], [9, 'root'], [14, 'site'], [18, 'root']];
  for (const [i, kind] of spec) {
    const poly = cells[i];
    if (!poly || !poly.length) continue;
    const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
    out.push({ cx: +cx.toFixed(1), cy: +cy.toFixed(1), kind });
  }
  return out;
})();

function CtaMotif() {
  return (
    <svg viewBox={`0 0 ${CTA_W} ${CTA_H}`} role="img" aria-label="" focusable="false"
      preserveAspectRatio="xMidYMid slice">
      {/* 龟背纹场：三态交替（实心填充 / 描边 / 缺失）→ 疏密节奏 */}
      <g>
        {cells.map((poly, i) => {
          const d = polyPath(poly);
          if (!d) return null;
          const kind = cellClass(i);
          if (kind === 'fill-strong') return <path key={i} className="hp-cell-fill-strong" d={d} />;
          if (kind === 'fill') return <path key={i} className="hp-cell-fill" d={d} />;
          if (kind === 'omit') return null;
          return (
            <path key={i} className="hp-lattice-main" d={d}
              style={kind === 'anchor' ? { strokeWidth: 2.2, opacity: 0.72 } : undefined} />
          );
        })}
      </g>
      {/* 真冰裂纹：从共享顶点劈出的抖动折线（V4） */}
      <g className="hp-lattice-crack">
        {cracks.map((d, i) => <path key={i} d={d} />)}
      </g>
      {/* 双色语义节点（V5）：绿=本草根基，紫=分子活性位点 */}
      <g>
        {ctaNodes.map((n, i) => (
          <circle key={i} cx={n.cx} cy={n.cy} r={n.kind === 'root' ? 5.5 : 4}
            className={n.kind === 'root' ? 'hp-ctanode-root' : 'hp-ctanode-site'} />
        ))}
      </g>
    </svg>
  );
}

export function AboutCTA() {
  const { t } = useTranslation();
  return (
    <section className="hp-about-cta-band" aria-labelledby="hp-about-cta-title">
      <div className="hp-about-cta-motif" aria-hidden="true">
        <CtaMotif />
      </div>
      <div className="hp-about-inner max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl">
          <span className="hp-eyebrow">{t('pages.home.collaborate.ctaEyebrow')}</span>
          <h2 id="hp-about-cta-title" className="hp-h2">{t('pages.home.collaborate.title')}</h2>
          <p className="hp-lead">{t('pages.home.collaborate.paragraph')}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            {/* 阶段 2-8：与首页合作区同一处修正。原先是「进入平台 → /login」当主按钮，
                与全站「需白名单准入」的前提矛盾：没准入的人点进去只会撞上登录页。
                主按钮改「申请准入」，进入平台降为次级（给已获准入的人用）。 */}
            <Link to="/whitelist-apply" className="hp-cta-primary">
              {t('pages.home.hero.ctaPrimary')} <ArrowRight size={16} />
            </Link>
            <Link to="/login" className="hp-cta-outline">
              {t('pages.home.collaborate.enterPlatform')}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
