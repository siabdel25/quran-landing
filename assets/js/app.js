/* ==========================================================================
   app.js — Quran Book : racine Vue + composants (Options API, script classique)

   Sommaire
     1. Utilitaires : stockage, normalisation, surlignage, mise en forme arabe
     2. Store partagé (données, pagination, favoris, marque-pages, réglages)
     3. Composants : HeroBook, BookPage, BookView, SearchBar, IndexPanel,
        Favorites (+ BookmarkPanel), StatCounter
     4. Application racine : scroll-spy, reveal, parallax (IntersectionObserver)
   ========================================================================== */
(function () {
  'use strict';

  var Vue_ = window.Vue;
  var createApp = Vue_.createApp, reactive = Vue_.reactive, watch = Vue_.watch, markRaw = Vue_.markRaw;

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SETTINGS_KEY = 'quran_settings', FAV_KEY = 'quran_favorites', BM_KEY = 'quran_bookmarks', LAST_KEY = 'quran_last';
  var FLIP_MS = 850;

  /* ======================================================================
     1. UTILITAIRES
     ====================================================================== */

  /* --- Stockage : localStorage protégé (mode privé, quota, accès refusé) --- */
  var storage = {
    get: function (key, fallback) {
      try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignoré */ }
    }
  };

  var clamp = function (n, min, max) { return Math.min(max, Math.max(min, n)); };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* --- Détection de langue : un seul caractère arabe suffit --- */
  var AR_RE = /[؀-ۿ]/;
  function isArabic(s) { return AR_RE.test(s); }

  /* --- Normalisation (recherche) ------------------------------------------
     Arabe : retire les diacritiques [ً-ٟ], l'alif poignard (ٰ),
             le tatweel, les petits signes coraniques (ۖ-ۭ, dont ۝),
             unifie alif (أ إ آ ٱ → ا), ى → ي, ة → ه.
     Latin : NFD puis suppression des accents combinants, minuscules.
     normMap conserve, pour chaque caractère normalisé, l'index du caractère
     d'origine : cela permet de surligner le texte ORIGINAL (accents compris). */
  function normChar(ch) {
    var c = ch.charCodeAt(0);
    if ((c >= 0x064B && c <= 0x065F) || c === 0x0670 || c === 0x0640 || (c >= 0x06D6 && c <= 0x06ED)) return '';
    if (ch === '’' || ch === '‘') return "'";
    if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0x0750 && c <= 0x08FF) || (c >= 0xFB50 && c <= 0xFEFF)) {
      if (ch === 'أ' || ch === 'إ' || ch === 'آ' || ch === 'ٱ') return 'ا';
      if (ch === 'ى') return 'ي';
      if (ch === 'ة') return 'ه';
      return ch;
    }
    if (ch === 'œ' || ch === 'Œ') return 'oe';
    return ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  /* normChar ne dépend que du caractère : on mémorise son résultat. Le texte
     n'emploie que quelques centaines de caractères distincts, ce qui évite
     l'appel coûteux à String.prototype.normalize pour chaque lettre latine.
     Le résultat reste identique caractère par caractère, donc l'index, la
     requête et normMap (surlignage) restent cohérents. */
  var normCache = new Array(65536); // indexé par unité de code UTF-16, comme text[i]
  function normCode(text, i) {
    var c = text.charCodeAt(i), r = normCache[c];
    if (r === undefined) { r = normChar(text[i]); normCache[c] = r; }
    return r;
  }
  function normCharC(ch) { return normCode(ch, 0); }
  function normMap(text) {
    var norm = '', map = [];
    for (var i = 0; i < text.length; i++) {
      var n = normCode(text, i);
      for (var k = 0; k < n.length; k++) { norm += n[k]; map.push(i); }
    }
    return { norm: norm, map: map };
  }
  function normalize(text) {
    text = String(text);
    var norm = '';
    for (var i = 0; i < text.length; i++) norm += normCode(text, i);
    return norm;
  }

  /* --- Surlignage <mark> : repère les termes dans le texte normalisé, remonte
         aux indices d'origine, fusionne les intervalles, échappe le HTML. --- */
  function highlight(text, terms) {
    var nm = normMap(text), ranges = [];
    terms.forEach(function (t) {
      if (!t) return;
      var i = 0;
      while ((i = nm.norm.indexOf(t, i)) !== -1) {
        var start = nm.map[i], end = nm.map[i + t.length - 1] + 1;
        while (end < text.length && normCharC(text[end]) === '') end++; // garde les diacritiques finaux
        ranges.push([start, end]);
        i += t.length;
      }
    });
    if (!ranges.length) return escapeHtml(text);
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [ranges[0].slice()];
    for (var r = 1; r < ranges.length; r++) {
      var last = merged[merged.length - 1];
      if (ranges[r][0] <= last[1]) last[1] = Math.max(last[1], ranges[r][1]);
      else merged.push(ranges[r].slice());
    }
    var out = '', pos = 0;
    merged.forEach(function (m) {
      out += escapeHtml(text.slice(pos, m[0])) + '<mark>' + escapeHtml(text.slice(m[0], m[1])) + '</mark>';
      pos = m[1];
    });
    return out + escapeHtml(text.slice(pos));
  }

  /* --- Mise en forme du texte coranique ------------------------------------
     madda (ٓ U+0653)            → rouge   (.madda, lettre + madda enveloppées)
     signes de pause ۖ-ۜ (06D6-06DC) → bleu    (.waqf)
     fin de verset ۝ + numéro    → or      (.ayah-number, ajouté par le composant) */
  function formatArabic(text) {
    var h = escapeHtml(text);
    h = h.replace(/([ء-يٱ][ً-ْٰ]*ٓ[ً-ْٰ]*)/g, '<span class="madda">$1</span>');
    h = h.replace(/([ۖ-ۜ])/g, '<span class="waqf">$1</span>');
    return h;
  }
  function arabicDigits(n) { return String(n).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }); }
  function stripAr(text) { return text.replace(/[ً-ٰٟۖ-ۭ]/g, ''); }

  function prefersDark() { return window.matchMedia('(prefers-color-scheme: dark)').matches; }
  function scrollToId(id) {
    var el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
  }

  var BISMILLAH = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';

  /* ======================================================================
     2. STORE PARTAGÉ
     ====================================================================== */
  var saved = storage.get(SETTINGS_KEY, {}) || {};
  var store = reactive({
    ready: false,
    error: '',
    quran: null,
    index: null,
    pages: [],          // pagination logique (voir paginate)
    searchIndex: [],    // entrées normalisées pour la recherche
    page: 0,            // index (0-based) de la page courante
    target: null,       // { s, a } : verset à mettre en évidence
    fontSize: clamp(parseInt(saved.fontSize, 10) || 26, 18, 36),
    translation: ['fr', 'en', 'off'].indexOf(saved.translation) >= 0 ? saved.translation : 'fr',
    dark: typeof saved.dark === 'boolean' ? saved.dark : prefersDark(),
    darkChosen: typeof saved.dark === 'boolean', // vrai seulement après un choix explicite
    favorites: [],      // [{ surahId, ayahId, page, timestamp }]
    bookmarks: [],
    toastMsg: ''
  });
  var ayahPage = new Map();   // "s:a" → index de page
  var firstPage = new Map();  // surahId → index de la 1re page de la sourate
  var surahNames = new Map(); // id → { name_ar, name_fr, name_en } (114 sourates)
  var toastTimer = null, targetTimer = null;

  /* Pagination logique : chaque sourate démarre une nouvelle page ; on remplit
     la page tant que le « poids » (longueur arabe + traduction + marge) ≤ budget. */
  var PAGE_BUDGET = 1000;
  function paginate(quran) {
    var pages = [];
    ayahPage.clear(); firstPage.clear();
    quran.surahs.forEach(function (s) {
      var cur = null, weight = 0;
      s.ayahs.forEach(function (a) {
        var w = stripAr(a.text_ar).length * 1.6 + (a.text_fr || '').length + 70;
        if (!cur || (weight + w > PAGE_BUDGET && cur.ayahs.length)) {
          var isFirst = !cur;
          cur = { index: pages.length, surah: s, ayahs: [], first: isFirst, juz: a.juz };
          pages.push(cur);
          weight = 0;
          if (isFirst) firstPage.set(s.id, cur.index);
        }
        cur.ayahs.push(a);
        weight += w;
        ayahPage.set(s.id + ':' + a.id, cur.index);
      });
    });
    return pages;
  }

  function buildSearchIndex(quran) {
    var list = [];
    quran.surahs.forEach(function (s) {
      s.ayahs.forEach(function (a) {
        list.push({
          s: s.id, a: a.id, surah: s,
          ar: a.text_ar, fr: a.text_fr, en: a.text_en,
          ar_n: normalize(a.text_ar), fr_n: normalize(a.text_fr), en_n: normalize(a.text_en)
        });
      });
    });
    return list;
  }

  function fetchJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ' : HTTP ' + r.status);
      return r.json();
    });
  }

  /* Marque-pages : la page est recalculée à partir du verset (pagination
     déterministe), ce qui garantit 1 ≤ page ≤ store.pages.length et la
     cohérence avec le panneau, qui ouvre le verset. Les entrées dont le verset
     n'existe pas sont retirées, puis on garde une seule entrée par page (la
     première, donc l'existante plutôt que l'importée). Nécessite les données
     chargées : appelée à la fin de load() et après un import. */
  function normalizeBookmarks() {
    var seen = new Set(), kept = [];
    store.bookmarks.forEach(function (b) {
      var idx = ayahPage.get(b.surahId + ':' + b.ayahId);
      if (idx === undefined || seen.has(idx)) return;
      seen.add(idx);
      if (b.page !== idx + 1) b.page = idx + 1;
      kept.push(b);
    });
    if (kept.length !== store.bookmarks.length) store.bookmarks.splice.apply(store.bookmarks, [0, store.bookmarks.length].concat(kept));
  }

  var actions = {
    load: function () {
      store.error = ''; store.ready = false;
      return Promise.all([fetchJSON('data/quran.json'), fetchJSON('data/index.json')]).then(function (res) {
        var quran = res[0], index = res[1];
        index.surahs.forEach(function (s) { surahNames.set(s.id, s); });
        store.quran = markRaw(quran);
        store.index = markRaw(index);
        store.pages = markRaw(paginate(quran));
        store.searchIndex = markRaw(buildSearchIndex(quran));
        var last = parseInt(storage.get(LAST_KEY, 0), 10) || 0;
        store.page = clamp(last, 0, Math.max(0, store.pages.length - 1));
        normalizeBookmarks();
        store.ready = true;
      }).catch(function (e) {
        store.error = 'Les données du livre n\'ont pas pu être chargées (' + e.message + '). ' +
          'Ouvrez la page via un serveur local : python3 -m http.server 8000, puis http://localhost:8000.';
      });
    },
    toast: function (msg) {
      store.toastMsg = msg;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { store.toastMsg = ''; }, 2600);
    },
    surahName: function (id) { return surahNames.get(id) || { name_ar: '', name_fr: 'Sourate ' + id, name_en: '' }; },
    getAyah: function (s, a) {
      if (!store.quran) return null;
      var sur = store.quran.surahs.find(function (x) { return x.id === s; });
      return sur ? (sur.ayahs.find(function (x) { return x.id === a; }) || null) : null;
    },
    hasSurah: function (id) { return firstPage.has(id); },
    goToPage: function (i) { store.page = clamp(i, 0, Math.max(0, store.pages.length - 1)); },
    /* Navigue vers un verset ; scroll=true amène aussi la vue sur #book */
    goToAyah: function (s, a, scroll) {
      var idx = ayahPage.get(s + ':' + a);
      if (idx === undefined) {
        actions.toast('Ce verset est introuvable.');
        return false;
      }
      store.target = { s: s, a: a };
      clearTimeout(targetTimer);
      targetTimer = setTimeout(function () { store.target = null; }, 2600);
      store.page = idx;
      if (scroll !== false) scrollToId('book');
      return true;
    },
    goToSurah: function (id) {
      if (!firstPage.has(id)) {
        var n = actions.surahName(id);
        actions.toast('« ' + n.name_fr + ' » est introuvable dans le livre.');
        return false;
      }
      store.page = firstPage.get(id);
      scrollToId('book');
      return true;
    },
    goToJuz: function (n) {
      var p = store.pages.find(function (pg) { return pg.ayahs.some(function (a) { return a.juz === n; }); });
      if (!p) { actions.toast('Le juz ' + n + ' est introuvable dans le livre.'); return false; }
      store.page = p.index;
      scrollToId('book');
      return true;
    },
    /* --- Favoris --- */
    isFavorite: function (s, a) {
      return store.favorites.some(function (f) { return f.surahId === s && f.ayahId === a; });
    },
    toggleFavorite: function (s, a) {
      var i = store.favorites.findIndex(function (f) { return f.surahId === s && f.ayahId === a; });
      if (i >= 0) { store.favorites.splice(i, 1); actions.toast('Retiré des favoris'); return; }
      var pg = ayahPage.get(s + ':' + a);
      store.favorites.push({ surahId: s, ayahId: a, page: pg === undefined ? 0 : pg + 1, timestamp: Date.now() });
      actions.toast('Ajouté aux favoris');
    },
    removeFavorite: function (f) {
      var i = store.favorites.indexOf(f);
      if (i >= 0) { store.favorites.splice(i, 1); actions.toast('Retiré des favoris'); }
    },
    /* --- Marque-pages (une entrée par page logique, numérotée à partir de 1) --- */
    isBookmarked: function (pageIdx) {
      return store.bookmarks.some(function (b) { return b.page === pageIdx + 1; });
    },
    toggleBookmark: function (pageIdx) {
      var pg = store.pages[pageIdx];
      if (!pg) return;
      var i = store.bookmarks.findIndex(function (b) { return b.page === pageIdx + 1; });
      if (i >= 0) { store.bookmarks.splice(i, 1); actions.toast('Marque-page retiré'); return; }
      store.bookmarks.push({ surahId: pg.surah.id, ayahId: pg.ayahs[0].id, page: pageIdx + 1, timestamp: Date.now() });
      actions.toast('Page ' + (pageIdx + 1) + ' marquée');
    },
    removeBookmark: function (b) {
      var i = store.bookmarks.indexOf(b);
      if (i >= 0) { store.bookmarks.splice(i, 1); actions.toast('Marque-page retiré'); }
    },
    /* --- Export / Import JSON --- */
    exportJSON: function () {
      var payload = { version: 1, exportedAt: new Date().toISOString(), favorites: store.favorites, bookmarks: store.bookmarks };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'quran-favoris.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      actions.toast('Export téléchargé');
    },
    importJSON: function (file) {
      if (!file) return;
      if (file.size > 1024 * 1024) { actions.toast('Fichier trop volumineux (1 Mo maximum).'); return; }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(reader.result);
          var added = 0;
          var clean = function (e) {
            if (!e || !Number.isInteger(e.surahId) || !Number.isInteger(e.ayahId)) return null;
            if (e.surahId < 1 || e.surahId > 114 || e.ayahId < 1 || e.ayahId > 286) return null;
            return {
              surahId: e.surahId, ayahId: e.ayahId,
              page: Number.isInteger(e.page) && e.page >= 0 ? e.page : 0,
              timestamp: Number.isFinite(e.timestamp) ? e.timestamp : Date.now()
            };
          };
          (Array.isArray(data.favorites) ? data.favorites : []).slice(0, 2000).forEach(function (raw) {
            var e = clean(raw);
            if (e && !actions.isFavorite(e.surahId, e.ayahId)) { store.favorites.push(e); added++; }
          });
          /* Marque-pages : page recalculée depuis le verset et dédoublonnage par
             page dans normalizeBookmarks(). Si les données ne sont pas encore
             chargées, load() fera ce travail ; le compte est alors provisoire. */
          var before = store.bookmarks.length;
          (Array.isArray(data.bookmarks) ? data.bookmarks : []).slice(0, 2000).forEach(function (raw) {
            var e = clean(raw);
            if (e) store.bookmarks.push(e);
          });
          if (store.ready) normalizeBookmarks();
          added += store.bookmarks.length - before;
          actions.toast(added ? added + ' élément(s) importé(s)' : 'Aucun nouvel élément à importer');
        } catch (err) {
          actions.toast('Import impossible : ce fichier n\'est pas un export valide.');
        }
      };
      reader.onerror = function () { actions.toast('Lecture du fichier impossible.'); };
      reader.readAsText(file);
    }
  };

  /* Restauration + persistance (localStorage) */
  (function restore() {
    var clean = function (list) {
      return (Array.isArray(list) ? list : []).filter(function (e) { return e && Number.isInteger(e.surahId) && Number.isInteger(e.ayahId); });
    };
    clean(storage.get(FAV_KEY, [])).forEach(function (e) { store.favorites.push(e); });
    clean(storage.get(BM_KEY, [])).forEach(function (e) { store.bookmarks.push(e); });
  })();
  watch(function () { return store.favorites; }, function (v) { storage.set(FAV_KEY, v); }, { deep: true });
  watch(function () { return store.bookmarks; }, function (v) { storage.set(BM_KEY, v); }, { deep: true });
  watch(function () { return store.page; }, function (v) { storage.set(LAST_KEY, v); });
  /* Tant que l'utilisateur n'a pas choisi, suivre les changements du thème système */
  (function () {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function (e) { if (!store.darkChosen) store.dark = e.matches; };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  })();
  Vue_.watchEffect(function () {
    var settings = { fontSize: store.fontSize, translation: store.translation };
    if (store.darkChosen) settings.dark = store.dark; // sinon on suit le thème du système
    storage.set(SETTINGS_KEY, settings);
    document.documentElement.setAttribute('data-bs-theme', store.dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', store.dark ? '#1a1a1a' : '#f5efe0');
  });

  /* ======================================================================
     3. COMPOSANTS
     ====================================================================== */
  var app = createApp({
    data: function () {
      return {
        store: store,
        active: 'hero',
        year: new Date().getFullYear(),
        nav: [
          { id: 'hero', label: 'Accueil' }, { id: 'features', label: 'Fonctionnalités' },
          { id: 'book', label: 'Livre' }, { id: 'search', label: 'Recherche' },
          { id: 'index', label: 'Index' }, { id: 'favorites', label: 'Favoris' }
        ]
      };
    },
    methods: {
      toggleDark: function () { store.darkChosen = true; store.dark = !store.dark; },
      closeNav: function () {
        var el = this.$refs.navCollapse;
        if (el && el.classList.contains('show') && window.bootstrap) {
          window.bootstrap.Collapse.getOrCreateInstance(el, { toggle: false }).hide();
        }
      }
    },
    mounted: function () {
      var self = this;
      actions.load();

      /* --- IntersectionObserver #1 : reveal en fondu (.reveal → .visible) --- */
      var revealEls = document.querySelectorAll('.reveal');
      if ('IntersectionObserver' in window && !REDUCED) {
        var revealIO = new IntersectionObserver(function (entries) {
          entries.forEach(function (e) {
            if (e.isIntersecting) { e.target.classList.add('visible'); revealIO.unobserve(e.target); }
          });
        }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
        revealEls.forEach(function (el) { revealIO.observe(el); });
      } else {
        revealEls.forEach(function (el) { el.classList.add('visible'); });
      }

      /* --- IntersectionObserver #2 : scroll-spy (la section au centre de l'écran est active) --- */
      var ids = this.nav.map(function (n) { return n.id; });
      if ('IntersectionObserver' in window) {
        var spyIO = new IntersectionObserver(function (entries) {
          entries.forEach(function (e) {
            if (e.isIntersecting && ids.indexOf(e.target.id) >= 0) self.active = e.target.id;
          });
        }, { rootMargin: '-45% 0px -50% 0px' });
        ids.forEach(function (id) { var el = document.getElementById(id); if (el) spyIO.observe(el); });
      }

      /* --- Parallax léger du livre du hero (rAF, désactivé si mouvement réduit) --- */
      var art = document.querySelector('.hero-art');
      if (art && !REDUCED) {
        var ticking = false;
        window.addEventListener('scroll', function () {
          if (ticking) return;
          ticking = true;
          requestAnimationFrame(function () {
            art.style.transform = 'translateY(' + (Math.min(window.scrollY, 900) * 0.08).toFixed(1) + 'px)';
            ticking = false;
          });
        }, { passive: true });
      }
    }
  });

  /* --- HeroBook : mini-livre CSS 3D, un feuillet se retourne toutes les 3 s --- */
  app.component('hero-book', {
    data: function () {
      return {
        step: 0,
        timer: null,
        leaves: [
          { front: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', back: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ' },
          { front: 'قُلْ هُوَ اللَّهُ أَحَدٌ', back: 'اللَّهُ الصَّمَدُ' },
          { front: 'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ', back: 'قُلْ أَعُوذُ بِرَبِّ النَّاسِ' }
        ]
      };
    },
    mounted: function () {
      var self = this;
      if (REDUCED) return;
      this.timer = setInterval(function () { self.step = (self.step + 1) % (self.leaves.length + 1); }, 3000);
    },
    beforeUnmount: function () { clearInterval(this.timer); },
    template: '\
      <div class="mini-stage hero-art" role="img" aria-label="Aperçu animé d\'un livre dont les pages se tournent">\
        <div class="mini-book">\
          <div class="mini-base left"><div class="mini-page"><span class="orn">۞</span></div></div>\
          <div class="mini-base"><div class="mini-page"><span class="orn">۞</span></div></div>\
          <div class="mini-leaf" v-for="(l, i) in leaves" :key="i" :class="{ flipped: step > i }"\
               :style="{ zIndex: step > i ? i + 1 : 10 - i }">\
            <div class="mini-face"><div class="mini-page" lang="ar" dir="rtl">{{ l.front }}</div></div>\
            <div class="mini-face mini-back"><div class="mini-page" lang="ar" dir="rtl">{{ l.back }}</div></div>\
          </div>\
          <div class="mini-spine"></div>\
        </div>\
      </div>'
  });

  /* --- BookPage : une page (en-tête, versets, pied avec progression) --- */
  app.component('book-page', {
    props: { page: Object, total: Number, fontSize: Number, translation: String, target: Object },
    data: function () { return { store: store }; },
    computed: {
      trSize: function () { return Math.round(15 + (this.fontSize - 18) * 0.25); },
      showBismillah: function () { return this.page && this.page.first && this.page.surah.id !== 1 && this.page.surah.id !== 9; },
      revelation: function () { return this.page && this.page.surah.revelation === 'Medinan' ? 'Médinoise' : 'Mecquoise'; },
      progress: function () { return this.page ? Math.round(((this.page.index + 1) / this.total) * 100) : 0; }
    },
    methods: {
      fmt: formatArabic,
      endMark: function (a) { return '۝' + arabicDigits(a.id); },
      isFav: function (a) { return actions.isFavorite(this.page.surah.id, a.id); },
      isTarget: function (a) { return !!this.target && this.target.s === this.page.surah.id && this.target.a === a.id; },
      toggleFav: function (a) { actions.toggleFavorite(this.page.surah.id, a.id); },
      isMarked: function () { return actions.isBookmarked(this.page.index); },
      toggleMark: function () { actions.toggleBookmark(this.page.index); }
    },
    template: '\
      <article class="book-page" :class="{ blank: !page }" :aria-label="page ? \'Page \' + (page.index + 1) + \' sur \' + total : \'Page blanche\'">\
        <span v-if="!page" aria-hidden="true">۞</span>\
        <template v-else>\
          <header class="page-head">\
            <span class="ph-surah"><span class="ar" lang="ar">{{ page.surah.name_ar }}</span><span>{{ page.surah.name_fr }}</span></span>\
            <span class="ph-right">\
              <span>Juz {{ page.juz }} · p. {{ page.index + 1 }}</span>\
              <button type="button" class="ph-ribbon" @click="toggleMark" :aria-pressed="isMarked() ? \'true\' : \'false\'"\
                      :aria-label="isMarked() ? \'Retirer le marque-page de cette page\' : \'Marquer cette page\'">\
                <i class="bi" :class="isMarked() ? \'bi-bookmark-fill\' : \'bi-bookmark\'" aria-hidden="true"></i>\
              </button>\
            </span>\
          </header>\
          <div class="page-body" tabindex="0" :aria-label="\'Versets de la sourate \' + page.surah.name_fr">\
            <div class="surah-banner" v-if="page.first">\
              <span class="ar" lang="ar">سورة {{ page.surah.name_ar }}</span>\
              <span class="sub">{{ page.surah.name_fr }} · {{ page.surah.name_en }} · {{ revelation }}</span>\
            </div>\
            <p class="bismillah" lang="ar" dir="rtl" v-if="showBismillah">' + BISMILLAH + '</p>\
            <div class="ayah" v-for="a in page.ayahs" :key="a.id" :class="{ \'is-target\': isTarget(a) }">\
              <div class="ayah-ar" lang="ar" dir="rtl" :style="{ fontSize: fontSize + \'px\' }">\
                <span v-html="fmt(a.text_ar)"></span> <span class="ayah-end ayah-number" aria-label="verset" v-text="endMark(a)"></span>\
              </div>\
              <button type="button" class="fav-btn" @click="toggleFav(a)" :aria-pressed="isFav(a) ? \'true\' : \'false\'"\
                      :aria-label="(isFav(a) ? \'Retirer des favoris : \' : \'Ajouter aux favoris : \') + \'verset \' + a.id">\
                <i class="bi" :class="isFav(a) ? \'bi-star-fill\' : \'bi-star\'" aria-hidden="true"></i>\
              </button>\
              <p class="ayah-tr" v-if="translation !== \'off\'" :lang="translation" :style="{ fontSize: trSize + \'px\' }">{{ a[\'text_\' + translation] }}</p>\
            </div>\
          </div>\
          <footer class="page-foot">\
            Page {{ page.index + 1 }} / {{ total }}\
            <div class="progress" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100" aria-label="Progression dans le livre">\
              <div class="progress-bar" :style="{ width: progress + \'%\' }"></div>\
            </div>\
          </footer>\
        </template>\
      </article>'
  });

  /* --- BookView : livre interactif (flip 3D, clavier, swipe, réglages) --- */
  app.component('book-view', {
    data: function () {
      return {
        store: store,
        mq: null,
        double: window.matchMedia('(min-width: 992px)').matches,
        cur: 0,          // unité affichée : double page (spread) ou page
        shown: false,    // vrai une fois la première page affichée (sans animation)
        flip: null,      // { from, to, dir, id } pendant l'animation
        flipSeq: 0,
        timer: null,
        inView: false,
        io: null,
        touchX: 0, touchY: 0
      };
    },
    computed: {
      total: function () { return store.pages.length; },
      units: function () { return this.double ? Math.ceil(store.pages.length / 2) : store.pages.length; },
      base: function () { return this.flip ? this.flip.to : this.cur; },
      atStart: function () { return this.base <= 0; },
      atEnd: function () { return this.base >= this.units - 1; },
      view: function () {
        var P = store.pages, c = this.cur, f = this.flip;
        var pg = function (i) { return P[i] || null; };
        var left = null, right, leaf = null;
        if (this.double) {
          left = pg(2 * c + 1); right = pg(2 * c);
          if (f && f.dir === 'fwd') {
            left = pg(2 * f.to + 1); right = pg(2 * f.from);
            leaf = { dir: 'fwd', front: pg(2 * f.from + 1), back: pg(2 * f.to) };
          } else if (f) {
            right = pg(2 * f.to); left = pg(2 * f.from + 1);
            leaf = { dir: 'bwd', front: pg(2 * f.from), back: pg(2 * f.to + 1) };
          }
        } else {
          right = pg(c);
          if (f && f.dir === 'fwd') { right = pg(f.to); leaf = { dir: 'fwd', front: pg(f.from) }; }
          else if (f) { right = pg(f.from); leaf = { dir: 'bwd', front: pg(f.to) }; }
        }
        if (leaf) leaf.id = f.id; // clé unique : remonte le feuillet pour relancer l'animation CSS
        return { left: left, right: right, leaf: leaf };
      },
      indicator: function () {
        var n = store.page + 1, t = this.total;
        if (!this.double) return 'Page ' + n + ' / ' + t;
        var a = this.cur * 2 + 1, b = Math.min(a + 1, t);
        return a === b ? 'Page ' + a + ' / ' + t : 'Pages ' + a + '–' + b + ' / ' + t;
      },
      pageMarked: function () { return actions.isBookmarked(store.page); }
    },
    watch: {
      'store.page': function (p) { this.onPage(p); },
      'store.ready': function (v) { if (v) this.showDirect(); }
    },
    methods: {
      unitOf: function (p) { return this.double ? Math.floor(p / 2) : p; },
      /* Affiche directement la page courante, sans feuillet (premier affichage) */
      showDirect: function () {
        clearTimeout(this.timer);
        this.flip = null;
        this.cur = this.unitOf(store.page);
        this.shown = true;
      },
      onPage: function (p) {
        if (!store.ready) return;
        if (!this.shown) { this.showDirect(); return; } // reprise de lecture : pas de feuilletage
        var t = this.unitOf(p);
        if (this.flip) this.finish();
        if (t === this.cur) return;
        this.start(t);
      },
      /* Lance le feuillet ; la fin est détectée par animationend (+ filet de sécurité) */
      start: function (to) {
        var self = this;
        if (REDUCED) { this.cur = to; return; }
        this.flip = { from: this.cur, to: to, dir: to > this.cur ? 'fwd' : 'bwd', id: ++this.flipSeq };
        clearTimeout(this.timer);
        this.timer = setTimeout(function () { self.finish(); }, FLIP_MS + 200);
      },
      finish: function () {
        if (!this.flip) return;
        clearTimeout(this.timer);
        this.cur = this.flip.to;
        this.flip = null;
      },
      go: function (delta) {
        var t = this.base + delta;
        if (t < 0 || t >= this.units) return;
        actions.goToPage(this.double ? t * 2 : t);
      },
      /* Livre arabe : reliure à droite. Flèche ← = page suivante, → = précédente. */
      onKey: function (e) {
        if (!this.inView || e.altKey || e.ctrlKey || e.metaKey) return;
        var t = e.target;
        if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); this.go(1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); this.go(-1); }
      },
      /* Swipe : de gauche à droite = page suivante (on tire la page vers la reliure) */
      ts: function (e) { var t = e.changedTouches[0]; this.touchX = t.clientX; this.touchY = t.clientY; },
      te: function (e) {
        var t = e.changedTouches[0], dx = t.clientX - this.touchX, dy = t.clientY - this.touchY;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        this.go(dx > 0 ? 1 : -1);
      },
      onMq: function (e) {
        if (this.flip) this.finish();
        this.double = e.matches;
        this.cur = this.unitOf(store.page);
      },
      reload: function () { actions.load(); },
      toggleMark: function () { actions.toggleBookmark(store.page); }
    },
    mounted: function () {
      var self = this;
      if (store.ready) this.showDirect();
      this._key = function (e) { self.onKey(e); };
      window.addEventListener('keydown', this._key);
      this.mq = window.matchMedia('(min-width: 992px)');
      this._mq = function (e) { self.onMq(e); };
      if (this.mq.addEventListener) this.mq.addEventListener('change', this._mq); else this.mq.addListener(this._mq);
      if ('IntersectionObserver' in window) {
        this.io = new IntersectionObserver(function (en) { self.inView = en[0].isIntersecting; }, { threshold: 0.3 });
        this.io.observe(this.$el);
      } else { this.inView = true; }
    },
    beforeUnmount: function () {
      window.removeEventListener('keydown', this._key);
      if (this.mq) { if (this.mq.removeEventListener) this.mq.removeEventListener('change', this._mq); else this.mq.removeListener(this._mq); }
      if (this.io) this.io.disconnect();
      clearTimeout(this.timer);
    },
    template: '\
      <div class="bookview">\
        <div v-if="store.error" class="book-state" role="alert">\
          <p><strong>Le livre ne s\'ouvre pas.</strong></p>\
          <p>{{ store.error }}</p>\
          <button type="button" class="btn btn-gold" @click="reload">Réessayer</button>\
        </div>\
        <div v-else-if="!store.ready" class="book-state" aria-busy="true">Chargement du livre…</div>\
        <template v-else>\
          <div class="book-controls" role="group" aria-label="Réglages de lecture">\
            <div class="ctl">\
              <label for="fs-range">Taille du texte</label>\
              <input id="fs-range" type="range" min="18" max="36" step="1" v-model.number="store.fontSize">\
              <output for="fs-range">{{ store.fontSize }} px</output>\
            </div>\
            <div class="ctl">\
              <span class="ctl-label" id="tr-label">Traduction</span>\
              <div class="seg" role="radiogroup" aria-labelledby="tr-label">\
                <input type="radio" name="tr" id="tr-fr" value="fr" v-model="store.translation"><label for="tr-fr">FR</label>\
                <input type="radio" name="tr" id="tr-en" value="en" v-model="store.translation"><label for="tr-en">EN</label>\
                <input type="radio" name="tr" id="tr-off" value="off" v-model="store.translation"><label for="tr-off">Sans</label>\
              </div>\
            </div>\
            <button type="button" class="btn-mark" @click="toggleMark" :aria-pressed="pageMarked ? \'true\' : \'false\'">\
              <i class="bi" :class="pageMarked ? \'bi-bookmark-fill\' : \'bi-bookmark\'" aria-hidden="true"></i>\
              {{ pageMarked ? \'Page marquée\' : \'Marquer cette page\' }}\
            </button>\
          </div>\
          <div class="book-stage" @touchstart.passive="ts" @touchend="te">\
            <div class="book" :class="{ double: double }">\
              <div class="slot slot-left" v-if="double">\
                <book-page :page="view.left" :total="total" :font-size="store.fontSize" :translation="store.translation" :target="store.target"></book-page>\
              </div>\
              <div class="slot slot-right">\
                <book-page :page="view.right" :total="total" :font-size="store.fontSize" :translation="store.translation" :target="store.target"></book-page>\
              </div>\
              <div class="spine" v-if="double"></div>\
              <div class="leaf" v-if="view.leaf" :key="view.leaf.id" :class="view.leaf.dir" @animationend.self="finish" aria-hidden="true">\
                <div class="leaf-face leaf-front">\
                  <book-page :page="view.leaf.front" :total="total" :font-size="store.fontSize" :translation="store.translation" :target="null"></book-page>\
                </div>\
                <div class="leaf-face leaf-back" v-if="double">\
                  <book-page :page="view.leaf.back" :total="total" :font-size="store.fontSize" :translation="store.translation" :target="null"></book-page>\
                </div>\
              </div>\
            </div>\
          </div>\
          <div class="book-nav" dir="rtl">\
            <button type="button" class="btn btn-outline-gold" :disabled="atStart" @click="go(-1)" aria-label="Page précédente">\
              <i class="bi bi-arrow-right" aria-hidden="true"></i> <span class="lbl">Précédent</span>\
            </button>\
            <span class="indicator" dir="ltr">{{ indicator }}</span>\
            <button type="button" class="btn btn-gold" :disabled="atEnd" @click="go(1)" aria-label="Page suivante">\
              <span class="lbl">Suivant</span> <i class="bi bi-arrow-left" aria-hidden="true"></i>\
            </button>\
          </div>\
          <p class="visually-hidden" aria-live="polite">{{ indicator }}</p>\
        </template>\
      </div>'
  });

  /* --- SearchBar : recherche live, détection de langue, debounce 300 ms --- */
  app.component('search-bar', {
    data: function () { return { store: store, query: '', term: '', results: [], timer: null, lang: '', truncated: false, total: 0 }; },
    computed: {
      keywords: function () { return store.index ? store.index.keywords : []; },
      hasQuery: function () { return this.term.length > 0; },
      status: function () {
        if (!this.hasQuery) return 'Saisissez au moins 2 lettres.';
        var n = this.total;
        return n === 0 ? 'Aucun résultat' : n + ' résultat' + (n > 1 ? 's' : '') + (this.truncated ? ' (60 premiers affichés)' : '');
      },
      langLabel: function () {
        return { ar: 'Arabe détecté', latin: 'Français / anglais détecté', mixed: 'Arabe + français / anglais détectés' }[this.lang] || '';
      }
    },
    watch: {
      /* La traduction affichée pour une recherche en arabe suit le réglage du lecteur */
      'store.translation': function () { if (this.term) this.run(); },
      /* Debounce 300 ms : on n'interroge l'index qu'une fois la frappe terminée */
      query: function () {
        var self = this;
        clearTimeout(this.timer);
        this.timer = setTimeout(function () { self.run(); }, 300);
      }
    },
    methods: {
      run: function () {
        var q = this.query.trim();
        var terms = normalize(q).split(/\s+/).filter(Boolean);
        if (terms.join('').length < 2) { this.term = ''; this.results = []; this.lang = ''; this.truncated = false; this.total = 0; return; }
        this.term = q;
        /* Chaque terme est cherché dans sa langue : arabe dans le texte arabe,
           latin dans la traduction française ou anglaise. */
        var arTerms = terms.filter(isArabic), latTerms = terms.filter(function (t) { return !isArabic(t); });
        this.lang = arTerms.length ? (latTerms.length ? 'mixed' : 'ar') : 'latin';
        var tl = store.translation; // traduction affichée pour une recherche en arabe seul
        var all = function (field, list) { return list.every(function (t) { return field.indexOf(t) !== -1; }); };
        /* 1) Filtrer sur l'index normalisé (peu coûteux) et compter. */
        var hits = [];
        for (var i = 0; i < store.searchIndex.length; i++) {
          var e = store.searchIndex[i], fr = false, en = false;
          if (arTerms.length && !all(e.ar_n, arTerms)) continue;
          if (latTerms.length) {
            fr = all(e.fr_n, latTerms); en = all(e.en_n, latTerms);
            if (!fr && !en) continue;
          }
          hits.push({ e: e, fr: fr, en: en });
        }
        /* 2) Construire le HTML (surlignage) des 60 premiers seulement. */
        this.total = hits.length;
        this.truncated = hits.length > 60;
        this.results = hits.slice(0, 60).map(function (h) {
          var e = h.e, tr = [];
          if (latTerms.length) {
            if (h.fr) tr.push({ lang: 'FR', html: highlight(e.fr, latTerms) });
            if (h.en) tr.push({ lang: 'EN', html: highlight(e.en, latTerms) });
          } else if (tl === 'fr' || tl === 'en') {
            tr.push({ lang: tl.toUpperCase(), html: escapeHtml(e[tl]) });
          }
          var n = actions.surahName(e.s);
          return {
            key: e.s + ':' + e.a, s: e.s, a: e.a,
            ref: n.name_fr + ' · ' + e.s + ':' + e.a,
            ar: arTerms.length ? highlight(e.ar, arTerms) : escapeHtml(e.ar),
            tr: tr
          };
        });
      },
      pick: function (k) { this.query = k.q; },
      open: function (r) { actions.goToAyah(r.s, r.a, true); },
      clear: function () { this.query = ''; this.run(); }
    },
    template: '\
      <div class="search-box">\
        <div class="search-input-wrap">\
          <i class="bi bi-search" aria-hidden="true"></i>\
          <input class="search-input" type="search" name="q" id="search-q" v-model="query" placeholder="Rechercher : miséricorde, mercy, الله…"\
                 aria-label="Rechercher un verset en arabe, français ou anglais" autocomplete="off" spellcheck="false" @keydown.esc="clear">\
        </div>\
        <div class="search-meta">\
          <span>{{ langLabel }}</span>\
          <span role="status" aria-live="polite">{{ status }}</span>\
        </div>\
        <div class="chips" v-if="keywords.length" role="group" aria-label="Suggestions de recherche">\
          <button type="button" class="chip" v-for="k in keywords" :key="k.q" @click="pick(k)" :lang="k.lang === \'ar\' ? \'ar\' : null">{{ k.q }}</button>\
        </div>\
        <ul class="results" v-if="results.length">\
          <li v-for="r in results" :key="r.key">\
            <button type="button" class="result" @click="open(r)">\
              <span class="result-ref">{{ r.ref }}</span>\
              <span class="result-ar" lang="ar" dir="rtl" v-html="r.ar"></span>\
              <span class="result-tr" v-for="t in r.tr" :key="t.lang"><strong>{{ t.lang }}</strong> <span v-html="t.html"></span></span>\
            </button>\
          </li>\
        </ul>\
        <div class="empty-state" v-else-if="hasQuery">\
          <p class="mb-1"><strong>Aucun résultat pour « {{ term }} »</strong></p>\
          <p class="mb-0">Essayez un mot plus court ou une suggestion ci-dessus.</p>\
        </div>\
      </div>'
  });

  /* --- IndexPanel : onglets Sourates / Juz (nav-tabs Bootstrap) --- */
  app.component('index-panel', {
    data: function () { return { store: store, tab: 'surahs', filter: '' }; },
    computed: {
      surahs: function () {
        if (!store.index) return [];
        var f = normalize(this.filter.trim());
        if (!f) return store.index.surahs;
        return store.index.surahs.filter(function (s) {
          return String(s.id) === f || normalize(s.name_fr + ' ' + s.name_en + ' ' + s.name_ar).indexOf(f) !== -1;
        });
      },
      juzList: function () { return store.index ? store.index.juz : []; }
    },
    methods: {
      readable: function (id) { return actions.hasSurah(id); },
      openSurah: function (s) { actions.goToSurah(s.id); },
      openJuz: function (j) { actions.goToJuz(j.id); },
      tabKey: function (e) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          this.tab = this.tab === 'surahs' ? 'juz' : 'surahs';
          this.$nextTick(function () { var b = document.getElementById('tab-' + this.tab); if (b) b.focus(); }.bind(this));
        }
      }
    },
    template: '\
      <div class="index-wrap">\
        <div v-if="!store.index" class="empty-state">Chargement de l\'index…</div>\
        <template v-else>\
          <ul class="nav nav-tabs" role="tablist" aria-label="Index du Coran" @keydown="tabKey">\
            <li class="nav-item" role="presentation">\
              <button type="button" class="nav-link" :class="{ active: tab === \'surahs\' }" id="tab-surahs" role="tab"\
                      :aria-selected="tab === \'surahs\'" aria-controls="panel-surahs" :tabindex="tab === \'surahs\' ? 0 : -1" @click="tab = \'surahs\'">Sourates (114)</button>\
            </li>\
            <li class="nav-item" role="presentation">\
              <button type="button" class="nav-link" :class="{ active: tab === \'juz\' }" id="tab-juz" role="tab"\
                      :aria-selected="tab === \'juz\'" aria-controls="panel-juz" :tabindex="tab === \'juz\' ? 0 : -1" @click="tab = \'juz\'">Juz (1–30)</button>\
            </li>\
          </ul>\
          <div v-show="tab === \'surahs\'" id="panel-surahs" role="tabpanel" aria-labelledby="tab-surahs">\
            <div class="index-tools">\
              <input type="search" name="filter" id="index-filter" v-model="filter" aria-label="Filtrer les sourates par nom ou numéro" placeholder="Filtrer : nom ou numéro" autocomplete="off">\
            </div>\
            <ul class="index-list" aria-label="Liste des sourates">\
              <li v-for="s in surahs" :key="s.id">\
                <button type="button" class="index-item" @click="openSurah(s)">\
                  <span class="index-num">{{ s.id }}</span>\
                  <span class="index-names"><strong>{{ s.name_fr }}</strong><span v-if="readable(s.id)" class="tag-readable">Lisible</span><small>{{ s.name_en }} · {{ s.ayahs }} versets · juz {{ s.juz }}</small></span>\
                  <span class="index-ar" lang="ar">{{ s.name_ar }}</span>\
                </button>\
              </li>\
              <li v-if="!surahs.length" class="p-3 text-center fav-empty">Aucune sourate ne correspond à « {{ filter }} ».</li>\
            </ul>\
          </div>\
          <div v-show="tab === \'juz\'" id="panel-juz" role="tabpanel" aria-labelledby="tab-juz">\
            <ul class="index-list mt-3" aria-label="Liste des juz">\
              <li v-for="j in juzList" :key="j.id">\
                <button type="button" class="index-item" @click="openJuz(j)">\
                  <span class="index-num">{{ j.id }}</span>\
                  <span class="index-names"><strong>Juz {{ j.id }}</strong><small>Commence à {{ j.name_fr }} ({{ j.surah }}:{{ j.ayah }})</small></span>\
                  <span class="index-ar" lang="ar">{{ j.name_ar }}</span>\
                </button>\
              </li>\
            </ul>\
          </div>\
        </template>\
      </div>'
  });

  /* --- BookmarkPanel : liste live des marque-pages --- */
  app.component('bookmark-panel', {
    data: function () { return { store: store }; },
    computed: {
      rows: function () {
        return store.bookmarks.slice().sort(function (a, b) { return a.page - b.page; }).map(function (b) {
          var ay = actions.getAyah(b.surahId, b.ayahId);
          return { b: b, name: actions.surahName(b.surahId).name_fr, ar: ay ? ay.text_ar : '' };
        });
      }
    },
    methods: {
      open: function (b) { actions.goToAyah(b.surahId, b.ayahId, true); },
      remove: function (b) { actions.removeBookmark(b); }
    },
    template: '\
      <div class="fav-panel">\
        <h3><i class="bi bi-bookmark-fill" aria-hidden="true"></i> Marque-pages ({{ rows.length }})</h3>\
        <p class="fav-empty" v-if="!rows.length">Aucun marque-page. Utilisez « Marquer cette page » dans le livre.</p>\
        <ul class="fav-list" v-else>\
          <li class="fav-row" v-for="r in rows" :key="r.b.page + \'-\' + r.b.timestamp">\
            <button type="button" class="fav-open" @click="open(r.b)">\
              <span class="ref">Page {{ r.b.page }} · {{ r.name }}</span>\
              <span class="ar" lang="ar" dir="rtl">{{ r.ar }}</span>\
            </button>\
            <button type="button" class="fav-remove" @click="remove(r.b)" :aria-label="\'Retirer le marque-page de la page \' + r.b.page"><i class="bi bi-x-lg" aria-hidden="true"></i></button>\
          </li>\
        </ul>\
      </div>'
  });

  /* --- Favorites : compteur, listes live, export / import --- */
  app.component('favorites-panel', {
    data: function () { return { store: store }; },
    computed: {
      rows: function () {
        return store.favorites.slice().sort(function (a, b) { return b.timestamp - a.timestamp; }).map(function (f) {
          var ay = actions.getAyah(f.surahId, f.ayahId);
          return { f: f, name: actions.surahName(f.surahId).name_fr, ar: ay ? ay.text_ar : '' };
        });
      }
    },
    methods: {
      open: function (f) { actions.goToAyah(f.surahId, f.ayahId, true); },
      remove: function (f) { actions.removeFavorite(f); },
      exportJSON: function () { actions.exportJSON(); },
      pickFile: function () { this.$refs.file.click(); },
      onFile: function (e) { actions.importJSON(e.target.files[0]); e.target.value = ''; }
    },
    template: '\
      <div>\
        <div class="fav-counter" aria-live="polite">\
          <span><strong>{{ store.favorites.length }}</strong>favori{{ store.favorites.length > 1 ? \'s\' : \'\' }}</span>\
          <span><strong>{{ store.bookmarks.length }}</strong>marque-page{{ store.bookmarks.length > 1 ? \'s\' : \'\' }}</span>\
        </div>\
        <div class="fav-tools">\
          <button type="button" class="btn btn-outline-gold" @click="exportJSON"><i class="bi bi-download" aria-hidden="true"></i> Exporter en JSON</button>\
          <button type="button" class="btn btn-outline-gold" @click="pickFile"><i class="bi bi-upload" aria-hidden="true"></i> Importer un JSON</button>\
          <input ref="file" type="file" accept="application/json,.json" class="d-none" @change="onFile" aria-label="Choisir un fichier JSON à importer" tabindex="-1">\
        </div>\
        <div class="row g-4">\
          <div class="col-lg-6">\
            <div class="fav-panel">\
              <h3><i class="bi bi-star-fill" aria-hidden="true"></i> Favoris ({{ rows.length }})</h3>\
              <p class="fav-empty" v-if="!rows.length">Aucun favori. Cliquez sur l\'étoile d\'un verset dans le livre.</p>\
              <ul class="fav-list" v-else>\
                <li class="fav-row" v-for="r in rows" :key="r.f.surahId + \':\' + r.f.ayahId">\
                  <button type="button" class="fav-open" @click="open(r.f)">\
                    <span class="ref">{{ r.name }} · {{ r.f.surahId }}:{{ r.f.ayahId }}</span>\
                    <span class="ar" lang="ar" dir="rtl">{{ r.ar }}</span>\
                  </button>\
                  <button type="button" class="fav-remove" @click="remove(r.f)" :aria-label="\'Retirer des favoris : \' + r.name + \' verset \' + r.f.ayahId"><i class="bi bi-x-lg" aria-hidden="true"></i></button>\
                </li>\
              </ul>\
            </div>\
          </div>\
          <div class="col-lg-6"><bookmark-panel></bookmark-panel></div>\
        </div>\
      </div>'
  });

  /* --- StatCounter : compteur animé (requestAnimationFrame) au passage dans l'écran --- */
  app.component('stat-counter', {
    props: { target: Number, label: String },
    data: function () { return { value: 0, io: null, raf: 0 }; },
    computed: { display: function () { return Math.round(this.value).toLocaleString('fr-FR'); } },
    methods: {
      animate: function () {
        var self = this, start = performance.now(), dur = 1600, to = this.target;
        var step = function (now) {
          var t = Math.min(1, (now - start) / dur);
          self.value = to * (1 - Math.pow(1 - t, 3)); // easeOutCubic
          if (t < 1) self.raf = requestAnimationFrame(step); else self.value = to;
        };
        this.raf = requestAnimationFrame(step);
      }
    },
    mounted: function () {
      var self = this;
      if (REDUCED || !('IntersectionObserver' in window)) { this.value = this.target; return; }
      this.io = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting) { self.animate(); self.io.disconnect(); }
      }, { threshold: 0.6 });
      this.io.observe(this.$el);
    },
    beforeUnmount: function () { if (this.io) this.io.disconnect(); cancelAnimationFrame(this.raf); },
    template: '<div><div class="stat-num">{{ display }}</div><div class="stat-label">{{ label }}</div></div>'
  });

  /* ======================================================================
     4. DÉMARRAGE
     ====================================================================== */
  app.mount('#app');
})();
