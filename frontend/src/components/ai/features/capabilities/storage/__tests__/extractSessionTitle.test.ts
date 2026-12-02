/**
 * extractSessionTitleFromMessages — 会话自动命名回归测试
 *
 * 锁定当前命名策略（精炼标题版）：
 *   跳过无实质内容的寒暄/单字句（hasSubstance 用 PURE_GREETINGS 词表判定）
 *   → 找第一条有实质内容的 user 消息 → stripGreetingPrefix 剥寒暄前缀
 *   → 领域关键词映射（TOPIC_KEYWORDS/EN_TOPIC_KEYWORDS，长词/具体词优先）命中即返回精炼标题
 *   → 全未命中走兜底语义截断。**标题硬上限 ≤5 字**（映射与兜底都满足）。
 *   纯寒暄会话回退首条 user 消息（同样 ≤5 字）。
 *
 * 不变式（不变）：只命名一次（isDefaultSessionTitle 守卫，见 useChatCallbacks.autoTitle.test.ts）、
 * 不随对话跳变、跳寒暄取实质句。
 */
import { describe, it, expect } from 'vitest'
import { extractSessionTitleFromMessages } from '../ChatStorageService'

type Msg = { role: string; content: string }
const u = (content: string): Msg => ({ role: 'user', content })
const a = (content: string): Msg => ({ role: 'assistant', content })

describe('extractSessionTitleFromMessages — 领域关键词映射（≤5 字精炼标题）', () => {
  // ── 关键词映射覆盖：每个主题命中即返回精炼标题 ──
  it('失眠/助眠 → 失眠调理', () => {
    expect(extractSessionTitleFromMessages([u('你好'), u('我想咨询一下失眠怎么调理')])).toBe('失眠调理')
    expect(extractSessionTitleFromMessages([u('红枣和酸枣仁怎么搭配助眠')])).toBe('失眠调理')
    expect(extractSessionTitleFromMessages([u('长期睡不着觉')])).toBe('失眠调理')
  })

  it('降尿酸/尿酸/痛风 → 降尿酸（具体动词优先于泛化"配方"）', () => {
    expect(extractSessionTitleFromMessages([u('帮我设计一个降尿酸的配方')])).toBe('降尿酸')
    expect(extractSessionTitleFromMessages([u('帮我设计一个降尿酸的药食同源配方')])).toBe('降尿酸')
    expect(extractSessionTitleFromMessages([u('痛风发作期怎么吃')])).toBe('降尿酸')
  })

  it('湿热/祛湿 → 湿热体质', () => {
    expect(extractSessionTitleFromMessages([u('请分析湿热体质的食疗方案，要求给出精确克重')])).toBe('湿热体质')
    expect(extractSessionTitleFromMessages([u('体内湿气重怎么祛湿')])).toBe('湿热体质')
  })

  it('配方/方子 → 配方设计（无具体健康主题时兜到泛化主题）', () => {
    expect(extractSessionTitleFromMessages([u('这个方子里茯苓用多少克？')])).toBe('配方设计')
    expect(extractSessionTitleFromMessages([u('君臣佐使怎么配伍')])).toBe('配方设计')
  })

  it('气血/气虚/贫血 → 气血调理', () => {
    expect(extractSessionTitleFromMessages([u('我气血不足经常头晕')])).toBe('气血调理')
    expect(extractSessionTitleFromMessages([u('贫血吃什么补气血')])).toBe('气血调理')
  })

  it('上火 → 上火调理；脾胃 → 脾胃调理；减肥 → 减肥', () => {
    expect(extractSessionTitleFromMessages([u('最近上火嘴里长溃疡')])).toBe('上火调理')
    expect(extractSessionTitleFromMessages([u('调理脾胃虚寒')])).toBe('脾胃调理')
    expect(extractSessionTitleFromMessages([u('减肥期间怎么搭配药膳')])).toBe('减肥')
  })

  it('更多主题映射：降血糖/降血压/便秘/感冒调理/肾虚/免疫力/脱发/过敏/熬夜调理', () => {
    expect(extractSessionTitleFromMessages([u('血糖高能吃什么')])).toBe('降血糖')
    expect(extractSessionTitleFromMessages([u('高血压怎么食疗')])).toBe('降血压')
    expect(extractSessionTitleFromMessages([u('便秘严重怎么调理')])).toBe('便秘调理')
    expect(extractSessionTitleFromMessages([u('感冒咳嗽咽痛')])).toBe('感冒调理')
    expect(extractSessionTitleFromMessages([u('肾虚腰膝酸软')])).toBe('肾虚调理')
    expect(extractSessionTitleFromMessages([u('怎么提高免疫力抵抗力')])).toBe('免疫力')
    expect(extractSessionTitleFromMessages([u('最近脱发严重')])).toBe('脱发')
    expect(extractSessionTitleFromMessages([u('皮肤过敏起疹子')])).toBe('过敏')
    expect(extractSessionTitleFromMessages([u('长期熬夜眼睛干涩')])).toBe('熬夜调理')
  })

  it('英文提问 → 映射中文精炼标题（避免兜底截成半截词）', () => {
    expect(extractSessionTitleFromMessages([u('insomnia and sleep quality')])).toBe('失眠调理')
    expect(extractSessionTitleFromMessages([u('what is gout')])).toBe('降尿酸')
    expect(extractSessionTitleFromMessages([u('sleep?')])).toBe('失眠调理')
    expect(extractSessionTitleFromMessages([u('hello'), u('gout')])).toBe('降尿酸')
    expect(extractSessionTitleFromMessages([u('how to lower blood pressure')])).toBe('降血压')
  })
})

