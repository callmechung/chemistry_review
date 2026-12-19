(() => {
  'use strict';

  const L = 'ABCD';
  const SETS_KEY = 'chemlab-v1:sets';
  const STATE_KEY = 'chemlab-v1:state';
  const DEL_KEY = 'chemlab-v1:deleted';

  const SUGGESTED_SUBJECTS = [
    'Organic Chemistry',
    'Inorganic Chemistry',
    'Physical Chemistry',
    'Analytical Chemistry',
    'General Chemistry',
    'Biochemistry'
  ];

  const SUBJECT_PALETTE = [
    '#0d9488', // teal
    '#4f46e5', // indigo
    '#d97706', // amber
    '#e11d48', // rose
    '#7c3aed', // violet
    '#2563eb', // blue
    '#059669', // emerald
    '#ea580c'  // orange
  ];

  const SKIP_REASONS = [
    'Ngoài phạm vi ôn thi / không có trong ĐCMH',
    'Sai kiến thức hoá học / sai phương trình',
    'Sai đáp án hoặc có nhiều đáp án đúng',
    'Câu bị trùng lặp / lỗi công thức',
    'Lý do khác'
  ];

  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function cleanText(str) {
    return String(str || '')
      .normalize('NFC')
      .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
      .replace(/\[cite[^\]]*\]/gi, '')
      // Xoá hẳn các link trong ngoặc do Gemini tự sinh như (https://www.google.com/search?q=aq)
      .replace(/\(\s*https?:\/\/[^)\s]+\s*\)/gi, '')
      .replace(/\*\*|__|~~|`/g, '')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeSubjectKey(name) {
    return cleanText(name).toLowerCase();
  }

  function mix(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const getLS = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const putLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ---------- Hiển thị công thức Hoá học đẹp mắt ---------- */
  const KNOWN_FORMULAS = new Set([
    'H2', 'O2', 'N2', 'F2', 'Cl2', 'Br2', 'I2', 'O3', 'P4', 'S8',
    'H2O', 'H2O2', 'CO2', 'SO2', 'SO3', 'NO2', 'N2O', 'N2O4', 'N2O5',
    'NH3', 'NH4', 'CH4', 'C2H2', 'C2H4', 'C2H6', 'C6H6', 'H2S', 'PH3',
    'H2SO4', 'H2SO3', 'HNO3', 'HNO2', 'H3PO4', 'H2CO3', 'CH3COOH',
    'Na2CO3', 'NaHCO3', 'CaCO3', 'CaCl2', 'MgCl2', 'AlCl3', 'FeCl2', 'FeCl3',
    'KMnO4', 'K2Cr2O7', 'CuSO4', 'Fe2O3', 'Fe3O4', 'Al2O3', 'SiO2', 'P2O5',
    'Na2SO4', 'BaSO4', 'AgNO3', 'Na2O', 'K2O', 'SO4', 'NO3', 'PO4', 'CO3', 'MnO4', 'Cr2O7'
  ]);

  function fmtChem(raw) {
    let s = esc(raw);
    // Reaction arrows
    s = s.replace(/&lt;=&gt;|&lt;-&gt;|<=>|<->/g, '⇌');
    s = s.replace(/--&gt;|-&gt;/g, '→');
    // Explicit ^{...} and _{...}
    s = s.replace(/([A-Za-z0-9)\]])\^\{([^{}]+)\}/g, '$1<sup>$2</sup>');
    s = s.replace(/([A-Za-z0-9)\]])_\{([^{}]+)\}/g, '$1<sub>$2</sub>');
    // Explicit 10^-5, sp^3, Fe^3+, SO4^2-
    s = s.replace(/(10)\^(-?\d+)/g, '$1<sup>$2</sup>');
    s = s.replace(/([A-Za-z0-9)\]])\^(\d*[+-]|[+-])/g, '$1<sup>$2</sup>');
    // Hybridization sp2, sp3, sp3d, sp3d2
    s = s.replace(/\bsp([123])d([12])\b/g, 'sp<sup>$1</sup>d<sup>$2</sup>');
    s = s.replace(/\bsp([123])d\b/g, 'sp<sup>$1</sup>d');
    s = s.replace(/\bsp([123])\b/g, 'sp<sup>$1</sup>');
    // Safe auto-subscript inside chemical formula tokens (avoid breaking "Câu 1", "B2", "3D", etc.)
    s = s.replace(/\b(\d*)([A-Za-z][A-Za-z0-9()]*)([+-])?(?=\s|$|[,.;:!?)\]<])/g, (full, coeff, core, charge) => {
      if (core.includes('<')) return full;
      const hasKnown = KNOWN_FORMULAS.has(core);
      // Multi-element formula pattern e.g. CH3CH2OH, Ca(OH)2, K2Cr2O7, C6H12O6
      const isMultiElem = /^(?:[A-Z][a-z]?\d*|\([A-Z][A-Za-z0-9]*\)\d*){2,}$/.test(core) && /\d/.test(core) && /[A-Z]/.test(core);
      const isIon = Boolean(charge) && /^[A-Z][a-z]?(?:\d*[A-Z][a-z]?)*\d*$/.test(core);
      if (!hasKnown && !isMultiElem && !isIon) return full;
      // Avoid common non-chem abbreviations like COVID19, VitaminB12, HK261, SP1031
      if (/^[A-Z]{2,}\d+$/.test(core) && !hasKnown) return full;
      let formatted = core.replace(/([A-Za-z)])(\d+)/g, '$1<sub>$2</sub>');
      if (charge) {
        // Handle trailing charge digit like Fe3+ -> Fe<sup>3+</sup>
        const mIon = core.match(/^([A-Z][a-z]?)(\d+)$/);
        if (mIon && !hasKnown) {
          formatted = `${mIon[1]}<sup>${mIon[2]}${charge}</sup>`;
        } else {
          formatted += `<sup>${charge}</sup>`;
        }
      }
      return coeff + formatted;
    });
    return s;
  }

  /* ---------- Dữ liệu & Đồng bộ Repo (data/bank.js) ---------- */
  let deletedMap = getLS(DEL_KEY);
  if (!deletedMap || typeof deletedMap !== 'object' || Array.isArray(deletedMap)) deletedMap = {};

  function sanitizeSet(raw) {
    if (!raw || !raw.id || !Array.isArray(raw.qs)) return null;
    const subject = cleanText(raw.subject || 'General Chemistry');
    const name = cleanText(raw.name || 'Bộ đề chưa đặt tên');
    const parts = Array.isArray(raw.parts) && raw.parts.length
      ? raw.parts.map((p, i) => ({ code: cleanText(p?.code || `Phần ${i + 1}`), name: cleanText(p?.name || 'Nội dung chung') }))
      : [{ code: 'Phần 1', name: 'Nội dung chung' }];
    const qs = raw.qs
      .filter(q => q && q.q && Array.isArray(q.o) && q.o.length === 4 && Number.isInteger(q.a) && q.a >= 0 && q.a <= 3)
      .map((q, idx) => ({
        id: Number(q.id) || (idx + 1),
        part: Number.isInteger(q.part) && q.part >= 0 && q.part < parts.length ? q.part : 0,
        q: cleanText(q.q),
        o: q.o.map(cleanText),
        a: q.a,
        e: cleanText(q.e || '')
      }));
    if (!qs.length) return null;
    const tags = Array.isArray(raw.tags) ? raw.tags.map(cleanText).filter(Boolean) : [];
    return {
      id: String(raw.id),
      subject,
      name,
      tags,
      updatedAt: Number(raw.updatedAt) || Date.now(),
      parts,
      qs
    };
  }

  let sets = (getLS(SETS_KEY) || []).map(sanitizeSet).filter(Boolean);

  function mergeRepoBank() {
    const repo = window.CHEM_REPO_BANK;
    if (!repo || !Array.isArray(repo.sets) || !repo.sets.length) return 0;
    let changed = 0;
    const byId = new Map(sets.map(s => [s.id, s]));
    for (const raw of repo.sets) {
      const clean = sanitizeSet(raw);
      if (!clean) continue;
      const delAt = deletedMap[clean.id] || 0;
      if (delAt && delAt >= clean.updatedAt) continue;
      const existing = byId.get(clean.id);
      if (!existing) {
        sets.push(clean);
        byId.set(clean.id, clean);
        changed++;
      } else if ((clean.updatedAt || 0) > (existing.updatedAt || 0)) {
        Object.assign(existing, clean);
        changed++;
      }
    }
    if (changed) saveSets();
    return changed;
  }

  function hasUnsyncedGitChanges() {
    const repoSets = (window.CHEM_REPO_BANK && Array.isArray(window.CHEM_REPO_BANK.sets))
      ? window.CHEM_REPO_BANK.sets.map(sanitizeSet).filter(Boolean)
      : [];
    if (repoSets.length !== sets.length) return sets.length > 0 || repoSets.length > 0;
    const repoMap = new Map(repoSets.map(s => [s.id, s]));
    for (const s of sets) {
      const r = repoMap.get(s.id);
      if (!r || r.updatedAt !== s.updatedAt || r.qs.length !== s.qs.length || r.subject !== s.subject || r.name !== s.name) {
        return true;
      }
    }
    return false;
  }

  function saveSets() {
    return putLS(SETS_KEY, sets);
  }
  function saveDeleted() {
    putLS(DEL_KEY, deletedMap);
  }

  const defaultState = () => ({
    mode: 'light',
    shuffleOpt: true,
    showExpl: true,
    activeSubject: '',
    studyMode: 'subject', // 'subject' | 'set' | 'part' (NEVER mixes across subjects!)
    studySet: '',
    studyPart: 0,
    examDates: {},        // subject -> datetime-local
    sessions: {},         // sessionKey -> { order, idx, ans, curOrd, retryOnlyWrong }
    mistakes: {},         // qKey -> { pick, count, at }
    skipped: {},          // qKey -> { reason, note, at }
    hist: []              // [{ at, subject, scope, ok, n }]
  });

  let S = Object.assign(defaultState(), getLS(STATE_KEY) || {});
  if (!S.sessions || typeof S.sessions !== 'object') S.sessions = {};
  if (!S.mistakes || typeof S.mistakes !== 'object') S.mistakes = {};
  if (!S.skipped || typeof S.skipped !== 'object') S.skipped = {};
  if (!S.examDates || typeof S.examDates !== 'object') S.examDates = {};
  if (!Array.isArray(S.hist)) S.hist = [];

  const save = () => putLS(STATE_KEY, S);

  mergeRepoBank();

  /* ---------- Quản lý Môn học (Strict Subject Isolation) ---------- */
  function subjectColor(subject) {
    const key = normalizeSubjectKey(subject);
    if (!key) return SUBJECT_PALETTE[0];
    let h = 0;
    for (let i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0;
    return SUBJECT_PALETTE[Math.abs(h) % SUBJECT_PALETTE.length];
  }

  function canonicalSubjectName(input) {
    const cleaned = cleanText(input);
    if (!cleaned) return '';
    const key = cleaned.toLowerCase();
    const existing = sets.find(s => normalizeSubjectKey(s.subject) === key);
    return existing ? existing.subject : cleaned;
  }

  function getSubjects() {
    const map = new Map();
    for (const st of sets) {
      const key = normalizeSubjectKey(st.subject);
      let entry = map.get(key);
      if (!entry) {
        entry = { name: st.subject, sets: 0, totalQ: 0, activeQ: 0, color: subjectColor(st.subject) };
        map.set(key, entry);
      }
      entry.sets++;
      entry.totalQ += st.qs.length;
      for (const q of st.qs) {
        if (!S.skipped[makeQKey(st.id, q.id)]) entry.activeQ++;
      }
    }
    return [...map.values()];
  }

  const makeQKey = (sid, qid) => `${sid}:${qid}`;
  const findSet = id => sets.find(s => s.id === id) || null;

  function ensureValidSelection() {
    const subs = getSubjects();
    if (!subs.length) {
      S.activeSubject = '';
      S.studySet = '';
      S.studyPart = 0;
      return;
    }
    const foundSub = subs.find(x => normalizeSubjectKey(x.name) === normalizeSubjectKey(S.activeSubject));
    S.activeSubject = foundSub ? foundSub.name : subs[0].name;

    const subSets = subjectSets(S.activeSubject);
    const foundSet = subSets.find(s => s.id === S.studySet) || subSets[0];
    S.studySet = foundSet ? foundSet.id : '';
    if (!foundSet || S.studyPart < 0 || S.studyPart >= foundSet.parts.length) {
      S.studyPart = 0;
    }
  }

  function subjectSets(subject = S.activeSubject) {
    const key = normalizeSubjectKey(subject);
    if (!key) return [];
    return sets.filter(s => normalizeSubjectKey(s.subject) === key);
  }

  function itemsFromSets(listSets) {
    const out = [];
    for (const st of listSets) {
      for (const q of st.qs) {
        const partObj = st.parts[q.part] || { code: '', name: 'Nội dung chung' };
        out.push({
          key: makeQKey(st.id, q.id),
          sid: st.id,
          subject: st.subject,
          sname: st.name,
          tags: st.tags || [],
          partIdx: q.part,
          pcode: partObj.code || '',
          pname: partObj.name || 'Nội dung chung',
          id: q.id,
          q: q.q,
          o: q.o,
          a: q.a,
          e: q.e || ''
        });
      }
    }
    return out;
  }

  function allItems() {
    return itemsFromSets(sets);
  }

  function subjectItems(subject = S.activeSubject) {
    return itemsFromSets(subjectSets(subject));
  }

  function itemMap() {
    const m = new Map();
    for (const it of allItems()) m.set(it.key, it);
    return m;
  }

  function optOrder() {
    return S.shuffleOpt ? mix([0, 1, 2, 3]) : [0, 1, 2, 3];
  }

  /* ---------- UI State (không lưu vào localStorage) ---------- */
  let tab = sets.length ? 'study' : 'study';
  let exam = null;
  let examScope = 'subject'; // 'subject' | setId (strictly within activeSubject)
  let errFilter = 'subject'; // 'subject' | setId
  let libScope = 'subject';  // 'subject' | setId
  let libQuery = '';
  let libOnlySkipped = false;
  let libShowAns = true;

  let skipOpen = false;
  let skipReason = '';
  let skipNote = '';

  // Import & Update state
  let importMode = 'new'; // 'new' | 'update'
  let updateTargetId = '';
  let updateStrategy = 'append'; // 'append' | 'replace'
  let editSetId = null;

  // Prompt Builder state
  let promptCfg = {
    subject: '',
    topic: '',
    count: 30,
    lang: 'vi',
    level: 'exam',
    strictSource: true,
    includeExpl: false
  };

  let draftImport = {
    subject: '',
    name: '',
    tags: '',
    raw: ''
  };

  function resetSkipUI() {
    skipOpen = false;
    skipReason = '';
    skipNote = '';
  }

  function switchSubject(subName) {
    const canon = canonicalSubjectName(subName);
    if (!canon) return;
    if (exam && !exam.done && normalizeSubjectKey(exam.subject) !== normalizeSubjectKey(canon)) {
      showToast(`Đang thi thử môn ${exam.subject} — hãy nộp hoặc huỷ bài thi trước khi đổi môn.`);
      return;
    }
    S.activeSubject = canon;
    const subSets = subjectSets(canon);
    S.studySet = subSets[0]?.id || '';
    S.studyPart = 0;
    examScope = 'subject';
    errFilter = 'subject';
    libScope = 'subject';
    resetSkipUI();
    save();
    render();
    scrollTo(0, 0);
  }

  /* ---------- Phiên học không lặp câu (Strictly Scoped to Active Subject) ---------- */
  function currentScopeKey() {
    ensureValidSelection();
    const subKey = normalizeSubjectKey(S.activeSubject);
    if (S.studyMode === 'subject') return `sub:${subKey}`;
    if (S.studyMode === 'set') return `set:${S.studySet}`;
    return `part:${S.studySet}:${S.studyPart}`;
  }

  function scopeAllItems() {
    ensureValidSelection();
    const items = subjectItems(S.activeSubject);
    if (S.studyMode === 'subject') return items;
    if (S.studyMode === 'set') return items.filter(it => it.sid === S.studySet);
    return items.filter(it => it.sid === S.studySet && it.partIdx === S.studyPart);
  }

  function currentPool() {
    return scopeAllItems().filter(it => !S.skipped[it.key]);
  }

  function currentScopeLabel() {
    ensureValidSelection();
    if (S.studyMode === 'subject') return `Toàn bộ môn ${S.activeSubject}`;
    const st = findSet(S.studySet);
    if (!st) return S.activeSubject;
    if (S.studyMode === 'set') return st.name;
    const p = st.parts[S.studyPart];
    return `${st.name} — ${p ? `${p.code}: ${p.name}` : ''}`;
  }

  function createSession(pool, forceKeys = null) {
    const keys = forceKeys ? forceKeys.slice() : pool.map(it => it.key);
    return {
      order: mix(keys),
      idx: 0,
      ans: {},
      curOrd: optOrder(),
      retryOnlyWrong: !!forceKeys
    };
  }

  function getSession() {
    const sk = currentScopeKey();
    const scopeItems = scopeAllItems();
    const scopeSet = new Set(scopeItems.map(it => it.key));
    const pool = scopeItems.filter(it => !S.skipped[it.key]);
    const validSet = new Set(pool.map(it => it.key));
    let sess = S.sessions[sk];

    if (!sess || !Array.isArray(sess.order) || !sess.order.length) {
      sess = createSession(pool);
      S.sessions[sk] = sess;
      save();
    } else if (!sess.retryOnlyWrong) {
      const cleanOrder = sess.order.filter(k => scopeSet.has(k) && (sess.ans[k] || validSet.has(k)));
      const inSess = new Set(cleanOrder);
      const missing = pool.map(it => it.key).filter(k => !inSess.has(k));
      if (cleanOrder.length !== sess.order.length || missing.length) {
        sess.order = [...cleanOrder, ...mix(missing)];
        if (sess.idx > sess.order.length) sess.idx = sess.order.length;
        save();
      }
    } else {
      const cleanOrder = sess.order.filter(k => scopeSet.has(k) && (sess.ans[k] || validSet.has(k)));
      if (!cleanOrder.length) {
        sess = createSession(pool);
        S.sessions[sk] = sess;
        save();
      } else if (cleanOrder.length !== sess.order.length) {
        sess.order = cleanOrder;
        if (sess.idx > sess.order.length) sess.idx = sess.order.length;
        save();
      }
    }
    if (!Array.isArray(sess.curOrd) || sess.curOrd.length !== 4) {
      sess.curOrd = optOrder();
    }
    return sess;
  }

  function recordMistake(qKey, pick) {
    const prev = S.mistakes[qKey];
    S.mistakes[qKey] = {
      pick,
      count: (prev ? prev.count : 0) + 1,
      at: Date.now()
    };
  }

  function answerStudy(pos) {
    const sess = getSession();
    if (sess.idx >= sess.order.length) return;
    const qKey = sess.order[sess.idx];
    if (sess.ans[qKey]) return;
    const it = itemMap().get(qKey);
    if (!it) return;

    const pickedIdx = sess.curOrd[pos];
    const right = pickedIdx === it.a;
    sess.ans[qKey] = { pick: pickedIdx, right, ord: sess.curOrd.slice() };
    if (!right) recordMistake(qKey, pickedIdx);
    save();
    render();
  }

  function nextStudy() {
    const sess = getSession();
    if (sess.idx < sess.order.length && sess.ans[sess.order[sess.idx]]) {
      sess.idx++;
      sess.curOrd = optOrder();
      resetSkipUI();
      save();
      render();
      scrollTo(0, 0);
    }
  }

  function skipStudy() {
    const sess = getSession();
    if (sess.idx >= sess.order.length) return;
    const qKey = sess.order[sess.idx];
    const reason = skipReason || SKIP_REASONS[0];
    const note = cleanText(skipNote);
    sess.ans[qKey] = { skipped: true, reason, note };
    S.skipped[qKey] = { reason, note, at: Date.now() };
    delete S.mistakes[qKey];
    sess.idx++;
    sess.curOrd = optOrder();
    resetSkipUI();
    save();
    render();
    scrollTo(0, 0);
  }

  function unskipQuestion(qKey) {
    delete S.skipped[qKey];
    save();
    render();
    showToast('Đã khôi phục câu hỏi');
  }

  function restartStudy(onlyWrong = false, customKeys = null) {
    const sk = currentScopeKey();
    const pool = currentPool();
    resetSkipUI();
    if (customKeys && customKeys.length) {
      S.sessions[sk] = createSession(pool, customKeys);
      save();
      render();
      scrollTo(0, 0);
      return;
    }
    if (onlyWrong) {
      const prev = S.sessions[sk];
      const wrongKeys = prev
        ? prev.order.filter(k => prev.ans[k] && !prev.ans[k].skipped && !prev.ans[k].right && !S.skipped[k])
        : [];
      if (wrongKeys.length) {
        S.sessions[sk] = createSession(pool, wrongKeys);
        save();
        render();
        scrollTo(0, 0);
        return;
      }
    }
    S.sessions[sk] = createSession(pool);
    save();
    render();
    scrollTo(0, 0);
  }

  function practiceSubjectMistakes() {
    ensureValidSelection();
    const list = activeMistakes(S.activeSubject, errFilter).filter(e => !S.skipped[e.key]);
    if (!list.length) return;
    S.studyMode = errFilter === 'subject' ? 'subject' : 'set';
    if (errFilter !== 'subject') S.studySet = errFilter;
    const sk = currentScopeKey();
    S.sessions[sk] = createSession(currentPool(), list.map(e => e.key));
    save();
    tab = 'study';
    render();
    scrollTo(0, 0);
    showToast(`Bắt đầu ôn lại ${list.length} câu sai môn ${S.activeSubject}`);
  }

  /* ---------- Xoá / Đổi tên / Di chuyển Bộ đề & Môn ---------- */
  function invalidateSessionsForSet(st) {
    const subKey = normalizeSubjectKey(st.subject);
    delete S.sessions[`sub:${subKey}`];
    delete S.sessions[`set:${st.id}`];
    for (const sk of Object.keys(S.sessions)) {
      if (sk.startsWith(`part:${st.id}:`)) delete S.sessions[sk];
    }
  }

  function deleteSet(id) {
    const target = findSet(id);
    if (!target) return;
    sets = sets.filter(x => x.id !== id);
    deletedMap[id] = Date.now();
    saveSets();
    saveDeleted();

    invalidateSessionsForSet(target);
    for (const k of Object.keys(S.mistakes)) {
      if (k.startsWith(`${id}:`)) delete S.mistakes[k];
    }
    for (const k of Object.keys(S.skipped)) {
      if (k.startsWith(`${id}:`)) delete S.skipped[k];
    }
    if (exam && exam.items.some(x => x.it.sid === id)) exam = null;
    if (examScope === id) examScope = 'subject';
    if (errFilter === id) errFilter = 'subject';
    if (libScope === id) libScope = 'subject';
    if (updateTargetId === id) updateTargetId = '';
    if (editSetId === id) editSetId = null;

    ensureValidSelection();
    resetSkipUI();
    save();
    render();
    showToast(`Đã xoá bộ đề "${target.name}"`);
  }

  function updateSetMeta(id, newSubjectRaw, newNameRaw, newTagsRaw) {
    const st = findSet(id);
    if (!st) return;
    const newSubject = canonicalSubjectName(newSubjectRaw);
    const newName = cleanText(newNameRaw);
    if (!newSubject || !newName) {
      showToast('Vui lòng nhập đầy đủ Tag môn và Tên bộ đề');
      return;
    }
    const oldSubKey = normalizeSubjectKey(st.subject);
    st.subject = newSubject;
    st.name = newName;
    st.tags = String(newTagsRaw || '').split(',').map(cleanText).filter(Boolean);
    st.updatedAt = Date.now();
    saveSets();

    delete S.sessions[`sub:${oldSubKey}`];
    delete S.sessions[`sub:${normalizeSubjectKey(newSubject)}`];
    editSetId = null;
    ensureValidSelection();
    save();
    render();
    showToast('Đã cập nhật thông tin bộ đề');
  }

  function renameSubjectTag(oldName, newNameRaw) {
    const newName = cleanText(newNameRaw);
    if (!newName) return;
    const oldKey = normalizeSubjectKey(oldName);
    const newKey = normalizeSubjectKey(newName);
    let count = 0;
    for (const st of sets) {
      if (normalizeSubjectKey(st.subject) === oldKey) {
        st.subject = newName;
        st.updatedAt = Date.now();
        count++;
      }
    }
    if (!count) return;
    if (S.examDates[oldName] && !S.examDates[newName]) {
      S.examDates[newName] = S.examDates[oldName];
      delete S.examDates[oldName];
    }
    delete S.sessions[`sub:${oldKey}`];
    delete S.sessions[`sub:${newKey}`];
    if (normalizeSubjectKey(S.activeSubject) === oldKey) S.activeSubject = newName;
    saveSets();
    save();
    render();
    showToast(`Đã đổi tên môn thành "${newName}" (${count} bộ đề)`);
  }

  /* ---------- Prompt Builder cho Gemini ---------- */
  function buildImportPrompt() {
    const sub = cleanText(promptCfg.subject) || '[TÊN MÔN, VD: Organic Chemistry]';
    const topic = cleanText(promptCfg.topic) || '[TÊN CHƯƠNG / CHỦ ĐỀ]';
    const count = Math.max(5, Math.min(100, Number(promptCfg.count) || 30));

    const levelMap = {
      basic: 'tập trung khái niệm cốt lõi, danh pháp, tính chất đặc trưng và nhận diện đúng/sai cơ bản',
      apply: 'tập trung bài tập vận dụng, dự đoán sản phẩm phản ứng, cơ chế phản ứng, cân bằng và tính toán',
      exam: 'phân bổ đều từ nhận biết, thông hiểu đến vận dụng (cơ chế, sản phẩm, tính toán) sát cấu trúc đề thi'
    };
    const levelDesc = levelMap[promptCfg.level] || levelMap.exam;

    const sourceRule = promptCfg.strictSource
      ? 'Ưu tiên tuyệt đối truy xuất trực tiếp từ file tài liệu / slide / ĐCMH / NotebookLM đính kèm. Không tự suy diễn hay bịa kiến thức ngoài phạm vi tài liệu.'
      : 'Đảm bảo kiến thức hoá học chính xác theo giáo trình đại học chuẩn, không gây nhầm lẫn đồng phân/cơ chế.';

    const explLine = promptCfg.includeExpl
      ? '\nGiải thích: (1–2 câu ngắn gọn nêu nguyên lý/cơ chế hoặc công thức chính)'
      : '';
    const explNote = promptCfg.includeExpl
      ? 'Có thêm đúng 1 dòng "Giải thích:" ngắn gọn ngay sau dòng Đáp án.'
      : 'Không thêm lời giải thích, không thêm lời dẫn mở đầu hoặc kết thúc.';

    if (promptCfg.lang === 'en') {
      return `${promptCfg.strictSource
        ? 'Strictly ground every question in the attached lecture notes / syllabus / NotebookLM sources. Do not hallucinate outside the material.'
        : 'Ensure rigorous university-level chemistry accuracy (mechanisms, stoichiometry, thermodynamics, stereochemistry).'}

Create ${count} multiple-choice questions for the chemistry subject "${sub}", topic "${topic}".
Difficulty focus: ${promptCfg.level === 'basic' ? 'core concepts, nomenclature, periodic/functional group properties' : promptCfg.level === 'apply' ? 'mechanisms, product prediction, calculations, and problem solving' : 'balanced exam mix from conceptual understanding to application & mechanisms'}.

Follow this EXACT output format with no extra intro/outro, no [cite] tags, and clean Unicode chemical formulas (e.g., H₂O, SO₄²⁻, Fe³⁺, sp³, →, ⇌, ΔH°, pKₐ):

Subject: ${sub}
Topic: ${topic}

### Section 1: Subtopic Name
Question 1: Question stem here?
A. Option A
B. Option B
C. Option C
D. Option D
Answer: B${promptCfg.includeExpl ? '\nExplanation: Concise 1-2 sentence rationale.' : ''}

Rules:
- Number questions continuously from 1 to ${count} without duplicates.
- Exactly 4 plausible options (A, B, C, D) and 1 unambiguous correct answer.
- ${promptCfg.includeExpl ? 'Include exactly one concise "Explanation:" line after each Answer.' : 'Do NOT include explanations or commentary.'}`;
    }

    const langRule = promptCfg.lang === 'bi'
      ? 'Viết câu hỏi và đáp án theo kiểu song ngữ (thuật ngữ hoá học giữ nguyên tiếng Anh chuyên ngành, diễn giải rõ ràng bằng tiếng Việt hoặc câu hỏi tiếng Anh kèm thuật ngữ tiếng Việt trong ngoặc).'
      : 'Viết bằng tiếng Việt chuẩn chuyên ngành Hoá học (có thể giữ nguyên danh pháp IUPAC / thuật ngữ quốc tế khi cần).';

    return `${sourceRule}

Hãy tạo cho tôi ${count} câu trắc nghiệm cho môn "${sub}", chủ đề "${topic}".
Yêu cầu mức độ: ${levelDesc}.
${langRule}

Trả lời ĐÚNG định dạng sau (không chèn trích dẫn [cite], không dùng ký tự trang trí thừa; dùng ký hiệu hoá học Unicode chuẩn như H₂O, SO₄²⁻, Fe³⁺, sp³, →, ⇌, ΔH°, pKₐ):

Môn: ${sub}
Đề: ${topic}

### Phần 1: Tên mục nhỏ
Câu 1: Nội dung câu hỏi?
A. Phương án A
B. Phương án B
C. Phương án C
D. Phương án D
Đáp án: B${explLine}

Lưu ý bắt buộc:
- Đánh số câu liên tục từ 1 đến ${count}, không trùng số câu.
- Mỗi câu có đúng 4 phương án A, B, C, D và duy nhất 1 đáp án đúng.
- Chỉ tập trung đúng kiến thức của môn "${sub}", không trộn lẫn nội dung môn khác.
- ${explNote}`;
  }

  function buildMistakeGeminiPrompt(entries, subjectName) {
    if (!entries.length) return '';
    const sub = subjectName || S.activeSubject || 'Hoá học';
    const header = `Tôi đang ôn tập môn ${sub} và vừa làm sai các câu trắc nghiệm dưới đây. Hãy bám sát kiến thức chuẩn của môn ${sub} (ưu tiên tài liệu/ĐCMH nếu có trong phiên chat) để giải thích ngắn gọn, dễ hiểu cho từng câu:\n1. Vì sao phương án tôi chọn là sai.\n2. Vì sao đáp án đúng là đúng (nêu rõ cơ chế phản ứng, định luật, công thức hoặc quy tắc cần nhớ).\n3. Mẹo ghi nhớ nhanh để không nhầm lại.\n\nDanh sách câu làm sai (${sub}):`;
    const body = entries.map((e, i) => {
      const it = e.item;
      const loc = it.pcode ? `${it.sname} - ${it.pcode}` : it.sname;
      const chosenText = e.pick != null && it.o[e.pick] != null
        ? `${L[e.pick]}. ${it.o[e.pick]}`
        : 'Chưa chọn (bỏ trống)';
      const rightText = `${L[it.a]}. ${it.o[it.a]}`;
      return `${i + 1}. [${loc}] Câu ${it.id}: ${it.q}\n- Tôi chọn: ${chosenText}\n- Đáp án đúng: ${rightText}`;
    }).join('\n\n');
    return `${header}\n\n${body}`;
  }

  function buildSkippedFeedbackPrompt(entries, subjectName) {
    if (!entries.length) return '';
    const sub = subjectName || S.activeSubject || 'Hoá học';
    const header = `Trong quá trình ôn môn ${sub}, tôi đã bỏ qua các câu dưới đây vì có lỗi hoặc ngoài phạm vi thi. Hãy đối chiếu lại tài liệu/ĐCMH của môn ${sub} và tạo lại các câu thay thế chính xác hơn theo đúng định dạng chuẩn (Câu X / A. B. C. D. / Đáp án:) để tôi cập nhật lại vào bộ đề:\n\nDanh sách câu cần thay thế (${sub}):`;
    const body = entries.map((e, i) => {
      const it = e.item;
      const loc = it.pcode ? `${it.sname} - ${it.pcode}` : it.sname;
      const fb = e.note ? `${e.reason} — ${e.note}` : e.reason;
      return `${i + 1}. [${loc}] Câu ${it.id}: ${it.q}\n- Phản hồi: ${fb}`;
    }).join('\n\n');
    return `${header}\n\n${body}`;
  }

  /* ---------- Lọc bỏ phần mã Python / Code output khi copy nguyên phản hồi Gemini ---------- */
  function stripGeminiCodeBlocks(text) {
    let cleaned = String(text || '').normalize('NFC');
    let stripped = false;

    // 1. Gỡ bỏ các block code Markdown dạng ```python ... ``` (không đụng JSON toàn bộ)
    const withoutFencedCode = cleaned.replace(/```(?:python|py|bash|sh|javascript|js)\b[\s\S]*?```/gi, '');
    if (withoutFencedCode !== cleaned && withoutFencedCode.trim()) {
      cleaned = withoutFencedCode;
      stripped = true;
    }

    // 2. Xử lý khi copy từ giao diện Gemini có Code Execution (dòng "Python" ... "Code output" ...)
    const lines = cleaned.split(/\r?\n/);
    const isCodeHeader = l => /^(?:Python|Code|Mã Python)\s*$/i.test(l.trim());
    const isOutHeader = l => /^(?:Code\s*output|Output|Kết quả mã)\s*$/i.test(l.trim());
    const isQuizAnchor = l => {
      const s = cleanText(l).replace(/^(?:[*•▪◦\-–—>]+|#{1,6})\s*/, '').trim();
      return /^(?:Môn(?:\s+học)?|Subject|Tag|Đề|Bộ đề|Chủ đề|Chương|Topic|Title)\s*[:\-–]/i.test(s)
        || /^(?:Phần|Mục|Section|Part)\s+\d+(?:\.\d+)?\s*[:.\-–]/i.test(s)
        || /^(?:Câu(?:\s+hỏi)?|Question)\s*1\s*(?:\[[^\]]*\])?\s*(?::|\.(?!\d)|\)|[-–])/i.test(s);
    };

    let lastOutIdx = -1;
    let hasCodeBlock = false;
    for (let i = 0; i < lines.length; i++) {
      if (isCodeHeader(lines[i])) hasCodeBlock = true;
      if (isOutHeader(lines[i])) lastOutIdx = i;
    }

    if (hasCodeBlock || lastOutIdx >= 0) {
      // Ưu tiên lấy phần nội dung chính thức sau "Code output" cuối cùng (bỏ qua dòng log như VALIDATION PASSED!)
      if (lastOutIdx >= 0) {
        const afterOut = lines.slice(lastOutIdx + 1);
        const anchorIdx = afterOut.findIndex(isQuizAnchor);
        if (anchorIdx >= 0) {
          const candidate = afterOut.slice(anchorIdx).join('\n').trim();
          if (/(?:Câu(?:\s+hỏi)?|Question)\s*\d+\s*(?::|\.(?!\d)|\)|[-–])/i.test(candidate)) {
            return { text: candidate, stripped: true };
          }
        }
      }

      // Fallback: loại bỏ từng đoạn code nằm sau dòng "Python" cho đến "Code output" hoặc điểm bắt đầu đề
      const kept = [];
      let skippingCode = false;
      for (let i = 0; i < lines.length; i++) {
        const cur = lines[i];
        if (isCodeHeader(cur)) {
          skippingCode = true;
          stripped = true;
          continue;
        }
        if (isOutHeader(cur)) {
          skippingCode = false;
          stripped = true;
          continue;
        }
        if (skippingCode) {
          if (isQuizAnchor(cur) && !/"""|'''|print\(|import\s+|def\s+/.test(cur)) {
            skippingCode = false;
            kept.push(cur);
          }
          continue;
        }
        kept.push(cur);
      }
      const joined = kept.join('\n').trim();
      if (joined) return { text: joined, stripped: true };
    }

    return { text: cleaned.trim(), stripped };
  }

  /* ---------- Parser linh hoạt (Việt / Anh / JSON / Gemini Code Execution) ---------- */
  function parseImport(text) {
    const rawTrimmed = String(text || '').trim();
    if (!rawTrimmed) return { meta: {}, parts: [], qs: [], bad: [], strippedCode: false };

    const prep = stripGeminiCodeBlocks(rawTrimmed);
    const trimmed = prep.text;
    const strippedCode = prep.stripped;
    if (!trimmed) return { meta: {}, parts: [], qs: [], bad: [], strippedCode };

    // Hỗ trợ dán JSON trực tiếp nếu người dùng muốn
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        const rawQs = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.qs) ? parsed.qs : (Array.isArray(parsed.questions) ? parsed.questions : null));
        if (rawQs) {
          const meta = {};
          if (!Array.isArray(parsed)) {
            if (parsed.subject) meta.subject = cleanText(parsed.subject);
            if (parsed.name || parsed.topic || parsed.title) meta.name = cleanText(parsed.name || parsed.topic || parsed.title);
          }
          const parts = (!Array.isArray(parsed) && Array.isArray(parsed.parts) && parsed.parts.length)
            ? parsed.parts.map((p, i) => ({ code: cleanText(p.code || `Phần ${i + 1}`), name: cleanText(p.name || 'Nội dung chung') }))
            : [{ code: 'Phần 1', name: 'Nội dung chung' }];
          const qs = [];
          const bad = [];
          rawQs.forEach((item, i) => {
            const id = Number(item.id) || (i + 1);
            const qText = cleanText(item.q || item.question || '');
            const opts = Array.isArray(item.o) ? item.o : (Array.isArray(item.options) ? item.options : []);
            let ans = item.a ?? item.answer;
            if (typeof ans === 'string') ans = L.indexOf(ans.trim().toUpperCase().slice(0, 1));
            const expl = cleanText(item.e || item.explanation || '');
            if (!qText || opts.length !== 4) bad.push(`Câu ${id}: thiếu nội dung hoặc chưa đủ 4 phương án`);
            else if (ans == null || ans < 0 || ans > 3) bad.push(`Câu ${id}: đáp án không hợp lệ`);
            else qs.push({ id, part: Number.isInteger(item.part) && item.part < parts.length ? item.part : 0, q: qText, o: opts.map(cleanText), a: ans, e: expl });
          });
          return { meta, parts, qs, bad, strippedCode };
        }
      } catch {
        // Fallback to text parser
      }
    }

    const meta = {};
    const parts = [];
    const qs = [];
    const table = {};
    let q = null;
    let inKey = false;
    let inExpl = false;

    for (const raw of trimmed.normalize('NFC').split(/\r?\n/)) {
      const s = cleanText(raw)
        .replace(/^\d+\t/, '')
        .replace(/^(?:[*•▪◦\-–—>]+|#{1,6})\s*/, '')
        .trim();
      if (!s || /^[-=_*]{3,}$/.test(s)) continue;

      let m;
      // Header metadata lines before questions
      if (!qs.length && !q) {
        if ((m = s.match(/^(?:Môn(?:\s+học)?|Subject|Tag)\s*[:\-–]\s*(.+)$/i))) {
          meta.subject = cleanText(m[1]);
          continue;
        }
        if ((m = s.match(/^(?:Đề|Bộ đề|Chủ đề|Chương|Topic|Title)\s*[:\-–]\s*(.+)$/i))) {
          meta.name = cleanText(m[1]);
          continue;
        }
      }

      // Answer line: Đáp án: B | Answer: B | Key: B
      if (q && (m = s.match(/^(?:đáp án(?:\s+đúng)?(?:\s+là)?|answer|correct\s+answer|key)\s*[:\-–.]?\s*([ABCD])(?![\p{L}])/iu))) {
        q.a = L.indexOf(m[1].toUpperCase());
        inExpl = false;
        continue;
      }

      // Explanation line: Giải thích: ... | Explanation: ...
      if (q && (m = s.match(/^(?:giải thích|explanation|note|gợi ý)\s*[:\-–]\s*(.*)$/i))) {
        q.e = cleanText(m[1]);
        inExpl = true;
        continue;
      }

      // Answer key table at bottom
      if (/^(?:bảng\s+đáp án|đáp án|answer\s+key)\b/i.test(s) && !q) {
        inKey = true;
        continue;
      }
      if (inKey) {
        for (const p of s.matchAll(/(\d+)\s*[|.:)\-–]?[\s|]*([ABCD])(?![\p{L}])/gu)) {
          table[p[1]] = L.indexOf(p[2].toUpperCase());
        }
        continue;
      }

      // Section heading: Phần 1: ... | Mục 2: ... | Section 1: ... | Part 1: ...
      if ((m = s.match(/^(?:Phần|Mục|Section|Part|Topic|Chủ đề)\s+(\d+(?:\.\d+)?)\s*[:.\-–]\s*(.+)/i))) {
        const name = cleanText(m[2].replace(/\s*[—–-]\s*(?:Câu|Question)\s+\d+.*$/i, ''));
        parts.push({ code: `Phần ${m[1]}`, name });
        q = null;
        inExpl = false;
        continue;
      }
      if (!q && (m = s.match(/^(\d+\.\d+)\s*[:.\-–]?\s+(.{3,})$/))) {
        parts.push({ code: m[1], name: cleanText(m[2]) });
        inExpl = false;
        continue;
      }

      // Question start: Câu 1: ... | Question 1: ... | Q1: ... (tránh nhầm mã kiểu Q2.15:)
      if ((m = s.match(/^(?:Câu(?:\s+hỏi)?|Question|Q)\s*(\d+)\s*(?:\[[^\]]*\])?\s*(?::|\.(?!\d)|\)|[-–])\s*(.*)$/i))) {
        if (!parts.length) parts.push({ code: 'Phần 1', name: 'Nội dung chung' });
        q = { id: +m[1], part: parts.length - 1, q: cleanText(m[2]), o: [], e: '' };
        qs.push(q);
        inExpl = false;
        continue;
      }
      if ((!q || q.o.length === 4) && (m = s.match(/^(\d{1,3})\s*[.)]\s+(.{6,})$/))) {
        if (!parts.length) parts.push({ code: 'Phần 1', name: 'Nội dung chung' });
        q = { id: +m[1], part: parts.length - 1, q: cleanText(m[2]), o: [], e: '' };
        qs.push(q);
        inExpl = false;
        continue;
      }

      if (!q) continue;

      if (inExpl) {
        q.e = cleanText(`${q.e} ${s}`);
        continue;
      }

      // Option line A. B. C. D.
      if ((m = s.match(/^([ABCD])\s*[.):\-–]\s*(.+)/i))) {
        const idx = L.indexOf(m[1].toUpperCase());
        if (idx === q.o.length) {
          q.o.push(cleanText(m[2]));
          continue;
        }
      }

      // Continuation of multi-line question stem
      if (!q.o.length) {
        q.q = cleanText(`${q.q} ${s}`);
      }
    }

    const seen = new Set();
    const bad = [];
    for (const x of qs) {
      if (x.a == null && table[x.id] != null) x.a = table[x.id];
      if (seen.has(x.id)) bad.push(`Câu ${x.id}: bị trùng số câu`);
      else if (!x.q || x.o.length !== 4) bad.push(`Câu ${x.id}: cần đủ nội dung và 4 phương án A, B, C, D`);
      else if (x.a == null || x.a < 0 || x.a > 3) bad.push(`Câu ${x.id}: thiếu đáp án đúng (Đáp án: A/B/C/D)`);
      seen.add(x.id);
    }

    const used = parts.map((_, k) => k).filter(k => qs.some(x => x.part === k));
    qs.forEach(x => { x.part = used.indexOf(x.part); });

    return {
      meta,
      parts: used.map((k, i) => ({
        code: parts[k].code || `Phần ${i + 1}`,
        name: parts[k].name
      })),
      qs,
      bad,
      strippedCode
    };
  }

  function doImport() {
    const rawVal = $('#raw')?.value || '';
    const r = parseImport(rawVal);
    const fail = lines => {
      const box = $('#msg');
      if (box) box.innerHTML = `<div class="fb bad" style="display:block;font-weight:500">${lines.map(esc).join('<br>')}</div>`;
    };

    if (!r.qs.length) {
      return fail(['Không đọc được câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1:" (hoặc "Question 1:") kèm 4 phương án A, B, C, D và dòng "Đáp án: X".']);
    }
    if (r.bad.length) {
      return fail([
        'Chưa thể lưu, cần kiểm tra lại:',
        ...r.bad.slice(0, 8),
        ...(r.bad.length > 8 ? [`...và ${r.bad.length - 8} lỗi khác`] : [])
      ]);
    }

    if (importMode === 'update' && sets.length) {
      const target = findSet(updateTargetId);
      if (!target) return fail(['Vui lòng chọn bộ đề cần cập nhật.']);

      if (updateStrategy === 'replace') {
        target.parts = r.parts;
        target.qs = r.qs;
        target.updatedAt = Date.now();
        if (!saveSets()) return fail(['Không thể lưu vào trình duyệt (bộ nhớ đầy).']);
        invalidateSessionsForSet(target);
        S.activeSubject = target.subject;
        S.studyMode = 'set';
        S.studySet = target.id;
        S.studyPart = 0;
        draftImport.raw = '';
        save();
        tab = 'study';
        render();
        scrollTo(0, 0);
        showToast(`Đã thay thế bộ đề "${target.name}" (${r.qs.length} câu)`);
        return;
      }

      // Append mode: ghép thêm câu mới, tự lọc câu trùng lặp
      const existingNorm = new Set(target.qs.map(x => cleanText(x.q).toLowerCase()));
      let maxId = target.qs.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);
      let added = 0;
      let dupes = 0;

      const partIdxMap = new Map();
      r.parts.forEach((p, idx) => {
        const matchIdx = target.parts.findIndex(tp => tp.name.toLowerCase() === p.name.toLowerCase());
        if (matchIdx >= 0) {
          partIdxMap.set(idx, matchIdx);
        } else {
          const newIdx = target.parts.length;
          target.parts.push({ code: `Phần ${newIdx + 1}`, name: p.name });
          partIdxMap.set(idx, newIdx);
        }
      });

      for (const q of r.qs) {
        const norm = cleanText(q.q).toLowerCase();
        if (existingNorm.has(norm)) {
          dupes++;
          continue;
        }
        existingNorm.add(norm);
        maxId++;
        target.qs.push({
          id: maxId,
          part: partIdxMap.get(q.part) ?? 0,
          q: q.q,
          o: q.o,
          a: q.a,
          e: q.e || ''
        });
        added++;
      }

      if (!added) {
        return fail([`Tất cả ${dupes} câu trong đoạn dán đã tồn tại trong bộ đề "${target.name}".`]);
      }

      target.updatedAt = Date.now();
      if (!saveSets()) return fail(['Không thể lưu vào trình duyệt (bộ nhớ đầy).']);
      invalidateSessionsForSet(target);
      S.activeSubject = target.subject;
      S.studyMode = 'set';
      S.studySet = target.id;
      S.studyPart = 0;
      draftImport.raw = '';
      save();
      tab = 'study';
      render();
      scrollTo(0, 0);
      showToast(`Đã cập nhật +${added} câu mới vào "${target.name}"${dupes ? ` (bỏ qua ${dupes} câu trùng)` : ''}`);
      return;
    }

    // Create new set
    const rawSub = $('#sub-input')?.value || r.meta.subject || '';
    const subject = canonicalSubjectName(rawSub);
    if (!subject) {
      return fail(['Vui lòng nhập Tag môn học (ví dụ: Organic Chemistry, Inorganic Chemistry, Physical Chemistry...) để tách riêng bộ đề theo môn.']);
    }
    const name = cleanText($('#sname')?.value || r.meta.name || '') || `Bộ đề ${subjectSets(subject).length + 1}`;
    const extraTags = String($('#stags')?.value || '').split(',').map(cleanText).filter(Boolean);

    const newSet = {
      id: 'set_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      subject,
      name,
      tags: extraTags,
      updatedAt: Date.now(),
      parts: r.parts,
      qs: r.qs
    };

    sets.push(newSet);
    if (!saveSets()) {
      sets.pop();
      return fail(['Trình duyệt không thể lưu bộ đề (bộ nhớ đầy hoặc chế độ ẩn danh).']);
    }

    delete S.sessions[`sub:${normalizeSubjectKey(subject)}`];
    S.activeSubject = subject;
    S.studyMode = 'set';
    S.studySet = newSet.id;
    S.studyPart = 0;
    draftImport = { subject, name: '', tags: '', raw: '' };
    save();
    tab = 'study';
    render();
    scrollTo(0, 0);
    showToast(`Đã lưu "${name}" (${r.qs.length} câu) vào môn ${subject}`);
  }

  /* ---------- Xuất / Nhập dữ liệu & Cập nhật Git (data/bank.js) ---------- */
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportGitBankJS() {
    const payload = {
      version: 1,
      updatedAt: Date.now(),
      sets
    };
    const js = `// Kho đề gốc được đồng bộ qua Git (GitHub Pages & mở local file:// đều chạy được).\n// Cập nhật lúc: ${new Date().toLocaleString('vi-VN')}\nwindow.CHEM_REPO_BANK = ${JSON.stringify(payload, null, 2)};\n`;
    downloadFile('bank.js', js, 'application/javascript;charset=utf-8');
    window.CHEM_REPO_BANK = payload;
    render();
    showToast('Đã tải bank.js — ghi đè vào data/bank.js rồi git push để cập nhật web!');
  }

  function exportBackupJSON() {
    const payload = {
      app: 'ChemLab Studio',
      version: 1,
      exportedAt: Date.now(),
      sets,
      state: S
    };
    downloadFile(`chemlab-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    showToast('Đã xuất file sao lưu JSON');
  }

  function importBackupJSON(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ''));
        const incomingSets = Array.isArray(data) ? data : (Array.isArray(data.sets) ? data.sets : []);
        const valid = incomingSets.map(sanitizeSet).filter(Boolean);
        if (!valid.length) {
          showToast('File JSON không có bộ đề hợp lệ.');
          return;
        }
        const byId = new Map(sets.map(s => [s.id, s]));
        let added = 0, updated = 0;
        for (const st of valid) {
          const cur = byId.get(st.id);
          if (!cur) {
            sets.push(st);
            byId.set(st.id, st);
            added++;
          } else {
            Object.assign(cur, st, { updatedAt: Math.max(cur.updatedAt || 0, st.updatedAt || Date.now()) });
            updated++;
          }
          delete deletedMap[st.id];
          invalidateSessionsForSet(st);
        }
        saveSets();
        saveDeleted();
        ensureValidSelection();
        save();
        render();
        showToast(`Đã nhập từ JSON: +${added} bộ mới, cập nhật ${updated} bộ`);
      } catch {
        showToast('Không thể đọc file JSON — vui lòng kiểm tra định dạng.');
      }
    };
    reader.readAsText(file);
  }

  /* ---------- Nạp 2 bộ đề mẫu dùng thử (tuỳ chọn, xoá được ngay) ---------- */
  function loadSampleSets() {
    const now = Date.now();
    const samples = [
      {
        id: 'sample_org_' + now,
        subject: 'Organic Chemistry',
        name: 'Mẫu thử: Alkene & Phản ứng cộng',
        tags: ['Demo'],
        updatedAt: now,
        parts: [{ code: 'Phần 1', name: 'Cơ chế cộng electrophile' }],
        qs: [
          {
            id: 1, part: 0,
            q: 'Khi cộng HBr vào propene (CH3-CH=CH2) trong điều kiện không có peroxide, sản phẩm chính theo quy tắc Markovnikov là gì?',
            o: ['2-bromopropane (CH3-CHBr-CH3)', '1-bromopropane (CH3-CH2-CH2Br)', '1,2-dibromopropane', 'Propane (CH3-CH2-CH3)'],
            a: 0,
            e: 'H+ cộng vào carbon bậc thấp hơn để tạo carbocation bậc 2 bền hơn (CH3-CH+-CH3), sau đó Br- tấn công tạo 2-bromopropane.'
          },
          {
            id: 2, part: 0,
            q: 'Trạng thái lai hoá của hai nguyên tử carbon mang nối đôi C=C trong phân tử alkene là gì?',
            o: ['sp', 'sp2', 'sp3', 'sp3d'],
            a: 1,
            e: 'Mỗi carbon nối đôi có 3 liên kết σ và 1 liên kết π, tương ứng trạng thái lai hoá sp2 với góc liên kết xấp xỉ 120°.'
          },
          {
            id: 3, part: 0,
            q: 'Điều kiện nào sau đây làm phản ứng cộng HBr vào alkene bất đối xứng xảy ra theo hướng ngược quy tắc Markovnikov (anti-Markovnikov)?',
            o: ['Xúc tác H2SO4 đặc, đun nóng', 'Có mặt peroxide hữu cơ (ROOR)', 'Dung môi CCl4 ở 0 °C', 'Xúc tác Ni, nhiệt độ cao'],
            a: 1,
            e: 'Peroxide (ROOR) khởi phát cơ chế gốc tự do, trong đó gốc Br• cộng vào carbon ít thế hơn để tạo gốc carbon bền hơn.'
          }
        ]
      },
      {
        id: 'sample_inorg_' + (now + 1),
        subject: 'Inorganic Chemistry',
        name: 'Mẫu thử: Phức chất & Kim loại chuyển tiếp',
        tags: ['Demo'],
        updatedAt: now + 1,
        parts: [{ code: 'Phần 1', name: 'Số phối trí & Lý thuyết trường tinh thể' }],
        qs: [
          {
            id: 1, part: 0,
            q: 'Số phối trí và dạng hình học phổ biến nhất của phức chất [Fe(CN)6]^4- là gì?',
            o: ['Số phối trí 4, tứ diện', 'Số phối trí 4, vuông phẳng', 'Số phối trí 6, bát diện', 'Số phối trí 6, lăng trụ tam giác'],
            a: 2,
            e: 'Có 6 phối tử đơn càng CN- liên kết với ion trung tâm Fe2+, tạo phức bát diện với số phối trí 6.'
          },
          {
            id: 2, part: 0,
            q: 'Theo dãy quang phổ (spectrochemical series), phối tử nào sau đây là phối tử trường mạnh nhất?',
            o: ['I-', 'Cl-', 'H2O', 'CN-'],
            a: 3,
            e: 'Thứ tự tăng dần độ mạnh trường phối tử: I- < Br- < Cl- < F- < OH- < H2O < NH3 < en < CN- < CO.'
          },
          {
            id: 3, part: 0,
            q: 'Số oxi hoá của nguyên tử Cr trong ion dichromate (Cr2O7^2-) là bao nhiêu?',
            o: ['+3', '+4', '+6', '+7'],
            a: 2,
            e: '2x + 7(-2) = -2 → 2x = +12 → x = +6.'
          }
        ]
      }
    ];
    sets.push(...samples);
    saveSets();
    S.activeSubject = 'Organic Chemistry';
    S.studyMode = 'subject';
    S.studySet = samples[0].id;
    S.studyPart = 0;
    save();
    tab = 'study';
    render();
    showToast('Đã nạp 2 môn mẫu (Organic & Inorganic) — thử chuyển môn trên thanh trên để thấy sự tách biệt!');
  }

  /* ---------- Clipboard ---------- */
  function copyText(text, btn) {
    const done = () => {
      showToast('Đã copy vào clipboard');
      if (!btn) return;
      const old = btn.textContent;
      btn.textContent = 'Đã copy ✓';
      setTimeout(() => { btn.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
    cb();
  }

  /* ---------- Lỗi sai & Câu bỏ qua (Scoped to Active Subject) ---------- */
  function activeMistakes(subject = S.activeSubject, scope = 'subject') {
    const m = itemMap();
    const subKey = normalizeSubjectKey(subject);
    return Object.entries(S.mistakes)
      .map(([k, info]) => ({ key: k, item: m.get(k), pick: info.pick, count: info.count, at: info.at }))
      .filter(e => {
        if (!e.item) return false;
        if (subKey && normalizeSubjectKey(e.item.subject) !== subKey) return false;
        if (scope !== 'subject' && e.item.sid !== scope) return false;
        return true;
      })
      .sort((a, b) => b.at - a.at);
  }

  function activeSkipped(subject = S.activeSubject, scope = 'subject') {
    const m = itemMap();
    const subKey = normalizeSubjectKey(subject);
    return Object.entries(S.skipped)
      .map(([k, info]) => ({ key: k, item: m.get(k), reason: info.reason, note: info.note || '', at: info.at }))
      .filter(e => {
        if (!e.item) return false;
        if (subKey && normalizeSubjectKey(e.item.subject) !== subKey) return false;
        if (scope !== 'subject' && e.item.sid !== scope) return false;
        return true;
      })
      .sort((a, b) => b.at - a.at);
  }

  /* ---------- Header, Subject Bar & Clock ---------- */
  const TABS = [
    ['study', 'Học'],
    ['exam', 'Thi thử'],
    ['errors', 'Lỗi sai'],
    ['lib', 'Thư viện'],
    ['imp', 'Nhập & Cập nhật đề'],
    ['set', 'Cài đặt']
  ];

  function renderHeader() {
    ensureValidSelection();
    const subs = getSubjects();
    const activeColor = S.activeSubject ? subjectColor(S.activeSubject) : '#0d9488';
    document.documentElement.style.setProperty('--sub', activeColor);

    const errCount = S.activeSubject ? activeMistakes(S.activeSubject, 'subject').length : 0;
    $('#nav').innerHTML = TABS.map(([k, label]) => {
      const badge = k === 'errors' && errCount ? `<span class="badge">${errCount}</span>` : '';
      return `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${label}${badge}</button>`;
    }).join('');

    const subText = $('#active-subject-sub');
    if (subText) {
      subText.textContent = S.activeSubject
        ? `Đang ôn riêng: ${S.activeSubject}`
        : 'Chưa có bộ đề · Nhập từ Gemini để bắt đầu';
    }

    const themeBtn = $('#theme-quick');
    if (themeBtn) {
      themeBtn.textContent = S.mode === 'dark' ? '☀️' : '🌙';
    }

    const bar = $('#subject-bar');
    if (!subs.length) {
      bar.innerHTML = '';
    } else {
      bar.innerHTML = `<div class="subject-bar-inner">
        <span class="subject-bar-label">Môn học:</span>
        ${subs.map(sub => {
          const isOn = normalizeSubjectKey(sub.name) === normalizeSubjectKey(S.activeSubject);
          return `<button class="sub-pill ${isOn ? 'on' : ''}" style="--pill-c:${sub.color}" data-switch-sub="${esc(sub.name)}">
            <span class="dot"></span>
            <span>${esc(sub.name)}</span>
            <span class="cnt">${sub.activeQ}</span>
          </button>`;
        }).join('')}
        <button class="sub-add-btn" data-act="go-import-new">+ Thêm đề / môn</button>
      </div>`;
    }
    tick();
  }

  function tick() {
    const c = $('#clock');
    if (!c) return;
    if (exam && !exam.done) {
      const left = Math.max(0, Math.round((exam.end - Date.now()) / 1000));
      c.textContent = `Còn ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      c.className = 'clock' + (left < 60 ? ' low' : '');
      if (!left) submitExam();
      return;
    }
    c.className = 'clock';
    const dt = S.activeSubject ? S.examDates[S.activeSubject] : '';
    if (!dt) { c.textContent = ''; return; }
    const mins = Math.floor((new Date(dt) - Date.now()) / 60000);
    if (mins <= 0) { c.textContent = 'Đã tới giờ thi'; return; }
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    c.textContent = `Thi ${S.activeSubject}: còn ${d ? d + 'd ' : ''}${h}h${String(m).padStart(2, '0')}`;
    if (mins < 360) c.className = 'clock low';
  }
  setInterval(tick, 1000);

  /* ---------- Shared Components ---------- */
  function optButton(it, origIdx, pos, cls, attr) {
    return `<button class="opt ${cls}" ${attr}><span class="k">${L[pos]}</span><span>${fmtChem(it.o[origIdx])}</span></button>`;
  }

  function subjectBannerHtml(extraRight = '') {
    if (!S.activeSubject) return '';
    return `<div class="subject-banner">
      <div class="subject-banner-title">
        <span class="subject-pill-lg">🧪 ${esc(S.activeSubject)}</span>
        <span class="lock-note">🔒 Tách biệt theo môn — không trộn câu hỏi từ môn khác</span>
      </div>
      ${extraRight}
    </div>`;
  }

  function emptyOnboardingHtml() {
    return `<div class="card empty">
      <div class="empty-icon">⚗️</div>
      <h2>Chào mừng đến ChemLab Studio</h2>
      <p class="hint" style="max-width:560px;margin:8px auto 16px">
        Kho đề hiện đang trống. Tạo câu lệnh chuẩn gửi Gemini, dán bộ đề vào và gắn <b>Tag môn</b> (VD: <i>Organic Chemistry</i>, <i>Inorganic Chemistry</i>, <i>Physical Chemistry</i>...). Mỗi môn được tách riêng hoàn toàn để học không bị trộn đề.
      </p>
      <div class="actions" style="justify-content:center">
        <button class="btn pri" data-act="go-import-new">Tạo câu lệnh & Nhập đề từ Gemini</button>
        <button class="btn" data-act="load-samples">Nạp 2 môn mẫu (6 câu) để dùng thử</button>
      </div>
    </div>`;
  }

  function reviewCard(it, ord, chosen, badgeHtml) {
    const loc = it.pcode ? `${it.pcode}: ${it.pname}` : it.pname;
    const explHtml = it.e
      ? `<div class="expl-box"><b>Giải thích:</b> ${fmtChem(it.e)}</div>`
      : '';
    return `<div class="card">
      <div class="meta">
        ${badgeHtml}
        <span class="tag sub">${esc(it.subject)}</span>
        <span class="tag">${esc(it.sname)}</span>
        <span class="tag">${esc(loc)}</span>
        <span class="tag">Câu ${it.id}</span>
      </div>
      <p class="stem">${fmtChem(it.q)}</p>
      <div class="opts">${ord.map((origIdx, pos) => {
        const cls = origIdx === it.a ? 'right' : origIdx === chosen ? 'wrong' : 'dim';
        return optButton(it, origIdx, pos, cls, 'disabled');
      }).join('')}</div>
      ${explHtml}
    </div>`;
  }

  /* ---------- Tab: Học ---------- */
  function vStudy() {
    ensureValidSelection();
    if (!sets.length) return emptyOnboardingHtml();

    const subSets = subjectSets(S.activeSubject);
    const st = findSet(S.studySet) || subSets[0];
    const sess = getSession();
    const map = itemMap();

    const modeBar = `<div class="seg" role="tablist" aria-label="Phạm vi học trong môn">
      <button data-smode="subject" class="${S.studyMode === 'subject' ? 'on' : ''}">Toàn môn ${esc(S.activeSubject)}</button>
      <button data-smode="set" class="${S.studyMode === 'set' ? 'on' : ''}">Từng bộ đề / chương</button>
      <button data-smode="part" class="${S.studyMode === 'part' ? 'on' : ''}">Từng mục nhỏ</button>
    </div>`;

    let filterBar = '';
    if (S.studyMode === 'set' || S.studyMode === 'part') {
      const setSelect = `<select id="sel-set" aria-label="Chọn bộ đề">${subSets.map(c =>
        `<option value="${esc(c.id)}" ${c.id === st.id ? 'selected' : ''}>${esc(c.name)} (${c.qs.length} câu)</option>`
      ).join('')}</select>`;

      const partSelect = S.studyMode === 'part'
        ? `<select id="sel-part" aria-label="Chọn mục nhỏ">${st.parts.map((p, idx) => {
            const cnt = st.qs.filter(q => q.part === idx).length;
            return `<option value="${idx}" ${idx === S.studyPart ? 'selected' : ''}>${esc(p.code ? `${p.code}: ${p.name}` : p.name)} (${cnt} câu)</option>`;
          }).join('')}</select>`
        : '';

      const updateBtn = `<button class="btn sm" data-update-set="${esc(st.id)}" style="flex:0 0 auto">+ Cập nhật đề này</button>`;
      filterBar = `<div class="filters">${setSelect}${partSelect}${updateBtn}</div>`;
    }

    const total = sess.order.length;
    const answeredKeys = sess.order.filter(k => sess.ans[k] && !sess.ans[k].skipped);
    const skippedKeys = sess.order.filter(k => sess.ans[k] && sess.ans[k].skipped);
    const doneCount = answeredKeys.length + skippedKeys.length;
    const okCount = answeredKeys.filter(k => sess.ans[k].right).length;
    const badCount = answeredKeys.length - okCount;
    const skipCount = skippedKeys.length;
    const pctOk = total ? (100 * okCount / total) : 0;
    const pctBad = total ? (100 * badCount / total) : 0;
    const pctSkip = total ? (100 * skipCount / total) : 0;

    if (!total) {
      return subjectBannerHtml() + modeBar + filterBar + `<div class="card empty">
        <p style="font-weight:700;color:var(--ink);margin-bottom:4px">Không còn câu hỏi nào trong phạm vi này</p>
        <p class="hint">Tất cả câu hỏi trong phạm vi này đều đang bị bỏ qua. Bạn có thể xem lại và khôi phục trong mục Thư viện.</p>
        <div class="actions" style="justify-content:center">
          <button class="btn pri" data-act="open-skipped">Xem câu đã bỏ qua</button>
        </div>
      </div>`;
    }

    const progressCard = `<div class="card card-accent" style="padding:14px 18px">
      <div class="prog-head">
        <span><b>${esc(currentScopeLabel())}</b>${sess.retryOnlyWrong ? ' <span class="tag sub">Ôn câu sai</span>' : ''}</span>
        <div class="prog-stats">
          <span class="stat-mute">${doneCount}/${total} câu</span>
          <span class="stat-ok">Đúng ${okCount}</span>
          <span class="stat-bad">Sai ${badCount}</span>
          ${skipCount ? `<span class="stat-warn">Bỏ qua ${skipCount}</span>` : ''}
        </div>
      </div>
      <div class="bar"><div class="b-ok" style="width:${pctOk}%"></div><div class="b-bad" style="width:${pctBad}%"></div><div class="b-skip" style="width:${pctSkip}%"></div></div>
    </div>`;

    // Màn hình tổng kết phiên học
    if (sess.idx >= total) {
      const acc = answeredKeys.length ? Math.round(100 * okCount / answeredKeys.length) : 0;
      const wrongEntries = sess.order
        .filter(k => sess.ans[k] && !sess.ans[k].skipped && !sess.ans[k].right)
        .map(k => ({ key: k, item: map.get(k), pick: sess.ans[k].pick, ord: sess.ans[k].ord }))
        .filter(e => e.item);
      const skippedEntries = sess.order
        .filter(k => sess.ans[k] && sess.ans[k].skipped)
        .map(k => ({ key: k, item: map.get(k), reason: sess.ans[k].reason, note: sess.ans[k].note || '' }))
        .filter(e => e.item);

      const groups = new Map();
      for (const k of sess.order) {
        if (sess.ans[k]?.skipped) continue;
        const it = map.get(k);
        if (!it) continue;
        const gKey = S.studyMode === 'subject' ? it.sname : (it.pcode ? `${it.pcode}: ${it.pname}` : it.pname);
        const g = groups.get(gKey) || { ok: 0, total: 0 };
        g.total++;
        if (sess.ans[k]?.right) g.ok++;
        groups.set(gKey, g);
      }

      const breakdownHtml = groups.size > 1
        ? `<h3>Đánh giá chi tiết</h3><div class="breakdown">${[...groups.entries()].map(([name, g]) => {
            const pOk = 100 * g.ok / g.total;
            const pBad = 100 * (g.total - g.ok) / g.total;
            return `<div class="b-row">
              <div class="b-row-top"><span>${esc(name)}</span><span class="hint">${g.ok}/${g.total} đúng</span></div>
              <div class="bar"><div class="b-ok" style="width:${pOk}%"></div><div class="b-bad" style="width:${pBad}%"></div></div>
            </div>`;
          }).join('')}</div>`
        : '';

      const geminiText = buildMistakeGeminiPrompt(wrongEntries, S.activeSubject);
      const geminiBox = wrongEntries.length
        ? `<div class="card">
            <h3 style="margin-top:0">Tổng hợp lỗi sai gửi Gemini giải thích (${esc(S.activeSubject)})</h3>
            <p class="hint">Copy đoạn dưới đây dán vào Gemini để xem giải thích cơ chế, công thức và mẹo ghi nhớ.</p>
            <textarea id="session-gemini" readonly rows="8">${esc(geminiText)}</textarea>
            <div class="actions">
              <button class="btn pri" data-act="copy-session-err">Copy gửi Gemini</button>
              <a class="btn" href="https://gemini.google.com/app" target="_blank" rel="noopener">Mở Gemini</a>
            </div>
          </div>`
        : '';

      const skipFeedbackText = buildSkippedFeedbackPrompt(skippedEntries, S.activeSubject);
      const skipBox = skippedEntries.length
        ? `<div class="card">
            <h3 style="margin-top:0">Phản hồi ${skippedEntries.length} câu đã bỏ qua gửi Gemini</h3>
            <p class="hint">Các câu này đã được ẩn khỏi phiên học/thi thử. Copy gửi Gemini để tạo câu thay thế sát đề hơn.</p>
            <textarea id="session-skip-gemini" readonly rows="7">${esc(skipFeedbackText)}</textarea>
            <div class="actions">
              <button class="btn pri" data-act="copy-session-skip">Copy feedback gửi Gemini</button>
              <a class="btn" href="https://gemini.google.com/app" target="_blank" rel="noopener">Mở Gemini</a>
            </div>
            ${skippedEntries.map(e => `<div class="row">
              <span><b>Câu ${e.item.id}:</b> ${fmtChem(e.item.q)}<br><span class="tag warn">${esc(e.reason)}</span>${e.note ? ` <span class="hint">${esc(e.note)}</span>` : ''}</span>
              ${S.skipped[e.key] ? `<button class="btn sm" data-unskip="${esc(e.key)}">Khôi phục</button>` : '<span class="tag ok">Đã khôi phục</span>'}
            </div>`).join('')}
          </div>`
        : '';

      const wrongCards = wrongEntries.length
        ? `<h3>Các câu làm sai (${wrongEntries.length})</h3>` +
          wrongEntries.map(e => reviewCard(e.item, e.ord || [0, 1, 2, 3], e.pick, '<span class="tag bad">Sai</span>')).join('')
        : '';

      return subjectBannerHtml() + modeBar + filterBar + `<div class="card">
        <h2>Hoàn thành phiên ôn tập</h2>
        <p class="hint">${esc(currentScopeLabel())}</p>
        <div class="tiles">
          <div class="tile ok"><b>${okCount}/${answeredKeys.length}</b><span class="hint">Câu đúng</span></div>
          <div class="tile bad"><b>${badCount}</b><span class="hint">Câu sai</span></div>
          ${skipCount ? `<div class="tile warn"><b>${skipCount}</b><span class="hint">Đã bỏ qua</span></div>` : ''}
          <div class="tile"><b>${acc}%</b><span class="hint">Chính xác</span></div>
        </div>
        ${breakdownHtml}
        <div class="actions">
          ${wrongEntries.length ? `<button class="btn sub-pri" data-act="retry-wrong">Làm lại ${wrongEntries.length} câu sai</button>` : ''}
          <button class="btn ${wrongEntries.length ? '' : 'sub-pri'}" data-act="restart-study">Làm lại toàn bộ</button>
        </div>
      </div>` + geminiBox + skipBox + wrongCards;
    }

    // Câu hiện tại
    const qKey = sess.order[sess.idx];
    const it = map.get(qKey);
    if (!it) {
      restartStudy(false);
      return '';
    }
    const done = sess.ans[qKey];
    const ord = done && done.ord ? done.ord : sess.curOrd;
    const loc = it.pcode ? `${it.pcode}: ${it.pname}` : it.pname;

    const optsHtml = ord.map((origIdx, pos) => {
      let cls = '';
      if (done && !done.skipped) {
        cls = origIdx === it.a ? 'right' : origIdx === done.pick ? 'wrong' : 'dim';
      }
      return optButton(it, origIdx, pos, cls, done ? 'disabled' : `data-opt="${pos}"`);
    }).join('');

    const curReason = skipReason || SKIP_REASONS[0];
    const skipPanel = skipOpen
      ? `<div class="skip-box">
          <div style="font-weight:700;font-size:14px">Bỏ qua câu này & ghi nhận phản hồi</div>
          <div class="hint">Câu này sẽ không tính điểm và tự ẩn khỏi các lần học/thi thử sau (khôi phục được trong Thư viện).</div>
          <div class="chip-list">${SKIP_REASONS.map(r =>
            `<button class="chip warn ${curReason === r ? 'on' : ''}" data-sreason="${esc(r)}">${esc(r)}</button>`
          ).join('')}</div>
          <input type="text" id="skip-note" value="${esc(skipNote)}" placeholder="Ghi chú thêm (VD: sai hệ số cân bằng, ngoài ĐCMH...)" aria-label="Ghi chú phản hồi">
          <div class="actions" style="margin-top:10px">
            <button class="btn pri sm" data-act="confirm-skip">Xác nhận bỏ qua</button>
            <button class="btn sm" data-act="toggle-skip">Huỷ</button>
          </div>
        </div>`
      : '';

    const explHtml = done && !done.skipped && S.showExpl && it.e
      ? `<div class="expl-box"><b>Giải thích:</b> ${fmtChem(it.e)}</div>`
      : '';

    const fbHtml = done
      ? `<div class="fb ${done.right ? 'ok' : 'bad'}">
          <span>${done.right ? '✓ Chính xác!' : `✗ Chưa đúng — Đáp án đúng là ${L[ord.indexOf(it.a)]}`}</span>
          <span style="display:flex;gap:6px;align-items:center">
            <button class="btn sm" data-act="toggle-skip">Báo câu lỗi</button>
            <button class="btn sub-pri sm" data-act="next">${sess.idx + 1 >= total ? 'Xem kết quả' : 'Câu tiếp theo →'}</button>
          </span>
        </div>${explHtml}`
      : `<div class="actions">
          <span class="hint">Phím 1–4 hoặc A–D để chọn · Enter để qua câu</span>
          <span class="sp"></span>
          <button class="btn sm" data-act="toggle-skip">Bỏ qua / Báo câu</button>
          <button class="btn sm" data-act="restart-study">Làm lại từ đầu</button>
        </div>`;

    return subjectBannerHtml() + modeBar + filterBar + progressCard + `<div class="card">
      <div class="meta">
        <span class="tag sub">Câu ${sess.idx + 1}/${total}</span>
        <span class="tag">${esc(it.sname)}</span>
        <span class="tag">${esc(loc)}</span>
        ${it.tags.map(t => `<span class="tag acc">#${esc(t)}</span>`).join('')}
      </div>
      <p class="stem">${fmtChem(it.q)}</p>
      <div class="opts">${optsHtml}</div>
      ${fbHtml}
      ${skipPanel}
    </div>`;
  }

  /* ---------- Tab: Thi thử (Strictly Single Subject) ---------- */
  function startExam(n, mins) {
    ensureValidSelection();
    const subItems = subjectItems(S.activeSubject).filter(it => !S.skipped[it.key]);
    const pool = examScope === 'subject' ? subItems : subItems.filter(it => it.sid === examScope);
    if (!pool.length) return;
    const picked = mix(pool).slice(0, Math.min(n, pool.length));
    const scopeName = examScope === 'subject'
      ? `Toàn môn ${S.activeSubject}`
      : (findSet(examScope)?.name || S.activeSubject);
    exam = {
      subject: S.activeSubject,
      scopeName,
      items: picked.map(it => ({ it, ord: optOrder(), pick: null })),
      end: Date.now() + mins * 60000,
      done: false,
      ok: 0
    };
    render();
    scrollTo(0, 0);
  }

  function submitExam() {
    if (!exam || exam.done) return;
    exam.done = true;
    exam.ok = exam.items.filter(x => x.pick === x.it.a).length;
    for (const x of exam.items) {
      if (x.pick !== x.it.a) recordMistake(x.it.key, x.pick);
    }
    S.hist.push({
      at: new Date().toLocaleString('vi-VN'),
      subject: exam.subject,
      scope: exam.scopeName,
      ok: exam.ok,
      n: exam.items.length
    });
    save();
    render();
    scrollTo(0, 0);
  }

  function vExam() {
    ensureValidSelection();
    if (!sets.length) return emptyOnboardingHtml();

    if (!exam) {
      const subSets = subjectSets(S.activeSubject);
      if (examScope !== 'subject' && !subSets.some(s => s.id === examScope)) examScope = 'subject';

      const activeSubItems = subjectItems(S.activeSubject).filter(it => !S.skipped[it.key]);
      const pool = examScope === 'subject' ? activeSubItems : activeSubItems.filter(it => it.sid === examScope);
      const counts = [...new Set([10, 20, 30, 40, pool.length].filter(n => n > 0 && n <= pool.length))].sort((a, b) => a - b);

      const subHist = S.hist.filter(h => normalizeSubjectKey(h.subject) === normalizeSubjectKey(S.activeSubject));
      const histHtml = subHist.length
        ? `<div class="card"><h3 style="margin-top:0">Lịch sử thi thử · ${esc(S.activeSubject)}</h3>${subHist.slice(-8).reverse().map(h =>
            `<div class="row"><span><b>${esc(h.scope)}</b> · <span class="hint">${esc(h.at)}</span></span><b>${h.ok}/${h.n} (${(10 * h.ok / h.n).toFixed(1)}đ)</b></div>`
          ).join('')}</div>`
        : '';

      return subjectBannerHtml() + `<div class="card">
        <h2>Thi thử · ${esc(S.activeSubject)}</h2>
        <p class="hint">Đề thi chỉ bốc ngẫu nhiên câu hỏi thuộc môn <b>${esc(S.activeSubject)}</b> (tuyệt đối không trộn môn khác), tự loại câu đã bỏ qua và lưu câu sai vào tab Lỗi sai.</p>
        <div class="filters" style="margin-top:12px">
          <select id="exam-scope" aria-label="Phạm vi thi thử">
            <option value="subject" ${examScope === 'subject' ? 'selected' : ''}>Toàn bộ môn ${esc(S.activeSubject)} (${activeSubItems.length} câu)</option>
            ${subSets.map(c => {
              const cnt = activeSubItems.filter(it => it.sid === c.id).length;
              return `<option value="${esc(c.id)}" ${examScope === c.id ? 'selected' : ''}>${esc(c.name)} (${cnt} câu)</option>`;
            }).join('')}
          </select>
        </div>
        <div class="actions">
          ${counts.length
            ? counts.map(n => {
                const mins = Math.max(5, Math.ceil(n * 1));
                return `<button class="btn sub-pri" data-exam="${n},${mins}">${n} câu (${mins} phút)</button>`;
              }).join('')
            : '<span class="hint">Không có câu hỏi khả dụng trong phạm vi này.</span>'}
        </div>
      </div>` + histHtml;
    }

    if (exam.done) {
      const total = exam.items.length;
      const score = (10 * exam.ok / total).toFixed(1);
      const wrongEntries = exam.items
        .filter(x => x.pick !== x.it.a)
        .map(x => ({ item: x.it, pick: x.pick, ord: x.ord }));
      const geminiText = buildMistakeGeminiPrompt(wrongEntries, exam.subject);

      return `<div class="card card-accent">
        <h2>Kết quả: ${score} điểm</h2>
        <p class="hint">${esc(exam.subject)} · ${esc(exam.scopeName)}</p>
        <div class="tiles">
          <div class="tile ok"><b>${exam.ok}/${total}</b><span class="hint">Câu đúng</span></div>
          <div class="tile bad"><b>${total - exam.ok}</b><span class="hint">Câu sai</span></div>
          <div class="tile"><b>${Math.round(100 * exam.ok / total)}%</b><span class="hint">Tỉ lệ đúng</span></div>
        </div>
        <div class="actions">
          <button class="btn sub-pri" data-act="newexam">Thi lại</button>
        </div>
      </div>` +
      (wrongEntries.length ? `<div class="card">
        <h3 style="margin-top:0">Tổng hợp lỗi sai gửi Gemini</h3>
        <p class="hint">Copy đoạn dưới dán vào Gemini để được giải thích chi tiết từng câu sai môn ${esc(exam.subject)}.</p>
        <textarea id="exam-gemini" readonly rows="7">${esc(geminiText)}</textarea>
        <div class="actions">
          <button class="btn pri" data-act="copy-exam-err">Copy gửi Gemini</button>
          <a class="btn" href="https://gemini.google.com/app" target="_blank" rel="noopener">Mở Gemini</a>
        </div>
      </div>` : '') +
      exam.items.map(x => reviewCard(
        x.it, x.ord, x.pick,
        x.pick === x.it.a
          ? '<span class="tag ok">Đúng</span>'
          : `<span class="tag bad">${x.pick == null ? 'Bỏ trống' : 'Sai'}</span>`
      )).join('');
    }

    const pickedCount = exam.items.filter(x => x.pick != null).length;
    const navDots = `<div class="card" style="padding:14px 16px">
      <div class="prog-head" style="margin-bottom:4px">
        <span><b>${esc(exam.subject)}</b> · ${esc(exam.scopeName)}</span>
        <span class="hint">Đã chọn ${pickedCount}/${exam.items.length} câu</span>
      </div>
      <div class="exam-nav">${exam.items.map((x, n) =>
        `<button class="exam-dot ${x.pick != null ? 'done' : ''}" data-jump-q="${n}">${n + 1}</button>`
      ).join('')}</div>
    </div>`;

    return navDots + exam.items.map((x, n) => `<div class="card" id="exq-${n}">
      <div class="meta">
        <span class="tag sub">Câu ${n + 1}/${exam.items.length}</span>
        <span class="tag">${esc(x.it.sname)}</span>
      </div>
      <p class="stem">${fmtChem(x.it.q)}</p>
      <div class="opts">${x.ord.map((origIdx, pos) =>
        optButton(x.it, origIdx, pos, x.pick === origIdx ? 'picked' : '', `data-ex="${n},${origIdx}"`)
      ).join('')}</div>
    </div>`).join('') + `<div class="actions">
      <button class="btn sub-pri" data-act="submit">Nộp bài (${pickedCount}/${exam.items.length})</button>
      <button class="btn" data-act="newexam">Huỷ bài thi</button>
    </div>`;
  }

  /* ---------- Tab: Lỗi sai ---------- */
  function vErrors() {
    ensureValidSelection();
    if (!sets.length) return emptyOnboardingHtml();

    const subSets = subjectSets(S.activeSubject);
    if (errFilter !== 'subject' && !subSets.some(s => s.id === errFilter)) errFilter = 'subject';

    const list = activeMistakes(S.activeSubject, errFilter);
    const geminiText = buildMistakeGeminiPrompt(list, S.activeSubject);

    const filterHtml = subSets.length > 1
      ? `<div class="filters">
          <select id="err-scope" aria-label="Lọc lỗi sai theo bộ đề">
            <option value="subject" ${errFilter === 'subject' ? 'selected' : ''}>Toàn môn ${esc(S.activeSubject)} (${activeMistakes(S.activeSubject, 'subject').length} câu sai)</option>
            ${subSets.map(c => `<option value="${esc(c.id)}" ${errFilter === c.id ? 'selected' : ''}>${esc(c.name)} (${activeMistakes(S.activeSubject, c.id).length})</option>`).join('')}
          </select>
        </div>`
      : '';

    if (!list.length) {
      return subjectBannerHtml() + filterHtml + `<div class="card empty">
        <p style="font-weight:700;color:var(--ink);margin-bottom:4px">Chưa có câu làm sai ở môn ${esc(S.activeSubject)}</p>
        <p class="hint">Khi làm sai trong phần Học hoặc Thi thử môn này, các câu sai sẽ tự động gom vào đây để ôn lại hoặc copy gửi Gemini giải thích.</p>
      </div>`;
    }

    return subjectBannerHtml() + filterHtml + `<div class="card">
      <h2 style="margin-bottom:8px">Tổng hợp ${list.length} câu sai · ${esc(S.activeSubject)}</h2>
      <p class="hint">Copy dán vào Gemini để xem giải thích chi tiết cơ chế/công thức, hoặc bấm "Ôn lại ngay" để làm lại chỉ những câu sai này.</p>
      <textarea id="gemini-box" readonly rows="9">${esc(geminiText)}</textarea>
      <div class="actions">
        <button class="btn sub-pri" data-act="practice-mistakes">Ôn lại ${list.length} câu sai này</button>
        <button class="btn pri" data-act="copy-all-err">Copy gửi Gemini</button>
        <a class="btn" href="https://gemini.google.com/app" target="_blank" rel="noopener">Mở Gemini</a>
        <span class="sp"></span>
        <button class="btn danger" data-act="clear-err">Xoá danh sách lỗi sai</button>
      </div>
    </div>` + list.map(e => {
      const badge = `<span class="tag bad">Sai ${e.count} lần</span>`;
      const loc = e.item.pcode ? `${e.item.pcode}: ${e.item.pname}` : e.item.pname;
      const explHtml = e.item.e ? `<div class="expl-box"><b>Giải thích:</b> ${fmtChem(e.item.e)}</div>` : '';
      return `<div class="card">
        <div class="meta">
          ${badge}
          <span class="tag">${esc(e.item.sname)}</span>
          <span class="tag">${esc(loc)}</span>
          <span class="tag">Câu ${e.item.id}</span>
          <span class="sp"></span>
          <button class="btn sm" data-rm-err="${esc(e.key)}">Đã hiểu ✓</button>
        </div>
        <p class="stem">${fmtChem(e.item.q)}</p>
        <div class="opts">${[0, 1, 2, 3].map((origIdx, pos) => {
          const cls = origIdx === e.item.a ? 'right' : origIdx === e.pick ? 'wrong' : 'dim';
          return optButton(e.item, origIdx, pos, cls, 'disabled');
        }).join('')}</div>
        ${explHtml}
      </div>`;
    }).join('');
  }

  /* ---------- Tab: Thư viện ---------- */
  function renderLibItems() {
    const f = libQuery.trim().toLowerCase();
    const items = subjectItems(S.activeSubject).filter(it => {
      if (libScope !== 'subject' && it.sid !== libScope) return false;
      if (libOnlySkipped && !S.skipped[it.key]) return false;
      if (!f) return true;
      const sk = S.skipped[it.key];
      const extra = sk ? ` ${sk.reason} ${sk.note || ''}` : '';
      return (it.q + ' ' + it.o.join(' ') + ' ' + it.pname + ' ' + it.sname + ' ' + it.e + extra).toLowerCase().includes(f);
    });
    if (!items.length) return '<p class="hint">Không tìm thấy câu hỏi phù hợp trong môn này.</p>';
    return items.map(it => {
      const sk = S.skipped[it.key];
      const skipMeta = sk
        ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;align-items:center">
            <span class="tag warn">Đã bỏ qua: ${esc(sk.reason)}</span>
            ${sk.note ? `<span class="hint">${esc(sk.note)}</span>` : ''}
            <button class="btn sm" data-unskip="${esc(it.key)}">Khôi phục</button>
          </div>`
        : '';
      const ansHtml = libShowAns
        ? `<div class="lib-ans">${L[it.a]}. ${fmtChem(it.o[it.a])}</div>${it.e ? `<div class="lib-expl">${fmtChem(it.e)}</div>` : ''}`
        : `<div class="hint" style="margin-top:4px">(Đang ẩn đáp án để tự nhớ)</div>`;
      return `<div class="lib-item">
        <div class="hint" style="margin-bottom:3px">${esc(it.sname)} · ${esc(it.pcode ? `${it.pcode}: ${it.pname}` : it.pname)}</div>
        <div><b>Câu ${it.id}.</b> ${fmtChem(it.q)}</div>
        ${ansHtml}
        ${skipMeta}
      </div>`;
    }).join('');
  }

  function vLib() {
    ensureValidSelection();
    if (!sets.length) return emptyOnboardingHtml();

    const subSets = subjectSets(S.activeSubject);
    if (libScope !== 'subject' && !subSets.some(s => s.id === libScope)) libScope = 'subject';

    const totalInSub = subjectItems(S.activeSubject).length;
    const skippedAll = activeSkipped(S.activeSubject, 'subject');
    const skippedScoped = activeSkipped(S.activeSubject, libScope);
    if (!skippedAll.length && libOnlySkipped) libOnlySkipped = false;

    const modeSeg = skippedAll.length
      ? `<div class="seg" role="tablist" aria-label="Lọc thư viện">
          <button data-libskip="0" class="${!libOnlySkipped ? 'on' : ''}">Tất cả (${totalInSub})</button>
          <button data-libskip="1" class="${libOnlySkipped ? 'on' : ''}">Đã bỏ qua (${skippedAll.length})</button>
        </div>`
      : '';

    const skipFeedbackCard = libOnlySkipped && skippedScoped.length
      ? `<div class="card">
          <h3 style="margin-top:0">Phản hồi ${skippedScoped.length} câu bỏ qua gửi Gemini (${esc(S.activeSubject)})</h3>
          <p class="hint">Copy đoạn dưới dán vào Gemini để tạo câu hỏi thay thế sát đề hơn.</p>
          <textarea id="lib-skip-gemini" readonly rows="7">${esc(buildSkippedFeedbackPrompt(skippedScoped, S.activeSubject))}</textarea>
          <div class="actions">
            <button class="btn pri" data-act="copy-lib-skip">Copy feedback gửi Gemini</button>
            <a class="btn" href="https://gemini.google.com/app" target="_blank" rel="noopener">Mở Gemini</a>
            <span class="sp"></span>
            <button class="btn danger" data-act="clear-skip">Khôi phục tất cả</button>
          </div>
        </div>`
      : '';

    return subjectBannerHtml(`<button class="btn sm" data-act="toggle-lib-ans">${libShowAns ? 'Ẩn đáp án' : 'Hiện đáp án'}</button>`) +
      modeSeg + skipFeedbackCard + `<div class="card">
      <h2>${libOnlySkipped ? 'Câu hỏi đã bỏ qua' : `Thư viện · ${esc(S.activeSubject)}`}</h2>
      <div class="filters" style="margin-top:10px">
        ${subSets.length > 1 ? `<select id="lib-scope" aria-label="Lọc theo bộ đề">
          <option value="subject" ${libScope === 'subject' ? 'selected' : ''}>Tất cả bộ đề trong môn (${totalInSub})</option>
          ${subSets.map(c => `<option value="${esc(c.id)}" ${libScope === c.id ? 'selected' : ''}>${esc(c.name)} (${c.qs.length})</option>`).join('')}
        </select>` : ''}
        <input type="search" id="find" value="${esc(libQuery)}" placeholder="Tìm công thức, phản ứng, từ khoá..." aria-label="Tìm câu hỏi" style="flex:2;min-width:200px">
      </div>
      <div id="lib-list">${renderLibItems()}</div>
    </div>`;
  }

  /* ---------- Tab: Nhập & Cập nhật đề ---------- */
  function renderParsePreview(raw) {
    if (!raw || !raw.trim()) return '';
    const r = parseImport(raw);
    if (!r.qs.length) {
      return `<div class="parse-preview"><span class="tag bad">Chưa nhận diện được câu hỏi nào</span></div>`;
    }
    const metaBadges = [
      r.strippedCode ? `<span class="tag acc">✨ Đã tự lọc phần mã Python / Code output</span>` : '',
      r.meta.subject ? `<span class="tag acc">Tự nhận môn: ${esc(r.meta.subject)}</span>` : '',
      r.meta.name ? `<span class="tag">Tự nhận đề: ${esc(r.meta.name)}</span>` : ''
    ].join('');
    if (r.bad.length) {
      return `<div class="parse-preview">
        <span class="tag warn">Nhận diện ${r.qs.length} câu · còn ${r.bad.length} lỗi cần sửa</span>
        ${metaBadges}
      </div>`;
    }
    return `<div class="parse-preview">
      <span class="tag ok">✓ Hợp lệ: ${r.qs.length} câu · ${r.parts.length} phần — sẵn sàng lưu!</span>
      ${metaBadges}
    </div>`;
  }

  function renderManagedSetsBySubject() {
    if (!sets.length) return '';
    const subs = getSubjects();
    const unsynced = hasUnsyncedGitChanges();

    return `<div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px">
        <h3 style="margin:0">Kho đề theo từng môn (${subs.length} môn · ${sets.length} bộ đề · ${allItems().length} câu)</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn sm ${unsynced ? 'pri' : ''}" data-act="export-git-js">${unsynced ? '⬇ Tải bank.js cập nhật Git ●' : '⬇ Tải bank.js (Git)'}</button>
          <button class="btn sm" data-act="export-json">Xuất JSON</button>
          <label class="btn sm" style="margin:0;cursor:pointer">Nhập JSON<input type="file" id="json-file-input" accept=".json,application/json" style="display:none"></label>
        </div>
      </div>
      <p class="hint">Sau khi thêm/cập nhật đề, bạn có thể bấm <b>Tải bank.js</b> ghi đè vào <code>data/bank.js</code> rồi <code>git push</code> để cập nhật trực tiếp lên web GitHub Pages cho mọi thiết bị.</p>
      ${subs.map(sub => {
        const list = subjectSets(sub.name);
        return `<div class="group-box">
          <div class="group-head">
            <span class="group-title">
              <span class="group-dot" style="background:${sub.color}"></span>
              ${esc(sub.name)}
              <span class="hint" style="font-weight:500">(${list.length} bộ · ${sub.totalQ} câu)</span>
            </span>
            <button class="btn sm" data-study-sub="${esc(sub.name)}">Ôn môn này</button>
          </div>
          ${list.map(x => {
            const isEditing = editSetId === x.id;
            return `<div class="row">
              <span>
                <b>${esc(x.name)}</b>
                <span class="hint">(${x.qs.length} câu · ${x.parts.length} phần)</span>
                ${x.tags.map(t => `<span class="tag acc">#${esc(t)}</span>`).join(' ')}
              </span>
              <span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <button class="btn sm" data-study-set="${esc(x.id)}">Học</button>
                <button class="btn sm" data-update-set="${esc(x.id)}">Cập nhật đề</button>
                <button class="btn sm" data-edit-set="${esc(x.id)}">${isEditing ? 'Đóng' : 'Đổi môn/tên'}</button>
                <button class="btn sm danger" data-del="${esc(x.id)}">Xoá</button>
              </span>
              ${isEditing ? `<div class="edit-inline">
                <div class="form-grid" style="margin:0 0 8px">
                  <div class="field">
                    <label>Tag môn học</label>
                    <input type="text" id="ed-sub-${esc(x.id)}" value="${esc(x.subject)}" placeholder="VD: Organic Chemistry">
                  </div>
                  <div class="field">
                    <label>Tên bộ đề</label>
                    <input type="text" id="ed-name-${esc(x.id)}" value="${esc(x.name)}">
                  </div>
                  <div class="field">
                    <label>Tag phụ (phân cách dấu phẩy)</label>
                    <input type="text" id="ed-tags-${esc(x.id)}" value="${esc(x.tags.join(', '))}" placeholder="VD: Midterm, Chương 2">
                  </div>
                </div>
                <div class="actions" style="margin-top:6px">
                  <button class="btn pri sm" data-save-edit="${esc(x.id)}">Lưu thay đổi</button>
                  <button class="btn sm" data-edit-set="${esc(x.id)}">Huỷ</button>
                </div>
              </div>` : ''}
            </div>`;
          }).join('')}
        </div>`;
      }).join('')}
    </div>`;
  }

  function vImport() {
    const existingSubs = getSubjects().map(x => x.name);
    const chipSubs = [...new Set([...existingSubs, ...SUGGESTED_SUBJECTS])];

    if (importMode === 'update' && !sets.length) importMode = 'new';
    if (importMode === 'update' && !findSet(updateTargetId)) {
      updateTargetId = sets[0]?.id || '';
    }

    const promptText = buildImportPrompt();

    const step1Card = `<div class="card">
      <h2>1. Tạo câu lệnh cho Gemini</h2>
      <p class="hint">Điền nhanh môn học & chủ đề để tạo câu lệnh chuẩn (tự động ép Gemini dùng ký hiệu hoá học đẹp và bám đúng 1 môn, không trộn lẫn).</p>
      <div class="form-grid">
        <div class="field">
          <label for="p-subject">Môn học (Tag môn — tự gõ tuỳ ý)</label>
          <input type="text" id="p-subject" value="${esc(promptCfg.subject)}" placeholder="VD: Organic Chemistry, Inorganic Chemistry...">
        </div>
        <div class="field">
          <label for="p-topic">Chủ đề / Chương</label>
          <input type="text" id="p-topic" value="${esc(promptCfg.topic)}" placeholder="VD: Chương 2 - Alkene & Phản ứng cộng">
        </div>
        <div class="field">
          <label for="p-count">Số lượng câu</label>
          <input type="number" id="p-count" min="5" max="100" value="${esc(promptCfg.count)}">
        </div>
        <div class="field">
          <label for="p-lang">Ngôn ngữ bộ đề</label>
          <select id="p-lang">
            <option value="vi" ${promptCfg.lang === 'vi' ? 'selected' : ''}>Tiếng Việt (kèm thuật ngữ IUPAC)</option>
            <option value="en" ${promptCfg.lang === 'en' ? 'selected' : ''}>English (100% tiếng Anh)</option>
            <option value="bi" ${promptCfg.lang === 'bi' ? 'selected' : ''}>Song ngữ Anh - Việt</option>
          </select>
        </div>
        <div class="field">
          <label for="p-level">Mức độ câu hỏi</label>
          <select id="p-level">
            <option value="exam" ${promptCfg.level === 'exam' ? 'selected' : ''}>Tổng hợp ôn thi (đủ mức độ)</option>
            <option value="basic" ${promptCfg.level === 'basic' ? 'selected' : ''}>Cơ bản & Lý thuyết cốt lõi</option>
            <option value="apply" ${promptCfg.level === 'apply' ? 'selected' : ''}>Vận dụng, Cơ chế & Tính toán</option>
          </select>
        </div>
      </div>
      <div class="chip-list" aria-label="Chọn nhanh tag môn cho câu lệnh">
        ${chipSubs.map(name => `<button class="chip ${normalizeSubjectKey(promptCfg.subject) === normalizeSubjectKey(name) ? 'on' : ''}" data-pick-psub="${esc(name)}">${esc(name)}</button>`).join('')}
      </div>
      <div class="check-row">
        <label class="check-label"><input type="checkbox" id="p-strict" ${promptCfg.strictSource ? 'checked' : ''}> Bám sát file PDF / Slide / NotebookLM đính kèm (tránh bịa kiến thức)</label>
        <label class="check-label"><input type="checkbox" id="p-expl" ${promptCfg.includeExpl ? 'checked' : ''}> Kèm giải thích ngắn gọn (1–2 câu)</label>
      </div>
      <textarea id="prompt-out" readonly rows="11">${esc(promptText)}</textarea>
      <div class="actions">
        <button class="btn pri" data-act="copy-prompt">Copy câu lệnh</button>
        <a class="btn" href="https://gemini.google.com/app" target="_blank" rel="noopener">Mở Gemini</a>
      </div>
    </div>`;

    const modeSeg = `<div class="seg" role="tablist" aria-label="Chế độ nhập đề">
      <button data-impmode="new" class="${importMode === 'new' ? 'on' : ''}">Tạo bộ đề mới</button>
      ${sets.length ? `<button data-impmode="update" class="${importMode === 'update' ? 'on' : ''}">Cập nhật bộ đề có sẵn</button>` : ''}
    </div>`;

    const targetSelectHtml = importMode === 'update'
      ? `<div class="form-grid">
          <div class="field">
            <label for="upd-target">Chọn bộ đề cần cập nhật</label>
            <select id="upd-target">
              ${getSubjects().map(sub => `<optgroup label="${esc(sub.name)}">
                ${subjectSets(sub.name).map(st =>
                  `<option value="${esc(st.id)}" ${st.id === updateTargetId ? 'selected' : ''}>${esc(st.name)} (${st.qs.length} câu)</option>`
                ).join('')}
              </optgroup>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="upd-strat">Cách cập nhật</label>
            <select id="upd-strat">
              <option value="append" ${updateStrategy === 'append' ? 'selected' : ''}>Ghép thêm câu mới (tự lọc trùng lặp)</option>
              <option value="replace" ${updateStrategy === 'replace' ? 'selected' : ''}>Thay thế toàn bộ câu hỏi của bộ đề này</option>
            </select>
          </div>
        </div>`
      : `<div class="form-grid">
          <div class="field">
            <label for="sub-input">Tag môn học * (tự gõ bất kỳ môn nào)</label>
            <input type="text" id="sub-input" value="${esc(draftImport.subject)}" placeholder="VD: Organic Chemistry, Inorganic Chemistry...">
          </div>
          <div class="field">
            <label for="sname">Tên bộ đề / Chương</label>
            <input type="text" id="sname" value="${esc(draftImport.name)}" placeholder="VD: Chương 2: Alkene & Phản ứng cộng">
          </div>
          <div class="field">
            <label for="stags">Tag phụ (không bắt buộc)</label>
            <input type="text" id="stags" value="${esc(draftImport.tags)}" placeholder="VD: Midterm, Final, ĐCMH">
          </div>
        </div>
        <div class="chip-list" aria-label="Chọn nhanh tag môn">
          ${chipSubs.map(name => `<button class="chip ${normalizeSubjectKey(draftImport.subject) === normalizeSubjectKey(name) ? 'on' : ''}" data-pick-sub="${esc(name)}">${esc(name)}</button>`).join('')}
        </div>`;

    const step2Card = `<div class="card">
      <h2>2. Dán đề từ Gemini & Cập nhật kho đề</h2>
      <p class="hint">Hỗ trợ cả định dạng Tiếng Việt (<code>Câu 1:</code> / <code>Đáp án:</code>), Tiếng Anh (<code>Question 1:</code> / <code>Answer:</code>), và JSON. Tự động lọc ký tự thừa và công thức hoá học.</p>
      ${modeSeg}
      ${targetSelectHtml}
      <textarea id="raw" rows="11" placeholder="Dán toàn bộ kết quả từ Gemini vào đây...">${esc(draftImport.raw)}</textarea>
      <div id="parse-preview">${renderParsePreview(draftImport.raw)}</div>
      <div class="actions">
        <button class="btn pri" data-act="import">${importMode === 'update' ? (updateStrategy === 'append' ? 'Cập nhật & Ghép thêm câu' : 'Cập nhật & Thay thế đề') : 'Lưu bộ đề mới'}</button>
        ${draftImport.raw ? '<button class="btn sm" data-act="clear-raw">Xoá ô dán</button>' : ''}
      </div>
      <div id="msg" style="margin-top:10px"></div>
    </div>`;

    return step1Card + step2Card + renderManagedSetsBySubject();
  }

  /* ---------- Tab: Cài đặt ---------- */
  function vSet() {
    ensureValidSelection();
    const subs = getSubjects();
    const curExamDate = S.activeSubject ? (S.examDates[S.activeSubject] || '') : '';

    return `<div class="card">
      <h2>Cài đặt</h2>
      ${S.activeSubject ? `<div class="row">
        <label for="when">Ngày giờ thi môn <b>${esc(S.activeSubject)}</b> (đếm ngược riêng theo môn)</label>
        <input type="datetime-local" id="when" value="${esc(curExamDate)}">
      </div>` : ''}
      <div class="row">
        <span>Trộn ngẫu nhiên thứ tự đáp án A, B, C, D</span>
        <button class="btn sm ${S.shuffleOpt ? 'pri' : ''}" data-act="shuffle">${S.shuffleOpt ? 'Đang bật' : 'Đang tắt'}</button>
      </div>
      <div class="row">
        <span>Hiện giải thích sau khi trả lời (nếu bộ đề có sẵn)</span>
        <button class="btn sm ${S.showExpl ? 'pri' : ''}" data-act="toggle-expl">${S.showExpl ? 'Đang bật' : 'Đang tắt'}</button>
      </div>
      <div class="row">
        <span>Giao diện Sáng / Tối</span>
        <button class="btn sm" data-act="theme">${S.mode === 'dark' ? 'Đang dùng nền Tối' : 'Đang dùng nền Sáng'}</button>
      </div>
      <div class="row">
        <span>Sao lưu & Đồng bộ giữa thiết bị / Git</span>
        <span style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn sm pri" data-act="export-git-js">Tải bank.js (Git)</button>
          <button class="btn sm" data-act="export-json">Xuất JSON</button>
          <label class="btn sm" style="margin:0;cursor:pointer">Nhập JSON<input type="file" id="json-file-input" accept=".json,application/json" style="display:none"></label>
        </span>
      </div>
      <div class="row">
        <span>Xoá toàn bộ tiến độ học, lỗi sai & câu đã bỏ qua (giữ lại kho đề)</span>
        <button class="btn sm danger" data-act="reset-progress">Xoá tiến độ</button>
      </div>
    </div>` +
    (subs.length ? `<div class="card">
      <h3 style="margin-top:0">Quản lý Tag môn học</h3>
      <p class="hint">Đổi tên tag môn sẽ tự động cập nhật tất cả các bộ đề thuộc môn đó.</p>
      ${subs.map((sub, i) => `<div class="row">
        <span style="display:inline-flex;align-items:center;gap:8px">
          <span class="group-dot" style="background:${sub.color}"></span>
          <b>${esc(sub.name)}</b>
          <span class="hint">(${sub.sets} bộ đề · ${sub.totalQ} câu)</span>
        </span>
        <span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <input type="text" id="rsub-${i}" value="${esc(sub.name)}" style="width:190px;padding:6px 10px" aria-label="Tên mới cho môn ${esc(sub.name)}">
          <button class="btn sm" data-rename-sub="${esc(sub.name)}" data-rename-idx="${i}">Đổi tên</button>
        </span>
      </div>`).join('')}
    </div>` : '') +
    renderManagedSetsBySubject();
  }

  /* ---------- Render & Event Delegation ---------- */
  function render() {
    document.documentElement.dataset.mode = S.mode;
    const views = { study: vStudy, exam: vExam, errors: vErrors, lib: vLib, imp: vImport, set: vSet };
    $('#main').innerHTML = (views[tab] || vStudy)();
    renderHeader();
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;

    if (d.tab) { tab = d.tab; resetSkipUI(); render(); scrollTo(0, 0); return; }
    if (d.switchSub) { switchSubject(d.switchSub); return; }
    if (d.smode) { S.studyMode = d.smode; resetSkipUI(); save(); render(); return; }
    if (d.impmode) { importMode = d.impmode; render(); return; }
    if (d.libskip != null) { libOnlySkipped = d.libskip === '1'; render(); return; }

    if (d.studySub) {
      switchSubject(d.studySub);
      S.studyMode = 'subject';
      save();
      tab = 'study';
      render();
      scrollTo(0, 0);
      return;
    }

    if (d.studySet) {
      const st = findSet(d.studySet);
      if (st) {
        S.activeSubject = st.subject;
        S.studyMode = 'set';
        S.studySet = st.id;
        S.studyPart = 0;
        resetSkipUI();
        save();
        tab = 'study';
        render();
        scrollTo(0, 0);
      }
      return;
    }

    if (d.updateSet) {
      const st = findSet(d.updateSet);
      if (st) {
        importMode = 'update';
        updateTargetId = st.id;
        updateStrategy = 'append';
        promptCfg.subject = st.subject;
        promptCfg.topic = st.name;
        tab = 'imp';
        render();
        scrollTo(0, 0);
      }
      return;
    }

    if (d.editSet) {
      editSetId = editSetId === d.editSet ? null : d.editSet;
      render();
      return;
    }

    if (d.saveEdit) {
      const id = d.saveEdit;
      updateSetMeta(
        id,
        $(`#ed-sub-${CSS.escape(id)}`)?.value,
        $(`#ed-name-${CSS.escape(id)}`)?.value,
        $(`#ed-tags-${CSS.escape(id)}`)?.value
      );
      return;
    }

    if (d.renameSub != null) {
      const val = $(`#rsub-${d.renameIdx}`)?.value;
      renameSubjectTag(d.renameSub, val);
      return;
    }

    if (d.pickPsub) {
      promptCfg.subject = d.pickPsub;
      if (!draftImport.subject) draftImport.subject = d.pickPsub;
      render();
      return;
    }

    if (d.pickSub) {
      draftImport.subject = d.pickSub;
      render();
      return;
    }

    if (d.sreason) { skipReason = d.sreason; render(); return; }
    if (d.unskip) { unskipQuestion(d.unskip); return; }
    if (d.opt != null) { answerStudy(+d.opt); return; }
    if (d.exam) { startExam(...d.exam.split(',').map(Number)); return; }

    if (d.ex) {
      const [n, origIdx] = d.ex.split(',').map(Number);
      exam.items[n].pick = origIdx;
      const y = scrollY;
      render();
      scrollTo(0, y);
      return;
    }

    if (d.jumpQ != null) {
      $(`#exq-${d.jumpQ}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (d.rmErr) {
      delete S.mistakes[d.rmErr];
      save();
      render();
      return;
    }

    if (d.del) {
      if (!d.sure) { d.sure = '1'; b.textContent = 'Bấm lại để xoá'; return; }
      deleteSet(d.del);
      return;
    }

    switch (d.act) {
      case 'go-import-new':
        importMode = 'new';
        if (S.activeSubject && !promptCfg.subject) promptCfg.subject = S.activeSubject;
        if (S.activeSubject && !draftImport.subject) draftImport.subject = S.activeSubject;
        tab = 'imp';
        render();
        scrollTo(0, 0);
        return;
      case 'load-samples':
        return loadSampleSets();
      case 'next':
        return nextStudy();
      case 'toggle-skip':
        skipOpen = !skipOpen;
        if (skipOpen && !skipReason) skipReason = SKIP_REASONS[0];
        render();
        if (skipOpen) $('#skip-note')?.focus();
        return;
      case 'confirm-skip':
        return skipStudy();
      case 'open-skipped':
        libOnlySkipped = true;
        tab = 'lib';
        resetSkipUI();
        render();
        scrollTo(0, 0);
        return;
      case 'toggle-lib-ans':
        libShowAns = !libShowAns;
        render();
        return;
      case 'restart-study':
        return restartStudy(false);
      case 'retry-wrong':
        return restartStudy(true);
      case 'practice-mistakes':
        return practiceSubjectMistakes();
      case 'copy-prompt':
        return copyText(buildImportPrompt(), b);
      case 'copy-session-err':
        return copyText($('#session-gemini')?.value || '', b);
      case 'copy-session-skip':
        return copyText($('#session-skip-gemini')?.value || '', b);
      case 'copy-lib-skip':
        return copyText($('#lib-skip-gemini')?.value || '', b);
      case 'copy-exam-err':
        return copyText($('#exam-gemini')?.value || '', b);
      case 'copy-all-err':
        return copyText($('#gemini-box')?.value || '', b);
      case 'clear-raw':
        draftImport.raw = '';
        render();
        return;
      case 'import':
        return doImport();
      case 'export-git-js':
        return exportGitBankJS();
      case 'export-json':
        return exportBackupJSON();
      case 'clear-err':
        if (!d.sure) { d.sure = '1'; b.textContent = 'Bấm lại để xoá hết'; return; }
        for (const e of activeMistakes(S.activeSubject, errFilter)) delete S.mistakes[e.key];
        save();
        render();
        showToast('Đã xoá danh sách lỗi sai');
        return;
      case 'clear-skip':
        if (!d.sure) { d.sure = '1'; b.textContent = 'Bấm lại để khôi phục hết'; return; }
        for (const e of activeSkipped(S.activeSubject, libScope)) delete S.skipped[e.key];
        save();
        render();
        showToast('Đã khôi phục tất cả câu bỏ qua');
        return;
      case 'submit':
        if (exam.items.some(x => x.pick == null) && !d.sure) {
          d.sure = '1';
          b.textContent = 'Còn câu bỏ trống, bấm lại để nộp';
          return;
        }
        return submitExam();
      case 'newexam':
        exam = null;
        render();
        return;
      case 'shuffle': {
        S.shuffleOpt = !S.shuffleOpt;
        if (sets.length) {
          const sess = getSession();
          if (sess.idx < sess.order.length && !sess.ans[sess.order[sess.idx]]) {
            sess.curOrd = optOrder();
          }
        }
        save();
        render();
        return;
      }
      case 'toggle-expl':
        S.showExpl = !S.showExpl;
        save();
        render();
        return;
      case 'theme':
        S.mode = S.mode === 'dark' ? 'light' : 'dark';
        save();
        render();
        return;
      case 'reset-progress':
        if (!d.sure) { d.sure = '1'; b.textContent = 'Bấm lại để xác nhận'; return; }
        S = Object.assign(defaultState(), {
          mode: S.mode,
          shuffleOpt: S.shuffleOpt,
          showExpl: S.showExpl,
          activeSubject: S.activeSubject,
          examDates: S.examDates
        });
        exam = null;
        ensureValidSelection();
        save();
        render();
        showToast('Đã xoá tiến độ học (giữ nguyên kho đề)');
        return;
    }
  });

  document.addEventListener('change', e => {
    const t = e.target;
    const id = t.id;
    if (id === 'sel-set') { S.studySet = t.value; S.studyPart = 0; resetSkipUI(); save(); render(); }
    else if (id === 'sel-part') { S.studyPart = +t.value; resetSkipUI(); save(); render(); }
    else if (id === 'exam-scope') { examScope = t.value; render(); }
    else if (id === 'err-scope') { errFilter = t.value; render(); }
    else if (id === 'lib-scope') { libScope = t.value; render(); }
    else if (id === 'upd-target') { updateTargetId = t.value; }
    else if (id === 'upd-strat') { updateStrategy = t.value; render(); }
    else if (id === 'p-lang') { promptCfg.lang = t.value; $('#prompt-out').value = buildImportPrompt(); }
    else if (id === 'p-level') { promptCfg.level = t.value; $('#prompt-out').value = buildImportPrompt(); }
    else if (id === 'p-strict') { promptCfg.strictSource = t.checked; $('#prompt-out').value = buildImportPrompt(); }
    else if (id === 'p-expl') { promptCfg.includeExpl = t.checked; $('#prompt-out').value = buildImportPrompt(); }
    else if (id === 'json-file-input') {
      importBackupJSON(t.files?.[0]);
      t.value = '';
    }
  });

  document.addEventListener('input', e => {
    const t = e.target;
    const id = t.id;
    if (id === 'find') {
      libQuery = t.value;
      const box = $('#lib-list');
      if (box) box.innerHTML = renderLibItems();
    } else if (id === 'when' && S.activeSubject) {
      S.examDates[S.activeSubject] = t.value;
      save();
      tick();
    } else if (id === 'skip-note') {
      skipNote = t.value;
    } else if (id === 'p-subject') {
      promptCfg.subject = t.value;
      const out = $('#prompt-out');
      if (out) out.value = buildImportPrompt();
    } else if (id === 'p-topic') {
      promptCfg.topic = t.value;
      const out = $('#prompt-out');
      if (out) out.value = buildImportPrompt();
    } else if (id === 'p-count') {
      promptCfg.count = t.value;
      const out = $('#prompt-out');
      if (out) out.value = buildImportPrompt();
    } else if (id === 'sub-input') {
      draftImport.subject = t.value;
    } else if (id === 'sname') {
      draftImport.name = t.value;
    } else if (id === 'stags') {
      draftImport.tags = t.value;
    } else if (id === 'raw') {
      syncRawInput(t, false);
    }
  });

  function syncRawInput(el, autoClean) {
    let val = el.value;
    if (autoClean && val.trim()) {
      const prep = stripGeminiCodeBlocks(val);
      const cleaned = prep.text.replace(/\(\s*https?:\/\/[^)\s]+\s*\)/gi, '');
      if (cleaned !== val) {
        val = cleaned;
        el.value = val;
        showToast('Đã tự dọn mã Python & link thừa trong ngoặc ()');
      }
    }
    draftImport.raw = val;
    const prev = $('#parse-preview');
    if (prev) prev.innerHTML = renderParsePreview(val);
    // Tự điền Môn & Tên đề nếu Gemini trả về header Môn:/Đề: và ô đang trống
    if (importMode === 'new') {
      const parsed = parseImport(val);
      if (parsed.meta.subject && !draftImport.subject) {
        draftImport.subject = parsed.meta.subject;
        const subEl = $('#sub-input');
        if (subEl) subEl.value = draftImport.subject;
      }
      if (parsed.meta.name && !draftImport.name) {
        draftImport.name = parsed.meta.name;
        const nameEl = $('#sname');
        if (nameEl) nameEl.value = draftImport.name;
      }
    }
  }

  document.addEventListener('paste', e => {
    const t = e.target;
    if (t && t.id === 'raw') {
      setTimeout(() => syncRawInput(t, true), 0);
    }
  });

  document.addEventListener('keydown', e => {
    if (tab !== 'study' || !sets.length || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const sess = getSession();
    if (sess.idx >= sess.order.length) return;
    const done = sess.ans[sess.order[sess.idx]];
    if ((e.key === 'Enter' || e.key === 'ArrowRight') && done) {
      e.preventDefault();
      nextStudy();
      return;
    }
    if (done) return;
    const mNum = e.code.match(/^(?:Digit|Numpad)([1-4])$/);
    if (mNum) { answerStudy(+mNum[1] - 1); return; }
    const idxLetter = ['KeyA', 'KeyB', 'KeyC', 'KeyD'].indexOf(e.code);
    if (idxLetter >= 0) answerStudy(idxLetter);
  });

  render();
})();
