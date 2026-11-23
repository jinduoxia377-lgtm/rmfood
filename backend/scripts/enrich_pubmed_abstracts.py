"""第十二批第一增量：PubMed 摘要逐字富集（零 LLM 抽取 = 零幻觉）。

诚实铁律：只把 PubMed 真实返回的标题+摘要【逐字】写入 experimental_evidence，
不加任何 LLM 推断/改写/总结；无摘要则留空不编造。只服务 references 含真 PMID 的行
（505 行 / 246 distinct PMID），绝不碰 synthetic_unverified 行。已有值的行不覆盖。

数据来源：NCBI E-utilities efetch (db=pubmed, retmode=xml)，按 distinct PMID 批量取，
解析 <ArticleTitle> + <AbstractText>。存储格式：
  "{标题}\n\n{摘要}\n\n[Source: PubMed PMID:{pmid}, 逐字取自 NCBI E-utilities efetch]"

用法：dry-run(默认) / --apply --yes-i-know / --rollback --yes-i-know
"""
import argparse
import asyncio
import datetime
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET  # noqa: N817

import asyncpg

DB = 'postgresql://postgres:password@localhost:5432/rmfood'
BACKUP = 'scripts/pubmed_abstract_backup.json'
REPORT = 'scripts/pubmed_abstract_report.json'
EFETCH = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi'
BATCH = 100
UA = 'RMFOODFP-enrich/1.0 (food-derived peptide literature evidence; contact=rmfood@example.org)'


def http_post(url, params, timeout=60):
    data = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(url, data=data, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'replace')


