# 食源活性肽临床证据核验（v1）

> 生成脚本：`temp_files/_build_clinical_doc.py`；核验脚本：`temp_files/_verify_clinical.py`。
> 数据日期：2026-12-19。本文只记录**经核验的人体研究**，未核验或未检索的一律留空，不用推断填充。

## 1. 核验口径

每条声明必须同时满足三条，否则不进本文：

1. **DOI 可解析**：Crossref → doi.org handle → Europe PMC 三路任一返回存在；
2. **原文引句逐字命中**：专家提交的 quote 必须能在抓到的摘要或全文中找到（忽略大小写与空白）；
3. **人体研究**：RCT、交叉试验、队列、病例系列或人体药代；细胞与动物研究一律不收。

注册号（NCT/ChiCTR/UMIN/KCT）在 ClinicalTrials.gov API 能查到即记录，查不到不写。
分子对接、体外 IC50、动物实验属于前一层证据，不在本文范围。

## 2. 覆盖与结果

| 项 | 数量 |
|:--|--:|
| 有经核验人体研究的辞条 | 37 |
| 经核验的人体研究声明 | 95 |
| 带试验注册号 | 25 |
| 检索后确认无人体研究 | 22 |
| 引文未能逐字命中、待人工复核 | 6 |

> 目录现有 60 条辞条，本轮**已全部完成人体研究检索**：有经核验人体试验的是内部辞条 19 条 + 文献级 18 条，共 37 条；其余 23 条确认无该品类肽的人体健康结局试验，见 §4。
> 「无人体试验」不等于无效，只表示目前没有公开可核验的人体数据，对外不得表述功效。

## 3. 逐条明细

### LP-01 乳三肽（有临床试验支持）

**1. 降低血压（日本人群：18 项 RCT／1194 人，SBP −5.63 mmHg；高血压 −8.35、非高血压 −3.42）**

