"""RMFOOD 常量定义"""

# 配方状态
class FormulaStatus:
    DRAFT = "draft"
    PENDING_REVIEW = "pending_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    ARCHIVED = "archived"


# 实验状态
class ExperimentStatus:
    PLANNED = "planned"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


# 工作流状态
class WorkflowStatus:
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    FAILED = "failed"


# 通知类型
class NotificationType:
    SYSTEM = "system"
    FORMULA_REVIEW = "formula_review"
    EXPERIMENT_COMPLETE = "experiment_complete"
    AI_TASK_DONE = "ai_task_done"
    DATA_SYNC = "data_sync"


# 通知状态
class NotificationStatus:
    UNREAD = "unread"
    READ = "read"
    ARCHIVED = "archived"


# 功效分类
EFFICACY_CATEGORIES = [
    "增强免疫",
    "抗氧化",
    "辅助降血糖",
    "辅助降血脂",
    "缓解体力疲劳",
    "改善睡眠",
    "清咽润喉",
    "对化学性肝损伤有辅助保护",
    "促进消化",
    "润肠通便",
    "减肥",
    "补铁",
    "补充维生素",
    "补充矿物质",
    "延缓衰老",
    "改善记忆",
    "改善视力",
    "调节肠道菌群",
]


# 药食同源物质名单（国家卫健委 2024 版，共 106 种）
# 与 2024 版目录一致（基准：herb_food_herbs_2024.json / tcmsp_client.FOOD_HOMOLOGY_CATALOG）。
# 注意：本常量当前无运行时引用（历史遗留），如使用请以 tcmsp_client.FOOD_HOMOLOGY_CATALOG 为准。
FOOD_HOMOLOGY_CATALOG = [
    "阿胶", "八角茴香", "白扁豆", "白扁豆花", "白果",
    "白芷", "百合", "薄荷", "荜茇", "草果",
    "赤小豆", "代代花", "淡豆豉", "淡竹叶", "当归",
    "党参", "刀豆", "地黄", "丁香", "杜仲叶",
    "榧子", "蜂蜜", "佛手", "茯苓", "蝮蛇",
    "覆盆子", "甘草", "高良姜", "葛根", "枸杞子",
    "荷叶", "黑胡椒", "黑芝麻", "花椒", "化橘红",
    "槐花", "槐米", "黄芥子", "黄精", "黄芪",
    "火麻仁", "藿香", "鸡内金", "姜", "姜黄",
    "金银花", "桔梗", "桔红", "菊花", "菊苣",
    "橘皮", "决明子", "昆布", "莱菔子", "莲子",
    "灵芝", "龙眼肉", "罗汉果", "马齿苋", "麦冬",
    "麦芽", "牡蛎", "木瓜", "胖大海", "蒲公英",
    "芡实", "青果", "肉苁蓉", "肉豆蔻", "肉桂",
    "桑椹", "桑叶", "沙棘", "砂仁", "山柰",
    "山药", "山楂", "山茱萸", "酸枣仁", "桃仁",
    "天冬", "天麻", "铁皮石斛", "乌梅", "乌梢蛇",
    "西红花", "西洋参", "鲜白茅根", "鲜芦根", "香薷",
    "香橼", "小茴香", "小蓟", "薤白", "杏仁",
    "益智仁", "薏苡仁", "余甘子", "鱼腥草", "玉竹",
    "郁李仁", "枣", "栀子", "枳椇子", "紫苏",
    "紫苏籽",
]


# 数据库来源
class DataSource:
    TCMSP = "TCMSP"
    DFBP = "DFBP"
    CHEMBL = "ChEMBL"
    DRUGBANK = "DrugBank"


# 文件上传配置
class UploadConfig:
    ALLOWED_EXTENSIONS = [
        ".pdf", ".doc", ".docx", ".xls", ".xlsx",
        ".png", ".jpg", ".jpeg", ".gif", ".svg",
        ".csv", ".json", ".zip", ".rar",
    ]
    MAX_FILE_SIZE_MB = 50
    MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024
