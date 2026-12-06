// 把 raw-dicts/ 內的 Qwerty Learner 詞庫轉成繁體、精簡後輸出到 dicts/
// 用法：node tools/build-dicts.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as OpenCC from 'opencc-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const toTW = OpenCC.Converter({ from: 'cn', to: 'twp' });

const DICTS = [
  { id: 'junior-basic', src: 'ChuZhongluan_2_T.json', name: '國中基礎', desc: '最常用的入門單字' },
  { id: 'junior-core', src: 'ZhongKaoHeXin.json', name: '國中核心', desc: '國中階段完整核心字' },
  { id: 'senior-3500', src: 'GaoKao_3500.json', name: '高中 3500', desc: '高中程度常用字' },
  { id: 'toeic', src: 'TOEIC.json', name: '多益', desc: '職場與多益常見字' },
];

mkdirSync(join(root, 'dicts'), { recursive: true });
const index = [];
for (const d of DICTS) {
  const raw = JSON.parse(readFileSync(join(root, 'raw-dicts', d.src), 'utf8'));
  const seen = new Set();
  const words = [];
  for (const w of raw) {
    const name = String(w.name ?? '').trim();
    if (!/^[A-Za-z][A-Za-z '\-.]*$/.test(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const trans = toTW((w.trans ?? []).slice(0, 3).join('；').replace(/\s+/g, ' ').trim());
    if (!trans) continue;
    words.push([name, trans, String(w.usphone ?? '').trim()]);
  }
  writeFileSync(join(root, 'dicts', `${d.id}.json`), JSON.stringify(words));
  index.push({ id: d.id, name: d.name, desc: d.desc, count: words.length });
  console.log(d.id, raw.length, '->', words.length, JSON.stringify(words[0]));
}
writeFileSync(join(root, 'dicts', 'index.json'), JSON.stringify(index, null, 1));
