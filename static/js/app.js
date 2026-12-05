/**
 * AppState: 本地存儲與全域狀態管理
 */
/**
 * 智慧中英雙向自動分離器
 * 將混在一起輸入的 "* triumph (n) 勝利；巨大成功"、"noble 高貴的；貴族的" 或 "workout（尤指體育的）訓練，鍛鍊"
 * 自動乾淨拆解為純英文單字、標準詞性與純中文釋義，絕不殘留 "自訂詞彙" 或項目符號
 */
function smartSplitEnZh(rawWord, rawDef, defaultPos = 'n.') {
  const stripMarkers = (s) => String(s || '')
    .replace(/^[\s*•·★☆※▪▸●○\-–—]+/, '')
    .replace(/^(?:\(?\d{1,3}[\)\.\、\]]\s*)/, '')
    .trim();

  const normalizePos = (rawPos) => {
    if (!rawPos) return '';
    const cleaned = String(rawPos).replace(/^[\(\[（\s]+|[\)\]）\s]+$/g, '').trim();
    const parts = cleaned.split('/').map(p => {
      const m = p.trim().match(/^(vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?$/i);
      if (!m) return '';
      const low = m[1].toLowerCase();
      if (low === 'idiom') return 'idiom';
      if (low === 'vt' || low === 'vi') return 'v.';
      return low + '.';
    }).filter(Boolean);
    return Array.from(new Set(parts)).join('/');
  };

  let word = stripMarkers(rawWord);
  let defin = String(rawDef || '').trim();

  // 若舊資料因錯誤導致 word 與 definition 完全相同，視為定義待重新拆解
  if (defin && stripMarkers(defin) === word) {
    defin = '';
  }

  const isDummyDef = !defin || ['自訂詞彙', '自訂片語', '圖片識別單字', '圖片識別片語', '自訂單字'].includes(defin);
  const posInWordRegex = /[\(\[（]\s*(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?(?:\s*\/\s*(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?)*\s*[\)\]）]/i;
  const hasZhInWord = /[\u4e00-\u9fff]/.test(word);
  const hasPosInWord = posInWordRegex.test(word);

  // 若英文欄位已純淨且定義已是有效中文，只檢查定義開頭是否殘留詞性標記
  if (!hasZhInWord && !hasPosInWord && !isDummyDef && defin) {
    let cleanDef = defin;
    let outPos = defaultPos;
    const defPosMatch = cleanDef.match(/^[\(\[（]?\s*((?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?(?:\s*\/\s*(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?)*)\s*[\)\]）]?\s*(.*)$/i);
    if (defPosMatch && defPosMatch[2] && /[\u4e00-\u9fff]/.test(defPosMatch[2])) {
      const np = normalizePos(defPosMatch[1]);
      if (np) {
        outPos = np;
        cleanDef = defPosMatch[2].trim();
      }
    }
    return { word, definition: cleanDef, pos: outPos };
  }

  // 合併待解析文字
  const combined = stripMarkers((isDummyDef || !defin) ? word : `${word} ${defin}`);

  // 1. 檢查明確的雙欄分隔符（tab、破折號、冒號），避免誤切英文連字號(well-known)或中文逗號
  const delimMatch = combined.match(/^(.+?)\s*(?:\t+|\s+[\-\—\–]+\s+|\s*[:：]\s*)\s*(.+)$/);
  if (delimMatch) {
    const p1 = stripMarkers(delimMatch[1]);
    const p2 = delimMatch[2].trim();
    const p1IsEn = /[a-zA-Z]/.test(p1) && !/[\u4e00-\u9fff]/.test(p1);
    const p2IsEn = /[a-zA-Z]/.test(p2) && !/[\u4e00-\u9fff]/.test(p2);
    if (p1IsEn && /[\u4e00-\u9fff]/.test(p2)) {
      const sub = smartSplitEnZh(`${p1} ${p2}`, '', defaultPos);
      if (sub.word && sub.definition) return sub;
    } else if (p2IsEn && /[\u4e00-\u9fff]/.test(p1)) {
      const sub = smartSplitEnZh(`${p2} ${p1}`, '', defaultPos);
      if (sub.word && sub.definition) return sub;
    }
  }

  // 2. 匹配：英文單字/片語 + 可選詞性標記 (n)/(v.)/[adj.]/n. + 中文釋義（可含中文前括號如（尤指體育的））
  const m = combined.match(/^([a-zA-Z][a-zA-Z0-9\s\-\'\.\/]*?)\s*(?:([\(\[（]\s*(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?(?:\s*\/\s*(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?)*\s*[\)\]）])|\b((?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.(?:\s*\/\s*(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.)*))?\s*[\-\—\–:：\/]?\s*([\u4e00-\u9fff（\(].*)$/i);
  if (m) {
    let enPart = stripMarkers(m[1]).replace(/\s+(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr)\.?$/i, '').trim();
    const rawPosTag = m[2] || m[3] || '';
    let zhPart = (m[4] || '').trim();
    let detectedPos = normalizePos(rawPosTag) || defaultPos;

    // 若中文開頭仍是另一個詞性括號（例如 "triumph (n) (v) 勝利"），一併提取
    const extraPos = zhPart.match(/^[\(\[（]\s*((?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?(?:\s*\/\s*(?:vt|vi|v|n|adj|adv|prep|conj|pron|phr|idiom)\.?)*)\s*[\)\]）]\s*(.*)$/i);
    if (extraPos && extraPos[2]) {
      const np2 = normalizePos(extraPos[1]);
      if (np2) {
        detectedPos = np2;
        zhPart = extraPos[2].trim();
      }
    }

    if (enPart) {
      return { word: enPart, definition: zhPart || defin || enPart, pos: detectedPos };
    }
  }

  // 3. 匹配中文在先，英文在後：例如 "高貴的 noble (adj.)"
  const mRev = combined.match(/^([\u4e00-\u9fff\s，；、。（）\(\)]+)\s+([a-zA-Z][a-zA-Z0-9\s\-\'\.]*?)(?:\s*[\(\[（]([^\)）\]]+)[\)\]）])?$/);
  if (mRev) {
    const np = normalizePos(mRev[3]);
    return {
      word: stripMarkers(mRev[2]),
      definition: mRev[1].trim(),
      pos: np || defaultPos
    };
  }

  return { word, definition: isDummyDef ? word : defin, pos: defaultPos };
}

window.smartSplitEnZh = smartSplitEnZh;

const AppState = {
  MASTERED_KEY: 'apex_mastered_words_v1',
  STARRED_KEY: 'apex_starred_words_v1',
  PHRASES_KEY: 'apex_phrases_v1',
  WB_CATEGORIES_KEY: 'apex_wb_categories_v1',
  STATS_KEY: 'apex_learning_stats_v1',
  THEME_KEY: 'apex_theme_v1',
  ACCENT_KEY: 'apex_accent_v1',
  DEFAULT_WB_CATEGORIES: ['一次段考', '二次段考', '三次段考'],

  /** 收藏變動後通知雲端同步（未登入時為空操作） */
  notifySync() {
    if (window.AuthModule && typeof window.AuthModule.schedulePush === 'function') {
      window.AuthModule.schedulePush();
    }
  },

  getMasteredIds() {
    try {
      return JSON.parse(localStorage.getItem(this.MASTERED_KEY) || '[]');
    } catch {
      return [];
    }
  },

  addMasteredId(id) {
    const list = this.getMasteredIds();
    if (!list.includes(id)) {
      list.push(id);
      localStorage.setItem(this.MASTERED_KEY, JSON.stringify(list));
      this.notifySync();
    }
  },

  removeMasteredId(id) {
    let list = this.getMasteredIds();
    list = list.filter(item => item !== id);
    localStorage.setItem(this.MASTERED_KEY, JSON.stringify(list));
    this.notifySync();
  },

  getStarredWords() {
    try {
      const list = JSON.parse(localStorage.getItem(this.STARRED_KEY) || '[]');
      let hasChanges = false;
      const normalized = list.map(item => {
        const parsed = smartSplitEnZh(item.word, item.definition, item.pos);
        const nextPos = parsed.pos || item.pos || 'n.';
        if (parsed.word !== item.word || parsed.definition !== item.definition || nextPos !== item.pos) {
          hasChanges = true;
          return {
            ...item,
            word: parsed.word,
            definition: parsed.definition,
            pos: nextPos
          };
        }
        return item;
      });
      if (hasChanges) {
        localStorage.setItem(this.STARRED_KEY, JSON.stringify(normalized));
      }
      return normalized;
    } catch {
      return [];
    }
  },

  isWordStarred(word) {
    const list = this.getStarredWords();
    return list.some(item => item.word.toLowerCase() === word.toLowerCase());
  },

  addCustomWordToWordbook(wordObj) {
    let list = this.getStarredWords();
    const existingIndex = list.findIndex(item => item.word.toLowerCase() === wordObj.word.toLowerCase());
    const existingCat = existingIndex >= 0 ? (list[existingIndex].category || '') : '';
    const newEntry = {
      word: wordObj.word.trim(),
      phonetic: (wordObj.phonetic || '').trim(),
      pos: (wordObj.pos || 'n.').trim(),
      definition: (wordObj.definition || '').trim(),
      example: (wordObj.example || '').trim(),
      exampleTranslation: (wordObj.exampleTranslation || '').trim(),
      category: wordObj.category !== undefined ? String(wordObj.category).trim() : existingCat,
      dateAdded: new Date().toLocaleDateString()
    };

    if (existingIndex >= 0) {
      list[existingIndex] = { ...list[existingIndex], ...newEntry };
    } else {
      list.unshift(newEntry);
    }
    localStorage.setItem(this.STARRED_KEY, JSON.stringify(list));
    this.updateStarredBadge();
    this.notifySync();
    if (window.DailyPoolModule && window.DailyPoolModule.currentOverview) {
      window.DailyPoolModule.renderDashboardCards(window.DailyPoolModule.currentOverview);
    }
    return true;
  },

  toggleStarWord(wordObj) {
    let list = this.getStarredWords();
    const existingIndex = list.findIndex(item => item.word.toLowerCase() === wordObj.word.toLowerCase());
    if (existingIndex >= 0) {
      list.splice(existingIndex, 1);
      localStorage.setItem(this.STARRED_KEY, JSON.stringify(list));
      this.updateStarredBadge();
      this.notifySync();
      if (window.DailyPoolModule && window.DailyPoolModule.currentOverview) {
        window.DailyPoolModule.renderDashboardCards(window.DailyPoolModule.currentOverview);
      }
      return false;
    } else {
      list.unshift({
        word: wordObj.word,
        phonetic: wordObj.phonetic || '',
        pos: wordObj.pos || '',
        definition: wordObj.definition || '',
        example: wordObj.example || '',
        dateAdded: new Date().toLocaleDateString()
      });
      localStorage.setItem(this.STARRED_KEY, JSON.stringify(list));
      this.updateStarredBadge();
      this.notifySync();
      if (window.DailyPoolModule && window.DailyPoolModule.currentOverview) {
        window.DailyPoolModule.renderDashboardCards(window.DailyPoolModule.currentOverview);
      }
      return true;
    }
  },

  clearAllStarred() {
    localStorage.removeItem(this.STARRED_KEY);
    this.updateStarredBadge();
    this.notifySync();
    if (window.DailyPoolModule && window.DailyPoolModule.currentOverview) {
      window.DailyPoolModule.renderDashboardCards(window.DailyPoolModule.currentOverview);
    }
  },

  /* ---------- 片語收藏 (Phrases) ---------- */

  getPhrases() {
    try {
      const list = JSON.parse(localStorage.getItem(this.PHRASES_KEY) || '[]');
      let hasChanges = false;
      const normalized = list.map(item => {
        const parsed = smartSplitEnZh(item.word, item.definition, item.pos || 'phr.');
        const nextPos = parsed.pos || item.pos || 'phr.';
        if (parsed.word !== item.word || parsed.definition !== item.definition || nextPos !== item.pos) {
          hasChanges = true;
          return {
            ...item,
            word: parsed.word,
            definition: parsed.definition,
            pos: nextPos
          };
        }
        return item;
      });
      if (hasChanges) {
        localStorage.setItem(this.PHRASES_KEY, JSON.stringify(normalized));
      }
      return normalized;
    } catch {
      return [];
    }
  },

  isPhraseSaved(phrase) {
    if (!phrase) return false;
    return this.getPhrases().some(item => item.word.toLowerCase() === phrase.toLowerCase());
  },

  addCustomPhraseToWordbook(phraseObj) {
    const list = this.getPhrases();
    const existingIndex = list.findIndex(item => item.word.toLowerCase() === phraseObj.word.toLowerCase());
    const existingCat = existingIndex >= 0 ? (list[existingIndex].category || '') : '';
    const newEntry = {
      word: phraseObj.word.trim(),
      phonetic: (phraseObj.phonetic || '').trim(),
      pos: (phraseObj.pos || 'phr.').trim(),
      definition: (phraseObj.definition || '').trim(),
      example: (phraseObj.example || '').trim(),
      exampleTranslation: (phraseObj.exampleTranslation || '').trim(),
      category: phraseObj.category !== undefined ? String(phraseObj.category).trim() : existingCat,
      dateAdded: new Date().toLocaleDateString(),
      kind: 'phrase'
    };

    if (existingIndex >= 0) {
      list[existingIndex] = { ...list[existingIndex], ...newEntry };
    } else {
      list.unshift(newEntry);
    }
    localStorage.setItem(this.PHRASES_KEY, JSON.stringify(list));
    this.updateStarredBadge();
    this.notifySync();
    return true;
  },

  removePhrase(phrase) {
    const list = this.getPhrases().filter(item => item.word.toLowerCase() !== phrase.toLowerCase());
    localStorage.setItem(this.PHRASES_KEY, JSON.stringify(list));
    this.updateStarredBadge();
    this.notifySync();
  },

  clearAllPhrases() {
    localStorage.removeItem(this.PHRASES_KEY);
    this.updateStarredBadge();
    this.notifySync();
  },

  /* ---------- 生字本自訂分類 (Wordbook Categories) ---------- */

  getWordbookCategories() {
    try {
      const raw = localStorage.getItem(this.WB_CATEGORIES_KEY);
      let cats;
      if (raw === null) {
        cats = [...this.DEFAULT_WB_CATEGORIES];
        localStorage.setItem(this.WB_CATEGORIES_KEY, JSON.stringify(cats));
      } else {
        cats = JSON.parse(raw);
        if (!Array.isArray(cats)) cats = [...this.DEFAULT_WB_CATEGORIES];
      }
      const seen = new Set(cats.map(c => String(c).trim()).filter(Boolean));
      // 確保單字／片語中已使用的分類名稱也在清單內
      [...this.getStarredWords(), ...this.getPhrases()].forEach(item => {
        const c = (item.category || '').trim();
        if (c && !seen.has(c)) {
          seen.add(c);
          cats.push(c);
        }
      });
      return Array.from(seen);
    } catch {
      return [...this.DEFAULT_WB_CATEGORIES];
    }
  },

  addWordbookCategory(name) {
    const clean = String(name || '').trim().slice(0, 30);
    if (!clean || clean === '全部' || clean === '未分類') return false;
    const cats = this.getWordbookCategories();
    if (cats.includes(clean)) return false;
    cats.push(clean);
    localStorage.setItem(this.WB_CATEGORIES_KEY, JSON.stringify(cats));
    this.notifySync();
    return true;
  },

  deleteWordbookCategory(name) {
    const target = String(name || '').trim();
    if (!target) return false;
    const cats = this.getWordbookCategories().filter(c => c !== target);
    localStorage.setItem(this.WB_CATEGORIES_KEY, JSON.stringify(cats));

    // 將原本屬於此分類的單字／片語移回未分類
    const updateList = (key, list) => {
      let changed = false;
      const next = list.map(item => {
        if ((item.category || '').trim() === target) {
          changed = true;
          return { ...item, category: '' };
        }
        return item;
      });
      if (changed) localStorage.setItem(key, JSON.stringify(next));
    };
    updateList(this.STARRED_KEY, this.getStarredWords());
    updateList(this.PHRASES_KEY, this.getPhrases());

    this.notifySync();
    return true;
  },

  renameWordbookCategory(oldName, newName) {
    const oldClean = String(oldName || '').trim();
    const newClean = String(newName || '').trim().slice(0, 30);
    if (!oldClean || !newClean || oldClean === newClean || newClean === '全部' || newClean === '未分類') return false;
    const cats = this.getWordbookCategories();
    if (cats.includes(newClean)) return false;
    const idx = cats.indexOf(oldClean);
    if (idx === -1) return false;
    cats[idx] = newClean;
    localStorage.setItem(this.WB_CATEGORIES_KEY, JSON.stringify(cats));

    const updateList = (key, list) => {
      let changed = false;
      const next = list.map(item => {
        if ((item.category || '').trim() === oldClean) {
          changed = true;
          return { ...item, category: newClean };
        }
        return item;
      });
      if (changed) localStorage.setItem(key, JSON.stringify(next));
    };
    updateList(this.STARRED_KEY, this.getStarredWords());
    updateList(this.PHRASES_KEY, this.getPhrases());

    this.notifySync();
    return true;
  },

  setEntryCategory(word, category, isPhrase = false) {
    const key = isPhrase ? this.PHRASES_KEY : this.STARRED_KEY;
    const list = isPhrase ? this.getPhrases() : this.getStarredWords();
    const target = String(word || '').trim().toLowerCase();
    const cleanCat = String(category || '').trim().slice(0, 30);
    let changed = false;
    const next = list.map(item => {
      if ((item.word || '').trim().toLowerCase() === target) {
        changed = true;
        return { ...item, category: cleanCat };
      }
      return item;
    });
    if (changed) {
      localStorage.setItem(key, JSON.stringify(next));
      this.notifySync();
    }
    return changed;
  },

  getStats() {
    try {
      return JSON.parse(localStorage.getItem(this.STATS_KEY) || '{"oralCount": 0, "quizCount": 0, "streak": 1}');
    } catch {
      return { oralCount: 0, quizCount: 0, streak: 1 };
    }
  },

  incrementOralSession() {
    const stats = this.getStats();
    stats.oralCount = (stats.oralCount || 0) + 1;
    localStorage.setItem(this.STATS_KEY, JSON.stringify(stats));
    document.getElementById('statOralSessions').textContent = stats.oralCount;
    this.notifySync();
  },

  incrementQuizFinished() {
    const stats = this.getStats();
    stats.quizCount = (stats.quizCount || 0) + 1;
    localStorage.setItem(this.STATS_KEY, JSON.stringify(stats));
    document.getElementById('statQuizFinished').textContent = stats.quizCount;
    this.notifySync();
  },

  DAILY_SCORE_PREFIX: 'apex_daily_vocab_score_',

  saveDailyVocabScore(dateStr, scoreData) {
    try {
      localStorage.setItem(`${this.DAILY_SCORE_PREFIX}${dateStr}`, JSON.stringify(scoreData));
    } catch (e) {
      console.warn("Error saving daily score", e);
    }
  },

  getDailyVocabScore(dateStr) {
    try {
      const data = localStorage.getItem(`${this.DAILY_SCORE_PREFIX}${dateStr}`);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  updateStarredBadge() {
    const wordCount = this.getStarredWords().length;
    const phraseCount = this.getPhrases().length;

    const badge = document.getElementById('starredCountBadge');
    if (badge) badge.textContent = wordCount + phraseCount;

    const wbWordCount = document.getElementById('wbWordCount');
    if (wbWordCount) wbWordCount.textContent = wordCount;

    const wbPhraseCount = document.getElementById('wbPhraseCount');
    if (wbPhraseCount) wbPhraseCount.textContent = phraseCount;
  }
};

/**
 * 全域通知 Toast
 */
function showToast(message, duration = 2500) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => {
    toast.classList.remove('show');
  }, duration);
}

/**
 * 頁面分頁切換
 */
function switchTab(tabId) {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  document.querySelectorAll('.tab-pane').forEach(pane => {
    pane.classList.remove('active');
  });

  const targetPane = document.getElementById(`tab-${tabId}`);
  if (targetPane) {
    targetPane.classList.add('active');
  }

  // 特殊分頁啟動回呼
  if (tabId === 'dashboard' && window.DailyPoolModule) { DailyPoolModule.loadOverview(); }
  if (tabId === 'vocab' && window.VocabModule) { VocabModule.applyFilter(VocabModule.currentFilter); }
  if (tabId === 'custom-quiz' && window.CustomQuizModule) { CustomQuizModule.renderWordGrid(); }
  if (tabId === 'pk-battle' && window.PKBattleModule) { PKBattleModule.renderDeckSelector(); }
  if (tabId === 'wordbook') {
    renderWordbook();
  }

    // 在手機端切換分頁後自動收合側邊欄
  const sidebar = document.getElementById('appSidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (sidebar) sidebar.classList.remove('open');
  if (overlay) overlay.classList.remove('active');

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function wbEscapeHtml(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

/**
 * 生字本 (Wordbook) 渲染
 */
function renderWordbook(filterText = '') {
  const grid = document.getElementById('wordbookGrid');
  const emptyState = document.getElementById('wbEmptyState');
  if (!grid) return;

  const kind = (window.WordbookModule && WordbookModule.currentKind) || 'word';
  const isPhrase = kind === 'phrase';
  const collection = isPhrase ? AppState.getPhrases() : AppState.getStarredWords();
  const categories = AppState.getWordbookCategories();
  let currentCat = (window.WordbookModule && WordbookModule.currentCategory) || '__all__';
  if (currentCat !== '__all__' && currentCat !== '__uncategorized__' && !categories.includes(currentCat)) {
    currentCat = '__all__';
    if (window.WordbookModule) WordbookModule.currentCategory = '__all__';
  }

  // 同步分類頁籤與數量
  document.getElementById('wbKindWord')?.classList.toggle('active', !isPhrase);
  document.getElementById('wbKindPhrase')?.classList.toggle('active', isPhrase);
  AppState.updateStarredBadge();

  // 渲染自訂分類標籤列
  const pillsContainer = document.getElementById('wbCategoryPills');
  if (pillsContainer) {
    const countMap = { __all__: collection.length, __uncategorized__: 0 };
    categories.forEach(c => { countMap[c] = 0; });
    collection.forEach(item => {
      const cat = (item.category || '').trim();
      if (!cat) {
        countMap.__uncategorized__++;
      } else {
        countMap[cat] = (countMap[cat] || 0) + 1;
      }
    });

    const makePill = (val, label, count) => {
      const activeClass = currentCat === val ? 'active' : '';
      return `<button type="button" class="wb-cat-pill ${activeClass}" data-cat="${wbEscapeHtml(val)}">
        <span class="wb-cat-name">${wbEscapeHtml(label)}</span>
        <span class="wb-cat-count">${count}</span>
      </button>`;
    };

    let pillsHtml = makePill('__all__', '全部', countMap.__all__);
    categories.forEach(cat => {
      pillsHtml += makePill(cat, cat, countMap[cat] || 0);
    });
    pillsHtml += makePill('__uncategorized__', '未分類', countMap.__uncategorized__);
    pillsContainer.innerHTML = pillsHtml;

    pillsContainer.querySelectorAll('.wb-cat-pill').forEach(btn => {
      btn.onclick = () => {
        if (window.WordbookModule) {
          WordbookModule.switchCategory(btn.dataset.cat);
        }
      };
    });
  }

  // 依分類 + 關鍵字過濾
  const keyword = (filterText || '').toLowerCase();
  const filtered = collection.filter(w => {
    const itemCat = (w.category || '').trim();
    if (currentCat === '__uncategorized__' && itemCat !== '') return false;
    if (currentCat !== '__all__' && currentCat !== '__uncategorized__' && itemCat !== currentCat) return false;
    if (!keyword && !filterText) return true;
    return (w.word || '').toLowerCase().includes(keyword) ||
      (w.definition && w.definition.includes(filterText));
  });

  grid.innerHTML = '';
  if (filtered.length === 0) {
    if (emptyState) {
      emptyState.style.display = 'block';
      const iconEl = document.getElementById('wbEmptyIcon');
      const titleEl = document.getElementById('wbEmptyTitle');
      const descEl = document.getElementById('wbEmptyDesc');
      const addBtn = document.getElementById('wbEmptyAddBtn');
      const isFilteredCat = currentCat !== '__all__' && collection.length > 0;
      const catLabel = currentCat === '__uncategorized__' ? '未分類' : currentCat;
      if (iconEl) iconEl.textContent = isFilteredCat ? '📁' : (isPhrase ? '💬' : '📖');
      if (titleEl) {
        titleEl.textContent = isFilteredCat
          ? `「${catLabel}」目前沒有${isPhrase ? '片語' : '單字'}！`
          : (isPhrase ? '片語本目前是空的！' : '生字本目前是空的！');
      }
      if (descEl) {
        descEl.textContent = isFilteredCat
          ? `您可以點擊上方「➕ 手動新增${isPhrase ? '片語' : '單字'}」直接加入此分類，或在「全部」頁籤將現有單字歸類到「${catLabel}」。`
          : (isPhrase
            ? '點擊上方「➕ 手動新增片語」輸入想背的片語，或使用批次貼上、圖片辨識一次匯入多筆。'
            : '您可以點擊上方「➕ 手動新增單字」輸入想背的單字，或在單字卡庫與文章閱讀中點擊 ⭐ 星號收藏生詞。');
      }
      if (addBtn) addBtn.textContent = isPhrase ? '➕ 立即新增片語' : '➕ 立即手動新增';
    }
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  filtered.forEach(item => {
    const itemCat = (item.category || '').trim();
    const catOptionsHtml = [
      `<option value="" ${itemCat === '' ? 'selected' : ''}>未分類</option>`,
      ...categories.map(c => `<option value="${wbEscapeHtml(c)}" ${itemCat === c ? 'selected' : ''}>${wbEscapeHtml(c)}</option>`)
    ].join('');

    const card = document.createElement('div');
    card.className = 'wb-card';
    card.innerHTML = `
      <div>
        <div class="wb-card-header">
          <span class="wb-word">${wbEscapeHtml(item.word)}</span>
          <div class="wb-card-tools">
            ${isPhrase ? '<span class="wb-kind-pill">片語</span>' : ''}
            <button class="card-audio-btn-sm" title="朗讀">🔊</button>
          </div>
        </div>
        ${item.phonetic ? `<p class="wb-phonetic">${wbEscapeHtml(item.phonetic)}</p>` : ''}
        <p class="wb-def">${item.pos ? `<strong>[${wbEscapeHtml(item.pos)}]</strong> ` : ''}${wbEscapeHtml(item.definition)}</p>
        ${item.example ? `<p style="font-size:0.85rem; color:var(--text-muted); font-style:italic;">"${wbEscapeHtml(item.example)}"</p>` : ''}
        ${item.exampleTranslation ? `<p style="font-size:0.8rem; color:var(--text-muted);">${wbEscapeHtml(item.exampleTranslation)}</p>` : ''}
      </div>
      <div class="wb-footer">
        <div class="wb-footer-meta">
          <select class="wb-card-cat-select ${itemCat ? 'has-cat' : ''}" title="切換所屬分類">
            ${catOptionsHtml}
          </select>
          <span class="wb-date-text">${wbEscapeHtml(item.dateAdded || '近期')}</span>
        </div>
        <button class="btn btn-sm btn-danger-outline btn-remove-wb" title="${isPhrase ? '從片語本刪除' : '從生字本刪除'}">移除</button>
      </div>
    `;

    card.querySelector('.card-audio-btn-sm').onclick = () => SpeechEngine.speak(item.word);
    card.querySelector('.wb-card-cat-select').onchange = (e) => {
      const nextCat = e.target.value;
      AppState.setEntryCategory(item.word, nextCat, isPhrase);
      renderWordbook(document.getElementById('wbSearchInput')?.value || '');
      showToast(nextCat
        ? `📁 已將【${item.word}】歸類至「${nextCat}」`
        : `📁 已將【${item.word}】設為「未分類」`);
    };
    card.querySelector('.btn-remove-wb').onclick = () => {
      if (isPhrase) {
        AppState.removePhrase(item.word);
      } else {
        AppState.toggleStarWord(item);
        if (window.VocabModule) VocabModule.applyFilter(VocabModule.currentFilter);
      }
      renderWordbook(document.getElementById('wbSearchInput')?.value || '');
      showToast(isPhrase
        ? `已從片語本移除【${item.word}】`
        : `已從生字本移除【${item.word}】（已自動恢復至每日單字卡）`);
    };

    grid.appendChild(card);
  });
}

/**
 * WordbookModule: 個人生字本手動新增與智慧查詞管理
 */
const WordbookModule = {
  currentAddMode: 'single', // 'single' | 'batch' | 'ocr'
  currentKind: 'word',      // 'word' | 'phrase'
  currentCategory: '__all__', // '__all__' | '__uncategorized__' | category name
  ocrImageBase64: null,
  ocrDetectedWords: [],

  /** 切換自訂分類篩選 */
  switchCategory(category) {
    this.currentCategory = category || '__all__';
    renderWordbook(document.getElementById('wbSearchInput')?.value || '');
  },

  /** 取得目前分類下的單字／片語清單 */
  getFilteredCollection() {
    const isPhrase = this.currentKind === 'phrase';
    const items = isPhrase ? AppState.getPhrases() : AppState.getStarredWords();
    if (this.currentCategory === '__all__') return items;
    if (this.currentCategory === '__uncategorized__') {
      return items.filter(w => !(w.category || '').trim());
    }
    return items.filter(w => (w.category || '').trim() === this.currentCategory);
  },

  /** 填充新增彈窗中的分類下拉選單 */
  populateAddCategorySelect(selectedValue = null) {
    const sel = document.getElementById('wbAddCategorySelect');
    if (!sel) return;
    const cats = AppState.getWordbookCategories();
    const defaultVal = selectedValue !== null
      ? selectedValue
      : (this.currentCategory !== '__all__' && this.currentCategory !== '__uncategorized__' ? this.currentCategory : '');
    sel.innerHTML = `<option value="">未分類</option>` +
      cats.map(c => `<option value="${wbEscapeHtml(c)}">${wbEscapeHtml(c)}</option>`).join('');
    sel.value = cats.includes(defaultVal) ? defaultVal : '';
  },

  /** 彈窗內現場建立新分類 */
  quickAddCategoryFromModal() {
    const name = prompt('請輸入新分類名稱（例如：一次段考、二次段考、Unit 5）：');
    if (!name || !name.trim()) return;
    const clean = name.trim().slice(0, 30);
    if (clean === '全部' || clean === '未分類') {
      showToast('⚠️ 分類名稱不能為「全部」或「未分類」');
      return;
    }
    const added = AppState.addWordbookCategory(clean);
    this.populateAddCategorySelect(clean);
    renderWordbook(document.getElementById('wbSearchInput')?.value || '');
    if (added) {
      showToast(`📁 已新增分類「${clean}」並自動選取`);
    } else {
      showToast(`📁 已選取現有分類「${clean}」`);
    }
  },

  /* ---------- 分類管理彈窗 ---------- */

  openCategoryModal() {
    const modal = document.getElementById('wbCategoryModal');
    if (!modal) return;
    const input = document.getElementById('wbNewCatInput');
    if (input) input.value = '';
    this.renderCategoryManageList();
    modal.style.display = 'flex';
    setTimeout(() => input?.focus(), 60);
  },

  closeCategoryModal() {
    const modal = document.getElementById('wbCategoryModal');
    if (modal) modal.style.display = 'none';
  },

  createCategoryFromModal() {
    const input = document.getElementById('wbNewCatInput');
    const name = (input?.value || '').trim().slice(0, 30);
    if (!name) {
      showToast('請輸入分類名稱！');
      input?.focus();
      return;
    }
    if (name === '全部' || name === '未分類') {
      showToast('⚠️ 分類名稱不能為「全部」或「未分類」');
      return;
    }
    if (!AppState.addWordbookCategory(name)) {
      showToast(`「${name}」分類已存在！`);
      return;
    }
    if (input) input.value = '';
    this.renderCategoryManageList();
    renderWordbook(document.getElementById('wbSearchInput')?.value || '');
    showToast(`📁 已新增分類「${name}」`);
  },

  deleteCategoryFromModal(catName) {
    if (!confirm(`確定要刪除分類「${catName}」嗎？\n\n（原本在這個分類的單字不會被刪除，會自動移回「未分類」）`)) return;
    AppState.deleteWordbookCategory(catName);
    if (this.currentCategory === catName) {
      this.currentCategory = '__all__';
    }
    this.renderCategoryManageList();
    renderWordbook(document.getElementById('wbSearchInput')?.value || '');
    showToast(`已刪除分類「${catName}」`);
  },

  renameCategoryFromModal(oldName) {
    const nextName = prompt(`將分類「${oldName}」重新命名為：`, oldName);
    if (!nextName || !nextName.trim() || nextName.trim() === oldName) return;
    const clean = nextName.trim().slice(0, 30);
    if (!AppState.renameWordbookCategory(oldName, clean)) {
      showToast('重新命名失敗（名稱可能重複或無效）');
      return;
    }
    if (this.currentCategory === oldName) {
      this.currentCategory = clean;
    }
    this.renderCategoryManageList();
    renderWordbook(document.getElementById('wbSearchInput')?.value || '');
    showToast(`📁 已將分類改名為「${clean}」`);
  },

  renderCategoryManageList() {
    const listEl = document.getElementById('wbCatManageList');
    if (!listEl) return;
    const cats = AppState.getWordbookCategories();
    const allItems = [...AppState.getStarredWords(), ...AppState.getPhrases()];
    if (cats.length === 0) {
      listEl.innerHTML = '<div style="color:var(--text-muted); font-size:0.85rem; padding:0.75rem 0;">目前尚未建立任何自訂分類，請在上方輸入名稱新增。</div>';
      return;
    }
    listEl.innerHTML = '';
    cats.forEach(cat => {
      const count = allItems.filter(w => (w.category || '').trim() === cat).length;
      const row = document.createElement('div');
      row.className = 'wb-cat-manage-item';
      row.innerHTML = `
        <div class="wb-cat-manage-info">
          <strong>📁 ${wbEscapeHtml(cat)}</strong>
          <span>${count} 筆收藏</span>
        </div>
        <div class="wb-cat-manage-btns">
          <button type="button" class="btn btn-sm btn-outline btn-rename-cat">改名</button>
          <button type="button" class="btn btn-sm btn-danger-outline btn-del-cat">刪除</button>
        </div>
      `;
      row.querySelector('.btn-rename-cat').onclick = () => this.renameCategoryFromModal(cat);
      row.querySelector('.btn-del-cat').onclick = () => this.deleteCategoryFromModal(cat);
      listEl.appendChild(row);
    });
  },

  /** 切換生字本 / 片語本分類 */
  switchKind(kind) {
    this.currentKind = kind === 'phrase' ? 'phrase' : 'word';
    const addBtn = document.getElementById('btnOpenAddWbModal');
    if (addBtn) {
      addBtn.textContent = this.currentKind === 'phrase' ? '➕ 手動新增片語' : '➕ 手動新增單字';
    }
    const drillBtn = document.getElementById('btnDrillStarred');
    if (drillBtn) {
      drillBtn.textContent = this.currentKind === 'phrase' ? '🎯 抽考收藏片語' : '🎯 抽考收藏生字';
    }
    const search = document.getElementById('wbSearchInput');
    if (search) {
      search.placeholder = this.currentKind === 'phrase'
        ? '🔍 搜尋收藏的片語或中文解釋...'
        : '🔍 搜尋收藏的單字或中文解釋...';
    }
    renderWordbook(search?.value || '');
  },

  /** 依目前分類更新新增彈窗的文字 */
  applyAddModalLabels() {
    const isPhrase = this.currentKind === 'phrase';
    const title = document.getElementById('wbAddModalTitle');
    if (title) title.textContent = isPhrase ? '💬 新增片語至片語本' : '⭐ 新增單字至個人生字本';

    const wordLabel = document.getElementById('wbInputWordLabel');
    if (wordLabel) wordLabel.innerHTML = isPhrase ? '英文片語 <span class="required">*</span>' : '英文單字 <span class="required">*</span>';

    const wordInput = document.getElementById('wbInputWord');
    if (wordInput) wordInput.placeholder = isPhrase ? '例如: look forward to' : '例如: serendipity';

    const defLabel = document.getElementById('wbInputDefLabel');
    if (defLabel) defLabel.innerHTML = isPhrase ? '中文意思 (Meaning) <span class="required">*</span>' : '中文解釋 (Definition) <span class="required">*</span>';

    const defInput = document.getElementById('wbInputDef');
    if (defInput) defInput.placeholder = isPhrase ? '例如: 期待；盼望' : '例如: 偶然發現珍奇事物的機緣；意外收穫';

    const exampleInput = document.getElementById('wbInputExample');
    if (exampleInput) exampleInput.placeholder = isPhrase ? '例如: I am looking forward to seeing you.' : '例如: Finding this charming book was pure serendipity.';

    // 片語模式不需要詞性與智慧查單字（查詞只支援單字）
    const posGroup = document.getElementById('wbPosGroup');
    if (posGroup) posGroup.style.display = isPhrase ? 'none' : 'block';

    const lookupBtn = document.getElementById('btnWbLookup');
    if (lookupBtn) lookupBtn.style.display = isPhrase ? 'none' : 'inline-flex';

    const singleTip = document.querySelector('#wbSingleAddArea .upload-tip');
    if (singleTip) {
      singleTip.textContent = isPhrase
        ? '💡 提示：輸入完整片語（例如 look forward to）與中文意思即可加入片語本。'
        : '💡 提示：輸入英文後點擊「智慧查單字」，系統會自動查詢並代入釋義、音標與詞性！';
    }

    const batchLabel = document.querySelector('#wbBatchAddArea label');
    if (batchLabel) {
      batchLabel.innerHTML = isPhrase
        ? '批次輸入片語與意思 (每行一筆) <span class="required">*</span>'
        : '批次輸入單字與釋義 (每行一筆) <span class="required">*</span>';
    }

    const batchText = document.getElementById('wbBatchText');
    if (batchText) {
      batchText.placeholder = isPhrase
        ? '每行一筆片語，格式支援：\nlook forward to - 期待；盼望\nin charge of - 負責\non the verge of - 瀕臨\n...'
        : '每行一筆單字，格式支援：\nserendipity - 偶然發現珍貴事物的機緣\nresilience - 韌性；復原能力\nubiquitous - 無所不在的\n...';
    }
  },

  openAddModal() {
    const modal = document.getElementById('addWordbookModal');
    if (!modal) return;
    this.applyAddModalLabels();
    this.populateAddCategorySelect();
    this.switchAddMode('single');

    const inputWord = document.getElementById('wbInputWord');
    const inputDef = document.getElementById('wbInputDef');
    const inputPhonetic = document.getElementById('wbInputPhonetic');
    const inputExample = document.getElementById('wbInputExample');
    const inputExampleZh = document.getElementById('wbInputExampleZh');
    const batchText = document.getElementById('wbBatchText');

    if (inputWord) inputWord.value = '';
    if (inputDef) inputDef.value = '';
    if (inputPhonetic) inputPhonetic.value = '';
    if (inputExample) inputExample.value = '';
    if (inputExampleZh) inputExampleZh.value = '';
    if (batchText) batchText.value = '';

    modal.style.display = 'flex';
    setTimeout(() => inputWord?.focus(), 50);
  },

  closeAddModal() {
    const modal = document.getElementById('addWordbookModal');
    if (modal) modal.style.display = 'none';
  },

  switchAddMode(mode) {
    this.currentAddMode = mode;
    const tabSingle = document.getElementById('wbTabSingle');
    const tabBatch = document.getElementById('wbTabBatch');
    const tabOcr = document.getElementById('wbTabOcr');
    const areaSingle = document.getElementById('wbSingleAddArea');
    const areaBatch = document.getElementById('wbBatchAddArea');
    const areaOcr = document.getElementById('wbOcrAddArea');
    const confirmBtn = document.getElementById('btnWbConfirmAdd');

    [tabSingle, tabBatch, tabOcr].forEach(t => t?.classList.remove('active'));
    [areaSingle, areaBatch, areaOcr].forEach(a => { if (a) a.style.display = 'none'; });

    const isPhrase = this.currentKind === 'phrase';
    if (mode === 'single') {
      tabSingle?.classList.add('active');
      if (areaSingle) areaSingle.style.display = 'block';
      if (confirmBtn) confirmBtn.textContent = isPhrase ? '確認新增至片語本' : '確認新增至生字本';
      document.getElementById('wbInputWord')?.focus();
    } else if (mode === 'batch') {
      tabBatch?.classList.add('active');
      if (areaBatch) areaBatch.style.display = 'block';
      if (confirmBtn) confirmBtn.textContent = isPhrase ? '確認批次匯入至片語本' : '確認批次匯入至生字本';
      document.getElementById('wbBatchText')?.focus();
    } else if (mode === 'ocr') {
      tabOcr?.classList.add('active');
      if (areaOcr) areaOcr.style.display = 'block';
      if (confirmBtn) confirmBtn.textContent = isPhrase ? '一鍵匯入選取片語至片語本' : '一鍵匯入選取單字至生字本';
    }
  },

  handleImageSelected(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    this.processImageFile(file);
  },

  processImageFile(file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      this.ocrImageBase64 = event.target.result;
      const previewArea = document.getElementById('wbOcrPreviewArea');
      const imgPreview = document.getElementById('wbOcrImgPreview');
      const fileNameEl = document.getElementById('wbOcrFileName');

      if (imgPreview) imgPreview.src = this.ocrImageBase64;
      if (fileNameEl) fileNameEl.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
      if (previewArea) previewArea.style.display = 'block';

      // 隱藏前次結果與錯誤訊息
      const resultArea = document.getElementById('wbOcrResultArea');
      if (resultArea) resultArea.style.display = 'none';
      const loadingEl = document.getElementById('wbOcrLoading');
      if (loadingEl) loadingEl.style.display = 'none';
      const errorEl = document.getElementById('wbOcrError');
      if (errorEl) errorEl.style.display = 'none';

      showToast('📸 圖片已載入，點擊「開始 AI 辨識」進行萃取！');
    };
    reader.readAsDataURL(file);
  },

  async startOcrScan() {
    if (!this.ocrImageBase64) {
      alert('請先選擇或貼上單字圖片！');
      return;
    }

    const loadingEl = document.getElementById('wbOcrLoading');
    const resultArea = document.getElementById('wbOcrResultArea');
    const scanBtn = document.getElementById('btnStartOcrScan');
    const errorEl = document.getElementById('wbOcrError');
    const errorTextEl = document.getElementById('wbOcrErrorText');

    if (errorEl) errorEl.style.display = 'none';
    if (loadingEl) loadingEl.style.display = 'block';
    if (resultArea) resultArea.style.display = 'none';
    if (scanBtn) {
      scanBtn.disabled = true;
      scanBtn.innerHTML = '<span>⏳ Gemini AI 正在掃描圖片所有單字...</span>';
    }

    const showError = (msg) => {
      if (errorEl) errorEl.style.display = 'block';
      if (errorTextEl) errorTextEl.textContent = msg;
      alert(msg);
    };

    try {
      const res = await fetch('/api/ocr/extract_words', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: this.ocrImageBase64, kind: this.currentKind })
      });

      let data = null;
      try { data = await res.json(); } catch (_) { data = null; }

      if (!data) {
        showError(`伺服器沒有回傳有效結果（HTTP ${res.status}），請稍後再試一次。`);
        return;
      }

      if (!data.success) {
        const detail = data.detail ? `\n\n技術細節：${data.detail}` : '';
        showError((data.message || '圖片辨識失敗，請確認圖片清晰度後重試！') + detail);
        return;
      }

      this.ocrDetectedWords = data.words || [];
      if (this.ocrDetectedWords.length === 0) {
        showError('未能從圖片中辨識出英文單字，請嘗試上傳字跡更清晰的單字列表或教材頁面！');
        return;
      }

      this.renderOcrWordsList();
      showToast(`🎉 成功從圖片中萃取出 ${this.ocrDetectedWords.length} 個英文單字！`);
    } catch (e) {
      showError('辨識請求失敗，請檢查網路連線或稍後再試！');
    } finally {
      if (loadingEl) loadingEl.style.display = 'none';
      if (scanBtn) {
        scanBtn.disabled = false;
        scanBtn.innerHTML = '<span>✨ 重新辨識圖片單字</span>';
      }
    }
  },

  updateOcrSelectedCount() {
    const checked = document.querySelectorAll('#wbOcrWordsList input[type="checkbox"]:checked');
    const total = document.querySelectorAll('#wbOcrWordsList input[type="checkbox"]');
    const selCountEl = document.getElementById('wbOcrSelectedCount');
    if (selCountEl) selCountEl.textContent = `${checked.length} / ${total.length}`;

    const label = `📥 立即匯入勾選單字 (${checked.length})`;
    const topBtn = document.getElementById('btnOcrQuickImportTop');
    const btmBtn = document.getElementById('btnOcrQuickImportBtm');
    const confirmBtn = document.getElementById('btnWbConfirmAdd');
    if (topBtn) topBtn.textContent = label;
    if (btmBtn) btmBtn.textContent = label;
    if (confirmBtn && this.currentAddMode === 'ocr') {
      const isPhrase = this.currentKind === 'phrase';
      confirmBtn.textContent = isPhrase
        ? `確認匯入 ${checked.length} 個片語至片語本`
        : `確認匯入 ${checked.length} 個單字至生字本`;
    }
  },

  renderOcrWordsList() {
    const listEl = document.getElementById('wbOcrWordsList');
    const countEl = document.getElementById('wbOcrCount');
    const resultArea = document.getElementById('wbOcrResultArea');
    if (!listEl) return;

    listEl.innerHTML = '';
    if (countEl) countEl.textContent = this.ocrDetectedWords.length;
    if (resultArea) resultArea.style.display = 'block';

    this.ocrDetectedWords.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'ocr-word-row';
      row.innerHTML = `
        <input type="checkbox" id="ocr_chk_${idx}" checked data-idx="${idx}">
        <label for="ocr_chk_${idx}" style="cursor: pointer; display: flex; align-items: center; gap: 0.75rem; flex: 1; margin: 0;">
          <span class="ocr-word-text">${item.word}</span>
          ${item.pos ? `<span class="ocr-pos-pill">${item.pos}</span>` : ''}
          <span class="ocr-def-text">${item.definition || '未提供釋義'}</span>
        </label>
      `;
      row.querySelector('input[type="checkbox"]').addEventListener('change', () => this.updateOcrSelectedCount());
      listEl.appendChild(row);
    });

    this.updateOcrSelectedCount();
  },

  toggleSelectAllOcr(selectAll) {
    document.querySelectorAll('#wbOcrWordsList input[type="checkbox"]').forEach(chk => {
      chk.checked = selectAll;
    });
    this.updateOcrSelectedCount();
  },

  async autoLookupWord() {
    const wordInput = document.getElementById('wbInputWord');
    const word = wordInput ? wordInput.value.trim() : '';
    if (!word) {
      alert("請先輸入要查詢的英文單字！");
      wordInput?.focus();
      return;
    }

    const btn = document.getElementById('btnWbLookup');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ 查詢中...';
    }

    try {
      const res = await fetch('/api/dict/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: word })
      });
      const data = await res.json();
      if (data.success && data.found) {
        const inputDef = document.getElementById('wbInputDef');
        const inputPhonetic = document.getElementById('wbInputPhonetic');
        const inputPos = document.getElementById('wbInputPos');
        const inputExample = document.getElementById('wbInputExample');
        const inputExampleZh = document.getElementById('wbInputExampleZh');

        if (inputDef && data.definition) inputDef.value = data.definition;
        if (inputPhonetic && data.phonetic) inputPhonetic.value = data.phonetic;
        if (inputPos && data.pos) inputPos.value = data.pos;
        if (inputExample && data.example) inputExample.value = data.example;
        if (inputExampleZh && data.exampleTranslation) inputExampleZh.value = data.exampleTranslation;

        showToast(`🔍 已自動帶入【${word}】的釋義與例句！`);
      } else {
        showToast(`💡 詞庫未收錄此字，您可以直接在下方手動輸入中文釋義！`);
      }
    } catch (e) {
      showToast(`⚠️ 查詞時發生錯誤，請直接手動輸入`);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🔍 智慧查單字';
      }
    }
  },

  /** 依目前分類（單字 / 片語）選擇要寫入的收藏函式 */
  _addEntry(entry) {
    if (this.currentKind === 'phrase') {
      return AppState.addCustomPhraseToWordbook(entry);
    }
    return AppState.addCustomWordToWordbook(entry);
  },

  async saveWord() {
    const isPhrase = this.currentKind === 'phrase';
    const unit = isPhrase ? '片語' : '單字';
    const bookName = isPhrase ? '片語本' : '生字本';
    const selectedCategory = document.getElementById('wbAddCategorySelect')?.value || '';
    const catSuffix = selectedCategory ? `（分類：${selectedCategory}）` : '';

    if (this.currentAddMode === 'single') {
      let rawW = document.getElementById('wbInputWord')?.value.trim();
      let rawD = document.getElementById('wbInputDef')?.value.trim();
      const pos = isPhrase ? 'phr.' : document.getElementById('wbInputPos')?.value;
      const phonetic = document.getElementById('wbInputPhonetic')?.value.trim();
      const example = document.getElementById('wbInputExample')?.value.trim();
      const exampleZh = document.getElementById('wbInputExampleZh')?.value.trim();

      if (!rawW) {
        alert(isPhrase ? '請輸入英文片語！' : '請輸入英文單字！');
        document.getElementById('wbInputWord')?.focus();
        return;
      }

      // 支援在單字欄直接貼上中英混合文字 (如 "noble 高貴的；貴族的") 自動分離
      const parsed = smartSplitEnZh(rawW, rawD, pos);
      if (!parsed.definition) {
        alert(isPhrase ? '請輸入片語的中文意思！' : '請輸入中文解釋！');
        document.getElementById('wbInputDef')?.focus();
        return;
      }

      this._addEntry({
        word: parsed.word,
        definition: parsed.definition,
        pos: parsed.pos || pos,
        phonetic: phonetic,
        example: example,
        exampleTranslation: exampleZh,
        category: selectedCategory
      });

      this.closeAddModal();
      renderWordbook();
      if (window.VocabModule && !isPhrase) VocabModule.applyFilter(VocabModule.currentFilter);
      showToast(isPhrase
        ? `💬 成功新增片語【${parsed.word}】至片語本！${catSuffix}`
        : `⭐ 成功新增【${parsed.word}】至生字本！${catSuffix}`);

    } else if (this.currentAddMode === 'batch') {
      const text = document.getElementById('wbBatchText')?.value.trim();
      if (!text) {
        alert(`請輸入至少一筆${unit}與解釋！`);
        document.getElementById('wbBatchText')?.focus();
        return;
      }

      const confirmBtn = document.getElementById('btnWbConfirmAdd');
      const origBtnText = confirmBtn ? confirmBtn.textContent : '';
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = '🤖 AI 智能拆解詞性與釋義中…';
      }

      let aiWords = null;
      try {
        const res = await fetch('/api/wordbook/ai-parse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, kind: isPhrase ? 'phrase' : 'word' })
        });
        const data = await res.json();
        if (data && data.success && Array.isArray(data.words) && data.words.length > 0) {
          aiWords = data.words;
        }
      } catch (e) {
        console.warn('AI batch parse fallback to local smartSplitEnZh:', e);
      } finally {
        if (confirmBtn) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = origBtnText || '確認新增至生字本';
        }
      }

      let count = 0;
      if (aiWords) {
        aiWords.forEach(item => {
          const parsed = smartSplitEnZh(item.word, item.definition, item.pos || (isPhrase ? 'phr.' : 'n.'));
          if (!parsed.word) return;
          this._addEntry({
            word: parsed.word,
            definition: parsed.definition,
            pos: parsed.pos || item.pos || (isPhrase ? 'phr.' : 'n.'),
            phonetic: item.phonetic || '',
            category: selectedCategory
          });
          count++;
        });
      } else {
        const lines = text.split('\n');
        lines.forEach(line => {
          const trimmed = line.trim();
          if (!trimmed) return;
          const parsed = smartSplitEnZh(trimmed, '', isPhrase ? 'phr.' : 'n.');
          this._addEntry({
            word: parsed.word,
            definition: parsed.definition,
            pos: parsed.pos || (isPhrase ? 'phr.' : 'n.'),
            category: selectedCategory
          });
          count++;
        });
      }

      if (count === 0) {
        alert(`未解析出任何有效${unit}！格式如：* triumph (n) 勝利；巨大成功`);
        return;
      }

      this.closeAddModal();
      renderWordbook();
      if (window.VocabModule && !isPhrase) VocabModule.applyFilter(VocabModule.currentFilter);
      const modeTag = aiWords ? '（AI 已自動分離詞性與中英釋義）' : '（已自動分離詞性與中英釋義）';
      showToast(isPhrase
        ? `💬 成功批次新增 ${count} 筆片語至片語本！${catSuffix}${modeTag}`
        : `⭐ 成功批次新增 ${count} 筆單字至個人生字本！${catSuffix}${modeTag}`);

    } else if (this.currentAddMode === 'ocr') {
      const checkedBoxes = document.querySelectorAll('#wbOcrWordsList input[type="checkbox"]:checked');
      if (checkedBoxes.length === 0) {
        alert(`請至少勾選一個要匯入的${unit}！`);
        return;
      }

      let count = 0;
      checkedBoxes.forEach(chk => {
        const idx = parseInt(chk.dataset.idx, 10);
        const item = this.ocrDetectedWords[idx];
        if (item && item.word) {
          const parsed = smartSplitEnZh(item.word, item.definition, isPhrase ? 'phr.' : (item.pos || 'n.'));
          this._addEntry({
            word: parsed.word,
            definition: parsed.definition,
            pos: parsed.pos || (isPhrase ? 'phr.' : (item.pos || 'n.')),
            phonetic: item.phonetic || '',
            example: item.example || '',
            category: selectedCategory
          });
          count++;
        }
      });

      this.closeAddModal();
      renderWordbook();
      if (window.VocabModule && !isPhrase) VocabModule.applyFilter(VocabModule.currentFilter);
      showToast(isPhrase
        ? `💬 成功從圖片辨識匯入 ${count} 筆片語至片語本！${catSuffix}`
        : `⭐ 成功從圖片辨識匯入 ${count} 筆單字至個人生字本！${catSuffix}`);
    }
  }
};

// 支援在 OCR 模式下直接 Ctrl+V 貼上截圖圖片
window.addEventListener('paste', (e) => {
  const modal = document.getElementById('addWordbookModal');
  if (modal && modal.style.display !== 'none' && WordbookModule.currentAddMode === 'ocr') {
    const items = (e.clipboardData || e.originalEvent.clipboardData)?.items || [];
    for (let item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        WordbookModule.processImageFile(blob);
        break;
      }
    }
  }
});

window.WordbookModule = WordbookModule;

/**
 * 每日專屬學習池模組 (Daily Content Rotation Module)
 * 負責首頁單字卡、精選長文、文法克漏字之每日自動更新與非重複換池
 */
const DailyPoolModule = {
  currentOverview: null,

  async init() {
    this.bindEvents();
    await this.loadOverview();
  },

  async loadOverview(forceRefresh = false) {
    try {
      const url = forceRefresh ? '/api/daily/overview?refresh=1' : '/api/daily/overview';
      const res = await fetch(url);
      const json = await res.json();
      if (json.success && json.data) {
        this.currentOverview = json.data;
        this.renderDashboardCards(json.data);
      }
    } catch (err) {
      console.error('Failed to load daily overview:', err);
    }
  },

  renderDashboardCards(data) {
    // 1. 日期標籤
    const dateBadge = document.getElementById('dailyPoolDateBadge');
    if (dateBadge && data.date) {
      dateBadge.textContent = `📅 今日學習池 ${data.date}`;
    }

    // 2. 單字卡池預覽 (排除已收藏在生字本的單字)
    const vocabCountEl = document.getElementById('dailyVocabCount');
    const vocabListEl = document.getElementById('dailyVocabPreviewList');
    const starredWords = AppState.getStarredWords();
    const starredWordSet = new Set(starredWords.map(w => w.word.toLowerCase()));

    if (data.vocab && data.vocab.items) {
      const unstarredDaily = data.vocab.items.filter(v => !starredWordSet.has(v.word.toLowerCase()));
      if (vocabCountEl) {
        vocabCountEl.textContent = `${unstarredDaily.length} 個未重複單字`;
      }
      if (vocabListEl) {
        if (unstarredDaily.length === 0) {
          vocabListEl.innerHTML = `
            <div class="daily-vocab-row">
              <span class="v-word">🎉 今日推薦單字已全數掌握</span>
              <span class="v-def">生字本已收錄所有詞彙</span>
            </div>
          `;
        } else {
          const previewItems = unstarredDaily.slice(0, 4);
          vocabListEl.innerHTML = previewItems.map(item => `
            <div class="daily-vocab-row">
              <div>
                <span class="v-word">${item.word}</span>
                <span class="v-pos">${item.pos || ''}</span>
              </div>
              <span class="v-def" title="${item.definition}">${item.definition}</span>
            </div>
          `).join('');
        }
      }
    }

    // 今日單字測驗評分徽章連動
    const scorePillRow = document.getElementById('dailyVocabScorePillRow');
    const scoreBadge = document.getElementById('dailyVocabScoreBadge');
    if (scorePillRow && scoreBadge && data.date) {
      const todayScore = AppState.getDailyVocabScore(data.date);
      if (todayScore) {
        scorePillRow.style.display = 'block';
        scoreBadge.innerHTML = `🏆 今日測驗評分：<strong>${todayScore.score} 分</strong> (${todayScore.grade} 級・${todayScore.correct}/${todayScore.total})`;
        scoreBadge.style.color = todayScore.score >= 80 ? '#047857' : (todayScore.score >= 60 ? '#b45309' : '#b91c1c');
      } else {
        scorePillRow.style.display = 'block';
        scoreBadge.innerHTML = `⏳ 今日測驗：看完單字卡後自動評分`;
        scoreBadge.style.color = 'var(--text-muted, #64748b)';
      }
    }

    // 3. 閱讀文章預覽
    if (data.article && data.article.featured) {
      const art = data.article.featured;
      const titleEl = document.getElementById('dailyReadingTitle');
      const catEl = document.getElementById('dailyReadingCategory');
      const timeEl = document.getElementById('dailyReadingTime');
      const sumEl = document.getElementById('dailyReadingSummary');

      if (titleEl) titleEl.textContent = art.title;
      if (catEl) catEl.textContent = art.category || '精選長文';
      if (timeEl) timeEl.textContent = art.readTime || '3 min';
      if (sumEl) sumEl.textContent = art.summary || '';
    }

    // 4. 克漏字測驗預覽
    const quizCountEl = document.getElementById('dailyQuizCount');
    const teaserEl = document.getElementById('dailyQuizTeaser');
    if (quizCountEl && data.quiz) {
      quizCountEl.textContent = `${data.quiz.count} 題大考與多益精選`;
    }
    if (teaserEl && data.quiz) {
      teaserEl.textContent = data.quiz.first_question || '點擊進入開始今日 5 題文法與克漏字深度診斷測驗！';
    }
  },

  async refreshModule(moduleType = 'all') {
    showToast(`正在更換最新非重複學習池...`);
    try {
      const res = await fetch('/api/daily/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: moduleType })
      });
      const json = await res.json();
      if (json.success && json.data) {
        this.currentOverview = json.data;
        this.renderDashboardCards(json.data);

        // 連動各分頁重新載入最新池
        if (moduleType === 'all' || moduleType === 'vocab') {
          if (window.VocabModule && window.VocabModule.loadData) {
            await window.VocabModule.loadData();
          }
        }
        if (moduleType === 'all' || moduleType === 'reading') {
          if (window.ReadingModule && window.ReadingModule.loadArticles) {
            await window.ReadingModule.loadArticles();
          }
        }
        if (moduleType === 'all' || moduleType === 'quiz') {
          if (window.QuizModule && window.QuizModule.loadQuizzes) {
            await window.QuizModule.loadQuizzes();
          }
        }

        showToast(json.message || '✨ 今日學習池已更換為全新未學習內容！');
      }
    } catch (err) {
      showToast('換池失敗，請稍候重試');
      console.error(err);
    }
  },

  bindEvents() {
    document.getElementById('btnRefreshDailyAll')?.addEventListener('click', () => this.refreshModule('all'));
    document.getElementById('btnRefreshDailyVocab')?.addEventListener('click', () => this.refreshModule('vocab'));
    document.getElementById('btnRefreshDailyReading')?.addEventListener('click', () => this.refreshModule('reading'));
    document.getElementById('btnRefreshDailyQuiz')?.addEventListener('click', () => this.refreshModule('quiz'));
  }
};
window.DailyPoolModule = DailyPoolModule;

// 主程式初始化
document.addEventListener('DOMContentLoaded', async () => {
  // 0. 初始化帳號與雲端同步（先同步收藏，再載入其他模組）
  if (window.AuthModule) {
    await AuthModule.init();
  }

  // 1. 初始化語音模組
  SpeechEngine.init();

  // 2. 導航分頁點擊綁定
  document.querySelectorAll('.nav-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

    // 手機端側邊欄抽屜開關
  const btnToggleSidebar = document.getElementById('btnToggleSidebar');
  const appSidebar = document.getElementById('appSidebar');
  const sidebarOverlay = document.getElementById('sidebarOverlay');
  const mobileThemeToggle = document.getElementById('mobileThemeToggle');

  btnToggleSidebar?.addEventListener('click', () => {
    appSidebar?.classList.toggle('open');
    sidebarOverlay?.classList.toggle('active');
  });

  sidebarOverlay?.addEventListener('click', () => {
    appSidebar?.classList.remove('open');
    sidebarOverlay?.classList.remove('active');
  });

  mobileThemeToggle?.addEventListener('click', () => {
    document.getElementById('themeToggleBtn')?.click();
    mobileThemeToggle.textContent = document.body.classList.contains('theme-dark') ? '☀️' : '🌙';
  });

  // 3. 深色/淺色主題管理
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const savedTheme = localStorage.getItem(AppState.THEME_KEY) || 'theme-light';
  document.body.className = savedTheme;
  themeToggleBtn.querySelector('.theme-icon').textContent = savedTheme === 'theme-dark' ? '☀️' : '🌙';

  themeToggleBtn.addEventListener('click', () => {
    const isDark = document.body.classList.contains('theme-dark');
    const newTheme = isDark ? 'theme-light' : 'theme-dark';
    document.body.className = newTheme;
    localStorage.setItem(AppState.THEME_KEY, newTheme);
    themeToggleBtn.querySelector('.theme-icon').textContent = newTheme === 'theme-dark' ? '☀️' : '🌙';
  });

  // 4. 發音口音選擇
  const accentSelect = document.getElementById('accentSelect');
  const savedAccent = localStorage.getItem(AppState.ACCENT_KEY) || 'en-US';
  if (accentSelect) {
    accentSelect.value = savedAccent;
    SpeechEngine.setAccent(savedAccent);
    accentSelect.addEventListener('change', (e) => {
      SpeechEngine.setAccent(e.target.value);
      localStorage.setItem(AppState.ACCENT_KEY, e.target.value);
      showToast(`發音口音已切換為：${e.target.selectedOptions[0].text}`);
    });
  }

  // 5. 每日金句播放
  document.getElementById('playQuoteBtn')?.addEventListener('click', () => {
    const quote = document.getElementById('dailyQuoteEn')?.textContent;
    if (quote) SpeechEngine.speak(quote);
  });

  // 6. 載入各功能模組
  await DailyPoolModule.init();
  await VocabModule.init();
  await AITutorModule.init();
  await ReadingModule.init();
  await QuizModule.init();
  if (window.CustomQuizModule) await CustomQuizModule.init();
  if (window.PKBattleModule) await PKBattleModule.init();

  // 7. 更新統計與生字徽章
  const stats = AppState.getStats();
  document.getElementById('statOralSessions').textContent = stats.oralCount || 0;
  document.getElementById('statQuizFinished').textContent = stats.quizCount || 0;
  AppState.updateStarredBadge();

  // 8. 生字本搜尋與管理事件
  const wbSearch = document.getElementById('wbSearchInput');
  wbSearch?.addEventListener('input', (e) => renderWordbook(e.target.value));

  document.getElementById('wbNewCatInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      WordbookModule.createCategoryFromModal();
    }
  });

  document.getElementById('btnClearWordbook')?.addEventListener('click', () => {
    const isPhrase = WordbookModule.currentKind === 'phrase';
    const label = isPhrase ? '片語本中的所有片語' : '生字本中的所有單字';
    if (confirm(`確定要清空${label}嗎？`)) {
      if (isPhrase) {
        AppState.clearAllPhrases();
      } else {
        AppState.clearAllStarred();
        if (window.VocabModule) VocabModule.applyFilter(VocabModule.currentFilter);
      }
      renderWordbook();
      showToast(isPhrase ? "片語本已清空！" : "生字本已清空！所有單字已自動恢復至每日單字卡。");
    }
  });

  document.getElementById('btnExportWordbook')?.addEventListener('click', () => {
    const isPhrase = WordbookModule.currentKind === 'phrase';
    const items = WordbookModule.getFilteredCollection();
    const catName = WordbookModule.currentCategory === '__all__'
      ? ''
      : (WordbookModule.currentCategory === '__uncategorized__' ? '未分類' : WordbookModule.currentCategory);
    if (items.length === 0) {
      alert(isPhrase ? "目前分類沒有任何片語可匯出！" : "目前分類沒有任何單字可匯出！");
      return;
    }
    const exportText = items.map(w => `${w.word}\t[${w.pos || ''}]\t${w.definition}\t${w.category ? `[${w.category}]` : ''}\t"${w.example || ''}"`).join('\n');
    const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PhonemeWorms_${isPhrase ? '片語本' : '生字本'}${catName ? '_' + catName : ''}_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(isPhrase ? "📥 片語本已成功匯出為純文字檔！" : "📥 生字本已成功匯出為純文字檔！");
  });

  document.getElementById('btnDrillStarred')?.addEventListener('click', () => {
    const isPhrase = WordbookModule.currentKind === 'phrase';
    const items = WordbookModule.getFilteredCollection();
    const catLabel = WordbookModule.currentCategory === '__all__'
      ? ''
      : (WordbookModule.currentCategory === '__uncategorized__' ? '「未分類」' : `「${WordbookModule.currentCategory}」`);
    if (items.length === 0) {
      alert(isPhrase ? `目前${catLabel}沒有片語，請先新增片語！` : `目前${catLabel}沒有單字，請先收藏生字！`);
      return;
    }
    switchTab('vocab');
    VocabModule.startDailyGradedQuiz(items);
    showToast(isPhrase ? `🎯 已切換至${catLabel}片語抽考模式！` : `🎯 已切換至${catLabel}單字抽考模式！`);
  });
});
