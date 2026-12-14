(function () {
'use strict';

/* ===================== 桥接（与 C# 宿主通信，纯字符串协议） ===================== */
var SEP = '\u0001', ARG = '\u0002';
var hasBridge = !!(window.chrome && window.chrome.webview);
var seq = 0, pending = {};

function send(cmd, payload) {
  return new Promise(function (resolve, reject) {
    if (!hasBridge) { reject(new Error('未连接宿主程序')); return; }
    var id = 'm' + (++seq) + '_' + Date.now();
    pending[id] = { resolve: resolve, reject: reject };
    try { window.chrome.webview.postMessage(id + SEP + cmd + SEP + (payload == null ? '' : String(payload))); }
    catch (e) { delete pending[id]; reject(e); }
  });
}
if (hasBridge) {
  window.chrome.webview.addEventListener('message', function (ev) {
    var parts = String(ev.data).split(SEP);
    var p = pending[parts[0]];
    if (!p) return;
    delete pending[parts[0]];
    var body = parts.slice(2).join(SEP);
    if (parts[1] === 'ok') p.resolve(body); else p.reject(new Error(body || '未知错误'));
  });
}

window.addEventListener('error', function (e) {
  if (hasBridge) { try { send('log', 'JS error: ' + (e.message || '') + ' line ' + (e.lineno || 0)); } catch (x) { } }
});
window.addEventListener('unhandledrejection', function (e) {
  if (hasBridge) { try { send('log', 'promise: ' + ((e.reason && e.reason.message) || e.reason || '')); } catch (x) { } }
});

/* ===================== 小工具 ===================== */
function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
function uid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function nowIso() { return new Date().toISOString(); }

function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseKey(k) { var p = String(k).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function todayKey() { return keyOf(new Date()); }
function addDays(k, n) { var d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); }
function monthOf(k) { return String(k).slice(0, 7); }
function addMonths(mk, n) { var p = mk.split('-'); var d = new Date(+p[0], +p[1] - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
function monthDays(mk) { var p = mk.split('-'); return new Date(+p[0], +p[1], 0).getDate(); }
var WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
function weekday(k) { return WD[parseKey(k).getDay()]; }
function fmtShort(k) { var p = String(k).split('-'); return (+p[1]) + '月' + (+p[2]) + '日'; }
function fmtLong(k) {
  var p = String(k).split('-');
  var y = +p[0], m = +p[1], d = +p[2];
  return (y === new Date().getFullYear() ? '' : y + '年') + m + '月' + d + '日';
}
function fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d.getTime())) return ''; return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function fmtDateTime(iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d.getTime())) return ''; return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function localKey(iso) { var d = new Date(iso); if (isNaN(d.getTime())) return ''; return keyOf(d); }
function isEditable(el) {
  if (!el) return false;
  var tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

var ICON = {
  today: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="8" cy="8" r="6.2"/><path d="M8 4.6V8l2.3 1.5"/></svg>',
  month: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><rect x="2" y="3.2" width="12" height="10.3" rx="2"/><path d="M2 6.6h12M5.6 2v2.4M10.4 2v2.4"/></svg>',
  timeline: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M4 2.6v10.8"/><circle cx="4" cy="5" r="1.7" fill="currentColor"/><circle cx="4" cy="11" r="1.7" fill="currentColor"/><path d="M7.6 5h5.4M7.6 11h3.6"/></svg>',
  open: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="6.2"/></svg>',
  check: '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.4l3 3 6.4-6.6"/></svg>',
  edit: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11.2 2.6l2.2 2.2L5.6 12.6 2.8 13.2l.6-2.8z"/></svg>',
  carry: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h9.4M8.8 4.4L12.4 8l-3.6 3.6"/></svg>',
  trash: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M3 4.6h10M6.2 4.6V3.2h3.6v1.4M4.4 4.6l.6 8.2h6l.6-8.2"/></svg>',
  left: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 3.6L5.4 8l4.4 4.4"/></svg>',
  right: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 3.6L10.6 8l-4.4 4.4"/></svg>',
  close: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  search: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7" cy="7" r="4.4"/><path d="M10.4 10.4L13.4 13.4"/></svg>',
  image: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="2" y="3" width="12" height="10" rx="2"/><path d="M2.4 11.2l3.4-3.2 2.6 2.4 2.2-2 3 2.8"/></svg>',
  memo: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M3.4 2.6h9.2v10.8H3.4z"/><path d="M5.8 5.8h4.4M5.8 8.2h4.4M5.8 10.6h2.6"/></svg>'
};

/* ===================== 数据 ===================== */
var store = null;
var ui = {
  view: 'today', date: todayKey(), month: monthOf(todayKey()),
  selected: null, selectedDay: '', search: '',
  tlMonth: 'all', tlOrder: 'desc', showDone: true, theme: 'light', memoOpen: '', memoEdit: '',
  followUp: false, monthMode: 'done'
};
var booted = false;
var mounted = '';
var clickCount = 0;
var lastClick = '';
document.addEventListener('click', function (e) {
  clickCount++;
  var t = e.target || {};
  lastClick = (t.tagName || '?') + '#' + (t.id || '') + '.' + (typeof t.className === 'string' ? t.className : '');
}, true);

function emptyStore() { return { app: 'gongzuo-shouji', v: 2, updatedAt: nowIso(), days: {}, memos: [] }; }
function normalizeStore(s) {
  if (!s || typeof s !== 'object') s = emptyStore();
  if (!s.days || typeof s.days !== 'object') s.days = {};
  s.app = 'gongzuo-shouji'; s.v = 2;
  Object.keys(s.days).forEach(function (k) {
    var d = s.days[k] || {};
    if (typeof d.note !== 'string') d.note = d.note == null ? '' : String(d.note);
    if (!Array.isArray(d.tasks)) d.tasks = [];
    if (!Array.isArray(d.issues)) d.issues = [];
    d.tasks = d.tasks.filter(function (t) { return t && typeof t.id === 'string' && typeof t.text === 'string'; });
    d.tasks.forEach(function (t) { if (t.images && !Array.isArray(t.images)) t.images = []; });
    d.issues = d.issues.filter(function (i) { return i && typeof i.id === 'string'; });
    d.issues.forEach(function (i) {
      if (!Array.isArray(i.images)) i.images = [];
      if (i.status !== 'open' && i.status !== 'resolved') delete i.status;
    });
    s.days[k] = d;
  });
  if (!Array.isArray(s.memos)) s.memos = [];
  s.memos = s.memos.filter(function (m) { return m && typeof m.id === 'string'; });
  s.memos.forEach(function (m) {
    m.title = typeof m.title === 'string' ? m.title : (m.title == null ? '' : String(m.title));
    m.content = typeof m.content === 'string' ? m.content : (m.content == null ? '' : String(m.content));
    if (!m.createdAt) m.createdAt = nowIso();
    if (!m.updatedAt) m.updatedAt = m.createdAt;
  });
  return s;
}
function dayOf(date, create) {
  var d = store.days[date];
  if (!d) {
    if (!create) return { note: '', tasks: [], issues: [] };
    d = { note: '', tasks: [], issues: [] };
    store.days[date] = d;
  }
  return d;
}
function tasksOf(date) { return dayOf(date).tasks; }
function issuesOf(date) { return dayOf(date).issues; }
function findTask(date, id) { var l = tasksOf(date); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
function findIssue(date, id) { var l = issuesOf(date); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
function dayKeys() { return Object.keys(store.days).sort(); }
function dayKeysDesc() { return Object.keys(store.days).sort().reverse(); }
function isLive(t) { return !t.done && !t.carried; }
function countsOf(date) {
  var l = tasksOf(date), open = 0, done = 0, carried = 0;
  l.forEach(function (t) { if (t.done) done++; else if (t.carried) carried++; else open++; });
  return { total: open + done, open: open, done: done, carried: carried, issues: issuesOf(date).length, all: l.length };
}
function countsOfStore(s) {
  var days = 0, tasks = 0, done = 0, issues = 0, images = 0, notes = 0;
  var memoCount = (s && Array.isArray(s.memos)) ? s.memos.length : 0;
  Object.keys((s && s.days) || {}).forEach(function (k) {
    var d = s.days[k] || {};
    var tl = Array.isArray(d.tasks) ? d.tasks : [], il = Array.isArray(d.issues) ? d.issues : [];
    if (tl.length || il.length || (d.note && String(d.note).length)) days++;
    tasks += tl.length;
    tl.forEach(function (t) { if (t && t.done) done++; if (t && Array.isArray(t.images)) images += t.images.length; });
    issues += il.length;
    il.forEach(function (i) { images += (Array.isArray(i.images) ? i.images.length : 0); });
    if (d.note && String(d.note).length) notes++;
  });
  return { days: days, tasks: tasks, done: done, issues: issues, images: images, notes: notes, memos: memoCount };
}
function openTasksAll() {
  var out = [];
  dayKeys().forEach(function (date) {
    tasksOf(date).forEach(function (t) { if (isLive(t)) out.push({ date: date, task: t }); });
  });
  return out;
}
function doneTasksAll() {
  var out = [];
  dayKeys().forEach(function (date) {
    tasksOf(date).forEach(function (t) {
      if (!t.done) return;
      var key = t.doneAt ? localKey(t.doneAt) : date;
      out.push({ date: date, task: t, doneKey: key || date, time: t.doneAt ? fmtTime(t.doneAt) : '' });
    });
  });
  return out;
}

/* ===================== 保存 ===================== */
var saveTimer = null, dirty = false, saving = false, saveState = 'idle', saveError = '';
function setSaveState(s, err) {
  saveState = s; saveError = err || '';
  var el = $('#save-state');
  if (!el) return;
  el.dataset.state = s;
  el.hidden = s === 'idle';
  el.textContent = s === 'saving' ? '保存中' : (s === 'failed' ? '未保存 · 重试' : '已存本机');
  el.title = s === 'failed' ? '保存失败：' + saveError + '（点击重试）' : '';
}
function scheduleSave() {
  dirty = true;
  setSaveState('saving');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(function () { saveNow(); }, 220);
}
function saveNow() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!store) return Promise.resolve(true);
  if (!dirty && store.__saved && saveState !== 'failed') { setSaveState('saved'); return Promise.resolve(true); }
  dirty = false;
  store.updatedAt = nowIso();
  var text = JSON.stringify(store);
  saving = true;
  setSaveState('saving');
  return send('save', text).then(function () { saving = false; store.__saved = true; setSaveState('saved'); return true; })
    .catch(function (e) { saving = false; dirty = true; setSaveState('failed', e && e.message); return false; });
}

/* ===================== 提示 ===================== */
function toast(msg, actionLabel, action) {
  var box = $('#toasts');
  var el = document.createElement('div');
  el.className = 'toast';
  var span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);
  if (actionLabel) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = actionLabel;
    if (actionLabel === '撤销') b.id = 'toast-undo';
    b.addEventListener('click', function () { el.remove(); action && action(); });
    el.appendChild(b);
  }
  box.appendChild(el);
  setTimeout(function () { if (el.parentNode) el.remove(); }, actionLabel ? 6000 : 2600);
}
function showModal(title, body, actions) {
  var m = $('#modal');
  var html = '<div class="modal-box"><h3>' + esc(title) + '</h3><pre>' + esc(body) + '</pre><div class="actions">';
  (actions || [{ label: '知道了' }]).forEach(function (a, i) {
    html += '<button class="btn' + (a.primary ? ' primary' : '') + '" data-modal-act="' + i + '">' + esc(a.label) + '</button>';
  });
  html += '</div></div>';
  m.innerHTML = html;
  m.hidden = false;
  var firstBtn = m.querySelector('button');
  if (firstBtn) { try { firstBtn.focus(); } catch (e) { } }
  m.onclick = function (e) {
    var b = e.target.closest('[data-modal-act]');
    if (b) { var a = (actions || [{ label: '知道了' }])[+b.dataset.modalAct]; m.hidden = true; a && a.run && a.run(); }
    else if (e.target === m) m.hidden = true;
  };
}
function lightbox(src) {
  var box = document.createElement('div');
  box.className = 'lightbox';
  var img = document.createElement('img');
  img.src = src;
  box.appendChild(img);
  box.addEventListener('click', function () { box.remove(); });
  document.body.appendChild(box);
}

