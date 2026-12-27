# Rhein Molekül 旧官网内容清单（content-inventory）

> 迁移前的内容考古成果。目标站点：`https://sites.google.com/view/rhein-molekul`（Google Sites 单站点多页）。
> 采集日期：2026-12-25。采集方式：`pwsh -Command "Invoke-WebRequest -Uri '...' -UseBasicParsing"` 取原始 HTML，再剥离 `<script>/<style>/<!-- -->` 后按 DOM 顺序做可见文本抽取，并同步抽取 `<img src>` 与 `<a href>`。
> 原文一律保留英文原措辞（含错别字），中文为要点摘要，不做意译替代。

---

## 0. 抓取与清洗说明

### 0.1 页面清单（HTTP 200 全部成功）

| id | URL | `<title>` | 抓取结果 | 备注 |
|---|---|---|---|---|
| home | `/`（`https://sites.google.com/view/rhein-molekul`） | Home | 200，225 KB | 首页；含 7 个肽产品区块 + 顶部 CTA 横幅 |
| about | `/about` | About | 200，219 KB | 联系方式、实验室/样品调试间/检测室、认证徽标、伙伴 logo、地图 |
| service | `/service` | Service | 200，178 KB | **页内嵌 Google Calendar（iframe）+ Google Slides + Google Form**，见 0.3 |
| pricing-strategy | `/pricing-strategy` | Pricing Strategy | 200，187 KB | 6 个策略模块 |
| marketplace | `/marketplace` | Marketplace | 200，252 KB | 市场功能、认证清单（正文）、4 个产品、白标、剂型 |
| bolg | `/bolg` | Bolg | 200，206 KB | 单篇长文《30-Day Vegan Challenge》；路径拼写确为 `bolg` |
| home（重复页） | `/home` | Home | 200，225 KB | **与根路径正文逐字相同**，仅 HTML 字节有差异；建议迁移时合并/301 |
| privacy-policy | `/privacy-policy` | Privacy Policy | 200，229 KB | 导航中链接但任务未列出；已抓取，作为法务参考附在 §8 |

### 0.2 噪声剔除规则（已执行）

剔除内容：`Search this site`、`Embedded Files`、`Skip to main content`、`Skip to navigation`、导航重复三次（顶部/侧栏/移动端）、`Google Sites`、`Report abuse`、`Page details`、`Page updated`、页脚版权与公司简介重复块（每页相同，已归入 §7 全站共用）、字体链接（Google Fonts）、GTM（`UA-141285866-1`）、`atari.vw` 站点 JS/CSS。
保留内容：所有真实正文段落、标题、按钮文案、表单/嵌入块的标题行、认证与伙伴区块。

### 0.3 `/service` 的日历污染处理（重点）

原始 HTML 中该页正文只有 4 个文字区块，其余是两个第三方嵌入：

| 嵌入类型 | iframe / 链接 | 判定 | 处理 |
|---|---|---|---|
| Google Calendar | `https://www.google.com/calendar/embed?...src=zh-cn.german%23holiday@group.v.calendar.google.com` | **模板噪声**：德国公共假日日历，与业务无关 | 整块丢弃，未计入正文；日历事件标题未出现在 HTML 中（计数 0），故正文干净 |
| Google Slides | `https://docs.google.com/presentation/d/1-_IgAdkU3E48dTG5kbeWuNr8Ie3uYWA5AJhUrjXMZuo/embed?loop=true&start=true` | **高价值正文**：《Rhein Raw Material Preview - Official Version with Pricing - English》 | 已单独导出解析（`export?format=html`），得到 21 条 SKU 矩阵，见 §6 |
| Google Form | `https://docs.google.com/forms/d/e/1FAIpQLSd_he0Voqe57Z_D8hD524Oys2PsZDTrMNh17aCN76ek4uLN9w/viewform` | 询盘表单（无标题文本可抓） | 登记为待确认项，见 §9 |

> 结论：`/service` 真实正文 = `SERVICE` / `RHEIN MOLEKÜL SERVICE` / `CUSTOMER SERVICE` / `CONSULTATION` / `IDEAS` / `DIRECTORY LISTING`（+ Slides 目录清单）。

---

## 1. Home（`/`）

### 1.1 区块与正文

| # | 区块 | 原文（英文，逐字） | 中文要点 |
|---|---|---|---|
| H-01 | 顶部公告条 | `BOOK A DISCOVERY CALL WITH OUR SENIOR SUPPLEMENT EXPERT` / 按钮 `BOOK A CALL` | 预约资深补充剂专家咨询；CTA 按钮。仅首页出现（其余页 CTA 计数 0） |
| H-02 | Hero 主标题 | `RHEIN MOLEKÜL` / `DIETARY SUPPLEMENT RAW MATERIAL SUPPLY \| RHEIN MOLEKÜL – PREMIUM NATURAL BIOACTIVE PEPTIDES` | 定位：膳食补充剂原料供应 / 高端天然生物活性肽 |
| H-03 | WHY RHEIN MOLEKÜL? | `In today's dynamic health and wellness landscape, Rhein Molekül stands at the forefront of natural innovation. As a premier developer of raw materials for natural bioactive peptides, we combine cutting-edge research with sustainable practices to harness the power of nature. Our premium, naturally-derived peptides are designed to elevate nutraceuticals, functional foods, and pharmaceutical formulations, ensuring both quality and efficacy.` | 天然生物活性肽原料开发商；科研+可持续；服务保健品/功能食品/制药 |
| H-04 | WHY RHEIN MOLEKÜL?（续） | `Whether you're a researcher, product developer, or business visionary, Rhein Molekül empowers you with the advanced ingredients needed to drive innovation and promote a healthier future. Choose Rhein Molekül—where nature and science converge to redefine wellness.` | 面向研究者/产品开发者/商业决策者；口号「自然与科学交汇」 |
| H-05 | 产品标题（无正文） | `COLLAGEN PEPTIDE` | 仅标题，**无任何正文段落**；见 §9 待确认 |
| H-06 | 联系信息块 | `RHEIN (XIAMEN) MOLEKÜL BIOTECH INC` / `TELEPHONE: +86 0592-556-5505` / `WHATSAPP: +86 150-6066-6902` / `E-MAIL: Info@amogr.com` / `ADDRESS: Zone Huli District, Xiamen CN` | 公司名 + 电话 + WhatsApp + 邮箱 + 地址（缩写版） |
| H-07 | 公司能力段 | `At Rhein Molekül, we specialize in delivering superior natural ingredients through advanced biotechnology. Our streamlined operations and optimized supply chain enable us to offer high-quality products at competitive prices, ensuring maximum cost efficiency for dietary supplement and health product manufacturers.` | 生物技术交付优质天然原料；精简运营+优化供应链→性价比 |
| H-08 | Best Price Strategy | `Our "Best Price" strategy is rooted in rigorous cost analysis and process optimization, ensuring that raw material sourcing remains economical without compromising on quality.` | 「最优价格」策略：成本分析 + 工艺优化，不牺牲品质 |
| H-09 | Collagen Portfolio Excellence | `Our collagen portfolio stands as a testament to our scientific rigor. Backed by extensive research, our collagen not only enhances skin elasticity but also supports bone health—demonstrating our commitment to high-performance, effective ingredients.` | 胶原产品线：皮肤弹性 + 骨骼健康 |
| H-10 | 信任段 | `We pride ourselves on transparency, continuous innovation, and a deep understanding of market needs. Rhein Molekül is your trusted partner for advanced, natural biotechnology solutions that drive sustainable growth and success.` | 透明、持续创新、理解市场需求 |
| H-11 | 愿景 | `Our vision is to build a world-class biotech enterprise driven by innovation and excellence. By investing in cutting-edge research and development, we aim to deliver advanced solutions that enhance human health and improve quality of life.` | 愿景：世界级生物技术企业 |
| H-12 | BOVINE COLLAGEN PEPTIDE | `Bovine collagen peptide is extracted via enzymatic hydrolysis from naturally raised bovine bones. This process breaks down large collagen molecules into small peptides, improving protein absorption. It is rich in 18 essential amino acids, collagen, chondroitin, B vitamins, as well as key minerals like calcium, phosphorus, and iron.` | 牛骨酶解→小肽；18 种氨基酸、胶原、软骨素、B 族维生素、钙磷铁 |
| H-13 | COLLAGEN TRIPEPTIDE | `Collagen Tripeptides, derived from natural sources such as fish scales, fish skin, and fish bones, is a type of low. molecular-weight peptide. They constitute a vital component of the skin, containing essential amino acids like proline and hydroxyproline --crucial building blocks of collagen protein. Collagen Tripeptides hold the potential to enhance skin health and elasticity` | 鱼鳞/鱼皮/鱼骨来源低分子量肽；脯氨酸+羟脯氨酸；皮肤健康与弹性（**原文句末无句号**） |
| H-14 | SEA CUCUMBER PEPTIDE | `Oyster, commonly known as "oyster" or "sea oyster," belongs to the mollusk category and is the largest cultivated bivalve mollusk worldwide. Oysters contain abundant proteins (40% ~ 60%), glycogen (10% ~ 40%), vitamins, taurine, and trace elements. lt has earned the moniker of"Sea Milk" due to its rich nutritional content` | 标题写「海参肽」，正文却是**牡蛎**描述；牡蛎蛋白 40–60%、糖原 10–40%、牛磺酸；俗称「海之乳」；**`lt` 应为 `It`**，见 §10 |
| H-15 | SOY PEPTIDE | `Non-genetically modified soybeans are chosen as the raw material; it presents as a light yellow, uniformly fine powder. It possesses excellent water solubility, water-holding capacity, and foaming ability. t can completely dissolve under acidic or alkaline conditions within the pH range of 2 to 10 while retaining its inherent physicochemical and nutritional characteristics.` | 非转基因大豆；淡黄细粉；水溶性/持水/起泡性佳；pH 2–10 全溶；**`t can` 应为 `It can`** |
| H-16 | WHEAT OLIGOPEPTIDE | `Wheat, a collective term for plants of the genus Triticum, yields wheat oligopeptide, a protein extracted from wheat protein powder. These are small-molecule peptides obtained through enzymatic hydrolysis technology.` | 小麦（Triticum 属）蛋白粉→酶解小分子肽 |
| H-17 | PEA PEPTIDE | `Peas offer a well-rounded and balanced nutritional profile, with carbohydrates accounting for approximately 60% of their content, serving as the primary energy source. Pea protein content follows next. containing all eight essential amino acids for human health. Pea peptide is derived from peas and contains bioactive peptides` | 豌豆碳水约 60%、蛋白次之；含 8 种必需氨基酸；豌豆来源生物活性肽（**原文句末无句号，且 `follows next. containing` 句法断裂**） |
| H-18 | 底部口号 | `TO THE MARKET` / `HIGHEST QUALITY - FAIR PRICES - TOP SERVICE` | 三个卖点：最高品质 / 公道价格 / 顶级服务 |

### 1.2 图片位（Home）

