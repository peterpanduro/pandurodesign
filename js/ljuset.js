/* Ljuset, one category per screen. The pieces live in index.html (articles); this script reads them from there.
   The page scrolls and snaps natively (CSS scroll-snap); nothing here takes over the scroll.
   For still pictures: ?ljus=0.6,0.4 pins the light, ?stilla=1 reduced motion, ?idag=2027-09-01. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement, body = doc.body;
  var Q = new URLSearchParams(location.search);
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches || Q.has('stilla');
  var COARSE = matchMedia('(pointer: coarse)').matches;
  var PIN = Q.get('ljus') ? Q.get('ljus').split(',').map(Number) : null;

  function $(s, el) { return (el || doc).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(s)); }
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ---------------- the pieces, read from the page ---------------- */
  var VERK = $$('article.verk').map(function (a) {
    var img = $('img', a);
    return {
      id: a.id, fam: a.dataset.fam, art: a, img: img,
      nr: $('.nr', a).textContent, full: $('.full', a).textContent, kort: $('.kort', a).textContent, om: $('.om', a).textContent,
      fakta: $$('.fakta div', a).map(function (d) { return [$('dt', d).textContent, $('dd', d).textContent]; }),
      fler: $$('.fler a', a).map(function (l) { return { src: l.getAttribute('href'), w: +l.dataset.w, h: +l.dataset.h, ljus: l.dataset.ljus || '' }; }),
      w: +img.getAttribute('width'), h: +img.getAttribute('height'),
      b: a.dataset.b === '1',
      obj: a.dataset.obj ? a.dataset.obj.split(',').map(Number) : null,
      cm: a.dataset.cm ? a.dataset.cm.split('x').map(Number) : null
    };
  });
  var BYID = {};
  VERK.forEach(function (v) { BYID[v.id] = v; });
  var FAMNAMN = { ring: ['Ringar', 'ringar'], halsband: ['Halsband', 'halsband'], set: ['Halsband och örhängen', 'set'], reflex: ['Reflexer', 'reflexer'] };

  // rings keep their size relative to each other in the drawer too
  VERK.forEach(function (v) { if (v.fam === 'ring') $('.bild', v.art).style.setProperty('--s', (0.5 + 0.5 * Math.max(v.cm[0], v.cm[1]) / 2.5).toFixed(3)); });

  var saker = [];   // everything the light can fall on in the current view: {el, a, b, glans, cx, cy, w, h}
  function bildlager(v, holder, cls) {
    // second photo (same ring, other light) and a glint layer made from the same picture's own highlights
    var s = { v: v, holder: holder, a: $('img', holder), b: null, glans: null, sken: null, cx: 0, cy: 0, w: 1, h: 1, ob: -1, og: -1, os: -1 };
    s.a.classList.add('a');
    return s;
  }
  function vacka(s, stor) {
    // create the extra layers the first time a piece comes near the screen
    if (s.vaken) return; s.vaken = true;
    if (true) {
      // glow: the piece's own colours, blurred, lying under it; it comes up as the light comes close
      if (!s.stor) {
        var k = new Image(); k.alt = ''; k.className = 'sken'; k.decoding = 'async';
        k.onload = function () { s.sken = k; s.os = -1; };
        k.src = s.a.currentSrc || s.a.src;
        s.holder.insertBefore(k, s.a);
      }
      var g = new Image(); g.alt = ''; g.className = 'glans'; g.decoding = 'async';
      g.onload = function () { s.glans = g; s.og = -1; };
      g.src = s.a.currentSrc || s.a.src;   // laddat: the same file again, no extra download
      s.holder.appendChild(g);
    }
  }

  // the showcase on the first screen: a few pieces per category, each category one link
  var hemSaker = [];
  $$('.kbild').forEach(function (box) {
    box.dataset.visa.split(' ').forEach(function (id, i) {
      if (matchMedia('(max-width: 760px)').matches && i > (box.parentNode.classList.contains('k-ring') ? 1 : 0)) return;   // not shown on a phone, not fetched either
      var v = BYID[id], yta = el('span', 'bildyta'), img = new Image();
      img.alt = ''; img.width = v.w; img.height = v.h; img.decoding = 'async';
      img.src = 'img/hem/' + id + '.webp?v=60d033';
      yta.style.setProperty('--ar', (v.w / v.h).toFixed(4));
      yta.appendChild(img); box.appendChild(yta);
      var s = bildlager(v, yta); s.laddad = true; s.link = box.parentNode; hemSaker.push(s);
    });
  });
  // the chosen pieces on the category screens
  var valSaker = $$('.kategori .verk').map(function (k) {
    var v = BYID[k.dataset.id], bild = $('.bild', k), s = bildlager(v, bild);
    bild.style.setProperty('--s', $('.bild', v.art).style.getPropertyValue('--s') || 1);
    s.link = $('h3 a', k); return s;
  });
  var ladSaker = VERK.map(function (v) { var s = bildlager(v, $('.bild', v.art)); s.link = $('h3 a', v.art); return s; });

  /* ---------------- markets ---------------- */
  var MAN = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  var DAG = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
  function datum(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function kommande() {
    var idag = Q.get('idag') ? datum(Q.get('idag')) : new Date(); idag.setHours(0, 0, 0, 0);
    return (window.MARKNADER || []).filter(function (m) { return m && m.datum && datum(m.slut || m.datum) >= idag; })
      .sort(function (a, b) { return datum(a.datum) - datum(b.datum); });
  }
  function spann(m, lang) {
    var a = datum(m.datum), b = m.slut ? datum(m.slut) : null;
    var s = a.getDate() + (b ? (a.getMonth() === b.getMonth() ? '–' + b.getDate() : ' ' + MAN[a.getMonth()] + ' – ' + b.getDate()) : '') + ' ' + MAN[(b || a).getMonth()] + ' ' + (b || a).getFullYear();
    return lang ? (b ? DAG[a.getDay()] + '–' + DAG[b.getDay()] : DAG[a.getDay()]) + ' ' + s : s;
  }
  // a month at a time, Monday first; market days are buttons that point out the market in the list
  function kalender(list) {
    var ruta = el('div', 'kalender'), huvud = el('div', 'kalhuvud'), titel = el('h3'), tab = el('table');
    var idag = Q.get('idag') ? datum(Q.get('idag')) : new Date(); idag.setHours(0, 0, 0, 0);
    var start = list.length ? datum(list[0].datum) : idag, ar = start.getFullYear(), man = start.getMonth(), vald = null;
    titel.setAttribute('aria-live', 'polite'); titel.id = 'kal-h'; tab.setAttribute('aria-labelledby', 'kal-h');
    function knapp(text, namn, steg) {
      var b = el('button', 'kalknapp', text); b.type = 'button'; b.setAttribute('aria-label', namn);
      b.addEventListener('click', function () { var d = new Date(ar, man + steg, 1); ar = d.getFullYear(); man = d.getMonth(); rita(); });
      return b;
    }
    var bak = knapp('\u2190', 'Föregående månad', -1), fram = knapp('\u2192', 'Nästa månad', 1);
    var nuknapp = el('button', 'kalknapp kalidag', 'Idag'); nuknapp.type = 'button'; nuknapp.setAttribute('aria-label', 'Idag, visa den här månaden');
    nuknapp.addEventListener('click', function () { ar = idag.getFullYear(); man = idag.getMonth(); rita(); fram.focus({ preventScroll: true }); });
    huvud.appendChild(titel); huvud.appendChild(nuknapp); huvud.appendChild(bak); huvud.appendChild(fram);
    ruta.appendChild(huvud); ruta.appendChild(tab);
    function markera(m) {
      vald = m;
      $$('.datum li').forEach(function (li, i) { li.classList.toggle('vald', list[i] === m); });
    }
    function rita() {
      titel.textContent = MAN[man].charAt(0).toUpperCase() + MAN[man].slice(1) + ' ' + ar;
      bak.disabled = ar * 12 + man <= idag.getFullYear() * 12 + idag.getMonth();
      nuknapp.disabled = ar === idag.getFullYear() && man === idag.getMonth();
      tab.textContent = '';
      var rad = el('tr'), th = el('thead'), tb = el('tbody');
      ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'].forEach(function (d) { var h = el('th', '', d); h.scope = 'col'; rad.appendChild(h); });
      th.appendChild(rad); tab.appendChild(th);
      var tom = (new Date(ar, man, 1).getDay() + 6) % 7, antal = new Date(ar, man + 1, 0).getDate();
      for (var c = 0; c < 42; c++) {                    // always six weeks, so the page never jumps
        if (c % 7 === 0) { rad = el('tr'); tb.appendChild(rad); }
        var td = el('td'), dag = c - tom + 1; rad.appendChild(td);
        if (dag < 1 || dag > antal) continue;
        var d = new Date(ar, man, dag), m = list.filter(function (x) { return d >= datum(x.datum) && d <= datum(x.slut || x.datum); })[0];
        if (+d === +idag) { td.className = 'idag'; td.setAttribute('aria-current', 'date'); }
        if (!m) { td.textContent = dag; continue; }
        var b = el('button', m === vald ? 'vald' : '', String(dag)); b.type = 'button';
        b.setAttribute('aria-label', dag + ' ' + MAN[man] + ': ' + m.namn); b.title = m.namn;
        (function (m, dag) {
          b.addEventListener('click', function () {
            markera(m); rita();
            var ny = $$('button', tab).filter(function (x) { return x.textContent === String(dag); })[0]; if (ny) ny.focus({ preventScroll: true });
          });
        })(m, dag);
        td.appendChild(b);
      }
      tab.appendChild(tb);
    }
    rita();
    return { el: ruta, visa: function (m) { var d = datum(m.datum); ar = d.getFullYear(); man = d.getMonth(); markera(m); rita(); } };
  }
  function platsOchTid(m) { return [m.plats, m.tid && 'kl.\u00a0' + m.tid].filter(Boolean).join(', '); }
  function lank(text, namn, href) {                       // opens beside the site, so the visitor does not lose it
    var a = el('a', 'lank', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', namn + ' (öppnas i ny flik)'); return a;
  }
  function byggMarknader() {
    var box = $('#marknadslista'), list = kommande();
    box.textContent = '';
    var hm = $('#hem-marknad');
    if (!list.length) {
      var t = el('div', 'tomt');
      t.appendChild(el('h2', '', 'Inga marknader är inplanerade just nu.'));
      var p = el('p'); p.appendChild(doc.createTextNode('Nya marknader läggs upp här när de är bestämda. Det brukar också synas på '));
      var ig = el('a', '', 'Instagram'); ig.href = 'https://www.instagram.com/pandurodesign/'; ig.rel = 'noopener'; p.appendChild(ig);
      p.appendChild(doc.createTextNode('.')); t.appendChild(p);
      box.appendChild(t); box.appendChild(kalender([]).el);
      hm.textContent = ''; var l0 = el('a', '', 'Ingen inplanerad just nu'); l0.href = '#marknader'; hm.appendChild(l0);
      return;
    }
    var n = list[0], a = datum(n.datum), kal = kalender(list);
    var ul = el('ol', 'datum');
    list.forEach(function (m, i) {
      var li = el('li', i ? '' : 'nasta'); li.id = 'marknad-' + i;
      if (!i) li.appendChild(el('p', 'rubrik', 'Nästa marknad'));
      li.appendChild(el('p', 'd', spann(m)));
      li.appendChild(el('h3', '', m.namn));
      li.appendChild(el('p', 'p', platsOchTid(m)));
      if (m.info) li.appendChild(el('p', 'info', m.info));
      var rad = el('p', 'lankar');
      if (/^https?:\/\//i.test(m.lank || '')) rad.appendChild(lank('Webbplats', 'Webbplats: ' + m.namn, m.lank));
      if (m.plats) {
        var sok = encodeURIComponent(m.plats);
        rad.appendChild(lank('Google Maps', 'Google Maps: ' + m.namn, 'https://www.google.com/maps/search/?api=1&query=' + sok));
        rad.appendChild(lank('Apple Kartor', 'Apple Kartor: ' + m.namn, 'https://maps.apple.com/?q=' + sok));
      }
      var b = el('button', 'lank', 'Visa i kalendern'); b.type = 'button'; b.setAttribute('aria-label', 'Visa i kalendern: ' + m.namn);
      b.addEventListener('click', function () {
        kal.visa(m);
        if (kal.el.getBoundingClientRect().top < 60) $('#marknader').scrollIntoView({ behavior: RM ? 'instant' : 'smooth', block: 'start' });   // phone: the calendar is above the list
      });
      rad.appendChild(b); li.appendChild(rad); ul.appendChild(li);
    });
    box.appendChild(ul); box.appendChild(kal.el);
    if (list.some(function (m) { return /^Exempel/.test(m.namn); })) box.appendChild(el('p', 'exempel', 'Marknaderna ovan är exempel som visar hur sidan ser ut. Riktiga marknader läggs in här.'));
    hm.textContent = ''; var l = el('a', '', spann(n)); l.href = '#marknader'; hm.appendChild(l);
    hm.appendChild(el('small', '', n.namn)); hm.appendChild(el('small', '', platsOchTid(n)));
  }

  /* ---------------- one piece ---------------- */
  var EPOST = 'janette@pandurodesign.com';
  var stycke = $('#stycke'), scen = null;
  function byggStycke(v) {
    stycke.textContent = ''; scen = null;
    var fam = FAMNAMN[v.fam], syskon = VERK.filter(function (x) { return x.fam === v.fam; }), ix = syskon.indexOf(v);
    var stang = el('button', 'stang', '\u00d7'); stang.type = 'button'; stang.setAttribute('aria-label', 'Stäng');
    stang.addEventListener('click', stangRuta); stycke.appendChild(stang);
    var wrap = el('div', 'scen');
    var yta = el('div', 'scenyta');
    var sb = el('div', 'scenbild');
    var img = new Image(); img.alt = v.full; img.width = v.w; img.height = v.h; img.src = 'img/l/' + v.id + '.webp?v=60d033';
    sb.appendChild(img); yta.appendChild(sb);
    var bt = el('p', 'bildtext', ''); yta.appendChild(bt);
    var s = bildlager(v, sb); s.stor = true; vacka(s, true);
    scen = { s: s, foto: false, t0: performance.now() };
    if (v.fler.length) {
      var rad = el('div', 'fler-rad'); rad.setAttribute('role', 'group'); rad.setAttribute('aria-label', 'Fler bilder');
      var val = function (btn, src, text, w, h) {
        $$('button', rad).forEach(function (x) { x.setAttribute('aria-pressed', x === btn ? 'true' : 'false'); });
        scen.foto = !!src;
        sb.classList.toggle('foto', !!src);
        img.src = src || 'img/l/' + v.id + '.webp?v=60d033';
        if (src) { img.width = w; img.height = h; } else { img.width = v.w; img.height = v.h; }
        [s.b, s.glans, s.sken].forEach(function (x) { if (x) x.style.display = src ? 'none' : ''; });
        bt.textContent = text || '';
        setTimeout(function () { mat(); kick(); }, 60);
      };
      var b0 = el('button'); b0.type = 'button'; b0.setAttribute('aria-pressed', 'true'); b0.setAttribute('aria-label', 'Första bilden');
      var t0 = new Image(); t0.alt = ''; t0.width = v.w; t0.height = v.h; t0.src = (v.fam === 'reflex' ? 'img/fri/' : 'img/v/') + v.id + '.webp'; b0.appendChild(t0);
      b0.addEventListener('click', function () { val(b0); }); rad.appendChild(b0);
      v.fler.forEach(function (f, i) {
        var b = el('button'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
        b.setAttribute('aria-label', 'Bild ' + (i + 2) + (f.ljus ? ', i ' + f.ljus : ''));
        var t = new Image(); t.alt = ''; t.width = f.w; t.height = f.h; t.src = f.src; b.appendChild(t);
        b.addEventListener('click', function () { val(b, f.src, f.ljus ? 'Fotograferad i ' + f.ljus : '', f.w, f.h); });
        rad.appendChild(b);
      });
      yta.appendChild(rad);
      if (Q.get('bild')) setTimeout(function () { var bb = $$('button', rad)[+Q.get('bild') - 1]; if (bb) bb.click(); }, 0);   // still pictures
    }
    wrap.appendChild(yta);

    var sk = el('div', 'skylt');
    sk.appendChild(el('p', 'nr', fam[0]));
    var h = el('h2', '', v.full); h.tabIndex = -1; h.id = 'stycke-h'; sk.appendChild(h);
    sk.appendChild(el('p', 'om', v.om));
    var dl = el('dl', 'fakta');
    v.fakta.forEach(function (f) { var d = el('div'); d.appendChild(el('dt', '', f[0])); d.appendChild(el('dd', '', f[1])); dl.appendChild(d); });
    sk.appendChild(dl);
    var kn = el('div', 'knappar');
    // "ask about this piece" is an ordinary e-mail link with the piece's number in the subject line
    var k1 = el('a', 'knapp', 'Fråga om den här');
    k1.href = 'mailto:' + EPOST + '?subject=' + encodeURIComponent('Fråga om ' + v.full + ' (' + v.nr + ')');
    var k2 = el('a', 'knapp tyst', 'Se den på en marknad'); k2.href = '#marknader';
    kn.appendChild(k1); kn.appendChild(k2); sk.appendChild(kn);
    var ip = el('p', 'inget-pris', 'Inget säljs här på sidan. Knappen öppnar ett mejl till ' + EPOST + '. ');
    var k3 = el('a', '', 'Fler sätt att höra av sig'); k3.href = '#kontakt'; 
    ip.appendChild(k3); sk.appendChild(ip);
    wrap.appendChild(sk); stycke.appendChild(wrap);

    var gr = el('nav', 'grannar'); gr.setAttribute('aria-label', 'Bläddra bland ' + fam[1]);
    [[syskon[(ix + syskon.length - 1) % syskon.length], 'Föregående'], [syskon[(ix + 1) % syskon.length], 'Nästa']].forEach(function (p) {
      var a = el('a'); a.href = '#' + p[0].id; a.appendChild(el('span', 'rubrik', p[1])); a.appendChild(el('span', '', p[0].kort)); gr.appendChild(a);
    });
    stycke.appendChild(gr);
    img.addEventListener('load', function () { mat(); kick(); });
  }

  /* ---------------- router ----------------
     #hem … #kontakt are screens in one scrolling page; #ring-01 … opens a piece on top of it. */
  var vy = '', nu = 'hem', topp = [], last = {};
  var flode = $('#flode'), PANELER = $$('.panel').map(function (p) { return p.id; });
  var ALLA = $$('.alla').map(function (p) { return p.id; });
  var ALIAS = { samlingen: 'ringar', om: 'kontakt', '': 'hem' };
  function mal() {
    var h = location.hash.replace(/^#\/?/, '');
    if (h in ALIAS) h = ALIAS[h];
    return BYID[h] || ALLA.indexOf(h) >= 0 || PANELER.indexOf(h) >= 0 ? h : 'hem';
  }
  function markera() {
    var p = vy === 'alla' ? bas.slice(5) : nu;
    $$('.meny a').forEach(function (a) { if (a.getAttribute('href') === '#' + p) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    body.dataset.vy = vy === 'flode' ? nu : vy;
  }
  // the popup: a native dialog, so focus stays inside, Escape closes and the page behind is out of reach
  var bas = '', inifran = false;
  function oppnaRuta(v) {
    byggStycke(v); aktiva = [scen.s];
    if (!stycke.open) {
      var list = innerWidth - root.clientWidth;            // keep the page still when its scrollbar goes away
      root.style.overflow = 'hidden'; if (list) body.style.paddingRight = list + 'px';
      stycke.showModal();
    }
    stycke.scrollTop = 0;
    doc.title = v.full + ' · Panduro Konst & Design';
    $('#stycke-h').focus({ preventScroll: true });
    mat(); kick();
  }
  function stangRuta() {
    if (inifran) { inifran = false; history.back(); return; }               // Back and Stäng do the same thing
    history.replaceState(null, '', '#' + bas); visa(false);
  }
  stycke.addEventListener('cancel', function (e) { e.preventDefault(); stangRuta(); });
  stycke.addEventListener('click', function (e) { if (e.target === stycke) { var q = stycke.getBoundingClientRect(); if (e.clientX < q.left || e.clientX > q.right || e.clientY < q.top || e.clientY > q.bottom) stangRuta(); } });
  stycke.addEventListener('scroll', function () { mat(); kick(); }, { passive: true });
  doc.addEventListener('keydown', function (e) {
    if (!stycke.open || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault(); $$('.grannar a')[e.key === 'ArrowLeft' ? 0 : 1].click();
  });
  function visa(klick) {
    var h = mal(), v = BYID[h];
    if (v) {
      if (!bas) visaBas(FAMNAMN[v.fam][1], false);          // a direct link: the category lies behind
      oppnaRuta(v); return;
    }
    var stangd = stycke.open;
    if (stangd) { root.style.overflow = ''; body.style.paddingRight = ''; stycke.close(); }
    inifran = false;
    if (stangd && !klick && h === bas) {                    // closed: the page behind has not moved
      aktiva = vy === 'alla' ? iKategori(h) : hemSaker.concat(valSaker);
      doc.title = titel(h); markera(); folj = null; lage = 'auto'; mat(); kick(); return;
    }
    visaBas(h, klick);
  }
  function iKategori(h) { return ladSaker.filter(function (s) { return FAMNAMN[s.v.fam][1] === h.slice(5); }); }
  function titel(h) { return (ALLA.indexOf(h) >= 0 ? $('#' + h + ' h1').textContent + ' · ' : '') + 'Panduro Konst & Design'; }
  function visaBas(h, klick) {
    var var_ = vy; bas = h;
    vy = ALLA.indexOf(h) >= 0 ? 'alla' : 'flode';
    flode.hidden = vy !== 'flode';
    ALLA.forEach(function (id) { $('#' + id).hidden = id !== h; });
    root.classList.toggle('flode', vy === 'flode');
    if (vy === 'alla') {
      aktiva = iKategori(h);
      window.scrollTo({ top: klick ? 0 : last[h] || 0, behavior: 'instant' });
    } else {
      aktiva = hemSaker.concat(valSaker); nu = h;
      $('#' + h).scrollIntoView({ behavior: klick && var_ === 'flode' && !RM ? 'smooth' : 'instant', block: 'start' });
    }
    doc.title = titel(h);
    var r = $('#' + h + ' h1, #' + h + ' h2'); if (klick && r) r.focus({ preventScroll: true });
    markera(); folj = null; mat();
    if (lage !== 'pekare' && var_ !== vy) { L.x = T.x = innerWidth * 0.62; L.y = T.y = innerHeight * 0.4; }
    kick();
  }
  doc.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (a.getAttribute('href') === '#innehall') {          // skip link: to the heading of the screen you are on
      $('#' + bas + ' h1, #' + bas + ' h2').focus({ preventScroll: true }); return;
    }
    var till = a.getAttribute('href'), stycket = BYID[till.slice(1)];
    // leafing through pieces inside the popup is one step in the history, so Back closes it
    if (stycke.open) history.replaceState(null, '', till);
    else if (till !== location.hash) { history.pushState(null, '', till); if (stycket) inifran = true; }
    visa(true);
  });
  window.addEventListener('popstate', function () { visa(false); });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  // while scrolling, the menu and the address follow the screen you are on
  var ut = 0;
  function folja() {
    if (stycke.open) return;
    if (vy === 'alla') last[bas] = window.scrollY;
    if (vy !== 'flode') return;
    var y = window.scrollY + innerHeight / 2, p = PANELER[0];
    topp.forEach(function (t, i) { if (t <= y) p = PANELER[i]; });
    if (p !== nu) { nu = bas = p; markera(); }
    clearTimeout(ut); ut = setTimeout(function () { if (vy === 'flode' && !stycke.open && '#' + nu !== (location.hash || '#hem')) history.replaceState(null, '', '#' + nu); }, 250);
  }

  // Touchpad and touch: the browser scrolls with the fingers and snaps when they let go (CSS scroll-snap).
  // A mouse wheel has no "let go", and one notch alone would spring back, so there one notch is one screen.
  var hjul = { sist: 0, las: 0, mus: false };
  function kanBladdra(rikt) {
    if (vy !== 'flode' || stycke.open || innerHeight <= 560) return false;
    var r = $('#' + nu).getBoundingClientRect();     // a screen with more to read scrolls normally first
    return !(r.height > innerHeight + 4 && (rikt > 0 ? r.bottom > innerHeight + 4 : r.top < -4));
  }
  function bladdra(rikt) {
    var i = PANELER.indexOf(nu) + rikt;
    if (i >= 0 && i < PANELER.length) $('#' + PANELER[i]).scrollIntoView({ behavior: RM ? 'instant' : 'smooth', block: 'start' });
  }
  window.addEventListener('wheel', function (e) {
    var t = performance.now(), nytt = t - hjul.sist > 200; hjul.sist = t;
    // decided on the first event of a movement: a notch comes in whole steps of 120, a touchpad starts small
    // (a Mac reports a mouse notch as a small broken number, 4.0002, with a full step of 120). In doubt it is a touchpad.
    var px = Math.abs(e.deltaY), hel = Math.abs(e.wheelDeltaY) >= 120 && e.wheelDeltaY % 120 === 0;
    if (nytt) hjul.mus = e.deltaMode === 1 || (hel && (px >= 50 || px % 1 !== 0));
    if (!hjul.mus || !e.deltaY || e.ctrlKey || e.shiftKey || !kanBladdra(e.deltaY > 0 ? 1 : -1)) return;
    e.preventDefault();
    if (t < hjul.las) return;
    hjul.las = t + 600; bladdra(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  doc.addEventListener('keydown', function (e) {
    var r = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!r || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !kanBladdra(r)) return;
    e.preventDefault(); if (performance.now() > hjul.las) { hjul.las = performance.now() + 500; bladdra(r); }
  });

  /* ---------------- the light ---------------- */
  var L = { x: innerWidth * 0.62, y: innerHeight * 0.4 }, T = { x: L.x, y: L.y };
  var lage = PIN ? 'last' : 'auto';   // auto | pekare | finger | fokus | last
  var r0 = 150, aktiva = [], folj = null, sistIn = 0, raf = 0, forr = 0;
  function matt() { r0 = clamp(innerWidth * 0.15, 104, 235); }   // how far the light reaches

  function mat() {
    // where the screens and the pieces are, in page coordinates
    if (vy === 'flode') topp = PANELER.map(function (id) { return $('#' + id).getBoundingClientRect().top + window.scrollY; });
    var sx = window.scrollX, sy = window.scrollY;
    aktiva.forEach(function (s) {
      var r = s.holder.getBoundingClientRect();
      s.cx = r.left + sx + r.width / 2; s.cy = r.top + sy + r.height / 2; s.w = r.width || 1; s.h = r.height || 1;
      if (s.stor) { var ar = s.v.w / s.v.h; s.w = Math.min(r.width, r.height * ar) || 1; s.h = s.w / ar; }   // the picture is letterboxed in the stage
    });
  }
  function op(elm, key, s, v) {
    if (Math.abs(s[key] - v) < 0.006) return;
    s[key] = v; elm.style.opacity = v.toFixed(3);
  }
  function lys() {
    var k = stycke.open ? 1.5 : 1;
    var sy = window.scrollY, vh = innerHeight, lx = L.x + window.scrollX, ly = L.y + sy, rr = r0 * 2.5 * k;
    for (var i = 0; i < aktiva.length; i++) {
      var s = aktiva[i];
      if (s.w <= 1 || s.cy < sy - 350 - s.h / 2 || s.cy > sy + vh + 350 + s.h / 2) continue;
      // pictures are fetched here, a little before they scroll into view (the page does not lean on loading="lazy")
      if (!s.laddad) { s.laddad = true; var ds = s.a.getAttribute('data-src'); if (ds) s.a.src = ds; }
      vacka(s);
      var dx = lx - s.cx, dy = ly - s.cy, dist = Math.sqrt(dx * dx + dy * dy) || 1;
      var p = clamp(1 - dist / rr, 0, 1); p = lage === 'auto' ? 0 : p * p * 0.55;
      if (s.sken) op(s.sken, 'os', s, p < 0.012 ? 0 : Math.min(0.4, p * 0.5));
      if (s.glans) {
        if (p < 0.012) { if (s.og !== 0) { s.og = 0; s.glans.style.visibility = 'hidden'; s.glans.style.opacity = 0; } }
        else {
          if (s.og <= 0) s.glans.style.visibility = 'visible';
          op(s.glans, 'og', s, p * (s.v.fam === 'reflex' ? 0.5 : 0.62));
          s.glans.style.transform = 'translate(' + (dx / dist * 2.2 * p).toFixed(2) + 'px,' + (dy / dist * 2.2 * p).toFixed(2) + 'px)';
        }
      }
    }
  }
  function bild(t) {
    raf = 0;
    var dt = Math.min(0.05, (t - forr) / 1000 || 0.016); forr = t;
    var rate = 16;
    if (lage === 'fokus' && folj) { T.x = folj.cx - window.scrollX; T.y = folj.cy - window.scrollY; rate = 7; }
    if (lage !== 'auto' && lage !== 'last' && lage !== 'fokus' && t - sistIn > (lage === 'finger' ? 1600 : 6500)) lage = 'auto';
    var k = RM || lage === 'last' ? 1 : 1 - Math.exp(-rate * dt);
    L.x += (T.x - L.x) * k; L.y += (T.y - L.y) * k;
    L.x = clamp(L.x, -40, innerWidth + 40); L.y = clamp(L.y, -40, innerHeight + 40);
    lys();
    var still = Math.abs(T.x - L.x) + Math.abs(T.y - L.y) < 0.4;
    if (!doc.hidden && ((lage !== 'auto' && !still) || (lage !== 'last' && lage !== 'fokus' && lage !== 'auto' && !RM))) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(bild); }

  function peka(x, y, nytt) { lage = nytt; folj = null; T.x = x; T.y = y; sistIn = performance.now(); kick(); }
  if (!PIN) {
    window.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') peka(e.clientX, e.clientY, 'pekare'); }, { passive: true });
    window.addEventListener('touchstart', function (e) { var t = e.touches[0]; if (t) peka(t.clientX, t.clientY, 'finger'); }, { passive: true });
    window.addEventListener('touchmove', function (e) { var t = e.touches[0]; if (t) peka(t.clientX, t.clientY, 'finger'); }, { passive: true });
    doc.addEventListener('mouseleave', function () { if (lage === 'pekare') sistIn = performance.now() - 5200; });
    doc.addEventListener('focusin', function (e) {
      if (!e.target.matches || !e.target.matches(':focus-visible')) return;
      for (var i = 0; i < aktiva.length; i++) if (aktiva[i].link === e.target) { lage = 'fokus'; folj = aktiva[i]; kick(); return; }
    });
  }
  window.addEventListener('scroll', function () { folja(); if (lage === 'fokus') mat(); kick(); }, { passive: true });
  var rt = 0;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { matt(); mat(); kick(); }, 120); });
  window.addEventListener('load', function () { mat(); kick(); });
  doc.addEventListener('visibilitychange', function () { if (!doc.hidden) { forr = performance.now(); kick(); } });

  /* ---------------- start ---------------- */
  byggMarknader();
  matt();
  if (PIN) { L.x = T.x = PIN[0] * innerWidth; L.y = T.y = PIN[1] * innerHeight; }
  visa();
  if (PIN) { L.x = T.x = PIN[0] * innerWidth; L.y = T.y = PIN[1] * innerHeight; kick(); }
  // images arriving late move things: measure again when they do
  doc.addEventListener('load', function (e) { if (e.target && e.target.tagName === 'IMG') { clearTimeout(rt); rt = setTimeout(function () { mat(); kick(); }, 80); } }, true);
})();