/* ===================== 图片 ===================== */
var imgCache = {};
function imgUrl(id) { return imgCache[id] || null; }
function hydrateImages(root) {
  $$('img[data-img]', root).forEach(function (img) {
    var id = img.dataset.img;
    if (imgUrl(id)) { img.src = imgUrl(id); return; }
    send('image', id).then(function (url) {
      if (url) { imgCache[id] = url; img.src = url; }
      else { img.replaceWith(document.createTextNode('图片缺失')); }
    }).catch(function () { });
  });
}
function fileToImage(file) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var w = img.naturalWidth, h = img.naturalHeight;
      URL.revokeObjectURL(url);
      if (!w || !h) { reject(new Error('无法读取图片')); return; }
      if (w > 8000 || h > 8000) { reject(new Error('图片尺寸过大')); return; }
      var max = 1600;
      if (w > max || h > max) { var k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      var dataUrl = c.toDataURL('image/png');
      var b64 = dataUrl.split(',')[1];
      var type = 'image/png';
      if (b64.length > 5.5 * 1024 * 1024) {
        dataUrl = c.toDataURL('image/jpeg', 0.86);
        b64 = dataUrl.split(',')[1]; type = 'image/jpeg';
      }
      if (b64.length > 5.5 * 1024 * 1024) { reject(new Error('图片体积过大')); return; }
      resolve({ b64: b64, type: type, size: Math.round(b64.length * 0.75), name: file.name || '截图.png' });
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('无法读取图片')); };
    img.src = url;
  });
}
function findEntry(date, kind, id) { return kind === 'issue' ? findIssue(date, id) : findTask(date, id); }
function attachImage(date, kind, id, info) {
  var imgId = uid('img_');
  return send('saveImage', imgId + ARG + ('data:' + info.type + ';base64,' + info.b64)).then(function () {
    var ent = findEntry(date, kind, id);
    if (!ent) return;
    ent.images = ent.images || [];
    ent.images.push({ id: imgId, name: info.name, type: info.type, size: info.size, createdAt: nowIso() });
    imgCache[imgId] = 'data:' + info.type + ';base64,' + info.b64;
    changed();
    toast('图片已添加');
  });
}
function addImages(date, kind, id, files) {
  var list = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type || ''); });
  if (!list.length) { toast('没有可用的图片'); return; }
  var ent = findEntry(date, kind, id);
  if (!ent) return;
  if ((ent.images || []).length + list.length > 8) { toast('一条记录最多 8 张图片'); return; }
  list.reduce(function (p, f) {
    return p.then(function () { return fileToImage(f).then(function (info) { return attachImage(date, kind, id, info); }); });
  }, Promise.resolve()).catch(function (e) { toast('添加图片失败：' + e.message); });
}

/* ===================== 变更操作 ===================== */
function changed() { scheduleSave(); renderAll(); }
function addTask(date, text) {
  text = String(text || '').trim();
  if (!text) return false;
  var d = dayOf(date, true);
  d.tasks.push({ id: uid('t_'), text: text.slice(0, 500), done: false, createdAt: nowIso() });
  changed();
  return true;
}
// 补记：直接记为已完成；只有今天才写完成时刻，历史日不编造时间
function addTaskDone(date, text) {
  text = String(text || '').trim();
  if (!text) return false;
  var d = dayOf(date, true);
  var t = { id: uid('t_'), text: text.slice(0, 500), done: true, createdAt: nowIso() };
  if (date === todayKey()) t.doneAt = nowIso();
  d.tasks.push(t);
  changed();
  return true;
}
var drafts = {};
function draftOf(date) { if (!drafts[date]) drafts[date] = { quick: '', issue: null }; return drafts[date]; }
function saveDraft() {
  var dr = draftOf(ui.date);
  var q = $('#quick-add'); if (q) dr.quick = q.value;
  var wrap = $('#issue-form-wrap');
  if (wrap && wrap.innerHTML.trim()) {
    var p = $('#issue-project'), o = $('#issue-owner'), c = $('#issue-content');
    dr.issue = { project: p ? p.value : '', owner: o ? o.value : '', content: c ? c.value : '' };
  } else dr.issue = null;
}
function restoreDraft() {
  var dr = draftOf(ui.date);
  var q = $('#quick-add'); if (q) q.value = dr.quick || '';
  var wrap = $('#issue-form-wrap');
  if (!wrap) return;
  if (dr.issue) {
    showIssueForm();
    var p = $('#issue-project'), o = $('#issue-owner'), c = $('#issue-content');
    if (p) p.value = dr.issue.project; if (o) o.value = dr.issue.owner; if (c) c.value = dr.issue.content;
  } else wrap.innerHTML = '';
}
function toggleTask(date, id) {
  var t = findTask(date, id); if (!t) return;
  if (t.done) { t.done = false; delete t.doneAt; }
  else { t.done = true; t.doneAt = nowIso(); if (t.carried) delete t.carried; }
  changed();
}
function setTaskText(date, id, text) {
  var t = findTask(date, id); if (!t) return;
  text = String(text || '').trim();
  if (!text) { toast('内容不能为空'); return; }
  t.text = text.slice(0, 500);
  changed();
}
function deleteTask(date, id) {
  var d = dayOf(date); var i = d.tasks.findIndex(function (t) { return t.id === id; });
  if (i < 0) return;
  var removed = d.tasks.splice(i, 1)[0];
  if (ui.selected && ui.selected.kind === 'task' && ui.selected.id === id) ui.selected = null;
  changed();
  toast('已删除「' + removed.text.slice(0, 14) + (removed.text.length > 14 ? '…' : '') + '」', '撤销', function () {
    dayOf(date, true).tasks.splice(Math.min(i, dayOf(date).tasks.length), 0, removed);
    changed();
  });
}
function carryTask(date, id, target) {
  var t = findTask(date, id); if (!t || t.done || t.carried) return;
  if (!target || target <= date) { toast('顺延日期需要晚于当前日期'); return; }
  t.carried = target;
  var d = dayOf(target, true);
  d.tasks.push({ id: uid('t_'), text: t.text, done: false, createdAt: nowIso(), from: date });
  if (ui.selected && ui.selected.id === id) ui.selected = null;
  changed();
  toast('已顺延到 ' + fmtShort(target));
}
function moveTaskDate(date, id, newDate) {
  var t = findTask(date, id); if (!t || !newDate || newDate === date) return;
  var d = dayOf(date); var i = d.tasks.findIndex(function (x) { return x.id === id; });
  if (i < 0) return;
  d.tasks.splice(i, 1)[0];
  dayOf(newDate, true).tasks.push(t);
  if (ui.selected && ui.selected.id === id) ui.selected = { kind: 'task', date: newDate, id: id };
  changed();
}
function setNote(date, text) {
  var d = dayOf(date, true);
  if (d.note === text) return;
  d.note = text;
  store.__saved = false;
  scheduleSave();
  var st = $('#note-state'); if (st) st.textContent = '已保存';
}
function addIssue(date, f) {
  var d = dayOf(date, true);
  d.issues.push({
    id: uid('iss_'), project: String(f.project || '').slice(0, 200), owner: String(f.owner || '').slice(0, 100),
    content: String(f.content || '').slice(0, 2000), createdAt: nowIso(), images: [], status: 'open'
  });
  changed();
}
function updateIssue(date, id, patch) {
  var i = findIssue(date, id); if (!i) return;
  Object.keys(patch).forEach(function (k) { i[k] = patch[k]; });
  changed();
}
function issueStatus(i) { return i && (i.status === 'open' || i.status === 'resolved') ? i.status : 'legacy'; }
function issueStatusLabel(s) { return s === 'open' ? '待跟进' : (s === 'resolved' ? '已解决' : '未分类'); }
function issuesAll() {
  var out = [];
  dayKeys().forEach(function (date) { issuesOf(date).forEach(function (i) { out.push({ date: date, issue: i, status: issueStatus(i) }); }); });
  return out;
}
function setIssueStatus(date, id, status) {
  var i = findIssue(date, id); if (!i) return;
  var prev = i.status;
  if (status === 'legacy') delete i.status; else i.status = status;
  changed();
  toast('已标为' + issueStatusLabel(status), '撤销', function () {
    var cur = findIssue(date, id); if (!cur) return;
    if (prev === undefined) delete cur.status; else cur.status = prev;
    changed();
  });
}
function deleteIssue(date, id) {
  var d = dayOf(date); var i = d.issues.findIndex(function (x) { return x.id === id; });
  if (i < 0) return;
  var removed = d.issues.splice(i, 1)[0];
  if (ui.selected && ui.selected.kind === 'issue' && ui.selected.id === id) ui.selected = null;
  changed();
  toast('已删除一条问题记录', '撤销', function () {
    dayOf(date, true).issues.splice(Math.min(i, dayOf(date).issues.length), 0, removed);
    changed();
  });
}

