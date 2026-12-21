// ZMO portfolio · quiet motion layer
// GSAP + ScrollTrigger (리빌) + Lenis (부드러운 스크롤)
// - prefers-reduced-motion: head 의 m-pre 플래그가 없으므로 아무것도 하지 않는다 (기존 CSS 가 처리)
// - 모바일/터치: Lenis 와 마스크 리빌을 끄고 짧은 페이드만 쓴다
// - CDN 로드 실패: m-pre 를 걷어 기존 reveal 로 되돌린다
(function () {
  var root = document.documentElement;

  /* ---------- 헤더: 흰 그라데이션 대신, 헤더 아래가 어두운 이미지일 때만 글자를 밝게 ---------- */
  (function () {
    var hdr = document.querySelector("header.site");
    if (!hdr) return;
    var cache = new WeakMap();
    function imgDark(img) {
      if (cache.has(img)) return cache.get(img);
      if (!img.complete || !img.naturalWidth) return false;
      var dark = false;
      try {
        var c = document.createElement("canvas"); c.width = 8; c.height = 8;
        var x = c.getContext("2d"); x.drawImage(img, 0, 0, 8, 8);
        var d = x.getImageData(0, 0, 8, 3).data, s = 0, n = d.length / 4;
        for (var i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        dark = s / n < 90;
      } catch (_) { dark = false; }
      cache.set(img, dark);
      return dark;
    }
    function darkAt(x, y) {
      var list = document.elementsFromPoint(x, y);
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (hdr.contains(el) || el.classList.contains("m-cursor") || el.classList.contains("readline") ||
            el.classList.contains("readtag") || el.classList.contains("ruler")) continue;
        if (el.tagName === "IMG") return imgDark(el);
        if (el.tagName === "IFRAME") return true;
        return false;
      }
      return false;
    }
    var tick = false, lastY = scrollY;
    function check() {
      tick = false;
      // 아래로 스크롤하면 헤더를 숨기고, 위로 올리면 보인다 (맨 위 근처에서는 항상 보임)
      var dy = scrollY - lastY;
      if (scrollY < 80 || dy < -4) document.body.classList.remove("hdr-hide");
      else if (dy > 4) document.body.classList.add("hdr-hide");
      if (Math.abs(dy) > 4) lastY = scrollY;
      // 왼쪽 로고와 오른쪽 메뉴를 따로 판단한다 (한쪽만 어두운 이미지 위일 수 있음)
      var brand = hdr.querySelector(".brand"), nav = hdr.querySelector("nav.main");
      var y = Math.max(2, hdr.getBoundingClientRect().height / 2);
      function mid(el, fb) { if (!el) return fb; var r = el.getBoundingClientRect(); return r.left + r.width / 2; }
      document.body.classList.toggle("hdr-dark-l", darkAt(mid(brand, innerWidth * 0.12), y));
      document.body.classList.toggle("hdr-dark-r", darkAt(mid(nav, innerWidth * 0.88), y));
    }
    function req() { if (!tick) { tick = true; requestAnimationFrame(check); } }
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    addEventListener("load", req);
    document.addEventListener("load", req, true); // 이미지가 늦게 로드될 때
    req();
  })();

  if (!root.classList.contains("m-pre")) return;
  if (!window.gsap || !window.ScrollTrigger) { root.classList.remove("m-pre"); return; }

  gsap.registerPlugin(ScrollTrigger);
  window.__motionReady = true;

  var lite = matchMedia("(max-width:760px), (pointer:coarse)").matches;
  var SOFT = "power3.out", SLOW = "expo.out";

  /* ---------- Lenis ---------- */
  if (!lite && window.Lenis) {
    var lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
    window.__lenis = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
    // main.js 의 눈금자 클릭 / j k 이동이 쓰는 smooth scrollTo 를 Lenis 로 넘긴다
    var nativeScrollTo = window.scrollTo.bind(window);
    window.scrollTo = function (a, b) {
      if (a && typeof a === "object" && a.behavior === "smooth" && window.__lenis) {
        window.__lenis.scrollTo(a.top || 0, { duration: 1.4 });
      } else { nativeScrollTo.apply(window, arguments); }
    };
  }

  /* ---------- 제목을 줄 단위로 감싸기 (<br> 기준) ---------- */
  function splitLines(h) {
    if (h.__split) return h.__split;
    var onlyBr = Array.prototype.every.call(h.children, function (c) { return c.tagName === "BR"; });
    if (!onlyBr) return (h.__split = null);
    var parts = h.innerHTML.split(/<br\s*\/?>/i);
    h.setAttribute("aria-label", h.textContent.replace(/\s+/g, " ").trim());
    h.innerHTML = parts.map(function (p) {
      return '<span class="ml" aria-hidden="true"><span class="mi">' + p + "</span></span>";
    }).join("");
    return (h.__split = h.querySelectorAll(".mi"));
  }

  var HEAD = "H1,H2,H3";

  /* ---------- 텍스트 블록 ---------- */
  function revealText(el) {
    var nodes = /^(H1|H2|H3|P|LI)$/.test(el.tagName) || el.matches(".label,.eyebrow")
      ? [el] : Array.prototype.slice.call(el.children);
    var tl = gsap.timeline({ scrollTrigger: { trigger: el, start: "top 88%", once: true } });
    nodes.forEach(function (n, i) {
      var lines = HEAD.indexOf(n.tagName) > -1 && !lite ? splitLines(n) : null;
      if (lines) {
        tl.fromTo(lines, { yPercent: 112 }, { yPercent: 0, duration: 1.15, ease: SLOW, stagger: 0.09 }, i * 0.08);
      } else {
        tl.fromTo(n, { opacity: 0, y: lite ? 10 : 16 }, { opacity: 1, y: 0, duration: lite ? 0.7 : 0.95, ease: SOFT }, i * 0.08);
      }
    });
    gsap.set(el, { opacity: 1 });
  }

  /* ---------- 이미지: 위에서 아래로 열리듯 나타나고, 안쪽은 살짝 줄어들며 자리 잡는다 ---------- */
  function revealMedia(el, items) {
    gsap.set(el, { opacity: 1 });
    items.forEach(function (it, i) {
      var img = it.tagName === "IMG" ? null : it.querySelector("img");
      if (lite) {
        gsap.fromTo(it, { opacity: 0, y: 12 }, {
          opacity: 1, y: 0, duration: 0.8, ease: SOFT,
          scrollTrigger: { trigger: it, start: "top 92%", once: true }
        });
        return;
      }
      gsap.set(it, { clipPath: "inset(0 0 100% 0)" });
      var tl = gsap.timeline({
        delay: Math.min(i, 3) * 0.12,
        scrollTrigger: { trigger: it, start: "top 90%", once: true },
        onComplete: function () { gsap.set(it, { clearProps: "clipPath" }); }
      });
      tl.to(it, { clipPath: "inset(0 0 0% 0)", duration: 1.3, ease: "expo.inOut" }, 0);
      if (img) tl.fromTo(img, { scale: 1.1 }, { scale: 1, duration: 1.7, ease: SLOW }, 0);
    });
  }

  function revealItem(el) { // WORKS 목록 한 줄: 이미지 + 캡션
    var media = Array.prototype.slice.call(el.querySelectorAll("img, .wire"));
    var cap = el.querySelector(".cap");
    revealMedia(el, media);
    if (cap) {
      gsap.fromTo(cap, { opacity: 0, y: 10 }, {
        opacity: 1, y: 0, duration: 0.9, ease: SOFT, delay: 0.3,
        scrollTrigger: { trigger: cap, start: "top 95%", once: true }
      });
    }
  }

  /* ---------- 분류 ---------- */
  document.querySelectorAll(".reveal").forEach(function (el) {
    if (el.matches("figure")) return revealMedia(el, [el]);
    if (el.matches(".gal,.g2s,.feature")) return revealMedia(el, Array.prototype.slice.call(el.children));
    if (el.querySelector(".feature") || el.querySelector(".wire")) return revealItem(el);
    if (el.matches("img")) return revealMedia(el, [el]);
    return revealText(el);
  });

  /* ---------- 페이지 전환: 현재 페이지가 천천히 옅어진 뒤 이동, 새 페이지는 CSS 가 서서히 띄운다 ---------- */
  if (!lite) {
    addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.hasAttribute("data-instant")) return;
      var u;
      try { u = new URL(a.href, location.href); } catch (_) { return; }
      if (u.origin !== location.origin) return;
      if (u.pathname === location.pathname && u.search === location.search) return; // 같은 페이지, #앵커
      if (/\.[a-z0-9]+$/i.test(u.pathname) && !/\.html?$/i.test(u.pathname)) return; // 파일(이미지, glb 등)
      e.preventDefault();
      if (window.__lenis) window.__lenis.stop();
      root.classList.add("m-leaving");
      setTimeout(function () { location.href = u.href; }, 480);
    });
    // 뒤로 가기(bfcache)로 돌아왔을 때 투명 상태가 남지 않게
    addEventListener("pageshow", function (e) {
      if (e.persisted) { root.classList.remove("m-leaving"); if (window.__lenis) window.__lenis.start(); }
    });
  }

  /* ---------- 커서: 작은 점이 부드럽게 따라오고, 링크 위에서는 링, 작품 위에서는 VIEW ---------- */
  if (!lite && matchMedia("(hover:hover) and (pointer:fine)").matches) {
    var cur = document.createElement("div");
    cur.className = "m-cursor"; cur.setAttribute("aria-hidden", "true");
    cur.innerHTML = "<i></i><b>VIEW</b>";
    document.body.appendChild(cur);
    var xTo = gsap.quickTo(cur, "x", { duration: 0.45, ease: "power3" });
    var yTo = gsap.quickTo(cur, "y", { duration: 0.45, ease: "power3" });
    var VIEW = ".feature, .works-list .item a, .track .slide";
    var LINK = "a, button, .btn, [data-prev], [data-next], .tick.major";
    var shown = false;
    function show(on) {
      if (on === shown) return; shown = on;
      root.classList.toggle("m-cur-on", on);
      cur.classList.toggle("on", on);
    }
    addEventListener("mousemove", function (e) {
      if (!shown) { gsap.set(cur, { x: e.clientX, y: e.clientY }); }
      xTo(e.clientX); yTo(e.clientY);
      var t = e.target;
      if (t && t.tagName === "IFRAME") { show(false); return; } // 3D 뷰어 위에서는 기본 커서
      show(true);
      var isView = !!(t.closest && t.closest(VIEW));
      cur.classList.toggle("view", isView); root.classList.toggle("m-cur-view", isView);
      cur.classList.toggle("link", !isView && !!(t.closest && t.closest(LINK)));
    }, { passive: true });
    document.addEventListener("mouseleave", function () { show(false); root.classList.remove("m-cur-view"); });
    document.addEventListener("mouseenter", function () { /* 다음 mousemove 에서 다시 켜짐 */ });
  }

  // 이미지가 늦게 로드돼 높이가 바뀌어도 트리거 위치를 다시 잡는다
  addEventListener("load", function () { ScrollTrigger.refresh(); });
})();
