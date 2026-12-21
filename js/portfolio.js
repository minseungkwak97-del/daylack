// 스크롤 시 요소가 천천히 나타나는 효과
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
}, { threshold: 0.12 });
document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

// ===== Devouring Details 식 읽기선 + 눈금 자 =====
(function () {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sections = [...document.querySelectorAll("main > section, main > .wrap > section")]
    .map((el) => {
      const lab = el.querySelector(".label, .eyebrow") || el.querySelector("h1, h2");
      return { el, label: lab ? lab.textContent.trim().replace(/\s+/g, " ") : "" };
    })
    .filter((s) => s.label);
  if (!sections.length) return;

  document.body.classList.add("has-ruler");
  const ruler = document.createElement("div"); ruler.className = "ruler"; ruler.setAttribute("aria-hidden", "true");
  const mark = document.createElement("div"); mark.className = "mark";
  const line = document.createElement("div"); line.className = "readline";
  const tag = document.createElement("div"); tag.className = "readtag";
  document.body.append(ruler, line, tag);

  const TOP = 90, GAP = 9;
  let ticks = [], maxScroll = 1, region = 1;

  function build() {
    ruler.innerHTML = ""; ruler.append(mark); ticks = [];
    maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    region = Math.max(40, innerHeight - TOP * 2);
    for (let y = 0; y <= region; y += GAP) {
      const t = document.createElement("div"); t.className = "tick"; t.style.top = TOP + y + "px"; ruler.append(t);
    }
    sections.forEach((s, i) => {
      const pos = Math.min(1, Math.max(0, (s.el.offsetTop - 0) / maxScroll));
      const t = document.createElement("div"); t.className = "tick major"; t.style.top = TOP + pos * region + "px";
      t.title = s.label; t.dataset.i = i; t.addEventListener("click", () => go(i)); ruler.append(t);
      ticks.push(t);
    });
    update();
  }

  function go(i) {
    const s = sections[Math.max(0, Math.min(sections.length - 1, i))];
    window.scrollTo({ top: s.el.offsetTop - 60, behavior: reduce ? "auto" : "smooth" });
  }

  function current() {
    const y = scrollY + innerHeight * 0.38;
    let idx = 0;
    sections.forEach((s, i) => { if (s.el.offsetTop <= y) idx = i; });
    return idx;
  }

  let ticking = false;
  function update() {
    ticking = false;
    const p = Math.min(1, Math.max(0, scrollY / maxScroll));
    mark.style.top = TOP + p * region + "px";
    document.body.classList.toggle("at-top", scrollY < 120);
    const idx = current();
    tag.textContent = sections[idx].label;
    ticks.forEach((t, i) => t.classList.toggle("on", i === idx));
    sections.forEach((s, i) => s.el.classList.toggle("sec-active", i === idx));
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", build);
  addEventListener("load", build);
  if ("ResizeObserver" in window) new ResizeObserver(build).observe(document.body);

  // j / k 로 섹션 이동
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea/i.test(e.target.tagName)) return;
    if (e.key === "j") go(current() + 1);
    if (e.key === "k") go(current() - 1);
  });
  build();
})();

// 홈: 3D 첫 화면 위에서는 헤더를 흰 글씨로
(function(){
  const st=document.querySelector(".stage3d"); if(!st) return;
  const f=()=>document.body.classList.toggle("on-dark", scrollY < st.offsetHeight - 60);
  addEventListener("scroll",f,{passive:true}); f();
})();

// 가로 슬라이더
document.querySelectorAll("[data-slider]").forEach(sl=>{
  const tr=sl.querySelector(".track"); if(!tr) return;
  const step=()=>tr.clientWidth*(tr.classList.contains("small")?0.34:1);
  sl.querySelector("[data-prev]").addEventListener("click",()=>tr.scrollBy({left:-step(),behavior:"smooth"}));
  sl.querySelector("[data-next]").addEventListener("click",()=>tr.scrollBy({left:step(),behavior:"smooth"}));
});

// 자동 느린 가로 이동 (data-auto): 슬라이드를 한 번 복제해 끝없이 이어지게 함
document.querySelectorAll("[data-slider][data-auto]").forEach(sl=>{
  const tr=sl.querySelector(".track"); if(!tr) return;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const orig=[...tr.children];
  orig.forEach(n=>{const c=n.cloneNode(true); c.setAttribute("aria-hidden","true"); c.querySelectorAll("a").forEach(a=>a.tabIndex=-1); tr.appendChild(c);});
  const SPEED=0.53; // px/frame, 천천히
  let pos=0, paused=false, visible=false, last=0, boost=0;
  const half=()=>tr.scrollWidth/2;
  sl.addEventListener("touchstart",()=>paused=true,{passive:true});
  sl.addEventListener("touchend",()=>setTimeout(()=>{paused=false;pos=tr.scrollLeft;},2500),{passive:true});
  tr.addEventListener("wheel",()=>{pos=tr.scrollLeft;},{passive:true});
  new IntersectionObserver(e=>visible=e[0].isIntersecting).observe(sl);
  function tick(t){
    const dt=Math.min(40,t-last||16); last=t;
    if(visible&&!paused&&!tr.matches(":focus-within")){
      pos+=SPEED*dt/16;
      if(Math.abs(boost)>0.5){const s=boost*Math.min(1,0.12*dt/16); pos+=s; boost-=s;} else boost=0;
      const h=half(); if(pos>=h) pos-=h; if(pos<0) pos+=h;
      tr.scrollLeft=pos;
    } else pos=tr.scrollLeft;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  // 버튼도 루프 안에서 동작
  const go=d=>{boost+=d*(tr.firstElementChild.offsetWidth+16);};
  const p=sl.querySelector("[data-prev]"), n=sl.querySelector("[data-next]");
  p.replaceWith(p.cloneNode(true)); n.replaceWith(n.cloneNode(true));
  sl.querySelector("[data-prev]").addEventListener("click",()=>go(-1));
  sl.querySelector("[data-next]").addEventListener("click",()=>go(1));
});
