/**
 * 页面标题文案（document.title 专用）— 中文
 *
 * 与 nav.ts / pages/* 的分工：
 *   - nav.items.*        侧边栏 4 字短标签（导航用）
 *   - pages.<m>.title    页面内 <h1>（正文标题，可更长）
 *   - titles.routes.*    浏览器标签页标题的「页面名」段（本文件）
 *   - titles.detail.*    详情页标题的「类型」段
 *
 * 拼接规则见 src/config/routeTitles.ts 与 src/utils/documentTitle.ts：
 *   静态页  {page} · {site}
 *   详情页  {name} · {type} · {site}
 *   首页/落地页/新闻为完整标题（raw），不追加站点名。
 *
 * 本文件必须是 `export default { titles: { ... } }`（带命名空间），
 * i18n-key-guard.mjs 按 `exported[namespace]` 取值。
 */
export default {
  titles: {
    routes: {
      // 认证 / 邀请（无导航项的公开页）
      login: '登录',
      invitationAccept: '组织邀请',
      notFound: '页面未找到',

      // 信息页（仅中文路由，标题固定中文，见 routeTitles.ts 的 lng 字段）
      docs: '帮助文档',
      apiDocs: 'API 参考',
      faqs: '常见问题',
      about: '公司简介',
      careers: '加入我们',
      privacy: '隐私政策',
      terms: '服务条款',

      // 营销 section（三语路由，标题随界面语言）
      platform: '平台能力',
      innovation: '研发创新',
      data: '数据底座',
      stories: '应用案例',
      aboutPlatform: '关于平台',

      // 应用壳内无对应 nav 项的页面
      formulaNew: '新建配方',
      formulaTemplates: '配方模板',
      formulaCompare: '配方对比',
      formulaTest: '配方功能测试',
      batchNew: '新建批记录',
      trace: '批次溯源',
      billing: '组织订阅与账单',
      radixDemo: '组件演示',
      tokens: '设计令牌',
    },

    detail: {
      formula: '配方详情',
      formulaEdit: '编辑配方',
      case: '案例详情',
      batch: '批记录详情',
      experiment: '实验详情',
      experimentEdit: '编辑实验',
      experimentShare: '实验分享',
      organization: '组织详情',
      peptide: '食源多肽详情',
      peptideSequence: '肽序列详情',
      herb: '中药材详情',
    },
  },
}