- 设计：Meta-analysis of randomized controlled trials (18 RCTs, 1194 subjects, Japanese population)；样本量：1194；剂量：IPP/VPP，含常规日常摄入剂量（<5 mg/d）亚组分析
- 效应量：SBP −5.63 mmHg (95% CI −6.87 to −4.39, P<0.0001)；高血压亚组 −8.35 mmHg；非高血压亚组 −3.42 mmHg；限常规剂量亚组：总体 −6.01 mmHg、非高血压 −3.32 mmHg
- 出处：DOI [10.1371/journal.pone.0142235](https://doi.org/10.1371/journal.pone.0142235)；PMID [26536628](https://pubmed.ncbi.nlm.nih.gov/26536628/)
- 原文：> Eighteen studies (including a total of 1194 subjects) were included in the meta-analysis. ... The analysis showed that consumption of IPP/VPP induced a significant reduction in SBP as compared with placebo in Japanese subjects, with an estimated effect of -5.63 mm Hg (95% CI, -6.87 to -4.39, P<0.0001) ... the effect of…

**2. 降低血压（欧洲人群：14 项 RCT，SBP −1.28 mmHg）**

- 设计：Meta-analysis of randomized controlled trials (14 trials / 15 data sets, European population, random-effects REML)；样本量：1306
- 效应量：SBP −1.28 mmHg (95% CI −2.09 to −0.48, P = 0.0017)；DBP −0.59 mmHg (95% CI −1.18 to −0.01, P = 0.047)
- 出处：DOI [10.1093/ajh/hps044](https://doi.org/10.1093/ajh/hps044)；PMID [23382495](https://pubmed.ncbi.nlm.nih.gov/23382495/)
- 原文：> Ninety-one publications on the effect of IPP and VPP on SBP in Europeans were identified, and 14 trials with 15 sets of data (n = 1,306) met the inclusion criteria for the meta-analysis. ... The decrease in SBP with IPP/VPP was 1.28mm Hg (95% CI, -2.09 to -0.48, P = 0.0017) and the decrease in diastolic BP (DBP) was 0.…

### LP-02 β-酪啡肽（有临床试验支持）

**1. β-酪啡肽具有阿片受体活性；人体血浆与脑脊液中可检出具有阿片活性的β-casomorphin-8，且哺乳期显著升高**

- 设计：人体横断面观察研究，放射免疫法(RIA)测定孕妇、哺乳期与非妊娠非产褥期妇女的血浆与脑脊液β-casomorphin-8；样本量：21；剂量：无干预（哺乳期生理暴露；乳汁BCM-8均值19.8 nmol/L）；时长：妊娠晚期与哺乳期采样点
- 效应量：哺乳期妇女血浆BCM-8均值2.66 nmol/L，显著高于妊娠晚期0.82 nmol/L与非妊娠0.32 nmol/L；CSF分别为0.35、0.22、0.15 nmol/L；乳汁BCM-8均值19.8 nmol/L（5名产褥期妇女）；提示β-酪蛋白片段可经乳腺-血屏障进入血浆并穿透血脑屏障
- 出处：DOI [10.1210/jcem-68-2-283](https://doi.org/10.1210/jcem-68-2-283)；PMID [2918047](https://pubmed.ncbi.nlm.nih.gov/2918047/)
- 原文：> Lactating women had a significantly higher mean plasma beta-casomorphin-8 concentration (2.66 nmol/L; n = 8) than women in late pregnancy (0.82 nmol/L; n = 8) and nonpregnant women (0.32 nmol/L; n = 5).

**2. 人体血浆与脑脊液中存在与牛β-casomorphin一致的阿片受体活性物质（产后精神病患者）**

- 设计：人体病例对照研究，测定CSF中阿片受体活性组分并经电泳与HPLC表征；样本量：38；剂量：无干预；时长：单次采样（产褥期）
- 效应量：11例产后精神病、11例健康哺乳、16例非哺乳健康妇女CSF受体活性比较；4例精神病患者CSF与血浆中检出迁移行为与牛β-casomorphin一致的阿片受体活性物质
- 出处：DOI [10.1176/ajp.141.9.1059](https://doi.org/10.1176/ajp.141.9.1059)；PMID [6087690](https://pubmed.ncbi.nlm.nih.gov/6087690/)
- 原文：> The authors measured opioid receptor-active components in the CSF of 11 women with postpartum psychosis, 11 healthy lactating women, and 16 healthy women who were not lactating.

**3. 人体摄入牛奶后肠道内可检出β-casomorphin免疫反应物，提示BCM在人体消化道内由酪蛋白释放**

- 设计：健康志愿者摄入牛奶后经肠管定时抽吸小肠内容物，测定牛β-casomorphin免疫反应物（摘要未报告受试者例数）；剂量：one liter of cows' milk（1升牛奶，单次）；时长：摄入后不同时间点（various times）
- 效应量：检出大量BCM-7免疫反应物，未检出BCM-5，BCM-4/-6仅少量；色谱表征显示大部分BCM-7免疫反应物与标准BCM-7不完全一致，而BCM-4/-6主要部分可能一致
- 出处：DOI [10.1016/0196-9781(85)90308-0](https://doi.org/10.1016/0196-9781(85)90308-0)；PMID [4080604](https://pubmed.ncbi.nlm.nih.gov/4080604/)
- 原文：> Healthy young volunteers ingested one liter of cows' milk; then the contents of the small intestine were aspirated through an intestinal tube at various times and assayed for the presence of bovine beta-casomorphin immunoreactive materials.

**4. 婴儿消化与喂养方式：母乳与配方奶喂养婴儿血浆中分别检出人源与牛源β-casomorphin-7免疫反应物，餐后升高主要见于3月龄内婴儿**

- 设计：90名婴儿观察性研究（37名母乳喂养、53名含牛乳配方喂养），测定空腹与喂食后3小时血浆irHCM/irBCM-7；样本量：90；剂量：母乳或含牛乳配方奶（常规喂养，非固定剂量）；时长：喂食后3小时（3h after feeding）；按婴儿月龄分层
- 效应量：首次在自然喂养与人工喂养婴儿血浆中分别检出人源(irHCM)与牛源(irBCM)β-casomorphin-7；餐后升高主要见于生后前3个月婴儿；配方喂养且精神运动发育迟缓、肌张力增高者基础irBCM升高
- 出处：DOI [10.1016/j.peptides.2009.06.025](https://doi.org/10.1016/j.peptides.2009.06.025)；PMID [19576256](https://pubmed.ncbi.nlm.nih.gov/19576256/)
- 原文：> This study was conducted on a total of 90 infants, of which 37 were fed with breast milk and 53 were fed with formula containing cow milk.

**5. 自闭症风险：自闭症谱系障碍(ASD)儿童血清casomorphin浓度高于对照，且与肠屏障标志物I-FABP相关**

- 设计：85例3-15岁确诊ASD儿童的横断面研究，比较无麸质饮食(GFD)组36例与无饮食限制组49例的血清I-FABP、gliadomorphin与casomorphin；样本量：85；剂量：无干预（观察饮食暴露：GFD vs 无饮食限制）；时长：GFD至少6个月
- 效应量：GFD组casomorphin 1.62±0.76 pg/ml，显著低于无饮食限制组2.37±0.53 pg/ml（p<0.01）；I-FABP 156.2±102.16 vs 528.26±255.95 pg/ml；GFD组casomorphin与I-FABP正相关(r=0.53, p=0.001)
- 出处：DOI [10.33029/0042-8833-2021-90-3-20-27](https://doi.org/10.33029/0042-8833-2021-90-3-20-27)；PMID [34264553](https://pubmed.ncbi.nlm.nih.gov/34264553/)
- 原文：> casomorphine - 1.62± 0.76 vs 2.37±0.53 pg/ml

**6. 自闭症机制（人体样本）：BCM-7使ASD相关免疫细胞μ-阿片受体(MOR)表达上调、DPPIV表达下调**

- 设计：人体离体研究：40名健康儿童与62例重度特应性皮炎(AD)儿童PBMC与不同β-酪蛋白基因型(A1A1/A2A2/A1A2)牛奶肽提取物共孵育，实时PCR测MOR与DPPIV表达；样本量：102；剂量：牛奶肽提取物（离体孵育，非体内剂量）；时长：离体孵育（短期）
- 效应量：AD儿童PBMC经牛奶肽提取物孵育后MOR基因表达升高(p<0.05; p<0.001)，同时DPPIV基因表达下降(p<0.001)
- 出处：DOI [10.1016/j.peptides.2014.09.020](https://doi.org/10.1016/j.peptides.2014.09.020)；PMID [25281794](https://pubmed.ncbi.nlm.nih.gov/25281794/)
- 原文：> 40 healthy children and 62 children diagnosed with severe AD (AD score ≥60) were included in the study.

**7. 糖尿病风险：1型糖尿病(IDDM)患者及其同胞抗β-酪蛋白A1抗体升高，A1变异与IDDM发病相关**

- 设计：家族性病例对照研究，ELISA测定1,257份血清抗β-酪蛋白A1/A2 IgG抗体；样本量：1257；剂量：无干预（血清抗体测定）；时长：单次采血
- 效应量：287例IDDM患者、386名同胞、477名父母与107名健康对照中均检出抗酪蛋白抗体，滴度以糖尿病者最高；IDDM患者及同胞抗A1抗体升高，父母与对照以抗A2抗体为主；四组对A1/A2的优先结合均有统计学意义(p<0.001)
- 出处：DOI [10.1055/s-2007-1023884](https://doi.org/10.1055/s-2007-1023884)；PMID [10633778](https://pubmed.ncbi.nlm.nih.gov/10633778/)
- 原文：> A total of 1,257 sera--from 287 patients with IDDM, 386 siblings, 477 individual parents and 107 healthy controls--were tested by enzyme-linked immunosorbent assay (ELISA) for anti-beta casein A1- and A2-IgG antibodies.

**8. A1 β-酪蛋白奶使人体血β-casomorphin-7浓度升高并加重餐后不适症状（消化/炎症）**

- 设计：双盲随机2×2交叉试验，45名自报乳糖不耐受的汉族成人，比较含A1+A2奶与仅含A2 β-酪蛋白奶；样本量：45；剂量：含A1+A2 β-酪蛋白奶 vs 仅A2 β-酪蛋白奶（每次14天；单次奶量摘要未报告）；时长：每期14天，基线与期间各14天洗脱
- 效应量：与仅含A2 β-酪蛋白奶相比，含A1+A2奶者PD3症状显著更重、炎症相关标志物与β-casomorphin-7浓度更高、胃肠传输时间更长、短链脂肪酸更低、SCIT反应时与错误率增加
- 出处：DOI [10.1186/s12937-016-0147-z](https://doi.org/10.1186/s12937-016-0147-z)；PMID [27039383](https://pubmed.ncbi.nlm.nih.gov/27039383/)；注册号 [NCT02406469](https://clinicaltrials.gov/study/NCT02406469)
- 原文：> the consumption of milk containing both β-casein types was associated with significantly greater PD3 symptoms; higher concentrations of inflammation-related biomarkers and β-casomorphin-7; longer gastrointestinal transit times and lower levels of short-chain fatty acids; and increased response time and error rate on th…

**9. A1 β-酪蛋白奶引起急性胃肠不耐受症状（大样本成人RCT）**

- 设计：多中心随机双盲交叉试验，中国自报乳糖不耐受成人，比较常规奶(含A1+A2)与仅含A2 β-酪蛋白奶；样本量：600；剂量：300 mL 牛奶单次（A1+A2比例58:42 或 仅A2 β-酪蛋白）；时长：基线3天乳制品洗脱 + 两期间7天洗脱；症状于1、3、12小时评估
- 效应量：6项症状评分在1与3小时均以A2组显著更低(all P<0.0001)；12小时腹胀、腹痛、排便频率与性状差异仍显著(all P<0.0001)；乳糖吸收者与吸收不良者结果一致
- 出处：DOI [10.1186/s12937-017-0275-0](https://doi.org/10.1186/s12937-017-0275-0)；PMID [29070042](https://pubmed.ncbi.nlm.nih.gov/29070042/)；注册号 [NCT02878876](https://clinicaltrials.gov/study/NCT02878876)
- 原文：> A total of 600 subjects were included. All six symptom scores at 1 and 3 h were significantly lower after consuming A2 β-casein versus conventional milk (all P<0.0001).

### LP-03 乳清肽（有临床试验支持）

**1. 乳清蛋白/乳清肽有降压人体证据：降低24小时动态血压并改善内皮功能**

- 设计：双盲随机3臂交叉对照干预（Whey2Go），42名高血压前期/轻度高血压成人随机分组；样本量：42；剂量：2 × 28 g 乳清蛋白/d（56 g/d）；对照 2 × 28 g 酪蛋白酸钙/d 或 2 × 27 g 麦芽糊精/d；时长：8周干预，各期间4周洗脱（38人完成）
- 效应量：与对照相比，乳清蛋白使24h SBP降低3.9 mmHg、DBP降低2.5 mmHg（P=0.050）；外周与中心收缩压分别降低5.7与5.4 mmHg；FMD增加1.31%；甘油三酯降低0.23 mmol/L
- 出处：DOI [10.3945/ajcn.116.137919](https://doi.org/10.3945/ajcn.116.137919)；PMID [27797709](https://pubmed.ncbi.nlm.nih.gov/27797709/)；注册号 [NCT02090842](https://clinicaltrials.gov/study/NCT02090842)
- 原文：> Significant reductions in 24-h BP [for systolic blood pressure (SBP): -3.9 mm Hg; for diastolic blood pressure (DBP): -2.5 mm Hg; P = 0.050 for both)] were observed after whey-protein consumption compared with control intake.

**2. 乳清肽强化奶饮品的降压人体试验（阴性结果：未降低血压）**

- 设计：随机安慰剂对照双盲平行组临床试验，54例轻度高血压患者，比较加乳清肽的奶饮品与对照产品；样本量：54；剂量：125 mL 加乳清肽奶饮品/每日晨间；时长：2周导入期 + 12周干预
- 效应量：干预组静息血压144.1±8.6/91.0±5.5 mmHg（基线）vs 143.7±13.5/90.4±6.5 mmHg（12周）无变化；对照组反而显著下降(收缩压p=0.0431，舒张压p=0.0081)；组间各时点无差异；24h动态血压与炎症标志物无变化
- 出处：DOI [10.1007/s00394-006-0625-8](https://doi.org/10.1007/s00394-006-0625-8)；PMID [17180485](https://pubmed.ncbi.nlm.nih.gov/17180485/)
- 原文：> The daily consumption of 125 ml of a milk drink supplemented with whey peptides was not found to reduce blood pressure and/or inflammation markers in mildly hypertensive subjects, although preceding in vitro tests showed a potent ACE-inhibition.

**3. 乳清来源肽(NOP-47)急性改善健康人血管内皮功能(FMD)**

- 设计：随机安慰剂对照交叉试验，20名健康男女（25±5岁）两个血管检测日；样本量：20；剂量：5 g/日 乳清来源肽 NOP-47（或安慰剂）；时长：补充2周 + 摄入后2小时内系列测定；两期间2周洗脱
- 效应量：基线峰值FMD安慰剂7.7% vs NOP-47 7.8%；摄入后30/60/90 min NOP-47组FMD升至8.9%/9.9%/9.0%（P<0.0001，时间×试验交互）；120 min充血血流29.9±7.8%/min（P=0.008）
- 出处：DOI [10.1186/1475-2891-8-34](https://doi.org/10.1186/1475-2891-8-34)；PMID [19624856](https://pubmed.ncbi.nlm.nih.gov/19624856/)
- 原文：> Healthy men (n = 10) and women (n = 10) (25 +/- 5 y, BMI = 24.3 +/- 2.3 kg/m2) participated in two vascular testing days each preceded by 2 wk of supplementation with a single dose of 5 g/day of a novel whey-derived peptide (NOP-47) or placebo.

**4. 乳清蛋白改善肿瘤化疗患者免疫与营养状态（IgG、白蛋白、谷胱甘肽升高）**

- 设计：随机双盲对照试验，42例接受静脉化疗的癌症患者（41-63岁），泰国国家癌症研究所；样本量：42；剂量：40 g 乳清蛋白分离物(WPI) + 锌 + 硒 /日（干预组n=23）；对照为麦芽糊精口服零食（n=19）；时长：12周（基线、6周、12周评估）
- 效应量：第12周乳清蛋白组白蛋白升高2.9%、免疫球蛋白G升高4.8%（vs对照）；干预组GSH时间依赖性升高11.7%，对照组仅6.0%；营养状态评分改善
- 出处：DOI [10.1089/jmf.2017.4080](https://doi.org/10.1089/jmf.2017.4080)；PMID [29565716](https://pubmed.ncbi.nlm.nih.gov/29565716/)
- 原文：> Whey protein supplementation significantly increased albumin (2.9%) and immunoglobulin G (4.8%) levels compared to the control group at week 12.

**5. 乳清蛋白促进肌肉合成：老年男性餐后肌蛋白合成率(FSR)高于酪蛋白与酪蛋白水解物**

- 设计：随机对照试验，48名老年男性（74±1岁）随机摄入标记乳清蛋白、酪蛋白或酪蛋白水解物，结合静脉示踪剂输注；样本量：48；剂量：20 g（meal-like amount）标记乳清蛋白/酪蛋白/酪蛋白水解物；时长：餐后急性期（示踪测定期）
- 效应量：混合肌蛋白FSR：乳清0.15±0.02%/h > 酪蛋白水解物0.10±0.01%/h (P<0.05) > 酪蛋白0.08±0.01%/h (P<0.01)；峰值血浆亮氨酸与FSR正相关(r=0.66, P<0.01)
- 出处：DOI [10.3945/ajcn.110.008102](https://doi.org/10.3945/ajcn.110.008102)；PMID [21367943](https://pubmed.ncbi.nlm.nih.gov/21367943/)；注册号 [NCT00557388](https://clinicaltrials.gov/study/NCT00557388)
- 原文：> FSR values were higher after whey (0.15 ± 0.02%/h) than after casein (0.08 ± 0.01%/h; P < 0.01) and casein hydrolysate (0.10 ± 0.01%/h; P < 0.05) ingestion.

**6. 乳清蛋白分离物较胶束酪蛋白更大幅刺激老年男性静息与运动后肌原纤维蛋白合成**

- 设计：随机分组试验，健康老年男性分两组（每组n=7），单侧腿抗阻运动后摄入等氮量蛋白；样本量：14；剂量：20 g 乳清蛋白分离物 或 20 g 胶束酪蛋白（等氮）；时长：运动恢复期4小时
- 效应量：静息腿MPS乳清组高65%(P=0.002)：0.040±0.003%/h vs 酪蛋白0.024±0.002%/h；运动腿MPS 0.059±0.005%/h vs 0.035±0.002%/h (P<0.001)
- 出处：DOI [10.1017/s0007114511006271](https://doi.org/10.1017/s0007114511006271)；PMID [22289570](https://pubmed.ncbi.nlm.nih.gov/22289570/)
- 原文：> MPS in the rested leg was 65 % higher (P = 0·002) after ingestion of whey (0·040 (sem 0·003) %/h) when compared with micellar casein (0·024 (sem 0·002) %/h).

**7. 乳清蛋白剂量-反应：全身抗阻运动后40 g比20 g更大幅刺激肌蛋白合成**

- 设计：30名抗阻训练男性按瘦体重分组（LLBM n=15, HLBM n=15），随机顺序进行两次试验；样本量：30；剂量：20 g 或 40 g 乳清蛋白；时长：单次全身抗阻运动后恢复期
- 效应量：总体MPS：40 g组0.059±0.020 %·h-1 > 20 g组0.049±0.020 %·h-1 (P=0.005)；两组瘦体重水平MPS反应相似（20 g：0.048/0.051；40 g：0.059/0.059 %·h-1）
- 出处：DOI [10.14814/phy2.12893](https://doi.org/10.14814/phy2.12893)；PMID [27511985](https://pubmed.ncbi.nlm.nih.gov/27511985/)
- 原文：> Overall (groups combined), MPS was stimulated to a greater extent following ingestion of 40 g (0.059 ± 0.020%·h(-1)) compared with 20 g (0.049 ± 0.020%·h(-1); P = 0.005) of protein.

**8. 乳清蛋白而非胶原肽刺激健康老年女性急性与较长期肌蛋白合成**

- 设计：双盲平行组设计，22名健康老年女性（69±3岁，n=11/组）随机接受乳清蛋白或胶原蛋白，期间行两次单侧抗阻运动；样本量：22；剂量：30 g 乳清蛋白 或 胶原蛋白，每日两次；时长：6天（急性经[13C6]-苯丙氨酸输注；较长期经氘水摄入测定）
- 效应量：急性MPS：乳清组静息腿+0.017±0.008%/h、运动腿+0.032±0.012%/h (均P<0.01)；胶原组仅运动腿+0.012±0.013%/h；乳清优于胶原(P=0.02)；较长期MPS乳清+0.063±0.059%/d(静息)、+0.173±0.104%/d(运动)，胶原未显著高于基线
- 出处：DOI [10.1093/ajcn/nqz332](https://doi.org/10.1093/ajcn/nqz332)；PMID [31919527](https://pubmed.ncbi.nlm.nih.gov/31919527/)；注册号 [NCT03281434](https://clinicaltrials.gov/study/NCT03281434)
- 原文：> Acutely, WP increased MPS by a mean ± SD 0.017 ± 0.008%/h in the feeding-only leg (Rest) and 0.032 ± 0.012%/h in the feeding plus exercise leg (Exercise) (both P < 0.01)

**9. 乳清蛋白浓缩物+抗阻训练对活动受限老年人瘦体重/肌力的附加效应（阴性：组间无显著差异）**

- 设计：80名70-85岁活动受限成人随机接受乳清蛋白浓缩物或等热量对照，全部完成6个月渐进性高强度抗阻训练；样本量：80；剂量：40 g/日 乳清蛋白浓缩物(WPC) 或等热量对照；时长：6个月
- 效应量：瘦体重增加：WPC组1.3% vs 对照0.6%；大腿中段肌横截面积增加4.6% vs 2.9%；肌力增加16%-50%；但组间各项变化均无统计学显著差异
- 出处：DOI [10.1093/gerona/gls221](https://doi.org/10.1093/gerona/gls221)；PMID [23114462](https://pubmed.ncbi.nlm.nih.gov/23114462/)
- 原文：> Lean mass increased 1.3% and 0.6% in the WPC and control groups, respectively.

### LP-04 酪蛋白磷酸肽（有临床试验支持）

**1. 酪蛋白磷酸肽(CPP)促进人体钙吸收：米基婴儿谷物中加入CPP显著提高钙吸收总量（但分数吸收率未变）**

- 设计：随机对照临床试验，22名成年男女接受单次标记试餐（米基谷物n=11 或 全谷谷物n=11），三场合随机加0、1、2 g CPP；样本量：22；剂量：0、1、2 g CPP（1与2 g CPP分别额外提供69与138 mg钙）；米基谷物每份含481 mg Ca与1.29 mg Zn；全谷谷物含541 mg Ca与1.77 mg Zn；时长：单次试餐（whole-body retention 测定）
- 效应量：米基谷物：钙分数吸收未受CPP影响（16.0±4.0%、17.6±4.5%、15.8±4.3%），但钙吸收总量显著提高（7±19 mg、97±25 mg、98±26 mg，p=0.0004）；锌吸收亦提高(p=0.04)。全谷谷物：CPP对钙吸收百分比与总量均无影响
- 出处：DOI [10.1097/00005176-199701000-00014](https://doi.org/10.1097/00005176-199701000-00014)；PMID [9093988](https://pubmed.ncbi.nlm.nih.gov/9093988/)
- 原文：> while the total quantity of calcium absorbed was significantly improved: 7 +/- 19 mg, 97 +/- 25 mg, and 98 +/- 26 mg, respectively (p = 0.0004).

**2. CPP未能提高人体钙吸收（阴性）：CPP强化钙乳酸盐饮料的分数钙吸收反而低于单纯钙乳酸盐**

- 设计：随机交叉试验，15名成人随机顺序接受3种饮料，双标记钙稳定同位素技术测定吸收；样本量：15；剂量：饮料A：400 mg Ca（乳酸钙）；饮料B/C：400 mg Ca（乳酸钙）+ 约100 mg CPP来源钙，各含1.7 g CPP强化制剂；时长：单次饮用（3次试验，随机顺序）
- 效应量：钙吸收量A 103 mg < B 117 mg (P=0.012) < C 121 mg (P=0.002)；但因CPP制剂额外带入钙，分数吸收率B(23%)略低于A(26%)且显著(P=0.015)；作者结论CPP不适合作为改善钙营养的功能食品配料
- 出处：DOI [10.1093/ajcn/84.1.162](https://doi.org/10.1093/ajcn/84.1.162)；PMID [16825691](https://pubmed.ncbi.nlm.nih.gov/16825691/)
- 原文：> However, because the CPP preparations contributed additional calcium besides that found in the calcium lactate (drink A), fractional absorption of calcium from drink B (23%) was slightly but significantly (P = 0.015) lower than that from drink A (26%).

**3. CPP强化牛奶未显著提高人体钙吸收（阴性）；三磷酸钙强化则显著提高**

- 设计：随机对照双盲交叉研究，15名志愿者接受5种半脱脂奶饮品（含CPP奶、FOS奶、乳固形物+TCP奶、浓缩奶、对照奶），42Ca/44Ca标记；样本量：15；剂量：5种奶饮品，各饮品钙总量保持一致（通过调整体积）；CPP奶为添加酪蛋白磷酸肽的奶；时长：单次试餐（轻早餐同服）
- 效应量：对照奶与钙强化奶(MSS、CON)或FOS、CPP奶之间钙吸收无显著差异；TCP加入MSS奶的钙吸收显著高于对照奶（27.5±7.6% vs 24.5±7.3%，P=0.003）；结论：添加FOS或CPP未显著增加钙吸收
- 出处：DOI [10.1093/ajcn/83.2.310](https://doi.org/10.1093/ajcn/83.2.310)；PMID [16469989](https://pubmed.ncbi.nlm.nih.gov/16469989/)
- 原文：> Absorption of added calcium as TCP was higher than that of calcium from the control milk, but the addition of FOSs or CPPs did not significantly increase calcium absorption.

**4. 含CPP的A2 β-酪蛋白婴儿配方减少钙与脂肪酸排泄、减少钙皂形成并提高毛发铁锌含量（180名婴儿RCT的预设生化分析）**

- 设计：随机双盲临床试验的预设生化分析（同一队列，180名健康婴儿），比较A2 β-酪蛋白+高sn-2棕榈酸+CPP配方、标准牛乳配方与母乳喂养组；样本量：180；剂量：婴儿配方（A2 β-酪蛋白 + 高sn-2棕榈酸 + CPP）vs 标准牛乳配方 vs 母乳（摘要未报告配方克数/能量）；时长：摘要未报告干预时长（前次报告为同一队列临床试验）
- 效应量：相对标准牛乳配方，A2+高sn-2+CPP配方降低脂肪酸与钙排泄、减少钙脂肪酸皂形成、提高毛发铁与锌含量、降低皮质醇；上述指标与母乳喂养组无差异；前次报告该配方改善大便性状、胃肠舒适度、哭闹时间与骨密度
- 出处：DOI [10.3389/fnut.2026.1771135](https://doi.org/10.3389/fnut.2026.1771135)；PMID [41883414](https://pubmed.ncbi.nlm.nih.gov/41883414/)
- 原文：> Relative to standard cow's milk IF, the A2 β-casein, high sn-2 palmitate and CPP IF reduced fatty acid and calcium excretion, reduced calcium fatty acid soap formation, increased hair iron and zinc content, and was associated with lower cortisol levels.

### LP-05 乳铁蛋白（有临床试验支持）

**1. 早产儿迟发感染未减少（2203 人 RCT，校正 RR 0.95）**

- 设计：Randomised, placebo-controlled, multicentre trial in 37 UK hospitals (1:1; ISRCTN88261002)；样本量：2203；剂量：Enteral bovine lactoferrin 150 mg/kg per day (maximum 300 mg/day) once daily vs sucrose；时长：From randomisation (<72 h of age) until 34 weeks' postmenstrual age
- 效应量：Late-onset infection 316/1093 (29%) vs 334/1089 (31%); adjusted RR 0.95 (95% CI 0.86-1.04; p=0.233) — no reduction
- 出处：DOI [10.1016/s0140-6736(18)32221-9](https://doi.org/10.1016/s0140-6736(18)32221-9)；PMID [30635141](https://pubmed.ncbi.nlm.nih.gov/30635141/)
- 原文：> We recruited 2203 participants between May 7, 2014, and Sept 28, 2017, of whom 1099 were assigned to the lactoferrin group and 1104 to the control group. Four infants had consent withdrawn or unconfirmed, leaving 1098 infants in the lactoferrin group and 1101 in the sucrose group. Primary outcome data for 2182 infants …

**2. 早产儿迟发脓毒症减少（472 人 RCT，RR 0.34）**

- 设计：Prospective, multicentre, double-blind, placebo-controlled, randomised trial in 11 Italian tertiary NICUs (ISRCTN53107700)；样本量：472；剂量：Bovine lactoferrin 100 mg/d alone (n=153) or with L. rhamnosus GG 6×10^9 CFU/d (n=151) vs placebo (n=168)；时长：From birth until day 30 of life (day 45 for neonates <1000 g at birth)
- 效应量：Late-onset sepsis 9/153 (5.9%) with BLF and 7/151 (4.6%) with BLF+LGG vs 29/168 (17.3%) placebo; RR 0.34 (95% CI 0.17-0.70; P=.002) for BLF vs control
- 出处：DOI [10.1001/jama.2009.1403](https://doi.org/10.1001/jama.2009.1403)；PMID [19809023](https://pubmed.ncbi.nlm.nih.gov/19809023/)
- 原文：> Patients were 472 VLBW infants enrolled from October 1, 2007, through July 31, 2008, and assessed until discharge for development of sepsis. ... Incidence of late-onset sepsis was significantly lower in the BLF and BLF plus LGG groups (9/153 [5.9%] and 7/151 [4.6%], respectively) than in the control group receiving pla…

**3. 健康老年人免疫细胞应答与全身炎症改善（103 人 RCT，4 周）**

- 设计：Randomised controlled trial, 4-week intervention, healthy older adults aged ≥50 years；样本量：103；剂量：Oral lactoferrin 600 mg/d (high dose) or 200 mg/d (low dose) vs placebo；时长：4 weeks
- 效应量：97 completed; high dose increased total T cells (P=0.03) and CD4+ T cells (P=0.03), lowered RV-16-induced IL-6 (P=0.001), plasma IL-6 (P=0.004) and CRP (P=0.03); no difference in IFN-γ release
- 出处：DOI [10.1017/s000711452610631x](https://doi.org/10.1017/s000711452610631x)；PMID [41634901](https://pubmed.ncbi.nlm.nih.gov/41634901/)
- 原文：> This randomised controlled trial examined the effect of a 4-week, high-dose (Lf-High, 600 mg/d) or low-dose (Lf-Low, 200 mg/d) oral lactoferrin (Lf) intervention <i>v</i>. placebo on immune cell responses to respiratory virus, immune cell subsets and systemic inflammation. In healthy older adults (<i>n</i> 103, ≥50 yea…

**4. 腹部肥胖者内脏脂肪面积（VFA）下降（26 人，8 周）**

- 设计：Double-blind, placebo-controlled, randomised trial；样本量：26；剂量：Enteric-coated lactoferrin 300 mg/d as bovine LF vs placebo tablets；时长：8 weeks
- 效应量：VFA −14.6 cm² vs −1.8 cm² (P=0.009 by ANCOVA)
- 出处：DOI [10.1017/s0007114510002734](https://doi.org/10.1017/s0007114510002734)；PMID [20691130](https://pubmed.ncbi.nlm.nih.gov/20691130/)
- 原文：> Using a double-blind, placebo-controlled design, Japanese men and women (n 26; aged 22-60 years) with abdominal obesity (BMI>25 kg/m2, and visceral fat area (VFA)>100 cm2) consumed eLF (300 mg/d as bovine LF) or placebo tablets for 8 weeks. Measurement of the total fat area, VFA and subcutaneous fat area from computed …

### LP-06 大豆肽（临床证据有限）

**1. 「12 项 RCT／761 人，收缩压 −3.28 mmHg」：食物蛋白来源肽降压 meta 分析，纳入 12 项随机双盲试验、共 761 人**

- 设计：meta-analysis of 12 RCTs（原文：all 12 … randomized and double blind）；样本量：761；剂量：各试验异质：如 IPP+VPP 50 mg/d（发酵乳）、IPP+VPP 1.5/1.9 mg/d（片剂）、酪蛋白水解物 1 g/d、鸡蛋蛋白水解物 2–3 g/d、鸡胶原水解物 4.4 g/d、米糠肽 LRA 43 μg/d 等；时长：1–12 周（各试验）
- 效应量：SBP −3.28 mmHg（95% CI −4.54 ~ −2.03，p < 0.001）；DBP −1.82 mmHg（95% CI −3.46 ~ −0.18，p = 0.03）
- 出处：DOI [10.3390/foods10102316](https://doi.org/10.3390/foods10102316)；PMID [34681364](https://pubmed.ncbi.nlm.nih.gov/34681364/)
- 原文：> the pooled effect of peptide intervention for systolic blood pressure (SBP) and diastolic blood pressure (DBP) was -3.28 mmHg (95% CI: -4.54, -2.03, p < 0.001) and -1.82 mmHg (95% CI: -3.46, -0.18, p = 0.03), respectively.

**2. 该 12 项 RCT 中无一使用大豆肽（8 项乳蛋白肽、2 项鸡蛋蛋白肽、1 项鸡胶原肽、1 项米糠肽；2 项豆类肽试验被排除）**

- 设计：meta-analysis, included-trial source audit；样本量：761；剂量：—（见上条）；时长：1–12 周（各试验）
- 效应量：12 项纳入试验中 0 项使用大豆肽；正文仅两处提及 soy，均非纳入试验（一处为背景中的 soy isoflavones，一处为被排除的 Liu 2013 大豆蛋白+异黄酮试验）
- 出处：DOI [10.3390/foods10102316](https://doi.org/10.3390/foods10102316)；PMID [34681364](https://pubmed.ncbi.nlm.nih.gov/34681364/)
- 原文：> In total, the 12 reported trials included 761 participants. ... For the intervention of each study, milk-protein-derived peptides were used in eight studies, egg protein-derived bioactive peptides were used in two trials, and a chicken collagen-derived peptide was used in one study. Only one study used plant-derived pe…

**3. 31 人 8 周（三盲、安慰剂对照交叉）lunasin 富集大豆提取物 335 mg/d，总胆固醇 −0.1 mmol/L（95%CI −0.28~0.03，无统计学意义）**

- 设计：triple-blind, placebo-controlled crossover RCT（两期各 8 周，间隔 3 周洗脱）；样本量：31；剂量：lunasin-enriched soy extract 335 mg/d；时长：8 周/期（交叉，两期）
- 效应量：总胆固醇 −0.1 mmol/L，95% CI [−0.28, 0.03]；LDL-C −0.07 mmol/L [−0.2, 0.06]；试验整体对血脂、血糖、血压、BMI、腰围均无显著改变
- 出处：DOI [10.1080/19390211.2019.1577937](https://doi.org/10.1080/19390211.2019.1577937)；PMID [30955400](https://pubmed.ncbi.nlm.nih.gov/30955400/)；注册号 [NCT02490683](https://clinicaltrials.gov/study/NCT02490683)
- 原文：> In a triple-blind, placebo-controlled crossover study, 31 participants (female: 19, male: 12, mean age 61 ± 9.9 years) were randomized to an 8-week treatment of lunasin-enriched soy extract (335mg/d) or placebo. ... There were nonsignificant reductions in cardiometabolic risk factors with treatment: total cholesterol -…

### LP-08 大米肽（有临床试验支持）

**1. 轻度血压升高者收缩压下降（100 人 RCT，LRA 43 µg/日×12 周，p=0.0497）**

- 设计：Double-blind, randomised, placebo-controlled trial (50/50; 87 completed)；样本量：100；剂量：Four test tablets/day providing 43 µg LRA (rice bran supplement containing processed rice bran) vs four placebo tablets；时长：12 weeks
- 效应量：SBP at 12 weeks significantly lower than placebo (p=0.0497); no serious adverse events; 87 participants completed
- 出处：DOI [10.3390/nu11040726](https://doi.org/10.3390/nu11040726)；PMID [30925824](https://pubmed.ncbi.nlm.nih.gov/30925824/)
- 原文：> One hundred individuals with high-normal blood pressure or grade 1 hypertension were recruited to participate in this double-blind, randomized, placebo-controlled study. Participants were randomly allocated to the placebo group (<i>n</i> = 50) or the test group (n = 50). Each group took four test tablets (43 μg LRA/day…

### LP-09 小麦谷蛋白肽（临床已证实）

**1. 含水解小麦蛋白的洗面皂引起 WDEIA 集中发生（病例系列：61 人使用，35 人有症状，18 人 SPT 阳性）**

- 设计：Retrospective case series at a single hospital；样本量：61；剂量：Glupearl 19S (acid-hydrolyzed wheat protein) in facial soap; skin prick test with 0.01% solution
- 效应量：61 HWP-soap users; 35 had urticaria/anaphylaxis after wheat-containing food; 18/35 SPT-positive; 9 HWP-WDEIA; 4 food-dependent anaphylaxis
- 出处：DOI [10.1111/ijd.12767](https://doi.org/10.1111/ijd.12767)；PMID [26096789](https://pubmed.ncbi.nlm.nih.gov/26096789/)
- 原文：> Sixty-one patients who had used HWP-containing facial soap visited our hospital. Thirty-five of these experienced urticaria or anaphylaxis after consuming wheat-containing food. ... Eighteen of the 35 patients tested positive to 0.01% Glupearl 19S solution. ... Among the patients who tested positive to Glupearl 19S on …

**2. HWP-WDEIA 患者 IgE 结合 α/β-、γ-、ω1,2-醇溶蛋白，γ-醇溶蛋白引起组胺释放（22 人血清；8/11）**

- 设计：Human serum immunoblot and basophil histamine-release study (ex vivo)；样本量：22
- 效应量：IgE from HWP-WDEIA bound α/β-, γ- and ω1,2-gliadin; recombinant γ-gliadin induced significant histamine release in 8/11 patients; deamidated peptide bound IgE more strongly
- 出处：DOI [10.2332/allergolint.13-oa-0561](https://doi.org/10.2332/allergolint.13-oa-0561)；PMID [23963475](https://pubmed.ncbi.nlm.nih.gov/23963475/)
- 原文：> Sera were obtained from 22 patients with HWP-sensitized WDEIA. ... Immunoblot analysis showed that IgE antibodies (Abs) from HWP-WDEIA bound to α/β-, γ- and ω1,2-gliadin. Recombinant γ-gliadin induced significant histamine release from basophils in eight of 11 patients with HWP-WDEIA.

**3. 33 残基肽逃过消化并激活乳糜泻患者 T 细胞（14/14 细胞系）**

- 设计：In vitro/in vivo peptide characterization with gut-derived human T cell lines；样本量：14
- 效应量：33-mer stable to gastric, pancreatic and brush-border proteases; potent inducer of T cell lines from 14/14 celiac patients
- 出处：DOI [10.1126/science.1074129](https://doi.org/10.1126/science.1074129)；PMID [12351792](https://pubmed.ncbi.nlm.nih.gov/12351792/)
- 原文：> A 33-mer peptide was identified that has several characteristics suggesting it is the primary initiator of the inflammatory response to gluten in Celiac Sprue patients. ... It was a potent inducer of gut-derived human T cell lines from 14 of 14 Celiac Sprue patients.

**4. HWP 洗面皂相关 WDEIA：36 例中 30 例仅用一种 HWP 皂；麸质特异性 IgE 高于 ω-5 醇溶蛋白**

- 设计：Retrospective clinical study at Hiroshima University Hospital (January 2010-June 2011)；样本量：36
- 效应量：30/36 used only one type of HWP-soap; gluten-specific IgE higher than omega-5 gliadin (P<0.05); all HWP-WDEIA positive in histamine release test
- 出处：DOI [10.2332/allergolint.13-oa-0553](https://doi.org/10.2332/allergolint.13-oa-0553)；PMID [23880617](https://pubmed.ncbi.nlm.nih.gov/23880617/)
- 原文：> Among 36 patients with WDEIA, 30 patients had used only one type of HWP-soap. ... The levels of gluten-specific IgE were higher than those of omega-5 gliadin in patients with HWP-WDEIA (P < 0.05, One-way ANOVA).

### LP-10 Lunasin（临床证据有限）

**1. 31 人 8 周三盲交叉试验：lunasin（富集大豆提取物 335 mg/d）总胆固醇 −0.1 mmol/L，95%CI −0.28~0.03（不显著）**

- 设计：triple-blind, placebo-controlled crossover RCT（每期 8 周，间隔 3 周洗脱）；样本量：31；剂量：lunasin-enriched soy extract 335 mg/d；时长：8 周/期（交叉两期）
- 效应量：总胆固醇 −0.1 mmol/L，95% CI [−0.28, 0.03]；无统计学意义；同研究 LDL-C −0.07 mmol/L [−0.2, 0.06]
- 出处：DOI [10.1080/19390211.2019.1577937](https://doi.org/10.1080/19390211.2019.1577937)；PMID [30955400](https://pubmed.ncbi.nlm.nih.gov/30955400/)；注册号 [NCT02490683](https://clinicaltrials.gov/study/NCT02490683)
- 原文：> There were nonsignificant reductions in cardiometabolic risk factors with treatment: total cholesterol -0.1mmol/L, 95% CI [-0.28, 0.03]; LDL cholesterol -0.07mmol/L, 95% CI [-0.2, 0.06]

### LP-11 玉米肽（有临床试验支持）

**1. 辞条称玉米肽有降压人体试验 —— 未获支持：Europe PMC / PubMed / ClinicalTrials.gov 均无任何玉米肽（corn peptide / zein hydrolysate）降压人体研究；检索到的降压证据全部为 SHR 大鼠（PMID 9089482、8866258、39479630）或体外 ACE 抑制（PMID 26422315）**

- 设计：Randomized, double-blind, placebo-controlled trial (9 weeks; corn peptides n=53, whey protein n=54, corn starch placebo n=54); endpoint = alcoholic liver injury, lipid profile, oxidative stress — 未测量血压；样本量：161；剂量：2 g twice daily (4 g/d corn peptides)；时长：9 weeks
- 效应量：玉米肽 4 g/d 9 周显著降低 TC、TG、ALT、AST、MDA、TNF-α 并升高 SOD、GSH-Px；全文及 MeSH 均无血压结局（MeSH: Liver Diseases, Alcoholic; Lipids; Oxidative Stress），不能作为降压声明依据
- 出处：DOI [10.1186/1476-511x-13-192](https://doi.org/10.1186/1476-511x-13-192)；PMID [25494594](https://pubmed.ncbi.nlm.nih.gov/25494594/)
- 原文：> A 9-week, randomized, double-blind, placebo-controlled study was conducted between September 2011 and August 2012 to assess the hepatoprotective effect of CPs. A total of 161 men were randomized to receive CPs (n=53), whey protein (n=54), or corn starch placebo (n=54) at the same dose of 2 g twice daily.

### LP-13 胶原蛋白肽（有临床试验支持）

**1. 胶原蛋白肽改善皮肤水分与真皮密度（东亚女性，5 g/d，84 天）**

- 设计：Double-blind, randomized, placebo-controlled trial (85 healthy women 43-65 y; standardized face cream 28 d run-in)；样本量：85；剂量：5 g/day collagen peptides (placebo: maltodextrin 5 g/day)；时长：84 days
- 效应量：第 84 天真皮密度与皮肤水分较安慰剂组显著改善；皮肤弹性、皱纹可见度、指甲颜色、整体美感在 CP 组 28 天内即出现改善
- 出处：DOI [10.1111/jocd.16458](https://doi.org/10.1111/jocd.16458)；PMID [39143887](https://pubmed.ncbi.nlm.nih.gov/39143887/)
- 原文：> Eighty-five healthy women, aged from 43 to 65 years old, were randomly assigned to the collagen supplement (CP, 5 g) or placebo (maltodextrin, 5 g) group. ... After 84 days, a significant improvement of dermis density and skin moisture was observed in the collagen peptides group compared to the placebo group.

**2. 生物活性胶原蛋白肽改善皮肤水分、TEWL、真皮密度（77 名女性，5000 mg/d，12 周 + 4 周洗脱，效果维持）**

- 设计：Randomized, double-blind, placebo-controlled trial (77 healthy female participants)；样本量：77；剂量：5000 mg/day bioactive collagen peptides (BCP)；时长：12 weeks + 4-week washout
- 效应量：12 周后 BCP 组真皮密度、皮肤水分、TEWL 较安慰剂显著改善（p < 0.05），洗脱期维持；真皮厚度增加，表皮无显著变化
- 出处：DOI [10.1111/jocd.70565](https://doi.org/10.1111/jocd.70565)；PMID [41311286](https://pubmed.ncbi.nlm.nih.gov/41311286/)；注册号 [NCT06847035](https://clinicaltrials.gov/study/NCT06847035)
- 原文：> A randomized, double-blind, placebo-controlled trial was conducted involving 77 healthy female participants aged. Subjects received either 5000 mg/day of BCP or placebo for 12 weeks, followed by a 4-week washout period. ... BCP significantly improved dermal density, hydration, and TEWL compared to placebo after 12 week…

**3. 特定胶原蛋白肽减轻下肢日常活动关节不适（182 人，5 g/d，12 周）**

- 设计：Randomized controlled trial (182 healthy men and women >18 y with functional knee and hip pain; physician- and participant-rated 10-point NRS)；样本量：182；剂量：5 g/day specific collagen peptides (CP-G) vs placebo (P-G)；时长：12 weeks
- 效应量：静息痛 p = 0.018、行走痛 p = 0.032（医师评估）；爬楼痛 p = 0.040、下跪痛 p < 0.001（受试者自评）；下蹲受限 p = 0.014
- 出处：DOI [10.3390/ijerph21060687](https://doi.org/10.3390/ijerph21060687)；PMID [38928934](https://pubmed.ncbi.nlm.nih.gov/38928934/)
- 原文：> A total of 182 participants were randomly assigned to receive either 5 g of specific collagen peptides (CP-G) or a placebo (P-G). ... The intake of 5 g SCP over 12 weeks significantly reduced pain at rest (p = 0.018) and during walking (p = 0.032) according to the physician's evaluation. Participants in the CP-G also r…

**4. 低分子量胶原蛋白肽改善膝骨关节炎 WOMAC 疼痛与功能（80 人，3000 mg/d，180 天）**

- 设计：Double-blind, randomized, placebo-controlled trial (80 adults 40-75 y, Kellgren-Lawrence grade I/II knee OA)；样本量：80；剂量：3,000 mg/day low-molecular-weight collagen peptides (LMCP)；时长：180 days
- 效应量：WOMAC 疼痛 −1.90 ± 4.14 vs 安慰剂 0.61 ± 3.97（p = 0.006）；WOMAC 身体功能 −4.10 ± 9.64 vs 0.71 ± 6.47（p = 0.035）；WOMAC 总分 −6.24 ± 14.69 vs −0.45 ± 9.08（p = 0.028）；关节间隙宽度与炎症标志物无显著变化
- 出处：DOI [10.3389/fnut.2025.1644899](https://doi.org/10.3389/fnut.2025.1644899)；PMID [40977985](https://pubmed.ncbi.nlm.nih.gov/40977985/)；注册号 KCT0005507
- 原文：> In this double-blind, randomized, placebo-controlled trial, 80 adults aged 40-75 with Kellgren-Lawrence (KL) grade I or II OA received either 3,000 mg/day LMCP or a placebo for 180 days. ... LMCP supplementation significantly reduced WOMAC pain compared to the placebo (-1.90 ± 4.14 vs. 0.61 ± 3.97; p = 0.006).

### LP-14 咪唑二肽（肌肽/鹅肌肽）（有临床试验支持）

**1. 肌肽补充对体力耐力的影响（299 人，2 g/d，安慰剂对照 RCT；仅男性/<40 岁亚组获益，握力无改善）**

- 设计：Placebo-controlled randomized clinical trial (299 participants; hand grip strength, bilateral calf raise, 2-min step test, gait speed)；样本量：299；剂量：2 g/day carnosine capsules；时长：12 weeks (assessments at baseline, ~6 weeks, 12 weeks)
- 效应量：第 6 周 <40 岁组双侧提踵至力竭次数显著增加（p = 0.018）；第 12 周 >40 岁男性 2 分钟踏步数显著增加（p = 0.010），全部男性呈趋势（p = 0.06）；其余体能指标及握力均无显著差异
- 出处：DOI [10.1080/15502783.2026.2679716](https://doi.org/10.1080/15502783.2026.2679716)；PMID [42308284](https://pubmed.ncbi.nlm.nih.gov/42308284/)
- 原文：> We conducted a placebo-controlled clinical trial in which 299 participants were randomized to consume either placebo or carnosine-containing capsules (2 g per day). ... At Visit-3 we observed a statistically significant (p = 0.018) increase in the calf raise measure (number of bi-lateral flexions to exhaustion) for tho…

**2. 肌肽对认知功能的影响（糖尿病前期/控制良好 T2DM，49 人，2 g/d，14 周）——阴性结果**

- 设计：Secondary analysis of a double-blind randomised controlled trial (49 adults randomized, 42 completed; DSST, Stroop, TMT A/B, CANTAB)；样本量：49；剂量：2 g/day carnosine vs identical placebo；时长：14 weeks
- 效应量：14 周后肌肽组与安慰剂组在任何认知指标的变化值及随访值上均无差异（Stroop、DSST、TMT A/B、CANTAB 均 p > 0.05）；校正基线认知、糖尿病状态、教育程度、年龄或性别交互后结论不变
- 出处：DOI [10.3390/ph18050630](https://doi.org/10.3390/ph18050630)；PMID [40430451](https://pubmed.ncbi.nlm.nih.gov/40430451/)
- 原文：> This is a secondary analysis of a double-blind randomised controlled trial (RCT), whereby 49 adults with prediabetes or early-stage well-controlled T2DM were randomised to receive 2 g of carnosine or identical placebo daily for 14 weeks. ... After the 14-week supplementation period, there were no differences between ca…

### LP-15 蛋清肽（有临床试验支持）

**1. 蛋清蛋白水解物 NWT-03 降压人体试验：轻度高血压者 2 g/d 显著降低日间与 36 h 收缩压/舒张压**

- 设计：Randomized, double-blind, placebo-controlled crossover dose-finding study (NWT-03 1/2/5 g vs placebo, 7 d per arm, 5-d washout; 24-h ambulatory BP)；样本量：92；剂量：NWT-03（蛋清蛋白水解物）1 g、2 g 或 5 g/d；时长：每剂量期 7 天，期间 5 天洗脱
- 效应量：轻度高血压者：2 g 使日间 SBP −7.9 mmHg (P=0.006)、日间 DBP −4.2 mmHg (P=0.009)、36 h SBP −6.9 mmHg (P=0.015)、36 h DBP −3.5 mmHg (P=0.035)；5 g 使夜间 SBP −14.8 mmHg (P=0.008)、夜间 DBP −8.4 mmHg (P=0.020)；无剂量反应关系，作者提示需谨慎解释
- 出处：DOI [10.1017/S0007114517000836](https://doi.org/10.1017/S0007114517000836)；PMID [28485264](https://pubmed.ncbi.nlm.nih.gov/28485264/)
- 原文：> In mild-hypertensive subjects, 2 g NWT-03 significantly decreased daytime SBP (7·9 mmHg; P=0·006), daytime DBP (4·2 mmHg; P=0·009), 36-h SBP (6·9 mmHg; P=0·015) and 36-h DBP (3·5 mmHg; P=0·035) compared with placebo subjects. In addition, in mild-hypertensive subjects, 5 g NWT-03 significantly decreased night-time SBP …

**2. 蛋清卵白蛋白水解物 3 g/d 对血压无显著影响（阴性人体 RCT）**

- 设计：Randomized, double-blind, placebo-controlled crossover trial (egg ovalbumin-derived protein hydrolysate 3 g/d vs placebo 3 g/d, two 6-week periods, 3-week washout)；样本量：75；剂量：卵白蛋白来源蛋白水解物 3 g/d（安慰剂 3 g/d）；时长：2 × 6 周（洗脱 3 周）
- 效应量：办公室血压、中心血压、动脉僵硬度（cfPWV/PWA）、血脂与血糖均无显著组间差异（P>0.05）；纳入分析 65 人，平均 SBP 135.1 ± 11 mmHg
- 出处：DOI [10.1007/s00394-018-1832-9](https://doi.org/10.1007/s00394-018-1832-9)；PMID [30284065](https://pubmed.ncbi.nlm.nih.gov/30284065/)
- 原文：> Mean office and central BP and arterial stiffness (assessed by carotid-femoral pulse wave velocity (cfPWV) or pulse wave analysis (PWA)) did not change over time and no significant differences were observed between the egg protein hydrolysate and placebo groups (P > 0.05). Similarly, no significant effects of this egg …

**3. 两项 NWT-03 RCT 汇总（Meta 分析）：对收缩压无显著影响（+0.5 mmHg）**

- 设计：Systematic review and meta-analysis of RCTs (random-effects; 30 RCTs, n=1938; NWT-03 SBP pooling = 2 RCTs: Plat 2017, Lucey 2019)；样本量：2；剂量：NWT-03 1–5 g/d 与 3 g/d（两项试验剂量不同）；时长：7 天/期 与 2 × 6 周
- 效应量：NWT-03 收缩压合并 MD +0.5 mmHg (95% CI −1.8 to +2.7; I²=0%)，无统计学意义；作者归因于 Plat 2017 亚组降压与 Lucey 2019 阴性结果冲突
- 出处：DOI [10.3390/nu18071054](https://doi.org/10.3390/nu18071054)；PMID [41978105](https://pubmed.ncbi.nlm.nih.gov/41978105/)
- 原文：> Two RCTs [ 14 , 40 ] evaluated the effect of NWT-03 egg protein hydrolysate on SBP ... The pooled MD was +0.5 mmHg (95% CI: −1.8 to +2.7; I 2 = 0%), indicating no statistically significant effect on BP ( Figure 4 ). The null result reflects the conflicting findings between Plat et al.’s [ 14 ] dose-finding trial, which…
- **待复核**：该引句未能在抓到的正文中逐字命中，可能因付费墙或无全文，数字需人工复核。

### LP-16 丝肽（有临床试验支持）

**1. 丝肽 Sil-Q1 人体 RCT：增强 NK 细胞活性与 IL-12（免疫方向，非皮肤/血糖）**

- 设计：Randomized, double-blind, placebo-controlled parallel trial (1:1), Korean adults；样本量：130；剂量：Sil-Q1（丝肽）7.5 g/d 或安慰剂；时长：8 周
- 效应量：各效靶比（10:1、5:1、2.5:1、1.25:1）NK 细胞毒活性在 8 周时显著升高；组间变化值在 10:1、5:1、2.5:1 有显著差异；IL-12 显著升高且组间变化值更大
- 出处：DOI [10.3390/nu13092930](https://doi.org/10.3390/nu13092930)；PMID [34578808](https://pubmed.ncbi.nlm.nih.gov/34578808/)
- 原文：> A total of 130 subjects were randomly assigned (1:1) to consume either 7.5 g of SQ or placebo for 8 weeks. ... Comparing the NK cell cytotoxicity values at T0 and T8 within each group, the cytotoxicity at all effector cell (E) to target cell (T) ratios of 10:1, 5:1, 2.5:1, and 1.25:1 was significantly increased in the …

**2. 丝素酶解物（FPEH，商品名 Cera-Q/BF-7）人体 RCT：3 周改善记忆商（MQ），剂量相关**

- 设计：Randomized, double-blind, placebo-controlled dose-response trial (4 arms of 19; healthy adults 28–92 y)；样本量：76；剂量：FPEH（丝素酶解物）0（安慰剂，糊精）、280、400、600 mg/d，分两次；时长：3 周（21 天）
- 效应量：MQ、学习梯度、记忆词数、提取效率、绘图/回忆分数呈剂量依赖性升高；最佳剂量 400 或 600 mg（依终点而定）；>280 mg/d 3 周即显著改善，400–600 mg/d 出现平台
- 出处：DOI [10.3390/nu10020233](https://doi.org/10.3390/nu10020233)；PMID [29462997](https://pubmed.ncbi.nlm.nih.gov/29462997/)
- 原文：> A total of 76 subjects was recruited for the study and were randomized into 4 groups of 19 individuals. ... The groups of subjects orally consumed either the placebo, or 280, 400 or 600 mg of the purified, specifically prepared, proprietary FPEH daily, in two divided doses, morning and evening without regard to meals, …
- **待复核**：该引句未能在抓到的正文中逐字命中，可能因付费墙或无全文，数字需人工复核。

**3. 丝源丝胶/丝素混合发酵饮料人体 RCT：排便次数改善（非皮肤/血糖）**

- 设计：Randomized, double-blind, placebo-controlled parallel-group trial (Hiroshima University, Jun–Oct 2022)；样本量：50；剂量：含丝胶/丝素混合物（S/F-M）的发酵饮料 100 mL/d（BM32-1 发酵）；时长：12 周
- 效应量：试验组平均排便次数较基线增加 1.4 倍，与安慰剂组相比有显著差异；粪便 Enterococcus、Clostridium 相对丰度显著增加
- 出处：DOI [10.12938/bmfh.2023-102](https://doi.org/10.12938/bmfh.2023-102)；PMID [38966048](https://pubmed.ncbi.nlm.nih.gov/38966048/)；注册号 UMIN000047859
- 原文：> The trial was conducted at Hiroshima University from June to October 2022 as a double-blind, placebo-controlled, randomized parallel-group comparative study with 50 eligible subjects (aged 23-71) who had an average defecation frequency of less than 5 times per week. ... After the 12 weeks of the clinical trial period, …

**4. 丝胶低聚肽（SDO）人体 RCT：8 周 0.9/1.8 g/d 对空腹血糖无不良影响（安全性/耐受性）**

- 设计：Phase 0 randomized, double-blind, placebo-controlled trial (1:1:1), healthy adults；样本量：42；剂量：丝胶低聚肽（SDO）0.9 g/d 或 1.8 g/d，或安慰剂；时长：8 周
- 效应量：无严重不良事件，主要临床指标均在正常范围且组间无显著差异（p>0.05）；对空腹血糖、血脂、系统性氧化应激无不良影响；41 人（97.6%）完成
- 出处：DOI [10.3390/foods15132405](https://doi.org/10.3390/foods15132405)；PMID [42450525](https://pubmed.ncbi.nlm.nih.gov/42450525/)
- 原文：> No adverse effects on fasting blood glucose, lipid profiles or systemic oxidative stress were observed after SDOs supplementation.

**5. 丝胶外用（局部）人体 RCT：改善皮肤水合、屏障、弹性与表面纹理（非口服丝肽）**

- 设计：Randomized, double-blinded, vehicle-controlled, split-face study, 40 women aged 40–70；样本量：40；剂量：Gold Silk Sericin（丝胶）/烟酰胺/Signaline 复合物外用；时长：8 周
- 效应量：与溶媒对照相比，角质层水合、屏障功能、弹性与表面纹理均有显著单变量改善（P<0.05）
- 出处：DOI [10.1111/ics.12237](https://doi.org/10.1111/ics.12237)；PMID [25940759](https://pubmed.ncbi.nlm.nih.gov/25940759/)
- 原文：> The GSS complex produced significant single-variable (P < 0.05) improvements in SC hydration, barrier function, elasticity and surface topography compared with the Vehicle control.

### LP-17 弹性蛋白肽（仅临床前研究）

**1. Oral consumption of Bonito fish-derived elastin peptide (VGPG Elastin) improves biophysical properties of aging skin: wrinkles, hydration, melanin index.**

- 设计：Randomized, double-blinded, placebo-controlled study; healthy adult participants (Asian, Korea), N = 100 randomly assigned (elastin peptide vs placebo)；样本量：100；剂量：100 mg Bonito elastin peptide (VGPG Elastin) per test product；时长：12 weeks (measured at baseline and 4, 8, 12 weeks)
- 效应量：Average skin roughness, maximum peak-to-valley values, maximum peak height of the wrinkle, maximum valley depth of the wrinkle, average maximum height of the wrinkle, and eye wrinkle volume improved considerably vs placebo after 12 weeks; skin hydration enhanced; melanin index significantly lower than placebo; no adverse events related to test product.
- 出处：DOI [10.1111/srt.13634](https://doi.org/10.1111/srt.13634)；PMID [38481080](https://pubmed.ncbi.nlm.nih.gov/38481080/)
- 原文：> Healthy adult participants (N = 100) were randomly assigned to receive a test product containing 100 mg of Bonito elastin peptide (VGPG Elastin) or placebo. ... Skin hydration was enhanced, and the melanin index was significantly lower in the test group than in the placebo group. No participant experienced adverse even…

### LP-18 胎盘肽（有临床试验支持）

**1. 猪胎盘肽（Placenderm®）口服 12 周人体 RCT：改善皱纹深度、黑色素指数、红斑指数、TEWL，提升水合/弹性/光泽**

- 设计：Randomized, double-blind, placebo-controlled trial; participants 35–60 y with dry skin and visible periorbital wrinkles；样本量：90；剂量：猪胎盘肽（Placenderm®）每日两次（摘要未给克数）；时长：12 周（第 4、8、12 周评估）
- 效应量：与安慰剂比：皱纹深度、黑色素指数、红斑指数、TEWL 显著降低；水合、弹性、光泽显著改善；无不良事件
- 出处：DOI [10.1016/j.ctim.2025.103271](https://doi.org/10.1016/j.ctim.2025.103271)；PMID [41138781](https://pubmed.ncbi.nlm.nih.gov/41138781/)
- 原文：> Ninety participants aged 35-60 with dry skin and visible periorbital wrinkles were randomly assigned to receive either PPP or a placebo twice daily for 12 weeks. ... Compared to the placebo group, the PPP group showed significant reductions in wrinkle depth, melanin index, erythema index, and TEWL, alongside notable im…

**2. 马胎盘提取物口服 4 周人体 RCT：抑制 UV 相关黑色素指数升高**

- 设计：Randomized, double-blind, placebo-controlled trial; healthy women 30–59 y；样本量：29；剂量：马胎盘提取物 220 mg/d（含安慰剂对照）；时长：4 周
- 效应量：安慰剂组黑色素指数显著升高，马胎盘组无变化，组间变化模式有显著差异；皮肤水合与 TEWL 组间无显著差异
- 出处：DOI [10.1002/hsr2.522](https://doi.org/10.1002/hsr2.522)；PMID [35224222](https://pubmed.ncbi.nlm.nih.gov/35224222/)
- 原文：> The melanin index was significantly increased in the placebo group, whereas it remained unchanged in the equine placenta group. The pattern of melanin index change was significantly different due to intake or no intake of equine placenta supplements over 4 weeks.

**3. 猪胎盘提取物口服 12 周人体 RCT：降低总情绪紊乱（TMD）评分（情绪方向）**

- 设计：Randomized, double-blind, placebo-controlled study (12 weeks), Japanese adults 20–65 y with TMD 40–75；剂量：猪胎盘提取物（pPE）或马胎盘提取物（ePE），经酶解制备；时长：12 周
- 效应量：pPE 组 TMD 评分及 Anger-Hostility、Confusion-Bewilderment、Vigor-Activity、Friendliness 分项较安慰剂显著改善；ePE 组 TMD 无显著改善；次要终点均无显著差异（摘要未报告各组 n）
- 出处：DOI [10.3389/fnut.2025.1570736](https://doi.org/10.3389/fnut.2025.1570736)；PMID [40771219](https://pubmed.ncbi.nlm.nih.gov/40771219/)；注册号 UMIN000053020
- 原文：> The pPE group showed significant reductions in TMD scores and improvements in Anger-Hostility, Confusion-Bewilderment, Vigor-Activity, and Friendliness subscales compared to the placebo group. In contrast, no significant improvement in TMD was observed in the ePE group compared to the placebo group.

**4. 胎盘多肽注射液中国上市后大规模真实世界安全性研究：3000 例，ADR 率 0.03%**

- 设计：Hospital-based centralized monitoring (post-marketing safety re-evaluation), 3 medical institutions；样本量：3000；剂量：胎盘多肽注射液，单次剂量 >4 mL 占 98.34%；时长：中位用药 7 天
- 效应量：仅 1 例（>60 岁黑色素瘤患者）报告眩晕为 ADR；ADR 率 0.03%，支持其安全性
- 出处：DOI [10.3389/fphar.2025.1541005](https://doi.org/10.3389/fphar.2025.1541005)；PMID [40103593](https://pubmed.ncbi.nlm.nih.gov/40103593/)
- 原文：> A hospital-based centralized monitoring system tracked 3,000 patients receiving placental polypeptide injections across three medical institutions. ... One case of vertigo was reported as an ADR in a patient aged >60 years who had melanoma. ... The ADR rate was 0.03%, confirming the favorable safety profile of placenta…

### LP-20 沙丁鱼肽（有临床试验支持）

**1. 沙丁鱼肽（VY，Valyl-Tyrosine）人体 RCT：轻度高血压者 3 mg VY 每日两次 4 周，SBP −9.3 / DBP −5.2 mmHg**

- 设计：Randomized, double-blind, placebo-controlled trial; 29 volunteers with high-normal BP or mild essential hypertension；样本量：29；剂量：100 mL 饮料含 VY 3 mg，每日两次（对照为安慰剂饮料）；时长：4 周（前置 3 周对照期，后接 4 周恢复期）
- 效应量：VY 组第 1 周 SBP/DBP 降 9.7/5.3 mmHg（P<0.001），第 4 周降 9.3/5.2 mmHg（P<0.001）；安慰剂组无变化；恢复期血压渐回升；无不良反应
- 出处：DOI [10.1038/sj.jhh.1001065](https://doi.org/10.1038/sj.jhh.1001065)；PMID [10962520](https://pubmed.ncbi.nlm.nih.gov/10962520/)
- 原文：> A randomised double-blind placebo-controlled study was carried out on 29 volunteers. A 100-ml drink containing 3 mg of VY and a 100-ml placebo drink were prepared. ... At 3 weeks of the control (C) period, a VY- or P-drink was administered twice a day for 4 weeks in the experimental (E) period and during the 4-week rec…

### LP-21 鲣鱼寡肽（有临床试验支持）

**1. 鲣鱼寡肽（Katsuobushi oligopeptide, KO；含 LKPNM/LKP）在临界及轻度高血压人群中具有降压人体试验证据**

- 设计：double-blind, randomized, cross-over study (human); preceding arm in SHR；样本量：61；剂量：S-type KO 1.5 g/day（原版 KO 为 3 g/day）；时长：交叉对照（两次给药期，各期时长摘要未给出）
- 效应量：S-type KO 显示降压活性且无副作用；摘要未给出 mmHg 数值。LKPNM 在 KO 中含量 0.17% (w/w)，为 ACE 抑制肽（IC50 2.4 μmol/L），在体内被 ACE 水解为活性更强的 LKP（IC50 0.32 μmol/L）
- 出处：DOI [10.1016/S0271-5317(01)00333-5](https://doi.org/10.1016/S0271-5317(01)00333-5)
- 原文：> In a human study, the antihypertensive effects of 1.5 g/day of S-type KO were monitored against a placebo in a double-blind, randomized, cross-over study in 61 borderline and mildly hypertensive subjects. S-type KO showed antihypertensive activity without any side-effects. ... LKPNM (IC50 = 2.4 μmol/L) is hydrolyzed in…
- **待复核**：该引句未能在抓到的正文中逐字命中，可能因付费墙或无全文，数字需人工复核。

**2. 鲣鱼（柴鱼）制品人群降压证据：干燥鲣鱼高汤（dried-bonito broth, katsuo-bushi dashi）老年人随机交叉试验降低收缩压**

- 设计：randomized cross-over human trial（干预与对照各 1 个月，中间 1 个月洗脱；非盲法水对照）；样本量：27；剂量：干燥鲣鱼高汤 125 mL×2 包/日（每包蛋白 2.3 g、钠 77 mg；含酱油 0.7 wt%）；时长：1 个月/期 × 2 期
- 效应量：DBB 期 SBP 变化 −6.4 ± 17.1 mmHg，对照（水）期 +3.3 ± 15.9 mmHg，p = 0.037
- 出处：DOI [10.3164/jcbn.2008061](https://doi.org/10.3164/jcbn.2008061)；PMID [19015752](https://pubmed.ncbi.nlm.nih.gov/19015752/)
- 原文：> From the result that the change in systolic blood pressure (SBP) during the ingestion of dried-bonito broth (−6.4± 17.1 mmHg) is significantly lower than that during water ingestion (3.3±15.9 mmHg) (p=0.037), it is considered that the dried-bonito broth is effective to lower SBP in elderly subjects.

### LP-24 ACE 抑制肽（临床已证实）

**1. 食物蛋白来源 ACE 抑制肽（汇总辞条：LRP/IPP/VPP 等）人体降压证据——12 项随机双盲 RCT 的 meta 分析显示收缩压 −3.28 mmHg**

- 设计：meta-analysis of 12 RCTs（含 IPP/VPP 发酵乳、酪蛋白水解物、鸡蛋蛋白水解物、鸡胶原、米糠肽 LRA 等）；样本量：761；剂量：各试验异质（IPP+VPP 1.5–50 mg/d；酪蛋白水解物 1 g/d；鸡蛋蛋白水解物 2–3 g/d；鸡胶原水解物 4.4 g/d；米糠肽 LRA 43 μg/d 等）；时长：1–12 周（各试验）
- 效应量：SBP −3.28 mmHg（95% CI −4.54 ~ −2.03，p < 0.001）；DBP −1.82 mmHg（−3.46 ~ −0.18，p = 0.03）；亚组：基线 BP >140/85 mmHg 者、亚洲人群、平均年龄 ≥50 岁者效应更明显
- 出处：DOI [10.3390/foods10102316](https://doi.org/10.3390/foods10102316)；PMID [34681364](https://pubmed.ncbi.nlm.nih.gov/34681364/)
- 原文：> In this study, we searched for studies published between 2010 and 2021 and selected 12 eligible studies for a meta-analysis. The pooled effect of peptide intervention for systolic blood pressure (SBP) and diastolic blood pressure (DBP) was -3.28 mmHg (95% CI: -4.54, -2.03, p < 0.001) and -1.82 mmHg (95% CI: -3.46, -0.1…

**2. LRP（乳源三肽 lactotripeptide，含 Ile-Pro-Pro/Val-Pro-Pro）补充对 7 天动态家庭血压的随机双盲安慰剂对照交叉试验**

- 设计：randomized, double-blind, placebo-controlled, cross-over study（活性片剂 vs 安慰剂片剂，各 8 周）；样本量：26；剂量：lactotripeptide tablet（片剂，具体肽量摘要未给出）；时长：8 周/期（交叉两期）
- 效应量：干预期末 7 天平均家庭收缩压与舒张压均显著低于安慰剂期末（P<0.05）；家庭舒张压变化的组间差异 P=0.04；尿 L-FABP/肌酐比显著降低（P<0.05）
- 出处：DOI [10.1253/circrep.cr-19-0061](https://doi.org/10.1253/circrep.cr-19-0061)；PMID [33693081](https://pubmed.ncbi.nlm.nih.gov/33693081/)
- 原文：> A total of 26 subjects with prehypertension were randomly allocated to receive the active product (lactotripeptide tablet) or a placebo tablet for 8 weeks each in a cross-over manner. ... Home systolic and diastolic BP at the end of the lactotripeptide supplementation period was significantly lower than that at the end…

**3. LRP（乳源三肽 IPP/VPP）长期干预轻度高血压：24 小时动态血压未见显著组间差异（阴性证据，用于核对「临床已证实」的强度）**

- 设计：randomized, double-blind, placebo-controlled parallel-group study（先 1 个月 run-in）；样本量：89；剂量：发酵乳 5 mg/d lactotripeptides × 3 个月，随后 50 mg/d × 3 个月；对照为无肽乳饮；时长：6 个月（3 + 3 个月）
- 效应量：50 mg/d 期肽组 24 h SBP/DBP 相对基线显著下降，但组间治疗效应 −2.6 mmHg（95% CI −5.7~0.4，SBP）与 −1.3 mmHg（−3.4~0.8，DBP）未达统计学显著；5 mg/d 3 个月未降压
- 出处：DOI [10.1038/ejcn.2012.44](https://doi.org/10.1038/ejcn.2012.44)；PMID [22617279](https://pubmed.ncbi.nlm.nih.gov/22617279/)
- 原文：> After the second intervention period (50 mg per day of lactotripeptides), systolic and diastolic 24-h blood pressures decreased significantly in the peptide, but not in the placebo group. However, the treatment effects -2.6 mm Hg (95% confidence interval (CI): -5.7 to 0.4) in systolic and -1.3 mm Hg (95% CI: -3.4 to 0.…

**4. 大豆肽（black soy peptide 4.5 g/d，8 周，RCT）在高血压前期/I 级高血压人群降低收缩压（说明汇总辞条不能等同于大豆肽证据）**

- 设计：randomized controlled trial（补充剂 vs 安慰剂，8 周）；样本量：100；剂量：4.5 g black soy peptides/day；时长：8 周
- 效应量：8 周时 SBP 降幅肽组 −9.69 ± 12.37 mmHg vs 对照组 −2.91 ± 13.29 mmHg（校正基线后 P=0.015）；SBP 与 DBP 较对照均下降（P<0.001）
- 出处：DOI [10.1038/hr.2013.79](https://doi.org/10.1038/hr.2013.79)；PMID [23924691](https://pubmed.ncbi.nlm.nih.gov/23924691/)；注册号 [NCT01674491](https://clinicaltrials.gov/study/NCT01674491)
- 原文：> At 8 weeks, SBP decrease was significantly greater for the black soy peptide group (-9.69 ± 12.37 mm Hg) than for the control group (-2.91 ± 13.29 mm Hg) after adjusting for the baseline levels (P = 0.015).

### LP-25 豌豆肽（仅临床前研究）

**1. 豌豆蛋白水解物（PPH）急性摄入可降低超重男性随后自由采食早餐的能量摄入，并影响饱腹信号（胃排空、ghrelin、DPP-4）**

- 设计：randomized controlled trial (short-term), 19 moderately overweight men (BMI 25-30), 3 boluses: control / PPH1 (less bitter, DH=35%) / PPH2 (more bitter, DH=23%)；样本量：19；剂量：15 g pea protein hydrolysate (PPH) per bolus, with 75 g glucose；时长：short-term, single-day bolus (acute)
- 效应量：PPH2 reduced ad libitum breakfast energy intake by -126 ± 329 kcal vs control (p<0.05); PPH1 decreased plasma ghrelin (AUC -9.4 ± 19.6) and DPP-4 (AUC -12.5 ± 24.7); PPH2 delayed gastric emptying by a mean of 65% (p<0.0001)
- 出处：DOI [10.1002/mnfr.70195](https://doi.org/10.1002/mnfr.70195)；PMID [40776629](https://pubmed.ncbi.nlm.nih.gov/40776629/)
- 原文：> Upon PPH administration, energy intake from an ad libitum breakfast was reduced by -126 ± 329 kcal (p < 0.05) in the PPH2 group compared to the control.

### LP-27 玉米蛋白肽（非醇溶）（仅临床前研究）

**1. 玉米肽（CP）5 g 饮酒前 30 min 摄入，健康男性血乙醇水平低于小麦肽/丙氨酸/亮氨酸组，机制为血浆丙氨酸与亮氨酸显著升高而非胃排空延迟**

- 设计：Controlled clinical trial，5 组对照（corn peptide / wheat peptide / pea peptide / alanine / leucine）；10 healthy male volunteers；饮酒前 30 min 摄入，酒精剂量 0.5 g/kg；饮酒后 2 h 观察期；样本量：10；剂量：5 g corn peptide（对照干预同样 5 g：小麦肽、豌豆肽、丙氨酸、亮氨酸）；时长：单次给药 + 饮酒后 2 h 观察期
- 效应量：CP 组血乙醇水平低于小麦肽、丙氨酸与亮氨酸组，但相对对照未见降低；与豌豆肽组无差异；CP 显著提高血浆丙氨酸与亮氨酸（优于其他组，2 h 内）；除丙氨酸、亮氨酸、赖氨酸外各组血浆单个氨基酸浓度无显著差异；作者结论为经升高血浆丙氨酸/亮氨酸（尤其亮氨酸）起作用，而非延迟乙醇自胃释放或胃肠道吸收不良
- 出处：DOI [10.1271/bbb.61.1474](https://doi.org/10.1271/bbb.61.1474)；PMID [9339548](https://pubmed.ncbi.nlm.nih.gov/9339548/)
- 原文：> Ten healthy male volunteers ingested 5 g of CP, wheat peptide (WP), pea peptide (PP), alanine, or leucine 30 min before alcohol intake at a dose of 0.5 g/kg, and blood ethanol and plasma amino acid concentrations were measured during a 2-h observation period after alcohol intake. In subjects who ingested CP, the blood …

### LP-29 螺旋藻肽（仅临床前研究）

**1. 螺旋藻生物活性肽凝胶局部给药，牙周翻瓣术后显著降低菌斑指数与出血指数（第 4、8 周）并减轻术后红肿与疼痛（第 1 周）**

- 设计：Double-blind, split-mouth randomized controlled trial；20 名牙周炎患者，试验组给予 spirulina peptide gel、对照组给予 placebo；modified Widman flap 术后于第 1、4、8 周评估软组织肿胀、牙龈颜色、探诊深度、出血指数、菌斑指数（注意：局部牙周给药，非口服）；样本量：20；剂量：螺旋藻生物活性肽凝胶（spirulina peptide gel）局部给药；摘要未给出肽浓度/剂量；时长：术后 1、4、8 周随访
- 效应量：第 4 周与第 8 周菌斑指数与出血指数显著降低；第 1 周牙龈红肿更轻、疼痛评分更低；止痛药需求显著低于对照组
- 出处：DOI [10.1038/s41598-025-03693-2](https://doi.org/10.1038/s41598-025-03693-2)；PMID [40410376](https://pubmed.ncbi.nlm.nih.gov/40410376/)
- 原文：> In this double-blind, split-mouth randomized controlled trial study, twenty patients with periodontitis were assigned to either an experimental group (receiving spirulina peptide gel) or a control group (receiving placebo). ... The spirulina group showed a significant reduction in plaque and bleeding indices at weeks 4…

### LP-30 牛骨胶原蛋白肽（仅临床前研究）

**1. 牛骨胶原蛋白肽（BCP，5 g/d，13 周）可显著改善膝骨关节炎患者的 WOMAC、VAS 与生活质量评分**

- 设计：双盲、安慰剂对照、随机临床试验；三臂（猪皮胶原肽 PCP 5 g/d、牛骨胶原肽 BCP 5 g/d、安慰剂），13 周；摘要未报告样本量，全文付费未获取；剂量：5 g daily（BCP 组）；时长：13 weeks
- 效应量：PCP 与 BCP 组 WOMAC、VAS、QOL 评分自基线至第 13 周显著下降，安慰剂组无变化；第 13 周各评分较安慰剂组显著降低（P < 0.01）
- 出处：DOI [10.1002/jsfa.6752](https://doi.org/10.1002/jsfa.6752)；PMID [24852756](https://pubmed.ncbi.nlm.nih.gov/24852756/)
- 原文：> There was significant reduction from baseline to Visit 7 in the primary end points of WOMAC and VAS scores and in the secondary end point of QOL score in subjects with PCP and BCP groups, while in subjects with placebo group the end point indices remained unaltered.

### LP-31 胶原三肽（仅临床前研究）

**1. 口服胶原三肽 1,000 mg/d、12 周可减少中年女性经皮水分流失（TEWL）并改善皮肤水合**

- 设计：随机、双盲、安慰剂对照试验；84 名 40–60 岁女性随机分组，74 人完成 12 周；样本量：84；剂量：1,000 mg CTP daily；时长：12 weeks
- 效应量：12 周时 CTP 组 TEWL 降幅显著大于对照组（P < 0.05）；校正湿度与温度后 P = 0.024，校正 UVA 后 P = 0.032；CTP 组皮肤水合改善更明显
- 出处：DOI [10.3389/fmed.2020.608903](https://doi.org/10.3389/fmed.2020.608903)；PMID [33521019](https://pubmed.ncbi.nlm.nih.gov/33521019/)；注册号 [NCT03505684](https://clinicaltrials.gov/study/NCT03505684)
- 原文：> Compared with the control group, trans-epidermal water loss was reduced more in the CTP group after 12 weeks (P < 0.05).
- **待复核**：该引句未能在抓到的正文中逐字命中，可能因付费墙或无全文，数字需人工复核。

**2. 口服胶原三肽 3.9 g/d、12 周可降低特应性皮炎患者皮损面积、SCORAD、TEWL 及血清 TARC**

- 设计：随机临床试验；17 名特应性皮炎患者随机接受 CTP 产品或普通胶原肽，13 人完成 12 周；样本量：17；剂量：3.9 g/day（CTP 产品）；时长：12 weeks
- 效应量：CTP 组第 12 周皮损面积、SCORAD、TEWL 较基线显著下降，血清 TARC 显著下降；普通胶原肽组均无改善
- 出处：DOI [10.1016/j.jdermsci.2017.09.002](https://doi.org/10.1016/j.jdermsci.2017.09.002)；PMID [29017796](https://pubmed.ncbi.nlm.nih.gov/29017796/)
- 原文：> The eruption area, SCORAD, and TEWL at week 12 were reduced significantly compared with the initial values in the CTP but not CP group.

### LP-35 血红蛋白肽（仅临床前研究）

**1. Heme iron polypeptide (hemoglobin-derived peptide iron, HIP) vs ferrous sulfate in anemic Gambian infants: no difference on hemoglobin/ferritin, but HIP superior on 5 secondary iron-status measures**

- 设计：Randomized controlled trial, supervised daily oral supplementation, anemic infants 6-12 mo；样本量：208；剂量：daily oral HIP vs ferrous sulfate (dose as in trial protocol)；时长：84 days (to day 84)
- 效应量：Hb and ferritin both improved with no difference between treatments; anemia prevalence 84.6% to 47.1% in HIP group; serum iron +48.4% (95% CI 15.4%, 91.0%), TSAT +52.3% (95% CI 17.9%, 96.7%), sTfR -9.7% (95% CI -16.3%, -2.6%) with HIP
- 出处：DOI [10.1016/j.ajcnut.2025.07.037](https://doi.org/10.1016/j.ajcnut.2025.07.037)；PMID [40803493](https://pubmed.ncbi.nlm.nih.gov/40803493/)；注册号 PACTR202210523178727
- 原文：> For the secondary end point of anemia, the prevalence went from 83.7% to 46.2% in the ferrous sulfate group and from 84.

**2. Oral heme iron polypeptide vs IV iron sucrose in non-dialysis CKD: comparable hemoglobin and TSAT at 6 months; ferritin lower with HIP**

- 设计：Randomized controlled trial (oral HIP vs IV iron sucrose), non-dialysis CKD with iron deficiency anemia；样本量：40；剂量：HIP 11 mg orally 3 times per day vs IV iron sucrose 200 mg monthly；时长：6 months
- 效应量：Hb 117 g/L (HIP) vs 113 g/L (IV sucrose), p = 0.37; TSAT not different (p = 0.82); ferritin 85.5 ug/L vs 244 ug/L, p = 0.004
- 出处：DOI [10.1186/1471-2369-14-64](https://doi.org/10.1186/1471-2369-14-64)；PMID [23514036](https://pubmed.ncbi.nlm.nih.gov/23514036/)；注册号 [NCT00318812](https://clinicaltrials.gov/study/NCT00318812)
- 原文：> After 6 months of treatment, Hb in the HIP group was 117 g/L and 113 g/L in the IV sucrose group (p = 0.37). The TSAT at 6 months

**3. Oral heme iron polypeptide vs ferrous sulfate in peritoneal dialysis patients: no TSAT benefit, lower ferritin at 6 months**

- 设计：Multi-centre randomized controlled trial, 1:1, darbepoetin-treated peritoneal dialysis patients；样本量：62；剂量：two capsules daily of HIP or ferrous sulphate；时长：6 months
- 效应量：TSAT 22% (16-29) HIP vs 20% (17-26) control, P = 0.65; ferritin significantly lower with HIP (P = 0.003); HIP 7-fold more costly
- 出处：DOI [10.1093/ndt/gfs372](https://doi.org/10.1093/ndt/gfs372)；PMID [22962411](https://pubmed.ncbi.nlm.nih.gov/22962411/)；注册号 NCT (HEMATOCRIT trial; registration not stated in abstract)
- 原文：> Sixty-two patients were randomized to HIP (n = 32) or ferrous sulphate (n = 30). On intention-to-treat analysis, the median (inter-quartile range) TSAT was 22% (16-29) in the HIP group compared with 20% (17-26) in controls (P = 0.65). HIP treatment was not significantly associated with TSAT at 6 mon

### LP-36 鱼胶原蛋白肽（仅临床前研究）

**1. Marine collagen peptides (from fish hydrolysate) 13 g/day for 3 months improved glucose and lipid metabolism in Chinese T2DM patients**

- 设计：Randomized (treatment vs patient control) plus 50 healthy controls; 100 diabetic patients recruited；样本量：100；剂量：13 g MCPs daily (additional to usual care)；时长：3 months
- 效应量：Significant reductions in fasting blood glucose, GHbA1c, fasting insulin, TG, TC, LDL, FFA; increases in insulin sensitivity index and HDL; all p < 0.01 vs patient controls
- 出处：DOI [10.1139/h10-075](https://doi.org/10.1139/h10-075)；PMID [21164551](https://pubmed.ncbi.nlm.nih.gov/21164551/)
- 原文：> The patients in the treatment group received an additional 13 g of MCPs daily for 3 months. Their blood samples were colle

**2. Marine collagen peptides twice daily for 3 months improved glycemia, blood pressure and insulin sensitivity in Chinese T2DM with primary hypertension**

- 设计：Randomized double-blind, MCPs vs patient control (n = 50 per group), plus 50 healthy controls；样本量：100；剂量：MCPs twice daily (carboxymethylcellulose given to controls)；时长：3 months
- 效应量：Reduced fasting blood glucose, HbA1c, diastolic BP, mean arterial pressure and creatinine; increased Insulin Sensitivity Index and Insulin Secretion Index
- 出处：DOI [10.1097/maj.0b013e3181edfcf2](https://doi.org/10.1097/maj.0b013e3181edfcf2)；PMID [20739874](https://pubmed.ncbi.nlm.nih.gov/20739874/)
- 原文：> One hundred patients with T2DM and primary hypertension and 50 healthy subjects (normal controls) were recruited for a randomized double blind study. The patien

**3. Marine collagen peptides for 3 months modulated metabolic markers in T2DM with/without hypertension (5-arm randomized design)**

- 设计：Randomized, 5 groups of 50 (MCPs vs placebo in diabetics and in diabetics with hypertension) plus 50 healthy controls；样本量：200；剂量：MCPs or placebo (water-soluble starch) daily before breakfast and bedtime；时长：3 months
- 效应量：Significant decreases in free fatty acid, hs-CRP, resistin and prostacyclin in diabetics; adiponectin and bradykinin rose markedly
- 出处：DOI [10.1016/s0895-3988(10)60040-2](https://doi.org/10.1016/s0895-3988(10)60040-2)；PMID [20514986](https://pubmed.ncbi.nlm.nih.gov/20514986/)
- 原文：> Study population consisted of 200 type 2 diabetic patients with/without hypertension and 50 healthy subjects, all of whom were randomly assigned to MCPs-treated diabetics (n = 50), placebo-treated diabetics (n = 50), MCPs-treated diabetics with hyper

**4. Hydrolyzed fish (marine) collagen 10 g/day for 12 weeks reduced facial wrinkles in women 45-60 y**

- 设计：Randomized, triple-blind, placebo-controlled, parallel study; 50 enrolled (25/group), 45 completed; per-protocol VWC n = 17, placebo n = 19；样本量：50；剂量：10 g hydrolyzed marine collagen (Vinh Wellness Collagen) or placebo powder daily, fasting；时长：12 weeks
- 效应量：35% reduction in wrinkle score from baseline (P = .035); 24% greater reduction in right-side wrinkles vs placebo; 20% and 10% cheek elasticity improvement at weeks 6 and 12 in women 45-54 y
- 出处：DOI [10.1111/jocd.13676](https://doi.org/10.1111/jocd.13676)；PMID [32799362](https://pubmed.ncbi.nlm.nih.gov/32799362/)；注册号 [NCT04449159](https://clinicaltrials.gov/study/NCT04449159)
- 原文：> After 12 weeks, participants supplemented with VWC had a significant 35% reduction in wrinkle score (P = .035) from baseline. Participants in the VWC group showed a 24% greater reduction in wrinkles o

**5. Fish cartilage hydrolysate (marine collagen peptide) improved knee pain and function in adults with knee discomfort (exploratory, non-comparative)**

- 设计：Exploratory, non-comparative, multicentre clinical trial (plus ex vivo study on primary human chondrocytes)；样本量：33；剂量：fish cartilage hydrolysate (FCH) oral supplement；时长：exploratory trial duration (per protocol)
- 效应量：KOOS knee pain and function improved significantly; pain at rest and on walking, VAS patient global assessment and SF-36 quality of life improved
- 出处：DOI [10.1186/s12891-023-06800-4](https://doi.org/10.1186/s12891-023-06800-4)；PMID [37735385](https://pubmed.ncbi.nlm.nih.gov/37735385/)；注册号 [NCT04420091](https://clinicaltrials.gov/study/NCT04420091)
- 原文：> exploratory, non-comparative, multi-centric clinical trial including 33 subjects with moderate knee joint discomfort and loss of functionality to investigate th

### LP-38 牛胶原蛋白肽（仅临床前研究）

**1. High-functional Type J bovine collagen peptides (2.5/5/10 g) vs conventional bovine collagen peptide 10 g in knee osteoarthritis over 90 days**

- 设计：Double-blind, prospective, multicentric, randomized, active- and placebo-controlled, five-arm clinical trial；样本量：100；剂量：2.5, 5.0 or 10.0 g Type J bovine collagen peptides; 10.0 g conventional collagen peptides; 10.0 g placebo；时长：90 days
- 效应量：Type J 2.5 g significantly improved WOMAC, QoL, CTX and MOAKS and was equivalent in efficacy to conventional collagen peptide 10 g
- 出处：DOI [10.1177/19476035231221211](https://doi.org/10.1177/19476035231221211)；PMID [38235711](https://pubmed.ncbi.nlm.nih.gov/38235711/)
- 原文：> Dosages of 2.5, 5.0, and 10.0 g of high-functional Type J bovine collagen peptides, 10.0 g of conventional collagen peptides, and 10.0 g of placebo were given to the 5 groups for a period of 90 days. The Wester

### LP-40 鱼肉蛋白肽（仅临床前研究）

**1. Fish hydrolysate composed of low-molecular-weight peptides (fish muscle protein peptides) improved subjective sleep quality over 4 weeks (PSQI p = .002)**

- 设计：Two-arm, double-blind, randomized, placebo-controlled crossover trial in healthy German adults with poor sleep；剂量：fish hydrolysate supplement (low-molecular-weight peptides)；时长：4 weeks per phase
- 效应量：PSQI improved significantly (p = .002); sleep efficacy, sleep disturbances and daytime sleepiness improved (p = .013, p = .046, p = .004); no significant intra-individual difference vs placebo (p > .05)
- 出处：DOI [10.1016/j.clnesp.2024.01.002](https://doi.org/10.1016/j.clnesp.2024.01.002)；PMID [38479939](https://pubmed.ncbi.nlm.nih.gov/38479939/)；注册号 [NCT04983355](https://clinicaltrials.gov/study/NCT04983355)
- 原文：> The 4-week fish hydrolysate supplementation significantly improved subjective sleep quality measured with the PSQI-score (p = .002). Moreover, individuals reported improvements in sleep effi

**2. Cod protein hydrolysate 4 g/day for 8 weeks had no effect on fasting or postprandial glucose, insulin or GLP-1 in metabolic syndrome**

- 设计：Double-blind, randomized, parallel-group intervention；样本量：30；剂量：4 g cod protein hydrolysate daily (n = 15) vs placebo (n = 15)；时长：8 weeks
- 效应量：No between-group difference for insulin, glucose or GLP-1; TG, total and LDL cholesterol fell within both groups with no between-group difference
- 出处：DOI [10.3390/nu12071991](https://doi.org/10.3390/nu12071991)；PMID [32635503](https://pubmed.ncbi.nlm.nih.gov/32635503/)
- 原文：> 8 weeks supplementation with 4 g of cod protein hydrolysate (CPH) on glucose metabolism, lipid profile and body composition in ind

**3. Fish protein hydrolysate 0.25 g/kg after resistance exercise produced rapid post-exercise aminoacidemia comparable to whey protein hydrolysate**

- 设计：Randomized, double-blind, crossover design (FPH vs WPH vs placebo)；样本量：9；剂量：0.25 g/kg body weight of FPH or WPH or placebo；时长：single acute dose; blood sampling to 180 min
- 效应量：Significant increases in plasma TAA, EAA, BCAA and leucine at 30 and 60 min after FPH vs placebo; no significant difference vs WPH at any time point
- 出处：DOI [10.1111/1750-3841.14970](https://doi.org/10.1111/1750-3841.14970)；PMID [31846088](https://pubmed.ncbi.nlm.nih.gov/31846088/)
- 原文：> nine physically active subjects (six males and three females). In a crossover, double-blind, and randomized design, all participants received oral doses of either 0.25 g/kg of FPH or WPH or

**4. Marine protein hydrolysate 3 g/day for up to 12 months did not improve physical function or strength in older adults**

- 设计：Double-blinded, randomized, controlled trial (registered)；样本量：86；剂量：3 g marine protein hydrolysate (MPH) or placebo daily；时长：up to 12 months (assessments at 6 and 12 months)
- 效应量：No between-group difference in mean change in SPPB (p = 0.41) or in time trend for SPPB, grip strength or gait speed
- 出处：DOI [10.3390/md19020062](https://doi.org/10.3390/md19020062)；PMID [33513714](https://pubmed.ncbi.nlm.nih.gov/33513714/)
- 原文：> Eighty-six older adults received nutritional supplements containing 3 g of MPH or a placebo for up to 12 months. Short Physical Performance Battery (S

### LP-41 畜禽肉蛋白肽（仅临床前研究）

**1. 鸡蛋白水解物 28 g/d、8 周可降低高血压成人动脉僵硬度（baPWV）并降低 hs-CRP**

- 设计：随机对照试验；3 组（CON n = 12、PRO n = 10、PRO + CT n = 12），干预 8 周；样本量：34；剂量：28 g/day（chicken protein hydrolysate）；时长：8 weeks
- 效应量：PRO 与 PRO + CT 组 baPWV 降幅均大于 CON（p < 0.05）；PRO 与 PRO + CT 组 hs-CRP 显著下降（p < 0.01）
- 出处：DOI [10.1155/ijhy/8962082](https://doi.org/10.1155/ijhy/8962082)；PMID [42670411](https://pubmed.ncbi.nlm.nih.gov/42670411/)；注册号 TCTR20251210008
- 原文：> Both PRO and PRO + CT demonstrated greater reductions in baPWV compared with CON (p < 0.05).
- **待复核**：该引句未能在抓到的正文中逐字命中，可能因付费墙或无全文，数字需人工复核。

**2. 水解鸡肉提取物肽（ProBeptigen®）670 mg/d、8 周可改善健康中年人的言语记忆与空间工作记忆并降低 hs-CRP**

- 设计：随机、双盲、安慰剂对照试验；90 名健康中年受试者，8 周；样本量：90；剂量：2 tablets × 335 mg/day = 670 mg/day；时长：8 weeks
- 效应量：ProBeptigen® 组在 WMS-III 逻辑记忆分测验与 CANTAB 空间工作记忆任务上优于安慰剂组；hs-CRP 随时间逐步下降
- 出处：DOI [10.3390/nu12051362](https://doi.org/10.3390/nu12051362)；PMID [32397609](https://pubmed.ncbi.nlm.nih.gov/32397609/)；注册号 [NCT03612752](https://clinicaltrials.gov/study/NCT03612752)
- 原文：> The ProBeptigen® group outperformed placebo group on Logical Memory subtests of Wechsler Memory Scale-third edition (WMS-III) and Spatial Working Memory task in the Cambridge Neuropsychological Test Automated Battery (CANTAB).

### LP-42 蛋黄肽（仅临床前研究）

**1. 水溶性蛋黄肽（hair growth peptide, HGP）可刺激VEGF生成，并在女性型脱发（FPHL）人群中改善毛发生长；机制为IGF-1受体激活诱导HIF-1α转录进而上调VEGF**

- 设计：Randomized Controlled Trial（Journal of Medicinal Food 2018;21(7):701-708；Nakamura T, et al.）
- 效应量：水溶性蛋黄肽刺激VEGF产生及人毛囊真皮乳头细胞生长；在小鼠增强毛发生长，并改善FPHL患者毛发生长。n/剂量/疗程仅见全文，摘要未给出，故未填写（不臆造数字）
- 出处：DOI [10.1089/jmf.2017.4101](https://doi.org/10.1089/jmf.2017.4101)；PMID [29583066](https://pubmed.ncbi.nlm.nih.gov/29583066/)
- 原文：> We also found that these peptides enhance murine hair growth and improve hair growth in FPHL.

### LP-43 鱼卵肽（仅临床前研究）

**1. Enzyme-treated supercritical caviar (fish roe) extract, mainly low-molecular-weight peptides, improved skin hydration and elasticity in a randomized, double-blind, placebo-controlled trial (n = 45; 500 mg/day CV vs 10 mg CV combination vs placebo; 8 weeks; CRIS KCT0008242)**

- 设计：Randomized, double-blind, placebo-controlled, parallel trial; 15 subjects per group (n = 45), healthy adults 30-60 y；样本量：45；剂量：caviar extract 500 mg/day (or combination: CV 10 mg + fish collagen 500 mg + ascorbic acid 125 mg + hyaluronic acid 240 mg + biotin 7.5 mg); placebo maltodextrin 500 mg/day；时长：8 weeks (assessments at 4 and 8 weeks)
- 效应量：After 4 weeks skin hydration, dermal hydration and TEWL all improved significantly; after 8 weeks elasticity indices R2, R5 and R7 increased significantly; wrinkle indicators Rmax, Ra, Rz and melanin improved
- 出处：DOI [10.3390/nu16010137](https://doi.org/10.3390/nu16010137)；PMID [38201966](https://pubmed.ncbi.nlm.nih.gov/38201966/)；注册号 KCT0008242
- 原文：> CV is mainly composed of low-molecular-weight peptides consisting of leucine, tyrosine, and phenylalanine. Based on our

### LP-47 β-伴大豆球蛋白肽（仅临床前研究）

**1. 健康成人单次摄入 3 g 大豆 β-伴大豆球蛋白水解物（BconB）可提高饱腹感、降低饥饿感**

- 设计：急性人体干预试验（健康志愿者；饮料或果冻载体；摘要未明示随机化与交叉设计）；剂量：3 g BconB（β-conglycinin hydrolysate）；时长：单次摄入后记录食欲曲线（摘要未给具体时长）
- 效应量：与大豆蛋白水解物（HN）相比，BconB 摄入后饱腹感评分更高、饥饿感更低；摘要未报告受试者人数（n 记为 0 = 未报告）
- 出处：DOI [10.1016/j.appet.2011.07.014](https://doi.org/10.1016/j.appet.2011.07.014)；PMID [21855587](https://pubmed.ncbi.nlm.nih.gov/21855587/)
- 原文：> These results demonstrate that 3g of BconB is effective to enhance fullness and reduce hunger sensations in healthy humans.

**2. β-伴大豆球蛋白水解物以饮料或果冻形式给予健康志愿者，剂量 3 g**

- 设计：急性干预（健康志愿者，BconB 和/或大豆蛋白水解物 HN，饮料或果冻）；剂量：3 g BconB；时长：单次摄入
- 效应量：摘要未报告受试者人数与随机化细节
- 出处：DOI [10.1016/j.appet.2011.07.014](https://doi.org/10.1016/j.appet.2011.07.014)；PMID [21855587](https://pubmed.ncbi.nlm.nih.gov/21855587/)
- 原文：> In this study, healthy volunteers ingested 3g of the beta-conglycinin hydrolysate (BconB) and/or a soy protein hydrolysate (HN) contained in a beverage or in a jelly.

### LP-49 核桃肽（仅临床前研究）

**1. 核桃肽+茶氨酸复方（WPT）改善慢性应激相关睡眠障碍**

- 设计：randomized, placebo-controlled human trial (eight-week)；另含斑马鱼筛选与CUMS小鼠模型；时长：8 weeks
- 效应量：WPT restored sleep duration and improved subjective sleep quality scores (PSQI)；人群为 adults (PSQI ≥ 7)
- 出处：DOI [10.1039/d5fo03867g](https://doi.org/10.1039/d5fo03867g)；PMID [41531275](https://pubmed.ncbi.nlm.nih.gov/41531275/)
- 原文：> In the human trial, the WPT restored sleep duration and improved subjective sleep quality scores (assessed by the Pittsburgh Sleep Quality Index, PSQI).

### LP-55 阿胶肽（仅临床前研究）

**1. 阿胶（胶原水解物）6 g/d、8 周改善血虚女性头晕症状并减缓红细胞压积下降**

- 设计：Randomized, double-blind, placebo-controlled trial; 210 enrolled（Ejiao n=120、placebo n=70，2:1），181 completed；8 weeks（56 days）；样本量：210；剂量：阿胶（Ejiao）6 g/d；时长：8 周（56 天）
- 效应量：头晕分级：第 56 天中度+重度 7/108 vs 9/55，组间 P=0.0043；HCT 变化 −0.57±0.21 vs −1.35±0.27（P=0.036）；RBC 变化 −0.043±0.02 vs −0.13±0.029；SF-36 多个维度显著改善；安全性良好
- 出处：DOI [10.3389/fphar.2021.718154](https://doi.org/10.3389/fphar.2021.718154)；PMID [34707496](https://pubmed.ncbi.nlm.nih.gov/34707496/)；注册号 ChiCTR-TRC-1900021651
- 原文：> A total of 210 participants were recruited and randomly allocated into the placebo control group and Ejiao-treated group (6 g/day). ... For the HCT, the number decreased greatly (−1.35 ± 0.27) in the control group, which was significantly alleviated in the Ejiao group (−0.57 ± 0.21, p = 0.036). ... These results indica…

### LP-56 牛脾肽（仅临床前研究）

**1. 牛脾来源脾氨肽口服溶液（SAOS，多肽氨基酸与多核苷酸混合物）作为辅助治疗，可缩小过敏性鼻炎合并腺样体肥大患儿的腺样体并改善临床症状**

- 设计：Prospective randomized controlled trial（Transl Pediatr 2024;13(10):1684-1695）；入组100例（SAOS组50/对照组50），符合方案集分析78例（SAOS组42、对照组36）；对照组用氯雷他定1个月+等渗盐水鼻喷2个月，SAOS组加用SAOS 2个月；样本量：78；剂量：SAOS 10 mL/次（含肽10 mg，以牛血清白蛋白计；核苷酸0.1 mg，以D-核糖计）；1–3岁 10 mL 隔日1次；4–5岁 10 mL 每日1次×前5天，之后隔日1次；6–14岁 10 mL 每日1次；时长：2 months（8 weeks）
- 效应量：与对照组相比，SAOS组在T2时口呼吸（Z=-2.650, P=0.008）与睡眠不安（Z=-2.759, P=0.006）显著改善；T2-T0评分差值显著低于对照组（Z=-2.299, P=0.02）；腺样体体积显著缩小；治疗8周内未见不良反应
- 出处：DOI [10.21037/tp-24-203](https://doi.org/10.21037/tp-24-203)；PMID [39524381](https://pubmed.ncbi.nlm.nih.gov/39524381/)；注册号 ChiCTR2200056763
- 原文：> As an adjuvant therapy for 8 weeks, SAOS could significantly reduce the size of adenoids and improve clinical symptoms associated with AH.

### LP-57 蛋壳膜肽（仅临床前研究）

**1. 口服水解蛋壳膜 450 mg/d、12 周改善健康中年成人面部皮肤（鱼尾纹、肤色）与头发厚度/断裂**

- 设计：Randomized, double-blind, placebo-controlled trial; 88 healthy middle-aged adults randomized 44:44; 12 weeks；样本量：88；剂量：水解蛋壳膜（BiovaBio™）450 mg/d；时长：12 周
- 效应量：第 4 周鱼尾纹、第 8 周肤色显著改善；头发厚度（TrichoScan）第 4 周变化 215.52±207.898 vs 122.95±204.924 n/cm²（P=.0236），第 12 周 369.36±209.793 vs 278.52±212.682 n/cm²（P=.0404）；指甲无主观改善
- 出处：DOI [10.1111/jocd.13275](https://doi.org/10.1111/jocd.13275)；PMID [31904175](https://pubmed.ncbi.nlm.nih.gov/31904175/)
- 原文：> Randomized, double‐blind placebo‐controlled study with 88 subjects randomized evenly to Study Product (BiovaBio™ 450 mg/d, n = 44) or Placebo (n = 44) for 12‐weeks. ... The Study Product group achieved significant change (improvement) in hair appearance (thickness/density) by week 4 of the study, which was significantl…
- **待复核**：该引句未能在抓到的正文中逐字命中，可能因付费墙或无全文，数字需人工复核。

**2. 水溶性蛋壳膜水解物 450 mg/d、12 周改善膝骨关节炎患者僵硬与步行能力**

- 设计：Randomized, double-blind, placebo-controlled, prospective clinical trial; 88 adults with knee osteoarthritis randomized 44:44; 12 weeks；样本量：88；剂量：水溶性蛋壳膜水解物（BiovaFlex®，WSEM）450 mg/d；时长：12 周（含 Day 5 评估）
- 效应量：归一化（较基线改善）分析：WOMAC 僵硬第 5 天显著优于安慰剂（χ² P=.0181）；6MWT 第 12 周显著优于安慰剂；未归一化时 WOMAC、6MWT、ROM 均无统计学显著差异；安全性良好
- 出处：DOI [10.1089/jmf.2019.0068](https://doi.org/10.1089/jmf.2019.0068)；PMID [31381494](https://pubmed.ncbi.nlm.nih.gov/31381494/)
- 原文：> The purpose of this double-blind, placebo-controlled clinical trial was to assess the safety and efficacy of a water-soluble chicken eggshell membrane hydrosylate (WSEM) dietary supplement (BiovaFlex ® ) 450 mg daily on knee function, mobility, and general health and well-being in 88 adults with OA randomized into inte…

### LP-58 软骨肽（仅临床前研究）

**1. 鱼软骨水解物 1 g/d、3 个月改善膝部不适成人疼痛与功能（KOOS 总分 +19.31）**

- 设计：Exploratory, non-comparative, multicentric clinical trial; 33 subjects ITT（32 FAS、24 PP），3 个月；另附 ex vivo 人软骨细胞研究；样本量：33；剂量：鱼软骨酶解物（Cartidyss® NG）2 粒 × 500 mg/日（1 g/d）；时长：3 个月
- 效应量：KOOS 总分 45.24±14.93 → 63.76±20.76（P<0.0001），平均差 19.31±16.14，效应量 1.20；KOOS 疼痛 48.26±16.32 → 70.09±19.44（差 22.44±17.91，ES 1.25）；SF-36 总分 61.05±16.09 → 66.99±16.34（P=0.0024）
- 出处：DOI [10.1186/s12891-023-06800-4](https://doi.org/10.1186/s12891-023-06800-4)；PMID [37735385](https://pubmed.ncbi.nlm.nih.gov/37735385/)；注册号 [NCT04420091](https://clinicaltrials.gov/study/NCT04420091)
- 原文：> All subjects enrolled in the study were taking 2 capsules of FCH 500 mg each, once daily in the morning, preferably during a meal, with water, for 3 months. ... Global score [mean ± SD] 45.24 ± 14.93 57.56 ± 19.09 63.76 ± 20.76 < 0.0001 19.31 ± 16.14 1.20 ... The study was registered on clinicaltrials.gov with the iden…

## 4. 检索后确认无人体研究

| 编号 | 品类 | 结论与排除理由 |
|:--|:--|:--|
| LP-07 | 芝麻肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-12 | 海苔寡肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-19 | 蜂王浆肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-22 | 牡蛎肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-23 | 谷氨酰胺肽 | 谷氨酰胺肽（glutamine peptide）无人体 RCT。Europe PMC/PubMed 检索 TITLE/ABSTRACT:"glutamine peptide(s)" 仅得综述（Wang et al. 2025, Nutrients, doi:10.3390/nu17061017, PMID 40290078，仅述紧密连接/黏蛋白/炎症/菌群机制）与体外/动物研究；人体 RCT 使用的是游离 L-谷氨酰胺（Zhou 2019, Gut, doi:10.1136/gutjnl-2017-315136, PMID 30108163, NCT01414244，54 vs 52 例完成 8 周，5 g t.i.d.，肠通透性 0.11 vs 0.05, p<0.0001）或丙氨酰-谷氨酰胺二肽（Luo 2008, Clin Nutr, doi:10.1016/j.clnu.2007.12.003, PMID 18258342，44 例 ICU，肠通透性/T 细胞亚群组间无差异；van den Berg 2006, JPEN, doi:10.1177/0148607106030005408, PMID 16931609，VLBW 婴儿肠通透性无改善），均不能作为「谷氨酰胺肽」临床证据。故 LP-23「临床已证实（肠屏障/免疫）」无可核验的人体肽试验支持。 |
| LP-28 | 燕麦肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-32 | 抗氧化肽（统称） | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-33 | DPP-IV 抑制肽（统称） | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-34 | 抗微生物肽（统称） | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-37 | 海参肽 | 无人体肽/水解物试验。Europe PMC 与 ClinicalTrials.gov 均未检出：TITLE_ABS:("sea cucumber" OR holothuria OR stichopus) AND peptide AND (randomized OR placebo OR clinical trial) 命中 0；现有海参肽证据全部为体外/小鼠（如 SCP 缓解 DSS 结肠炎、抗肿瘤、抗氧化），海参人体研究仅见提取物牙膏/海参果冻等非肽干预，TBL12 海参提取物骨髓瘤试验已终止（NCT01302366/NCT01096810）。 |
| LP-39 | 扁豆肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-44 | 贻贝肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-45 | 血清白蛋白肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-46 | 大豆球蛋白肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-48 | 花生肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-50 | 菠萝蜜肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-51 | 人参低聚肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-52 | 西洋参肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-53 | 黄精肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-54 | 燕窝肽 | 无燕窝肽/水解物人体试验。现有唯一人体 RCT 干预物非肽：燕窝水提取物 100 mg/d、12 周、86 名 40-60 岁女性（PMID 35355724，KCT0006558）与整燕窝 3.5/7.0 g/d、12 周、109 名健康女性（PMID 42409548）；燕窝肽研究均为体外/细胞（如 EBN 肽促皮肤修复、抗氧化肽鉴定），故按「干预物须为肽/水解物」排除。 |
| LP-59 | 山药肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |
| LP-60 | 桑叶肽 | Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的人体研究。 |

## 5. 待人工复核

以下声明的 DOI 可解析，但引句未能在抓到的正文中逐字命中，数字需人工打开原文复核：

- **LP-15**：两项 NWT-03 RCT 汇总（Meta 分析）：对收缩压无显著影响（+0.5 mmHg）（DOI 10.3390/nu18071054）
- **LP-16**：丝素酶解物（FPEH，商品名 Cera-Q/BF-7）人体 RCT：3 周改善记忆商（MQ），剂量相关（DOI 10.3390/nu10020233）
- **LP-21**：鲣鱼寡肽（Katsuobushi oligopeptide, KO；含 LKPNM/LKP）在临界及轻度高血压人群中具有（DOI 10.1016/S0271-5317(01)00333-5）
- **LP-57**：口服水解蛋壳膜 450 mg/d、12 周改善健康中年成人面部皮肤（鱼尾纹、肤色）与头发厚度/断裂（DOI 10.1111/jocd.13275）
- **LP-31**：口服胶原三肽 1,000 mg/d、12 周可减少中年女性经皮水分流失（TEWL）并改善皮肤水合（DOI 10.3389/fmed.2020.608903）
- **LP-41**：鸡蛋白水解物 28 g/d、8 周可降低高血压成人动脉僵硬度（baPWV）并降低 hs-CRP（DOI 10.1155/ijhy/8962082）

## 6. 本轮未覆盖

下列 0 条辞条本轮**没有**做人体研究检索，不能据此判断有无临床证据：

（无，60 条已全部检索）

## 7. 局限

- 只做「有无、是否可核验」，**未做证据质量分级**（未评偏倚风险、未做 GRADE、未合并效应量）。
- 阴性结果照录：部分声明本身即为阴性或未达显著，不能反向理解为有效。
- 干预物异质性大：同一辞条下不同试验用的剂量、时长、人群不同，效应量不可直接合并。
- 未覆盖企业未公开资料与中文非核心期刊，这类证据在本目录中统一标【待核】。

