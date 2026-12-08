#!/usr/bin/env python3
"""從 CODEX 診斷資產包（math_diagnostic_knowledge_graph.json）匯出國中數學診斷節點與先備邊 → lib/data/diag-math.json

用法：python3 scripts/import-diag-pack.py <資產包資料夾>
只取國中（7-1～9-2）；節點的題型鍵與題庫 100% 對應（2026-12-03 核對 648/648）。
先備邊合併 lib/prereq.ts（Self-learning-sys）與資產包：資產包有的邊帶強度、理由、考前／段考中可否回溯。
"""
import json, re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
pack = pathlib.Path(sys.argv[1])
g = json.load(open(pack / 'math_diagnostic_knowledge_graph.json', encoding='utf-8'))

TIER = {'Basic': 1, 'Standard': 2, 'Advanced': 3}
nodes = []
for n in g['skill_nodes']:
    if n['stage'] != '國中':
        continue
    nodes.append({
        'id': n['node_id'], 'book': n['book'], 'unit': n['unit_code'].split('_', 1)[1],
        'tier': TIER[n['mst_tier']], 'name': n['node_name'].split('：', 1)[-1] if '：' in n['node_name'] else n['node_name'],
        'title': n['node_name'].split('：', 1)[0],
        'items': [k.strip() for k in n['item_keys'].split(',') if k.strip()],
    })

edges = {}
src = (root / 'lib' / 'prereq.ts').read_text(encoding='utf-8')
for t, lst in re.findall(r"'(\d-\d:[\d-]+)': \[([^\]]*)\]", src):
    for p in re.findall(r"'(\d-\d:[\d-]+)'", lst):
        edges[(p, t)] = {'from': p, 'to': t, 'strength': 'strong', 'reason': '', 'preExam': False, 'midSemester': True, 'source': 'self-learning'}
for e in g['prerequisite_dag_edges']:
    p, t = e['prereq_code'].replace('_', ':'), e['target_code'].replace('_', ':')
    if t[0] not in '789':
        continue
    cur = edges.get((p, t), {'from': p, 'to': t, 'source': 'codex-pack'})
    cur.update({'strength': 'strong' if e['strength'] == '強先備' else 'support', 'reason': e['reason'],
                'preExam': e['allow_pre_exam_14d'] == 'YES', 'midSemester': e['allow_mid_semester'] == 'YES'})
    if cur.get('source') == 'self-learning':
        cur['source'] = 'both'
    edges[(p, t)] = cur

out = {
    'source': 'CODEX Diagnostic System Complete Pack（Wave 0 數學知識圖譜）＋ Self-learning-sys lib/prereq.ts',
    'note': '由 scripts/import-diag-pack.py 產生，請勿手改。tier：1 基礎、2 標準、3 進階。邊的 from/to 是「冊:單元」。',
    'nodes': nodes,
    'edges': sorted(edges.values(), key=lambda e: (e['to'], e['from'])),
}
dst = root / 'lib' / 'data' / 'diag-math.json'
dst.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{len(nodes)} 節點、{len(edges)} 條先備邊 → {dst.relative_to(root)}')