/* ===================== 备忘录 ===================== */
function memos() { if (!Array.isArray(store.memos)) store.memos = []; return store.memos; }
function findMemo(id) { var l = memos(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
function addMemo(title, content) {
  title = String(title || '').trim(); content = String(content || '');
  if (!title && !content.trim()) { toast('标题和内容不能都是空的'); return false; }
  memos().unshift({
    id: uid('memo_'), title: title.slice(0, 120) || '未命名备忘录', content: content.slice(0, 20000),
    createdAt: nowIso(), updatedAt: nowIso()
  });
  changed();
  return true;
}
function saveMemo(id, title, content) {
  var m = findMemo(id);
  if (!m) return false;
  title = String(title || '').trim(); content = String(content || '');
  if (!title && !content.trim()) { toast('标题和内容不能都是空的'); return false; }
  m.title = title.slice(0, 120) || '未命名备忘录';
  m.content = content.slice(0, 20000);
  m.updatedAt = nowIso();
  changed();
  return true;
}
function deleteMemo(id) {
  var l = memos(), i = l.findIndex(function (m) { return m.id === id; });
  if (i < 0) return;
  var removed = l.splice(i, 1)[0];
  if (ui.memoOpen === id) ui.memoOpen = '';
  if (ui.memoEdit === id) { ui.memoEdit = ''; var w = $('#memo-form-wrap'); if (w) w.innerHTML = ''; }
  changed();
  toast('已删除「' + String(removed.title || '未命名备忘录').slice(0, 14) + '」', '撤销', function () {
    var cur = memos();
    cur.splice(Math.min(i, cur.length), 0, removed);
    changed();
  });
}
function copyText(text) {
  function fallback() {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
  }
  return Promise.resolve(fallback());
}
function copyMemo(id) {
  var m = findMemo(id);
  if (!m) return;
  copyText(m.content || '').then(function (ok) { toast(ok ? '已复制内容' : '复制失败，请点「显示」后手动选中复制'); });
}
function toggleMemoOpen(id) { ui.memoOpen = ui.memoOpen === id ? '' : id; updateMemo(); }
function openMemo(id) {
  ui.memoOpen = id; ui.memoEdit = '';
  var wrap = $('#memo-form-wrap'); if (wrap) wrap.innerHTML = '';
  if (ui.view !== 'memo') go('memo'); else updateMemo();
  var row = document.querySelector('.memo-row[data-id="' + id + '"]');
  if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', inline: 'nearest' });
}
function memoAction(act, id) {
  if (act === 'toggle') toggleMemoOpen(id);
  else if (act === 'copy') copyMemo(id);
  else if (act === 'edit') showMemoForm(id);
  else if (act === 'delete') deleteMemo(id);
}

/* ===================== 渲染：外壳 ===================== */
function setTheme(t) {
  ui.theme = t === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', ui.theme);
  try { localStorage.setItem('gzsj-theme', ui.theme); } catch (e) { }
  var b = $('#theme-toggle'); if (b) b.textContent = ui.theme === 'dark' ? '浅色' : '深色';
  if (hasBridge) send('theme', ui.theme).catch(function () { });
}
function renderNav() {
  var openCount = openTasksAll().length;
  var todayCount = countsOf(todayKey()).open;
  var items = [
    { v: 'today', label: '今天', ico: ICON.today, count: todayCount || '' },
    { v: 'month', label: '月度回顾', ico: ICON.month, count: '' },
    { v: 'timeline', label: '完成时间线', ico: ICON.timeline, count: '' },
    { v: 'open', label: '待办', ico: ICON.open, count: openCount || '' },
    { v: 'memo', label: '备忘录', ico: ICON.memo, count: memos().length || '' }
  ];
  $('#nav').innerHTML = items.map(function (it) {
    return '<button type="button" class="nav-item' + (ui.view === it.v ? ' is-active' : '') + '" data-view="' + it.v + '">' +
      '<span class="nav-ico">' + it.ico + '</span><span>' + it.label + '</span>' +
      '<span class="nav-count">' + it.count + '</span></button>';
  }).join('');
}
function renderMini() {
  var mk = ui.month, p = mk.split('-'), y = +p[0], m = +p[1];
  var first = new Date(y, m - 1, 1);
  var lead = (first.getDay() + 6) % 7;
  var cells = [];
  for (var i = 0; i < lead; i++) cells.push(null);
  var total = monthDays(mk);
  for (var d = 1; d <= total; d++) cells.push(y + '-' + pad(m) + '-' + pad(d));
  var today = todayKey();
  var html = '<div class="mini-head"><span class="mini-title">' + y + '年' + m + '月</span>' +
    '<span class="mini-nav"><button type="button" id="mini-prev" title="上个月">' + ICON.left + '</button>' +
    '<button type="button" id="mini-next" title="下个月">' + ICON.right + '</button></span></div>' +
    '<div class="mini-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div><div class="mini-grid">';
  cells.forEach(function (k) {
    if (!k) { html += '<span class="mini-day is-outside"></span>'; return; }
    var has = store.days[k] && (store.days[k].tasks.length || store.days[k].issues.length || store.days[k].note);
    var cls = 'mini-day' + (has ? ' has-data' : '') + (k === today ? ' is-today' : '') + (k === ui.date ? ' is-selected' : '');
    html += '<button type="button" class="' + cls + '" data-mini-date="' + k + '">' + (+k.slice(8)) + '</button>';
  });
  html += '</div>';
  $('#mini').innerHTML = html;
}
function renderTopbar() {
  var titles = { month: '月度回顾', timeline: '完成时间线', open: '待办', memo: '备忘录' };
  var t = titles[ui.view];
  if (!t) t = ui.date === todayKey() ? '今天' : fmtLong(ui.date) + ' · 补记';
  $('#topbar-title').textContent = t;
}
function renderAll() {
  renderNav(); renderMini(); renderTopbar();
  if (mounted !== ui.view) return;
  if (ui.view === 'today') updateToday();
  else if (ui.view === 'month') updateMonth();
  else if (ui.view === 'timeline') updateTimeline();
  else if (ui.view === 'open') updateOpen();
  else if (ui.view === 'memo') updateMemo();
  applySelection();
  renderDetail();
}

/* ===================== 渲染：今天 ===================== */
function taskNode(t, date) {
  var row = document.createElement('div');
  row.className = 'task-row' + (t.done ? ' is-done' : '') + (!t.done && t.carried ? ' is-carried' : '');
  row.dataset.id = t.id; row.dataset.date = date; row.dataset.kind = 'task';
  var shots = (t.images || []).slice(0, 4).map(function (im) { return '<img data-img="' + esc(im.id) + '" alt="截图" title="点击放大">'; }).join('');
  var meta = '';
  if (t.from) meta += '<span class="tag">来自 ' + fmtShort(t.from) + '</span>';
  if (!t.done && t.carried) meta += '<span class="tag warn">已顺延到 ' + fmtShort(t.carried) + '</span>';
  if (t.done) meta += '<span class="tag ok">' + (t.doneAt ? fmtDateTime(t.doneAt) + ' 完成' : '已完成') + '</span>';
  row.innerHTML =
    '<button type="button" class="task-check" role="checkbox" aria-checked="' + (t.done ? 'true' : 'false') + '" title="' + (t.done ? '撤销完成' : '标记完成') + '">' + (t.done ? ICON.check : '') + '</button>' +
    '<div class="task-main"><div class="task-text"></div>' + (meta ? '<div class="task-meta">' + meta + '</div>' : '') + (shots ? '<div class="issue-shots task-shots">' + shots + '</div>' : '') + '</div>' +
    '<div class="task-actions">' +
    '<button type="button" class="icon-btn" data-act="edit" title="编辑（Enter）">' + ICON.edit + '</button>' +
    (t.done || t.carried ? '' : '<button type="button" class="icon-btn" data-act="carry" title="顺延到明天">' + ICON.carry + '</button>') +
    '<button type="button" class="icon-btn danger" data-act="delete" title="删除（Delete）">' + ICON.trash + '</button>' +
    '</div>';
  row.querySelector('.task-text').textContent = t.text;
  if (shots) hydrateImages(row);
  return row;
}
function reconcile(container, items, keyOf, create, update) {
  var map = {};
  Array.prototype.forEach.call(container.children, function (n) { map[n.dataset.key] = n; });
  var before = {};
  Object.keys(map).forEach(function (k) { before[k] = map[k].getBoundingClientRect().top; });
  var wanted = items.map(function (it) {
    var key = String(keyOf(it));
    var node = map[key];
    if (node) { delete map[key]; if (update) update(node, it); }
    else { node = create(it); node.dataset.key = key; node.classList.add('row-enter'); }
    return node;
  });
  Object.keys(map).forEach(function (k) {
    var n = map[k]; n.classList.add('row-leave');
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 170);
  });
  var prev = null;
  wanted.forEach(function (node) {
    var ref = prev ? prev.nextSibling : container.firstChild;
    if (ref !== node) container.insertBefore(node, ref);
    prev = node;
  });
  // FLIP：让移动的行平滑滑到位
  wanted.forEach(function (node) {
    var key = node.dataset.key;
    if (!(key in before)) return;
    var now = node.getBoundingClientRect().top;
    if (!now || !before[key]) return;
    var dy = before[key] - now;
    if (Math.abs(dy) < 2) return;
    node.style.transition = 'none';
    node.style.transform = 'translateY(' + dy + 'px)';
    void node.offsetHeight;
    node.style.transition = 'transform 220ms cubic-bezier(.2,.7,.3,1)';
    node.style.transform = '';
  });
}
function mountToday() {
  mounted = 'today';
  $('#view').scrollTop = 0;
  $('#view').innerHTML =
    '<div class="view-inner wide today-wrap">' +
    '<div class="day-head"><div class="day-title">' +
    '<button type="button" class="icon-btn" id="day-prev" title="前一天（Alt+←）">' + ICON.left + '</button>' +
    '<h1 id="day-label"></h1><span class="day-wd" id="day-wd"></span>' +
    '<button type="button" class="icon-btn" id="day-next" title="后一天（Alt+→）">' + ICON.right + '</button>' +
    '<span class="day-badge" id="day-badge">今天</span>' +
    '<span class="day-backfill" id="day-backfill" hidden></span>' +
    '<button type="button" class="ghost" id="day-today">回到今天</button>' +
    '</div><div class="day-progress"><div class="bar"><i id="day-bar"></i></div><span id="day-count"></span></div></div>' +
    '<form class="quick" id="quick-form" autocomplete="off"><span class="quick-plus">＋</span>' +
    '<input id="quick-add" type="text" maxlength="500" placeholder="写下一件要做的事，回车添加（按 n 聚焦，Ctrl+回车直接记为已完成）">' +
    '<span class="quick-hint">回车</span></form>' +
    '<div class="today-grid">' +
    '<div class="today-main">' +
    '<section class="sec"><div class="sec-head"><h2>待办</h2><span class="sec-count" id="open-count"></span></div>' +
    '<div class="task-list" id="task-list"></div><div class="blank" id="open-blank">这一天还没有待办，在上面写一条按回车即可。</div></section>' +
    '<section class="sec" id="done-sec"><div class="sec-head"><h2>已完成</h2><span class="sec-count" id="done-count"></span><span class="spacer"></span>' +
    '<button type="button" class="link" id="done-toggle"></button></div><div class="task-list is-compact" id="done-list"></div></section>' +
    '</div>' +
    '<div class="today-side" id="today-side">' +
    '<div id="today-side-default">' +
    '<section class="sec"><div class="sec-head"><h2>今日小结</h2><span class="spacer"></span><span class="sec-count" id="note-state">自动保存</span></div>' +
    '<textarea id="note-input" class="note" placeholder="今天做了什么、卡在哪里、明天接着做什么…"></textarea></section>' +
    '<section class="sec"><div class="sec-head"><h2 class="sec-link" id="issue-head" title="查看全部待跟进">稽核问题</h2><span class="sec-count" id="issue-count"></span><span class="spacer"></span>' +
    '<button type="button" class="ghost" id="issue-add">＋ 记录问题</button></div>' +
    '<div id="issue-form-wrap"></div><div class="issue-list" id="issue-list"></div></section>' +
    '</div>' +
    '<div id="today-follow" hidden></div>' +
    '<div id="today-detail" hidden></div>' +
    '</div></div></div>';
  updateToday();
}
function updateToday() {
  var d = ui.date, c = countsOf(d);
  var isToday = d === todayKey();
  $('#day-label').textContent = fmtLong(d);
  $('#day-wd').textContent = weekday(d);
  $('#day-badge').hidden = !isToday;
  var bf = $('#day-backfill'); if (bf) { bf.hidden = isToday; bf.textContent = ' · 补记'; }
  $('#day-today').hidden = isToday;
  $('#day-bar').style.width = (c.total ? Math.round(c.done / c.total * 100) : 0) + '%';
  $('#day-count').textContent = c.total ? (c.done + '/' + c.total + ' 已完成') : '暂无待办';
  var open = [], done = [];
  tasksOf(d).forEach(function (t) { if (t.done) done.push(t); else open.push(t); });
  var openLive = open.filter(function (t) { return !t.carried; });
  var carriedAway = open.filter(function (t) { return t.carried; });
  $('#open-count').textContent = (c.open ? c.open + ' 项未完成' : '') + (c.carried ? (c.open ? ' · ' : '') + c.carried + ' 项已顺延' : '');
  $('#open-blank').hidden = open.length > 0;
  reconcile($('#task-list'), openLive.concat(carriedAway), function (t) { return t.id; },
    function (t) { return taskNode(t, d); }, function (node, t) { return updateTaskNode(node, t, d); });
  $('#done-sec').hidden = done.length === 0;
  $('#done-count').textContent = done.length ? done.length + ' 项' : '';
  $('#done-toggle').textContent = ui.showDone ? '收起' : '展开';
  $('#done-list').hidden = !ui.showDone;
  reconcile($('#done-list'), done, function (t) { return t.id; },
    function (t) { return taskNode(t, d); }, function (node, t) { return updateTaskNode(node, t, d); });
  var note = $('#note-input');
  if (document.activeElement !== note) note.value = dayOf(d).note || '';
  $('#issue-count').textContent = c.issues ? c.issues + ' 条' : '';
  renderIssueList(d);
}
function updateTaskNode(node, t, date) {
  var fresh = taskNode(t, date);
  node.className = fresh.className;
  node.innerHTML = fresh.innerHTML;
  node.querySelector('.task-text').textContent = t.text;
}
function renderIssueList(date) {
  var list = $('#issue-list');
  var issues = issuesOf(date);
  if (!issues.length) { list.innerHTML = '<div class="blank">还没有记录问题。发现问题时点右上角「记录问题」。</div>'; return; }
  list.innerHTML = issues.map(function (i) {
    var shots = (i.images || []).slice(0, 6).map(function (im) {
      return '<img data-img="' + esc(im.id) + '" alt="截图" title="点击放大">';
    }).join('');
    return '<div class="issue-row" data-kind="issue" data-id="' + esc(i.id) + '" data-date="' + esc(date) + '">' +
      '<div class="issue-main"><div class="issue-head">' +
      '<span class="tag ' + (issueStatus(i) === 'open' ? 'warn' : (issueStatus(i) === 'resolved' ? 'ok' : '')) + '">' + issueStatusLabel(issueStatus(i)) + '</span>' +
      (i.project ? '<span class="tag accent">' + esc(i.project) + '</span>' : '') +
      (i.owner ? '<span class="muted">' + esc(i.owner) + '</span>' : '') +
      '<span class="muted">' + fmtDateTime(i.createdAt) + '</span></div>' +
      '<div class="issue-content">' + esc(i.content || '（无内容）') + '</div>' +
      (shots ? '<div class="issue-shots">' + shots + '</div>' : '') + '</div>' +
      '<div class="issue-actions"><button type="button" class="icon-btn danger" data-act="delete-issue" title="删除">' + ICON.trash + '</button></div></div>';
  }).join('');
  hydrateImages(list);
}
function followRow(e) {
  var i = e.issue;
  return '<div class="follow-row" data-follow-date="' + esc(e.date) + '" data-follow-id="' + esc(i.id) + '">' +
    '<div class="follow-main"><div class="follow-head">' +
    (i.project ? '<span class="tag accent">' + esc(i.project) + '</span>' : '<span class="tag">未填项目</span>') +
    (i.owner ? '<span class="muted">' + esc(i.owner) + '</span>' : '') +
    '<span class="tag ' + (e.status === 'open' ? 'warn' : (e.status === 'resolved' ? 'ok' : '')) + '">' + issueStatusLabel(e.status) + '</span></div>' +
    '<div class="follow-text">' + esc(String(i.content || '（无内容）').slice(0, 90)) + '</div>' +
    '<div class="follow-meta">记录日 ' + fmtLong(e.date) + '</div></div>' +
    '<div class="follow-actions">' +
    (e.status === 'legacy' ? '<button type="button" class="btn" data-follow-act="open">标为待跟进</button>' : '') +
    (e.status === 'resolved' ? '' : '<button type="button" class="btn" data-follow-act="resolved">已解决</button>') +
    '</div></div>';
}
function renderFollowUp() {
  var box = $('#today-follow');
  if (!box) return;
  var all = issuesAll();
  var open = all.filter(function (e) { return e.status === 'open'; }).reverse();
  var legacy = all.filter(function (e) { return e.status === 'legacy'; }).reverse();
  var html = '<div class="sec-head"><h2>全部待跟进</h2><span class="sec-count">' + open.length + ' 条</span><span class="spacer"></span>' +
    '<button type="button" class="ghost" id="follow-back">返回</button></div>' +
    '<div class="follow-note">只统计标为「待跟进」的问题；历史记录标为「未分类」，不计入欠账。</div>';
  html += open.length ? '<div class="follow-list">' + open.map(followRow).join('') + '</div>' : '<div class="blank">没有待跟进的问题。</div>';
  if (legacy.length) html += '<div class="sec-head"><h2>未分类</h2><span class="sec-count">' + legacy.length + ' 条</span></div><div class="follow-list">' + legacy.map(followRow).join('') + '</div>';
  box.innerHTML = html;
}
function showIssueForm() {
  var wrap = $('#issue-form-wrap');
  if (!wrap) return;
  wrap.innerHTML = '<form class="issue-form" id="issue-form">' +
    '<div class="row"><input class="input" id="issue-project" maxlength="200" placeholder="涉及项目">' +
    '<input class="input" id="issue-owner" maxlength="100" placeholder="责任人"></div>' +
    '<textarea class="textarea" id="issue-content" rows="3" maxlength="2000" placeholder="问题内容"></textarea>' +
    '<div class="actions"><button type="button" class="btn ghost" id="issue-cancel">取消</button>' +
    '<button type="submit" class="btn primary" id="issue-save">保存</button></div></form>';
  $('#issue-project').focus();
}

/* ===================== 渲染：月度回顾 ===================== */
function monthCells(mk) {
  var p = mk.split('-'), y = +p[0], m = +p[1];
  var lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  var cells = [];
  var start = new Date(y, m - 1, 1 - lead);
  var total = lead + monthDays(mk);
  var rows = Math.ceil(total / 7) * 7;
  for (var i = 0; i < rows; i++) {
    var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    var k = keyOf(d);
    var c = countsOf(k);
    cells.push({ date: k, inMonth: k.slice(0, 7) === mk, c: c, day: dayOf(k) });
  }
  return cells;
}
function monthStats(mk) {
  var days = 0, tasks = 0, done = 0, issues = 0, carried = 0;
  dayKeys().forEach(function (k) {
    if (k.slice(0, 7) !== mk) return;
    var c = countsOf(k);
    if (c.all || c.issues || (dayOf(k).note || '').length) days++;
    tasks += c.total; done += c.done; issues += c.issues; carried += c.carried;
  });
  return { days: days, tasks: tasks, done: done, issues: issues, carried: carried, rate: tasks ? Math.round(done / tasks * 100) : 0 };
}
function monthDoneEntries(mk) {
  return doneTasksAll().filter(function (e) { return e.doneKey.slice(0, 7) === mk; });
}
function monthDoneByDay(mk) {
  var map = {}, order = [];
  monthDoneEntries(mk).forEach(function (e) {
    if (!map[e.doneKey]) { map[e.doneKey] = []; order.push(e.doneKey); }
    map[e.doneKey].push(e);
  });
  order.sort();
  return { map: map, order: order };
}
function buildMonthDoneSheet(mk) {
  var rows = monthDoneEntries(mk).map(function (e) {
    return [e.doneKey, weekday(e.doneKey), e.time || '', e.task.text, e.date, e.task.from || '', (e.task.images || []).length];
  });
  rows.sort(function (a, b) { return a[0] + ' ' + (a[2] || '00:00') < b[0] + ' ' + (b[2] || '00:00') ? 1 : -1; });
  return {
    name: '本月完成',
    cols: [
      { t: '完成日期', w: 12, k: 'c' }, { t: '星期', w: 7, k: 'c' }, { t: '完成时间', w: 10, k: 'c' },
      { t: '内容', w: 50, k: 't' }, { t: '记录日期', w: 12, k: 'c' }, { t: '来自', w: 12, k: 'c' }, { t: '图片数', w: 10, k: 'n' }
    ],
    rows: rows
  };
}
function mountMonth() {
  mounted = 'month';
  $('#view').scrollTop = 0;
  $('#view').innerHTML =
    '<div class="view-inner wide">' +
    '<div class="month-head"><button type="button" class="icon-btn" id="month-prev" title="上个月（[）">' + ICON.left + '</button>' +
    '<h1 id="month-label"></h1>' +
    '<button type="button" class="icon-btn" id="month-next" title="下个月（]）">' + ICON.right + '</button>' +
    '<button type="button" class="ghost" id="month-today">回到本月</button>' +
    '<span class="spacer"></span>' +
    '<button type="button" class="ghost" id="month-export">导出本月 Excel</button>' +
    '<button type="button" class="ghost" id="month-export-done">导出本月完成清单</button></div>' +
    '<div class="mode-switch" id="month-modes"></div>' +
    '<div id="month-body"></div>' +
    '</div>';
  updateMonth();
}
function updateMonth() {
  var mk = ui.month;
  $('#month-label').textContent = (+mk.slice(0, 4)) + '年' + (+mk.slice(5, 7)) + '月';
  var mode = ui.monthMode === 'record' ? 'record' : 'done';
  $('#month-modes').innerHTML =
    '<button type="button" class="mode-btn' + (mode === 'done' ? ' is-active' : '') + '" data-month-mode="done">本月完成 ' + monthDoneEntries(mk).length + '</button>' +
    '<span class="mode-sep">｜</span>' +
    '<button type="button" class="mode-btn' + (mode === 'record' ? ' is-active' : '') + '" data-month-mode="record">按记录日看</button>';
  if (mode === 'record') renderMonthRecord(mk); else renderMonthDone(mk);
}
function renderMonthDone(mk) {
  var body = $('#month-body');
  if (!body) return;
  if (!body.querySelector('#cal')) body.innerHTML = '<div class="month-grid"><div class="cal is-compact" id="cal"></div><div class="month-list" id="month-list"></div></div>';
  var cells = monthCells(mk), today = todayKey(), byDay = monthDoneByDay(mk);
  if (ui.selectedDay && ui.selectedDay.slice(0, 7) !== mk) ui.selectedDay = '';
  var html = '<div class="cal-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div><div class="cal-cells">';
  cells.forEach(function (c) {
    var doneN = (byDay.map[c.date] || []).length;
    var cls = 'cal-cell is-compact' + (c.inMonth ? '' : ' is-outside') + (c.date === today ? ' is-today' : '') + (c.date === ui.selectedDay ? ' is-selected' : '');
    html += '<button type="button" class="' + cls + '" data-date="' + c.date + '">' +
      '<span class="cal-top"><span class="cal-num">' + (+c.date.slice(8)) + '</span>' +
      (c.c.issues ? '<span class="cal-flag" title="问题 ' + c.c.issues + ' 条">问题</span>' : '') + '</span>' +
      '<span class="cal-done' + (doneN ? '' : ' is-zero') + '">' + (doneN ? doneN + ' 完成' : '—') + '</span></button>';
  });
  $('#cal').innerHTML = html + '</div>';
  var list = byDay.order.length ? byDay.order.map(function (k) {
    var items = byDay.map[k];
    return '<div class="ml-day' + (k === ui.selectedDay ? ' is-selected' : '') + '" data-ml-date="' + k + '">' +
      '<div class="ml-head"><b>' + fmtLong(k) + '</b><span class="muted">' + weekday(k) + '</span><span class="tag ok">' + items.length + ' 项</span></div>' +
      items.map(function (e) {
        return '<div class="ml-item" data-kind="task" data-id="' + esc(e.task.id) + '" data-date="' + esc(e.date) + '">' +
          '<span class="ml-time">' + (e.time || '—') + '</span><span class="ml-text">' + esc(e.task.text) + '</span>' +
          (e.date !== k ? '<span class="ml-src">记录于 ' + fmtShort(e.date) + '</span>' : '') +
          (e.task.from ? '<span class="ml-src">来自 ' + fmtShort(e.task.from) + '</span>' : '') + '</div>';
      }).join('') + '</div>';
  }).join('') : '<div class="blank">这个月还没有完成的事项。</div>';
  $('#month-list').innerHTML = list;
}
function renderMonthRecord(mk) {
  var body = $('#month-body');
  if (!body) return;
  if (!body.querySelector('#month-stats')) body.innerHTML = '<div class="stats" id="month-stats"></div><div class="month-grid"><div class="cal" id="cal"></div><div class="day-panel" id="day-panel"></div></div>';
  var s = monthStats(mk);
  $('#month-stats').innerHTML =
    '<div class="stat"><b>' + s.days + '</b><span>天有记录</span></div>' +
    '<div class="stat"><b>' + s.tasks + '</b><span>待办事项</span><div class="sub">已顺延 ' + s.carried + ' 项</div></div>' +
    '<div class="stat"><b>' + s.done + '</b><span>已完成</span></div>' +
    '<div class="stat"><b>' + s.rate + '%</b><span>完成率</span><div class="sub">问题 ' + s.issues + ' 条</div></div>';
  var cells = monthCells(mk);
  var today = todayKey();
  if (!ui.selectedDay || ui.selectedDay.slice(0, 7) !== mk) {
    var withData = cells.filter(function (c) { return c.inMonth && (c.c.all || c.c.issues); }).map(function (c) { return c.date; });
    ui.selectedDay = withData.length ? withData[withData.length - 1] : (today.slice(0, 7) === mk ? today : mk + '-01');
  }
  var html = '<div class="cal-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div><div class="cal-cells">';
  cells.forEach(function (c) {
    var cls = 'cal-cell' + (c.inMonth ? '' : ' is-outside') + (c.date === today ? ' is-today' : '') + (c.date === ui.selectedDay ? ' is-selected' : '');
    var tasks = c.day.tasks || [];
    var order = tasks.filter(function (t) { return t.done; }).concat(tasks.filter(function (t) { return !t.done; }));
    var preview = order.slice(0, 2).map(function (t) {
      return '<span class="cal-line' + (t.done ? ' done' : '') + '">' + esc(t.text) + '</span>';
    }).join('');
    var more = order.length > 2 ? '<span class="cal-more">+' + (order.length - 2) + ' 项</span>' : '';
    html += '<button type="button" class="' + cls + '" data-date="' + c.date + '">' +
      '<span class="cal-top"><span class="cal-num">' + (+c.date.slice(8)) + '</span>' +
      (c.c.total ? '<span class="cal-count">' + c.c.done + '/' + c.c.total + '</span>' : (c.c.issues ? '<span class="cal-count">问题 ' + c.c.issues + '</span>' : '')) + '</span>' +
      (c.c.total ? '<span class="cal-bar"><i style="width:' + Math.round(c.c.done / c.c.total * 100) + '%"></i></span>' : '') +
      preview + more + '</button>';
  });
  html += '</div>';
  $('#cal').innerHTML = html;
  renderDayPanel();
}
function renderDayPanel() {
  var k = ui.selectedDay, c = countsOf(k), d = dayOf(k);
  var tasks = (d.tasks || []).slice().sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0); });
  var html = '<h3>' + fmtLong(k) + ' · ' + weekday(k) + '</h3>' +
    '<div class="sub">' + (c.total ? '完成 ' + c.done + '/' + c.total : '没有待办') + (c.issues ? ' · 问题 ' + c.issues + ' 条' : '') + '</div>';
  if (d.note) html += '<div class="pnote">' + esc(d.note) + '</div>';
  if (tasks.length) {
    html += '<div class="plist">' + tasks.map(function (t) {
      return '<div class="pitem' + (t.done ? ' is-done' : '') + '" data-pick="' + esc(t.id) + '" data-date="' + esc(k) + '">' +
        '<span class="dot"></span><span class="txt">' + esc(t.text) + '</span></div>';
    }).join('') + '</div>';
  } else if (!d.note && !c.issues) {
    html += '<div class="blank">这一天没有记录。</div>';
  }
  (d.issues || []).forEach(function (i) {
    html += '<div class="pissue">' + (i.project ? '<b>' + esc(i.project) + '</b> ' : '') + (i.owner ? esc(i.owner) + '：' : '') + esc(i.content || '') + '</div>';
  });
  html += '<button type="button" class="btn" id="day-open">进入这一天</button>';
  $('#day-panel').innerHTML = html;
}

