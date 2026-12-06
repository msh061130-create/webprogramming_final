// =====================================
// 가을의 단비 — Living Memories
// =====================================

const board = document.querySelector(".board");
const strips = [...document.querySelectorAll(".strip")];
const viewer = document.querySelector(".viewer");
const large = viewer.querySelector("video");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let viewerOpen = false;
let transitioning = false;
let introPlaying = true;
let suppress = 0;
let sourceCard = null;
let audioContext = null;
let mediaToken = 0;

const active = new Set();
const phases = new Map();
const rowStates = [];

board.style.visibility = "hidden";
board.style.pointerEvents = "none";

// =====================================
// 등장 애니메이션 설정
// =====================================

const INTRO = {
  initialDelay: 100,
  photoDuration: 850,
  photoInterval: 150,
  centerDelay: 100,
  heroDuration: 750,
  infoDelay: 400,
  infoDuration: 750,
  maxLoadingTime: 1500,
};

// =====================================
// 자동 스크롤 속도
// =====================================

const AUTO_SCROLL_SPEED = 30;

// =====================================
// 영상 경로
// =====================================

function previewUrl(key) {
  return "./assets/videos/preview/" + key + ".mp4";
}

function fullscreenUrl(key) {
  return "./assets/videos/fullscreen/" + key + ".mp4";
}

function isVideoCard(card) {
  return Boolean(card && card.dataset.key && card.querySelector("video"));
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

// =====================================
// 영상 재생 관리
// =====================================

function play(video) {
  if (!document.hidden && !viewerOpen) {
    video.play().catch(() => {});
  }
}

function load(card) {
  if (!isVideoCard(card)) return;

  const video = card.querySelector("video");
  const key = card.dataset.key;

  if (video.getAttribute("src")) return;

  video.muted = true;
  video.defaultMuted = true;
  video.preload = "auto";

  video.addEventListener(
    "loadedmetadata",
    () => {
      const twin = [...active].find(
        (item) => item !== card && item.dataset.key === key && item.querySelector("video").readyState >= 2,
      );

      const time = twin ? twin.querySelector("video").currentTime : phases.get(key) || 0;

      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = time % video.duration;
      }

      if (active.has(card)) {
        play(video);
      }
    },
    { once: true },
  );

  video.src = previewUrl(key);
}

function setActive(card, on) {
  if (!isVideoCard(card)) return;

  const video = card.querySelector("video");
  const key = card.dataset.key;

  if (on) {
    if (!active.has(card)) {
      const twin = [...active].find(
        (item) => item !== card && item.dataset.key === key && item.querySelector("video").readyState >= 2,
      );

      if (twin && video.readyState >= 2 && Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = twin.querySelector("video").currentTime % video.duration;
      } else if (video.readyState >= 2 && Number.isFinite(video.duration) && video.duration > 0 && phases.has(key)) {
        video.currentTime = phases.get(key) % video.duration;
      }

      active.add(card);
    }

    load(card);
    play(video);
  } else if (active.delete(card)) {
    phases.set(key, video.currentTime || 0);

    video.pause();
  }
}

// =====================================
// 카메라 셔터 플래시
// =====================================

const flash = document.createElement("div");

flash.className = "shutter-flash";

flash.setAttribute("aria-hidden", "true");

document.body.appendChild(flash);

function shutterFlash() {
  if (reducedMotion.matches) return;

  flash.classList.remove("firing");

  void flash.offsetWidth;

  flash.classList.add("firing");
}

flash.addEventListener("animationend", () => {
  flash.classList.remove("firing");
});

// =====================================
// 카메라 셔터 소리
// =====================================

