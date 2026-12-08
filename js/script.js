(() => {
  "use strict";
  const poster = document.querySelector(".poster");
  const scenes = [...document.querySelectorAll(".scene")];
  const status = document.querySelector("#scene-status");
  const toggle = document.querySelector(".motion-toggle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let busy = false, paused = reduced.matches, started = false;
  const current = () => scenes.find(s => s.dataset.slot === "0");
  const videoOf = s => s.querySelector("video");
  const nameOf = s => s.getAttribute("aria-label").split(" — ")[0];
  function safePlay(v) {
    if (!paused && !document.hidden && v.getAttribute("src")) v.play().catch(() => {});
  }
  function load(s) {
    const v = videoOf(s);
    if (!v.getAttribute("src") && v.dataset.src) {
      v.src = v.dataset.src;
      v.preload = "auto";
      v.load();
    }
    if (!paused) safePlay(v);
    else if (v.readyState < 2) v.addEventListener("loadeddata", () => v.pause(), {once:true});
  }
  function startOthers() {
    if (started) return;
    started = true;
    scenes.filter(s => s !== current()).forEach((s,i) => setTimeout(() => load(s), i * 230));
  }
  const first = videoOf(current());
  if (first.readyState >= 2) startOthers();
  else {
    first.addEventListener("loadeddata", startOthers, {once:true});
    first.addEventListener("error", startOthers, {once:true});
    setTimeout(startOthers, 2500);
  }
  function updateToggle() {
    toggle.firstElementChild.textContent = paused ? "▶" : "Ⅱ";
    toggle.setAttribute("aria-label", paused ? "영상 재생" : "영상 일시정지");
    toggle.title = toggle.getAttribute("aria-label");
  }
  function updateLabels() {
    for (const s of scenes) {
      const main = s === current();
      s.tabIndex = main ? -1 : 0;
      s.setAttribute("aria-label", nameOf(s) + (main ? " — 현재 메인 영상" : " — 메인 영상으로 보기"));
      if (main) s.setAttribute("aria-current","true");
      else s.removeAttribute("aria-current");
    }
  }
  function swap(next) {
    if (busy || next === current()) return;
    load(next);
    const old = current();
    const slot = next.dataset.slot;
    busy = true;
    poster.classList.add("is-swapping");
    next.classList.add("incoming");
    old.classList.add("outgoing");
    scenes.filter(s => s !== next && s !== old).forEach(s => s.classList.add("still"));
    old.dataset.slot = slot;
    next.dataset.slot = "0";
    updateLabels();
    status.textContent = nameOf(next) + " 장면으로 전환되었습니다.";
    const finish = () => {
      poster.classList.remove("is-swapping");
      scenes.forEach(s => s.classList.remove("incoming","outgoing","still"));
      busy = false;
      if (document.activeElement === next) old.focus({preventScroll:true});
    };
    setTimeout(finish, reduced.matches ? 0 : 760);
  }
  scenes.forEach(s => {
    s.addEventListener("click", () => swap(s));
    const v = videoOf(s);
    v.addEventListener("error", () => {
      console.warn("영상 경로 또는 재생 오류:", v.currentSrc || v.dataset.src);
      if (s === current()) status.textContent = "영상 파일을 불러오지 못했습니다.";
    });
  });
  toggle.addEventListener("click", () => {
    paused = !paused;
    scenes.forEach(s => paused ? videoOf(s).pause() : safePlay(videoOf(s)));
    updateToggle();
  });
  document.addEventListener("visibilitychange", () => {
    scenes.forEach(s => document.hidden ? videoOf(s).pause() : safePlay(videoOf(s)));
  });
  if (paused) first.pause();
  else safePlay(first);
  updateToggle();
  updateLabels();
})();