/* ===================== 渲染：完成时间线 ===================== */
function mountTimeline() {
  mounted = 'timeline';
  $('#view').scrollTop = 0;
  $('#view').innerHTML =
    '<div class="view-inner">' +
    '<div class="tl-head-bar"><div class="chips" id="tl-chips"></div></div>' +
    '<div id="tl-list"></div></div>';
  updateTimeline();
}
function updateTimeline() {
  var all = doneTasksAll();
  var thisM = monthOf(todayKey()), lastM = addMonths(thisM, -1);
  var custom = ui.tlMonth !== 'all' && ui.tlMonth !== thisM && ui.tlMonth !== lastM;
  var chips = '<button type="button" class="chip' + (ui.tlMonth === 'all' ? ' is-active' : '') + '" data-tl-month="all">全部</button>' +
    '<button type="button" class="chip' + (ui.tlMonth === thisM ? ' is-active' : '') + '" data-tl-month="' + thisM + '">本月</button>' +
    '<button type="button" class="chip' + (ui.tlMonth === lastM ? ' is-active' : '') + '" data-tl-month="' + lastM + '">上月</button>' +
    '<label class="chip is-pick' + (custom ? ' is-active' : '') + '">选月份<input type="month" id="tl-pick" value="' + esc(custom ? ui.tlMonth : '') + '"></label>';
  $('#tl-chips').innerHTML = chips;
  var list = all.filter(function (e) { return ui.tlMonth === 'all' || e.doneKey.slice(0, 7) === ui.tlMonth; });
  list.sort(function (a, b) {
    var ka = a.doneKey + ' ' + (a.time || '00:00'), kb = b.doneKey + ' ' + (b.time || '00:00');
    return kb < ka ? -1 : (kb > ka ? 1 : 0);
  });
  if (!list.length) { $('#tl-list').innerHTML = '<div class="blank">这个范围内还没有完成的事项。</div>'; return; }
  var groups = [], cur = null;
  list.forEach(function (e) {
    if (!cur || cur.key !== e.doneKey) { cur = { key: e.doneKey, items: [] }; groups.push(cur); }
    cur.items.push(e);
  });
  $('#tl-list').innerHTML = groups.map(function (g) {
    var head = '<div class="tl-head"><span class="tl-date">' + fmtLong(g.key) + '</span><span class="tl-wd">' + weekday(g.key) + '</span>' +
      (g.items.length >= 3 ? '<span class="tag ok">集中完成</span>' : '') +
      '<span class="tl-count">完成 ' + g.items.length + ' 项</span></div>';
    var prevTime = null;
    var items = g.items.map(function (e) {
      var t = e.task;
      var showTime = e.time !== prevTime;
      prevTime = e.time;
      return '<div class="tl-item' + (showTime ? '' : ' is-same-minute') + '" data-kind="task" data-id="' + esc(t.id) + '" data-date="' + esc(e.date) + '">' +
        '<span class="tl-time">' + (showTime ? (e.time || '—') : '') + '</span><span class="tl-dot"></span>' +
        '<div class="tl-body"><div class="tl-text">' + esc(t.text) + '</div>' +
        (t.from ? '<div class="tl-meta">来自 ' + fmtShort(t.from) + '</div>' : '') + '</div>' +
        (e.date !== g.key ? '<span class="tl-src">记录于 ' + fmtShort(e.date) + '</span>' : '') + '</div>';
    }).join('');
    return '<div class="tl-group">' + head + '<div class="tl-items">' + items + '</div></div>';
  }).join('');
}

