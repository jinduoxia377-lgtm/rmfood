"""
中国食品法规库服务
集成国家食品安全标准、食品添加剂使用标准、新食品原料等法规数据
提供法规查询、合规检查、标准比对等功能
"""
import logging
from datetime import datetime
from typing import Any, Dict, List

logger = logging.getLogger(__name__)


# ═══════════════════════════════════════════
# 中国食品安全国家标准目录
# ═══════════════════════════════════════════

FOOD_SAFETY_STANDARDS: List[Dict[str, Any]] = [
    # 食品添加剂使用标准
    {
        "standard_code": "GB 2760-2024",
        "title": "食品安全国家标准 食品添加剂使用标准",
        "title_en": "National Food Safety Standard - Standard for Uses of Food Additives",
        "category": "食品添加剂",
        "status": "现行",
        "publish_date": "2024-03-12",
        "implementation_date": "2025-03-01",
        "summary": "规定了食品添加剂的使用原则、允许使用的食品添加剂品种、使用范围及最大使用量或残留量（2024版，替代 GB 2760-2014）",
        "scope": ["食品添加剂", "食品生产", "食品加工"],
        "related_topics": ["防腐剂", "甜味剂", "着色剂", "香精香料"],
    },
    # 食品中污染物限量
    {
        "standard_code": "GB 2762-2022",
        "title": "食品安全国家标准 食品中污染物限量",
        "title_en": "National Food Safety Standard - Maximum Levels of Contaminants in Foods",
        "category": "污染物限量",
        "status": "现行",
        "publish_date": "2022-03-11",
        "implementation_date": "2022-09-01",
        "summary": "规定了食品中重金属、农药残留、真菌毒素等污染物的限量要求",
        "scope": ["食品检测", "食品安全", "质量控制"],
        "related_topics": ["重金属", "农药残留", "真菌毒素", "污染物"],
    },
    # 食品营养强化剂使用标准
    {
        "standard_code": "GB 14880-2012",
        "title": "食品安全国家标准 食品营养强化剂使用标准",
        "title_en": "National Food Safety Standard - Standard for Uses of Food Nutritional Fortification Substances",
        "category": "营养强化剂",
        "status": "现行",
        "publish_date": "2012-03-15",
        "implementation_date": "2013-01-01",
        "summary": "规定了食品营养强化剂的使用原则、允许使用的营养强化剂品种、使用范围及使用量",
        "scope": ["营养强化", "食品加工", "保健食品"],
        "related_topics": ["维生素", "矿物质", "氨基酸", "DHA"],
    },
    # 预包装食品标签通则
    {
        "standard_code": "GB 7718-2011",
        "title": "食品安全国家标准 预包装食品标签通则",
        "title_en": "National Food Safety Standard - General Standard for Labeling of Prepackaged Foods",
        "category": "标签标识",
        "status": "现行",
        "publish_date": "2011-04-20",
        "implementation_date": "2012-04-20",
        "summary": "规定了预包装食品标签的基本要求、标示内容和标示方式",
        "scope": ["食品标签", "包装设计", "产品说明"],
        "related_topics": ["配料表", "营养成分表", "生产日期", "保质期"],
    },
    # 预包装食品营养标签通则
    {
        "standard_code": "GB 28050-2025",
        "title": "食品安全国家标准 预包装食品营养标签通则",
        "title_en": "National Food Safety Standard - General Standard for Nutrition Labeling of Prepackaged Foods",
        "category": "营养标签",
        "status": "现行",
        "publish_date": "2025-03-12",
        "implementation_date": "2026-03-01",
        "summary": "规定了预包装食品营养标签的基本要求、标示内容和标示方式（2025版，替代 GB 28050-2011）",
        "scope": ["营养成分", "食品标签", "消费者信息"],
        "related_topics": ["能量", "蛋白质", "脂肪", "碳水化合物", "钠"],
    },
    # 保健食品
    {
        "standard_code": "GB 16740-2014",
        "title": "食品安全国家标准 保健食品",
        "title_en": "National Food Safety Standard - Health (Functional) Foods",
        "category": "保健食品",
        "status": "现行",
        "publish_date": "2014-12-24",
        "implementation_date": "2015-06-01",
        "summary": "规定了保健食品的术语和定义、技术要求、检验方法等要求（2014版）",
        "scope": ["保健食品", "功能食品", "质量控制"],
        "related_topics": ["保健食品", "功能声称", "安全性"],
    },
    # 食品生产通用卫生规范
    {
        "standard_code": "GB 14881-2013",
        "title": "食品安全国家标准 食品生产通用卫生规范",
        "title_en": "National Food Safety Standard - General Hygienic Specification for Food Production",
        "category": "生产规范",
        "status": "现行",
        "publish_date": "2013-05-24",
        "implementation_date": "2014-06-01",
        "summary": "规定了食品生产过程中原料采购、加工、包装、贮存等环节的卫生要求",
        "scope": ["食品工厂", "生产流程", "卫生管理"],
        "related_topics": ["GMP", "HACCP", "卫生控制", "质量体系"],
    },
    # 食品添加剂新品种管理办法
    {
        "standard_code": "GB 1886 series",
        "title": "食品安全国家标准 食品添加剂",
        "title_en": "National Food Safety Standard - Food Additives",
        "category": "食品添加剂",
        "status": "现行",
        "publish_date": "2015-09-22",
        "implementation_date": "2016-03-22",
        "summary": "各类食品添加剂的具体规格和质量要求",
        "scope": ["食品添加剂", "质量标准", "规格要求"],
        "related_topics": ["酸度调节剂", "抗结剂", "消泡剂", "抗氧化剂"],
    },
    # 新食品原料安全性审查管理办法
    {
        "standard_code": "GB 31604 series",
        "title": "食品安全国家标准 食品接触材料及制品",
        "title_en": "National Food Safety Standard - Food Contact Materials and Articles",
        "category": "食品接触材料",
        "status": "现行",
        "publish_date": "2016-10-19",
        "implementation_date": "2017-04-19",
        "summary": "食品接触材料及制品的安全要求和检验方法",
        "scope": ["包装材料", "食品接触", "食品安全"],
        "related_topics": ["塑料", "金属", "纸制品", "橡胶"],
    },
]