function shutterSound() {
  try {
    const AudioClass = window.AudioContext || window.webkitAudioContext;

    if (!AudioClass) return;

    if (!audioContext) {
      audioContext = new AudioClass();
    }

    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }

    const ctx = audioContext;
    const now = ctx.currentTime;
    const duration = 0.13;

    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);

    const data = buffer.getChannelData(0);

    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;

      const firstClick = Math.exp(-t * 100);

      const secondClick = t > 0.043 ? Math.exp(-(t - 0.043) * 85) * 0.7 : 0;

      data[i] = (Math.random() * 2 - 1) * (firstClick + secondClick);
    }

    const noise = ctx.createBufferSource();

    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();

    filter.type = "bandpass";
    filter.frequency.value = 1800;
    filter.Q.value = 0.75;

    const gain = ctx.createGain();

    gain.gain.setValueAtTime(0.16, now);

    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + duration);

    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  } catch (error) {
    // 셔터음 오류 시에도 영상 확대 유지
  }
}

// =====================================
// 가로 무한 스크롤
// =====================================

strips.forEach((row) => {
  const originals = [...row.children];
  const n = originals.length;

  if (!n) return;

  // 앞쪽 사진 복제

  for (const card of originals) {
    const clone = card.cloneNode(true);

    clone.tabIndex = -1;
    clone.dataset.copy = "before";

    row.insertBefore(clone, originals[0]);
  }

  // 뒤쪽 사진 복제

  for (const card of originals) {
    const clone = card.cloneNode(true);

    clone.tabIndex = -1;
    clone.dataset.copy = "after";

    row.append(clone);
  }

  const all = [...row.children];

  let cycle = 0;

  // 정확한 소수점 좌표를 별도로 저장

  let preciseX = 0;
  let renderedX = 0;

  let drag = null;
  let raf = 0;
  let velocity = 0;
  let lastTime = 0;
  let ready = false;

  // =====================================
  // 무한 스크롤 좌표 정규화
  // =====================================

  function normalizePosition(x) {
    if (cycle <= 0) return x;

    while (x < cycle * 0.5) {
      x += cycle;
    }

    while (x >= cycle * 1.5) {
      x -= cycle;
    }

    return x;
  }

  // =====================================
  // 실제 화면에 좌표 적용
  // =====================================

  function renderPosition() {
    row.scrollLeft = preciseX;

    // 브라우저가 실제 적용한 좌표는
    // 외부 스크롤 감지용으로만 저장

    renderedX = row.scrollLeft;
  }

  // =====================================
  // 초기 위치 및 반복 구간 계산
  // =====================================

  function measure(reset = false) {
    const oldCycle = cycle;

    // 정수 단위 offsetLeft 대신
    // 소수점까지 포함한 실제 위치 사용

    cycle = all[n].getBoundingClientRect().left - all[0].getBoundingClientRect().left;

    if (cycle <= 0) return;

    if (reset || !ready) {
      const start = originals.find((card) => card.classList.contains("info-left"));

      const offset = start ? start.getBoundingClientRect().left - all[n].getBoundingClientRect().left : 0;

      preciseX = cycle + offset;

      ready = true;
    } else if (oldCycle > 0) {
      preciseX = (preciseX / oldCycle) * cycle;
    }

    preciseX = normalizePosition(preciseX);

    renderPosition();
  }

  // =====================================
  // 외부 스크롤 위치 보정
  // =====================================

  function wrap() {
    if (!ready || cycle <= 0) return;

    const actualX = row.scrollLeft;

    // 코드가 직접 발생시킨 스크롤은
    // preciseX에 다시 반영하지 않음

    if (Math.abs(actualX - renderedX) < 0.01) {
      return;
    }

    // 외부 스크롤이 발생했을 때만
    // 내부 좌표와 동기화

    preciseX = normalizePosition(actualX);

    renderPosition();
  }

  // =====================================
  // 관성 이동 정지
  // =====================================

  function stop() {
    cancelAnimationFrame(raf);

    raf = 0;
  }

  // =====================================
  // 정확한 소수점 기반 이동
  // =====================================

  function move(dx) {
    if (!ready || cycle <= 0) return;

    // 브라우저가 반올림한 scrollLeft가 아닌
    // 내부 좌표에 이동량을 직접 누적

    preciseX += dx;

    preciseX = normalizePosition(preciseX);

    renderPosition();
  }

  measure(true);

  // 각 열의 상태 저장

  rowStates.push({
    row,
    measure,
    stop,
    move,

    get cycle() {
      return cycle;
    },

    get position() {
      return preciseX;
    },

    get dragging() {
      return Boolean(drag);
    },

    get coasting() {
      return Boolean(raf);
    },
  });

  row.addEventListener("scroll", wrap, { passive: true });

  // =====================================
  // 화면에 보이는 영상만 재생
  // =====================================

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        setActive(
          entry.target,

          entry.isIntersecting && entry.intersectionRatio > 0.008,
        );
      });
    },

    {
      root: row,
      threshold: [0, 0.008, 0.2],
    },
  );

  const warmObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          load(entry.target);
        }
      });
    },

    {
      root: row,
      rootMargin: "0px 180px",
      threshold: 0,
    },
  );

  all.filter(isVideoCard).forEach((card) => {
    observer.observe(card);
    warmObserver.observe(card);
  });

  // =====================================
  // 드래그 시작
  // =====================================

  row.addEventListener("pointerdown", (event) => {
    if (viewerOpen || transitioning || introPlaying || event.button !== 0 || event.target.closest("a")) return;

    stop();

    drag = {
      id: event.pointerId,
      start: event.clientX,
      last: event.clientX,
      lastTime: performance.now(),
      moved: false,
    };

    velocity = 0;
  });

  // =====================================
  // 드래그 이동
  // =====================================

  window.addEventListener(
    "pointermove",
    (event) => {
      if (!drag || drag.id !== event.pointerId) return;

      const now = performance.now();

      if (!drag.moved && Math.abs(event.clientX - drag.start) > 5) {
        drag.moved = true;

        row.classList.add("dragging");

        try {
          row.setPointerCapture(event.pointerId);
        } catch {}
      }

      if (!drag.moved) return;

      event.preventDefault();

      const dx = drag.last - event.clientX;

      const dt = Math.max(1, now - drag.lastTime);

      move(dx);

      velocity = velocity * 0.25 + (dx / dt) * 0.75;

      drag.last = event.clientX;
      drag.lastTime = now;
    },
    { passive: false },
  );

  // =====================================
  // 드래그 관성
  // =====================================

  function inertia(now) {
    const dt = Math.min(32, now - lastTime);

    lastTime = now;

    velocity *= Math.pow(0.94, dt / 16);

    if (Math.abs(velocity) < 0.015) {
      raf = 0;

      return;
    }

    move(velocity * dt);

    raf = requestAnimationFrame(inertia);
  }

  // =====================================
  // 드래그 종료
  // =====================================

  function endDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;

    const moved = drag.moved;

    if (performance.now() - drag.lastTime > 90) {
      velocity = 0;
    }

    drag = null;

    row.classList.remove("dragging");

    try {
      row.releasePointerCapture(event.pointerId);
    } catch {}

    if (!moved) return;

    suppress = performance.now() + 300;

    if (!reducedMotion.matches && event.type !== "pointercancel") {
      lastTime = performance.now();

      raf = requestAnimationFrame(inertia);
    }
  }

  window.addEventListener("pointerup", endDrag);

  window.addEventListener("pointercancel", endDrag);

  // =====================================
  // 마우스 휠 이동
  // =====================================

  row.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();

      if (viewerOpen || transitioning || introPlaying) return;

      stop();

      let delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;

      if (event.deltaMode === 1) {
        delta *= 16;
      }

      if (event.deltaMode === 2) {
        delta *= row.clientWidth;
      }

      move(delta);
    },
    { passive: false },
  );

  // =====================================
  // 키보드 좌우 이동
  // =====================================

  row.addEventListener("keydown", (event) => {
    if (viewerOpen || transitioning || introPlaying) return;

    if (event.key === "ArrowRight") {
      event.preventDefault();

      stop();

      move(row.clientWidth * 0.25);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();

      stop();

      move(-row.clientWidth * 0.25);
    }
  });

  // =====================================
  // 사진 클릭
  // =====================================

  row.addEventListener("click", (event) => {
    if (viewerOpen || transitioning || introPlaying || performance.now() < suppress) return;

    if (event.target.closest("a")) return;

    const card = event.target.closest(".print");

    if (!isVideoCard(card)) return;

    openView(card);
  });
});