/* ===================== 渲染：待办 ===================== */
function mountOpen() {
  mounted = 'open';
  $('#view').scrollTop = 0;
  $('#view').innerHTML = '<div class="view-inner"><div id="open-list"></div></div>';
  updateOpen();
}
function moveTaskTo(date, id, target) {
  if (!target || target === date) return;
  var d = dayOf(date), i = d.tasks.findIndex(function (x) { return x.id === id; });
  if (i < 0) return;
  var t = d.tasks.splice(i, 1)[0];
  dayOf(target, true).tasks.push(t);
  if (ui.selected && ui.selected.id === id) ui.selected = { kind: 'task', date: target, id: id };
  changed();
  toast('已移到 ' + fmtShort(target), '撤销', function () {
    var cur = dayOf(target), k = cur.tasks.findIndex(function (x) { return x.id === id; });
    if (k < 0) return;
    var back = cur.tasks.splice(k, 1)[0];
    var orig = dayOf(date, true);
    orig.tasks.splice(Math.min(i, orig.tasks.length), 0, back);
    if (ui.selected && ui.selected.id === id) ui.selected = { kind: 'task', date: date, id: id };
    changed();
  });
}
function updateOpen() {
  var all = openTasksAll();
  var box = $('#open-list');
  if (!box) return;
  if (!all.length) { box.innerHTML = '<div class="blank">没有未完成的待办。</div>'; return; }
  var today = todayKey(), tomorrow = addDays(today, 1);
  var groups = [
    { key: 'today', title: '今天', sub: fmtLong(today), items: [] },
    { key: 'past', title: '此前未完', sub: '早于今天', items: [] },
    { key: 'future', title: '以后', sub: '晚于今天', items: [] }
  ];
  all.forEach(function (e) {
    if (e.date === today) groups[0].items.push(e);
    else if (e.date < today) groups[1].items.push(e);
    else groups[2].items.push(e);
  });
  box.innerHTML = groups.map(function (g) {
    return '<div class="open-group"><div class="open-head"><b>' + g.title + '</b><span>' + g.sub + '</span>' +
      '<span class="tag">' + g.items.length + ' 项</span></div>' +
      '<div class="task-list" data-open-group="' + g.key + '"></div>' +
      (g.items.length ? '' : '<div class="blank">这一组没有待办。</div>') + '</div>';
  }).join('');
  groups.forEach(function (g) {
    var list = $('[data-open-group="' + g.key + '"]');
    if (!list) return;
    g.items.forEach(function (e) {
      var row = taskNode(e.task, e.date);
      list.appendChild(row);
      var moves = [];
      if (e.date !== today) moves.push({ act: 'today', label: '移到今天 ' + fmtShort(today) });
      if (e.date !== tomorrow) moves.push({ act: 'tomorrow', label: '排到明天 ' + fmtShort(tomorrow) });
      if (!moves.length) return;
      var mv = document.createElement('div');
      mv.className = 'task-move';
      mv.innerHTML = moves.map(function (m) {
        return '<button type="button" class="btn is-mini" data-move="' + m.act + '" data-move-date="' + esc(e.date) + '" data-move-id="' + esc(e.task.id) + '">' + m.label + '</button>';
      }).join('');
      list.appendChild(mv);
    });
  });
}

/* ===================== 渲染：备忘录 ===================== */
function memoMask(content) {
  var s = String(content || '');
  if (!s.trim()) return '（空）';
  var lines = s.split('\n').length;
  return '••••••••　共 ' + s.length + ' 个字' + (lines > 1 ? ' · ' + lines + ' 行' : '');
}
function mountMemo() {
  mounted = 'memo';
  $('#view').scrollTop = 0;
  $('#view').innerHTML =
    '<div class="view-inner">' +
    '<div class="memo-head"><div><h1>备忘录</h1><p class="memo-hint">内容明文保存在本机</p></div>' +
    '<button type="button" class="btn primary" id="memo-new">＋ 新建备忘录</button></div>' +
    '<div id="memo-form-wrap"></div>' +
    '<div class="memo-list" id="memo-list"></div></div>';
  updateMemo();
}
function updateMemo() {
  var box = $('#memo-list');
  if (!box) return;
  var list = memos();
  if (!list.length) {
    box.innerHTML = '<div class="blank">还没有备忘录。点右上角「新建备忘录」记第一条。</div>';
    return;
  }
  box.innerHTML = list.map(function (m) {
    var open = ui.memoOpen === m.id, editing = ui.memoEdit === m.id;
    return '<div class="memo-row' + (open ? ' is-open' : '') + (editing ? ' is-editing' : '') + '" data-id="' + esc(m.id) + '">' +
      '<div class="memo-main">' +
      '<div class="memo-title">' + esc(m.title || '未命名备忘录') + '</div>' +
      (open ? '<pre class="memo-full">' + esc(m.content) + '</pre>' : '<div class="memo-preview">' + memoMask(m.content) + '</div>') +
      '<div class="memo-meta">更新于 ' + fmtDateTime(m.updatedAt || m.createdAt) + '</div>' +
      '</div>' +
      '<div class="memo-actions">' +
      '<button type="button" class="ghost" data-memo-act="toggle">' + (open ? '隐藏' : '显示') + '</button>' +
      '<button type="button" class="ghost" data-memo-act="copy">复制</button>' +
      '<button type="button" class="icon-btn" data-memo-act="edit" title="编辑">' + ICON.edit + '</button>' +
      '<button type="button" class="icon-btn danger" data-memo-act="delete" title="删除">' + ICON.trash + '</button>' +
      '</div></div>';
  }).join('');
}
function showMemoForm(id) {
  var wrap = $('#memo-form-wrap');
  if (!wrap) return;
  var m = id ? findMemo(id) : null;
  ui.memoEdit = id || 'new';
  wrap.innerHTML = '<form class="memo-form" id="memo-form" autocomplete="off">' +
    '<input class="input" id="memo-title" maxlength="120" placeholder="标题 / 名称（例如：某个网站的账号）">' +
    '<textarea class="textarea" id="memo-content" rows="7" maxlength="20000" placeholder="内容：账号、密码、网址、备注…"></textarea>' +
    '<div class="actions"><span class="memo-hint">Ctrl+Enter 保存 · Esc 取消</span><span class="spacer"></span>' +
    '<button type="button" class="btn ghost" id="memo-cancel">取消</button>' +
    '<button type="submit" class="btn primary" id="memo-save">保存</button></div></form>';
  $('#memo-title').value = m ? m.title : '';
  $('#memo-content').value = m ? m.content : '';
  updateMemo();
  var t = $('#memo-title'); if (t) t.focus();
}
function cancelMemoForm() {
  ui.memoEdit = '';
  var wrap = $('#memo-form-wrap'); if (wrap) wrap.innerHTML = '';
  updateMemo();
}
function saveMemoForm() {
  var t = $('#memo-title'), c = $('#memo-content');
  if (!t || !c) return;
  var title = t.value, content = c.value;
  if (!String(title).trim() && !String(content).trim()) { toast('标题和内容不能都是空的'); return; }
  var mode = ui.memoEdit;
  ui.memoEdit = '';
  var wrap = $('#memo-form-wrap'); if (wrap) wrap.innerHTML = '';
  if (mode === 'new') { if (addMemo(title, content)) toast('已添加备忘录'); }
  else if (mode) { if (saveMemo(mode, title, content)) toast('已保存修改'); }
}

/* ===================== 详情面板 ===================== */
// 只有「待办」的详情替换右栏；问题记录仍用右侧滑出面板，右栏列表保持可见
function inSide() {
  return !!ui.selected && ui.selected.kind === 'task' && ui.view === 'today' &&
    !!(window.matchMedia && window.matchMedia('(min-width: 1080px)').matches) && !!$('#today-detail');
}
function sideHost() { return inSide() ? $('#today-detail') : null; }
function syncSide() {
  var side = $('#today-detail'), def = $('#today-side-default'), fol = $('#today-follow');
  if (!side || !def || !fol) return;
  var hasSel = inSide();
  side.hidden = !hasSel;
  if (!hasSel) side.innerHTML = '';
  def.hidden = hasSel || !!ui.followUp;
  fol.hidden = hasSel || !ui.followUp;
  if (!hasSel && ui.followUp) renderFollowUp();
}
function renderDetail() {
  var app = $('#app'), panel = $('#detail'), sel = ui.selected;
  var side = sideHost();
  var host = side || panel;
  if (!sel) { app.classList.remove('has-detail'); panel.hidden = true; panel.innerHTML = ''; syncSide(); return; }
  var t = sel.kind === 'task' ? findTask(sel.date, sel.id) : null;
  var i = sel.kind === 'issue' ? findIssue(sel.date, sel.id) : null;
  if (!t && !i) { ui.selected = null; app.classList.remove('has-detail'); panel.hidden = true; panel.innerHTML = ''; syncSide(); return; }
  if (side) { panel.hidden = true; panel.innerHTML = ''; app.classList.remove('has-detail'); }
  else { app.classList.add('has-detail'); panel.hidden = false; }
  syncSide();
  if (t) {
    var taskShots = (t.images || []).map(function (im) {
      return '<div class="shot"><img data-img="' + esc(im.id) + '" alt="截图"><button type="button" data-del-img="' + esc(im.id) + '" title="删除这张图">✕</button></div>';
    }).join('');
    host.innerHTML =
      '<div class="detail-head"><span class="kind">待办 · ' + fmtLong(sel.date) + '</span><span class="spacer"></span>' +
      '<button type="button" class="icon-btn" id="detail-close" title="关闭（Esc）">' + ICON.close + '</button></div>' +
      '<div class="detail-body">' +
      '<div class="field"><label>内容</label><textarea class="textarea" id="d-text" rows="3" maxlength="500"></textarea></div>' +
      '<div class="field"><label>记录日期</label><input type="date" class="input" id="d-date" value="' + esc(sel.date) + '"></div>' +
      '<div class="field"><label>状态</label><div class="muted">' +
      (t.done ? '已完成 · ' + (t.doneAt ? fmtDateTime(t.doneAt) : '未记录时间') : (t.carried ? '已顺延到 ' + fmtShort(t.carried) : '未完成')) +
      (t.from ? ' · 来自 ' + fmtShort(t.from) : '') + '</div></div>' +
      '<div class="detail-actions">' +
      '<button type="button" class="btn primary" id="d-toggle">' + (t.done ? '撤销完成' : '标记完成') + '</button>' +
      (t.done || t.carried ? '' : '<button type="button" class="btn" id="d-carry">顺延到明天</button>') +
      '<button type="button" class="btn danger" id="d-delete">删除</button></div>' +
      '<div class="field"><label>顺延到指定日期</label><div style="display:flex;gap:8px">' +
      '<input type="date" class="input" id="d-carry-date"><button type="button" class="btn" id="d-carry-go">顺延</button></div></div>' +
      '<div class="field"><label>图片（可粘贴截图）</label><div class="shots">' + taskShots +
      '<button type="button" class="shot-add" id="d-add-img">＋ 添加</button></div>' +
      '<input type="file" id="d-file" accept="image/*" multiple hidden></div>' +
      '</div>';
    $('#d-text').value = t.text;
    hydrateImages(host);
  } else {
    var shots = (i.images || []).map(function (im) {
      return '<div class="shot"><img data-img="' + esc(im.id) + '" alt="截图"><button type="button" data-del-img="' + esc(im.id) + '" title="删除这张图">✕</button></div>';
    }).join('');
    host.innerHTML =
      '<div class="detail-head"><span class="kind">问题记录 · ' + fmtLong(sel.date) + '</span><span class="spacer"></span>' +
      '<button type="button" class="icon-btn" id="detail-close" title="关闭（Esc）">' + ICON.close + '</button></div>' +
      '<div class="detail-body">' +
      '<div class="field"><label>涉及项目</label><input class="input" id="d-project" maxlength="200"></div>' +
      '<div class="field"><label>责任人</label><input class="input" id="d-owner" maxlength="100"></div>' +
      '<div class="field"><label>问题内容</label><textarea class="textarea" id="d-content" rows="5" maxlength="2000"></textarea></div>' +
      '<div class="field"><label>图片（可粘贴截图）</label><div class="shots">' + shots +
      '<button type="button" class="shot-add" id="d-add-img">＋ 添加</button></div>' +
      '<input type="file" id="d-file" accept="image/*" multiple hidden></div>' +
      '<div class="detail-actions"><button type="button" class="btn danger" id="d-delete">删除这条记录</button></div>' +
      '</div>';
    $('#d-project').value = i.project || '';
    $('#d-owner').value = i.owner || '';
    $('#d-content').value = i.content || '';
    hydrateImages(host);
  }
}