describe('extractSessionTitleFromMessages — 跳过寒暄取实质句（不变式）', () => {
  it('寒暄+实质句 → 跳寒暄取实质句并做主题映射', () => {
    const msgs: Msg[] = [u('你好'), a('你好，有什么可以帮您？'), u('帮我设计一个降尿酸的配方')]
    expect(extractSessionTitleFromMessages(msgs)).toBe('降尿酸')
  })

  it('寒暄多轮后才有实质句 → 正确取到实质句（msgs.find 语义）', () => {
    const msgs: Msg[] = [
      u('你好'), a('您好'), u('6'), a('请问想了解什么？'), u('帮我设计一个降尿酸的配方'),
    ]
    expect(extractSessionTitleFromMessages(msgs)).toBe('降尿酸')
  })

  it('纯寒暄会话 → 回退首条 user 消息（≤5 字，不做关键词映射）', () => {
    expect(extractSessionTitleFromMessages([u('谢谢')])).toBe('谢谢')
    expect(extractSessionTitleFromMessages([u('你好')])).toBe('你好')
    expect(extractSessionTitleFromMessages([u('你好'), a('你好'), u('6')])).toBe('你好')
  })

  it('寒暄+短提问 → 取短提问主题（hasSubstance 词表判定，非寒暄短句算有实质）', () => {
    expect(extractSessionTitleFromMessages([u('你好'), u('6克够吗')])).toBe('6克够吗')
    expect(extractSessionTitleFromMessages([u('你好'), u('失眠怎么办')])).toBe('失眠调理')
  })

  it('剥 markdown：标题/加粗/代码不干扰主题映射', () => {
    // 剥 markdown 后"助眠"仍命中 → 失眠调理
    expect(extractSessionTitleFromMessages([u('### 助眠配方\n**红枣**与酸枣仁')])).toBe('失眠调理')
  })

  it('裸单字"想/请"不被误剥 → "想不起来…方子"仍能命中"方子"主题', () => {
    expect(extractSessionTitleFromMessages([u('想不起来这个方子叫什么')])).toBe('配方设计')
    expect(extractSessionTitleFromMessages([u('请分析湿热体质的食疗')])).toBe('湿热体质')
  })
})

describe('extractSessionTitleFromMessages — ≤5 字硬上限 + 兜底截断', () => {
  it('映射标题全部 ≤5 字', () => {
    const samples = [
      '失眠怎么调理', '降尿酸的配方', '湿热体质食疗', '这个方子多少克', '气血不足',
      '上火', '脾胃虚寒', '减肥药膳', '血糖高', 'insomnia and sleep quality',
    ]
    for (const s of samples) {
      const t = extractSessionTitleFromMessages([u(s)])
      expect(t.length).toBeLessThanOrEqual(5)
    }
  })

  it('兜底：无关键词命中的长句语义截断到 ≤5 字', () => {
    const long = '这是一个非常长的用户提问内容远远超过三十个字的限制用来验证截断逻辑是否生效正确'
    const t = extractSessionTitleFromMessages([u(long)])
    expect(t.length).toBeLessThanOrEqual(5)
    expect(t).toBe('这是一个非')
  })

  it('兜底：短句（无关键词、无寒暄）保持原样（本身 ≤5 字）', () => {
    expect(extractSessionTitleFromMessages([u('6克够吗')])).toBe('6克够吗')
  })

  it('兜底英文：无关键词的长英文在空格边界截断，不切断单词', () => {
    // "vitamin c dosage general question" 无关键词 → 截断点落在单词中间时回退到最近空格
    const t = extractSessionTitleFromMessages([u('vitamin c dosage general question')])
    expect(t.length).toBeLessThanOrEqual(5)
    // 不应出现切断一半的单词（截断点若在词中会回退到空格前）
    expect(t.endsWith(' ')).toBe(false)
  })
})

describe('extractSessionTitleFromMessages — 退化输入', () => {
  it('无 user 消息（纯 assistant）→ 返回空串（不命名）', () => {
    expect(extractSessionTitleFromMessages([a('主动问候')])).toBe('')
  })

  it('空消息列表 → 返回空串', () => {
    expect(extractSessionTitleFromMessages([])).toBe('')
  })
})