// =====================================
// 화면에 보이는 사진 찾기
// =====================================

function getVisibleCards(row) {
  const rowRect = row.getBoundingClientRect();

  return [...row.children].filter((card) => {
    const rect = card.getBoundingClientRect();

    const overlap = Math.min(rect.right, rowRect.right) - Math.max(rect.left, rowRect.left);

    return overlap > 2;
  });
}

// =====================================
// 영상 준비 대기
// =====================================

function waitForVideo(card) {
  if (!isVideoCard(card)) {
    return Promise.resolve();
  }

  load(card);

  const video = card.querySelector("video");

  if (video.readyState >= 2 || video.error) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let timer;

    function finish() {
      clearTimeout(timer);

      video.removeEventListener("loadeddata", finish);

      video.removeEventListener("error", finish);

      resolve();
    }

    video.addEventListener("loadeddata", finish, { once: true });

    video.addEventListener("error", finish, { once: true });

    timer = setTimeout(finish, INTRO.maxLoadingTime);
  });
}

// =====================================
// 사진 등장 순서 섞기
// =====================================

function shuffle(items) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

// =====================================
// 위아래 사진 교차 등장
// =====================================

function makeDissolveOrder(topCards, bottomCards) {
  const top = shuffle(topCards);
  const bottom = shuffle(bottomCards);

  const order = [];

  let useTop = Math.random() > 0.5;

  while (top.length || bottom.length) {
    if (useTop && top.length) {
      order.push(top.shift());
    } else if (!useTop && bottom.length) {
      order.push(bottom.shift());
    } else if (top.length) {
      order.push(top.shift());
    } else if (bottom.length) {
      order.push(bottom.shift());
    }

    useTop = !useTop;
  }

  return order;
}