/* ===================== 选中与导航 ===================== */
function applySelection() {
  $$('.is-selected').forEach(function (n) { n.classList.remove('is-selected'); });
  var s = ui.selected; if (!s) return;
  var row = $('.task-row[data-id="' + s.id + '"], .issue-row[data-id="' + s.id + '"], .tl-item[data-id="' + s.id + '"]');
  if (row) row.classList.add('is-selected');
}
function select(kind, date, id) {
  ui.selected = { kind: kind, date: date, id: id };
  applySelection();
  renderDetail();
}
function selectableRows() { return $$('#view .task-row, #view .issue-row, #view .tl-item'); }
function moveSelection(dir) {
  var rows = selectableRows();
  if (!rows.length) return;
  var i = rows.findIndex(function (r) { return r.classList.contains('is-selected'); });
  i = i < 0 ? (dir > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + dir));
  var r = rows[i];
  select(r.dataset.kind || 'task', r.dataset.date, r.dataset.id);
}
function go(view) {
  if (ui.view === view) return;
  ui.view = view;
  ui.followUp = false;
  var v = $('#view');
  v.scrollTop = 0;
  if (view === 'today') mountToday();
  else if (view === 'month') mountMonth();
  else if (view === 'timeline') mountTimeline();
  else if (view === 'open') mountOpen();
  else if (view === 'memo') mountMemo();
  renderNav(); renderTopbar(); applySelection(); renderDetail();
}
function setDate(date) {
  saveDraft();
  ui.date = date;
  ui.month = monthOf(date);
  ui.followUp = false;
  if (ui.selected && ui.selected.date !== date) ui.selected = null;
  if (ui.view !== 'today') { ui.view = 'today'; mountToday(); }
  else updateToday();
  restoreDraft();
  renderNav(); renderMini(); renderTopbar(); applySelection(); renderDetail();
}
function setMonth(mk) {
  ui.month = mk;
  ui.selectedDay = '';
  if (ui.view === 'month') updateMonth();
  renderMini();
}

/* ===================== 导出 / 备份 / 恢复 ===================== */
var lastExport = null, lastBackup = null, lastRestore = null;