| ID | 所在区块 | 建议用途 | URL |
|---|---|---|---|
| home#45 | 位于 `COLLAGEN PEPTIDE` 标题之前 | 产品图（胶原蛋白肽主图） | `https://sites.google.com/sitesv-images-rt/APXyLQee96vLr1_-81swpJz5Fxslpl6z3c0luPELDL0pkRWP6LbXlWNuvUdwWWeOgFTfP0JjoGQ9VnMWL5W_XQA04A3jVfRP9HxJXgbvt0nvDamFdwxbajGcSSUDIzAY8WI7PUqfXAX5lThOyEhNHeUhJfs-9vZZZfgMMDHWUwSd1PGUALgzZdGUM8FZReSz42UljfoUjlg3OoaJ2mrRZOg1o76l9nULiwzldcebtuYIZGA=w1280` |
| home#47 | 位于联系信息块（公司名/电话/地址）旁 | 联系方式区块配图 | `https://sites.google.com/sitesv-images-rt/APXyLQdwJWCPJ26miDUvo-VNngbvSQYJyNxXepBWwDdQNwX2RXbu7mEQ-ZySdF7hSpFXsO0p9mq9QxhM0a2M8w1OSqnlxqqSMUY6OtMTM4Onp-UP3MdcZEYHU1LNVGZcVr4NU6EgnNt0LjGmbrN9ZbrMzbGuipjnt4r1rpjST92WSPnmCPMsWDQbNT4u8V4rhiX1F0gVoReRNZPKhT9X6PcY2t-ZuRJKCe_KkksOKv5d=w1280` |
| home#67 | 位于 `BOVINE COLLAGEN PEPTIDE` 标题之前 | 产品图（牛胶原蛋白肽） | `https://sites.google.com/sitesv-images-rt/APXyLQdqYUP63UmkM8M4w1XViXiQwNU-r8I98zYZTcxrtgUAsruVwTUhGI-ss70p_zTwdCnqOB0IHW1L-LW-1aVR6rU0kc4M8fKUl4kdrPrNmAnpAl8jzh5dlInxwIP6p_M8S5Orx0m_w-Uuy7gfUoZYEfCgrtPZc_pVI_F8ingmRqn52EH5v7HL-l3Lp45kN-GJLodoe0guQVuEJozUrEo6slUmir5PE-ks4PCWJuOn800=w1280` |
| home#68 | 同上，紧随 home#67 | 产品图备选（牛胶原蛋白肽） | `https://sites.google.com/sitesv-images-rt/APXyLQfTDuibwkZpZguzZ07YPUGainfLvXg6RfNJiIwHrnFqxg4AYdWznrMZvdb3w6fUuxJOLx4lRijbWss2hJx2pJ94r_ji9RT9pvecGGKAg1J4KRzo-Vu87UTPA0zaP-w3wrCBpM93Xaon0pCcb_hh90bFbU2MwDkn6FP_nLoiFa15s3FDPzB7UkqWX21omn59nk0iqtRIPFVXPRH1jyNbbb1AlCenLuR4BkAx-As2VJM=w1280` |
| home#71 | 位于 `COLLAGEN TRIPEPTIDE` 标题之前 | 产品图（胶原三肽） | `https://sites.google.com/sitesv-images-rt/APXyLQfOPQBPUmjNedmljNNxWowuBnWEblOtMxtEVtT70neZ1HpIW5_kT17CrfOwp4nuCke5n4u7_rDheOQ_j9jszYq-b5klJLoi2UP4WKtCe1z2Gg9b4A-QYa2ncMjmXBDtse4gfMlTVJuZcApqikq82l84wSCuvA68JGieagC5LX1rGhS9Zj42ZrCqJQHEaoQJcEj16j_6nm7yYyuKaV420fzRZxZjBkI5oF-4kVtK=w1280` |
| home#74 | 位于 `SEA CUCUMBER PEPTIDE` 标题之前 | 产品图（海参肽） | `https://sites.google.com/sitesv-images-rt/APXyLQcvtNP4sHAToiTuz74W7Bgwmm8NiOaz5eADfEjNBGbe6g5zDhDyO2-HhV5KVZDX5GbgL6tnmun9xoE-KvlumPsEOOSzRz4Hf6zYfYTT_Lq71EyRnLzEGzQIiZNhqF143NSOyYWxDs7Vf9yL4xOVGjtuTc8ipCK3qcStyLJgNxQ4SJjlm4bWmeXJ3YDeD4RtNIjLwHECYmpuGDcbbctd2njyzHjwdmrlHXO4Mqolk7U=w1280` |
| home#76 | 位于 `SOY PEPTIDE` 标题之前 | 产品图（大豆肽） | `https://sites.google.com/sitesv-images-rt/APXyLQfCBfSCgDj03p-MuYiOjlBcm7NvU3_dzcKfctJfj7-olmZLxuBgxFp84olG-ytsvkf6NodwKrnJ4PafzQirOhFZBe9ScHQyWGbNsz1jvJGgPPFsj6-M1kw8qEpPiQ7m3PrPEKdJg6z9bvhcIxe1hG6xoFpk5fDncyeJOyvojwN1JIo-btcsmAGYj13ZULJRw9u9a64tFVD9dkQl0YGfIhnQorBl9xksT6We4F5V2ww=w1280` |
| home#78 | 位于 `WHEAT OLIGOPEPTIDE` 标题之前 | 产品图（小麦低聚肽） | `https://sites.google.com/sitesv-images-rt/APXyLQdYKT6WOikUOkk66qxqxZJ9rEsQTmzSSzGmq62tZJA2L88tKwRl8u0rBmOU6eeQEHBwUfqyheslYgJQYZn_iotq1JezVGq31N8Svbyb7qyyGvO7ehn6XmHEkrdQBGAhjlBX4kvVWZETPIrV4IsgSda71l80-_dpR4nxe7AAM-v_-qN6AXdVGzgyGrIIqScuFKGSwRX_JeHzvDiZMEm9zFf9RHqsq44qXuQmKwyiQxI=w1280` |
| home#80 | 位于 `PEA PEPTIDE` 标题之前 | 产品图（豌豆肽） | `https://sites.google.com/sitesv-images-rt/APXyLQfpI86I3AuOPL-KJW3sqNps-cw9kCr2q87WwZ-E08vpSf3-vgbWbacQWwH_hW6DwrDNXMt2AfrwIXeZH6Z8wm0AZ9S7Uk2e4SnTgCJYoJEx2RlCgPrNkPjWF_6ba4vtfxc2XZn_OC2GMp6BTn3l8RgacDKw85pbBYDtXLZpGsUxyC0qeiYTQ9jBRYJFu-9vAPqRQwbxt2SbR2lzT_XunjFxyba03Zi-tC3EMzEbZy0=w1280` |

> 说明：图片与标题的 DOM 顺序为「图 → 标题 → 正文」，据此归位；未下载图片，具体画面需资产组核对。

### 1.3 外链（Home）

- `https://wa.me/c/8615060666902`（WhatsApp 目录）
- `https://www.linkedin.com/company/rheinmolekul/`（公司 LinkedIn）
- `https://www.linkedin.com/in/stillschweigen/`（个人 LinkedIn，首页页脚）
- `https://de.pinterest.com/RheinMolekul/`（Pinterest）
- `https://leroma.de/en/supplier-profile/sellerId/seller1699.html`（第三方供应商档案）
- `mailto:INFO@AMOGR.COM`、`mailto:LAMBERT@AMOGR.COM`
- 站内：`/about`、`/pricing-strategy`、`/marketplace`、`/bolg`、`/service`、`/home`、`/privacy-policy`

### 1.4 待确认项（Home）

1. `COLLAGEN PEPTIDE` 只有标题没有正文——是漏写，还是本该作为「胶原系列」总标题？
2. 首页产品区块与 marketplace 的 4 个胶原产品、Slides 的 21 条 SKU 三者命名不统一（`Collagen Peptide` / `Collagen Peptides` / `Marine` / `Fish`）。
3. 首页顶部 CTA 横幅只在首页出现，是否全站统一？
4. `Info@amogr.com` 大小写混用（页脚全大写 `INFO@AMOGR.COM`），邮箱归一化待定。

---

## 2. About（`/about`）

### 2.1 区块与正文

| # | 区块 | 原文（英文，逐字） | 中文要点 |
|---|---|---|---|
| A-01 | CONTACT US / HEAD OFFICE INFORMATION | `RHEIN (XIAMEN) MOLEKÜL BIOTECH INC` / `TELEPHONE: +86 0592-556-5505` / `WHATSAPP: +86 150-6066-6902` / `E-MAIL: Info@amogr.com` / `ADDRESS: Zone Huli District, Xiamen CN` | 总部信息（与首页一致，地址为缩写版） |
| A-02 | 地图标签 | `XIAMEN CHINA` / `FRANKFURT AM MAIN` | 两张地图（厦门、法兰克福）的标题 |
| A-03 | 品牌署名 | `Rhein (Xiamen) Molekül Biotech Inc` / `CONTACT US` | 联系区块署名 + CTA |
| A-04 | 公司总述 | `RHEIN MOLEKÜL 丨YOUR TRUSTED NATURAL SUPPLIER FOR INNOVATIVE BIOTECHNOLOGY` | 主标题：值得信赖的创新生物技术天然原料供应商（竖线用全角 `丨`） |
| A-05 | 公司总述（1） | `Based in Germany, Rhein Molekül is a leading molecular biotechnology company specializing in the research and production of premium natural ingredients. We serve a wide range of industries—including dietary supplements, food and beverages, cosmetics, pharmaceuticals, pet food, and animal feed—by providing high-quality, sustainably sourced ingredients.` | 总部在德国；服务膳食补充剂/食品饮料/化妆品/制药/宠物食品/动物饲料 |
| A-06 | 公司总述（2） | `Our product portfolio focuses on global herbs and natural extracts derived from both plant and animal sources. The name Rhein Molekül reflects our commitment to harnessing nature's abundant, nourishing resources, ensuring every product is a testament to quality and efficacy.` | 产品线：全球草本与动植物来源天然提取物；品牌名释义 |
| A-07 | 公司总述（3） | `At Rhein Molekül, our professional and efficient team leverages extensive product expertise and up-to-date market insights to drive innovation. We continuously refine our processes and remain agile in response to evolving industry trends, ensuring that our solutions set the benchmark for excellence.` | 团队专业高效；持续优化流程、紧跟行业趋势 |
| A-08 | 公司总述（4） | `Choose Rhein Molekül—where advanced molecular biotechnology meets natural excellence. We are your perfect partner for high-quality, innovative natural ingredients.` | 收尾 CTA |
| A-09 | WHY CHOOSE RHEIN MOLEKÜL | `LABORATORY` / `SAMPLE DEBUGGING ROOM` / `DETECTION CHAMBER` | 三大能力展示标题：实验室 / 样品调试间 / 检测室（每项仅标题，正文靠配图） |
| A-10 | OUR CERTIFICATIONS | `More than just promises, you can trust us by certifications. Our prestigious certifications have gradually evolved into an unwavering commitment.` | 认证背书文案（具体认证名不在本页文字里，仅在徽标图上；文字清单在 `/marketplace`，见 §5.2） |
| A-11 | OUR PARTNER | （仅标题 `OUR PARTNER`） | 合作伙伴区块，**无文字名单**，只有 10 个 logo 图 |

### 2.2 图片位（About）

