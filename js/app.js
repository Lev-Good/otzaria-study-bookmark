/*
 * סימניה ללימוד — תוסף אוצריא.
 *
 * מבנה הקובץ:
 *   1. תשתית (גשר ל-Otzaria, כלי עזר)
 *   2. ערכת נושא (applyTheme הרשמי מ-DESIGN_GUIDE.md)
 *   3. הגדרות (סכמה אחת שמייצרת גם את לשונית הכלים וגם את חלונית הקורא)
 *   4. BookmarkController — כרטיס הסימניה, הצמדה לשורות וגלילה שורה-שורה
 *   5. קורא הטקסט (טעינה בחלקים, רינדור מדורג, דיווח מיקום, מקלדת)
 *   6. לשונית הכלים
 *   7. אתחול ואירועי אוצריא
 */
(function () {
  'use strict';

  /* ───────────────────────── 1. תשתית ───────────────────────── */

  const STORAGE_KEY = 'studyBookmarkSettings';
  const hasOtzaria =
    typeof window.Otzaria === 'object' && window.Otzaria !== null && typeof window.Otzaria.call === 'function';

  const $ = (id) => document.getElementById(id);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const toIndex = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function apiCall(method, params) {
    if (!hasOtzaria) {
      return { success: false, data: null, error: { code: 'no_host', message: 'Standalone mode' } };
    }
    try {
      return await window.Otzaria.call(method, params || {});
    } catch (err) {
      return { success: false, data: null, error: { code: 'exception', message: String(err) } };
    }
  }

  /* ───────────────────────── 2. ערכת נושא ───────────────────────── */

  // מצוטט מ-DESIGN_GUIDE.md (examples/design-gallery/js/theme.js), בלי שינוי בלוגיקה.
  const appliedThemeVars = new WeakMap();
  const kebab = (key) => key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

  function applyTheme(theme, target) {
    if (!theme || !theme.colorScheme || !theme.colorScheme.primary) return;
    const el = target || document.documentElement;
    const next = {};
    const set = (name, value) => {
      if (value !== undefined && value !== null && value !== '') next[name] = String(value);
    };

    const cs = theme.colorScheme;
    Object.keys(cs).forEach((key) => set('--color-' + kebab(key), cs[key]));

    const s = theme.surfaces || {};
    set('--surface-reader', s.reader);
    set('--surface-panel', s.panel);
    set('--surface-card', s.card);
    set('--surface-top-bar', s.topBar);
    set('--surface-region-border', s.regionBorder);
    set('--surface-warning', s.warning);
    set('--surface-on-warning', s.onWarning);
    set('--surface-warning-container', s.warningContainer);
    set('--surface-on-warning-container', s.onWarningContainer);
    if (theme.radius != null) set('--radius', theme.radius + 'px');
    const spacing = theme.spacing || {};
    Object.keys(spacing).forEach((key) => set('--space-' + key, spacing[key] + 'px'));
    const d = theme.density || {};
    if (d.topBarHeight != null) set('--top-bar-height', d.topBarHeight + 'px');
    if (d.fieldHeight != null) set('--field-height', d.fieldHeight + 'px');

    const t = theme.typography || {};
    if (t.uiFont) set('--font-ui', t.uiFont);
    else if (t.uiFontFamily) set('--font-ui', "'" + t.uiFontFamily + "', system-ui, sans-serif");
    if (t.fontFamily) set('--font-main', "'" + t.fontFamily + "', 'David', serif");
    if (t.commentatorsFontFamily) set('--font-commentary', "'" + t.commentatorsFontFamily + "', 'David', serif");
    if (t.fontSize) set('--font-size-reading', t.fontSize + 'px');
    if (t.commentatorsFontSize) set('--font-size-commentary', t.commentatorsFontSize + 'px');
    if (t.lineHeight) set('--line-height-reading', t.lineHeight);

    (appliedThemeVars.get(el) || []).forEach((name) => {
      if (!(name in next)) el.style.removeProperty(name);
    });
    Object.keys(next).forEach((name) => el.style.setProperty(name, next[name]));
    appliedThemeVars.set(el, Object.keys(next));

    el.style.colorScheme = theme.mode === 'dark' ? 'dark' : 'light';
    el.setAttribute('data-theme-mode', theme.mode === 'dark' ? 'dark' : 'light');
  }

  // גובה השורה תלוי בגודל האות ובגובה השורה של הערכה, ולכן מחשבים מחדש אחרי כל שינוי ערכה.
  function applyThemeAndRefresh(theme) {
    applyTheme(theme);
    controllers.forEach((c) => c.refreshMetrics());
  }

  /* ───────────────────────── 3. הגדרות ───────────────────────── */

  const SCHEMA = [
    {
      key: 'mode', type: 'select', def: 'card', label: 'סגנון הכרטיס',
      options: [
        ['card', 'כרטיס מלא — מכסה מתחת לשורה'],
        ['window', 'חלון מיקוד — מכסה מעל ומתחת'],
        ['ruler', 'סרגל צר — מכסה שורה אחת']
      ],
      group: 'appearance'
    },
    {
      key: 'coverToBottom', type: 'check', def: true, label: 'הכרטיס מכסה עד תחתית המסך',
      showWhen: (s) => s.mode !== 'ruler',
      group: 'appearance'
    },
    {
      key: 'cardHeight', type: 'range', def: 240, min: 60, max: 600, step: 10, unit: 'px', label: 'גובה הכרטיס',
      showWhen: (s) => s.mode !== 'ruler' && !s.coverToBottom,
      group: 'appearance'
    },
    { key: 'cardWidth', type: 'range', def: 100, min: 30, max: 100, step: 5, unit: '%', label: 'רוחב הכרטיס', group: 'appearance' },
    { key: 'opacity', type: 'range', def: 96, min: 50, max: 100, step: 2, unit: '%', label: 'אטימות הכרטיס', group: 'appearance' },
    {
      key: 'focusLines', type: 'range', def: 1, min: 1, max: 6, step: 1, label: 'שורות גלויות במצב מיקוד',
      showWhen: (s) => s.mode === 'window',
      group: 'appearance'
    },
    {
      key: 'topVeilOpacity', type: 'range', def: 78, min: 0, max: 100, step: 2, unit: '%', label: 'אטימות האזור מעל השורה',
      showWhen: (s) => s.mode === 'window',
      group: 'appearance'
    },
    { key: 'guideLine', type: 'check', def: true, label: 'קו מיקוד בקצה העליון של הכרטיס', group: 'appearance' },
    { key: 'snapToLines', type: 'check', def: true, label: 'הצמד את קצה הכרטיס לגבול שורה', group: 'scroll' },
    { key: 'scrollByLine', type: 'check', def: true, label: 'גלילה שורה-שורה (בלי חצאי שורות)', group: 'scroll' },
    {
      key: 'scrollLines', type: 'range', def: 1, min: 1, max: 5, step: 1, label: 'שורות לכל גלילה',
      showWhen: (s) => s.scrollByLine,
      group: 'scroll'
    },
    { key: 'hideCursor', type: 'check', def: true, label: 'הסתר את חץ העכבר כשהסימניה פעילה', group: 'behavior' },
    { key: 'autoEnable', type: 'check', def: true, label: 'הפעל את הסימניה אוטומטית בפתיחת ספר', group: 'behavior' }
  ];

  const SETTING_GROUPS = [
    { id: 'appearance', title: 'מראה כרטיס הסימניה' },
    { id: 'scroll', title: 'גלילה ותנועה' },
    { id: 'behavior', title: 'התנהגות וסמן' }
  ];

  const DEFAULTS = {};
  SCHEMA.forEach((f) => { DEFAULTS[f.key] = f.def; });

  let settings = Object.assign({}, DEFAULTS);
  const controllers = [];
  const forms = [];

  // ולידציה: ערך שנשמר פגום, חסר או מחוץ לטווח לא מפיל את התוסף.
  function normalizeSettings(raw) {
    const out = Object.assign({}, DEFAULTS);
    if (!raw || typeof raw !== 'object') return out;
    SCHEMA.forEach((f) => {
      const v = raw[f.key];
      if (v === undefined || v === null) return;
      if (f.type === 'check') {
        out[f.key] = v === true || v === 1 || v === 'true';
      } else if (f.type === 'select') {
        if (f.options.some((o) => o[0] === v)) out[f.key] = v;
      } else {
        const n = Number(v);
        if (Number.isFinite(n)) {
          const stepped = Math.round((n - f.min) / f.step) * f.step + f.min;
          out[f.key] = clamp(stepped, f.min, f.max);
        }
      }
    });
    return out;
  }

  function parseStored(data) {
    if (typeof data === 'string') {
      try { return JSON.parse(data); } catch (_) { return null; }
    }
    return data;
  }

  async function loadSettings() {
    try {
      if (hasOtzaria) {
        const res = await apiCall('storage.get', { key: STORAGE_KEY });
        if (res.success && res.data) settings = normalizeSettings(parseStored(res.data));
      } else {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) settings = normalizeSettings(parseStored(raw));
      }
    } catch (_) {
      /* נשארים עם מה שיש */
    }
  }

  let saveTimer = null;

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 400);
  }

  function flushSave() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
      if (hasOtzaria) {
        apiCall('storage.set', { key: STORAGE_KEY, value: settings });
      } else {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      }
    } catch (_) {
      /* שגיאת אחסון אינה צריכה להפריע ללימוד */
    }
  }

  // כרטיסיות הספר ולשונית הכלים הן מופעי WebView נפרדים: טוענים מחדש כשחוזרים אליהם.
  async function refreshSettingsFromStorage() {
    if (saveTimer) return;
    const before = JSON.stringify(settings);
    await loadSettings();
    if (JSON.stringify(settings) !== before) {
      controllers.forEach((c) => c.applySettings());
      syncForms();
    }
  }

  function setSetting(key, value) {
    settings = normalizeSettings(Object.assign({}, settings, { [key]: value }));
    controllers.forEach((c) => c.applySettings());
    syncForms();
    scheduleSave();
  }

  function syncForms() {
    forms.forEach((form) => form.sync());
  }

  // טופס ההגדרות נבנה מהסכמה ומחולק לקטגוריות, כך שלשונית הכלים והחלונית בקורא תמיד זהות.
  function buildSettingsForm(container, prefix) {
    container.textContent = '';
    const rows = [];
    const groupEls = {};

    SETTING_GROUPS.forEach((g) => {
      const sec = document.createElement('section');
      sec.className = 'settings-group';
      const heading = document.createElement('h3');
      heading.className = 'settings-group-title';
      heading.textContent = g.title;
      const body = document.createElement('div');
      body.className = 'settings-group-body';
      sec.append(heading, body);
      container.appendChild(sec);
      groupEls[g.id] = body;
    });

    SCHEMA.forEach((f) => {
      const id = prefix + '-' + f.key;
      const wrap = document.createElement('div');
      wrap.className = 'field';
      let sync;

      if (f.type === 'range') {
        const label = document.createElement('label');
        label.className = 'field-label';
        label.htmlFor = id;
        const text = document.createElement('span');
        text.textContent = f.label;
        const out = document.createElement('output');
        out.className = 'field-value-badge';
        out.htmlFor = id;
        label.append(text, out);

        const input = document.createElement('input');
        input.type = 'range';
        input.id = id;
        input.min = f.min;
        input.max = f.max;
        input.step = f.step;
        input.addEventListener('input', () => setSetting(f.key, Number(input.value)));

        wrap.append(label, input);
        sync = () => {
          input.value = settings[f.key];
          out.textContent = settings[f.key] + (f.unit || '');
        };
      } else if (f.type === 'select') {
        const label = document.createElement('label');
        label.className = 'field-label';
        label.htmlFor = id;
        label.textContent = f.label;

        const select = document.createElement('select');
        select.className = 'input';
        select.id = id;
        f.options.forEach(([value, text]) => {
          const opt = document.createElement('option');
          opt.value = value;
          opt.textContent = text;
          select.appendChild(opt);
        });
        select.addEventListener('change', () => setSetting(f.key, select.value));

        wrap.append(label, select);
        sync = () => { select.value = settings[f.key]; };
      } else {
        const label = document.createElement('label');
        label.className = 'check-row';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = id;
        input.addEventListener('change', () => setSetting(f.key, input.checked));
        const text = document.createElement('span');
        text.textContent = f.label;
        label.append(input, text);

        wrap.append(label);
        sync = () => { input.checked = Boolean(settings[f.key]); };
      }

      const targetGroup = groupEls[f.group || 'appearance'] || container;
      targetGroup.appendChild(wrap);
      rows.push({ field: f, wrap, sync });
    });

    const resetWrap = document.createElement('div');
    resetWrap.className = 'settings-footer';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn-secondary btn-reset';
    resetBtn.textContent = 'איפוס הגדרות לברירת מחדל';
    resetBtn.addEventListener('click', () => {
      Object.keys(DEFAULTS).forEach((k) => setSetting(k, DEFAULTS[k]));
    });
    resetWrap.appendChild(resetBtn);
    container.appendChild(resetWrap);

    const form = {
      sync() {
        rows.forEach((row) => {
          row.sync();
          row.wrap.hidden = row.field.showWhen ? !row.field.showWhen(settings) : false;
        });
      }
    };
    forms.push(form);
    form.sync();
    return form;
  }

  /* ───────────────────────── 4. BookmarkController ───────────────────────── */

  /**
   * כרטיס הסימניה. עובד על משטח אחד (surface) שמכיל אזור גלילה (scroller),
   * את תוכן הטקסט (content: ילדים ישירים הם השורות) ואת שכבת הכרטיס (overlay).
   *
   * רעיון מרכזי: לכל שורה חזותית יש גובה זהה בדיוק (--line-px, גובה שורה מוחלט ובלי מרווחי פסקאות),
   * ולכן הטקסט יושב על רשת קבועה. על הרשת הזו מצמידים גם את קצה הכרטיס וגם את הגלילה,
   * כך שאף שורה לא נחתכת באמצע.
   */
  class BookmarkController {
    constructor(opts) {
      this.surface = opts.surface;
      this.scroller = opts.scroller;
      this.content = opts.content;
      this.overlay = opts.overlay;
      this.card = this.overlay.querySelector('.bookmark-card');
      this.onState = opts.onState || function () {};
      this.onMove = opts.onMove || function () {};

      this.active = false;
      this.locked = false;
      this.L = 38;
      this.rawY = null; // מיקום מבוקש (יחסית למשטח), לפני הצמדה
      this.y = 0;       // מיקום בפועל של קצה הכרטיס, אחרי הצמדה
      this._raf = 0;
      this._wheelAcc = 0;
      this._wheelTs = 0;
      this._snapTimer = null;

      this._bind();
      controllers.push(this);
      this.refreshMetrics();
    }

    _bind() {
      const ignoreTarget = (t) => t && t.closest && t.closest('.reader-dock, .side-panel, .reader-status');

      this.surface.addEventListener('pointermove', (e) => {
        if (!this.active || this.locked || e.pointerType === 'touch' || ignoreTarget(e.target)) return;
        this.rawY = e.clientY - this.surface.getBoundingClientRect().top;
        this.schedule();
      }, { passive: true });

      // במגע אין "ריחוף": נגיעה במקום מסוים מציבה שם את הכרטיס.
      this.surface.addEventListener('pointerdown', (e) => {
        if (!this.active || this.locked || e.pointerType !== 'touch' || ignoreTarget(e.target)) return;
        this.rawY = e.clientY - this.surface.getBoundingClientRect().top;
        this.schedule();
      }, { passive: true });

      this.surface.addEventListener('dblclick', (e) => {
        if (!this.active || ignoreTarget(e.target)) return;
        e.preventDefault();
        const sel = window.getSelection && window.getSelection();
        if (sel) sel.removeAllRanges(); // לחיצה כפולה בוחרת מילה; כאן היא נעילה
        this.toggleLock();
      });

      this.scroller.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });

      this.scroller.addEventListener('scroll', () => {
        this.schedule();
        // גלילה "חופשית" (מגע, פס גלילה) מסתיימת בהצמדה לגבול שורה הקרוב.
        if (this._snapTimer) clearTimeout(this._snapTimer);
        this._snapTimer = setTimeout(() => this._snapAfterScroll(), 140);
      }, { passive: true });

      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => {
          this._updateScrollbarWidth();
          this._updateCardWidth();
          this.schedule();
        });
        ro.observe(this.surface);
        if (this.content) ro.observe(this.content);
      }
    }

    /* ── מדידות והגדרות ── */

    refreshMetrics() {
      const fontSize = parseFloat(window.getComputedStyle(this.content).fontSize) || 25;
      const ratioRaw = window.getComputedStyle(document.documentElement).getPropertyValue('--line-height-reading');
      const ratio = clamp(parseFloat(ratioRaw) || 1.5, 1.1, 3);
      this.L = Math.max(20, Math.round(fontSize * ratio));
      this.scroller.style.setProperty('--line-px', this.L + 'px');
      this._updateScrollbarWidth();
      this.applySettings();
    }

    _updateScrollbarWidth() {
      const w = Math.max(0, this.scroller.offsetWidth - this.scroller.clientWidth);
      this.surface.style.setProperty('--scrollbar-w', w + 'px');
    }

    _updateCardWidth() {
      const pct = clamp(Number(settings.cardWidth) || 100, 30, 100);
      const contentW = this.content ? this.content.getBoundingClientRect().width : 0;
      if (contentW > 0) {
        const targetW = Math.round(contentW * (pct / 100));
        this.overlay.style.setProperty('--card-w', targetW + 'px');
      } else {
        this.overlay.style.setProperty('--card-w', pct + '%');
      }
    }

    applySettings() {
      const s = settings;
      const o = this.overlay;
      o.classList.toggle('mode-window', s.mode === 'window');
      o.classList.toggle('no-guide', !s.guideLine);
      this.surface.classList.toggle('hide-cursor', Boolean(s.hideCursor));

      let height = '100%';
      if (s.mode === 'ruler') height = this.L + 'px';
      else if (!s.coverToBottom) height = s.cardHeight + 'px';

      o.style.setProperty('--card-h', height);
      this._updateCardWidth();
      o.style.setProperty('--card-opacity', String(s.opacity / 100));
      o.style.setProperty('--veil-opacity', String(s.topVeilOpacity / 100));
      o.style.setProperty('--slit', this.L * s.focusLines + 'px');
      this.render();
    }

    /* ── רשת השורות ── */

    // השורה הראשונה שתחתיתה מתחת לגובה doc (מערכת קואורדינטות של תוכן הגלילה). חיפוש בינארי.
    lineAtDocY(doc) {
      const lines = this.content.children;
      const base = this.content.offsetTop;
      let lo = 0;
      let hi = lines.length - 1;
      let ans = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const el = lines[mid];
        if (base + el.offsetTop + el.offsetHeight > doc) {
          ans = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      return ans < 0 ? null : lines[ans];
    }

    // גבול השורה הקרוב ל-y (יחסית למשטח), או null כשאין טקסט במקום הזה.
    _nearestBoundary(y) {
      const doc = y + this.scroller.scrollTop;
      const el = this.lineAtDocY(doc);
      if (!el) return null;
      const top = this.content.offsetTop + el.offsetTop;
      const lineCount = Math.max(1, Math.round(el.offsetHeight / this.L));
      const k = clamp(Math.round((doc - top) / this.L), 0, lineCount);
      return top + k * this.L - this.scroller.scrollTop;
    }

    _snap(y) {
      const nearest = this._nearestBoundary(y);
      if (nearest === null) return y;
      // היסטרזיס: נשארים על הגבול הקודם עד שהיד חוצה יותר מחצי שורה, כדי שרעד קל לא יקפיץ שורות.
      const prev = this.y;
      const prevNearest = this._nearestBoundary(prev);
      if (prevNearest !== null && Math.abs(prevNearest - prev) < 0.75 && Math.abs(y - prev) <= this.L * 0.62) {
        return prev;
      }
      return nearest;
    }

    // scrollTop שבו גבולות השורות נופלים בדיוק על כפולות של L מראש האזור.
    snapScrollTop(t) {
      const phase = this.content.offsetTop % this.L;
      return phase + Math.round((t - phase) / this.L) * this.L;
    }

    _maxScroll() {
      return Math.max(0, this.scroller.scrollHeight - this.scroller.clientHeight);
    }

    scrollByLines(n) {
      const base = this.snapScrollTop(this.scroller.scrollTop);
      const target = clamp(base + n * this.L, 0, this._maxScroll());
      if (Math.abs(target - this.scroller.scrollTop) > 0.5) this.scroller.scrollTop = target;
    }

    pageScroll(dir) {
      const lines = Math.max(1, Math.floor((this.scroller.clientHeight * 0.85) / this.L));
      this.scrollByLines(dir * lines);
    }

    _snapAfterScroll() {
      if (!settings.scrollByLine) return;
      const target = clamp(this.snapScrollTop(this.scroller.scrollTop), 0, this._maxScroll());
      if (Math.abs(target - this.scroller.scrollTop) > 1) this.scroller.scrollTop = target;
    }

    _onWheel(e) {
      if (!settings.scrollByLine || e.ctrlKey || e.metaKey || e.deltaY === 0) return;
      e.preventDefault();

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= this.L;
      else if (e.deltaMode === 2) dy *= this.scroller.clientHeight;

      const now = performance.now();
      if (now - this._wheelTs > 220 || Math.sign(dy) !== Math.sign(this._wheelAcc)) this._wheelAcc = 0;
      this._wheelTs = now;

      const per = settings.scrollLines;
      if (Math.abs(dy) >= 40) {
        // גלגלת רגילה: כל "קליק" בודד גולל בדיוק per שורות (ללא הכפלה מהגדרת 3 שורות של Windows).
        this._wheelAcc = 0;
        this.scrollByLines(Math.sign(dy) * per);
      } else {
        // משטח מגע: אירועים קטנים רבים. מצטברים עד מרחק של per שורות, ואז גוללים.
        this._wheelAcc += dy;
        const step = this.L * per;
        if (Math.abs(this._wheelAcc) >= step) {
          const k = Math.trunc(this._wheelAcc / step);
          this._wheelAcc -= k * step;
          this.scrollByLines(k * per);
        }
      }
    }

    /* ── מצב הכרטיס ── */

    schedule() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        this.render();
      });
    }

    render() {
      if (!this.active) return;
      const height = this.surface.clientHeight;
      if (this.rawY === null) this.rawY = height * 0.35;
      let y = clamp(this.rawY, 0, height);
      if (settings.snapToLines) y = this._snap(y);
      if (y !== this.y || !this._rendered) {
        this.y = y;
        this._rendered = true;
        this.overlay.style.setProperty('--card-y', y.toFixed(1) + 'px');
        this.onMove();
      }
    }

    setActive(flag) {
      this.active = Boolean(flag);
      this.surface.classList.toggle('pointer-active', this.active);
      if (!this.active) {
        this.locked = false;
        this.overlay.classList.remove('is-locked');
      } else {
        this._rendered = false;
        this.render();
      }
      this.onState({ active: this.active, locked: this.locked });
    }

    toggleActive() {
      this.setActive(!this.active);
    }

    toggleLock() {
      if (!this.active) return;
      this.locked = !this.locked;
      this.overlay.classList.toggle('is-locked', this.locked);
      this.onState({ active: this.active, locked: this.locked });
    }

    // בנעילה: חץ מזיז את הכרטיס שורה אחת. בקצה המסך הטקסט הוא שזז, והכרטיס נשאר במקומו.
    nudgeLines(n) {
      if (!this.active) return;
      const next = this.y + n * this.L;
      const height = this.surface.clientHeight;
      if ((n > 0 && next > height - 2 * this.L) || (n < 0 && next < 2 * this.L)) {
        this.scrollByLines(n);
      } else {
        this.rawY = next;
        this.render();
      }
    }
  }

  /* ───────────────────────── 5. קורא הטקסט ───────────────────────── */

  const CHUNK = 5000;      // התקרה של library.getBookContent
  const PARALLEL = 6;      // חלקים של אותו ספר אפשר לבקש במקביל (אחרי הקריאה הראשונה הוא במטמון)

  let readerContext = null;
  let isEmbedded = false;
  let currentLineIndex = 0;
  let lastReported = -1;
  let pendingNavigate = null;
  let loadGeneration = 0;
  let isLoading = false;
  let renderComplete = false;
  let readerController = null;
  let readerInitialized = false;
  let reportTimer = null;

  // בספרים מגיע HTML מתוך הספרייה (כולל ספריות מצורפות). משאירים רק עיצוב טקסט, בלי מאפיינים.
  const ALLOWED_TAGS = new Set(['b', 'strong', 'i', 'em', 'u', 'small', 'big', 'sup', 'sub', 'br', 'span',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
  const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>|<!--[\s\S]*?-->/g;

  function sanitizeLine(html) {
    if (html.indexOf('<') === -1) return html;
    return html.replace(TAG_RE, (match, close, name) => {
      if (!name) return '';
      const tag = name.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return '';
      return tag === 'br' ? '<br>' : '<' + close + tag + '>';
    });
  }

  function getBookIdentityParams(ctx) {
    const params = {};
    if (ctx.bookUid) {
      params.bookUid = ctx.bookUid;
    } else {
      if (ctx.id !== undefined && ctx.id !== null) params.id = ctx.id;
      if (ctx.bookId) params.bookId = ctx.bookId;
      if (ctx.type) params.type = ctx.type;
      if (ctx.source) params.source = ctx.source;
    }
    return params;
  }

  function isSameBook(incoming) {
    if (!readerContext || !incoming) return false;
    if (readerContext.bookUid && incoming.bookUid) return readerContext.bookUid === incoming.bookUid;
    return readerContext.bookId === incoming.bookId;
  }

  // הנתונים בשדות ה-current* של אירוע הסרגל ושל reader.getCurrentState → הקשר ספר של התוסף.
  function contextFromCurrent(o) {
    if (!o) return null;
    const bookId = o.currentBookId !== undefined && o.currentBookId !== null ? o.currentBookId : o.bookId;
    const id = o.currentId !== undefined && o.currentId !== null ? o.currentId : o.id;
    if ((bookId === undefined || bookId === null || bookId === '') && (id === undefined || id === null) && !o.bookUid) {
      return null;
    }
    return {
      embedded: false,
      bookUid: o.bookUid,
      id,
      bookId,
      title: o.currentBook || o.title,
      type: o.currentType || o.type,
      source: o.currentSource || o.source,
      currentIndex: toIndex(o.currentIndex !== undefined ? o.currentIndex : o.index)
    };
  }

  function errorMessage(error) {
    const code = error && error.code ? String(error.code) : '';
    if (code.indexOf('timeout') !== -1) return 'טעינת הספר ארכה יותר מדי. אפשר לנסות שוב.';
    if (code.indexOf('permission') !== -1 || code.indexOf('forbidden') !== -1) return 'אין הרשאה לקרוא את תוכן הספר.';
    if (code.indexOf('not_found') !== -1) return 'הספר לא נמצא.';
    return 'טעינת הספר נכשלה.';
  }

  async function fetchChunk(identity, offset, useDisplay) {
    const params = Object.assign({}, identity, { offset, limit: CHUNK });
    if (useDisplay) params.textReaderDisplay = true;
    const res = await apiCall('library.getBookContent', params);
    if (res.success && typeof res.data === 'string') return { ok: true, text: res.data };
    return { ok: false, error: res.error };
  }

  async function fetchChunkWithRetry(identity, offset, useDisplay) {
    const first = await fetchChunk(identity, offset, useDisplay);
    if (first.ok) return first;
    await new Promise((resolve) => setTimeout(resolve, 300));
    return fetchChunk(identity, offset, useDisplay);
  }

  /**
   * טוען את כל הטקסט. החלק הראשון רץ לבד (הוא טוען את הספר למטמון של אוצריא),
   * והשאר במקבצים של PARALLEL. אם חלק לא-אחרון חזר קצר מהמבוקש, חוזרים לטעינה
   * רציפה לפי האורך האמיתי, כדי שלעולם לא יחסר או יוכפל טקסט.
   * מחזיר null אם הטעינה בוטלה (נפתחה טעינה חדשה), וזורק שגיאה בכשל.
   */
  async function fetchBookText(gen, onProgress) {
    const identity = getBookIdentityParams(readerContext);
    let useDisplay = isEmbedded;

    let first = await fetchChunk(identity, 0, useDisplay);
    if (!first.ok && useDisplay) {
      useDisplay = false;
      first = await fetchChunk(identity, 0, false);
    }
    if (!first.ok) throw new Error(errorMessage(first.error));

    const parts = [first.text];
    let total = first.text.length;
    if (total < CHUNK) return first.text;

    let sequential = false;
    for (;;) {
      if (gen !== loadGeneration) return null;
      onProgress(total);

      const count = sequential ? 1 : PARALLEL;
      const offsets = [];
      for (let i = 0; i < count; i++) offsets.push(total + i * CHUNK);
      const results = await Promise.all(offsets.map((o) => fetchChunkWithRetry(identity, o, useDisplay)));
      if (gen !== loadGeneration) return null;

      let finished = false;
      let probeNext = false;
      for (let i = 0; i < results.length; i++) {
        const r = results[i];
        if (!r.ok) throw new Error(errorMessage(r.error));
        if (r.text.length === 0) { finished = true; break; }
        parts.push(r.text);
        total += r.text.length;
        if (r.text.length < CHUNK) {
          const rest = results.slice(i + 1);
          if (rest.some((x) => x.ok && x.text.length > 0)) {
            probeNext = true; // אי-התאמה: משליכים את המשך המקבץ וממשיכים רציף מהנקודה הנכונה
          } else if (i === results.length - 1 && !sequential) {
            probeNext = true; // קצר וגם אחרון במקבץ: בדיקה בודדת אם זה הסוף
          } else if (sequential) {
            probeNext = true; // ברציף, "קצר" מאושר כסוף רק אחרי שהבא אחריו ריק
          } else {
            finished = true;
          }
          break;
        }
      }
      if (finished) break;
      if (probeNext) sequential = true;
    }
    return parts.join('');
  }

  function applyReaderDisplay(display) {
    const content = $('bookContent');
    if (display && Number.isFinite(Number(display.fontSize)) && Number(display.fontSize) > 0) {
      content.style.setProperty('--book-size', Number(display.fontSize) + 'px');
    } else {
      content.style.removeProperty('--book-size');
    }
    if (readerController) readerController.refreshMetrics();
  }

  /* ── מצב טעינה ── */

  function showStatus(kind, text, withRetry) {
    $('readerStatus').hidden = false;
    $('readerStatus').classList.toggle('is-error', kind === 'error');
    $('statusSpinner').hidden = kind === 'error';
    $('statusText').textContent = text;
    $('statusRetryBtn').hidden = !withRetry;
  }

  function hideStatus() {
    $('readerStatus').hidden = true;
  }

  /* ── טעינה ורינדור ── */

  async function loadBook(target) {
    if (!readerContext) return;
    const gen = ++loadGeneration;
    isLoading = true;
    renderComplete = false;

    const content = $('bookContent');
    content.style.visibility = 'hidden';
    content.textContent = '';
    showStatus('loading', 'טוען את הספר…', false);

    let text;
    try {
      text = await fetchBookText(gen, (n) => {
        if (gen === loadGeneration) $('statusText').textContent = 'טוען את הספר… ' + Math.round(n / 1000) + 'K';
      });
    } catch (err) {
      if (gen === loadGeneration) {
        isLoading = false;
        showStatus('error', err && err.message ? err.message : 'טעינת הספר נכשלה.', true);
      }
      return;
    }
    if (text === null || gen !== loadGeneration) return;

    const lines = text.length ? text.replace(/\r/g, '').split('\n') : [];
    if (lines.length === 0) {
      isLoading = false;
      showStatus('error', 'לא נמצא תוכן להצגה בספר הזה.', false);
      return;
    }

    const reveal = () => {
      isLoading = false;
      content.style.visibility = '';
      hideStatus();
      const dest = pendingNavigate !== null ? pendingNavigate : target;
      pendingNavigate = null;
      readerController.refreshMetrics();
      scrollToLine(dest);
      reportLineIndex(dest, true);
      $('readerScroll').focus({ preventScroll: true });
    };

    // מרנדרים בפרוסות קצרות כדי לא לתקוע את הממשק. נחשפים אחרי שהיעד והמסך שמתחתיו מוכנים,
    // והשאר ממשיך להתווסף מתחת (הוספה בסוף לא מזיזה את מיקום הגלילה).
    const total = lines.length;
    const revealAfter = Math.min(total - 1, toIndex(target) + 120);
    let revealed = false;
    let i = 0;
    while (i < total) {
      if (gen !== loadGeneration) return;
      const frag = document.createDocumentFragment();
      const started = performance.now();
      while (i < total && performance.now() - started < 12) {
        const div = document.createElement('div');
        div.className = 'book-line';
        div.innerHTML = sanitizeLine(lines[i]);
        div.lineIndex = i;
        frag.appendChild(div);
        i++;
      }
      content.appendChild(frag);
      if (!revealed && i > revealAfter) {
        revealed = true;
        reveal();
      }
      await yieldToMain();
    }
    if (gen !== loadGeneration) return;
    if (!revealed) reveal();

    renderComplete = true;
    if (pendingNavigate !== null) {
      const idx = pendingNavigate;
      pendingNavigate = null;
      scrollToLine(idx);
      reportLineIndex(idx, true);
    }
  }

  function scrollToLine(index) {
    const content = $('bookContent');
    const count = content.children.length;
    const idx = toIndex(index);
    if (idx >= count && !renderComplete) {
      pendingNavigate = idx; // היעד עדיין לא רונדר
      return;
    }
    if (count === 0) return;
    const safe = Math.min(idx, count - 1);
    currentLineIndex = safe;
    const scroller = $('readerScroll');
    const L = readerController.L;
    // השורה תוצג בכ-30% מגובה המסך, מיושרת לרשת השורות
    const desired = content.offsetTop + content.children[safe].offsetTop - Math.round((scroller.clientHeight * 0.3) / L) * L;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = clamp(readerController.snapScrollTop(desired), 0, max);
  }

  /* ── דיווח מיקום לאוצריא (מסנכרן את חלונית המפרשים) ── */

  function reportLineIndex(idx, force) {
    const clean = toIndex(idx);
    if (!force && clean === lastReported) return;
    lastReported = clean;
    currentLineIndex = clean;
    if (isEmbedded) apiCall('reader.reportTextReaderLocation', { index: clean });
  }

  // השורה הנקראת: זו שמעל קצה הכרטיס כשהסימניה פעילה, ואחרת השורה העליונה הנראית.
  function readingLineIndex() {
    if (!readerController) return null;
    const c = readerController;
    const yScreen = c.active ? Math.max(0, c.y - c.L * 0.5) : 6;
    const el = c.lineAtDocY(yScreen + c.scroller.scrollTop);
    return el && el.lineIndex !== undefined ? el.lineIndex : null;
  }

  function scheduleReport() {
    if (reportTimer || !isEmbedded || isLoading) return;
    reportTimer = setTimeout(() => {
      reportTimer = null;
      const idx = readingLineIndex();
      if (idx !== null) reportLineIndex(idx, false);
    }, 250);
  }

  /* ── אתחול תצוגת הקורא ── */

  function initReaderView(ctx) {
    isEmbedded = Boolean(ctx && ctx.embedded);
    readerContext = ctx;
    currentLineIndex = toIndex(ctx.currentIndex !== undefined ? ctx.currentIndex : ctx.index);
    lastReported = -1;

    $('toolView').hidden = true;
    $('readerView').hidden = false;
    $('readerCommentaryBtn').hidden = isEmbedded;

    if (!readerInitialized) {
      readerInitialized = true;
      setupReaderControls();
    }
    applyReaderDisplay(ctx.display);
    syncForms();
    loadBook(currentLineIndex);
  }

  function setupReaderControls() {
    buildSettingsForm($('drawerSettings'), 'drawer');

    const toggleBtn = $('readerToggleBtn');
    const lockBtn = $('readerLockBtn');
    const settingsBtn = $('readerSettingsBtn');
    const panel = $('readerSettingsPanel');
    const scroller = $('readerScroll');

    readerController = new BookmarkController({
      surface: $('readerSurface'),
      scroller,
      content: $('bookContent'),
      overlay: $('readerOverlay'),
      onMove: scheduleReport,
      onState: ({ active, locked }) => {
        toggleBtn.setAttribute('aria-pressed', String(active));
        toggleBtn.title = (active ? 'כבה כרטיס סימניה' : 'הפעל כרטיס סימניה') + ' (Alt+B)';
        lockBtn.disabled = !active;
        lockBtn.setAttribute('aria-pressed', String(locked));
        lockBtn.title = (locked ? 'שחרור נעילה' : 'נעילת מיקום הכרטיס') + ' (L)';
        $('lockIconUse').setAttribute('href', locked ? '#i-lock' : '#i-unlock');
      }
    });
    readerController.setActive(Boolean(settings.autoEnable));

    // אחרי לחיצת עכבר על פקד מחזירים את המיקוד לטקסט, כדי שהמקלדת תמשיך לעבוד.
    const refocus = (e) => { if (e.detail > 0) scroller.focus({ preventScroll: true }); };

    toggleBtn.addEventListener('click', (e) => { readerController.toggleActive(); refocus(e); });
    lockBtn.addEventListener('click', (e) => { readerController.toggleLock(); refocus(e); });
    settingsBtn.addEventListener('click', () => setPanelOpen(panel.hidden));
    $('closePanelBtn').addEventListener('click', () => setPanelOpen(false));
    $('statusRetryBtn').addEventListener('click', () => loadBook(currentLineIndex));

    $('readerNativeBtn').addEventListener('click', () => {
      apiCall('reader.openBook', Object.assign({}, getBookIdentityParams(readerContext), {
        index: currentLineIndex,
        reader: 'native'
      }));
    });

    $('readerCommentaryBtn').addEventListener('click', async () => {
      const res = await apiCall('reader.setDefaultTextReader', { enabled: true });
      if (res.success) {
        await apiCall('reader.openBook', Object.assign({}, getBookIdentityParams(readerContext), { index: currentLineIndex }));
      } else {
        await apiCall('ui.showError', {
          message: 'לא ניתן להפעיל קורא ברירת מחדל: ' + (res.error && res.error.message ? res.error.message : 'שגיאה')
        });
      }
    });

    scroller.addEventListener('scroll', scheduleReport, { passive: true });

    // לחיצה על שורה מסנכרנת מיד את חלונית המפרשים
    scroller.addEventListener('click', (e) => {
      const el = readerController.lineAtDocY(
        e.clientY - scroller.getBoundingClientRect().top + scroller.scrollTop
      );
      if (el && el.lineIndex !== undefined) reportLineIndex(el.lineIndex, true);
      scroller.focus({ preventScroll: true });
    });
  }

  function setPanelOpen(open) {
    $('readerSettingsPanel').hidden = !open;
    $('readerSettingsBtn').setAttribute('aria-expanded', String(open));
    if (open) syncForms();
  }

  /* ── מקלדת ── */

  let previewController = null;

  function activeController() {
    return !$('readerView').hidden ? readerController : previewController;
  }

  function setupKeyboard() {
    document.addEventListener('keydown', (e) => {
      const c = activeController();
      if (!c) return;

      // e.code לא תלוי בפריסת המקלדת (עברית/אנגלית)
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyB') {
        e.preventDefault();
        c.toggleActive();
        return;
      }

      const t = e.target;
      const inField = t && t.closest && t.closest('input, select, textarea, [contenteditable="true"]');
      const onButton = t && t.closest && t.closest('button');
      if (inField || e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.code) {
        case 'Escape': {
          const panel = $('readerSettingsPanel');
          if (panel && !panel.hidden) setPanelOpen(false);
          else if (c.locked) c.toggleLock();
          else if (c.active) c.setActive(false);
          break;
        }
        case 'KeyL':
          if (c.active) {
            e.preventDefault();
            c.toggleLock();
          }
          break;
        case 'ArrowDown':
        case 'ArrowUp': {
          const dir = e.code === 'ArrowDown' ? 1 : -1;
          if (c.active && c.locked) {
            e.preventDefault();
            c.nudgeLines(dir);
          } else if (settings.scrollByLine) {
            e.preventDefault();
            c.scrollByLines(dir * settings.scrollLines);
          }
          break;
        }
        case 'PageDown':
        case 'PageUp':
        case 'Space': {
          if (e.code === 'Space' && onButton) break; // רווח על כפתור הוא הפעלה שלו
          if (!settings.scrollByLine) break;
          e.preventDefault();
          const dir = e.code === 'PageUp' || (e.code === 'Space' && e.shiftKey) ? -1 : 1;
          c.pageScroll(dir);
          break;
        }
        default:
          break;
      }
    });
  }

  /* ───────────────────────── 6. לשונית הכלים ───────────────────────── */

  let toolViewInitialized = false;

  async function refreshDefaultReaderStatus() {
    const statusText = $('defaultReaderStatusText');
    const badge = $('defaultReaderBadge');
    const btn = $('toggleDefaultReaderBtn');

    const setBadge = (text, on) => {
      badge.textContent = text;
      badge.classList.toggle('is-on', on);
    };

    if (!hasOtzaria) {
      statusText.textContent = 'תצוגה מקדימה מקומית (מחוץ לאוצריא). התקינו את קובץ ה-.otzplugin באוצריא כדי להפעיל כקורא ברירת מחדל.';
      setBadge('תצוגה מקדימה', false);
      btn.disabled = true;
      return;
    }

    const res = await apiCall('reader.getDefaultTextReader', {});
    if (!res.success) {
      statusText.textContent = 'גרסת אוצריא הזו אינה תומכת בקורא טקסט מותאם (נדרשת גרסה 0.9.98.1 ומעלה).';
      setBadge('לא נתמך', false);
      btn.disabled = true;
      return;
    }

    const enabled = Boolean(res.data && res.data.enabled);
    btn.disabled = false;
    btn.dataset.enabled = enabled ? '1' : '0';
    if (enabled) {
      statusText.textContent = 'התוסף פעיל כקורא הטקסט ברירת המחדל. פתחו כל ספר טקסט כדי ללמוד עם כרטיס הסימניה. אפשר לחזור לקורא הרגיל מסרגל הספר.';
      setBadge('פעיל', true);
      btn.textContent = 'כבה קורא ברירת מחדל';
    } else {
      statusText.textContent = 'התוסף אינו מוגדר כקורא ברירת מחדל. הפעלה תציג בכרטיס הסימניה את כל ספרי הטקסט, עם חלונית המפרשים של אוצריא.';
      setBadge('לא פעיל', false);
      btn.textContent = 'הפעל כקורא ברירת מחדל';
    }
  }

  function initToolView() {
    $('toolView').hidden = false;
    $('readerView').hidden = true;
    if (toolViewInitialized) {
      syncForms();
      refreshDefaultReaderStatus();
      return;
    }
    toolViewInitialized = true;

    buildSettingsForm($('toolSettings'), 'tool');

    const previewSurface = $('previewSurface');
    const previewToggleBtn = $('previewToggleBtn');
    previewController = new BookmarkController({
      surface: previewSurface,
      scroller: $('previewScroll'),
      content: $('previewContent'),
      overlay: previewSurface.querySelector('.bookmark-overlay'),
      onState: ({ active, locked }) => {
        previewToggleBtn.textContent = active ? (locked ? 'מצב מצביע: נעול' : 'מצב מצביע: פעיל') : 'מצב מצביע: כבוי';
      }
    });
    previewController.setActive(true);
    previewToggleBtn.addEventListener('click', () => previewController.toggleActive());

    const toggleBtn = $('toggleDefaultReaderBtn');
    toggleBtn.addEventListener('click', async () => {
      const nextEnabled = toggleBtn.dataset.enabled !== '1';
      const res = await apiCall('reader.setDefaultTextReader', { enabled: nextEnabled });
      if (res.success) {
        await apiCall('ui.showSuccess', {
          message: nextEnabled ? 'סימניה ללימוד הופעלה כקורא ברירת מחדל.' : 'חזרתם לקורא הטקסט הרגיל של אוצריא.'
        });
        await refreshDefaultReaderStatus();
      } else {
        await apiCall('ui.showError', {
          message: 'לא ניתן לשנות את קורא ברירת המחדל: ' + (res.error && res.error.message ? res.error.message : 'שגיאה')
        });
      }
    });

    refreshDefaultReaderStatus();
  }

  // פתיחה מכפתור הסרגל. האירוע נושא את הספר הנוכחי בשדות current*.
  async function openFromToolbar(payload) {
    let ctx = contextFromCurrent(payload);
    if (!ctx) {
      const state = await apiCall('reader.getCurrentState', {});
      if (state.success) ctx = contextFromCurrent(state.data);
    }
    if (!ctx) {
      await apiCall('ui.showWarning', { message: 'אין ספר טקסט פתוח כרגע במסך העיון.' });
      return;
    }
    if (ctx.type && ctx.type !== 'text') {
      await apiCall('ui.showWarning', { message: 'הסימניה ללימוד פועלת על ספרי טקסט בלבד.' });
      return;
    }
    openedViaToolbarTs = Date.now();
    initReaderView(ctx);
    if (ctx.title) {
      apiCall('ui.setTabInfo', { title: ctx.title });
    }
  }

  /* ───────────────────────── 7. אתחול ואירועי אוצריא ───────────────────────── */

  let booted = false;
  let ready = false;
  let pendingToolbar = null;
  let openedViaToolbarTs = 0;

  function setToolbarButtonMode(inBookmarkMode) {
    if (!hasOtzaria) return;
    if (inBookmarkMode) {
      apiCall('reader.updateToolbarItem', {
        id: 'open-study-bookmark',
        title: 'חזור לקורא רגיל',
        icon: 'book_24_regular',
        openPlugin: false,
        param: 'switch-to-native'
      });
    } else {
      apiCall('reader.updateToolbarItem', {
        id: 'open-study-bookmark',
        title: 'פתח בסימניה ללימוד',
        icon: 'bookmark_24_regular',
        openPlugin: true,
        param: 'open-current-book'
      });
    }
  }

  async function boot(payload) {
    if (booted) return;
    booted = true;

    // קודם ערכת הנושא (סינכרונית מה-payload), ואז הגדרות, כדי שלא יהיה הבהוב של ברירות מחדל.
    if (payload && payload.theme) {
      applyTheme(payload.theme);
    } else if (hasOtzaria) {
      const res = await apiCall('app.getTheme', {});
      if (res.success && res.data) applyTheme(res.data);
    }
    await loadSettings();
    setupKeyboard();

    if (payload && payload.reader && payload.reader.embedded) {
      initReaderView(payload.reader);
      setToolbarButtonMode(true);
    } else {
      initToolView();
      setToolbarButtonMode(false);
    }

    ready = true;
    if (pendingToolbar) {
      const p = pendingToolbar;
      pendingToolbar = null;
      openFromToolbar(p);
    }
  }

  async function onResumed() {
    const res = await apiCall('app.getTheme', {});
    if (res.success && res.data) applyThemeAndRefresh(res.data);
    refreshSettingsFromStorage();
    setToolbarButtonMode(isEmbedded);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refreshSettingsFromStorage();
      setToolbarButtonMode(isEmbedded);
    } else {
      flushSave();
      if (isEmbedded) setToolbarButtonMode(false);
    }
  });
  window.addEventListener('focus', refreshSettingsFromStorage);
  window.addEventListener('pagehide', () => {
    flushSave();
    if (isEmbedded) setToolbarButtonMode(false);
  });

  if (hasOtzaria && typeof window.Otzaria.on === 'function') {
    // אין fallback מבוסס טיימר: plugin.boot נושא את זהות הספר של הקורא המשובץ,
    // ואם נתחיל בלעדיו, כרטיסיית ספר תציג בטעות את לשונית הכלים.
    window.Otzaria.on('plugin.boot', (payload) => { boot(payload); });
    window.Otzaria.on('theme.changed', (theme) => applyThemeAndRefresh(theme));
    window.Otzaria.on('plugin.resumed', onResumed);
    window.Otzaria.on('plugin.suspended', () => {
      flushSave();
      if (isEmbedded) setToolbarButtonMode(false);
    });

    window.Otzaria.on('plugin.page_opened', () => {
      // לחיצה על התוסף מתפריט "כלים" פותחת תמיד את דף ההגדרות (אלא אם נפתחה כרגע מכפתור הסרגל).
      if (ready && !isEmbedded && Date.now() - openedViaToolbarTs > 1500) {
        initToolView();
        apiCall('ui.setTabInfo', { title: 'סימניה ללימוד' });
      }
    });

    window.Otzaria.on('reader.toolbar_item_clicked', (payload) => {
      if (!payload) return;
      if (isEmbedded && payload.param === 'switch-to-native') {
        if (readerContext) {
          setToolbarButtonMode(false);
          apiCall('reader.openBook', {
            ...identity(readerContext),
            index: currentLineIndex,
            reader: 'native'
          });
        }
        return;
      }
      if (!isEmbedded && (payload.param === 'open-current-book' || payload.param === 'switch-to-native' || payload.itemId === 'open-study-bookmark' || payload.id === 'open-study-bookmark')) {
        openedViaToolbarTs = Date.now();
        if (ready) openFromToolbar(payload);
        else pendingToolbar = payload;
      }
    });

    window.Otzaria.on('reader.textReaderNavigate', (payload) => {
      if (!ready || !isEmbedded || !isSameBook(payload)) return;
      const idx = toIndex(payload.currentIndex);
      if (isLoading) pendingNavigate = idx;
      else {
        scrollToLine(idx);
        reportLineIndex(idx, true);
      }
    });

    window.Otzaria.on('reader.textReaderCommand', (cmd) => {
      if (!ready || !isEmbedded || !cmd || !isSameBook(cmd)) return;
      if (cmd.action === 'settings') {
        setPanelOpen($('readerSettingsPanel').hidden);
      } else if (cmd.action === 'advance') {
        readerController.pageScroll(Number(cmd.direction) < 0 ? -1 : 1);
      } else if (cmd.action === 'display') {
        if (cmd.display) {
          readerContext.display = cmd.display;
          applyReaderDisplay(cmd.display);
        }
        loadBook(currentLineIndex);
      }
    });
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => boot(null));
  } else {
    boot(null);
  }

  // נקודת בדיקה: זמינה רק כשהדף נטען עם window.__SB_TEST__ (בדיקות אוטומטיות מחוץ לאוצריא).
  if (typeof window.__SB_TEST__ === 'object' && window.__SB_TEST__ !== null) {
    Object.assign(window.__SB_TEST__, {
      sanitizeLine, normalizeSettings, fetchBookText, loadBook, initReaderView, contextFromCurrent,
      BookmarkController, getSettings: () => settings, setReaderContext: (c, e) => { readerContext = c; isEmbedded = e; },
      bumpGeneration: () => loadGeneration
    });
  }
})();