# ═══════════════════════════════════════════
# 药食同源物质目录
# ═══════════════════════════════════════════

FOOD_HOMOLOGY_MATERIALS: List[Dict[str, Any]] = [
    {
        "name": "阿胶",
        "latin_name": "Asini Corii Colla",
        "category": "动物类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["炖煮", "冲服", "入膳"],
    },
    {
        "name": "八角茴香",
        "latin_name": "Illicium verum Hook.f.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "调味", "煲汤"],
    },
    {
        "name": "白扁豆",
        "latin_name": "Lablab purpureus (L.) Sweet",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "粥膳", "炒制"],
    },
    {
        "name": "白扁豆花",
        "latin_name": "Lablab purpureus (L.) Sweet",
        "category": "花类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳"],
    },
    {
        "name": "白果",
        "latin_name": "Ginkgo biloba L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": ["不可生食", "儿童限量"],
        "usage_forms": ["烹饪", "烘焙", "提取"],
    },
    {
        "name": "白芷",
        "latin_name": "Angelica dahurica (Fisch. ex Hoffm.) Benth. & Hook.f.",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": ["阴虚火热者慎用"],
        "usage_forms": ["汤剂", "香辛料", "提取"],
    },
    {
        "name": "百合",
        "latin_name": "Lilium brownii F.E.Brown ex Mill.",
        "category": "鳞茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "12000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "粥膳", "糕点"],
    },
    {
        "name": "薄荷",
        "latin_name": "Mentha haplocalyx Briq.",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳", "香薰"],
    },
    {
        "name": "荜茇",
        "latin_name": "Piper longum L.",
        "category": "果实类",
        "approval_date": "2019-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "调味"],
    },
    {
        "name": "草果",
        "latin_name": "Tsaoko Cardamom Fruit",
        "category": "果实类",
        "approval_date": "2019-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "煲汤", "入膳"],
    },
    {
        "name": "赤小豆",
        "latin_name": "Vigna umbellata (Thunb.) Ohwi & Ohashi",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["煲汤", "粥膳", "入膳"],
    },
    {
        "name": "代代花",
        "latin_name": "Citrus aurantium L.",
        "category": "花类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "香薰"],
    },
    {
        "name": "淡豆豉",
        "latin_name": "Soja mass {name} (L.) Merr. preparatum",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳"],
    },
    {
        "name": "淡竹叶",
        "latin_name": "Lophatherum gracile Brongn.",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "煎汤"],
    },
    {
        "name": "当归",
        "latin_name": "Angelica sinensis (Oliv.) Diels",
        "category": "根类",
        "approval_date": "2019-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "煲汤", "炖煮"],
    },
    {
        "name": "党参",
        "latin_name": "Codonopsis pilosula (Franch.) Nannf.",
        "category": "根类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["炖汤", "代茶饮", "入膳"],
    },
    {
        "name": "刀豆",
        "latin_name": "Lablab purpureus (L.) Sweet",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["烹饪", "煲汤"],
    },
    {
        "name": "地黄",
        "latin_name": "Rehmannia glutinosa (Gaertn.) Libosch.",
        "category": "根茎类",
        "approval_date": "2024-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "炖煮", "入膳"],
    },
    {
        "name": "丁香",
        "latin_name": "Syzygium aromaticum (L.) Merr. & L.M.Perry",
        "category": "花类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "香辛料"],
    },
    {
        "name": "杜仲叶",
        "latin_name": "Eucommia ulmoides Oliver",
        "category": "叶类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳"],
    },
    {
        "name": "榧子",
        "latin_name": "Torreya grandis Fort.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["直接食用", "入膳"],
    },
    {
        "name": "蜂蜜",
        "latin_name": "Apis mellifera L.",
        "category": "动物类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "15000mg",
        "restrictions": [],
        "usage_forms": ["直接食用", "调味", "烘焙"],
    },
    {
        "name": "佛手",
        "latin_name": "Citrus medica L.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳", "香薰"],
    },
    {
        "name": "茯苓",
        "latin_name": "Poria cocos (Schw.) Wolf",
        "category": "菌核类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "12000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "粥膳", "粉剂", "膏方"],
    },
    {
        "name": "蝮蛇",
        "latin_name": "Agkistrodon halys (Pallas)",
        "category": "动物类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": ["孕妇禁用"],
        "usage_forms": ["泡酒", "汤剂"],
    },
    {
        "name": "覆盆子",
        "latin_name": "Rubus idaeus L.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["泡酒", "代茶饮", "入膳"],
    },
    {
        "name": "甘草",
        "latin_name": "Glycyrrhiza uralensis Fisch.",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": ["高血压患者慎用", "孕妇慎用"],
        "usage_forms": ["汤剂", "代茶饮", "蜜炙"],
    },
    {
        "name": "高良姜",
        "latin_name": "Alpinia officinarum Hance",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳", "香辛料"],
    },
    {
        "name": "葛根",
        "latin_name": "Pueraria lobata (Willd.) Ohwi",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "代茶饮", "提取"],
    },
    {
        "name": "枸杞子",
        "latin_name": "Lycium barbarum L.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["直接食用", "泡茶", "炖汤"],
    },
    {
        "name": "荷叶",
        "latin_name": "Nelumbo nucifera Gaertn.",
        "category": "叶类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "煲汤", "入膳"],
    },
    {
        "name": "黑胡椒",
        "latin_name": "Piper nigrum L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "调味"],
    },
    {
        "name": "黑芝麻",
        "latin_name": "Sesamum indicum L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["烘焙", "入膳", "榨油"],
    },
    {
        "name": "花椒",
        "latin_name": "Zanthoxylum bungeanum Maxim.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "调味"],
    },
    {
        "name": "化橘红",
        "latin_name": "Citrus grandis 'Tomentosa'",
        "category": "果实类",
        "approval_date": "2024-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["含服", "代茶饮", "入膳"],
    },
    {
        "name": "槐花",
        "latin_name": "Sophora japonica L.",
        "category": "花类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳"],
    },
    {
        "name": "槐米",
        "latin_name": "Sophora japonica L.",
        "category": "花蕾类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "提取物", "入膳"],
    },
    {
        "name": "黄芥子",
        "latin_name": "Brassica juncea (L.) Czern. et Coss.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "外用", "入膳"],
    },
    {
        "name": "黄精",
        "latin_name": "Polygonatum sibiricum Redoute",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["炖汤", "泡酒", "直接食用"],
    },
    {
        "name": "黄芪",
        "latin_name": "Astragalus membranaceus (Fisch.) Bunge",
        "category": "根类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["炖汤", "代茶饮", "入膳"],
    },
    {
        "name": "火麻仁",
        "latin_name": "Cannabis sativa L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": ["便溏者慎用"],
        "usage_forms": ["油剂", "入膳", "粉剂"],
    },
    {
        "name": "藿香",
        "latin_name": "Agastache rugosa (Fisch. et Mey.) O.Kuntze",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["入膳", "汤剂", "代茶饮"],
    },
    {
        "name": "鸡内金",
        "latin_name": "Gallus gallus domesticus Brisson",
        "category": "动物类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["入膳", "粉剂", "炖煮"],
    },
    {
        "name": "姜",
        "latin_name": "Zingiber officinale Roscoe",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["调味品", "汤剂", "代茶饮"],
    },
    {
        "name": "姜黄",
        "latin_name": "Curcuma longa L.",
        "category": "根茎类",
        "approval_date": "2019-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "汤剂", "入膳"],
    },
    {
        "name": "金银花",
        "latin_name": "Lonicera japonica Thunb.",
        "category": "花类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "煎汤", "提取物"],
    },
    {
        "name": "桔梗",
        "latin_name": "Platycodon grandiflorum (Jacq.) A.DC.",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "含片", "入膳"],
    },
    {
        "name": "桔红",
        "latin_name": "Citrus reticulata Blanco",
        "category": "果皮类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["含服", "代茶饮", "入膳"],
    },
    {
        "name": "菊花",
        "latin_name": "Chrysanthemum morifolium Ramat.",
        "category": "花类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳", "提取"],
    },
    {
        "name": "菊苣",
        "latin_name": "Cichorium intybus L.",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "咖啡替代品", "入膳"],
    },
    {
        "name": "橘皮",
        "latin_name": "Citrus reticulata Blanco",
        "category": "果皮类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳", "香辛料"],
    },
    {
        "name": "决明子",
        "latin_name": "Cassia obtusifolia L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": ["脾虚便溏者慎用"],
        "usage_forms": ["代茶饮", "提取物", "入膳"],
    },
    {
        "name": "昆布",
        "latin_name": "Laminaria japonica Aresch.",
        "category": "藻类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["凉拌", "汤剂", "提取物"],
    },
    {
        "name": "莱菔子",
        "latin_name": "Raphanus sativus L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "炒制", "入膳"],
    },
    {
        "name": "莲子",
        "latin_name": "Nelumbo nucifera Gaertn.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["煲汤", "粥膳", "入膳"],
    },
    {
        "name": "灵芝",
        "latin_name": "Ganoderma lucidum (Leyss. ex Fr.) Karst.",
        "category": "菌类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": ["实证者慎用"],
        "usage_forms": ["炖汤", "代茶饮", "提取物"],
    },
    {
        "name": "龙眼肉",
        "latin_name": "Dimocarpus longan Lour.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["直接食用", "煲汤", "泡茶"],
    },
    {
        "name": "罗汉果",
        "latin_name": "Siraitia grosvenorii (Swingle) C.Jeffrey ex A.Meeuse",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "15000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "提取物", "甜味剂"],
    },
    {
        "name": "马齿苋",
        "latin_name": "Portulaca oleracea L.",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["凉拌", "煎汤", "炒菜"],
    },
    {
        "name": "麦冬",
        "latin_name": "Ophiopogon japonicus (L.f.) Ker-Gawl.",
        "category": "块根类",
        "approval_date": "2024-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "代茶饮", "炖煮"],
    },
    {
        "name": "麦芽",
        "latin_name": "Hordeum vulgare L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["入膳", "炒制", "煎汤"],
    },
    {
        "name": "牡蛎",
        "latin_name": "Ostrea gigas Thunberg",
        "category": "动物类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["烹饪", "提取", "入膳"],
    },
    {
        "name": "木瓜",
        "latin_name": "Chaenomeles sinensis (Thouin) Koehne",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["蜜饯", "泡酒", "汤剂"],
    },
    {
        "name": "胖大海",
        "latin_name": "Sterculia lychnophora Hunter",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "含服"],
    },
    {
        "name": "蒲公英",
        "latin_name": "Taraxacum mongolicum Hand.-Mazz.",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "凉拌", "煎汤"],
    },
    {
        "name": "芡实",
        "latin_name": "Euryale ferox Salisb.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["煲汤", "粥膳", "入膳"],
    },
    {
        "name": "青果",
        "latin_name": "Canarium album Raeusch.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["含服", "茶饮", "炖煮"],
    },
    {
        "name": "肉苁蓉",
        "latin_name": "Cistanche deserticola Y.C.Ma",
        "category": "肉质茎类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["炖汤", "泡酒", "入膳"],
    },
    {
        "name": "肉豆蔻",
        "latin_name": "Myristica fragrans Houtt.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": ["不可过量"],
        "usage_forms": ["香辛料", "汤剂", "炖煮"],
    },
    {
        "name": "肉桂",
        "latin_name": "Cinnamomum cassia Presl",
        "category": "树皮类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "煲汤", "入膳"],
    },
    {
        "name": "桑椹",
        "latin_name": "Morus alba L.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["直接食用", "泡酒", "入膳"],
    },
    {
        "name": "桑叶",
        "latin_name": "Morus alba L.",
        "category": "叶类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳", "提取物"],
    },
    {
        "name": "沙棘",
        "latin_name": "Hippophae rhamnoides L.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["果汁", "茶饮", "提取物"],
    },
    {
        "name": "砂仁",
        "latin_name": "Amomum villosum Lour.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳", "炖煮"],
    },
    {
        "name": "山柰",
        "latin_name": "Kaempferia galanga L.",
        "category": "根茎类",
        "approval_date": "2019-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "调味", "入膳"],
    },
    {
        "name": "山药",
        "latin_name": "Dioscorea opposita Thunb.",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "12000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "粥膳", "粉剂", "糕点"],
    },
    {
        "name": "山楂",
        "latin_name": "Crataegus pinnatifida Bge.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": ["胃酸过多者慎用"],
        "usage_forms": ["果脯", "茶饮", "提取物"],
    },
    {
        "name": "山茱萸",
        "latin_name": "Cornus officinalis Sieb. et Zucc.",
        "category": "果实类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳", "泡酒"],
    },
    {
        "name": "酸枣仁",
        "latin_name": "Ziziphus jujuba Mill. var. spinosa (Bunge) Hu ex H.F.Chow",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "代茶饮", "入膳"],
    },
    {
        "name": "桃仁",
        "latin_name": "Prunus persica (L.) Batsch",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳"],
    },
    {
        "name": "天冬",
        "latin_name": "Asparagus cochinchinensis (Lour.) Merr.",
        "category": "块根类",
        "approval_date": "2024-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "炖煮", "入膳"],
    },
    {
        "name": "天麻",
        "latin_name": "Gastrodia elata Bl.",
        "category": "块茎类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "炖煮", "入膳"],
    },
    {
        "name": "铁皮石斛",
        "latin_name": "Dendrobium officinale Kimura et Migo",
        "category": "茎类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": ["脾胃虚寒者慎用"],
        "usage_forms": ["炖汤", "代茶饮", "直接食用"],
    },
    {
        "name": "乌梅",
        "latin_name": "Prunus mume (Sieb.) Sieb. ex Carr.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": ["感冒发热者慎用"],
        "usage_forms": ["蜜饯", "茶饮", "汤剂"],
    },
    {
        "name": "乌梢蛇",
        "latin_name": "Zaocys dhumnades (Cantor)",
        "category": "动物类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "炖煮", "泡酒"],
    },
    {
        "name": "西红花",
        "latin_name": "Crocus sativus L.",
        "category": "花类",
        "approval_date": "2019-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "500mg",
        "restrictions": ["孕妇禁用", "限量使用"],
        "usage_forms": ["代茶饮", "入膳", "提取物"],
    },
    {
        "name": "西洋参",
        "latin_name": "Panax quinquefolius L.",
        "category": "根类",
        "approval_date": "2023-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": ["体质虚寒者不宜单独使用"],
        "usage_forms": ["含服", "炖汤", "切片泡水"],
    },
    {
        "name": "鲜白茅根",
        "latin_name": "Imperata cylindrica (L.) Beauv.",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "煎汤"],
    },
    {
        "name": "鲜芦根",
        "latin_name": "Phragmites communis Trin.",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "12000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "煎汤"],
    },
    {
        "name": "香薷",
        "latin_name": "Elsholtzia splendens Nakai",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "代茶饮"],
    },
    {
        "name": "香橼",
        "latin_name": "Citrus medica L.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["代茶饮", "入膳"],
    },
    {
        "name": "小茴香",
        "latin_name": "Foeniculum vulgare Mill.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["香辛料", "调味", "汤剂"],
    },
    {
        "name": "小蓟",
        "latin_name": "Cirsium setosum (Willd.) MB.",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["煎汤", "凉血止血"],
    },
    {
        "name": "薤白",
        "latin_name": "Allium macrostemon Bunge",
        "category": "鳞茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳"],
    },
    {
        "name": "杏仁",
        "latin_name": "Prunus armeniaca L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["入膳", "烘焙", "炒制"],
    },
    {
        "name": "益智仁",
        "latin_name": "Alpinia oxyphylla Miq.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳", "泡酒"],
    },
    {
        "name": "薏苡仁",
        "latin_name": "Coix lacryma-jobi L.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["煲汤", "粥膳", "入膳"],
    },
    {
        "name": "余甘子",
        "latin_name": "Phyllanthus emblica L.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["直接食用", "饮料", "果脯"],
    },
    {
        "name": "鱼腥草",
        "latin_name": "Houttuynia cordata Thunb.",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["凉拌", "煎汤", "茶饮"],
    },
    {
        "name": "玉竹",
        "latin_name": "Polygonatum odoratum (Mill.) Druce",
        "category": "根茎类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": ["痰湿气滞者慎用"],
        "usage_forms": ["汤剂", "代茶饮", "炖煮"],
    },
    {
        "name": "郁李仁",
        "latin_name": "Prunus humilis Bunge",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "3000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "入膳"],
    },
    {
        "name": "枣",
        "latin_name": "Ziziphus jujuba Mill.",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "10000mg",
        "restrictions": [],
        "usage_forms": ["直接食用", "煲汤", "入膳"],
    },
    {
        "name": "栀子",
        "latin_name": "Gardenia jasminoides Ellis",
        "category": "果实类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "代茶饮", "入膳"],
    },
    {
        "name": "枳椇子",
        "latin_name": "Hovenia dulcis Thunb.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["汤剂", "代茶饮", "提取物"],
    },
    {
        "name": "紫苏",
        "latin_name": "Perilla frutescens (L.) Britt.",
        "category": "全草类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["调味品", "汤剂", "炒菜"],
    },
    {
        "name": "紫苏籽",
        "latin_name": "Perilla frutescens (L.) Britt.",
        "category": "种子类",
        "approval_date": "2002-01-01",
        "status": "允许用于普通食品",
        "max_dosage": "6000mg",
        "restrictions": [],
        "usage_forms": ["炒制", "入膳", "榨油"],
    },
]

