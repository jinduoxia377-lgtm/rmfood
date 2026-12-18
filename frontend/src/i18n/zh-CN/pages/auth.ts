/**
 * 认证页文案：登录 / 找回密码 / 重置密码 + 左侧品牌面板
 *
 * ── 2026-12 i18n 迁移 ──
 * 迁移前，这三个页面共约 100 条用户可见字符串全部是硬编码中文，来源有三处：
 *   ① RHINE_LOGIN_CONFIG / RHINE_FORGOT_CONFIG / RHINE_RESET_CONFIG 的 messages 对象；
 *   ② RHINE_LOGIN_CONFIG.socialLogin[*].label 与 passwordStrength.levels；
 *   ③ 直接写在 JSX 里的 skip link、aria-label、校验错误、大写锁定提示等。
 * 结果：en-US / de-DE 下整页（含移动端，移动端品牌面板根本不渲染）都是中文。
 *
 * 结构约定：
 *   auth.brand.*    左侧品牌叙事区（桌面 ≥1024 才渲染）
 *   auth.common.*   三页共用（安全提示 / 页脚法务链接 / 密码显隐 aria-label）
 *   auth.strength.* 密码强度 5 档文案
 *   auth.login.*    auth.forgot.*    auth.reset.*   各页专属
 *
 * 参数化键统一用 i18next 的 {{var}} 双花括号语法。
 */
export default {
  auth: {
    brand: {
      ariaLabel: '品牌介绍',
      tagline: '解码生命分子 · 赋能科学创新',
      headline:
        '融合分子生物学、人工智能与功能性食品科学，构建从基因到配方的全链路研发平台',
      pillars: {
        genomics: {
          title: '基因组学',
          subtitle: 'Genomics',
          description: '高通量测序与生物信息学分析，解码功能性成分的分子机制',
        },
        proteomics: {
          title: '蛋白质组学',
          subtitle: 'Proteomics',
          description: '活性肽结构预测与分子动力学模拟，精准设计功能性配方',
        },
        ai: {
          title: '人工智能',
          subtitle: 'AI-Powered',
          description: '深度学习驱动的分子生成与多目标优化，加速科学发现',
        },
      },
    },

    common: {
      brandName: '莱茵分子',
      securityNote: '安全加密传输 · 数据隔离保护',
      privacyPolicy: '隐私政策',
      termsOfService: '服务条款',
      showPassword: '显示密码',
      hidePassword: '隐藏密码',
      showConfirmPassword: '显示确认密码',
      hideConfirmPassword: '隐藏确认密码',
    },

    strength: {
      levels: ['非常弱', '弱', '中等', '强', '非常强'],
    },

    login: {
      skipLink: '跳转到登录表单',
      mainAriaLabel: '莱茵分子登录页面',
      formAriaLabel: '登录表单',

      welcome: '欢迎回来',
      prompt: '登录您的莱茵分子账户',
      usernameLabel: '用户名',
      passwordLabel: '密码',
      usernamePlaceholder: '请输入用户名',
      passwordPlaceholder: '请输入密码',
      loginButton: '进入平台',
      loggingIn: '验证中...',
      loginSuccess: '身份验证通过，正在进入...',

      errorAuth: '用户名或密码错误',
      errorRateLimit: '验证请求过于频繁，请稍后再试',
      errorNetwork: '网络连接异常，请检查网络',

      rememberMe: '保持登录',
      rememberAriaOn: '取消保持登录',
      rememberAriaOff: '保持登录',
      forgotPassword: '忘记密码？',
      orContinueWith: '或使用以下方式登录',

      retryIn: '请 {{seconds}}s 后重试',
      retrySuffix: '（{{seconds}}s）',
      retryAria: '请 {{seconds}} 秒后重试',

      errorUsernameEmpty: '请输入用户名',
      errorUsernameShort: '用户名至少需要 3 个字符',
      errorPasswordEmpty: '请输入密码',
      errorPasswordShort: '密码至少需要 6 个字符',
      capsLock: '大写锁定已开启，可能导致密码输入错误',

      twoFactorTitle: '两步验证',
      twoFactorTitleWithUser: '{{username}} 的两步验证',
      twoFactorPlaceholder: '6 位动态验证码',
      twoFactorEmpty: '请输入 6 位动态验证码',
      twoFactorSuccess: '验证成功，正在登录...',
      twoFactorInvalid: '2FA 验证码错误，请重新输入',
      backToPassword: '返回重新输入密码',

      social: {
        wechat: '微信登录',
        qq: 'QQ登录',
        github: 'GitHub',
        wechatLoading: '微信登录中，请稍候',
        qqLoading: 'QQ登录中，请稍候',
        githubLoading: 'GitHub登录中，请稍候',
      },
    },

    forgot: {
      skipLink: '跳转到找回密码表单',
      mainAriaLabel: '莱茵分子找回密码页面',
      formAriaLabel: '找回密码表单',

      title: '找回密码',
      subtitle: '请输入您的注册邮箱，我们将发送密码重置链接',
      emailLabel: '邮箱地址',
      emailPlaceholder: '请输入您的邮箱地址',
      submitButton: '发送重置链接',
      sending: '发送中...',

      successTitle: '密码重置邮件已发送',
      successBody: '请检查您的邮箱，点击邮件中的链接重置密码（24 小时内有效）',
      resend: '重新发送',
      resendIn: '请 {{seconds}}s 后重新发送',

      errorEmpty: '请输入邮箱地址',
      errorInvalid: '请输入有效的邮箱地址',
      errorSend: '发送失败，请检查邮箱地址后重试',
      backToLogin: '返回登录',
    },

    reset: {
      skipLink: '跳转到重置密码表单',
      mainAriaLabel: '莱茵分子重置密码页面',
      formAriaLabel: '重置密码表单',

      title: '重置密码',
      subtitle: '请设置您的新密码',
      passwordLabel: '新密码',
      passwordPlaceholder: '请输入新密码',
      confirmLabel: '确认新密码',
      confirmPlaceholder: '请再次输入新密码',
      submitButton: '重置密码',
      submitting: '提交中...',

      successTitle: '密码重置成功',
      successBody: '您的新密码已生效，请使用新密码登录',
      goLogin: '去登录',

      invalidTokenTitle: '重置链接无效或已过期',
      invalidTokenBody: '该重置链接可能已被使用或已超过 24 小时有效期，请重新申请',
      reapply: '重新申请',
      backToLogin: '返回登录',

      errorEmptyPw: '请输入新密码',
      errorShortPw: '密码至少需要 8 个字符',
      errorComplexPw: '密码必须包含大小写字母和数字',
      errorEmptyConfirm: '请再次输入新密码',
      errorMismatch: '两次输入的密码不一致',
      errorInvalidToken: '重置链接无效或已过期，请重新申请',
      errorUserNotFound: '用户不存在，请重新申请',
      errorConcurrent: '重置令牌正在被使用，请稍后再试',
      errorNetwork: '网络连接异常，请检查网络',
    },
  },
}
