"""第十四批：DOI-only 行（有 literature_doi 无 PMID）摘要 + 机理/疾病零幻觉富集。

把第十三批未覆盖的 DOI-only 行（287 行 / 43 distinct DOI）纳入同一零幻觉管线：
  1) NCBI esearch db=pubmed term=<doi>[doi] 把 DOI 解析成 PMID（43 次，礼貌延迟）；
  2) 对解析出的 PMID 批量 efetch 取真摘要（复用第十二批 parse 逻辑）；
  3) experimental_evidence = 逐字标题+摘要+[Source: DOI/PMID]；
     mechanism_of_action / target_diseases 用第十三批同一确定性关键词匹配器。

诚实铁律：确定性 DOI->PMID->摘要->关键词匹配，**零 LLM 生成 = 零幻觉**；每值字面可回溯；
DOI 解析失败（如 PubMed 未收录的老 DOI）跳过留空、不编造；仅填现 NULL 列；
绝不碰 synthetic_unverified / 已完成列。备份可回滚。

用法：dry-run(默认) / --apply --yes-i-know / --rollback --yes-i-know
"""
import argparse
import asyncio
import datetime
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET  # noqa: N817

import asyncpg

DB = 'postgresql://postgres:password@localhost:5432/rmfood'
ESEARCH = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi'
EFETCH = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi'
BACKUP = 'scripts/doi_only_backup.json'
REPORT = 'scripts/doi_only_report.json'
ABSTRACT_CACHE = 'scripts/pubmed_abstract_cache.json'  # 复用/追加
UA = 'RMFOODFP-enrich/1.0 (food-derived peptide literature evidence)'

# ---- 复用第十三批确定性关键词匹配器（受控词表，零 LLM）----
MECHANISMS = {
    'ACE inhibitory': ['ace inhibitory', 'ace inhibition', 'angiotensin-converting enzyme',
                       'angiotensin converting enzyme'],
    'antioxidant': ['antioxidant', 'radical scavenging', 'free radical', 'reactive oxygen species',
                    'oxidative stress inhibition'],
    'anti-inflammatory': ['anti-inflammatory', 'antiinflammatory', 'nf-kb', 'nf-kappab',
                          'pro-inflammatory cytokine'],
    'DPP-IV inhibitory': ['dpp-iv', 'dpp4', 'dipeptidyl peptidase'],
    'antimicrobial': ['antimicrobial', 'antibacterial', 'antifungal', 'antiviral', 'bactericidal'],
    'cholesterol-lowering': ['cholesterol-lowering', 'cholesterol lowering', 'hmg-coa reductase',
                             'bile acid binding'],
    'antihypertensive': ['antihypertensive', 'blood pressure lowering', 'blood pressure reduction'],
    'immunomodulatory': ['immunomodulatory', 'immunomodulat'],
    'mineral absorption': ['calcium absorption', 'mineral absorption', 'iron absorption',
                           'mineral chelat', 'calcium-binding'],
    'appetite/satiety regulation': ['satiety', 'appetite', 'food intake'],
    'insulin sensitivity': ['insulin sensitivity', 'insulin resistant', 'glucose uptake',
                            'glucose transport'],
    'cell proliferation inhibition': ['inhibiting proliferation', 'inhibited proliferation',
                                      'apoptosis', 'cell cycle arrest'],
    'enzyme inhibitory (other)': ['inhibitory activity', 'enzyme inhibition', 'inhibitory peptide'],
    'membrane interaction': ['membrane interaction', 'membrane permeabil', 'pore formation'],
}
DISEASES = {
    'hypertension': ['hypertension', 'high blood pressure', 'hypertensive'],
    'diabetes': ['diabetes', 'diabetic', 'hyperglycemia', 'hyperglycaemia'],
    'obesity': ['obesity', 'anti-obesity', 'adiposity'],
    'cancer': ['cancer', 'tumor', 'tumour', 'antitumor', 'anticancer', 'carcinoma',
               'proliferation of cancer'],
    'cardiovascular disease': ['cardiovascular', 'atherosclerosis', 'heart disease'],
    'hyperlipidemia': ['hyperlipidemia', 'hyperlipidaemia', 'hypercholesterolemia',
                       'hypercholesterolaemia', 'dyslipidemia', 'dyslipidaemia'],
    'inflammation': ['inflammation', 'inflammatory disease'],
    'osteoporosis': ['osteoporosis', 'bone loss', 'bone mineral density'],
    'anxiety': ['anxiety', 'anxiolytic'],
    'depression': ['depression', 'depressive', 'antidepressant'],
    'insomnia': ['insomnia', 'sleep disorder'],
    'neurodegenerative disease': ['alzheimer', 'parkinson', 'neurodegenerative', 'neuroprotective'],
    'kidney disease': ['kidney disease', 'renal disease', 'nephroprotective'],
    'liver disease': ['liver disease', 'hepatic disease', 'hepatoprotective', 'fatty liver'],
    'oxidative-stress-related disease': ['oxidative stress'],
    'allergy': ['allergy', 'allergic', 'allergen'],
    'celiac disease': ['celiac', 'coeliac'],
    'wound healing': ['wound healing', 'wound repair'],
    'hyperuricemia': ['hyperuricemia', 'hyperuricaemia', 'gout'],
    'metabolic syndrome': ['metabolic syndrome'],
    'immune dysfunction': ['immunomodulat', 'immune dysfunction', 'immunostimulat'],
}