| ID | 所在区块 | 建议用途 | URL |
|---|---|---|---|
| about#31 | CONTACT US 联系信息（电话） | 联系图标 | `https://sites.google.com/sitesv-images-rt/APXyLQfKI0Tq2wFr0yVozfEiaVON9-3obmHiwDS8egNxpyc2Q7jxXTPQ6MtCUMHvdW01AT0msk5MIWcLJICuJEodBSG66d0uZ6QiPBqbDKJzA0F4TJhTbxJkE1h9x1REIa9-vWO4fQPjNvFFUOp552RLtCeKLtK4mmH3juzYw-z5eteH_Th79AXp8tAR5uDb-MVRGWgSWgKhpRn-KpZLkHcyr_8IgdoyOEzbuApjmOlC6hc=w1280` |
| about#32 | CONTACT US 联系信息（WhatsApp） | 联系图标 | `https://sites.google.com/sitesv-images-rt/APXyLQepOnCBQM97L9FNebZ9QeOiuXluVF8pq7CBcwpzBgadKXsjKhei9UJ3iUxV3kZeAC7qEltOu5SFRYk-MiB_TiY-4xkDXkuvhFN-h0ktCdIoCRilwLSYGM7eZw64bwKMaKJ_Kq19wYc2MBjJaNkNglAzOb-9ejy8LeK7LaDK-Jtu4PcQxOD6ZNs2GRHN81CzfAJ5OpQHjyA7PbLIbf74VpeVRYeylg32kXwqsbVOg2o=w1280` |
| about#33 | CONTACT US 联系信息（邮箱） | 联系图标 | `https://sites.google.com/sitesv-images-rt/APXyLQfF-17xK-XFdZfHdJdyt08GOr8wu2Muhslt_T0eL6bG3kvNo0hB1O9sLBn_hHvKIc4UNM7N4eqedrLp5YcAQ32uYbzFBDFTXfCiAuEZC0jJLaWh0O1sN39zAYKKrx5BaW7c4x5ETnb9dWSlqZKqWp8B8t-wzQqsIRXraXX0-WeHInAljgWsgBkYzZG4Qa2Xh3sZSGVnWaWdZoccE3gDaolmNoErpV-kJLlt3kIw_eQ=w1280` |
| about#43 | 位于 `XIAMEN CHINA` / `FRANKFURT AM MAIN` 文字之前 | 地图/联系区块配图（内容待确认） | `https://sites.google.com/sitesv-images-rt/APXyLQfwLTbxp8eGy6KMt6huz-4GNs68dYzfhmOeZSpglDSqHvED5I2JXUKjxGNbuCc_ym8Z1nhm2_52DVrV75VbTTgCySvVfL4vMQqUJkD8_wMmed7HP4MfjMptzigWQYEYEVJyKaunz2rr3XpDgj2GDnS_8uKv6gWBVAB2trQ8nPY7Q1N9PfTiuZavfkxRxlBTZoecVYhRweEykaQqjU9hUS5qFI86nV0pWkxLMlLsEX8=w1280` |
| about#46 | 位于 `Rhein (Xiamen) Molekül Biotech Inc` 署名旁 | 公司名/Logo 配图 | `https://sites.google.com/sitesv-images-rt/APXyLQc354lYXLzSlrrW2uDYpppfp9ZmWZAp_mBRuAciuiEw0PtQyPBRe6TtwH0pTzelHPRho816BQwuSG_JVLo5kr9Ot-fGKaQX0YTMFjZUF-j_uMixO9n0dAqMqiZD8EpfIdzfJSmM4agRKTkNwwqIWXygPTHiGUhb9q1bZEeTRE66Kmz3FUB07CYRB6yUsq6oa3qfyP8UkEn4Z7ToRedQRCsDlf-OjtA6zguirx_b=w1280` |
| about#63 | `LABORATORY` 区块 | 工厂/实验室实拍 | `https://sites.google.com/sitesv-images-rt/APXyLQe1cPknT_1o_4mzYHUElxdDty-YkxiOJGdGjlnwuyMfmj9Y2zuTE-DkGkJXG59Am6hbusJc76e3A6B5GXfIYECnLiyB1DzSDb-BVlbDuFNxsS8bHQ4Lyp74mbIOJvQaiLgdoX4YRD1-M8VaQSY6ISZ5IOO1VBt7G6DtwQTJCJZ29GVymT8O6VAJrUWXHhToklP_XENaWCv_gnbPojdsBh3MgqFlGS6Ty_I4x7Dtc8Y=w1280` |
| about#65 | `SAMPLE DEBUGGING ROOM` 区块 | 样品调试间实拍 | `https://sites.google.com/sitesv-images-rt/APXyLQf1AplRoDnLg1hp3k9GiBP-1RHV2Ykymjy7vKjSKjyd7y21xNb-tYGkxIczrhUZ8HfTJ__iTMav0_kKlWDvSLvMtlC1NcIFGMkmcX3_Jsp2MrHwKCAYpxNyB_mddWssg1zDHaih_dPrxsx4OTe9nHopI3cZZb9RQiuJLq0nAKIAkzt1t-CW1sVGHgDAVCMOIYxkwqnn9dgJYQOgBlvrUxlnrBYnpyLdv0tnbctMBkU=w1280` |
| about#67 | `DETECTION CHAMBER` 区块 | 检测室实拍 | `https://sites.google.com/sitesv-images-rt/APXyLQdBlHV3PJKPuwwEY7ArwLFa7KcBNketJJWPal0CiqEpP62afRDKEhCt-e7DfgYW0wSjkQPVu1uiF937kBRXv1pcMVU-IZ8jYWo1fQeIlSoAJTsWa2P1tS115QpPcVTa5cWaY55vHAJzUCH5qEy53QDiopepUniEH3NRI7JDPnZxz8YPIpxkbNNp1Z8iw1_I3SWVUpK4eSFVYI8ZlE1pwr11yR5Gh_R5C1T-EOw5TP0=w1280` |
| about#70 | OUR CERTIFICATIONS 徽标 1 | 认证徽标 | `https://sites.google.com/sitesv-images-rt/APXyLQeINqnmuLWWLRngnMuKJsgvLiTD7QQvksT3B31E8678Bq5bxTlBzPzXVQ0WorN8uhwetEvbjDo0CnDQvUeg1e-6noCkzDwCfDUKL0D9sb04DDlTzRYb3HsYR9khkydZVubQd5g_xid5r0GkyxGuDcGURNo2mbqNbwdNCBRu91XkzJSlt5noI6gX-O6R4CWD4NBOVTPFm9Ag6-GoIa1O9Khn0yILO7RL0Rqz48gDtc0=w1280` |
| about#71 | OUR CERTIFICATIONS 徽标 2 | 认证徽标 | `https://sites.google.com/sitesv-images-rt/APXyLQcgILNS8Pkkg_NXvuP8Opo1XpB0V3am5A94BHTDK4Q8F242jRIwKn9Fm6pntQ2NI6MtWrWdCJqi8oDZczsp-tWtWDKmU20uGYJ-PWEguiHDIjWEt9tARa-lXH_QDbdsh-C3h5skvfqQlYxGX-JMYA4qjpKammhltFWYIJywzLrvOT6ec5rg3BOPNg06lEI76znu_aoFxj6dizY2tHwOXnDpWRZZcoesjn5cSux4=w1280` |
| about#72 | OUR CERTIFICATIONS 徽标 3 | 认证徽标 | `https://sites.google.com/sitesv-images-rt/APXyLQfR1EPx8u-6LpdA9G6cdeKAozp5BeenCRDNhad-AI1qKo1AWVvpldHq1BE4uJlki_s4tkwUR64D40m6fdBp16iJJNqKUzVJlzoEqIskiXIAsHUylR6tt3kS5TkDUVDE0mAh4pF6Tlblzb5_MA-Gm6AsuVfBSGDb-WF6hoOovYu5g_yvLaY6JDR2Wm47h80h1dZfFzPjtRSoJqy3pjG0Op03Z3235YUJW441J-TwZok=w1280` |
| about#73 | OUR CERTIFICATIONS 徽标 4 | 认证徽标 | `https://sites.google.com/sitesv-images-rt/APXyLQfJwKBOkv6mlawj-Sya2Ml9ypyV1sONWcx-WKZC6a-pQIOVF3W0YjSZeKcp_IhQIctGyEn8CEi1X16uGr7wwEP-Ul_e50gTMJdbChng_gN87sJFsFO6dZO9zMwEO4cVvkp0AAcFPUPd20g7Yyc4lTiZ4pEXKSM23RJCVHUZ9JqLrc--kJ2vomgP25ISu9aVh1vOW14TbhUzpP_Ey-8Efb6KbCuWOzeS_VolmawK=w1280` |
| about#74 | OUR CERTIFICATIONS 徽标 5 | 认证徽标 | `https://sites.google.com/sitesv-images-rt/APXyLQda5Qyq2AWUZo7b_SgRG1idLimWhykVPcpJ9uInNq1oDvEthtpTdkAA9Aqv92fmFJDsYRM1lsVah65nyradVPk7Y3TCqrFHpqxBOl-D8DNTfwbQKHZzyytKRzbnWGfNY84Xz3bMifVTXumKsETbI50rgs8yPq-HgXlkZmbipuYPY2vbaC5FC4-jhHWqP6SFssDF0pgFquJxelR4S9U9nb-4jjvuHJHRvUVzQb0J=w1280` |
| about#75 | OUR CERTIFICATIONS 徽标 6 | 认证徽标 | `https://sites.google.com/sitesv-images-rt/APXyLQe_As01La9eK7E-PRSr0APoDU1IjOMMHszgifRWJo4imEL4SV7GsDRCSHinUrpWRjneWKJj0Pl63Le2JMfUZzeMVJvw6m5kD5C0pjuEZtqPH0LfxWQY4rs4tlJMa31899xzlk032GH7KySWADM5NzwYjPhNACQ0AUbP-er1Jd6BraoFU7ehk2bpxf4RKITxc8E7TYE2sLoxIoyxerpKdWt1IhMZgX5rcITVXiv69WY=w1280` |
| about#78 | OUR PARTNER logo 1 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQdq4OPwDVsUwecLN1PrWSFPKXio1SRsXr9crkWCJo5e-Vt9hJcwyWM9ivfl1GJ-dLcAQNq90G3qBRRC9592swvYveqpUH00LKErDHJC42XZEDvs7O2LRAbL2ISiwOUNiQ1213QXx4vQzJRgr_3BUYA2yMRAlaEbFnGfHenWZbjVxRSKk1EUNMAh3v95ggKHzt7M4aNQeC3WhCFq3zwUBm7PCa0i_mg9MnsS74nx=w1280` |
| about#79 | OUR PARTNER logo 2 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQdgNls35tGGt2wmVV9OgJH5z4ZGjUC8S6BGmDD-2N0ixfgBtAzA2yo1crFeozsPli5S6nvGmSYmVW0Zq2oHnXJqb7Zh1qknH_Lumb1gKdrxC7haFRsAWVaSr1rsNZtVfdX5lrXV9pTgmBnlO0I_OiblkqCkMMLFJaHbZu26rI6snE7Z-I6Ey_AkHo39cY1dkBt-33z_dgAF4oCx-sU3BhOSXyAQznaQyh_ziXjwWik=w1280` |
| about#80 | OUR PARTNER logo 3 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQecXrhGsIQmTktw8eYYCK1jILYlp6U1WIRaSt8oLdFTYFW6jlwDWfSOKRBBvU5A5uP3IlS5Pkr4nKIJXZeDnpOayky-AxjEswgJr-V1VF4DYXNdnCyogP0j87tZ1YnfSues1S7ZP9EMXE7ARiC0GH_GhKb5y7yHJpUI1Rf-BAxdXYKMut84CJaBkU03qv1D3GFBzFhMjiTMP-9sG5ZTTYp7nOweCNf6fldP0cy_=w1280` |
| about#81 | OUR PARTNER logo 4 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQeV-3jzAaJHSlTVc7Hpe5iPIxRoAGfHVnws2vwjIUZj3gipnNurNenVu29PEN2Uh2NoaB9svg1Nlc8hZ3jioAqso2GHWI6whckj_sfMdx-mQzBh2FrF4aIbNgK74D_s31tdZjt0NdHO1aabb9_N7laMWeN643TyKJ3_pBFzWWk76jmE0JVq8smnOncvfUcXtUBqpGyCdZncph0dyG7RZuyoarARGjRi5KzYDDSjaBk=w1280` |
| about#82 | OUR PARTNER logo 5 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQfrMKbfy2y_pmu0YgV6_KFR4siPozvZ9Z3uqNu7pytWIOBlA7EpiIeA_I6zL_7CMP3gX39Ynlc88n0SwlkR937WHgb8gEwG8ivghiTVltDIjbKU9KLv8EmSof_JbGTL_JBapzUCBKgs67toz779aD2txcSlaL9aFZ2oIPkHKpzOLfwT3-EdOhRoGGfknSDm56TrvkGNTigsl2hlgwE8t2py2iXBdCkQf2AmUaQ4=w1280` |
| about#83 | OUR PARTNER logo 6 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQdZYjkrKe5NLL8lRkJDD-gTd9sV-NEOeakZam95yIR5N6ttVRETh5fLEQ_socD6-z413eTy3DqKgYkJMZ6G8dzdUNQp3qjvlhR0B7rgTR4wiAjinXErzMeGIUSRuw4GNZOVeUHtXo6eCMO4MA_oFMpJVu5f6-onsy0IRMPbtffb0wa8Md8ZjVwxgrXcYG9RAgKc7_S8v6dJb5hU2F_Un49Wwr4fsA6HMKu576gv9Ak=w1280` |
| about#84 | OUR PARTNER logo 7 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQexF1WNjjwSfin1CrTZ-6v-AxEBSSqskH2HZr36UMjmYv-AtETkzP1Xned9RykyyWXEVtMX6W1CGiNMnLfuvfNw0vdcq4nqSue1XHnmSI7D-GAU9Ck0rE1il3l3l87h7YqMons0822LQ2fMecomFbYAgb4A3JUU5TG8GqhZ3Lny2xrONNgYoepMub-NJohhWw3hXb_qLZ_zz0I7-81xs1KzitVKY574h23jlU3I=w1280` |
| about#85 | OUR PARTNER logo 8 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQdMFztWgzSeSxlcbnaER1jo_qnYGBe_Cv8F-4KVAm2RLFtaQGmnyxaQ50voKgZrYP0ugJ5A_Avq3VbE8kvOVv1S2ImbRsr8QlrhOwwYWGwNdiy88fCOLIu2yzy9d03sIxgxHWmO8KAgV3wTNdhq7TMSt3XWdy7gYcf8EaeTDiEf9gIeUrd9yL5eOqdRrc0JVStofPO1PFEJh_fjsykF2q8j3klNKpxCoIn_PX4uh8o=w1280` |
| about#86 | OUR PARTNER logo 9 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQeJqJMDOLbMJ7HiAVjrLKs8nQiHKtIxzsn01jRuJ6qMZAYxzH5bL1Sp9UPCSuEcVSOr7SaIeFhvWBkkqlns-NiqjaHzXpVOOJsHZ-jo3qyES5sZ-ecHOQtyW2WfQ1UHp1O6SwKALiAXlhTvIwKt5HdGqnat89itOTYMc51Wi6JhPdfGWHoPHykEbTkJeT9gnXHaSgACKiebiamqjXMHcta8jk6eki30526x7Ob2yrI=w1280` |
| about#87 | OUR PARTNER logo 10 | 伙伴 logo | `https://sites.google.com/sitesv-images-rt/APXyLQeBjuxPpWwjTjFLqzwhRX1jYOaYAz5HIVH23E1MSxlH9pm04xzJncffsa3cHJbFHMNt6vwf8YNlL9vjrSAiilXwJEeZB6Z3S7g3WBOcJ_iYshiH5awmp5b7OcEr9F8_-cAK5pLbEBrGKx1MLTMns1B4HCjl8yd6N7DpA7fxApvRWDvd67YPn6GzfVRURJiPS4b6bkLTM4_7sKodjIlBuEwslbvc5TLk_-BAxuzdAQY=w1280` |

