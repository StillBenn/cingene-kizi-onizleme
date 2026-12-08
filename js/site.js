/* Gypsy Girl — page behaviour: soft scrolling, ink text, reveals, header state,
   the dark ending, product still lifes that move in depth, mobile menu. No libraries. */
(function () {
  "use strict";
  var root = document.documentElement;
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var home = document.body.classList.contains("is-home");

  /* ---------- hero hint wording on touch screens ---------- */
  var hint = document.querySelector("[data-hint]");
  if (hint && !fine) hint.textContent = hint.getAttribute("data-touch");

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
  function glideStep(now) {
    var dt = Math.min(50, now - glide.last); glide.last = now;
    var k = 1 - Math.pow(1 - 0.075, dt / 16.67);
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
      e.preventDefault();
      glideTo((glide.on ? glide.to : scrollY) + d);
    }, { passive: false });
    addEventListener("scroll", function () { if (!glide.on) glide.y = glide.to = scrollY; }, { passive: true });
  }
  /* same-page anchors glide too */
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a[href*='#']");
    if (!a || a.pathname !== location.pathname || !a.hash) return;
    var el = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!el) return;
    e.preventDefault();
    var y = el.getBoundingClientRect().top + scrollY - (el.id === "intro" ? 0 : parseFloat(getComputedStyle(root).scrollPaddingTop) || 0);
    if (reduced) scrollTo(0, y); else glideTo(y);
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
  function inkRun(el) {
    var f = inkFilter(), t0 = performance.now(), dur = Number(el.getAttribute("data-ink-dur")) || 2200;
    var lines = Number(el.getAttribute("data-lines")) || 1;
    dur += (lines - 1) * 380;
    el.style.filter = "url(#" + f.id + ")";
    (function step(now) {
      var k = Math.min(1, (now - t0) / dur);
      f.fn.setAttribute("intercept", (-7 + 8.2 * inkEase(k)).toFixed(3));
      if (k < 1) requestAnimationFrame(step);
      else { el.style.filter = ""; f.el.remove(); }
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

  /* ---------- reveal on entry ---------- */
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target;
      el.classList.add("is-in");
      if (el.hasAttribute("data-ink") && !reduced) inkRun(el);
      io.unobserve(el);
    });
  }, { rootMargin: "0px 0px -14% 0px", threshold: 0.01 });
  document.querySelectorAll("[data-ink],[data-reveal],[data-ch]").forEach(function (el) { io.observe(el); });

  /* stagger siblings that reveal together (seals, figures, contact cells) */
  document.querySelectorAll(".seals,.figures,.contact__grid").forEach(function (g) {
    Array.prototype.forEach.call(g.children, function (c, i) { c.style.setProperty("--rd", (i * 0.09) + "s"); });
  });

  /* ---------- scroll-driven state: header, dark ending, still-life depth ---------- */
  var hero = document.querySelector(".hero");
  var darkStart = document.querySelector("#contact");
  var chapters = [], live = new Set();
  document.querySelectorAll("[data-ch]").forEach(function (c) { chapters.push(c); });
  var cio = new IntersectionObserver(function (en) {
    en.forEach(function (e) { if (e.isIntersecting) live.add(e.target); else live.delete(e.target); });
    requestTick();
  }, { rootMargin: "20% 0px" });
  chapters.forEach(function (c) { cio.observe(c); });

  var ticking = false;
  function requestTick() { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }
  function onScroll() {
    ticking = false;
    var y = scrollY, vh = innerHeight;
    var past = hero ? y > hero.offsetHeight * 0.72 : y > 10;
    root.classList.toggle("hd-show", !home || past);
    root.classList.toggle("hd-solid", past);
    if (darkStart) root.classList.toggle("is-dark", darkStart.getBoundingClientRect().top < vh * 0.55);
    if (!reduced) live.forEach(function (c) {
      var r = c.getBoundingClientRect();
      var sp = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
      c.style.setProperty("--sp", sp.toFixed(4));
    });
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

  /* ---------- still lifes: the pack turns toward the pointer, the ingredient drifts against it ---------- */
  if (fine && !reduced) {
    document.querySelectorAll("[data-stage]").forEach(function (st) {
      var raf = 0, px = 0, py = 0, cx = 0, cy = 0;
      function paint() {
        cx += (px - cx) * 0.08; cy += (py - cy) * 0.08;
        st.style.setProperty("--px", cx.toFixed(4)); st.style.setProperty("--py", cy.toFixed(4));
        raf = Math.abs(px - cx) + Math.abs(py - cy) > 0.002 ? requestAnimationFrame(paint) : 0;
      }
      st.addEventListener("pointermove", function (e) {
        var r = st.getBoundingClientRect();
        px = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
        py = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
        if (!raf) raf = requestAnimationFrame(paint);
      });
      st.addEventListener("pointerleave", function () { px = py = 0; if (!raf) raf = requestAnimationFrame(paint); });
    });
  }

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
})();
