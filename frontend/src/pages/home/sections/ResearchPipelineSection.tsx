/**
 * ResearchPipelineSection — 首页「研发链路五环节」区块
 *
 * 五环节顺序固定，且 nameKey 与 pipelineDesc 下标必须一一对应：
 *   0 配方设计 / 1 安全合规 / 2 实验验证 / 3 COA 出具 / 4 学术报告
 * pipelineDesc 是本次新增的三语文案（原先 pipeline 只存环节名、没有描述）。
 * 合规口径：描述只讲流程与产出物，不含任何功效/疗效宣称。
 *
 * CSS 作用域：sections/research-pipeline.css，全部限定 #hp-main.hp-home。
 */
import { useTranslation } from 'react-i18next';
import { useReveal } from '../useReveal';
/* 产品图版：经 ESM import 拿到内容哈希（public/ 直链无指纹，重拍不会破缓存）。 */
import workbenchShot from '@/assets/product-workbench.png';

const STEPS = [
  { order: 1, nameKey: 'pages.home.innovation.pipeline.design', descIndex: 0 },
  { order: 2, nameKey: 'pages.home.innovation.pipeline.safety', descIndex: 1 },
  { order: 3, nameKey: 'pages.home.innovation.pipeline.validation', descIndex: 2 },
  { order: 4, nameKey: 'pages.home.innovation.pipeline.coa', descIndex: 3 },
  { order: 5, nameKey: 'pages.home.innovation.pipeline.report', descIndex: 4 },
] as const;

export function ResearchPipelineSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  return (
    <section ref={ref} className="hp-section hp-research-pipeline" aria-labelledby="hp-rp-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="hp-rp-head hp-reveal">
          <span className="hp-eyebrow">{t('pages.home.innovation.eyebrow')}</span>
          <h2 id="hp-rp-title" className="hp-rp-title">
            {t('pages.home.innovation.title')}
          </h2>
        </div>

        <ol className="hp-rp-track">
          {STEPS.map(({ order, nameKey, descIndex }) => (
            <li
              key={order}
              className={`hp-rp-step hp-reveal hp-reveal-delay-${((order - 1) % 3) + 1}`}
            >
              {/* ⚠️ 原为 44×44 描边圆 + 20px lucide 图标（FlaskConical/Shield/…）。
                  已重设计为编号节点 —— 理由是本页自己的索引语言：
                  「44px 的图标盒是全页最『SaaS』的元素，编号才是这套版面的母语」
                  （CapabilityPillarsSection 的既有注释）。同页三套序号体系里，
                  能力支柱与算法引擎用编号、只有研发链路用图标盒，属于体系自相矛盾。
                  编号同时兼任时间轴节点（圆点仍在，只是里面从图标换成序号），
                  所以「节点串在线上」的几何不变，变的是标记语言。 */}
              <div className="hp-rp-marker" aria-hidden="true">
                <span className="hp-rp-index">{String(order).padStart(2, '0')}</span>
              </div>
              <h3 className="hp-rp-name">{t(nameKey)}</h3>
              <p className="hp-rp-desc">{t(`pages.home.innovation.pipelineDesc.${descIndex}`)}</p>
            </li>
          ))}
        </ol>

        {/* 图版：产品工作台 —— 全页唯一一张界面实拍。
            位置理由（不是「好不好看」，是「这句话能不能被图作证」）：
            这一节的五个环节正是截图里在跑的东西（配方 / 实验 / 批准 / 进行中实验 / 研发趋势），
            图注不必东拉西扯。放到其余任何一节都只能是「能力的配图」= 纯装饰。
            题注语法与 Hero 一致：字在上、hairline 在字下、图在下。
            合规：图注必须写明「数值为示例」——截图里的数字不是业务指标。
            2026-12 换图：改用 docs/screenshots/screenshot-dashboard.png（1920×1080 亮色
            主题）。新图无深色应用外壳，故不再做 71px 裁切。 */}
        <figure className="hp-plate hp-reveal">
          <figcaption className="hp-plate-caption">
            {t('pages.home.innovation.plateCaption')}
          </figcaption>
          <img
            src={workbenchShot}
            alt={t('pages.home.innovation.plateAlt')}
            width={1920}
            height={1080}
            loading="lazy"
            decoding="async"
            fetchPriority="low"
          />
        </figure>
      </div>
    </section>
  );
}