// =====================================
// 사진 디졸브 애니메이션
// =====================================

async function dissolveCard(card, duration) {
  card.style.visibility = "visible";

  card.style.transform = "none";

  if (typeof card.animate !== "function") {
    card.style.transition = `opacity ${duration}ms ease-in-out`;

    void card.offsetWidth;

    card.style.opacity = "1";

    await wait(duration);

    card.style.removeProperty("transition");

    return;
  }

  const animation = card.animate(
    [{ opacity: 0 }, { opacity: 1 }],

    {
      duration: duration,
      easing: "ease-in-out",
      fill: "both",
    },
  );

  try {
    await animation.finished;
  } catch {}

  card.style.opacity = "1";

  animation.cancel();
}

// =====================================
// 전체 등장 애니메이션
// =====================================

async function playIntro() {
  introPlaying = true;

  board.style.pointerEvents = "none";

  const allCards = [...board.querySelectorAll(".print")];

  try {
    if (reducedMotion.matches) {
      board.style.visibility = "visible";

      return;
    }

    document.body.classList.remove("intro-playing");

    rowStates.forEach((state) => {
      state.stop();
      state.measure(true);
    });

    const topCards = strips[0] ? getVisibleCards(strips[0]) : [];

    const centerCards = strips[1] ? getVisibleCards(strips[1]) : [];

    const bottomCards = strips[2] ? getVisibleCards(strips[2]) : [];

    const heroCards = centerCards.filter((card) => card.classList.contains("hero"));

    const infoCards = centerCards.filter((card) => card.classList.contains("info-print"));

    const otherCenterCards = centerCards.filter(
      (card) => !card.classList.contains("hero") && !card.classList.contains("info-print"),
    );

    const visibleCards = [...topCards, ...centerCards, ...bottomCards];

    allCards.forEach((card) => {
      card.style.opacity = "0";
      card.style.visibility = "hidden";
      card.style.animation = "none";
      card.style.transform = "none";
    });

    board.style.visibility = "visible";

    await Promise.all(visibleCards.filter(isVideoCard).map(waitForVideo));

    visibleCards.filter(isVideoCard).forEach((card) => {
      setActive(card, true);
    });

    await wait(INTRO.initialDelay);

    // 1단계
    // 위아래 사진 불규칙하게 등장

    const order = makeDissolveOrder(topCards, bottomCards);

    order.push(...otherCenterCards);

    const photoAnimations = [];

    for (let i = 0; i < order.length; i++) {
      const card = order[i];

      photoAnimations.push(dissolveCard(card, INTRO.photoDuration));

      if (i < order.length - 1) {
        await wait(INTRO.photoInterval);
      }
    }

    await Promise.all(photoAnimations);

    await wait(INTRO.centerDelay);

    // 2단계
    // 중앙 가을의 단비 등장

    const heroAnimations = heroCards.map((card) => dissolveCard(card, INTRO.heroDuration));

    await wait(INTRO.infoDelay);

    // 3단계
    // 양쪽 영화제 정보 등장

    const infoAnimations = infoCards.map((card) => dissolveCard(card, INTRO.infoDuration));

    await Promise.all([...heroAnimations, ...infoAnimations]);
  } catch (error) {
    console.warn("Intro animation error:", error);
  } finally {
    allCards.forEach((card) => {
      card.style.removeProperty("opacity");
      card.style.removeProperty("visibility");
      card.style.removeProperty("animation");
      card.style.removeProperty("transform");
      card.style.removeProperty("transition");
    });

    board.style.visibility = "visible";

    board.style.removeProperty("pointer-events");

    introPlaying = false;

    resumeAll();
  }
}