### 2.3 地图信息（About 页内嵌 Google Maps iframe）

| 地点 | iframe 查询参数 | 坐标 | 备注 |
|---|---|---|---|
| 厦门（中国） | `ll=24.51712,118.130885`，`q=24.516987,118.130992+(无标题的位置)` | 24.516987, 118.130992 | 地址文本为「无标题的位置」，**未给出可读街道地址** |
| 法兰克福（德国） | `ll=50.093676,8.607032`，`q=Alte+Falterstraße+24,+65933+Frankfurt+am+Main` | 50.093676, 8.607032 | 完整街道地址：Alte Falterstraße 24, 65933 Frankfurt am Main |

### 2.4 外链（About）

同 Home 的 6 条外部链接（WhatsApp / LinkedIn 公司 / Pinterest / leroma / 两个 mailto）+ 站内导航 7 条。

### 2.5 待确认项（About）

1. 「Based in Germany」与页脚/法务主体「Xiamen（中国）」并存——德国是品牌/商务办公室还是法定主体？Slides 中另有一套「莱茵（厦门）分子生物科技有限公司」名称与完整地址（见 §6.1），三者需统一。
2. 认证：本页只有 6 个徽标图，`/marketplace` 正文却列了 8 项认证（含 FDA、SGS），数量不一致。
3. 伙伴：10 个 logo 无 alt、无名称、无链接，无法自动识别品牌。
4. 地图：厦门地图点位标注为「无标题的位置」，迁移需补真实地址。

---

## 3. Service（`/service`）

### 3.1 区块与正文（已剔除日历/嵌入框架噪声）

| # | 区块 | 原文（英文，逐字） | 中文要点 |
|---|---|---|---|
| S-01 | 页面标题 | `SERVICE` / `RHEIN MOLEKÜL SERVICE` | 服务页主标题 |
| S-02 | CUSTOMER SERVICE | `We are fast - in processing, consulting, and of course, when it comes to your delivery. Our service team works with enthusiasm and is more than willing to take the time you need. Choose us for planning security.` | 客服承诺：处理/咨询/交付都够快；团队热情、愿意投入时间；「规划安全感」 |
| S-03 | CONSULTATION | `Are you looking for specific raw materials?` / `No more guessing, give us a call.` | 咨询：找特定原料请直接电话联系 |
| S-04 | IDEAS | `Are you striving for innovation and growth? We provide you with our knowledge pool, share market information, showcase alternative qualities and products, and confidently contribute to helping you achieve your goals.` / `No more guessing, give us a call.` | 创新与增长支持：知识库、市场信息、替代品质与产品方案（**同一句 CTA 与 S-03 完全重复**） |
| S-05 | DIRECTORY LISTING | `Rhein Raw Material Preview - Official Version with Pricing - English` | 目录清单标题 → 实际内容是 Google Slides 嵌入（21 条 SKU，见 §6） |

### 3.2 图片位（Service）

本页**无业务配图**，仅全站共用页头/页脚图标（见 §7）。三个嵌入块：

| 嵌入 | 用途 | 链接 |
|---|---|---|
| Google Slides（原料目录+价格） | 迁移核心：21 条 SKU 矩阵 | `https://docs.google.com/presentation/d/1-_IgAdkU3E48dTG5kbeWuNr8Ie3uYWA5AJhUrjXMZuo/present` |
| Google Calendar | 模板噪声，**丢弃** | `https://www.google.com/calendar/embed?...src=zh-cn.german%23holiday@group.v.calendar.google.com` |
| Google Form | 询盘表单 | `https://docs.google.com/forms/d/e/1FAIpQLSd_he0Voqe57Z_D8hD524Oys2PsZDTrMNh17aCN76ek4uLN9w/viewform` |

### 3.3 外链（Service）

- Slides 正式版：`https://docs.google.com/presentation/d/1-_IgAdkU3E48dTG5kbeWuNr8Ie3uYWA5AJhUrjXMZuo/present`
- 询盘表单（viewform，见上）
- 全站导航 7 条 + 6 条社交/联系链接

### 3.4 待确认项（Service）

1. Google Calendar 为何存在（德国公共假日）——迁移时是否保留「节假日公告」功能？
2. 询盘表单无标题、无法抓取字段；需人工打开确认字段（推测：姓名/公司/邮箱/需求原料）。
3. Slides 中 `Price (Unit: $/kg)` 一列**全部为空**，正式报价未公开。

---

## 4. Pricing Strategy（`/pricing-strategy`）

### 4.1 区块与正文

| # | 区块 | 原文（英文，逐字） | 中文要点 |
|---|---|---|---|
| P-01 | 标题 | `PRICING STRATEGY` | 定价策略 |
| P-02 | 总述（1） | `At Rhein Molekül, we are committed to delivering premium products at highly competitive prices. Our streamlined organizational structure enables us to offer raw materials at exceptionally fair rates, enhancing your market presence and competitiveness.` | 高端产品+极具竞争力价格；精简组织→极优价格 |
| P-03 | 总述（2） | `Recognizing that raw materials often represent a substantial portion of production costs in dietary supplements and health-related products, we invite you to take advantage of our Rhein Molekül Best Price concept. This strategic approach is designed to bolster your competitiveness and contribute to your success in the marketplace.` | 原料占生产成本大头 →「Best Price」概念 |
| P-04 | DIRECT FACTORY SOURCING | `We source directly from the best producers worldwide, who offer the best price-performance ratio by far. This is one of the important foundations of our Rhein Molekül Best Price concept.` | 全球直采最优性价比生产商 |
| P-05 | IN-HOUSE WAREHOUSE | `We have control over our costs and have optimized all supply chain-related expenses, allowing us to pass on the cost savings to you.` | 自有仓储；供应链费用优化并让利 |
| P-06 | FULLY AUTOMATED PROCESSES | `Our fully automated ERP system guarantees us streamlined structures, and we pass this advantage on to you.` | 全自动 ERP → 精简结构让利 |
| P-07 | CONSIGNMENT STOCK | `Inform us of your annual requirements, and we will strive to obtain the best possible conditions for your raw materials and store the goods for you in our warehouse. You only pay for the quantity you retrieve. Save on better purchase prices and relieve your inventory costs.` | 寄售库存：报年度需求→备货入库→按提取量付款 |
| P-08 | TARGET PRICE CONCEPT | `Share with us your target price for desired raw materials. We will promptly search for and negotiate the best possible conditions with our producers to achieve your target price.` | 目标价概念：客户给目标价→反向寻源议价 |
| P-09 | PHILOSOPHY（1） | `Our goal is to be the provider in the raw material market that offers high-quality, controlled goods, with fair and accurate pricing, and works with all our innovative power for our customers.` | 目标：高品质可控货+公平准确价格 |
| P-10 | PHILOSOPHY（2） | `In doing so, we ensure the Rhein Molekül quality that is so important to us. Because we want to promote fair and healthy end products and guarantee their safety.` | 保证品质，推动公平健康的终端产品 |
| P-11 | PHILOSOPHY（3） | `Our price-performance ratio is right. Because we are streamlined and can adapt dynamically.` | 性价比正确，因精简且可动态调整 |

### 4.2 图片位（Pricing Strategy）

| ID | 所在区块 | 建议用途 | URL |
|---|---|---|---|
| pricing#36 | `DIRECT FACTORY SOURCING` 标题之前 | 工厂直采配图 | `https://sites.google.com/sitesv-images-rt/APXyLQfY1Pwztp6rRJ_oQ5qjVfDpnahtV-1xXFQnjnAdwBMVw2q0OS2FA11JzyvG3V51HE81zhXlFqtCIwcrE-WqxOM8H10wkRoIOTLYm7IGC8jYHofesbgYxjtWPCBEza9J6l9RL5euBpeu1ofXH_9vECsW9-Z0O8ZvdtudT3WHbJY6jFXhX2dRPy-Ii8csdxJXUhp28tDexE9sb9eixagJT31pGDWwze4VvmmLcgmWdAw=w1280` |
| pricing#41 | `IN-HOUSE WAREHOUSE` 标题之前 | 仓储实拍 | `https://sites.google.com/sitesv-images-rt/APXyLQckekWD6OM13PtY7xpiFgf9bGlOVhXhqYR3xXv9z4eTgR_fLnhi3REPIKFEKSV5K5XZqoEKAsAgVbZiZueWrTM6GvaLe5rMoRpMNN2u798VNYoFNc_O5w4aosqanlUbm5E_1jPRF_bAY5LCF5OK_-Hd0Tg4G5gdkK1tPM1UiUVonB0qT3AqVgvFs50UvIsoGRXwIVn_aJPoI37GljxTmcdsvN-S7aaGAPLthFHU=w1280` |
| pricing#44 | `FULLY AUTOMATED PROCESSES` 标题之前 | 自动化/ERP 配图 | `https://sites.google.com/sitesv-images-rt/APXyLQdFMMSQ_inmtPZBeWoPl_fBY0mSjw9cuO_LJ6sahxBQKbAtnex71dL3IDSXlGOT08cz_j30P70zprPAz6TPRlFavoNtZ_yFZVwz_iHF5pDyLIvCrkFpYkovh2UuCrWG5WDVEJCxSPabvWisRFkCYWUuLNHCoYjZhwvG-N1oHZzK64loKvy1qy2A3ybLLkjRqOTiQVPgCb_OpLADcvPVgeGV9kIX7jh5ghgH1J1o=w1280` |
| pricing#47 | `CONSIGNMENT STOCK` 标题之前 | 寄售库存配图 | `https://sites.google.com/sitesv-images-rt/APXyLQfzdCyklO67NI2xiYyJBkh_UUZQ7KUCCCnw8jaqvOv_5xNoOVohkqk9K9oXtMR5MhCL1cFbyIWICBrHhRumzgHRB2i7XxCoF-b3oOukZbCWHd09E1HUnaUgRjf9Lvvy62ORSKGlJz_lQYe1yKcPn6i7if2VKuQfc8LeXg1Owd0ldQ-HwtgAb04Sdk78MaLkE8Zj4pweY_7X7WjhueNDvl06P44qji0Z_Bd3CpSwJNA=w1280` |
| pricing#49 | `TARGET PRICE CONCEPT` 标题之前 | 目标价/议价配图 | `https://sites.google.com/sitesv-images-rt/APXyLQfSF1o2r2yfs6Qbrut3GIWk4ZtjA5Lky4gxGlVbQ5l7p8yDWtOUq9HsF84SWK4FYqC8Go1zdfo1h-8Nzh9m_WloqgWZzHMtzXeU2D14meyOog_RyWpKN6J4Z1mzI1lY19J1QsL4Ci69r8t-PNfaTSbTGMA970o5RJJojPSfxG04Wf_IeBu7PqGFc3N_U6nLeChOjUn0EaVPHn3W0H8uVMDkl825v3FUKgrrmvY=w1280` |
| pricing#52 | `PHILOSOPHY` 标题之前 | 理念区块配图 | `https://sites.google.com/sitesv-images-rt/APXyLQeWlixzGAThMB4eT_StdhpbTSm4J4zicbQZaCrnAlvio3Osc3cUN_ot_QwMrTpbwyo2yKE4x-QhWbH4vz9NUs7AJMTziXDzBYP0wdHnAJ9bCq2CtSzd7ao4yVqY_urix2xpjmItmLsRSnslvcvDnhilHSKZvgUHbc7W2f5c0KSpNq4Tu8tR5NzenspiVWifqes7BEswh6zDl0nExw8ZDGR1BTk5Kb7hMF9AWob0ic8=w1280` |

