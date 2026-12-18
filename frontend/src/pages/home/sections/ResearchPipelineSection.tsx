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
// 阶段 3-5：节骨架收敛到 SectionShell
import { SectionShell } from './SectionShell';
/* 产品图版：经 ESM import 拿到内容哈希（public/ 直链无指纹，重拍不会破缓存）。 */
// 2026-12 重拍：与「系统界面」三格同一台相机（1440×867 @ DPR2，亮色、zh-CN、侧栏展开），
// 产物 1920×1156。旧图是 1920×1080（16:9），放进 1525/918 的框里被 cover 裁掉两侧
// 各 3.28%；现在源图与框同比例，一像素都不裁。WebP q84：70 KB。
import workbenchShot from '@/assets/product-workbench.webp';

const STEPS = [
  { order: 1, nameKey: 'pages.home.innovation.pipeline.design', descIndex: 0 },
  { order: 2, nameKey: 'pages.home.innovation.pipeline.safety', descIndex: 1 },
  { order: 3, nameKey: 'pages.home.innovation.pipeline.validation', descIndex: 2 },
  { order: 4, nameKey: 'pages.home.innovation.pipeline.coa', descIndex: 3 },
  { order: 5, nameKey: 'pages.home.innovation.pipeline.report', descIndex: 4 },
] as const;

export function ResearchPipelineSection() {
  const { t } = useTranslation();

  /* 阶段 2-7：本节此前没有导语 —— innovation.lead 被算法引擎节占用了。
     导语归位后，rp 讲「五个环节怎么串起来」，ae 讲「七个引擎怎么选」。
     用 .hp-lead 复用既有 lead 档（16 → 20px / 1.7），不新增样式。 */
  return (
    <SectionShell
      prefix="hp-rp"
      baseClass="hp-research-pipeline"
      eyebrow={t('pages.home.innovation.eyebrow')}
      title={t('pages.home.innovation.title')}
      lead={t('pages.home.innovation.lead')}
      leadClass="hp-lead"
    >
      {/* 阶段 2-3：五环节与图版并排，正文 5 栏 / 图版 7 栏。
          方案原写「7/5 栏」，这里改成「5/7」并说明理由 ——
          真正的约束是 DESIGN-DIRECTION §1.2 的 25–35 字/行：
          7 栏 = 700px ≈ 43 字/行，仍在规范之外；5 栏 = 436px ≈ 27 字/行，落在规范内。
          顺带把图版从 1200px 放宽到 672px 显示（比 7/5 的 500px 更可读）。
          <1024 仍为上下堆叠，与原状一致。 */}
      <div className="hp-rp-body">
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

        {/* 图版：产品工作台（系统概览）—— 全页唯一一张大幅界面实拍。
            位置理由（不是「好不好看」，是「这句话能不能被图作证」）：
            这一节的五个环节正是截图里在跑的东西（配方总数 / 实验总数 / 进行中 /
            已完成 / 研发趋势），图注不必东拉西扯。放到其余任何一节都只能是
            「能力的配图」= 纯装饰。
            题注语法与 Hero 一致：字在上、hairline 在字下、图在下。
            合规：图注必须写明「数值为示例」——截图里的数字不是业务指标。
            2026-12 重拍：不再是 docs/screenshots 里那张 1920×1080 的旧图（16:9，
            与 1525/918 的框比例不符，被 cover 裁掉两侧各 3.28%，且数据为空态），
            改用当前构建的实拍 1920×1156，与「系统界面」三格同一台相机。 */}
        <figure className="hp-plate hp-reveal">
          <figcaption className="hp-plate-caption">
            {t('pages.home.innovation.plateCaption')}
          </figcaption>
          <img
            src={workbenchShot}
            alt={t('pages.home.innovation.plateAlt')}
            width={1920}
            height={1156}
            loading="lazy"
            decoding="async"
            fetchPriority="low"
          />
        </figure>
      </div>
    </SectionShell>
  );
}