// =====================================
// 영상 재생 일시 정지
// =====================================

function pauseAll() {
  active.forEach((card) => {
    const video = card.querySelector("video");

    if (!video) return;

    phases.set(card.dataset.key, video.currentTime || 0);

    video.pause();
  });
}

function resumeAll() {
  active.forEach((card) => {
    const video = card.querySelector("video");

    if (video) {
      play(video);
    }
  });
}

// =====================================
// 영상 확대 위치 계산
// =====================================

function fullFrame() {
  return {
    left: 0,
    top: 0,
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

function getTransform(rect) {
  return `

    translate(
      ${rect.left}px,
      ${rect.top}px
    )

    scale(
      ${rect.width / window.innerWidth},
      ${rect.height / window.innerHeight}
    )

  `;
}

// =====================================
// 고화질 영상 불러오기
// =====================================

function loadFullscreen(key, time) {
  const token = ++mediaToken;

  large.onloadedmetadata = null;
  large.onerror = null;

  large.muted = true;
  large.loop = true;
  large.playsInline = true;

  let fallback = false;

  large.onloadedmetadata = () => {
    if (token !== mediaToken) return;

    if (Number.isFinite(large.duration) && large.duration > 0) {
      large.currentTime = time % large.duration;
    }

    if (viewerOpen) {
      large.play().catch(() => {});
    }
  };

  large.onerror = () => {
    if (token !== mediaToken || fallback) return;

    fallback = true;

    large.src = previewUrl(key);

    large.load();
  };

  large.src = fullscreenUrl(key);

  large.load();
}

// =====================================
// 영상 확대 및 셔터 효과
// =====================================

async function openView(card) {
  if (viewerOpen || transitioning || introPlaying || !isVideoCard(card)) return;

  transitioning = true;

  sourceCard = card;

  rowStates.forEach((state) => {
    state.stop();
  });

  const small = card.querySelector("video");

  const windowElement = card.querySelector(".window");

  const rect = windowElement.getBoundingClientRect();

  const key = card.dataset.key;

  const currentTime = small.currentTime || 0;

  shutterSound();

  shutterFlash();

  viewerOpen = true;

  pauseAll();

  if (!reducedMotion.matches) {
    await wait(70);
  }

  viewer.classList.add("open");

  document.body.classList.add("entering");

  large.style.left = "0";
  large.style.top = "0";

  large.style.width = "100%";
  large.style.height = "100%";

  large.style.objectPosition = getComputedStyle(small).objectPosition;

  large.style.transformOrigin = "0 0";

  loadFullscreen(key, currentTime);

  if (!reducedMotion.matches && typeof large.animate === "function") {
    const animation = large.animate(
      [
        {
          transform: getTransform(rect),
          opacity: 0.92,
        },

        {
          transform: getTransform(fullFrame()),
          opacity: 1,
        },
      ],

      {
        duration: 850,
        easing: "cubic-bezier(.22, 1, .36, 1)",
        fill: "both",
      },
    );

    try {
      await animation.finished;
    } catch {}

    animation.cancel();
  }

  large.style.transform = "none";

  viewer.classList.add("settled");

  transitioning = false;
}

// =====================================
// 영상 확대 종료
// =====================================

async function closeView() {
  if (!viewerOpen || transitioning) return;

  transitioning = true;

  viewer.classList.remove("settled");

  document.body.classList.remove("entering");

  const time = large.currentTime || 0;

  if (sourceCard && isVideoCard(sourceCard)) {
    const small = sourceCard.querySelector("video");

    const rect = sourceCard.querySelector(".window").getBoundingClientRect();

    const key = sourceCard.dataset.key;

    phases.set(key, time);

    if (Number.isFinite(small.duration) && small.duration > 0) {
      small.currentTime = time % small.duration;
    }

    if (!reducedMotion.matches && typeof large.animate === "function") {
      const animation = large.animate(
        [
          {
            transform: getTransform(fullFrame()),
            opacity: 1,
          },

          {
            transform: getTransform(rect),
            opacity: 0.95,
          },
        ],

        {
          duration: 700,
          easing: "cubic-bezier(.55, 0, .2, 1)",
          fill: "both",
        },
      );

      try {
        await animation.finished;
      } catch {}

      animation.cancel();
    }
  }

  viewer.classList.remove("open");

  large.pause();

  mediaToken++;

  large.onloadedmetadata = null;
  large.onerror = null;

  large.removeAttribute("src");

  large.load();

  large.style.transform = "none";

  viewerOpen = false;
  transitioning = false;
  sourceCard = null;

  resumeAll();
}

// =====================================
// 확대 화면 클릭 및 ESC
// =====================================

viewer.addEventListener("click", (event) => {
  event.stopPropagation();

  closeView();
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeView();
  }
});

// =====================================
// 화면 크기 변경 대응
// =====================================

let resizeTimer;

window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);

  resizeTimer = setTimeout(() => {
    rowStates.forEach((state) => {
      state.measure();
    });
  }, 100);
});

