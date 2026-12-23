/**
 * 黄芪案例 · 已核验的化合物—食源活性多肽关系（构建期快照）
 *
 * 当前唯一证据记录：Astragalus polysaccharide (APS) × bovine bone collagen peptide (BBCP)。
 * 来源：Food & Function, 2026, 17(4): 2003–2017. DOI 10.1039/d5fo05131b.
 *
 * 关系类型（relationType）：combination_synergy — 联用协同；不是直接结合/结合常数。
 * 证据等级（evidenceLevel）：peer_reviewed_research_article — 同行评议研究论文（摘要级）；
 *   原文摘要：The BBCP/APS combination synergistically promotes osteoblast function and
 *   increases bone mineral density by activating the p38 MAPK pathway.
 * 该记录来自文献；不是 cross-search 的药材级候选，也不是平台候选肽。
 *
 * 注意：Astragaloside IV 的 pPB / cardiac-targeting / Timovial–Epivial 相关文献
 * 是合成靶向肽的递送体系，不属于“食源活性多肽”，故意不收入本表。
 * 黄芪甲苷 IV、毛蕊异黄酮、芒柄花素、黄芪甲苷 I 的化合物—食源肽直接关系：
 * 目前未找到带引用的核验记录；保持空白，绝不补造。
 */
export interface CaseRelationReference {
  doi: string;
  url: string;
}

export interface CaseRelationSource {
  title: string;
  journal: string;
  publisher: string;
  year: number;
  volume: string;
  issue: string;
  pages: string;
  authors: string[];
  citation: string;
}

export type CaseRelationType = 'combination_synergy';
export type CaseEvidanceLevel = 'peer_reviewed_research_article';

export interface CaseRelation {
  id: string;
  compoundApi: string;
  compoundAbbr: string;
  peptideApi: string;
  peptideAbbr: string;
  relationType: CaseRelationType;
  evidenceLevel: CaseEvidanceLevel;
  evidenceNote: string;
  source: CaseRelationSource;
  reference: CaseRelationReference;
}

export const HUANGQI_CASE_RELATIONS: CaseRelation[] = [
  {
    id: 'aps-bbcp-combination-synergy',
    compoundApi: 'Astragalus polysaccharide',
    compoundAbbr: 'APS',
    peptideApi: 'bovine bone collagen peptide',
    peptideAbbr: 'BBCP',
    relationType: 'combination_synergy',
    evidenceLevel: 'peer_reviewed_research_article',
    evidenceNote:
      'The BBCP/APS combination synergistically promotes osteoblast function and ' +
      'increases bone mineral density by activating the p38 MAPK pathway.',
    source: {
      title:
        'Ameliorating effect of bovine bone collagen peptide/astragalus polysaccharide combination ' +
        'on bone mineral density and its underlying mechanism',
      journal: 'Food & Function',
      publisher: 'Royal Society of Chemistry (RSC)',
      year: 2026,
      volume: '17',
      issue: '4',
      pages: '2003-2017',
      authors: [
        'Xiaozhou Wang', 'Shikun Suo', 'Yanli Wang', 'Daodong Pan',
        'Lihui Du', 'Juan Wang', 'Xinchang Gao', 'Yali Dang',
      ],
      citation: 'Wang X. et al., Food & Function 2026;17(4):2003–2017.',
    },
    reference: {
      doi: '10.1039/d5fo05131b',
      url: 'https://doi.org/10.1039/d5fo05131b',
    },
  },
];

export default HUANGQI_CASE_RELATIONS;