function fmtFull(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return keyOf(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function stamp() {
  var d = new Date();
  return keyOf(d) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}
function taskStatus(t) { return t.done ? '已完成' : (t.carried ? '已顺延' : '未完成'); }
function taskLines(list) {
  return list.map(function (t) {
    var s = '【' + taskStatus(t) + '】' + t.text;
    if (!t.done && t.carried) s += '（顺延到 ' + t.carried + '）';
    return s;
  }).join('\n');
}
function issueLines(list) {
  return list.map(function (i) {
    return (i.project || '（未填项目）') + (i.owner ? '｜' + i.owner : '') + '：' + (i.content || '');
  }).join('\n');
}
function imageCountOf(list) {
  var n = 0;
  (list || []).forEach(function (e) { n += (e.images || []).length; });
  return n;
}
function dayHasData(k) {
  var d = dayOf(k), c = countsOf(k);
  return !!(c.all || c.issues || (d.note || '').length || imageCountOf(d.tasks) + imageCountOf(d.issues));
}
function dayTaskOrder(d) {
  return (d.tasks || []).slice().sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0); });
}
function buildMonthSheet(mk) {
  var rows = [];
  dayKeys().forEach(function (k) {
    if (k.slice(0, 7) !== mk || !dayHasData(k)) return;
    var d = dayOf(k), c = countsOf(k);
    rows.push([
      k, weekday(k), taskLines(dayTaskOrder(d)),
      c.total, c.done, c.total - c.done, c.carried,
      c.total ? c.done / c.total : '',
      issueLines(d.issues), d.note || ''
    ]);
  });
  return {
    name: '月度回顾',
    cols: [
      { t: '日期', w: 12, k: 'c' }, { t: '星期', w: 7, k: 'c' }, { t: '待办事项', w: 46, k: 't' },
      { t: '待办数', w: 10, k: 'n' }, { t: '已完成', w: 10, k: 'n' }, { t: '未完成', w: 10, k: 'n' },
      { t: '已顺延', w: 10, k: 'n' }, { t: '完成率', w: 11, k: 'p' }, { t: '问题', w: 30, k: 't' }, { t: '小结', w: 40, k: 't' }
    ],
    rows: rows
  };
}
function buildAllSheets() {
  var dayRows = [], taskRows = [], doneRows = [], issueRows = [], memoRows = [];
  dayKeys().forEach(function (k) {
    var d = dayOf(k), c = countsOf(k);
    if (dayHasData(k)) dayRows.push([k, weekday(k), c.total, c.done, c.total - c.done, c.carried, c.issues, imageCountOf(d.tasks) + imageCountOf(d.issues), d.note || '']);
    (d.tasks || []).forEach(function (t) {
      taskRows.push([k, weekday(k), t.text, taskStatus(t), t.carried || '', t.from || '', fmtFull(t.createdAt), (t.images || []).length]);
      if (t.done) {
        var dk = t.doneAt ? localKey(t.doneAt) : k;
        var tm = t.doneAt ? fmtTime(t.doneAt) : '';
        doneRows.push([dk, weekday(dk), tm, t.text, k, t.from || '', (t.images || []).length, dk + ' ' + (tm || '00:00')]);
      }
    });
    (d.issues || []).forEach(function (i) {
      issueRows.push([k, weekday(k), i.project || '', i.owner || '', i.content || '', fmtFull(i.createdAt), (i.images || []).length]);
    });
  });
  doneRows.sort(function (a, b) { return a[7] < b[7] ? 1 : (a[7] > b[7] ? -1 : 0); });
  doneRows = doneRows.map(function (r) { return r.slice(0, 7); });
  memos().forEach(function (m) {
    memoRows.push([m.title || '未命名备忘录', m.content || '', fmtFull(m.createdAt), fmtFull(m.updatedAt || m.createdAt)]);
  });
  return [
    { name: '每天记录', cols: [{ t: '日期', w: 12, k: 'c' }, { t: '星期', w: 7, k: 'c' }, { t: '待办数', w: 10, k: 'n' }, { t: '已完成', w: 10, k: 'n' }, { t: '未完成', w: 10, k: 'n' }, { t: '已顺延', w: 10, k: 'n' }, { t: '问题数', w: 10, k: 'n' }, { t: '图片数', w: 10, k: 'n' }, { t: '小结', w: 50, k: 't' }], rows: dayRows },
    { name: '待办', cols: [{ t: '日期', w: 12, k: 'c' }, { t: '星期', w: 7, k: 'c' }, { t: '待办内容', w: 46, k: 't' }, { t: '状态', w: 10, k: 'c' }, { t: '顺延到', w: 12, k: 'c' }, { t: '来自', w: 12, k: 'c' }, { t: '记录时间', w: 16, k: 'c' }, { t: '图片数', w: 10, k: 'n' }], rows: taskRows },
    { name: '已完成', cols: [{ t: '完成日期', w: 12, k: 'c' }, { t: '星期', w: 7, k: 'c' }, { t: '完成时间', w: 10, k: 'c' }, { t: '内容', w: 50, k: 't' }, { t: '记录日期', w: 12, k: 'c' }, { t: '来自', w: 12, k: 'c' }, { t: '图片数', w: 10, k: 'n' }], rows: doneRows },
    { name: '问题', cols: [{ t: '日期', w: 12, k: 'c' }, { t: '星期', w: 7, k: 'c' }, { t: '涉及项目', w: 22, k: 't' }, { t: '责任人', w: 12, k: 'c' }, { t: '问题内容', w: 50, k: 't' }, { t: '记录时间', w: 16, k: 'c' }, { t: '图片数', w: 10, k: 'n' }], rows: issueRows },
    { name: '备忘录', cols: [{ t: '标题', w: 26, k: 't' }, { t: '内容', w: 60, k: 't' }, { t: '创建时间', w: 16, k: 'c' }, { t: '更新时间', w: 16, k: 'c' }], rows: memoRows }
  ];
}
function openFolder(path) { send('openFolder', path).catch(function () { }); }
function exportFile(kind) {
  var payload;
  if (kind === 'month') payload = { fileName: '月度回顾-' + ui.month + '.xlsx', sheets: [buildMonthSheet(ui.month)] };
  else if (kind === 'monthDone') payload = { fileName: '本月完成清单-' + ui.month + '.xlsx', sheets: [buildMonthDoneSheet(ui.month)] };
  else payload = { fileName: '全部数据-' + stamp() + '.xlsx', sheets: buildAllSheets() };
  return saveNow().then(function (ok) { if (!ok) throw new Error('数据还没保存成功，请先点「未保存 · 重试」。'); return send('exportXlsx', JSON.stringify(payload)); })
    .then(function (res) {
      var r = JSON.parse(res);
      lastExport = { kind: kind, month: ui.month, path: r.path, file: r.file, rows: r.rows, sheets: r.sheets, overwritten: !!r.overwritten };
      showModal('导出完成',
        '文件已保存到：\n' + r.path + '\n\n' +
        '工作表：' + r.sheets + ' 个' + (kind === 'all' ? '（每天记录、待办、已完成、问题、备忘录）' : (kind === 'monthDone' ? '（本月完成清单）' : '（' + (+ui.month.slice(5, 7)) + ' 月月度回顾）')) + '\n' +
        '数据行：' + r.rows + ' 行（不含表头）\n' +
        (r.overwritten ? '同名文件已更新。\n' : '') +
        '生成时间：' + new Date().toLocaleString('zh-CN'),
        [{ label: '打开所在文件夹', run: function () { openFolder(r.path); } }, { label: '知道了', primary: true }]);
    })
    .catch(function (e) { showModal('导出失败', String(e && e.message || e), [{ label: '知道了' }]); });
}
function exportMonth() { return exportFile('month'); }
function exportMonthDone() { return exportFile('monthDone'); }
function runBackup() {
  return saveNow().then(function (ok) { if (!ok) throw new Error('数据还没保存成功，请先点「未保存 · 重试」。'); return send('backup', ''); })
    .then(function (res) {
      var r = JSON.parse(res);
      lastBackup = { path: r.path, file: r.file, images: r.images, bytes: r.bytes };
      showModal('备份完成',
        '备份文件已保存到：\n' + r.path + '\n\n' +
        '内容：全部数据（store.json）和 ' + r.images + ' 张图片。\n' +
        '怎么恢复：打开程序 → 左下角「导出 / 备份」→「从备份恢复…」→ 选中这个文件。',
        [{ label: '打开所在文件夹', run: function () { openFolder(r.path); } }, { label: '知道了', primary: true }]);
    })
    .catch(function (e) { showModal('备份失败', String(e && e.message || e), [{ label: '知道了' }]); });
}
function padWide(s, n) {
  s = String(s);
  var w = 0, i;
  for (i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 2 : 1;
  var sp = '';
  while (w < n) { sp += ' '; w++; }
  return s + sp;
}
function countsTable(cur, bak) {
  var items = [['有记录的天数', 'days'], ['待办事项', 'tasks'], ['已完成', 'done'], ['问题记录', 'issues'], ['图片', 'images'], ['小结', 'notes'], ['备忘录', 'memos']];
  var out = [padWide('', 16) + padWide('当前数据', 12) + '备份数据'];
  items.forEach(function (it) { out.push(padWide(it[0], 16) + padWide(String(cur[it[1]]), 12) + String(bak[it[1]])); });
  return out.join('\n');
}
function runRestore() {
  return saveNow().then(function (ok) { if (!ok) throw new Error('数据还没保存成功，请先点「未保存 · 重试」。'); return send('restorePick', ''); })
    .then(function (res) {
      var r = JSON.parse(res);
      if (r.cancelled) return;
      var incoming;
      try { incoming = JSON.parse(r.store); } catch (e) { throw new Error('这个备份文件里的数据无法识别。'); }
      if (!incoming || typeof incoming !== 'object' || !incoming.days || typeof incoming.days !== 'object')
        throw new Error('这个文件不是工作手记的数据备份。');
      var cur = countsOfStore(store), bak = countsOfStore(incoming);
      showModal('确认恢复',
        '即将用备份文件覆盖当前数据，当前数据会被替换。\n\n' +
        '备份文件：' + r.path + '\n\n' + countsTable(cur, bak) + '\n\n' +
        '为保险起见，程序会先把当前数据另存一份到 data\\backups\\，之后还能找回。\n' +
        '恢复后数据与备份完全一致：备份里没有的多余图片也会被删除。',
        [{ label: '取消' }, { label: '确认覆盖恢复', run: function () { applyRestore(r.path); } }]);
    })
    .catch(function (e) { showModal('无法恢复', String(e && e.message || e), [{ label: '知道了' }]); });
}
function applyRestore(path) {
  return send('restoreApply', path).then(function (res) {
    var r = JSON.parse(res);
    var next;
    try { next = normalizeStore(JSON.parse(r.store)); } catch (e) { throw new Error('备份里的数据无法读取。'); }
    store = next; store.__saved = true;
    imgCache = {}; ui.selected = null; ui.selectedDay = ''; ui.memoOpen = ''; ui.memoEdit = '';
    dirty = false;
    remount();
    var c = countsOfStore(store);
    lastRestore = { path: path, images: r.images, removed: r.removed || 0, snapshot: r.snapshot, counts: c };
    showModal('恢复完成',
      '已从备份恢复：\n' + path + '\n\n' +
      '写入图片：' + r.images + ' 张\n' +
      (r.removed ? '删除备份里没有的多余图片：' + r.removed + ' 张\n' : '') +
      (r.snapshot ? '恢复前的数据已另存到：\n' + r.snapshot + '\n' : '') +
      '\n现在的数据：' + c.days + ' 天 / 待办 ' + c.tasks + ' / 已完成 ' + c.done + ' / 问题 ' + c.issues + ' / 图片 ' + c.images + ' / 备忘录 ' + c.memos,
      [{ label: '知道了', primary: true }]);
  }).catch(function (e) { showModal('恢复失败', String(e && e.message || e), [{ label: '知道了' }]); });
}
function remount() {
  var v = ui.view;
  mounted = '';
  if (v === 'month') mountMonth();
  else if (v === 'timeline') mountTimeline();
  else if (v === 'open') mountOpen();
  else if (v === 'memo') mountMemo();
  else { ui.view = 'today'; mountToday(); }
  renderAll();
}
function showDataMenu() {
  showModal('导出与备份',
    '导出位置：程序所在文件夹下的「导出」文件夹。\n\n' +
    '· 导出全部数据（Excel）：按类别分成 5 个工作表——每天记录、待办、已完成、问题、备忘录。\n' +
    '· 备份全部数据（.zip）：包含全部数据和图片，用于换电脑或以后恢复。\n' +
    '· 从备份恢复：选中备份文件，确认后覆盖当前数据；恢复后数据与备份完全一致。\n\n' +
    '提示：Excel 里的备忘录内容是明文，发给别人前请先检查。',
    [{ label: '导出全部数据（Excel）', run: function () { exportFile('all'); } },
     { label: '备份全部数据（.zip）', run: function () { runBackup(); } },
     { label: '从备份恢复…', run: function () { runRestore(); } },
     { label: '关闭' }]);
}

/* ===================== 事件 ===================== */
function bind() {
  document.addEventListener('click', function (e) {
    var t = e.target;
    var nav = t.closest('[data-view]');
    if (nav) { go(nav.dataset.view); return; }
    var mini = t.closest('[data-mini-date]');
    if (mini) { setDate(mini.dataset.miniDate); return; }
    if (t.closest('#mini-prev')) { setMonth(addMonths(ui.month, -1)); return; }
    if (t.closest('#mini-next')) { setMonth(addMonths(ui.month, 1)); return; }
    if (t.closest('#theme-toggle')) { setTheme(ui.theme === 'dark' ? 'light' : 'dark'); return; }
    if (t.closest('#btn-data')) { showDataMenu(); return; }
    if (t.closest('#day-prev')) { setDate(addDays(ui.date, -1)); return; }
    if (t.closest('#day-next')) { setDate(addDays(ui.date, 1)); return; }
    if (t.closest('#day-today')) { setDate(todayKey()); return; }
    if (t.closest('#done-toggle')) { ui.showDone = !ui.showDone; updateToday(); return; }
    if (t.closest('#issue-add')) { showIssueForm(); return; }
    if (t.closest('#issue-head')) { ui.followUp = true; renderDetail(); return; }
    if (t.closest('#follow-back')) { ui.followUp = false; renderDetail(); return; }
    var fa = t.closest('[data-follow-act]');
    if (fa) { var fr = fa.closest('.follow-row'); if (fr) setIssueStatus(fr.dataset.followDate, fr.dataset.followId, fa.dataset.followAct); return; }
    if (t.closest('#save-state')) { saveNow(); return; }
    if (t.closest('#issue-cancel')) { var w = $('#issue-form-wrap'); if (w) w.innerHTML = ''; return; }
    if (t.closest('#month-prev')) { setMonth(addMonths(ui.month, -1)); return; }
    if (t.closest('#month-next')) { setMonth(addMonths(ui.month, 1)); return; }
    if (t.closest('#month-today')) { setMonth(monthOf(todayKey())); return; }
    if (t.closest('#month-export')) { exportMonth(); return; }
    if (t.closest('#month-export-done')) { exportMonthDone(); return; }
    var mm = t.closest('[data-month-mode]');
    if (mm) { ui.monthMode = mm.dataset.monthMode === 'record' ? 'record' : 'done'; updateMonth(); return; }
    var mv = t.closest('[data-move]');
    if (mv) { moveTaskTo(mv.dataset.moveDate, mv.dataset.moveId, mv.dataset.move === 'today' ? todayKey() : addDays(todayKey(), 1)); return; }
    var cell = t.closest('.cal-cell');
    if (cell) {
      ui.selectedDay = cell.dataset.date; updateMonth();
      var dayNode = document.querySelector('.ml-day[data-ml-date="' + cell.dataset.date + '"]');
      if (dayNode && dayNode.scrollIntoView) dayNode.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    if (t.closest('#day-open')) { setDate(ui.selectedDay); return; }
    if (t.closest('#memo-new')) { showMemoForm(''); return; }
    if (t.closest('#memo-cancel')) { cancelMemoForm(); return; }
    var memoBtn = t.closest('[data-memo-act]');
    if (memoBtn) { var mrow0 = memoBtn.closest('.memo-row'); if (mrow0) memoAction(memoBtn.dataset.memoAct, mrow0.dataset.id); return; }
    var chip = t.closest('[data-tl-month]');
    if (chip) { ui.tlMonth = chip.dataset.tlMonth; updateTimeline(); return; }
    if (t.closest('#detail-close')) { ui.selected = null; applySelection(); renderDetail(); return; }
    if (t.closest('#d-toggle')) { if (ui.selected) toggleTask(ui.selected.date, ui.selected.id); return; }
    if (t.closest('#d-carry')) { if (ui.selected) carryTask(ui.selected.date, ui.selected.id, addDays(ui.selected.date, 1)); return; }
    if (t.closest('#d-carry-go')) {
      var cd = $('#d-carry-date');
      if (ui.selected && cd && cd.value) carryTask(ui.selected.date, ui.selected.id, cd.value);
      return;
    }
    if (t.closest('#d-delete')) {
      if (!ui.selected) return;
      if (ui.selected.kind === 'task') deleteTask(ui.selected.date, ui.selected.id);
      else deleteIssue(ui.selected.date, ui.selected.id);
      return;
    }
    if (t.closest('#d-add-img')) { var f = $('#d-file'); if (f) f.click(); return; }
    var delImg = t.closest('[data-del-img]');
    if (delImg && ui.selected) {
      var ent = findEntry(ui.selected.date, ui.selected.kind, ui.selected.id);
      if (ent) {
        var imgId = delImg.dataset.delImg;
        ent.images = (ent.images || []).filter(function (x) { return x.id !== imgId; });
        send('deleteImage', imgId).catch(function () { });
        delete imgCache[imgId];
        changed();
      }
      return;
    }
    var act = t.closest('[data-act]');
    if (act) {
      var row = act.closest('.task-row, .issue-row');
      if (!row) return;
      var date = row.dataset.date, id = row.dataset.id, a = act.dataset.act;
      if (a === 'delete') deleteTask(date, id);
      else if (a === 'carry') carryTask(date, id, addDays(date, 1));
      else if (a === 'edit') beginEdit(date, id);
      else if (a === 'delete-issue') deleteIssue(date, id);
      return;
    }
    var pick = t.closest('[data-pick]');
    if (pick) { select('task', pick.dataset.date, pick.dataset.pick); return; }
    var hit = t.closest('[data-hit]');
    if (hit) {
      var h = hit.dataset.hit.split('|');
      closeSearch();
      if (h[0] === 'memo') { openMemo(h[2]); return; }
      setDate(h[1]);
      if (h[0] !== 'note') select(h[0] === 'issue' ? 'issue' : 'task', h[1], h[2]);
      return;
    }
    var img = t.closest('.issue-shots img, .shot img');
    if (img && img.src) { lightbox(img.src); return; }
    var memoRow = t.closest('.memo-row');
    if (memoRow && !t.closest('button') && !t.closest('.memo-full')) { toggleMemoOpen(memoRow.dataset.id); return; }
    var rowSel = t.closest('.task-row, .issue-row, .tl-item');
    if (rowSel && !t.closest('.task-check')) {
      select(rowSel.dataset.kind || 'task', rowSel.dataset.date, rowSel.dataset.id);
      return;
    }
    var chk = t.closest('.task-check');
    if (chk) {
      var r = chk.closest('.task-row');
      if (r) toggleTask(r.dataset.date, r.dataset.id);
      return;
    }
    if (!t.closest('#search-panel') && !t.closest('#search-input')) closeSearch();
  });

  document.addEventListener('dblclick', function (e) {
    var row = e.target.closest('.task-row');
    if (row && !e.target.closest('.task-check') && !e.target.closest('[data-act]')) beginEdit(row.dataset.date, row.dataset.id);
  });

  document.addEventListener('submit', function (e) {
    if (e.target.id === 'quick-form') {
      e.preventDefault();
      var input = $('#quick-add');
      if (addTask(ui.date, input.value)) { input.value = ''; }
      input.focus();
      return;
    }
    if (e.target.id === 'issue-form') {
      e.preventDefault();
      addIssue(ui.date, {
        project: $('#issue-project').value, owner: $('#issue-owner').value, content: $('#issue-content').value
      });
      var w = $('#issue-form-wrap'); if (w) w.innerHTML = '';
      draftOf(ui.date).issue = null;
      return;
    }
    if (e.target.id === 'memo-form') { e.preventDefault(); saveMemoForm(); return; }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'note-input') { setNote(ui.date, t.value); return; }
    if (t.id === 'quick-add') { draftOf(ui.date).quick = t.value; return; }
    if (t.id === 'search-input') { ui.search = t.value; renderSearch(); return; }
    if (t.id === 'd-text' && ui.selected) {
      var task = findTask(ui.selected.date, ui.selected.id);
      if (task && task.text !== t.value) { task.text = t.value; store.__saved = false; scheduleSave(); refreshRowText(ui.selected.id, t.value); }
      return;
    }
    if ((t.id === 'd-project' || t.id === 'd-owner' || t.id === 'd-content') && ui.selected) {
      var iss = findIssue(ui.selected.date, ui.selected.id);
      if (!iss) return;
      if (t.id === 'd-project') iss.project = t.value;
      else if (t.id === 'd-owner') iss.owner = t.value;
      else iss.content = t.value;
      store.__saved = false; scheduleSave();
      renderIssueList(ui.selected.date);
      return;
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'd-date' && ui.selected && t.value) { moveTaskDate(ui.selected.date, ui.selected.id, t.value); return; }
    if (t.id === 'tl-pick' && t.value) { ui.tlMonth = t.value; updateTimeline(); return; }
    if (t.id === 'd-file' && ui.selected) {
      addImages(ui.selected.date, ui.selected.kind, ui.selected.id, t.files);
      t.value = '';
      return;
    }
  });

  document.addEventListener('paste', function (e) {
    if (!ui.selected) return;
    if (isEditable(e.target)) return;
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    var files = [];
    for (var i = 0; i < items.length; i++) if (items[i].type && items[i].type.indexOf('image/') === 0) { var f = items[i].getAsFile(); if (f) files.push(f); }
    if (files.length) { e.preventDefault(); addImages(ui.selected.date, ui.selected.kind, ui.selected.id, files); }
  });

  document.addEventListener('keydown', onKey);
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t || t.id !== 'quick-add') return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (addTaskDone(ui.date, t.value)) { t.value = ''; draftOf(ui.date).quick = ''; }
      t.focus();
    }
  });
  window.addEventListener('resize', function () { if (ui.selected) renderDetail(); else syncSide(); });
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t || (t.id !== 'memo-title' && t.id !== 'memo-content')) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveMemoForm(); return; }
    if (e.key === 'Enter' && t.id === 'memo-title') { e.preventDefault(); var c = $('#memo-content'); if (c) c.focus(); }
  });
  window.addEventListener('beforeunload', function () { if (dirty) saveNow(); });
}
function refreshRowText(id, text) {
  $$('.task-row[data-id="' + id + '"] .task-text').forEach(function (n) { n.textContent = text; });
}
function beginEdit(date, id) {
  var row = $('.task-row[data-id="' + id + '"]');
  var t = findTask(date, id);
  if (!row || !t) return;
  var main = row.querySelector('.task-main');
  if (!main) return;
  var input = document.createElement('input');
  input.className = 'task-edit'; input.value = t.text; input.maxLength = 500;
  main.innerHTML = '';
  main.appendChild(input);
  input.focus(); input.select();
  var done = false;
  var finish = function (save) {
    if (done) return; done = true;
    if (save && input.value.trim() && input.value.trim() !== t.text) setTaskText(date, id, input.value);
    else updateToday();
  };
  input.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', function () { finish(true); });
}