// =====================================
// 탭 이동 시 영상 재생 관리
// =====================================

document.addEventListener(
  "visibilitychange",

  () => {
    if (document.hidden) {
      pauseAll();

      large.pause();
    } else if (viewerOpen) {
      large.play().catch(() => {});
    } else {
      resumeAll();
    }
  },
);

// =====================================
// CAMERA VIEWFINDER CURSOR
// 카메라 뷰파인더 마우스 커서
// =====================================

(() => {
  const supportsMouse = window.matchMedia("(hover: hover) and (pointer: fine)");

  if (!supportsMouse.matches) return;

  const cursor = document.createElement("div");

  cursor.className = "camera-cursor";

  cursor.setAttribute("aria-hidden", "true");

  cursor.innerHTML = `

    <svg
      viewBox="0 0 40 40"
      xmlns="http://www.w3.org/2000/svg"
    >

      <g
        fill="none"
        stroke="#fff9e9"
        stroke-width="1.6"
        stroke-linecap="square"
      >

        <path d="M5 14 V5 H14"/>
        <path d="M26 5 H35 V14"/>
        <path d="M35 26 V35 H26"/>
        <path d="M14 35 H5 V26"/>

      </g>

      <circle
        cx="20"
        cy="20"
        r="1.2"
        fill="#fff9e9"
      />

    </svg>

  `;

  document.body.appendChild(cursor);

  let pointerDown = false;
  let startX = 0;
  let startY = 0;

  function showCursor() {
    cursor.classList.add("visible");

    document.body.classList.add("camera-cursor-active");
  }

  function hideCursor() {
    cursor.classList.remove("visible", "focusing", "pressed", "dragging");

    document.body.classList.remove("camera-cursor-active");
  }

  // 마우스 위치 추적

  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse") return;

      cursor.style.left = event.clientX + "px";

      cursor.style.top = event.clientY + "px";

      const target = event.target;

      if (target.closest(".info-print, a, .exit")) {
        hideCursor();

        return;
      }

      showCursor();

      const videoCard = target.closest(".print[data-key]");

      cursor.classList.toggle("focusing", Boolean(videoCard));

      if (pointerDown) {
        const distance = Math.hypot(event.clientX - startX, event.clientY - startY);

        if (distance > 5) {
          cursor.classList.remove("pressed");

          cursor.classList.add("dragging");
        }
      }
    },
    { passive: true },
  );

  // 클릭 시 초점 수축

  window.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;

    pointerDown = true;

    startX = event.clientX;
    startY = event.clientY;

    cursor.classList.add("pressed");
  });

  // 클릭 또는 드래그 종료

  function releaseCursor() {
    pointerDown = false;

    cursor.classList.remove("pressed", "dragging");
  }

  window.addEventListener("pointerup", releaseCursor);

  window.addEventListener("pointercancel", releaseCursor);

  document.documentElement.addEventListener(
    "mouseleave",

    () => {
      releaseCursor();

      hideCursor();
    },
  );

  window.addEventListener("blur", () => {
    releaseCursor();

    hideCursor();
  });
})();

