// IndexedDB 封裝：所有學習資料都存在這支手機的瀏覽器裡
const DB_NAME = 'qwerty-mobile';
const DB_VERSION = 1;
let dbPromise;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // progress: 每個詞庫的每個單字一筆 { id: 'dict|word', dict, word, stage, due, seen, wrong, last }
      const p = db.createObjectStore('progress', { keyPath: 'id' });
      p.createIndex('dict', 'dict');
      // days: 每天一筆 { date, typed, correct, wrong, reviewed, newByDict, ms }
      db.createObjectStore('days', { keyPath: 'date' });
      db.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function store(name, mode = 'readonly') {
  return (await open()).transaction(name, mode).objectStore(name);
}

export const db = {
  async progressOf(dict) {
    return wrap((await store('progress')).index('dict').getAll(dict));
  },
  async putProgress(rec) {
    return wrap((await store('progress', 'readwrite')).put(rec));
  },
  async days() {
    return wrap((await store('days')).getAll());
  },
  async putDay(rec) {
    return wrap((await store('days', 'readwrite')).put(rec));
  },
  async getSetting(key, fallback) {
    const r = await wrap((await store('settings')).get(key));
    return r ? r.value : fallback;
  },
  async setSetting(key, value) {
    return wrap((await store('settings', 'readwrite')).put({ key, value }));
  },
  async exportAll() {
    const out = { app: 'qwerty-mobile', version: 1, exportedAt: new Date().toISOString() };
    for (const name of ['progress', 'days', 'settings']) out[name] = await wrap((await store(name)).getAll());
    return out;
  },
  // 以匯入檔完全取代現有資料
  async importAll(data) {
    if (!data || data.app !== 'qwerty-mobile' || !Array.isArray(data.progress) || !Array.isArray(data.days)) {
      throw new Error('這不是本程式匯出的備份檔');
    }
    const tx = (await open()).transaction(['progress', 'days', 'settings'], 'readwrite');
    for (const name of ['progress', 'days', 'settings']) {
      const s = tx.objectStore(name);
      s.clear();
      for (const rec of data[name] ?? []) s.put(rec);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  },
};