### 4.3 外链（Pricing Strategy）

仅全站导航 7 条 + 6 条社交/联系链接；**无价格表链接**（价格在 Slides 里，且为空）。

### 4.4 待确认项（Pricing Strategy）

1. 本页没有任何具体价格数字；真实报价是否只在 Slides（该列空白）或线下？
2. `CONSIGNMENT STOCK` / `TARGET PRICE CONCEPT` 是销售政策而非产品，迁移时归「服务」还是「定价」？
3. 「Best Price」是商标式概念词，需确认是否受保护/可否沿用。

---

## 5. Marketplace（`/marketplace`）

### 5.1 区块与正文

| # | 区块 | 原文（英文，逐字） | 中文要点 |
|---|---|---|---|
| M-01 | 标题 | `MARKETPLACE` / `MARKETPLACE FUNCTIONS` | 市场页 |
| M-02 | 市场介绍 | `DISCOVER HIGH-QUALITY RAW MATERIALS IN THE B2B AMOGR MARKETPLACE` / `In our Rhein Molekül Marketplace you will find a wide range of high quality raw materials. If you are looking for special raw materials or new qualities, you can also request these conveniently. We will search for the desired raw material for you and contact you immediately.` | B2B AMOGR 市场；可代客户寻源并即时联系 |
| M-03 | SEARCH AND EXPLORE RAW MATERIALS | `You are looking for a specific raw material or want to browse product groups` | 功能一：检索/浏览原料与产品组 |
| M-04 | REQUEST NEW RAW MATERIALS | `You are looking for special raw materials or new qualities, you can also request them conveniently, we will look for the desired raw material for you and contact you immediately` | 功能二：提交新原料需求 |
| M-05 | RAW MATERIAL PREVIEW | `Rhein Raw Material Preview - Official Version with Pricing - English` | 目录 Slides（同 `/service`，21 条 SKU） |
| M-06 | 认证清单 | 见 §5.2 | 8 项认证（文字版，**仅本页有**） |
| M-07 | 产品小标题 | `MARINE COLLAGEN PEPTIDE` / `FISH COLLAGEN PEPTIDE` / `BOVINE COLLAGEN PEPTIDE` / `COLLAGEN TRIPEPTIDE` | 4 个胶原产品（只有标题+图，无正文） |
| M-08 | PRIVATE LABEL | `OPTIMIZE YOUR COSTS AND INNOVATE SWIFTLY WITH DIETARY SUPPLEMENTS UNDER YOUR OWN BRAND` / `Private labeling involves selecting existing product formulations developed by manufacturers and branding them with your own label. While the product itself isn't unique to your brand—since the same formulation may be offered to multiple companies, each marketing it under their own label—this model offers numerous advantages. Notably, startups, small businesses, retailers, and online sellers can benefit significantly from this approach.` | 白标贴牌：选现成配方+自有品牌；适合初创/小企业/零售商/网店 |
| M-09 | KEY BENEFITS · ADAPTED TO MARKET TRENDS | `Private labeling allows businesses to stay current with market trends by quickly adapting to changing consumer preferences. This flexibility enables companies to introduce new products or variations that align with the latest demands, giving them a competitive edge.` | 优势：紧跟市场趋势、快速上新品 |
| M-10 | KEY BENEFITS · IDEAL FOR STARTUP COMPANIES | `Start-up companies can benefit from private labeling as it provides a cost-effective way to enter the market. By leveraging existing products and branding, start-ups can focus on building their brand presence and customer base without the complexities and high costs of product development.` | 优势：低成本入市，聚焦品牌建设 |
| M-11 | KEY BENEFITS · READY TO ORDER | `Private label products are pre-manufactured and ready for sale, eliminating the need for businesses to invest time and resources in product development. This allows companies to streamline their operations, reduce time-to-market, and concentrate on marketing and sales efforts.` | 优势：现货可售，缩短上市时间 |
| M-12 | KEY BENEFITS · LOWER ORDER QUANTITY | `Private label products often come with lower minimum order quantities (MOQs) compared to creating custom products from scratch. This is particularly advantageous for smaller businesses or startups with limited budgets, as it reduces the financial risk associated with holding large inventories.` | 优势：MOQ 更低，降低库存资金风险 |
| M-13 | KEY BENEFITS · FAST DELIVERY | `Private label products are usually readily available, leading to faster turnaround times. This is especially beneficial when responding to sudden increases in demand or when trying to quickly establish a product line. Fast delivery can contribute to improved customer satisfaction and loyalty.` | 优势：交付快，应对需求突增 |
| M-14 | 剂型 | `Collagen Peptides Meet Versatile Formats` / `In powder form, collagen peptides enable a wide range of gut-health solutions, seamlessly applied across functional beverages and dietary supplement formulations.` | 标题：胶原肽的多元剂型；粉末形态→肠道健康方案，可用于功能饮料与补充剂 |
| M-15 | 剂型 · 起泡片 | `Formulate it into effervescent tablets:` / `rapid reaction with pleasant tasting.` | 起泡片：速溶、口感好 |
| M-16 | 剂型 · 条袋 | `Pack it into sachets or stick packs:` / `easy to carry & store.` | 条袋/小袋：便携易存 |
| M-17 | 剂型 · 安瓶 | `Bottle it up in ampules:` / `like an espresso, your instant energy injection.` | 安瓶：如浓缩咖啡般的即时能量 |
| M-18 | 剂型 · 软胶囊 | `Encapsulate it in soft gels:` / `easily digested & fast acting.` | 软胶囊：易消化、起效快 |
| M-19 | 剂型 · 硬胶囊 | `Fill it in capsules:` / `so convenient to take in the old-fashioned way.` | 硬胶囊：传统便捷 |

### 5.2 认证清单（原文，逐字，来自 `/marketplace`）

`Our certifications encompass the following globally recognized standards and approvals:`
1. `U.S. Food and Drug Administration (FDA)`
2. `Halal Certification`
3. `ISO 22000:2005 – Food Safety Management System`
4. `ISO 9001:2008 – Quality Management System`
5. `ISO 14001 – Environmental Management System`
6. `OHSAS 18001 – Occupational Health and Safety Management System`
7. `HACCP – Hazard Analysis and Critical Control Points`
8. `SGS (Swiss General Society of Surveillance) – Product and System Certification`

`These accreditations underscore our unwavering commitment to safety, quality, and environmental stewardship across every stage of our operations.`

### 5.3 图片位（Marketplace）

| ID | 所在区块 | 建议用途 | URL |
|---|---|---|---|
| marketplace#35 | `MARKETPLACE FUNCTIONS` 介绍段之后 | 市场区块配图 | `https://sites.google.com/sitesv-images-rt/APXyLQd8Gto33OJun6zjlqhCNF0lmVUIZ9keRVD6RdqS4iQ7c-VyZZFLdohI4dbtMAWAbEUey0Xs21Kk8oxZRmkXETXF6MLi9VBRP4S44dnuLJKCqnmNlgT2QRFRjd4IeItZQ7Br8fQZg8apZCIj5HDRzc5S7N2_0Ye-EvoFelT5yq3nIKt7g1pYlzVV-YLeTMEVZpM2CbrAjmSdnO6DKsn-6twkC6Cc8REQQKA7r4Ts=w1280` |
| marketplace#38 | `SEARCH AND EXPLORE` 与 `REQUEST NEW RAW MATERIALS` 之间 | 功能配图 | `https://sites.google.com/sitesv-images-rt/APXyLQeNAmFRW85RbOmgsuWybsp0_JaAtQqEtmxUBIDSn0GBueo-xs6gk0jAfDqmcfDWcUs5EsyuanHa3AqPZUS6yFi3G0YFxZxRQJ53504SbLAytJxW-J5Ezhl7Kaiuo81p_2M2daPB9oTwlDhK2gG7sqnWYw4z_cs8rhSYZhY7qZeETk-jbPXOJKdNTFTZlRrRv0UDrFbquF2i2KbPugaXYji_VJkX_4wV0G0VPG4bOGs=w1280` |
| marketplace#53 | `MARINE COLLAGEN PEPTIDE` 标题之前 | 产品图（海洋胶原蛋白肽） | `https://sites.google.com/sitesv-images-rt/APXyLQer9ARip78Fn5Rbq70XDk_VN51KgFx8OBWajBhukZEjCO_4WtHHiB92kSy1nWnUGgQsmq13HsllfUhhhu1zNMOf5j5HP9SCaqm7PoJhpagW1pwT-j1jHczspXDWVr5fBh4GBfCjF4pLvFXQg57BdOofmOPuXBMoAic2WFb-Ju73GgOmU83doUxGMSqHFY6RviK6F93w0p0o0Ybg4dJ1-k_wjD4l26CoL-SeEqRXgoI=w1280` |
| marketplace#55 | `FISH COLLAGEN PEPTIDE` 标题之前 | 产品图（鱼胶原蛋白肽） | `https://sites.google.com/sitesv-images-rt/APXyLQexhkwahH0xsOOa-iyHRfLMFq1g_QtgQce8fxsfMJRoos8aQ19qMxaucv54ufN0sgEp27DmBMf3QuCQKiwfTSPWwBWd7mMt05bE6_vh8iKgo6dycIR4aBCZ4ZCrTTY7juzemih4f4P83zO-dT_Zvujs27wUfdT4QKbSxpJdgYgMBdwrS41IRYvjGe78msmplmv5yGB7s9G8QE-kZSudSfSbjEK4SXsVwvTI09Bmjnk=w1280` |
| marketplace#57 | `BOVINE COLLAGEN PEPTIDE` 标题之前 | 产品图（牛胶原蛋白肽） | `https://sites.google.com/sitesv-images-rt/APXyLQfZAAYzsspLjDv4EMG-r4_VxPlFQQ5DTpweLnE8JSbb3qV2YgbNSL_vTCCEED7X9UsER7WBYABjyzxkVpVKrin1SdrEym3SnrpzEZZmKQ1NRlPtQwUXC0oz5CEjYcNv7Ntckiq9R7hW3lvwUadJHwN34bfvFDZKEnzLhe8GrRDdOn2ForZD0x8mhR3c-hQ1MfYNbm8WhT-z4ncHEUO8K_gHQ8oXFofFzSmoKeMEEl0=w1280` |
| marketplace#59 | `COLLAGEN TRIPEPTIDE` 标题之前 | 产品图（胶原三肽） | `https://sites.google.com/sitesv-images-rt/APXyLQcHZeVeLS9vdZV7Fc14Zseqnp7A6zVNJewDS4r8C2WeAqdipm4UvFKBtHwvgq4UK6-Uts8V8gA7kJYSzwR5-WqpPIQ6M2LvZo34wli3mR0G9m6SM5C_bqp0n6-Ij8qG34AFhiB0Yt9r8Q2lXldwXi8No2SrpGN2WKFxCHzKuZZzOH0UmuP8bj7EldlpgvvA09U93T5n291IrBLzSk49Y7SL9lmHxGLcEO3jeAX8roc=w1280` |
| marketplace#62 | `PRIVATE LABEL` 标题之前 | 白标业务配图 | `https://sites.google.com/sitesv-images-rt/APXyLQdTcFuIvNexBFxzmInlLNq89vfa4I9vWOWlqlczz9iu0JMV7csKJmeQnGm7SqWN6egZ08qbh5wThr1FQIz-SbhBOjCCT4I45PAdT1ACA79AGU6ycvwxulHkF88mbdoGMGd1n_-NFprrbJ_pdtT2ml5WAnSE1za_Z3lIJ-e5QwkwduARwryGE6gFWX69IEhca38svsTy45RgYHySOMXCA666SW-ASAo_vnUbRe1N=w1280` |
| marketplace#67 | `READY TO ORDER` / `LOWER ORDER QUANTITY` 之间 | 优势图标 | `https://sites.google.com/sitesv-images-rt/APXyLQfKjpu0hLrOw3WvGuyv1TGI21ujWLdR4uQRRO0Yk5ZNMyK87tM_u90yEyJtQHon2_DZypsemQNekAFEHgvWYk7lCdpny8QyHq_up0YBUUJJwwi3y8Y6FlEmjBARofbJE63prsiuTd0rHDYeYz2H2lfUFCcFYrnDfJT9a1-Jkzc3eMrOEXDSWfDWKiURTIfq6S9Ne5AVi6Vpc6eBDD5cvmgrzVE9AwfsF63xG2Vq-60=w1280` |
| marketplace#70 | `FAST DELIVERY` 之后 / 剂型区块之前 | 剂型配图 | `https://sites.google.com/sitesv-images-rt/APXyLQfJ-_11nkE4GeLyyr5N29yG5YwVEnDzuz-bbVoGToRsi68t31kt_TjLgwsA6-jYIDxVIg9ZWdQnQRs5l5cnGCjOvHLNXD8hPheUk_LKvbLDxoWu22LWzurgn-Bi5djVOFmDwfcP57v-qAqVG6wqNwG979kVhlFCwFrI0VYTMh1IA40IfKUzcxIAdCZ1Mo_PLwvg9wdd8Ve9CclnSI9aFXyUjl6wQw6B0hDpw7tQ=w1280` |

