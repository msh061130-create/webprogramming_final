// sript파일 연결 확인
console.log("document ready");

$(document).ready(function () {
  "use strict";
  const poster = $(".poster");
  const firstScene = $(".scene").first();
  const startup = $(".lcd-startup");

  // 장면 이름, 짧은 설명, 메인 문장, 보조 문장
  const sceneData = [
    ["camera", "가을의 카메라", "나만의 시선", "온전히 나의 시선으로.", "내가 바라보고 싶은 세상을 담았다."],
    [
      "bridge",
      "다리 위 투샷",
      "함께 걷는 시간",
      "웃음에도 이유가 필요 없던 날.",
      "아무것도 하지 않아도 좋은 순간이있다.",
    ],
    ["water", "공릉천 투샷", "너와 나란히", "흐르는 대로, 마음이 닿는 대로.", "너와 함께라면 천천히 흘러가도 좋았다."],
    ["mountain", "인왕산 투샷", "바라본 세상", "비로소 마주한 나의 세상.", "세상은 내가 알던 것보다 넓었다."],
  ];

  // 같은 영상 프레임을 재사용하고 장면마다 내용만 변경
  for (let i = 0; i < sceneData.length; i++) {
    const [id, name, caption, main, sub] = sceneData[i];
    const scene = firstScene.clone();
    const number = String(i + 2).padStart(2, "0");
    scene
      .attr({
        "data-id": id,
        "data-name": name,
        "data-caption": caption,
        "data-number": number,
        "data-slot": i + 1,
        "aria-label": name,
      })
      .removeAttr("aria-current")
      .prop("tabIndex", 0);
    scene
      .find("video")
      .removeAttr("src")
      .attr({
        preload: "none",
        "data-src": `assets/videos/${name}.mp4`,
      });
    scene.find(".copy-main").text(main);
    scene.find(".copy-sub").text(sub);
    scene.find(".hud-count").text(number + "/05");
    scene.find(".frame-no").text(number);
    startup.before(scene);
  }
  const scenes = $(".scene");
  const toggle = $(".motion-toggle");
  const status = $("#scene-status");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const field = $(".scene-field");
  const powerButton = $(".power-button");
  const info = $(".title-block,.event,.strip-label,.film-caption");
  // 한 번만 재생하는 전원 효과음
  const powerOnSfx = new Audio(new URL("assets/audio/power-on.mp3", document.baseURI).href);
  powerOnSfx.preload = "auto";
  powerOnSfx.loop = false;
  powerOnSfx.volume = 0.75;
  function playPowerOnSfx() {
    // Welcome 글자가 나타날 때 효과음 재생
    try {
      powerOnSfx.currentTime = 0;
    } catch (_) {}
    powerOnSfx.play().catch(function (err) {
      console.warn("전원 효과음 재생 실패:", err);
    });
  }
  // 장면과 관계없이 이어지는 배경음악
  const bgm = new Audio(new URL("assets/audio/bgm.mp3", document.baseURI).href);
  bgm.preload = "metadata";
  bgm.loop = true;
  bgm.volume = 0;
  let musicEnabled = true,
    musicStarted = false,
    musicFade = 0;
  let musicCueReached = false;
  const REVEAL_MS = 1200;
  const WELCOME_SOUND_MS = 600; // Welcome 글자의 CSS 등장 지연 시간과 동일
  const INFO_START_MS = 2400;
  const FILM_START_MS = 6500;
  const audioButton = $(".bgm-toggle");

  function syncMusicButton() {
    const label = musicEnabled ? "배경음악 끄기" : "배경음악 켜기";
    audioButton.attr({ "aria-label": label, "aria-pressed": String(musicEnabled), title: label });
    audioButton.toggleClass("is-muted", !musicEnabled);
  }
  syncMusicButton();
  function fadeMusic(target, duration) {
    cancelAnimationFrame(musicFade);
    if (duration <= 0) {
      bgm.volume = target;
      return;
    }
    const from = bgm.volume,
      start = performance.now();
    function step(now) {
      const t = Math.min(1, (now - start) / duration);
      bgm.volume = from + (target - from) * (t * t * (3 - 2 * t));
      if (t < 1) musicFade = requestAnimationFrame(step);
    }
    musicFade = requestAnimationFrame(step);
  }
  function playMusic() {
    // 브라우저 자동 재생 제한에 맞춰 클릭 이벤트에서 실행
    return bgm.play().catch(function (err) {
      if (err.name === "AbortError") return;
      musicEnabled = false;
      bgm.muted = true;
      syncMusicButton();
      console.warn("배경음악 재생 실패:", err);
    });
  }
  function startMusic() {
    if (musicStarted) return;
    musicStarted = true;
    // 전원 버튼을 누를 때 무음으로 재생 준비
    bgm.volume = 0;
    playMusic();
  }
  function revealMusic() {
    if (musicCueReached) return;
    musicCueReached = true;
    // 영상 등장 시 배경음악을 처음부터 재생
    cancelAnimationFrame(musicFade);
    bgm.volume = 0;
    if (musicStarted) {
      try {
        bgm.currentTime = 0;
      } catch (_) {}
      if (musicEnabled && !document.hidden) playMusic();
    }
    fadeMusic(0.36, reduced.matches ? 0 : REVEAL_MS);
  }
  audioButton.on("click", function () {
    musicEnabled = !musicEnabled;
    bgm.muted = !musicEnabled;
    if (musicEnabled) {
      if (!musicStarted) startMusic();
      else playMusic();
      if (musicCueReached) fadeMusic(0.36, 500);
    }
    syncMusicButton();
  });
  $(bgm).on("error", function () {
    musicEnabled = false;
    bgm.muted = true;
    syncMusicButton();
    console.warn("배경음악 파일을 확인하세요: assets/audio/bgm.mp3");
  });

  let booting = true;
  info.prop("inert", booting);
  let busy = false,
    paused = reduced.matches,
    started = false;
  field.prop("inert", true);
  function current() {
    return scenes.filter('[data-slot="0"]')[0];
  }
  function video(s) {
    return $(s).find("video")[0];
  }
  // 메인 영상만 재생하고 나머지는 정지 썸네일로 표시
  function play(v) {
    if (!booting && !paused && !document.hidden && v === video(current()) && $(v).attr("src"))
      v.play().catch(function () {});
  }
  function load(s) {
    const v = video(s);
    if (!$(v).attr("src") && $(v).attr("data-src")) {
      v.preload = "auto";
      v.src = $(v).attr("data-src");
      v.load();
    }
    if (s !== current()) v.pause();
    return v;
  }
  function rewind(v) {
    // 아직 로드되지 않은 영상은 기본적으로 0초부터 시작
    try {
      v.currentTime = 0;
    } catch (_) {}
  }
  function freeze(s, reset = false) {
    const v = video(s);
    v.pause();
    if (reset) rewind(v);
  }
  function syncVideos() {
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      if (paused || document.hidden || scene !== current()) freeze(scene);
      else play(video(scene));
    }
  }
  function startOthers() {
    if (started) return;
    started = true;
    const thumbnails = scenes.not(current());
    for (let i = 0; i < thumbnails.length; i++) {
      setTimeout(function () {
        load(thumbnails[i]);
      }, i * 300);
    }
  }
  const first = video(current());
  if (first.readyState >= 2) startOthers();
  else {
    $(first).one("loadeddata", startOthers);
    $(first).one("error", startOthers);
    setTimeout(startOthers, 2500);
  }
  function update() {
    const main = current();
    $("#scene-number").text($(main).attr("data-number"));
    $("#scene-caption").text($(main).attr("data-caption"));
    $("#scene-name").text($(main).attr("data-name"));
    for (let i = 0; i < scenes.length; i++) {
      const scene = $(scenes[i]);
      const isMain = scenes[i] === main;
      scene.prop("tabIndex", isMain ? -1 : 0);
      scene.attr("aria-label", scene.attr("data-name") + (isMain ? " — 현재 메인 영상" : " — 크게 보기"));
      if (isMain) scene.attr("aria-current", "true");
      else scene.removeAttr("aria-current");
    }
  }

  // 썸네일과 메인 영상의 위치 교환
  function swap(next) {
    if (booting || busy || next === current()) return;
    const old = current(),
      slot = $(next).attr("data-slot");
    const incomingVideo = load(next);
    freeze(old); // 장면 전환 중 기존 영상의 프레임 유지
    rewind(incomingVideo);
    busy = true;
    poster.addClass("is-swapping");
    $(next).addClass("incoming");
    $(old).addClass("outgoing");
    $(old).attr("data-slot", slot);
    $(next).attr("data-slot", "0");
    paused = false;
    updateToggle();
    update();
    play(incomingVideo); // 선택한 영상을 처음부터 재생
    status.text(
      $(next).attr("data-name") +
        " 장면으로 전환되었습니다. " +
        $(next).find(".copy-main").prop("innerText") +
        " " +
        $(next).find(".copy-sub").prop("innerText"),
    );
    setTimeout(
      function () {
        freeze(old, true);
        poster.removeClass("is-swapping");
        $(next).removeClass("incoming");
        $(old).removeClass("outgoing");
        busy = false;
        if (document.activeElement === next) old.focus({ preventScroll: true });
      },
      reduced.matches ? 0 : 760,
    );
  }
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    $(scene).on("click", function () {
      swap(scene);
    });
    $(video(scene)).on("error", function () {
      console.warn("영상 파일 재생 오류", video(scene).currentSrc);
      if (scene === current()) status.text("메인 영상을 불러오지 못했습니다.");
    });
  }
  function updateToggle() {
    toggle.text(paused ? "재생" : "일시정지");
    toggle.attr("aria-label", paused ? "영상 재생" : "영상 일시정지");
  }
  toggle.on("click", function () {
    paused = !paused;
    syncVideos();
    updateToggle();
  });
  // 다른 탭으로 이동하면 영상과 음악을 정지
  $(document).on("visibilitychange", function () {
    if (document.hidden) bgm.pause();
    else if (musicStarted && musicEnabled) playMusic();
    syncVideos();
  });
  first.pause();
  update();
  updateToggle();

  // 영상과 배경음악 등장
  function finishBoot() {
    if (!booting) return;
    booting = false;
    field.prop("inert", false);
    poster.attr("data-power", "on");
    info.prop("inert", false);
    powerButton.prop("disabled", true);
    status.text("카메라가 켜졌습니다. 아래 영상으로 장면을 선택할 수 있습니다.");
    if (document.activeElement === powerButton[0] || document.activeElement === document.body) {
      const firstChoice = scenes.not(current())[0];
      if (firstChoice) firstChoice.focus({ preventScroll: true });
    }
    // 메인 영상만 재생하고 썸네일은 정지 상태 유지
    syncVideos();
    startOthers();
    startup.addClass("is-reveal");
    // 첫 영상이 등장할 때 배경음악 페이드인
    revealMusic();
    setTimeout(
      function () {
        startup.prop("hidden", true);
        poster.addClass("intro-complete");
      },
      reduced.matches ? 0 : REVEAL_MS,
    );
  }
  function waitForFirstFrame() {
    // 첫 프레임이 준비될 때까지 흰 화면 유지
    function fail() {
      if (!booting) return;
      status.text("메인 영상을 불러오지 못했습니다.");
      startup.find("span").text("영상을 불러오지 못했습니다.");
    }
    if (first.error) {
      fail();
      return;
    }
    if (first.readyState >= 2) {
      finishBoot();
      return;
    }
    $(first).one("loadeddata", finishBoot);
    $(first).one("error", fail);
  }

  // 전원 버튼 클릭 후 시작 화면 순서 제어
  function requestPower() {
    if (powerButton.prop("disabled") || !booting) return;
    startMusic();
    poster.attr("data-power", "booting");
    powerButton.prop("disabled", true);
    const short = reduced.matches;
    // 전원을 켜기 전에는 검은 LCD 화면 유지
    setTimeout(function () {
      startup.addClass("is-welcome");
      status.text("카메라를 시작합니다.");
    }, 0);
    // LCD 점등 후 Welcome 글자 페이드인
    // 전원 효과음은 영상 및 배경음악과 별도로 재생
    if (short) playPowerOnSfx();
    else setTimeout(playPowerOnSfx, WELCOME_SOUND_MS);
    // 흰색 Welcome 화면에서 정보 영역 전체 페이드인
    setTimeout(
      function () {
        poster.addClass("info-visible");
      },
      short ? 0 : INFO_START_MS,
    );
    // 흰 화면에서 영상으로 바로 전환하며 음악도 함께 페이드인
    setTimeout(waitForFirstFrame, short ? 0 : FILM_START_MS);
  }
  powerButton.on("click", requestPower);

  // 실제 영상의 재생 상태와 시간을 LCD에 표시
  function fmt(t) {
    t = Math.max(0, Math.floor(Number.isFinite(t) ? t : 0));
    return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
  }
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const v = video(scene);
    const hud = $(scene).find(".camera-hud");
    function updateHud() {
      hud.find(".hud-time").text(fmt(v.currentTime));
      hud.toggleClass("is-paused", v.paused || v.ended);
    }
    $(v).on("timeupdate loadedmetadata play playing pause ended seeked emptied", updateHud);
    updateHud();
  }
});
