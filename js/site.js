/* Gypsy Girl — page behaviour: soft scrolling, ink text, reveals, header state,
   the dark ending, product still lifes that move in depth, mobile menu. No libraries. */
(function () {
  "use strict";
  var root = document.documentElement;
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var home = document.body.classList.contains("is-home");

  /* ---------- loading screen (home) ----------
     The counter follows the real work — hero textures (hero:progress) and the
     web fonts — never faster than a short floor, so the opening reads as a
     moment, not a flash. Then the page is let in and the hero starts its intro. */
  var loader = document.querySelector("[data-loader]");
  if (loader) {
    var count = loader.querySelector("[data-loader-count]");
    var got = { hero: document.querySelector("[data-hero-canvas]") ? 0 : 1, fonts: 0 };
    var shown = 0, t0 = performance.now(), MIN = reduced ? 300 : 1700, done = false;
    document.addEventListener("hero:progress", function (e) { got.hero = Math.max(got.hero, +e.detail || 0); });
    (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () { got.fonts = 1; });
    root.classList.add("is-loading");
    var enter = function () {
      if (done) return; done = true;
      root.classList.remove("is-loading"); root.classList.add("is-loaded");
      document.dispatchEvent(new CustomEvent("site:enter"));
      setTimeout(function () { loader.remove(); }, 1400);
    };
    (function tick(now) {
      if (done) return;
      var real = got.hero * .8 + got.fonts * .2;
      var time = Math.min(1, (now - t0) / MIN);
      var target = Math.min(real, time) * 100;
      shown += (target - shown) * .12;
      if (target >= 100 && shown > 99.5) shown = 100;
      if (count) count.textContent = Math.floor(shown);
      if (shown >= 100) setTimeout(enter, 260); else requestAnimationFrame(tick);
    })(t0);
    setTimeout(enter, 9000);          /* never hold the page hostage to a slow network */
  }

  /* ---------- soft scrolling ----------
     The wheel sets a target; the page glides to it (exponential ease, frame-rate
     independent). Keyboard, scrollbar and touch stay native: the glide simply
     picks up from wherever the page is. */
  var glide = { on: false, y: scrollY, to: scrollY, last: 0 };
  function maxY() { return document.documentElement.scrollHeight - innerHeight; }
  function glideTo(y) {
    glide.to = Math.max(0, Math.min(maxY(), y));
    if (!glide.on) { glide.on = true; glide.y = scrollY; glide.last = performance.now(); requestAnimationFrame(glideStep); }
  }
  /* long jumps (back to top, anchors) are timed instead: they start slowly, travel and settle,
     where the exponential glide would leap hundreds of pixels on its first frame */
  function travelTo(y) {
    var from = scrollY, to = Math.max(0, Math.min(maxY(), y)), dist = Math.abs(to - from);
    if (dist < innerHeight) return glideTo(to);
    var dur = Math.min(2400, 900 + dist * .18), t0 = performance.now();
    glide.on = false; glide.travel = true;
    (function step(now) {
      if (!glide.travel) return;
      var t = Math.min(1, (now - t0) / dur), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      glide.y = glide.to = from + (to - from) * e;
      scrollTo(0, glide.y);
      if (t < 1) requestAnimationFrame(step); else glide.travel = false;
    })(t0);
  }
  ["touchstart", "keydown", "mousedown"].forEach(function (ev) { addEventListener(ev, function () { glide.travel = false; }, { passive: true }); });
  function glideStep(now) {
    var dt = Math.min(50, now - glide.last); glide.last = now;
    var k = 1 - Math.pow(1 - 0.068, dt / 16.67);
    glide.y += (glide.to - glide.y) * k;
    if (Math.abs(glide.to - glide.y) < 0.4) { glide.y = glide.to; glide.on = false; }
    scrollTo(0, glide.y);
    if (glide.on) requestAnimationFrame(glideStep);
  }
  if (fine && !reduced) {
    addEventListener("wheel", function (e) {
      if (e.ctrlKey || root.classList.contains("menu-open")) return;
      var d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1);
      if (!d) return;
      e.preventDefault(); glide.travel = false;
      glideTo((glide.on ? glide.to : scrollY) + d);
    }, { passive: false });
    addEventListener("scroll", function () { if (!glide.on) glide.y = glide.to = scrollY; }, { passive: true });
  }
  /* "back to top" from the ending */
  document.addEventListener("click", function (e) {
    if (!e.target.closest("[data-top]")) return;
    e.preventDefault();
    if (reduced) scrollTo(0, 0); else travelTo(0);
  });
  /* same-page anchors glide too */
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a[href*='#']");
    if (!a || a.pathname !== location.pathname || !a.hash) return;
    var el = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!el) return;
    e.preventDefault();
    var y = el.getBoundingClientRect().top + scrollY - (el.id === "taste" ? 0 : parseFloat(getComputedStyle(root).scrollPaddingTop) || 0);
    if (reduced) scrollTo(0, y); else travelTo(y);
    history.replaceState(null, "", a.hash);
  });

  /* ---------- ink text ----------
     Letters are split out; each line comes in after the one above, letter by
     letter, and an SVG noise threshold lets every glyph appear in fragments
     that join and fill (the reference does this with MSDF text in WebGL). */
  var SVGNS = "http://www.w3.org/2000/svg", defs = null, inkN = 0;
  function inkFilter() {
    if (!defs) {
      var svg = document.createElementNS(SVGNS, "svg");
      svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true");
      svg.style.position = "absolute";
      defs = document.createElementNS(SVGNS, "defs"); svg.appendChild(defs); document.body.appendChild(svg);
    }
    var id = "ink" + (++inkN), f = document.createElementNS(SVGNS, "filter");
    f.setAttribute("id", id); f.setAttribute("x", "-5%"); f.setAttribute("y", "-10%"); f.setAttribute("width", "110%"); f.setAttribute("height", "120%");
    f.setAttribute("color-interpolation-filters", "sRGB");
    f.innerHTML =
      '<feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="3" seed="' + (inkN * 7) + '" result="n"/>' +
      '<feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0" result="a"/>' +
      '<feComponentTransfer in="a" result="m"><feFuncA type="linear" slope="9" intercept="-7"/></feComponentTransfer>' +
      '<feComposite in="SourceGraphic" in2="m" operator="in"/>';
    defs.appendChild(f);
    return { id: id, el: f, fn: f.querySelector("feFuncA") };
  }
  function inkEase(t) { /* cubic-bezier(0,.016,.578,.972), close enough */ return 1 - Math.pow(1 - t, 2.4); }
  function inkStop(el) {
    if (!el._ink) return;
    cancelAnimationFrame(el._ink.raf); el._ink.f.el.remove(); el.style.filter = ""; el._ink = null;
  }
  function inkRun(el) {
    inkStop(el);
    var f = inkFilter(), t0 = performance.now(), dur = Number(el.getAttribute("data-ink-dur")) || 2200;
    var lines = Number(el.getAttribute("data-lines")) || 1;
    dur += (lines - 1) * 380;
    el.style.filter = "url(#" + f.id + ")";
    var run = el._ink = { f: f, raf: 0 };
    (function step(now) {
      var k = Math.min(1, (now - t0) / dur);
      f.fn.setAttribute("intercept", (-7 + 8.2 * inkEase(k)).toFixed(3));
      if (k < 1) run.raf = requestAnimationFrame(step);
      else if (el._ink === run) { el.style.filter = ""; f.el.remove(); el._ink = null; }
    })(t0);
  }
  var inks = document.querySelectorAll("[data-ink]");
  inks.forEach(function (el) {
    var text = el.textContent.trim().replace(/\s+/g, " ");
    el.setAttribute("aria-label", text);
    el.textContent = "";
    text.split(" ").forEach(function (w, i, all) {
      var word = document.createElement("span"); word.className = "w"; word.setAttribute("aria-hidden", "true");
      Array.from(w).forEach(function (ch) {
        var c = document.createElement("span"); c.className = "c"; c.textContent = ch; word.appendChild(c);
      });
      el.appendChild(word);
      if (i < all.length - 1) el.appendChild(document.createTextNode(" "));
    });
  });
  function inkTimes() {
    inks.forEach(function (el) {
      var cs = el.querySelectorAll(".c"), tops = [], i;
      for (i = 0; i < cs.length; i++) { var t = cs[i].offsetTop; if (tops.indexOf(t) < 0) tops.push(t); }
      tops.sort(function (a, b) { return a - b; });
      el.setAttribute("data-lines", tops.length);
      var perLine = {};
      for (i = 0; i < cs.length; i++) { var L = tops.indexOf(cs[i].offsetTop); perLine[L] = (perLine[L] || 0) + 1; }
      var seen = {};
      for (i = 0; i < cs.length; i++) {
        var line = tops.indexOf(cs[i].offsetTop), n = seen[line] = (seen[line] || 0) + 1;
        var d = line * 0.38 + (n / perLine[line]) * 0.55 + Math.random() * 0.22;
        cs[i].style.setProperty("--cd", d.toFixed(3) + "s");
      }
    });
  }
  if (!reduced) {
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(inkTimes); else inkTimes();
  }

  /* ---------- reveal on entry, every time ----------
     Like the reference, text is written afresh each time it comes into view: once a block has
     left the screen entirely it is wiped at once (unseen, no fade), so coming back to it, up or
     down, it writes itself again as if the page were opened for the first time. */
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target;
      if (el.classList.contains("is-in")) return;
      el.classList.add("is-in");
      if (el.hasAttribute("data-ink") && !reduced) inkRun(el);
    });
  }, { rootMargin: "0px 0px -14% 0px", threshold: 0.01 });
  var away = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var el = e.target;
      if (e.isIntersecting || !el.classList.contains("is-in")) return;
      inkStop(el);
      el.classList.add("is-reset");
      el.classList.remove("is-in");
      void el.offsetWidth;            /* commit the wiped state before transitions return */
      el.classList.remove("is-reset");
    });
  }, { threshold: 0 });
  document.querySelectorAll("[data-ink],[data-reveal]").forEach(function (el) {
    io.observe(el);
    if (!reduced) away.observe(el);
  });

  /* stagger siblings that reveal together (seals, figures, contact cells) */
  document.querySelectorAll(".seals,.figures,.ct__cols").forEach(function (g) {
    Array.prototype.forEach.call(g.children, function (c, i) { c.style.setProperty("--rd", (i * 0.09) + "s"); });
  });

  /* ---------- lux: the hover light that passes across link text (see .lux in site.css) ---------- */
  document.querySelectorAll(".hd__nav > a, .hd__langs a, .menu nav a, .bloom__top, .bloom__social a, .bloom__credit a, .pd__crumb a, [data-roll]").forEach(function (el) {
    if (el.textContent.trim()) el.classList.add("lux");
  });

  /* ---------- scroll-driven state: header, dark ending ---------- */
  var hero = document.querySelector(".hero");
  var darkStart = document.querySelector("[data-bloom]");

  var ticking = false;
  function requestTick() { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }
  function onScroll() {
    ticking = false;
    var y = scrollY, vh = innerHeight;
    var past = hero ? y > hero.offsetHeight * 0.72 : y > 10;
    root.classList.toggle("hd-show", !home || past);
    root.classList.toggle("hd-solid", past);
    if (darkStart) root.classList.toggle("is-dark", darkStart.getBoundingClientRect().top < vh * 0.55);
    if (darkStart) root.classList.toggle("is-end", darkStart.getBoundingClientRect().top < vh * 0.3);
    /* dusk: 0 while the garden is below the screen, 1 once it fills it — the whole screen fades
       to the garden's dark together, the way the reference page sinks into its ending */
    if (darkStart) {
      var dk = Math.max(0, Math.min(1, (vh - darkStart.getBoundingClientRect().top) / (vh * 0.8)));
      dk = dk * dk * (3 - 2 * dk);
      root.style.setProperty("--dk", dk.toFixed(3));
    }
  }
  addEventListener("scroll", requestTick, { passive: true });
  addEventListener("resize", requestTick);
  onScroll();

  /* ---------- counters ---------- */
  if (!reduced) {
    var nio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        nio.unobserve(e.target);
        var el = e.target, to = +el.getAttribute("data-count"), t0 = performance.now(), d = 1800;
        (function step(now) {
          var k = Math.min(1, (now - t0) / d); k = 1 - Math.pow(1 - k, 4);
          el.textContent = Math.round(to * k);
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      });
    }, { threshold: 0.6 });
    document.querySelectorAll("[data-count]").forEach(function (el) { el.textContent = "0"; nio.observe(el); });
  }

  /* ---------- product page: the pack turns with the pointer, anywhere on the page ----------
     The pointer is measured against the pack's own centre over half the viewport,
     so the pack follows the hand across the whole page, not just over itself. */
  if (fine && !reduced) {
    document.querySelectorAll("[data-stage]").forEach(function (st) {
      var raf = 0, px = 0, py = 0, cx = 0, cy = 0, lt = 0;
      function paint(now) {
        var dt = lt ? Math.min(3, (now - lt) / 16.67) : 1; lt = now;
        var k = 1 - Math.pow(1 - 0.1, dt);
        cx += (px - cx) * k; cy += (py - cy) * k;
        st.style.setProperty("--px", cx.toFixed(4)); st.style.setProperty("--py", cy.toFixed(4));
        if (Math.abs(px - cx) + Math.abs(py - cy) > 0.002) raf = requestAnimationFrame(paint); else { raf = 0; lt = 0; }
      }
      addEventListener("pointermove", function (e) {
        var r = st.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        px = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth * 0.42)));
        py = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (innerHeight * 0.5)));
        if (!raf) raf = requestAnimationFrame(paint);
      }, { passive: true });
      document.addEventListener("pointerleave", function () { px = py = 0; if (!raf) raf = requestAnimationFrame(paint); });
    });
  }

  /* ---------- product page: varieties as tabs (pack, name and label facts switch together) ---------- */
  var tabs = document.querySelectorAll("[data-tab]");
  function showVariant(i, focus) {
    tabs.forEach(function (b) {
      var on = b.getAttribute("data-tab") === String(i);
      b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    /* the leaving pack lifts and dissolves (is-out) while the next one settles in after it */
    document.querySelectorAll("[data-pack]").forEach(function (p) {
      var on = p.getAttribute("data-pack") === String(i);
      if (!on && p.classList.contains("is-on")) {
        p.classList.add("is-out"); clearTimeout(p._out);
        p._out = setTimeout(function () { p.classList.remove("is-out"); }, 1400);
      }
      if (on) { clearTimeout(p._out); p.classList.remove("is-out"); }
      p.classList.toggle("is-on", on);
    });
    /* the label facts cross-fade in one stacked cell, so the column never jumps */
    document.querySelectorAll(".pd__panel").forEach(function (p) {
      var on = p.id === "v-" + i;
      p.classList.toggle("is-on", on);
      if (on) { p.removeAttribute("aria-hidden"); p.inert = false; } else { p.setAttribute("aria-hidden", "true"); p.inert = true; }
    });
    /* the ingredients around the pack follow the variety */
    /* ...one by one, so the still life assembles around the pack instead of popping in at once */
    var k = 0;
    document.querySelectorAll(".pd__fx").forEach(function (f) {
      var v = f.getAttribute("data-v"), on = v === "all" || v.split(",").indexOf(String(i)) > -1;
      if (on && !f.classList.contains("is-on")) f.style.setProperty("--in", (.5 + k++ * .09).toFixed(2) + "s");
      f.classList.toggle("is-on", on);
    });
    if (history.replaceState) history.replaceState(null, "", i ? "#v" + (i + 1) : location.pathname);
  }
  if (tabs.length) {
    tabs.forEach(function (b, n) { b.tabIndex = n ? -1 : 0; });
    tabs[0].parentNode.addEventListener("click", function (e) {
      var b = e.target.closest("[data-tab]"); if (b) showVariant(+b.getAttribute("data-tab"));
    });
    tabs[0].parentNode.addEventListener("keydown", function (e) {
      var cur = +document.activeElement.getAttribute("data-tab"), n = tabs.length;
      if (isNaN(cur)) return;
      var to = e.key === "ArrowRight" || e.key === "ArrowDown" ? (cur + 1) % n
        : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (cur - 1 + n) % n
        : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
      if (to < 0) return;
      e.preventDefault(); showVariant(to, true);
    });
    var m = /^#v(\d+)$/.exec(location.hash);
    if (m && +m[1] >= 1 && +m[1] <= tabs.length) showVariant(+m[1] - 1);
  }

  /* ---------- product page: "back" returns to where the visitor came from on our own site
     (the shelf keeps its scroll position); opened from outside, it is a plain link to the shelf ---------- */
  var back = document.querySelector("[data-back]");
  if (back) back.addEventListener("click", function (e) {
    var ref = document.referrer;
    if (ref && ref.indexOf(location.origin) === 0 && ref !== location.href.split("#")[0] && history.length > 1) {
      e.preventDefault(); history.back();
    }
  });

  /* ---------- mobile menu ---------- */
  var btn = document.querySelector("[data-menu]"), panel = document.querySelector("[data-menu-panel]");
  function setMenu(open) {
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    panel.hidden = !open; root.classList.toggle("menu-open", open);
    document.body.style.overflow = open ? "hidden" : "";
  }
  if (btn && panel) {
    btn.addEventListener("click", function () { setMenu(btn.getAttribute("aria-expanded") !== "true"); });
    panel.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
    addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { setMenu(false); btn.focus(); } });
  }

  var yr = document.querySelector("[data-year]");
  if (yr) yr.textContent = new Date().getFullYear();

  /* ---------- no decoding while scrolling ----------
     Lazy pictures used to be fetched and decoded the moment they slid into view, inside the scroll.
     Once the page is quiet, every picture is fetched and decoded in the background, one at a time,
     so by the time it scrolls into view it is already a finished bitmap. */
  function warm() {
    var list = [].slice.call(document.images).filter(function (im) { return im.loading === "lazy" || !im.complete; });
    var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 50); };
    (function next() {
      var im = list.shift(); if (!im) return;
      idle(function () {
        im.loading = "eager";
        var go = function () { (im.decode ? im.decode() : Promise.resolve()).then(next, next); };
        if (im.complete) go(); else { im.addEventListener("load", go, { once: true }); im.addEventListener("error", next, { once: true }); }
      }, { timeout: 600 });
    })();
  }
  /* on the home page the opening (loader + hero) goes first */
  function afterLoad() { setTimeout(warm, 800); }
  function start() { if (document.readyState === "complete") afterLoad(); else addEventListener("load", afterLoad, { once: true }); }
  if (document.querySelector(".loader")) document.addEventListener("site:enter", function () { setTimeout(start, 1500); }, { once: true });
  else start();
})();