# 药食同源目录名称集合（2024版，106种）
FOOD_HOMOLOGY_CATALOG = {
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
}


# ═══════════════════════════════════════════
# 新食品原料目录
# ═══════════════════════════════════════════

NEW_FOOD_MATERIALS: List[Dict[str, Any]] = [
    {
        "name": "玛咖粉",
        "english_name": "Maca powder",
        "source": "玛咖（Lepidium meyenii Walp.）的根茎",
        "approval_date": "2011-05-18",
        "status": "已批准",
        "usage_scope": ["片剂、胶囊、饮品、酒类"],
        "daily_intake": "≤25克/天",
        "restrictions": ["婴幼儿、哺乳期妇女、孕妇不宜食用"],
        "notice": "2011年第13号公告",
    },
    {
        "name": "DHA藻油",
        "english_name": "DHA algal oil",
        "source": "裂壶藻（Schizochytrium sp.）或寇氏隐甲藻（Crypthecodinium cohnii）",
        "approval_date": "2010-03-09",
        "status": "已批准",
        "usage_scope": ["婴幼儿配方食品、乳制品、饮料、糖果"],
        "daily_intake": "≤300毫克/天（以纯DHA计）",
        "restrictions": ["无特殊限制"],
        "notice": "2010年第3号公告",
    },
    {
        "name": "ARA油脂",
        "english_name": "ARA oil",
        "source": "高山被孢霉（Mortierella alpina）",
        "approval_date": "2010-03-09",
        "status": "已批准",
        "usage_scope": ["婴幼儿配方食品、乳制品"],
        "daily_intake": "≤1克/天",
        "restrictions": ["无特殊限制"],
        "notice": "2010年第3号公告",
    },
    {
        "name": "人参果",
        "english_name": "Ginseng fruit",
        "source": "茄科茄属植物人参果（Solanum muricatum Aiton）的果实",
        "approval_date": "2011-08-17",
        "status": "已批准",
        "usage_scope": ["直接食用、果汁、果酱、罐头"],
        "daily_intake": "无限制",
        "restrictions": ["无特殊限制"],
        "notice": "2011年第19号公告",
    },
    {
        "name": "蛹虫草",
        "english_name": "Cordyceps militaris",
        "source": "人工培养的蛹虫草子实体",
        "approval_date": "2014-09-05",
        "status": "已批准",
        "usage_scope": ["片剂、胶囊、饮品、食品添加剂"],
        "daily_intake": "≤2克/天",
        "restrictions": ["婴幼儿、孕妇、哺乳期妇女不宜食用"],
        "notice": "2014年第10号公告",
    },
    {
        "name": "辣木叶",
        "english_name": "Moringa leaf",
        "source": "辣木科辣木属植物辣木（Moringa oleifera Lam.）的干燥叶",
        "approval_date": "2012-11-12",
        "status": "已批准",
        "usage_scope": ["茶、饮料、调味品、保健食品"],
        "daily_intake": "≤10克/天",
        "restrictions": ["无特殊限制"],
        "notice": "2012年第19号公告",
    },
    {
        "name": "金花茶",
        "english_name": "Golden camellia",
        "source": "山茶科山茶属植物金花茶（Camellia nitidissima Chi）的干燥花",
        "approval_date": "2010-12-24",
        "status": "已批准",
        "usage_scope": ["茶、饮料、食品添加剂"],
        "daily_intake": "≤5克/天",
        "restrictions": ["无特殊限制"],
        "notice": "2010年第30号公告",
    },
    {
        "name": "显脉旋覆花（小黑药）",
        "english_name": "Inula nervosa",
        "source": "菊科旋覆花属植物显脉旋覆花（Inula nervosa Wall.）的干燥根及根茎",
        "approval_date": "2016-03-11",
        "status": "已批准",
        "usage_scope": ["调味品、汤料、保健食品"],
        "daily_intake": "≤6克/天",
        "restrictions": ["孕妇、哺乳期妇女不宜食用"],
        "notice": "2016年第8号公告",
    },
]


