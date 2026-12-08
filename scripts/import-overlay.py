#!/usr/bin/env python3
"""把題庫補標成果（BACKLOG A4 英語版本、A5 國文單元）整理成 data/overlay/ 的精簡對照表。

用法：python3 -I scripts/import-overlay.py <成果資料夾>
  <成果資料夾>/A4_english_publisher/out/papers.jsonl   每份英語卷一行 {paper_id, publisher, confidence, evidence, note}
  <成果資料夾>/A5_guowen_unit/out/shard_*.jsonl        每題一行 {id, publisher, unit_code, confidence, note}

只收有答案、信心 high／mid 的；理由（evidence／note）不收進來（原始檔留在交接處）。
OLE-QS 不改：scripts/build-bank.mjs 建題目池時疊上去。
"""
import glob, json, os, sys

src = sys.argv[1]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'overlay')
os.makedirs(root, exist_ok=True)
OK = {'high', 'mid'}

en = {}
for line in open(os.path.join(src, 'A4_english_publisher', 'out', 'papers.jsonl'), encoding='utf-8'):
    r = json.loads(line)
    if r.get('publisher') and r.get('confidence') in OK:
        en[r['paper_id']] = r['publisher']
zh = {}
for f in sorted(glob.glob(os.path.join(src, 'A5_guowen_unit', 'out', '*.jsonl'))):
    for line in open(f, encoding='utf-8'):
        r = json.loads(line)
        if r.get('publisher') and r.get('unit_code') and r.get('confidence') in OK:
            zh[r['id']] = [r['publisher'], r['unit_code']]

note = '題庫補標（docs/BACKLOG.md A4／A5），由 scripts/import-overlay.py 產生；scripts/build-bank.mjs 疊在 OLE-QS 匯出檔上，不改 OLE-QS。'
json.dump({'note': note, 'papers': dict(sorted(en.items()))}, open(os.path.join(root, 'english-publisher.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
json.dump({'note': note, 'questions': dict(sorted(zh.items()))}, open(os.path.join(root, 'chinese-units.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(f'英語版本：{len(en)} 份卷；國文單元：{len(zh)} 題')