### 5.4 外链（Marketplace）

- Slides 正式版：`https://docs.google.com/presentation/d/1-_IgAdkU3E48dTG5kbeWuNr8Ie3uYWA5AJhUrjXMZuo/present`
- 全站导航 7 条 + 6 条社交/联系链接

### 5.5 待确认项（Marketplace）

1. `B2B AMOGR MARKETPLACE` ——AMOGR 与 Rhein Molekül 的关系（同集团？子品牌？）需说明。
2. `Marine` 与 `Fish` 两个胶原是否为同一 SKU 的不同叫法（Slides 里只有 `Fish Collagen Peptides`）。
3. 认证清单在本页有文字、在 `/about` 只有图，且数量 8 vs 6 不一致。
4. 白标 5 条优势是通用营销文案，与本站产品无绑定；迁移需决定保留多少。

---

## 6. 产品矩阵（重点）

> 三个来源：**① 首页产品区块**（7 个肽产品）；**② Marketplace 产品区块**（4 个胶原）；**③ Service/Marketplace 共用的 Google Slides《Rhein Raw Material Preview - Official Version with Pricing - English》**（21 条 SKU，含功效/特性/研究/建议用量/MOQ/价格列）。
> 价格列 `Price (Unit: $/kg)` 在 Slides 中**全部为空**（红字占位 `​`），已如实记录。

### 6.1 Slides 中的公司信息（与站内不一致，供核对）

- `Company Name: RHEIN MOLEKÜL BIOTECH INC`
- `莱茵（厦门）分子生物科技有限公司`
- `Address: No. 11-1, East Torch Road, Torch Hi-tech Zone Entrepreneurship Park, Huli District, Xiamen CN`
- `Official Phone: 0592-556-5505`
- `Web: www.aomgr.com / store.amoge.com`　`Email: info@amogr.com`
- 中英 Slogan：`生物活性多肽和多糖解决方案智造商` / `Biologically Active Peptides and Polysaccharides Solution Smart Manufacturer`

### 6.2 产品总表

| # | 产品（站内名） | 原文名 | 原料来源 | 工艺 | 关键成分/特征 | 宣称功效 | 建议用量 | MOQ | 来源 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Collagen Peptide | `COLLAGEN PEPTIDE` | 未在正文说明（系列总标题） | 未说明 | 未说明 | 未说明（仅标题） | — | — | 首页 H-05 |
| 2 | Bovine Collagen Peptide | `BOVINE COLLAGEN PEPTIDE` / `Bovine Collagen Peptides` | 自然饲养牛骨（naturally raised bovine bones） | enzymatic hydrolysis（酶解） | 18 种氨基酸、胶原、软骨素、B 族维生素、钙/磷/铁；低分子量、易吸收、高溶解性、稳定性好 | 改善皮肤、提升骨密度、增强免疫、增强肌力 | 3–15 g/day | < 1000 kg | 首页 H-12 / Marketplace / Slides #6 |
| 3 | Collagen Tripeptide | `COLLAGEN TRIPEPTIDE` / `Collagen Tripeptide` | 鱼鳞、鱼皮、鱼骨（fish scales/skin/bones） | 未明示（低分子量肽） | 脯氨酸+羟脯氨酸；分子量 < 500 Dal；羟脯氨酸含量高 | 美白、保湿、抗衰、抗皱、促生发、指甲光泽、丰胸/紧致 | 3–10 g/天 | < 50 kg | 首页 H-13 / Marketplace / Slides #12 |
| 4 | Sea Cucumber Peptide | `SEA CUCUMBER PEPTIDE` / `Sea Cucumber Peptide` | 海参（标题）／正文误写牡蛎（见 §10） | 未说明 | 低分子量、易吸收、溶解性好、稳定性与流动性好 | 抗疲劳、增强免疫 | 0.5–6 g/天 | < 100 kg | 首页 H-14 / Slides #11 |
| 5 | Soy Peptide | `SOY PEPTIDE` / `Soy Peptide` | 非转基因大豆（non-GM soybeans） | 未说明（粉末） | 淡黄细粉；水溶性、持水、起泡性好；pH 2–10 全溶；无豆腥味、低分子量 | 抗疲劳/增肌、降血压、降血脂、降血糖 | 0.5–10 g/day | < 1000 kg | 首页 H-15 / Slides #8 |
| 6 | Wheat Oligopeptide | `WHEAT OLIGOPEPTIDE` | 小麦蛋白粉（Triticum 属） | enzymatic hydrolysis technology（酶解） | 小分子肽 | 未给出（首页无功效句） | — | — | 首页 H-16 |
| 7 | Pea Peptide | `PEA PEPTIDE` / `Pea Peptide` | 豌豆（碳水化合物约 60%、蛋白次之） | 未说明 | 含 8 种必需氨基酸；粉末细、纳米级粒径、速溶不结块无残渣、无苦味腥味 | 降血压/血脂/血糖；老年人营养；婴幼儿膳食营养（肠道健康） | 0.5–10 g/天 | < 100 kg | 首页 H-17 / Slides #14 |
| 8 | Marine Collagen Peptide | `MARINE COLLAGEN PEPTIDE` | 未说明（推测海洋鱼源） | 未说明 | 未说明（仅标题） | — | — | — | Marketplace M-07 |
| 9 | Fish Collagen Peptide | `FISH COLLAGEN PEPTIDE` / `Fish Collagen Peptides` | 鱼（鱼鳞/鱼皮/鱼骨） | 未说明 | 口感好、香气清新、色泽纯正、稳定性好 | 皮肤改善、关节与骨骼健康、抗氧化、抗炎 | 3–10 g/day | < 1000 kg | Marketplace / Slides #1 |
| 10 | Elastin Peptide | `Elastin Peptide` | 未说明 | 未说明 | 耐酸热稳定、溶解性好、低分子量、易吸收 | 提升皮肤弹性、抗皱淡纹、增强皮肤水分 | 75–500 mg/day | < 50 kg | Slides #2 |
| 11 | UC2 / UC-II（非变性Ⅱ型胶原蛋白） | `UC2/UC-II` | 未说明 | low-temperature extraction（低温提取） | 保留胶原完整三螺旋结构 | 改善骨结构、改善骨关节炎 | 40 mg/day | < 1000 kg | Slides #3 |
| 12 | Oyster Peptide | `Oyster Peptide` | 牡蛎（oyster） | 未说明 | 低分子量、易吸收 | 抗疲劳、增强免疫、改善男性功能 | `500-3000g/day`（**疑误**，见 §10） | < 100 kg | Slides #4 |
| 13 | Chicken Sternal Cartilage Hydrolysate | `Chicken Sternal Cartilage Hydrolysate` | 鸡胸软骨 | 水解（hydrolysate） | 稳定性好、易吸收、富含硫酸软骨素 | 骨与关节保护、改善骨关节健康 | 0.5–3 g/day | < 1000 kg | Slides #5 |
| 14 | Bird's Nest Peptide | `Bird's Nest Peptide` | 燕窝 | 未说明 | 富含透明质酸、低分子量、易吸收 | 改善皮肤、增强免疫、促进脑发育 | 0.5–3 g/day | < 50 kg | Slides #7 |
| 15 | Walnut Peptide | `Walnut Peptide` | 核桃 | 未说明 | 低分子量、易吸收、溶解性好 | 改善睡眠质量、增强学习记忆、抗疲劳 | 0.5–10 g/day | < 100 kg | Slides #9 |
| 16 | Jackfruit Peptide | `Jackfruit peptide` | 菠萝蜜 | 未说明 | 小分子量、口感好 | 辅助防护辐射危害 | 0.5–6 g/day | < 1000 kg | Slides #10 |
| 17 | Red Jujube Peptide | `Red Jujube Peptie`（原文拼写） | 新疆红枣 | 未说明 | 易溶于水、稳定性好、淡香微甜、粉末均匀流动性好 | 促进代谢、修复肝损伤、枣多糖补血、老年营养与女性调理 | 0.5–6 g/天 | < 1000 kg | Slides #13 |
| 18 | Albumin Peptide | `Albumin Peptide` | 蛋清（egg white） | 未说明 | 风味好、无涩味/腥味/苦味、速溶 | 免疫调节、降脂、抗疲劳、改善营养不良 | 0.5–6 g/天 | < 1000 kg | Slides #15 |
| 19 | Flower Gum Protein Peptide | `Flower gum protein peptide` | 花胶（鱼鳔胶） | 未说明 | 口感好无苦腥味、速溶、淡黄细粉均匀、稳定性流动性好 | 美容养颜、补气养血、补肾益精/养筋脉/止血散瘀消肿、增强免疫 | 3–10 g/day | < 100 kg | Slides #16 |
| 20 | Ginseng Peptide | `Ginseng peptide` | 人参 | 未说明 | 自溶无杂质、耐酸耐碱耐热、口感顺滑无杂味、分子量 < 500 Dal | 抗疲劳、壮阳补益、解毒护肝 | < 1.0 g/day | < 50 kg | Slides #17 |
| 21 | Donkey Hide Gelatin Peptide | `Donkey hide gelatin peptide` | 阿胶 | 未说明 | 小分子易吸收、溶解性好、溶液稳定性好 | 美容护肤、增强免疫、改善贫血 | 3–10 g/day | < 100 kg | Slides #18 |
| 22 | Antarctic Krill Peptide | `Antarctic Krill Peptide` | 南极磷虾 | 未说明 | 水溶性好、溶解均匀无残渣、高稳定性（蛋白不变性、酸不沉淀、加热不凝固） | 抗皮肤光老化、改善骨质疏松/促骨愈合 | 0.5–6 g/day | < 1000 kg | Slides #19 |
| 23 | Peanut Peptide | `Peanut Peptide` | 花生 | 未说明 | 水溶性好、溶解均匀无残渣、蛋白不变性 | 降低血乳酸、改善能量代谢 | 3–10 g/day | < 1000 kg | Slides #20 |
| 24 | Blood Protein Peptide | `Blood protein peptide` / `血蛋白肽` | 血（血红蛋白） | 未说明 | 小分子、平均分子量约 500 Da、水溶全溶清澈、溶解不受 pH 影响 | 抗氧化、改善缺铁性贫血、增强免疫 | 0.5–6 g/day | < 100 kg | Slides #21 |

### 6.3 Slides 中每条 SKU 的「功效研究」原文（迁移时可直接引用）

| SKU | Efficacy Research（原文） |
|---|---|
| Fish Collagen Peptides | `Randomized double-blind, experimental group received 1000mg collagen peptide, control group ingested a placebo. Significant reduction in crow's feet observed after 12 weeks.` |
| Elastin Peptide | `In vitro transdermal absorption, nude mouse animal experiments.` |
| UC2/UC-II | `Human biomechanics research at Hangzhou Normal University, canine experiments on osteoarthritis, mechanistic analysis of osteoarthritis in rats.` |
| Oyster Peptide | `Mouse anti-fatigue experiments at Shandong University of Traditional Chinese Medicine, castrated rat potency experiments at Jilin Institute of Traditional Chinese Medicine Research.` |
| Chicken Sternal Cartilage Hydrolysate | `Structural characterization of chicken breast cartilage glycosaminoglycan/peptide hydrolysate and its anti-inflammatory activity in "Modern Food Science and Technology"` |
| Bovine Collagen Peptides | `Joint animal experiments with the Faculty of Medicine at the University of Tokyo confirm the promotion of wound healing and improvement in osteoporosis.` |
| Bird's Nest Peptide | `oint research with the Institute of Process Engineering, Chinese Academy of Sciences, confirms anti-fatigue effects.`（**原文疑误：`oint` 疑为 `Joint`**） |
| Soy Peptide | `Soy peptide improves oxidative stress and anti-apoptotic mechanisms in learning and memory behavior of Alzheimer's disease mice. (Journal: "Chinese Journal of Gerontology")` |
| Walnut Peptide | `Joint animal experiments with Professor Li Yong from the Faculty of Medicine, Peking University, confirm enhanced memory, improved sleep, and anti-fatigue effects.` |
| Jackfruit peptide | `Research with the Faculty of Medicine, Peking University, and Beijing Union University confirms its role in anti-radiation effects.` |
| Sea Cucumber Peptide | `Stability and Mobility of Li Yong, Faculty of Medicine, Peking University`（**原文疑误：语义不成立**） |
| Collagen Tripeptide | `The Effect of Collagen Tripeptide on Melanin Synthesis in B16 Melanoma Cells - "Chinese Journal of Aesthetic Medicine"` |
| Red Jujube Peptie | `Study on the Chemical Composition and Antioxidant Activity of Xinjiang Red Dates - "Xinjiang Medical University"` |
| Pea Peptide | `Research on Pea Protein Enzymatic Hydrolysate Promoting the Growth Activity of Probiotics - "Chinese Journal of Food Science"` |
| Albumin Peptide | `Immunostimulatory Effect of Egg White Peptides on the Body of Mice - "Food Science and Technology"` |
| Flower gum protein peptide | `Gelatin Nutrient Analysis and Quality Evaluation in the Food Industry` |
| Ginseng peptide | `Neuroprotective Effects and Anti-Alzheimer's Disease Research of Ginseng Peptides - Jilin University` |
| Donkey hide gelatin peptide | `Immunomodulatory Effects of Low-Molecular-Weight Donkey-Hide Gelatin - Food Industry Technology for Improving Iron-Deficiency Anemia` |
| Antarctic Krill Peptide | `Improvement and Mechanism of Antarctic Krill Peptides on Lipid Metabolism in Hyperuricemic Mice - Journal of Ocean University of China (Natural Science Edition)` |
| Peanut Peptide | `Peanut Peptide Study on Mouse Hypoxia Tolerance in "Chinese Journal of Food and Nutrition"` |
| Blood protein peptide | `Hemoglobin Peptide: Antioxidant, Blood Pressure Lowering, and Immune-Boosting Effects in "Food Industry Technology"` |

