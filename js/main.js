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

})();
