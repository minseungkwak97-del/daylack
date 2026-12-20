(function(){
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // GIF slots: swap poster -> GIF when it scrolls into view; keep poster if the file is missing
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const fig = e.target, img = fig.querySelector("img"), src = fig.dataset.src;
    const probe = new Image();
    probe.onload = () => { img.src = src; fig.classList.add("playing"); };
    probe.src = src;
  }), { rootMargin: "200px" });
  document.querySelectorAll(".gif[data-src]").forEach(f => io.observe(f));

  if (reduce || !window.gsap) return;
  gsap.registerPlugin(ScrollTrigger);
  if (window.Lenis) {
    const lenis = new Lenis({ lerp: 0.1 });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener("click", ev => {
      const t = document.querySelector(a.getAttribute("href"));
      if (t) { ev.preventDefault(); lenis.scrollTo(t); }
    }));
  }
  gsap.utils.toArray(".reveal").forEach(el => gsap.from(el, {
    y: 44, opacity: 0, duration: 1, ease: "power3.out",
    scrollTrigger: { trigger: el, start: "top 88%", once: true }
  }));
  // slow image parallax inside figures
  gsap.utils.toArray(".full img, .split figure img").forEach(img => {
    gsap.fromTo(img, { scale: 1.12 }, { scale: 1, ease: "none",
      scrollTrigger: { trigger: img, start: "top bottom", end: "bottom top", scrub: true } });
  });
  // hero: title drifts away as you scroll
  gsap.to(".hero-title", { y: -80, opacity: 0, ease: "none",
    scrollTrigger: { trigger: ".hero", start: "top top", end: "70% top", scrub: true } });
})();