---

## 7. 全站共用元素（所有页面相同，迁移时抽为组件）

| # | 元素 | 原文 | 中文要点 |
|---|---|---|---|
| G-01 | 页头 Logo 图 | `APXyLQeOMZU0…=w16383`（全站同一 URL，出现于 8 个页面） | 站点 Logo/品牌头图 |
| G-02 | 顶部导航 | `Home` / `About` / `Pricing Strategy` / `Marketplace` / `Bolg` / `Service`（+ `More`） | 6 个主菜单 + 移动端折叠 |
| G-03 | 导航附项 | `PRIVACY POLICY` | 隐私政策入口 |
| G-04 | 页脚公司简介 | `Rhein Molekül is a leading molecular biotechnology company dedicated to the research and production of high-quality natural ingredients. We serve a wide range of industries, including dietary supplements, food and beverages, cosmetics, pharmaceuticals, pet food, and animal feed, by providing premium, sustainably sourced raw materials.` | 与 About A-05 近似但不完全相同（`leading molecular`/`premium, sustainably sourced`） |
| G-05 | 页脚公司名 | `RHEIN (XIAMEN) MOLEKÜL BIOTECH INC` | 法定名（全大写） |
| G-06 | 页脚联系 | `TELEPHONE: +86 0592-556-5505` / `WHATSAPP: +86 150-6066-6902` / `E-MAIL: INFO@AMOGR.COM，LAMBERT@AMOGR.COM`（用中文全角逗号分隔两个邮箱） | 两个邮箱 |
| G-07 | 页脚地址 | `ADDRESS: Xiamen Torch Hi-tech Industrial Development ZoneHuli District, Xiamen` | **`Zone` 与 `Huli` 之间缺空格** |
| G-08 | 页脚版权 | `©2023-2026 Rhein (Xiamen) Molekül Biotech Inc, All Rights Reserved` | 版权 2023–2026 |
| G-09 | 页脚社交图标（4 张） | 见下 | LinkedIn / Pinterest / WhatsApp / 邮箱 |
| G-10 | Google Sites 平台痕迹 | `Google Sites` / `Report abuse` / `Page details` / `Page updated` | 模板噪声，**不迁移** |

| ID | 建议用途 | URL |
|---|---|---|
| home#10 | 全站页头 Logo（与 about#8 / service#8 / pricing#8 / marketplace#8 / bolg#8 同图） | `https://sites.google.com/sitesv-images-rt/APXyLQeOMZU0rzE89I14e4t0nJwcJsBYwZkz_EPODscO7CxbyITyCYUvW1voKQcXIsrYYO3pPTPSUTY6DN0zdxFyUzhe2A8cX8r07oO-c37YixPnN85S1qvJBfpwIoa-eqo3vCVokutb8c8QBVFyEz9rYh6u8crgkcgK7757aWZEXacxqUSGdtpoHJvTVHQJ=w16383` |
| home#98 | 页脚社交图标 1 | `https://sites.google.com/sitesv-images-rt/APXyLQedZXvIqKX1X97g7npYWNjEIQDXq_RAZslVcmtxC8HsDsuin6C-C91T79X447tA2xYi0COwc1vSDKob5mBFJAMgxio7zIm2FExYPrEDeswmhKObrdqm8mVzyltWnd3dQvdsFAn8IrRmWulnSgxhfEY7xU7VnzXTYtVKeFG2YUwrtJahzvQ1FgNmF9zLN788CAiMIWW05tWl6QtYrgTG` |
| home#99 | 页脚社交图标 2 | `https://sites.google.com/sitesv-images-rt/APXyLQcNATdTdwkWn6bJnP-QIPVVB6hmx8yflOEzl9C0rtGxRT02rE9fu-x7vwU5-w--UrrnH2tCPumb2v6x27nUZqPtj3rEfIMMBlUE8yELHgtaurjsF-o-rPJsnCxFCxd0VWkz32k-LFZT-lXNR7fQuiX_950YjHOAv8A1LgKE7hJ577qf8RccRnlR9Y_X5fmsgn-uJbwDI2QbYMjy_4ON` |
| home#100 | 页脚社交图标 3 | `https://sites.google.com/sitesv-images-rt/APXyLQdVsmLIio-SbIlQkdQNh3_UJaX6xpHGIEbtBY0EYZSsf8J32dRt8KeZR5LONiRYBB4gn6r2nfrcPOp_y6Jy8ZlaREiqJpUwWZddronSsridgXC6zhOrYhTRK4AFTAUTBwVNQjIHtoJDFX6DEYXhHalMvvgu6KYy6OwBlLuhMwx-kNQ579cu2gdkkC3ckYcYvPqmDLGQALvww3noRZuq` |
| home#101 | 页脚社交图标 4 | `https://sites.google.com/sitesv-images-rt/APXyLQfilTRFxAm5YpANTTqVlkPefH3bEH6nyWDyEBnKw1ezuMwAFP4ysWW4l6J0582NkESiNAFiOIcHWTy_W6EKs5py1Bbomr9t_6FEJWb8wfF18yyE42zsFPVoedcAtdgbDgVaVfGNvUWEiQKAvriLK5x1k39i1zzL3H2VqvHA4MRM0vROn46M2irXLIOq9kqQDjoRvIWWdWJNSq98WA` |

---

## 8. Bolg（`/bolg`，路径拼写即 `bolg`）

### 8.1 文章元信息

| 项 | 原文 | 中文要点 |
|---|---|---|
| 页面标题 | `BOLG` | 博客页（**原文拼写错误，疑为 `BLOG`**） |
| 文章标题 | `30-Day Vegan Challenge: Scientific Review & Enterprise Case Study` | 30 天纯素挑战：科学综述 + 企业案例研究 |
| 导语 | `To evaluate the comprehensive effects of a plant-based diet, a 30-day vegan challenge was conducted leading up to Thanksgiving.` | 感恩节前进行 30 天纯素挑战 |
| 导语（续） | `This article analyzes the experiment across five dimensions—DIGESTIVE ADAPTATION, NUTRITIONAL BALANCE, EXECUTION STRATEGY, CULINARY INNOVATION, and CONVENIENCE MANAGEMENT—and offers enterprise-level recommendations for healthy food, nutraceuticals, and dining service providers.` | 五个维度分析 + 面向健康食品/保健品/餐饮服务的企业级建议 |

### 8.2 目录（Table of Contents，原文）

`1. Background & Objectives` · `2. Five Key Findings`（2.1 Digestive Adaptation Requires ≥ 3 Weeks / 2.2 "Vegan" ≠ "Healthy": Prioritize Whole Foods / 2.3 Systematic Workflow Drives Compliance / 2.4 Expanded Culinary Skills & Ingredient Variety / 2.5 Convenience Remains the Greatest Barrier）· `3. Enterprise Applications & Marketing Recommendations` · `4. Conclusion`

### 8.3 正文（逐字）

**Background & Objectives**
`This "30-Day Vegan Challenge" was launched by a wellness community to assess how a fully plant-based diet affects digestion, energy levels, skin condition, and overall well-being. The goal: provide real-world data for companies developing health foods, supplements, and foodservice offerings.`

**2.1 Digestive Adaptation Requires ≥ 3 Weeks**
- `Observation: Initial two weeks often included mild bloating and changes in bowel habits; from week three onward, participants reported higher energy and less gastrointestinal discomfort.`
- `Recommendation: Businesses promoting plant-based meal plans should encourage customers to commit to at least 21–28 days to allow the body to adjust.`

**2.2 Vegan ≠ Healthy: Prioritize Whole Foods**
- `Misconception: A "Vegan" label alone doesn't guarantee balanced nutrition; many highly processed substitutes are high in salt or sugar.`
- `Strategy: Highlight whole-food ingredients such as whole grains, legumes, nuts, and colorful produce. Display clear nutrition labels to show ample protein, vitamins, and minerals.`

**2.3 Systematic Workflow Drives Compliance**
- `Challenge: Early stages often bring decision fatigue and cooking uncertainty.`
- `Solution: Offer a "Shopping → Simple Recipes → Prep Kits" workflow. Online tutorials or community support (e.g., a vegan mentor) significantly increase adherence.`