// =====================================
// AUTOMATIC MEMORY SCROLL
// 소수점 좌표 기반 이동 속도 동기화
// =====================================

(() => {
  const autoRows = [
    // 1열: 오른쪽으로 이동

    {
      state: rowStates.find((state) => state.row === strips[0]),

      direction: -1,
    },

    // 3열: 왼쪽으로 이동

    {
      state: rowStates.find((state) => state.row === strips[2]),

      direction: 1,
    },
  ].filter((item) => item.state);

  // 공통 시간 계산

  let previousTime = 0;

  // 마우스 호버 시 정지

  autoRows.forEach((item) => {
    const state = item.state;

    const row = state.row;

    row.addEventListener("mouseenter", () => {
      if (!state.dragging) {
        state.stop();
      }
    });

    row.addEventListener("mouseleave", () => {
      if (!state.dragging) {
        state.stop();
      }
    });
  });

  // =====================================
  // 공통 자동 스크롤 실행
  // =====================================

  function autoScroll(now) {
    const dt = previousTime ? Math.min(now - previousTime, 50) / 1000 : 0;

    previousTime = now;

    const canScroll = !introPlaying && !viewerOpen && !transitioning && !document.hidden && !reducedMotion.matches;

    if (canScroll) {
      // 두 열에 적용할 공통 이동량
      // 정수로 반올림하지 않음

      const movement = AUTO_SCROLL_SPEED * dt;

      autoRows.forEach((item) => {
        const state = item.state;

        const row = state.row;

        // 마우스 호버 및 드래그 중 정지

        if (row.matches(":hover") || state.dragging) return;

        // 관성 이동과 자동 스크롤 충돌 방지

        if (state.coasting) {
          state.stop();
        }

        // 정확한 소수점 좌표에
        // 동일한 이동량을 반대 방향으로 적용

        state.move(movement * item.direction);
      });
    }

    requestAnimationFrame(autoScroll);
  }

  requestAnimationFrame(autoScroll);
})();

// =====================================
// 초기 실행
// =====================================

rowStates.forEach((state) => {
  state.measure(true);
});

requestAnimationFrame(() => {
  playIntro();
});