# ═══════════════════════════════════════════
# 食品添加剂分类及使用标准
# ═══════════════════════════════════════════

FOOD_ADDITIVES: List[Dict[str, Any]] = [
    {
        "code": "INS 200",
        "name": "山梨酸",
        "english_name": "Sorbic acid",
        "function": "防腐剂",
        "allowed_foods": ["糕点", "糖果", "饮料", "肉制品"],
        "max_level": "1.0 g/kg",
        "remarks": "用于抑制霉菌和酵母菌生长",
    },
    {
        "code": "INS 202",
        "name": "山梨酸钾",
        "english_name": "Potassium sorbate",
        "function": "防腐剂",
        "allowed_foods": ["糕点", "糖果", "饮料", "肉制品", "乳制品"],
        "max_level": "1.0 g/kg",
        "remarks": "山梨酸的钾盐，水溶性更好",
    },
    {
        "code": "INS 211",
        "name": "苯甲酸钠",
        "english_name": "Sodium benzoate",
        "function": "防腐剂",
        "allowed_foods": ["饮料", "调味品", "果酱", "蜜饯"],
        "max_level": "0.5-1.0 g/kg",
        "remarks": "酸性条件下效果较好",
    },
    {
        "code": "INS 300",
        "name": "抗坏血酸",
        "english_name": "Ascorbic acid",
        "function": "抗氧化剂、营养强化剂",
        "allowed_foods": ["饮料", "糖果", "肉制品", "面制品"],
        "max_level": "根据需要适量使用",
        "remarks": "维生素C，兼具营养功能",
    },
    {
        "code": "INS 320",
        "name": "BHA",
        "english_name": "Butylated hydroxyanisole",
        "function": "抗氧化剂",
        "allowed_foods": ["油脂", "油炸食品", "坚果", "方便面"],
        "max_level": "0.2 g/kg",
        "remarks": "脂溶性抗氧化剂",
    },
    {
        "code": "INS 321",
        "name": "BHT",
        "english_name": "Butylated hydroxytoluene",
        "function": "抗氧化剂",
        "allowed_foods": ["油脂", "油炸食品", "坚果", "方便面"],
        "max_level": "0.2 g/kg",
        "remarks": "脂溶性抗氧化剂，常与BHA复配使用",
    },
    {
        "code": "INS 420",
        "name": "山梨糖醇",
        "english_name": "Sorbitol",
        "function": "甜味剂、保湿剂",
        "allowed_foods": ["糖果", "饮料", "糕点", "口香糖"],
        "max_level": "根据需要适量使用",
        "remarks": "无糖食品常用甜味剂",
    },
    {
        "code": "INS 955",
        "name": "三氯蔗糖",
        "english_name": "Sucralose",
        "function": "甜味剂",
        "allowed_foods": ["饮料", "糖果", "糕点", "乳制品"],
        "max_level": "根据需要适量使用",
        "remarks": "甜度约为蔗糖的600倍，无热量",
    },
    {
        "code": "INS 951",
        "name": "阿斯巴甜",
        "english_name": "Aspartame",
        "function": "甜味剂",
        "allowed_foods": ["饮料", "糖果", "糕点", "口香糖"],
        "max_level": "40-100 mg/kg",
        "remarks": "甜度约为蔗糖的200倍，苯丙酮尿症患者不宜食用",
    },
    {
        "code": "INS 1505",
        "name": "柠檬酸三乙酯",
        "english_name": "Triethyl citrate",
        "function": "增塑剂、溶剂",
        "allowed_foods": ["胶基糖果", "调味品"],
        "max_level": "根据需要适量使用",
        "remarks": "用于改善食品质地",
    },
]