function closeSearch() { var p = $('#search-panel'); if (p) p.remove(); ui.search = ''; var s = $('#search-input'); if (s) s.value = ''; }
function renderSearch() {
  var q = ui.search.trim();
  var old = $('#search-panel');
  if (old) old.remove();
  if (!q) return;
  var hits = [];
  var lower = q.toLowerCase();
  dayKeysDesc().forEach(function (date) {
    var d = dayOf(date);
    (d.tasks || []).forEach(function (t) {
      if (String(t.text).toLowerCase().indexOf(lower) >= 0) hits.push({ kind: '待办', date: date, id: t.id, type: 'task', text: t.text, sub: (t.done ? '已完成' : '未完成') });
    });
    (d.issues || []).forEach(function (i) {
      var hay = (i.project || '') + ' ' + (i.owner || '') + ' ' + (i.content || '');
      if (hay.toLowerCase().indexOf(lower) >= 0) hits.push({ kind: '问题', date: date, id: i.id, type: 'issue', text: i.content || i.project || '', sub: (i.project || '') + (i.owner ? ' · ' + i.owner : '') });
    });
    if (d.note && d.note.toLowerCase().indexOf(lower) >= 0) hits.push({ kind: '小结', date: date, id: '', type: 'note', text: d.note, sub: '' });
  });
  memos().forEach(function (m) {
    var title = String(m.title || ''), content = String(m.content || '');
    if ((title + '\n' + content).toLowerCase().indexOf(lower) >= 0) {
      hits.push({ kind: '备忘', date: '', id: m.id, type: 'memo', text: title || '未命名备忘录', sub: title.toLowerCase().indexOf(lower) >= 0 ? '标题命中' : '内容命中' });
    }
  });
  var box = document.createElement('div');
  box.className = 'search-panel'; box.id = 'search-panel';
  if (!hits.length) { box.innerHTML = '<div class="empty">没有找到「' + esc(q) + '」</div>'; }
  else {
    box.innerHTML = hits.slice(0, 40).map(function (h) {
      return '<button type="button" class="hit" data-hit="' + h.type + '|' + h.date + '|' + esc(h.id) + '">' +
        '<div class="hit-top"><span class="hit-kind">' + h.kind + '</span><span class="hit-text">' + esc(h.text) + '</span></div>' +
        '<div class="hit-meta">' + (h.date ? fmtLong(h.date) : '') + (h.sub ? (h.date ? ' · ' : '') + esc(h.sub) : '') + '</div></button>';
    }).join('');
  }
  $('.search').appendChild(box);
}

function onKey(e) {
  var t = e.target;
  if (e.key === 'Escape') {
    if ($('#modal') && !$('#modal').hidden) { $('#modal').hidden = true; return; }
    var lb = $('.lightbox'); if (lb) { lb.remove(); return; }
    if (ui.memoEdit) { cancelMemoForm(); return; }
    if (t && t.id === 'quick-add') { t.value = ''; draftOf(ui.date).quick = ''; t.blur(); e.preventDefault(); return; }
    if (isEditable(t)) { t.blur(); return; }
    if ($('#search-panel')) { closeSearch(); return; }
    if (ui.selected) { ui.selected = null; applySelection(); renderDetail(); }
    return;
  }
  if (e.ctrlKey && (e.key === 'f' || e.key === 'k')) { e.preventDefault(); var s = $('#search-input'); if (s) s.focus(); return; }
  if (e.ctrlKey && /^[1-5]$/.test(e.key)) {
    e.preventDefault();
    go(['today', 'month', 'timeline', 'open', 'memo'][+e.key - 1]);
    return;
  }
  if (isEditable(t)) return;
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); if (ui.view === 'today') setDate(addDays(ui.date, -1)); else setMonth(addMonths(ui.month, -1)); return; }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); if (ui.view === 'today') setDate(addDays(ui.date, 1)); else setMonth(addMonths(ui.month, 1)); return; }
  switch (e.key) {
    case 'n': case 'N':
      if (ui.view === 'today') { var q = $('#quick-add'); if (q) { e.preventDefault(); q.focus(); } }
      else if (ui.view === 'memo') { e.preventDefault(); showMemoForm(''); }
      break;
    case '/': e.preventDefault(); var si = $('#search-input'); if (si) si.focus(); break;
    case 'j': case 'ArrowDown': e.preventDefault(); moveSelection(1); break;
    case 'k': case 'ArrowUp': e.preventDefault(); moveSelection(-1); break;
    case ' ': case 'x': case 'X':
      if (ui.selected && ui.selected.kind === 'task') { e.preventDefault(); toggleTask(ui.selected.date, ui.selected.id); }
      break;
    case 'Enter':
      if (ui.selected && ui.selected.kind === 'task') { e.preventDefault(); beginEdit(ui.selected.date, ui.selected.id); }
      break;
    case 'Delete':
      if (ui.selected) {
        e.preventDefault();
        if (ui.selected.kind === 'task') deleteTask(ui.selected.date, ui.selected.id);
        else deleteIssue(ui.selected.date, ui.selected.id);
      }
      break;
    case 't': case 'T': e.preventDefault(); setDate(todayKey()); break;
    case '[': e.preventDefault(); if (ui.view === 'today') setDate(addDays(ui.date, -1)); else setMonth(addMonths(ui.month, -1)); break;
    case ']': e.preventDefault(); if (ui.view === 'today') setDate(addDays(ui.date, 1)); else setMonth(addMonths(ui.month, 1)); break;
  }
}

/* ===================== 启动 ===================== */
function boot() {
  try { var saved = localStorage.getItem('gzsj-theme'); if (saved) ui.theme = saved; } catch (e) { }
  setTheme(ui.theme);
  bind();
  if (!hasBridge) {
    $('#view').innerHTML = '<div class="view-inner"><div class="blank">请通过「工作手记.exe」打开本程序，直接双击网页无法保存数据。</div></div>';
    return;
  }
  send('load').then(function (text) {
    if (text && text.length > 2) { store = normalizeStore(JSON.parse(text)); store.__saved = true; return null; }
    store = emptyStore();
    return saveNow();
  }).then(function () {
    booted = true;
    mountToday();
    renderAll();
    send('ready', '');
  }).catch(function (e) {
    $('#view').innerHTML = '<div class="view-inner"><div class="blank">启动失败：' + esc(e.message) + '</div></div>';
    send('log', 'boot failed: ' + e.message);
  });
}

window.__app = {
  ready: function () { return booted && !!store; },
  clickCount: function () { return clickCount; },
  lastClick: function () { return lastClick.replace(/[^A-Za-z0-9 .#_-]/g, ''); },
  selectedId: function () { return ui.selected ? ui.selected.id : ''; },
  selectedKind: function () { return ui.selected ? ui.selected.kind : ''; },
  imageCount: function (d, kind, id) { var e = findEntry(d, kind, id); return e && e.images ? e.images.length : 0; },
  imageEntryList: function () {
    var out = [];
    dayKeys().forEach(function (date) {
      var d = dayOf(date);
      (d.issues || []).forEach(function (i) { if ((i.images || []).length) out.push(date + '|issue|' + i.id); });
      (d.tasks || []).forEach(function (t) { if ((t.images || []).length) out.push(date + '|task|' + t.id); });
    });
    return out.join(';');
  },
  dayWithData: function (mk) {
    var cells = monthCells(mk), pick = '';
    cells.forEach(function (c) { if (c.inMonth && (c.c.all || c.c.issues)) pick = c.date; });
    return pick;
  },
  firstTimelineMonth: function () {
    var m = {};
    doneTasksAll().forEach(function (e) { m[e.doneKey.slice(0, 7)] = 1; });
    var k = Object.keys(m).sort().reverse();
    return k.length ? k[0] : '';
  },
  memos: function () { return memos().length; },
  memoIdAt: function (i) { var l = memos(); return l[i] ? l[i].id : ''; },
  memoTitle: function (id) { var m = findMemo(id); return m ? m.title : ''; },
  memoContentLength: function (id) { var m = findMemo(id); return m ? String(m.content || '').length : -1; },
  memoContent: function (id) { var m = findMemo(id); return m ? String(m.content || '') : ''; },
  memoContentCodes: function (id) {
    var s = String(window.__app.memoContent(id));
    var a = [];
    for (var i = 0; i < s.length; i++) a.push(s.charCodeAt(i));
    return a.join(',');
  },
  memoMasked: function (id) {
    var row = document.querySelector('.memo-row[data-id="' + id + '"]');
    var m = findMemo(id);
    if (!row || !m) return false;
    return !!row.querySelector('.memo-preview') && !row.querySelector('.memo-full') && row.textContent.indexOf(String(m.content || '')) < 0;
  },
  memoShown: function (id) {
    var row = document.querySelector('.memo-row[data-id="' + id + '"]');
    var m = findMemo(id);
    if (!row || !m) return false;
    var full = row.querySelector('.memo-full');
    return !!full && full.textContent === String(m.content || '');
  },
  imgReady: function (d, kind, id) {
    var e = findEntry(d, kind, id);
    if (!e || !e.images || !e.images.length) return false;
    var img = document.querySelector('#today-detail .shot img[data-img="' + e.images[0].id + '"]') || document.querySelector('#detail .shot img[data-img="' + e.images[0].id + '"]');
    return !!(img && img.src && img.src.indexOf('data:image/') === 0);
  },
  lightboxOpen: function () { return !!document.querySelector('.lightbox'); },
  view: function () { return ui.view; },
  date: function () { return ui.date; },
  today: function () { return todayKey(); },
  month: function () { return ui.month; },
  thisMonth: function () { return monthOf(todayKey()); },
  selectedDay: function () { return ui.selectedDay; },
  dayPanelCount: function () { return $$('#day-panel .pitem, #day-panel .pissue').length; },
  count: function (d) { return tasksOf(d).length; },
  done: function (d) { return tasksOf(d).filter(function (t) { return t.done; }).length; },
  open: function (d) { return tasksOf(d).filter(isLive).length; },
  issues: function (d) { return issuesOf(d).length; },
  note: function (d) { return dayOf(d).note || ''; },
  theme: function () { return ui.theme; },
  timelineItems: function () { return $$('#tl-list .tl-item').length; },
  timelineMonth: function () { return ui.tlMonth; },
  searchHits: function () { return $$('#search-panel .hit').length; },
  storeCounts: function () { return countsOfStore(store); },
  exportLast: function () { return lastExport; },
  backupLast: function () { return lastBackup; },
  restoreLast: function () { return lastRestore; },
  modalOpen: function () { var m = document.getElementById('modal'); return !!m && m.hidden === false; },
  modalTitle: function () { var h = document.querySelector('#modal .modal-box h3'); return h ? h.textContent : ''; },
  modalText: function () { var p = document.querySelector('#modal .modal-box pre'); return p ? p.textContent : ''; },
  monthMode: function () { return ui.monthMode; },
  lastTask: function (d) { var l = tasksOf(d); if (!l.length) return ''; var t = l[l.length - 1]; return t.id + '|' + (t.done ? '1' : '0') + '|' + (t.doneAt || ''); },
  monthDoneCount: function (mk) { return monthDoneEntries(mk || ui.month).length; },
  saveState: function () { return saveState; },
  followCount: function () { return issuesAll().filter(function (e) { return e.status === 'open'; }).length; },
  legacyIssueCount: function () { return issuesAll().filter(function (e) { return e.status === 'legacy'; }).length; },
  issueStatusOf: function (date, id) { var i = findIssue(date, id); return i ? issueStatus(i) : ''; },
  openGroupCount: function (key) { return document.querySelectorAll('[data-open-group="' + key + '"] .task-row').length; },
  moveButtons: function () { return $$('.task-move [data-move]').length; },
  tlSameMinute: function () { return $$('#tl-list .tl-item.is-same-minute').length; },
  tlTimePrinted: function () { return $$('#tl-list .tl-time').filter(function (n) { return n.textContent.trim() !== ''; }).length; },
  backfill: function () { var n = $('#day-backfill'); return !n || n.hidden ? '' : n.textContent; },
  topbarTitle: function () { var n = $('#topbar-title'); return n ? n.textContent : ''; },
  draftQuick: function (d) { return draftOf(d || ui.date).quick; },
  sideMode: function () { var n = $('#today-detail'); return n && !n.hidden ? 'detail' : (ui.followUp ? 'follow' : 'default'); },
  monthDaysWithData: function (mk) { var n = 0; dayKeys().forEach(function (k) { if (k.slice(0, 7) === mk && dayHasData(k)) n++; }); return n; },
  flush: function () { return saveNow(); }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
})();
