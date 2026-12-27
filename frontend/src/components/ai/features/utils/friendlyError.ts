/**
 * 将底层错误信息（含英文 / 堆栈 / HTTP 码）转译为面向用户的友好中文提示。
 *
 * 与 chatService.classifyError 的分类保持一致，但仅用于"展示层"，
 * 避免把原始异常文本、堆栈或英文报错直接暴露给用户。
 */

/**
 * 识别「组织 AI 配额用尽」这类 403。
 *
 * 第二轮深度核查发现：后端配额超限返回
 * `403 {detail: "当前计划（free）的ai_generations上限为 10，已使用 11，请升级计划后继续。 [org_id=1201]"}`
 * 而前端所有 403 一律映射成「权限不足，请重新登录后重试」，chatService 还会
 * `emit('auth:required')` 清掉登录 Token —— 用户只是当天 AI 次数用完，
 * 却被踢下线且看不到真实原因。这里单独识别配额类 403：保留服务端原文、
 * 不清 Token、不要求重新登录。
 */
export function isAiQuotaError(text: string): boolean {
  if (!text) return false
  return (
    /上限为\s*\d+/.test(text) ||
    /已使用\s*\d+/.test(text) ||
    /升级计划/.test(text) ||
    /quota[_\s-]?(exceeded|limited)/i.test(text) ||
    /upgrade_required/i.test(text) ||
    /ai_generations/i.test(text)
  )
}

/** 从后端错误文本里抽出配额提示原文（去掉 JSON 包装），供直接展示。 */
export function extractQuotaDetail(text: string): string {
  if (!text) return ''
  const m = /当前计划[^"\\]{0,120}?请升级计划后继续[。.!]?/.exec(text)
  if (m) return m[0].replace(/\\n/g, ' ').trim()
  const m2 = /上限为\s*\d+[^"\\]{0,80}/.exec(text)
  if (m2) return m2[0].replace(/\\n/g, ' ').trim()
  return ''
}

/** 配额类错误的统一用户文案（含重置时间与调整途径）。 */
export function quotaErrorMessage(text: string): string {
  const detail = extractQuotaDetail(text)
  return detail
    ? `${detail}（配额按天统计，次日 00:00 重置；也可升级计划或由管理员在组织设置中调整上限）`
    : '今日 AI 使用次数已达上限，请明天再试，或升级计划 / 由管理员调整组织配额。'
}

export function toFriendlyErrorMessage(raw: unknown): string {
  const text = (raw instanceof Error ? raw.message : String(raw ?? '')).toLowerCase()

  if (!text) return '对话服务暂时不可用，请稍后重试。'

  // 网络不可达：后端未启动 / 代理失败 / 请求中断
  if (
    text.includes('failed to fetch') ||
    text.includes('err_aborted') ||
    text.includes('aborted') ||
    text.includes('networkerror') ||
    text.includes('无法连接') ||
    text.includes('网络不可达')
  ) {
    return '无法连接到 AI 服务，请检查网络或后端服务是否正常后重试。'
  }

  // 超时
  if (text.includes('timeout') || text.includes('超时')) {
    return '网络连接超时，请稍后重试。'
  }

  // AI 服务配置错误（API Key 无效 / 缺失）
  if (
    text.includes('ai服务配置错误') ||
    text.includes('api_key_invalid') ||
    text.includes('api key 无效')
  ) {
    return 'AI 服务未正确配置：API Key 无效或缺失，请在「配置管理」中检查。'
  }

  // 登录会话过期
  if (text.includes('401') || text.includes('unauthorized') || text.includes('认证失败') || text.includes('未授权')) {
    return '登录会话已过期，请重新登录后继续。'
  }

  // 未登录（登录态尚未就绪）
  if (text.includes('未登录') || text.includes('请先登录')) {
    return '登录状态尚未就绪，请稍候片刻后重试；若持续出现请重新登录。'
  }

  // 组织 AI 配额用尽（403，但不是登录/权限失效）——必须优先于通用 403 分支
  if (isAiQuotaError(text)) {
    return quotaErrorMessage(text)
  }

  // 权限不足（403）
  if (text.includes('403') || text.includes('forbidden') || text.includes('权限')) {
    return '权限不足，请重新登录后重试。'
  }

  // 限流
  if (text.includes('429') || text.includes('请求过于频繁')) {
    return '请求过于频繁，请稍等片刻后再发送。'
  }

  // 422 参数校验失败（如用户画像超长等，前端已自动重试仍失败）
  if (text.includes('422')) {
    const idx = text.indexOf('422')
    const detail = text.slice(idx + 3).replace(/^[:：\s]+/, '').trim().slice(0, 200)
    return `请求参数异常（422）${detail ? '：' + detail : ''}，已自动重试仍失败，请刷新页面后重试。`
  }

  // 502/503 AI 服务暂时不可用
  if (text.includes('502')) {
    return 'AI 服务暂时不可用（502），已自动重试仍失败，请稍后重试。'
  }
  if (text.includes('503')) {
    return 'AI 服务繁忙（503），已自动重试仍失败，请稍后重试。'
  }

  // 服务器错误
  if (text.includes('500') || text.includes('服务器错误') || text.includes('server error')) {
    return '服务器暂时无法处理请求，请稍后重试。'
  }

  // 流式中断
  if (text.includes('流式') || text.includes('stream') || text.includes('中断')) {
    return 'AI 响应在传输过程中被中断，请重新生成。'
  }

  return '对话服务暂时不可用（未知错误），请稍后重试。'
}