def match_terms(text, vocab):
    low = text.lower()
    return [label for label, pats in vocab.items() if any(p in low for p in pats)]


def http_get(url, timeout=40):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'replace')


def http_post(url, params, timeout=60):
    data = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(url, data=data, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'replace')


def parse_articles(xml_text):
    out = {}
    root = ET.fromstring(xml_text)
    for art in root.iter('PubmedArticle'):
        pmid_el = art.find('.//MedlineCitation/PMID')
        title_el = art.find('.//MedlineCitation/Article/ArticleTitle')
        if pmid_el is None:
            continue
        pmid = (pmid_el.text or '').strip()
        title = ''.join(title_el.itertext()).strip() if title_el is not None else ''
        abs_parts = []
        for at in art.findall('.//MedlineCitation/Article/Abstract/AbstractText'):
            label = at.get('Label')
            txt = ''.join(at.itertext()).strip()
            if txt:
                abs_parts.append(f'{label}: {txt}' if label else txt)
        out[pmid] = (title, '\n'.join(abs_parts).strip())
    return out


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--rollback', action='store_true')
    ap.add_argument('--yes-i-know', action='store_true')
    a = ap.parse_args()

    c = await asyncpg.connect(DB)

    if a.rollback:
        if not a.yes_i_know:
            print('[REFUSING] --rollback 需 --yes-i-know')
            await c.close()
            sys.exit(3)
        with open(BACKUP, encoding='utf-8') as f:
            bak = json.load(f)
        n = 0
        for r in bak['rows']:
            res = await c.execute(
                "UPDATE bioactive_peptides SET experimental_evidence=$1, mechanism_of_action=$2, "
                "target_diseases=$3 WHERE id=$4",
                r['old_ee'], r['old_moa'], r['old_td'], r['id'])
            if res and res.endswith('1'):
                n += 1
        print(f'[ROLLBACK] 还原 {n}/{len(bak["rows"])} 行')
        await c.close()
        return

    # DOI-only 行：有 DOI、references 无 PMID、experimental_evidence 为空
    rows = await c.fetch("""
        SELECT id, literature_doi, "references", experimental_evidence,
               mechanism_of_action, target_diseases
        FROM bioactive_peptides
        WHERE literature_doi IS NOT NULL
          AND ("references" IS NULL OR "references" NOT LIKE 'PMID:%')
          AND experimental_evidence IS NULL
        ORDER BY id""")
    id2doi = {}
    for r in rows:
        d = (r['literature_doi'] or '').strip()
        if d:
            id2doi[r['id']] = d
    distinct_dois = sorted(set(id2doi.values()))
    print(f'[范围] DOI-only 候选行={len(id2doi)}  distinct DOI={len(distinct_dois)}')

    # 1) DOI -> PMID（带缓存避免重复请求）
    doi2pmid_path = 'scripts/doi2pmid_cache.json'
    doi2pmid = {}
    try:
        with open(doi2pmid_path, encoding='utf-8') as f:
            doi2pmid = json.load(f)
    except FileNotFoundError:
        pass
    to_resolve = [d for d in distinct_dois if d not in doi2pmid]
    print(f'[RESOLVE] 需解析 {len(to_resolve)} 个 DOI')
    for i, doi in enumerate(to_resolve):
        term = f'{doi}[doi]'
        url = (f'{ESEARCH}?db=pubmed&term={urllib.parse.quote(term)}&retmode=json&retmax=1')
        try:
            j = json.loads(http_get(url))
            ids = j.get('esearchresult', {}).get('idlist', [])
            doi2pmid[doi] = ids[0] if ids else None
        except (urllib.error.URLError, json.JSONDecodeError, OSError) as e:
            print(f'  {doi} 解析失败: {e}')
            doi2pmid[doi] = None
        time.sleep(0.4)  # NCBI 礼貌延迟
    with open(doi2pmid_path, 'w', encoding='utf-8') as f:
        json.dump(doi2pmid, f, ensure_ascii=False)
    resolved = {d: p for d, p in doi2pmid.items() if p}
    print(f'[RESOLVE] 成功 {len(resolved)}/{len(distinct_dois)} 个 DOI -> PMID；'
          f'失败 {len(distinct_dois) - len(resolved)} 个（跳过留空）')

    # 2) 取摘要（复用/追加 abstract cache）
    try:
        with open(ABSTRACT_CACHE, encoding='utf-8') as f:
            abstracts = json.load(f)
    except FileNotFoundError:
        abstracts = {}
    need_pmids = sorted(set(resolved.values()) - set(abstracts.keys()))
    print(f'[FETCH] 需取摘要 {len(need_pmids)} 篇')
    for i in range(0, len(need_pmids), 100):
        chunk = need_pmids[i:i + 100]
        try:
            xml = http_post(EFETCH, {'db': 'pubmed', 'id': ','.join(chunk), 'retmode': 'xml'})
            got = parse_articles(xml)
            abstracts.update(got)
            print(f'  取回 {len(got)}/{len(chunk)} 篇')
        except (urllib.error.URLError, ET.ParseError, OSError) as e:
            print(f'  取摘要失败: {e}')
        time.sleep(0.5)
    with open(ABSTRACT_CACHE, 'w', encoding='utf-8') as f:
        json.dump(abstracts, f, ensure_ascii=False)

    # 3) 构造写入
    plan = []
    no_abs = 0
    for rid, doi in id2doi.items():
        pmid = resolved.get(doi)
        if not pmid:
            no_abs += 1
            continue
        title, abstract = abstracts.get(pmid, ('', ''))
        if not title and not abstract:
            no_abs += 1
            continue
        body = f'{title}\n\n{abstract}' if (title and abstract) else (title or abstract)
        new_ee = f'{body}\n\n[Source: DOI:{doi} / PubMed PMID:{pmid}, 逐字取自 NCBI E-utilities]'
        text = f'{title}\n{abstract}'
        r = next(x for x in rows if x['id'] == rid)
        new_moa = r['mechanism_of_action']
        new_td = r['target_diseases']
        if new_moa is None:
            mech = match_terms(text, MECHANISMS)
            new_moa = ', '.join(mech) if mech else None
        if new_td is None:
            dis = match_terms(text, DISEASES)
            new_td = ', '.join(dis) if dis else None
        plan.append({'id': rid, 'doi': doi, 'pmid': pmid, 'ee': new_ee, 'moa': new_moa,
                     'td': new_td, 'old_ee': r['experimental_evidence'],
                     'old_moa': r['mechanism_of_action'], 'old_td': r['target_diseases']})

    n_ee = sum(1 for p in plan if p['ee'])
    n_moa = sum(1 for p in plan if p['moa'])
    n_td = sum(1 for p in plan if p['td'])
    print(f'[计划] 可填={len(plan)} 行  EE={n_ee}  MOA={n_moa}  TD={n_td}  无摘要跳过={no_abs}')
    if not a.apply:
        print('[dry-run] 未写库。')
        await c.close()
        return
    if not a.yes_i_know:
        print('[REFUSING] --apply 需 --yes-i-know')
        await c.close()
        sys.exit(3)

    with open(BACKUP, 'w', encoding='utf-8') as f:
        json.dump({'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
                   'note': 'DOI-only 行零幻觉富集备份', 'rows': plan}, f, ensure_ascii=False)
    print(f'[BACKUP] {len(plan)} 行 -> {BACKUP}')

    applied = 0
    for p in plan:
        res = await c.execute(
            "UPDATE bioactive_peptides SET experimental_evidence=$1, mechanism_of_action=$2, "
            "target_diseases=$3 WHERE id=$4", p['ee'], p['moa'], p['td'], p['id'])
        if res and res.endswith('1'):
            applied += 1
    print(f'[APPLY] 写入 {applied}/{len(plan)} 行')

    # 回溯校验：mechanism/diseases 每词须在摘要逐字出现
    verify_fail = 0
    for p in plan[:40]:
        title, abstract = abstracts.get(p['pmid'], ('', ''))
        text = f'{title}\n{abstract}'.lower()
        for col, vocab in (('moa', MECHANISMS), ('td', DISEASES)):
            val = p[col]
            if not val:
                continue
            for term in [t.strip() for t in val.split(',')]:
                pats = vocab.get(term, [])
                if pats and not any(pt in text for pt in pats):
                    verify_fail += 1
    print(f'[VERIFY] 抽样回溯 {min(40, len(plan))} 行，字面不匹配={verify_fail}（应0）')

    ee_n = await c.fetchval('SELECT COUNT(experimental_evidence) FROM bioactive_peptides')
    moa_n = await c.fetchval('SELECT COUNT(mechanism_of_action) FROM bioactive_peptides')
    td_n = await c.fetchval('SELECT COUNT(target_diseases) FROM bioactive_peptides')
    report = {
        'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
        'method': 'DOI->PMID(esearch)->摘要(efetch)->确定性关键词匹配，零LLM生成=零幻觉',
        'doi_only_rows_scanned': len(id2doi), 'distinct_dois': len(distinct_dois),
        'dois_resolved_to_pmid': len(resolved), 'dois_unresolved_skipped': len(distinct_dois) - len(resolved),
        'rows_filled': applied, 'rows_no_abstract_skipped': no_abs,
        'db_experimental_evidence': ee_n, 'db_mechanism_of_action': moa_n, 'db_target_diseases': td_n,
        'sample_verify_literal_mismatch': verify_fail,
        'honest_rule': 'DOI解析失败留空；零LLM；仅填NULL列；不碰synthetic_unverified',
        'backup': BACKUP, 'rollback': '--rollback --yes-i-know',
    }
    with open(REPORT, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f'[REPORT] -> {REPORT}\n[验证] EE={ee_n} MOA={moa_n} TD={td_n}')
    await c.close()

asyncio.run(main())
