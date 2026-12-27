/**
 * AboutCompanyCopy — 公司简介页（/about）文案契约。
 *
 * 字段与 AboutPage.tsx 原有模块级常量数组一一对应：
 *   facts / advantages / photos / processSteps / products / applications / researchInstitutes
 * 另按版块归拢 JSX 里出现的全部文案（标题、导语、按钮、figcaption、img alt、aria-label、免责声明等）。
 *
 * 本轮只做机械抽取：中文逐字照抄，不润色、不改写、不合并句子。
 * 需要 <br /> 断行的多行文案按 line1 / line2 / line3 拆键，断行结构由组件保留。
 *
 * 说明：photos 不含 image 字段——图片资源 import 仍留在 AboutPage.tsx 内，
 * 由组件按数组下标与 c.photos 对齐，避免把资源引用搬进文案层。
 */
export interface AboutCompanyCopy {
  /** 页面级 SEO 文案：PageSEO 的 description 与 keywords（旧版硬编码在组件里，随多语化搬出） */
  seo: { description: string; keywords: string };

  hero: {
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    leadLine1: string;
    leadLine2: string;
    leadLine3: string;
    sub: string;
    ctaPrimary: string;
    ctaOutline: string;
    figureCaption: string;
    imageAlt: string;
  };

  facts: { name: string; value: string; unit: string }[];

  productsSection: {
    folio: string;
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    leadLine1: string;
    leadLine2: string;
    leadLine3: string;
    stripEyebrow: string;
    stripLead: string;
    stripNote: string;
    stripLinkLabel: string;
    stripLinkAriaLabel: string;
    appsEyebrow: string;
    disclaimer: string;
  };

  advantages: { title: string; desc: string }[];

  photos: { width: number; height: number; title: string; desc: string; alt: string }[];

  processSteps: { title: string; desc: string }[];

  products: string[];

  applications: { title: string; desc: string }[];

  researchInstitutes: string[];

  qualitySection: {
    folio: string;
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    leadLine1: string;
    leadLine2: string;
    leadLine3: string;
    qualCaption: string;
    qualAlt: string;
    qualNote: string;
    researchEyebrow: string;
    researchTitleLine1: string;
    researchTitleLine2: string;
    researchLeadLine1: string;
    researchLeadLine2: string;
    processEyebrow: string;
    processIntro: string;
    processNote: string;
    processCtaQuestion: string;
    processCtaLabel: string;
    processCtaAriaLabel: string;
  };

  companySection: {
    folio: string;
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    leadLine1: string;
    leadLine2: string;
    campusAlt: string;
    campusCaption: string;
    prose1Line1: string;
    prose1Line2: string;
    prose1Line3: string;
    prose2Line1: string;
    prose2Line2: string;
    prose2Line3: string;
    teamEyebrow: string;
    teamTitle: string;
    teamDesc: string;
    partnersLabel: string;
    partnersMore: string;
    visionEyebrow: string;
    visionLine1: string;
    visionLine2: string;
    visionLine3: string;
  };

  contactSection: {
    folio: string;
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    leadLine1: string;
    leadLine2: string;
    leadLine3: string;
    ctaEmail: string;
    ctaPlatform: string;
    companyName: string;
    companyNameEn: string;
    addressLabel: string;
    phoneLabel: string;
    mobileLabel: string;
    emailLabel: string;
    addressValue: string;
    phoneValue: string;
    phoneAriaLabel: string;
    mobileValue: string;
    mobileAriaLabel: string;
    emailValue: string;
    emailAriaLabel: string;
  };

  colophon: {
    note: string;
  };
}
