/**
 * 公司简介页（/about）中文文案。
 *
 * 逐字照抄自 AboutPage.tsx 原有硬编码内容（含标点与空格），本轮为机械抽取，
 * 未做任何润色、合并或合规改写。
 *
 * 2026-12 合规修订（唯一一处改动，三语同步）：旧稿写「生产资质 EU-GMP 认证工厂」，
 * 但旧站从未提供证书编号、工厂主体与认证范围，/quality 页已把 GMP 标为「需核实」。
 * 两页自相矛盾会直接被买方看出来，故改为「生产体系 EU-GMP 参照执行」并注明以证书原件为准。
 */
import type { AboutCompanyCopy } from './types';

export const aboutCompanyZhCN: AboutCompanyCopy = {
  seo: {
    description:
      '莱茵（厦门）分子生物科技有限公司位于厦门火炬创新创业园，为食品饮料、生物医药等行业提供动植物源活性肽与植物提取物，业务覆盖研发、生产与应用研究。',
    keywords:
      '莱茵分子, 莱茵（厦门）分子生物科技有限公司, 生物活性肽, 植物提取物, 多肽, 厦门火炬创新创业园',
  },
  hero: {
    eyebrow: '企业简介 · 活性肽与植物提取物',
    titleLine1: '生物活性肽',
    titleLine2: '从研发到生产',
    leadLine1: '面向食品饮料、生物医药企业，',
    leadLine2: '提供活性肽与植物提取物，',
    leadLine3: '覆盖研发、生产与应用研究。',
    sub: '产品远销欧洲、美洲、日韩与东南亚市场。',
    ctaPrimary: '获取产品资料',
    ctaOutline: '查看产品与应用',
    figureCaption: '产品与原料 · 生物活性肽与植物提取物',
    imageAlt: '植物叶片与培养皿中的生物活性肽粉末',
  },

  facts: [
    { name: '活性肽产品', value: '29', unit: '项' },
    { name: '应用方向', value: '6', unit: '类' },
    { name: '生产体系', value: 'EU-GMP', unit: '参照执行' },
  ],

  productsSection: {
    folio: '01',
    eyebrow: '产品与应用',
    titleLine1: '29 项活性肽，',
    titleLine2: '对应六类应用方向',
    leadLine1: '从鱼胶原蛋白肽、牛骨胶原蛋白肽，',
    leadLine2: '到大豆肽、豌豆肽与桑叶肽，',
    leadLine3: '覆盖动物源与植物源。',
    stripEyebrow: '代表产品',
    stripLead: '动物源与植物源，8 项代表产品。',
    stripNote: '完整清单、规格与应用资料，',
    stripLinkLabel: '来信获取',
    stripLinkAriaLabel: '来信获取完整产品清单与规格',
    appsEyebrow: '六类应用方向',
    disclaimer:
      '以上为产品研究与应用方向，不构成医疗功效承诺或产品功能声称；具体应用须符合适用法规要求，并以企业正式技术资料为准。',
  },

  advantages: [
    {
      title: '生产流程控制',
      desc: '从原辅料验收、热水浸提、酶解到灭菌与干燥，以流程控制贯穿生产全过程。',
    },
    {
      title: '原材料 / 产品严格监控',
      desc: '对原材料与产品实施严格质量监控，把好投入端与交付端的每一道关口。',
    },
    {
      title: '生产体系',
      desc: '生产体系参照 EU-GMP 要求组织生产；工厂主体与认证范围以证书原件为准。',
    },
    {
      title: '专业技术开发能力',
      desc: '核心团队具备天然活性多肽与多糖提取经验，持续开发高效、高纯度的活性成分提取技术。',
    },
  ],

  photos: [
    {
      width: 1200,
      height: 448,
      title: '研发实验室',
      desc: '活性成分提取与分离研究',
      alt: '研发实验室台面上的试剂瓶与实验器材',
    },
    {
      width: 1200,
      height: 536,
      title: '酶解室',
      desc: '胞内酶技术，酶解过滤与脱色脱味',
      alt: '酶解室内的不锈钢酶解罐与配套管路',
    },
    {
      width: 992,
      height: 675,
      title: 'UHT 超高温灭菌',
      desc: '对蛋白多肽液进行超高温瞬时杀菌',
      alt: 'UHT 超高温灭菌车间内的不锈钢换热设备',
    },
    {
      width: 1400,
      height: 613,
      title: '喷雾干燥塔',
      desc: '将无菌多肽液喷雾干燥为生物活性多肽',
      alt: '喷雾干燥塔与配套输送管路',
    },
  ],

  processSteps: [
    { title: '验收与预处理', desc: '清洗除杂得原辅料。' },
    { title: '热水浸提与过滤', desc: '滤液入酶解，滤渣分流。' },
    { title: '胞内酶技术与酶解', desc: '酶解、脱色脱味得肽液。' },
    { title: 'UHT 超高温灭菌', desc: '杀菌后为无菌多肽液。' },
    { title: '喷雾干燥', desc: '干燥制得活性多肽。' },
    { title: '生物活性多肽', desc: '天然生物活性多肽成品。' },
  ],

  products: [
    '鱼胶原蛋白肽',
    '弹性蛋白肽',
    '大豆肽',
    '豌豆肽',
    '海参肽',
    '牡蛎肽',
    '牛骨胶原蛋白肽',
    '桑叶肽',
  ],

  applications: [
    { title: '运动营养', desc: '运动后恢复与耐力维持的营养支持方案。' },
    { title: '特医特膳', desc: '术后营养与蛋白组件的研究与应用方案。' },
    { title: '普通食品', desc: '日常食品与饮品的活性肽配料应用。' },
    { title: '保健食品', desc: '抗氧化与心血管相关的水解胶原蛋白研究。' },
    { title: '酒类饮料', desc: '无醇啤酒与酒类发酵的风味及成本控制。' },
    { title: '生物医药', desc: '氮源用于生物医药、益生菌与酶制剂。' },
  ],

  researchInstitutes: ['德国吉森大学', '江南大学', '中国农业大学'],

  qualitySection: {
    folio: '02',
    eyebrow: '生产与质量',
    titleLine1: '四项能力，',
    titleLine2: '覆盖从原料到成品的每一步',
    leadLine1: '生产流程控制、原材料与产品监控，',
    leadLine2: '认证工厂与专业技术开发，',
    leadLine3: '四项支撑落在从原料到成品的每一道工序。',
    qualCaption: '资质与认证',
    qualAlt:
      '资质与认证标识：FDA、ISO、SGS、CNAS、MSC、FSSC 22000、危害分析与临界控制点、犹太洁食、清真、IAF',
    qualNote: '证书编号、有效期与适用范围以原件及正式资料为准。',
    researchEyebrow: '研发与生产',
    researchTitleLine1: '从实验室到生产线，',
    researchTitleLine2: '把每一段工艺做清楚',
    researchLeadLine1: '研发实验室、检测样品室、样品调试室与酶解室承担研发验证；',
    researchLeadLine2: 'UHT 超高温瞬时杀菌与喷雾干燥塔完成从多肽液到成品的生产。',
    processEyebrow: '天然生物活性多肽生产工艺',
    processIntro: '从原辅料验收到活性肽成品的主要工艺路径',
    processNote: '滤渣分支：经干燥粉碎、包装后作为副产物。',
    processCtaQuestion: '需要完整产品清单与规格？',
    processCtaLabel: '来信获取',
    processCtaAriaLabel: '来信获取完整产品清单与规格',
  },

  companySection: {
    folio: '03',
    eyebrow: '企业介绍',
    titleLine1: '专注活性蛋白、多肽',
    titleLine2: '与植物提取物',
    leadLine1: '研发、生产与应用研究在同一条链路里完成，',
    leadLine2: '服务食品饮料与生物医药客户。',
    campusAlt: '厦门火炬创新创业园内的创业大厦与园区环境',
    campusCaption: '厦门火炬创新创业园 · 创业大厦',
    prose1Line1: '莱茵分子位于厦门火炬创新创业园，',
    prose1Line2: '专注动植物活性蛋白、多肽与植物提取物，',
    prose1Line3: '产品远销欧洲、美洲、日韩与东南亚市场。',
    prose2Line1: '从原辅料验收到喷雾干燥，',
    prose2Line2: '研发、生产与应用研究在同一条链路里衔接；',
    prose2Line3: '以流程控制和质量管理支撑每个产品方向。',
    teamEyebrow: '团队与科研合作',
    teamTitle: '生物工程与产业技术专家团队',
    teamDesc:
      '核心团队具备天然活性多肽与多糖提取经验，开发出高效、高纯度的活性成分提取技术。',
    partnersLabel: '合作科研机构',
    partnersMore: '等科研机构',
    visionEyebrow: '企业愿景',
    visionLine1: '构建全球一流的生物科技公司，',
    visionLine2: '以创新与卓越为翼，',
    visionLine3: '致力于提升人类健康与生活品质。',
  },

  contactSection: {
    folio: '04',
    eyebrow: '联系我们',
    titleLine1: '从一份产品清单，',
    titleLine2: '开始下一次合作',
    leadLine1: '欢迎食品饮料、生物医药企业联系，',
    leadLine2: '来信请注明公司、目标品类与用途；',
    leadLine3: '按您的方向提供产品清单与规格资料。',
    ctaEmail: '邮件获取产品资料',
    ctaPlatform: '了解 RMFOOD 平台',
    companyName: '莱茵（厦门）分子生物科技有限公司',
    companyNameEn: 'RHEIN (XIAMEN) MOLEKÜL BIOTECH CO., LTD.',
    addressLabel: '地址',
    phoneLabel: '电话',
    mobileLabel: '手机',
    emailLabel: '邮箱',
    addressValue: '厦门火炬高新区创业园火炬东路 11-1 号创业大厦 604 室',
    phoneValue: '0592-5565505',
    phoneAriaLabel: '电话：0592-5565505',
    mobileValue: '+86 15060666902',
    mobileAriaLabel: '手机：+86 15060666902',
    emailValue: 'lambert.chen@rmfood.cn',
    emailAriaLabel: '邮箱：lambert.chen@rmfood.cn',
  },

  colophon: {
    note: '资料说明：本页企业信息、图片与资质标识仅作企业介绍之用；认证范围、产品规格与其他企业信息请以正式证书、企业文件及最新资料为准。',
  },
};