**2.4 Expanded Culinary Skills & Ingredient Variety**
- `Innovation: Participants explored tofu, tempeh, sprouted grains, and other new ingredients.`
- `Nutritional Benefit: A more diverse ingredient palette led to improved antioxidant intake and balanced macronutrients.`

**2.5 Convenience Remains the Greatest Barrier**
- `Reality: Ready-to-eat vegan options are limited, and quality varies. Travel exacerbates difficulty.`
- `Opportunity: Develop portable, high-protein vegan snack lines and frozen or freeze-dried meal entrees for on-the-go consumers.`

**3. Enterprise Applications & Marketing Recommendations**（表格原文，markdown 源里就是这种写法）

`| Dimension | Recommendation |`
`| Digestive Adaptation | Introduce "21–28-Day Vegan Starter Kits" with tailored meal plans and FAQs. |`
`| Whole-Food Emphasis | Label products "Whole-Food Certified" and highlight unprocessed ingredients. |`
`| Meal-Prep Solutions | Launch plant-based prep kits bundled with quick-cook recipes and video guides. |`
`| Product Innovation | Formulate diverse textures and flavors using legumes, grains, and seeds. |`
`| Convenience Products | Offer frozen or shelf-stable vegan meals and snacks optimized for busy lifestyles. |`

`These strategies can help health-food brands, supplement manufacturers, and foodservice operators differentiate themselves and meet consumer demands for nutrition, convenience, and taste.`

**4. Conclusion**
`The 30-day vegan challenge demonstrates that a structured plan, nutrient-dense whole foods, and community support can transform a restrictive perception of veganism into a manageable, creative diet. Brands leveraging these insights can develop premium plant-based products and services, driving growth in the sustainable health market.`
`This case study is published on a Google Sites–powered corporate website, designed to provide actionable insights and inspiration for decision-makers in the health food and nutraceutical industries.`

### 8.4 图片位（Bolg）

| ID | 所在区块 | 建议用途 | URL |
|---|---|---|---|
| bolg#31 | 文章标题上方 | 博客封面图 | `https://sites.google.com/sitesv-images-rt/APXyLQdbF7CodzdLlVq2ojhFuGtADw7v-BT_VeaFTuLBjWPz0AROaOkHVWu5w5sKp3eCIN638isOKFbcnx8hSPcvbnpPBvE5ATbbCJaf7PS0JZtNQfaTkZcYIPiojXN6Gu9pjMFGGhI2UTsjti_IaoCoi7oJXhdH8u93sX9Y8qasv91btyo-LzvDiv26ZNOrpPzpZelqr07dF_pNGqGx1F-HXFYxAuxslU3ZSpFwjKichCU=w1280` |
| bolg#61 | `Background & Objectives` 标题上方 | 内文配图 | `https://sites.google.com/sitesv-images-rt/APXyLQfGBhNe50MfAVzchSRGHFlz5uOqdGZLs2uwsf-uHtNMppAxpeMcsD_zWJWdyB5CHoRK0YgziWmmOmYUwaKNjbiS59H2BNfGBNB0gLz3u46B-b27u-sTQFLFWh4YzuWHIre66AXFfqe-B5zJAW1mUenes3D-4LE_iQ4FYFHnCtZLSytJF9YhQqDKgzJD5SloyXwZkwkzcYCBCtP6yJrQhSNpGq0dym4VNac4TO_g=w1280` |

### 8.5 外链（Bolg）

仅站内导航 7 条 + 6 条社交/联系链接；文章内的目录锚点 `#background--objectives` 等为页内锚点（原文中把锚点文本直接印出来了，属模板瑕疵）。

### 8.6 待确认项（Bolg）

1. 路径 `bolg` 是拼写错误但**已成线上 URL**：迁移时是否保留 `/bolg` 做 301 到 `/blog`。
2. 这是唯一一篇文章，且内容与肽原料业务无关（纯素饮食），是否保留需业务决定。
3. 文章里 markdown 表格源码、TOC 锚点源码被直接渲染成文字，属 Google Sites 转换遗留瑕疵。

---

## 9. 待确认项汇总（迁移前必须回答）

1. **法定主体**：`RHEIN (XIAMEN) MOLEKÜL BIOTECH INC`（站内）/ `Rhein (Xiamen) Molekül Biotech Inc`（页脚）/ `莱茵（厦门）分子生物科技有限公司 · RHEIN MOLEKÜL BIOTECH INC`（Slides）——统一为哪一个？
2. **注册地址**：`Zone Huli District, Xiamen CN`（首页/About 缩写）/ `Xiamen Torch Hi-tech Industrial Development Zone Huli District, Xiamen`（页脚）/ `No. 11-1, East Torch Road, Torch Hi-tech Zone Entrepreneurship Park, Huli District, Xiamen CN`（Slides 完整版）——以 Slides 版为准？
3. **「Based in Germany」** 与法兰克福地址（Alte Falterstraße 24, 65933 Frankfurt am Main）是分公司还是主站？两地角色需说明。
4. **官网域名**：Slides 写 `www.aomgr.com / store.amoge.com`，邮箱域名是 `amogr.com`——`aomgr`/`amoge` 疑为 `amogr`/`store.amogr` 的笔误，需确认。
5. **认证**：8 项文字 vs 6 个徽标图；且 `ISO 22000:2005`、`ISO 9001:2008`、`OHSAS 18001` 均为过期版本（现行 ISO 22000:2018 / ISO 9001:2015 / ISO 45001），需业务方确认能否更新表述。
6. **伙伴 10 个 logo** 无名称、无链接、无 alt，需人工识别或由业务方提供名单。
7. **价格**：Slides 价格列全空，新站是否需要公开价格？若不公开，`/pricing-strategy` 只剩政策文案。
8. **`/service` 的日历**：德国公共假日日历是否为有意功能（如交期/假期提示）？
9. **`/service` 的询盘表单**：字段结构未知（Google Form），需业务方导出。
10. **`/home` 重复页**：与根路径正文逐字相同，是否 301 到 `/`。
11. **`/bolg` 拼写**：是否 301 到 `/blog`。
12. **`COLLAGEN PEPTIDE` 首页空正文**：补文案还是删区块。
13. **`Marine` vs `Fish` Collagen**：是否同一 SKU。
14. **Slides 中 3 处乱码/断行**（如 `鱼胶原蛋白肽�Fish Collagen Peptides` 的替换字符 `�`）需从原始 PPT 重新导出。
15. **`Sea Cucumber` 段落写成牡蛎**：是内容错位（把牡蛎肽文案贴到海参肽下）还是真的卖牡蛎？Slides 里 `Sea Cucumber Peptide` 与 `Oyster Peptide` 是两个独立 SKU，倾向于**错位**。

---

## 10. 原文疑误清单（只标注，不擅自改写）

| # | 位置 | 原文 | 疑误说明 |
|---|---|---|---|
| E-01 | 首页 H-14 SEA CUCUMBER PEPTIDE | `Oyster, commonly known as "oyster" or "sea oyster," belongs to the mollusk category...` | 标题是**海参肽**，正文整段讲**牡蛎**，且重复 `"oyster"` 两次（`oyster` 与 `sea oyster` 同义），疑为把 Oyster Peptide 文案错贴到 Sea Cucumber 区块 |
| E-02 | 首页 H-14 | `lt has earned the moniker of"Sea Milk"` | `lt` 应为 `It`（OCR/字体导致 I→l） |
| E-03 | 首页 H-15 SOY PEPTIDE | `t can completely dissolve under acidic or alkaline conditions` | `t` 应为 `It`（丢了首字母 I） |
| E-04 | 首页 H-13 COLLAGEN TRIPEPTIDE | `is a type of low. molecular-weight peptide` | `low.` 中多了一个句点，应为 `low-molecular-weight` |
| E-05 | 首页 H-13 | 段落结尾 `...enhance skin health and elasticity` | **缺句末句号** |
| E-06 | 首页 H-17 PEA PEPTIDE | `Pea protein content follows next. containing all eight essential amino acids` | 句号后接 `containing` 导致句法断裂（疑为 `, containing`）；另 `eight essential amino acids` 与营养学常识（成人 9 种）不一致 |
| E-07 | 首页 H-04 | `or business visionar y` | `visionary` 被空格/断行拆成 `visionar y` |
| E-08 | 首页 H-12 BOVINE | `It is rich in 18 essential amino acids` | 胶原蛋白以非必需氨基酸（甘氨酸/脯氨酸/羟脯氨酸）为主，「18 种必需氨基酸」表述不严谨 |
| E-09 | Slides #4 Oyster Peptide | `500-3000g/day` | 建议用量数量级异常（同类肽为 0.5–6 g/day），疑漏小数点 |
| E-10 | Slides #11 / #12 / #13 / #14 / #15 | `0.5-6g/天`、`3-10g/天` | 单位用中文「天」，与同表其他行 `g/day` 混用 |
| E-11 | Slides #13 | `Red Jujube Peptie` | `Peptie` 应为 `Peptide` |
| E-12 | Slides #7 | `oint research with the Institute of Process Engineering` | 句首 `oint` 应为 `Joint` |
| E-13 | Slides #11 | `Stability and Mobility of Li Yong, Faculty of Medicine, Peking University` | 语义不成立（疑似「研究作者/机构」串行），无法作为研究引用 |
| E-14 | Slides #16 | `onifying Kidney, Nourishing Essence...` | 句首 `onifying` 应为 `Tonifying` |
| E-15 | Slides #1 等 | `鱼胶原蛋白肽�Fish Collagen Peptides` | 中英文之间出现替换字符 `�`，PPT 导出编码损坏 |
| E-16 | Slides 页脚 | `Web：www.aomgr.com / store.amoge.com` | 与邮箱域名 `amogr.com` 不一致，疑为 `amogr.com` / `store.amogr.com` |
| E-17 | `/marketplace` M-02 | `B2B AMOGR MARKETPLACE` | `AMOGR` 疑为 `AMOGR`/`AMOGE` 品牌名，需确认是母品牌还是笔误 |
| E-18 | `/marketplace` 认证 | `SGS (Swiss General Society of Surveillance)` | SGS 全称应为 `Société Générale de Surveillance`，`Swiss General Society` 属意译错译 |
| E-19 | `/marketplace` 认证 | `ISO 22000:2005`、`ISO 9001:2008`、`OHSAS 18001` | 均为已废止版本（现行 ISO 22000:2018 / ISO 9001:2015 / ISO 45001），迁移前必须更新或删除 |
| E-20 | 全站页脚 G-07 | `Xiamen Torch Hi-tech Industrial Development ZoneHuli District` | `Zone` 与 `Huli` 之间**缺空格** |
| E-21 | 全站页脚 G-06 | `INFO@AMOGR.COM，LAMBERT@AMOGR.COM` | 两个邮箱之间用**中文全角逗号** |
| E-22 | `/bolg` | 页面标题 `BOLG` | 应为 `BLOG`（线上 URL 已固化，见 §9-11） |
| E-23 | `/service` S-03/S-04 | `No more guessing, give us a call.` ×2 | 同一句 CTA 在 CONSULTATION 与 IDEAS 下完全重复 |
| E-24 | `/about` A-04 | `RHEIN MOLEKÜL 丨YOUR TRUSTED...` | 分隔符用了汉字「丨」而非竖线 `|` |
| E-25 | `/pricing-strategy` | `Our streamlined organizational structure` | 与首页 H-07 `streamlined operations` 表述不一致（同一卖点两套措辞） |

---

## 11. 迁移建议（不含前端实现）

1. 页面映射：Home→`/`、About→`/about`、Service→`/service`、Pricing Strategy→`/pricing-strategy`、Marketplace→`/marketplace`、Bolg→`/blog`（301）、`/home`→301 到 `/`。
2. 产品数据以 §6.2 的 24 条为唯一事实源（21 条 SKU + 首页 Collagen Peptide / Wheat Oligopeptide / Marine Collagen Peptide 三条站内专属条目）。
3. 认证/伙伴/工厂实拍全部依赖图片，需资产组先交付再落文案；认证文案建议直接按 §9-5 的现行标准重写（属合规风险，不建议照搬）。
4. `原文疑误`清单建议在迁移评审会上逐条决议：**修正**（进新站文案）或**保留**（作为历史原文归档）。