class ChinaFoodRegulationService:
    """中国食品法规库服务"""

    def __init__(self):
        self.version = "2024.1"
        self.data_sources = ["国家卫生健康委员会", "国家市场监督管理总局", "食品安全国家标准"]

    async def get_standards_by_category(self, category: str = "") -> List[Dict[str, Any]]:
        """
        按类别查询食品安全标准
        """
        if not category:
            return FOOD_SAFETY_STANDARDS

        return [
            std for std in FOOD_SAFETY_STANDARDS
            if category.lower() in std["category"].lower()
        ]

    async def search_standards(self, keyword: str) -> List[Dict[str, Any]]:
        """
        搜索食品安全标准
        """
        keyword_lower = keyword.lower()
        return [
            std for std in FOOD_SAFETY_STANDARDS
            if (keyword_lower in std["title"].lower() or
                keyword_lower in std["standard_code"].lower() or
                keyword_lower in std["summary"].lower())
        ]

    async def get_food_homology_materials(self, name: str = "") -> List[Dict[str, Any]]:
        """
        查询药食同源物质
        """
        if not name:
            return FOOD_HOMOLOGY_MATERIALS

        return [
            mat for mat in FOOD_HOMOLOGY_MATERIALS
            if name.lower() in mat["name"].lower()
        ]

    async def get_new_food_materials(self, name: str = "") -> List[Dict[str, Any]]:
        """
        查询新食品原料
        """
        if not name:
            return NEW_FOOD_MATERIALS

        return [
            mat for mat in NEW_FOOD_MATERIALS
            if name.lower() in mat["name"].lower() or
               name.lower() in mat["english_name"].lower()
        ]

    async def search_additives(self, keyword: str = "", function: str = "") -> List[Dict[str, Any]]:
        """
        搜索食品添加剂
        """
        results = FOOD_ADDITIVES

        if keyword:
            keyword_lower = keyword.lower()
            results = [
                add for add in results
                if keyword_lower in add["name"].lower() or
                   keyword_lower in add["english_name"].lower() or
                   keyword_lower in add["code"].lower()
            ]

        if function:
            function_lower = function.lower()
            results = [
                add for add in results
                if function_lower in add["function"].lower()
            ]

        return results

    async def check_additive_usage(self, additive_name: str, food_category: str) -> Dict[str, Any]:
        """
        检查添加剂在特定食品类别中的使用规定
        """
        additive = next(
            (add for add in FOOD_ADDITIVES
             if additive_name.lower() in add["name"].lower()),
            None
        )

        if not additive:
            return {
                "found": False,
                "message": f"未找到添加剂: {additive_name}",
            }

        is_allowed = food_category in additive["allowed_foods"]

        return {
            "found": True,
            "additive": additive,
            "food_category": food_category,
            "is_allowed": is_allowed,
            "max_level": additive["max_level"] if is_allowed else "不允许使用",
            "remarks": additive["remarks"],
        }

    async def check_homology_approval(self, herb_name: str) -> Dict[str, Any]:
        """
        检查中药材是否属于药食同源目录
        """
        material = next(
            (mat for mat in FOOD_HOMOLOGY_MATERIALS
             if herb_name.lower() in mat["name"].lower()),
            None
        )

        if not material:
            return {
                "is_homology": False,
                "message": f"{herb_name} 未列入药食同源目录",
                "suggestion": "如需使用，请申请新食品原料审查",
            }

        return {
            "is_homology": True,
            "material": material,
            "status": material["status"],
            "max_dosage": material["max_dosage"],
            "restrictions": material["restrictions"],
        }

    async def get_regulation_summary(self) -> Dict[str, Any]:
        """
        获取法规库概览信息
        """
        return {
            "version": self.version,
            "update_date": datetime.now().isoformat(),
            "data_sources": self.data_sources,
            "statistics": {
                "safety_standards": len(FOOD_SAFETY_STANDARDS),
                "food_homology_materials": len(FOOD_HOMOLOGY_MATERIALS),
                "new_food_materials": len(NEW_FOOD_MATERIALS),
                "food_additives": len(FOOD_ADDITIVES),
            },
        }

    async def validate_formula_ingredients(self, ingredients: List[str]) -> Dict[str, Any]:
        """
        验证配方成分的合规性
        """
        results = []
        warnings = []
        errors = []

        for ingredient in ingredients:
            # 检查是否为药食同源物质
            homology_check = await self.check_homology_approval(ingredient)
            if homology_check["is_homology"]:
                results.append({
                    "ingredient": ingredient,
                    "type": "food_homology",
                    "status": "approved",
                    "details": homology_check,
                })
            else:
                # 检查是否为新食品原料
                new_materials = await self.get_new_food_materials(ingredient)
                if new_materials:
                    results.append({
                        "ingredient": ingredient,
                        "type": "new_food_material",
                        "status": "approved",
                        "details": new_materials[0],
                    })
                else:
                    # 未知成分
                    results.append({
                        "ingredient": ingredient,
                        "type": "unknown",
                        "status": "warning",
                        "details": {
                            "message": f"成分 {ingredient} 未在已知法规目录中找到",
                        },
                    })
                    warnings.append(f"成分 {ingredient} 未在已知法规目录中找到")

        return {
            "valid": len(errors) == 0,
            "results": results,
            "warnings": warnings,
            "errors": errors,
            "summary": {
                "total_ingredients": len(ingredients),
                "approved": len([r for r in results if r["status"] == "approved"]),
                "warnings": len(warnings),
                "errors": len(errors),
            },
        }


# 全局实例
regulation_service = ChinaFoodRegulationService()

logger.info("⚡ 中国食品法规库服务初始化完成")
