/**
 * NLP配置初始化入口
 *
 * 负责注册所有NLP配置的加载器，并在应用启动时预加载关键配置
 */

import { logger } from '@/utils/safeLogger'
import { getNLPConfigService, type NLPConfigService } from './nlpConfigService'

/* 2026-12 安全整改：配置从「运行时 fetch /config/nlp/*.json」改为「构建期静态导入」。
 *
 * 原因：这些文件原先放在 frontend/public/config/nlp/，会随前端一起发布到生产静态根目录，
 * 任何人对 https://<host>/config/nlp/regulatoryPatterns.json 都能直接读到合规判定规则。
 * 按要求「内部资料禁止公网访问」，改为静态导入后：
 *   · 内容被内联进带哈希的 JS chunk（路径不可枚举、不可直接访问）；
 *   · 少 4 次运行时请求；
 *   · public/config/ 目录整体撤下。
 *
 * 副作用（已知且可接受）：配置不再能"部署后替换 JSON 即生效"，改动需重新构建。
 * 若将来确实需要热更新配置，应改为从需要鉴权的后端接口获取，而不是放回 public/。
 */
import textNormalizationConfig from './textNormalization.json'
import functionalPatternsConfig from './functionalPatterns.json'
import targetAudienceTermsConfig from './targetAudienceTerms.json'
import regulatoryPatternsConfig from './regulatoryPatterns.json'

/**
 * 初始化所有NLP配置
 */
export async function initializeNLPConfigs(options?: {
  preLoad?: boolean[]
  basePath?: string
}): Promise<NLPConfigService> {
  const configService = getNLPConfigService()
  // basePath 仅为向后兼容保留签名；配置已改为构建期静态导入，不再按 URL 加载。
  if (options?.basePath) {
    logger.warn('[NLPConfig] basePath 已废弃：配置改为静态导入，该参数被忽略', options.basePath)
  }

  logger.log('[NLPConfig] 🚀 开始初始化NLP配置...')

  // 注册文本规范化配置加载器
  // 注册文本规范化配置加载器
  configService.registerLoader('textNormalization', async () => textNormalizationConfig)

  // 注册功能宣称模式配置加载器
  configService.registerLoader('functionalPatterns', async () => functionalPatternsConfig)

  // 注册目标人群术语配置加载器
  configService.registerLoader('targetAudienceTerms', async () => targetAudienceTermsConfig)

  // 注册法规模式配置加载器
  configService.registerLoader('regulatoryPatterns', async () => regulatoryPatternsConfig)

  // 预加载关键配置（可选）
  if (options?.preLoad) {
    try {
      const preLoadPromises: Promise<any>[] = []

      if (options.preLoad[0] !== false) {
        preLoadPromises.push(configService.getConfig('textNormalization'))
      }
      if (options.preLoad[1] !== false) {
        preLoadPromises.push(configService.getConfig('functionalPatterns'))
      }

      if (preLoadPromises.length > 0) {
        await Promise.all(preLoadPromises)
        logger.log('[NLPConfig] ✅ 关键配置预加载完成')
      }

    } catch (error) {
      logger.warn('[NLPConfig] ⚠️ 部分配置预加载失败，将在使用时按需加载:', error)
    }
  }

  logger.log(`[NLPConfig] ✅ NLP配置初始化完成，已注册 ${configService.getRegisteredKeys().length} 个配置`)

  return configService
}

/**
 * 获取已注册的配置键列表
 */
export function getRegisteredNLPConfigs(): string[] {
  return getNLPConfigService().getRegisteredKeys()
}

/**
 * 检查特定配置是否可用
 */
export async function isNLPConfigAvailable(key: string): Promise<boolean> {
  try {
    await getNLPConfigService().getConfig(key)
    return true
  } catch {
    return false
  }
}