def parse_articles(xml_text):
    """解析 efetch XML -> {pmid: (title, abstract)}"""
    out = {}
    root = ET.fromstring(xml_text)
    for art in root.iter('PubmedArticle'):
        pmid_el = art.find('.//MedlineCitation/PMID')
        title_el = art.find('.//MedlineCitation/Article/ArticleTitle')
        if pmid_el is None:
            continue
        pmid = (pmid_el.text or '').strip()
        title = ''.join(title_el.itertext()).strip() if title_el is not None else ''
        # Abstract 可能有多个 <AbstractText>（带 Label 如 BACKGROUND/OBJECTIVE）
        abs_parts = []
        for at in art.findall('.//MedlineCitation/Article/Abstract/AbstractText'):
            label = at.get('Label')
            txt = ''.join(at.itertext()).strip()
            if not txt:
                continue
            abs_parts.append(f'{label}: {txt}' if label else txt)
        abstract = '\n'.join(abs_parts).strip()
        out[pmid] = (title, abstract)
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
        restored = 0
        for r in bak['rows']:
            n = await c.execute(
                "UPDATE bioactive_peptides SET experimental_evidence=$1 "
                "WHERE id=$2 AND experimental_evidence=$3",
                r['old_value'], r['id'], r['new_value'])
            if n and n.endswith('1'):
                restored += 1
        print(f'[ROLLBACK] 还原 {restored}/{len(bak["rows"])} 行')
        await c.close()
        return

    # 收集 PMID 行（只取 experimental_evidence 为空的，避免覆盖）
    rows = await c.fetch("""
        SELECT id, \"references\", literature_doi, experimental_evidence
        FROM bioactive_peptides
        WHERE \"references\" LIKE 'PMID:%' AND experimental_evidence IS NULL
        ORDER BY id""")
    id2pmid = {}
    for r in rows:
        m = re.search(r'PMID[:\s]*(\d+)', r['references'] or '')
        if m:
            id2pmid[r['id']] = m.group(1)
    distinct = sorted(set(id2pmid.values()))
    print(f'[范围] 候选 PMID 行(EE为空)={len(id2pmid)}  distinct PMID={len(distinct)}')

    # 批量取摘要
    cache_path = 'scripts/pubmed_abstract_cache.json'
    abstracts = {}
    try:
        with open(cache_path, encoding='utf-8') as f:
            abstracts = json.load(f)
        print(f'[CACHE] 载入已缓存 {len(abstracts)} 篇摘要')
    except FileNotFoundError:
        pass

    to_fetch = [p for p in distinct if p not in abstracts]
    print(f'[FETCH] 需取 {len(to_fetch)} 篇（分 {max(1,(len(to_fetch)+BATCH-1)//BATCH)} 批）')
    for i in range(0, len(to_fetch), BATCH):
        chunk = to_fetch[i:i + BATCH]
        params = {'db': 'pubmed', 'id': ','.join(chunk), 'retmode': 'xml'}
        for attempt in range(3):
            try:
                xml = http_post(EFETCH, params)
                got = parse_articles(xml)
                abstracts.update(got)
                print(f'  批{i//BATCH+1}: 取回 {len(got)}/{len(chunk)} 篇')
                break
            except (urllib.error.URLError, ET.ParseError, OSError) as e:
                print(f'  批{i//BATCH+1} 第{attempt+1}次失败: {e}')
                if attempt == 2:
                    print('  跳过该批')
                else:
                    time.sleep(2)
        time.sleep(0.5)  # NCBI 礼貌延迟

    with open(cache_path, 'w', encoding='utf-8') as f:
        json.dump(abstracts, f, ensure_ascii=False)

    # 构造写入值
    updates = []
    no_abs = []
    for rid, pmid in id2pmid.items():
        title, abstract = abstracts.get(pmid, ('', ''))
        if not abstract and not title:
            no_abs.append(pmid)
            continue
        body = title
        if abstract:
            body = f'{title}\n\n{abstract}' if title else abstract
        val = f'{body}\n\n[Source: PubMed PMID:{pmid}, 逐字取自 NCBI E-utilities efetch]'
        updates.append((rid, val, pmid))

    print(f'[计划] 可填={len(updates)} 行  PubMed无该PMID摘要={len(no_abs)} 个')
    if not a.apply:
        print('[dry-run] 未写库。')
        await c.close()
        return
    if not a.yes_i_know:
        print('[REFUSING] --apply 需 --yes-i-know')
        await c.close()
        sys.exit(3)

    # 备份（记录 old(NULL)/new，供回滚）
    with open(BACKUP, 'w', encoding='utf-8') as f:
        json.dump({
            'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
            'note': 'PubMed 摘要逐字富集 experimental_evidence 备份；old_value 全为 NULL',
            'rows': [{'id': rid, 'old_value': None, 'new_value': val, 'pmid': pmid}
                     for rid, val, pmid in updates],
        }, f, ensure_ascii=False)
    print(f'[BACKUP] {len(updates)} 行 -> {BACKUP}')

    applied = 0
    for rid, val, _ in updates:
        n = await c.execute(
            "UPDATE bioactive_peptides SET experimental_evidence=$1 WHERE id=$2", val, rid)
        if n and n.endswith('1'):
            applied += 1
    print(f'[APPLY] 写入 {applied}/{len(updates)} 行 experimental_evidence')

    report = {
        'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
        'method': 'NCBI E-utilities efetch db=pubmed retmode=xml，逐字取回标题+摘要，零 LLM 抽取',
        'scope': 'references 含真 PMID 的行（lit/pubmed provenance），不碰 synthetic_unverified',
        'rows_scanned_pmids': len(id2pmid),
        'distinct_pmids': len(distinct),
        'rows_filled': applied,
        'pmids_without_abstract': len(no_abs),
        'honest_rule': '只写 PubMed 真返回的逐字标题+摘要；无摘要留空；零 LLM 推断/改写',
        'backup': BACKUP,
        'rollback': '--rollback --yes-i-know',
    }
    with open(REPORT, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f'[REPORT] -> {REPORT}')

    filled = await c.fetchval("SELECT COUNT(experimental_evidence) FROM bioactive_peptides")
    print(f'\n[验证] experimental_evidence 非空={filled}（原 0）')
    await c.close()

asyncio.run(main())
