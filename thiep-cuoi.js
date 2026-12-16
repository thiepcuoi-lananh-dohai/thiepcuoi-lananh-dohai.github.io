"use strict";

const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

const music = document.querySelector("#wedding-music");
const musicButton = document.querySelector(".music-toggle");
const musicMessage = document.querySelector(".music-message");
const openInvitation = document.querySelector(".open-invite");
let musicChosen = false;
let waitingForGesture = false;
let messageTimeout;

function updateMusicButton() {
  musicButton.setAttribute("aria-pressed", String(!music.paused));
  musicButton.title = music.paused ? "Bật nhạc nền" : "Tạm dừng nhạc nền";
}

async function playMusic() {
  waitingForGesture = false;
  musicMessage.hidden = true;
  try {
    if (music.error) music.load();
    await music.play();
  } catch (error) {
    if (error.name === "AbortError") return;
    updateMusicButton();
    waitingForGesture = error.name === "NotAllowedError";
    musicMessage.textContent = waitingForGesture
      ? "Chạm vào thiệp để bật nhạc nền."
      : "Chưa phát được nhạc. Chạm vào nốt nhạc để thử lại.";
    musicMessage.hidden = false;
    window.clearTimeout(messageTimeout);
    messageTimeout = window.setTimeout(() => { musicMessage.hidden = true; }, 4500);
  }
}

music.volume = 0.55;
musicButton.hidden = false;
music.addEventListener("playing", updateMusicButton);
music.addEventListener("pause", updateMusicButton);
// Khi mở thẳng trang chi tiết, trình duyệt có thể yêu cầu một lần chạm.
document.addEventListener("click", (event) => {
  if (waitingForGesture && event.isTrusted && !event.target.closest(".music-toggle, .open-invite")) {
    playMusic();
  }
});
musicButton.addEventListener("click", () => {
  musicChosen = true;
  openInvitation?.removeAttribute("aria-label");
  if (music.paused) playMusic();
  else music.pause();
});

function onSwipe(area, move) {
  let start;
  area.addEventListener("touchstart", (event) => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  area.addEventListener("touchend", (event) => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
  }, { passive: true });
  area.addEventListener("touchcancel", () => { start = null; }, { passive: true });
}

if (openInvitation) {
  initCover();
} else {
  startDetailMusic();
  initDetails();
}

// Giữ nguyên phần tử audio đã được kích hoạt bằng thao tác mở thiệp.
async function loadDetails(url) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    if (!page.querySelector("#loi-moi") || !page.querySelector(".site-header")) return null;
    return page;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

function showDetails(page, url) {
  const coverPath = location.pathname;
  history.pushState(null, "", url);
  window.addEventListener("popstate", () => {
    if (location.pathname === coverPath) location.reload();
  });
  document.title = page.title;
  document.body.classList.remove("cover-page");
  document.querySelector("#thiep-moi").remove();
  const content = document.importNode(page.body, true);
  content.querySelector("audio").remove();
  content.querySelector(".music-toggle").replaceWith(musicButton);
  content.querySelector(".music-message").replaceWith(musicMessage);
  document.body.append(...content.children);
  window.scrollTo({ top: 0, behavior: "instant" });
  initDetails();
  const heading = document.querySelector("#loi-moi h1");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function initCoverSlides(heroPhoto) {
  const controls = document.querySelector(".cover-controls");
  const images = [...heroPhoto.querySelectorAll("img")];
  const number = document.querySelector("#cover-number");
  const playback = controls.querySelector(".cover-playback");
  let index = 0;
  let timer;
  let transition;
  let paused = false;
  let opening = false;

  // The polygon cuts the incoming image into five bands without duplicating it.
  function bands(positions, step) {
    const edge = step > 0 ? 100 : 0;
    const points = positions.flatMap((position, row) => {
      const x = step > 0 ? 100 - position : position;
      return [`${x}% ${row * 20}%`, `${x}% ${(row + 1) * 20}%`];
    });
    return `polygon(${edge}% 0%, ${points.join(", ")}, ${edge}% 100%)`;
  }

  function clearTimer() {
    window.clearTimeout(timer);
  }

  function schedule() {
    clearTimer();
    if (!paused && !opening && !document.hidden && !motionPreference.matches && heroPhoto.isConnected) {
      timer = window.setTimeout(() => move(1, false), 4600);
    }
  }

  function move(step, announce = true) {
    if (opening) return;
    transition?.cancel();
    const previous = images[index];
    index = (index + step + images.length) % images.length;
    const next = images[index];
    images.forEach((image) => image.classList.remove("leaving"));
    previous.classList.remove("current");
    previous.setAttribute("aria-hidden", "true");
    next.classList.add("current");
    next.removeAttribute("aria-hidden");
    number.setAttribute("aria-live", announce ? "polite" : "off");
    number.textContent = String(index + 1).padStart(2, "0");

    if (!motionPreference.matches) {
      previous.classList.add("leaving");
      transition = next.animate([
        { clipPath: bands([0, 0, 0, 0, 0], step) },
        { clipPath: bands([62, 44, 30, 18, 8], step), offset: 0.45 },
        { clipPath: bands([100, 100, 100, 100, 100], step) }
      ], { duration: 820, easing: "cubic-bezier(.24,.57,.28,1)" });
      transition.onfinish = () => previous.classList.remove("leaving");
    }
    schedule();
  }

  function updatePlayback() {
    playback.hidden = motionPreference.matches;
    playback.classList.toggle("is-paused", paused);
    const label = paused ? "Tiếp tục trình chiếu" : "Tạm dừng trình chiếu";
    playback.setAttribute("aria-label", label);
    playback.title = label;
    if (motionPreference.matches) {
      transition?.cancel();
      images.forEach((image) => image.classList.remove("leaving"));
    }
    schedule();
  }

  controls.hidden = false;
  controls.querySelector(".prev").addEventListener("click", () => move(-1));
  controls.querySelector(".next").addEventListener("click", () => move(1));
  playback.addEventListener("click", () => {
    paused = !paused;
    updatePlayback();
  });
  onSwipe(heroPhoto, move);
  document.addEventListener("visibilitychange", schedule);
  motionPreference.addEventListener("change", updatePlayback);
  window.addEventListener("pagehide", clearTimer);
  window.addEventListener("pageshow", () => {
    opening = false;
    schedule();
  });
  updatePlayback();

  return () => {
    opening = true;
    clearTimer();
  };
}

function initCover() {
  const heroPhoto = document.querySelector(".hero-photo");
  const sunbeams = document.createElement("div");
  sunbeams.className = "sunbeams";
  sunbeams.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 22; i++) {
    const fleck = document.createElement("i");
    fleck.style.left = `${Math.random() * 100}%`;
    fleck.style.top = `${Math.random() * 95}%`;
    fleck.style.width = `${2 + Math.random() * 4}px`;
    fleck.style.animationDelay = `-${Math.random() * 10}s`;
    fleck.style.animationDuration = `${7 + Math.random() * 6}s`;
    sunbeams.append(fleck);
  }
  heroPhoto.append(sunbeams);

  const stopSlides = initCoverSlides(heroPhoto);
  let opening = false;
  window.addEventListener("pageshow", () => { opening = false; });

  openInvitation.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (opening) return;
    opening = true;
    stopSlides();

    const destination = new URL(openInvitation.href);
    const online = destination.protocol === "http:" || destination.protocol === "https:";
    if (online && !musicChosen) playMusic();
    const details = online ? loadDetails(destination) : null;

    async function navigate() {
      const page = await details;
      if (page) {
        showDetails(page, destination);
        return;
      }
      if (musicChosen && music.paused) {
        destination.searchParams.set("nhac", "tat");
      } else if (music.currentTime > 0) {
        destination.searchParams.set("giay", music.currentTime.toFixed(2));
      }
      window.location.assign(destination.href);
    }

    if (motionPreference.matches) {
      navigate();
      return;
    }
    window.setTimeout(navigate, 400);
    const button = event.currentTarget.getBoundingClientRect();
    const colors = ["#e5cfa7", "#f3e3c8", "#b3b491", "#c7937e"];
    const burst = document.createDocumentFragment();

    for (let index = 0; index < 18; index += 1) {
      const petal = document.createElement("span");
      petal.className = "wedding-petal";
      petal.setAttribute("aria-hidden", "true");
      petal.style.setProperty("--petal-left", `${button.left + button.width / 2}px`);
      petal.style.setProperty("--petal-top", `${button.top + button.height / 2}px`);
      petal.style.setProperty("--petal-x", `${(index - 8.5) * 13}px`);
      petal.style.setProperty("--petal-rise", `${-21 - (index % 5) * 12}px`);
      petal.style.setProperty("--petal-size", `${5 + index % 4}px`);
      petal.style.setProperty("--petal-color", colors[index % colors.length]);
      petal.style.setProperty("--petal-time", `${650 + (index % 5) * 75}ms`);
      petal.addEventListener("animationend", () => petal.remove(), { once: true });
      petal.addEventListener("animationcancel", () => petal.remove(), { once: true });
      burst.append(petal);
    }

    document.body.append(burst);
  });
}

function startDetailMusic() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("nhac") !== "tat") {
    const position = Number(params.get("giay"));
    if (Number.isFinite(position) && position > 0) {
      music.addEventListener("loadedmetadata", () => {
        music.currentTime = position % music.duration;
      }, { once: true });
    }
    playMusic();
  }
}

function initGiftDialog() {
  const gift = document.querySelector("#qua-cuoi");
  const box = gift?.querySelector(".gift-box");
  const trigger = box?.querySelector(".gift-toggle");
  const cards = box?.querySelector(".gift-cards");
  const empty = box?.querySelector(".gift-empty");
  const popup = document.createElement("dialog");
  if (!trigger || !cards || !empty || typeof popup.showModal !== "function") return;

  popup.className = "gift-dialog";
  popup.id = "gift-dialog";
  popup.setAttribute("aria-labelledby", "gift-dialog-title");
  popup.innerHTML = `
    <div class="gift-dialog-header">
      <h2 id="gift-dialog-title">Quà mừng cưới</h2>
      <button class="gift-dialog-close" type="button" aria-label="Đóng hộp quà" autofocus>×</button>
    </div>
    <div class="gift-dialog-content"></div>`;
  popup.querySelector(".gift-dialog-content").append(cards, empty);
  gift.append(popup);
  box.open = false;
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-controls", popup.id);

  trigger.addEventListener("click", (event) => {
    event.preventDefault();
    if (box.open) return;
    box.open = true;
    const show = () => { popup.showModal(); };
    if (motionPreference.matches) show();
    else window.setTimeout(show, 200);
  });
  popup.querySelector(".gift-dialog-close").addEventListener("click", () => popup.close());
  popup.addEventListener("click", (event) => {
    if (event.target !== popup) return;
    const { left, right, top, bottom } = popup.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) popup.close();
  });
  popup.addEventListener("close", () => {
    box.open = false;
    trigger.focus({ preventScroll: true });
  });
}

function initDetails() {
  initGiftDialog();
  const countdown = document.querySelector(".countdown");
  const weddingStart = Date.parse(document.querySelector("#wedding-start").dateTime);
  if (Number.isFinite(weddingStart)) {
    const timer = countdown.querySelector(".countdown-grid");
    const fields = [...timer.querySelectorAll("[data-unit]")];
    const finished = countdown.querySelector(".countdown-finished");
    countdown.hidden = false;

    function updateCountdown() {
      const seconds = Math.max(0, Math.ceil((weddingStart - Date.now()) / 1000));
      if (seconds === 0) {
        timer.hidden = true;
        finished.textContent = "Đã đến giờ tiệc cưới. Hẹn gặp bạn!";
        finished.hidden = false;
        return false;
      }

      const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24,
        Math.floor(seconds / 60) % 60, seconds % 60];
      fields.forEach((field, index) => {
        const value = String(values[index]).padStart(2, "0");
        if (field.textContent === value) return;
        field.textContent = value;
        if (countdown.classList.contains("shown") && !motionPreference.matches) {
          field.animate([
            { opacity: .55, transform: "translateY(-0.1em)" },
            { opacity: 1, transform: "translateY(0)" }
          ], { duration: 320, easing: "ease-out" });
        }
      });
      return true;
    }

    if (updateCountdown()) {
      const ticker = window.setInterval(() => {
        if (!updateCountdown()) window.clearInterval(ticker);
      }, 1000);
    }
  }

  const revealItems = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && !motionPreference.matches) {
    const reveal = (element) => {
      element.classList.add("shown");
      element.classList.remove("pending");
      observer.unobserve(element);
    };
    const observer = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach((entry) => reveal(entry.target));
    }, { rootMargin: "0px 0px -10px" });

    revealItems.forEach((element) => {
      element.classList.add("pending");
      observer.observe(element);
    });

    document.addEventListener("focusin", (event) => {
      const element = event.target.closest("[data-reveal].pending");
      if (element) reveal(element);
    });
  }

  const header = document.querySelector(".site-header");
  const menuButton = header.querySelector(".menu-toggle");
  menuButton.hidden = false;

  function setMenu(open) {
    header.classList.toggle("menu-open", open);
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", open ? "Đóng trình đơn" : "Mở trình đơn");
  }

  menuButton.addEventListener("click", () => {
    const opening = !header.classList.contains("menu-open");
    setMenu(opening);
    if (opening) header.querySelector("nav a").focus({ preventScroll: true });
  });
  document.addEventListener("click", (event) => {
    if (header.classList.contains("menu-open") && !menuButton.contains(event.target)) setMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && header.classList.contains("menu-open")) {
      setMenu(false);
      menuButton.focus();
    }
  });
  document.addEventListener("focusin", (event) => {
    if (header.classList.contains("menu-open") && !header.contains(event.target)) setMenu(false);
  });

  const progressBar = document.querySelector(".reading-progress");
  let scrollFrame = 0;

  function updateScrollEffects() {
    scrollFrame = 0;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const scrollTop = Math.max(0, window.scrollY);
    const progress = scrollable > 0 ? Math.min(1, scrollTop / scrollable) : 0;
    progressBar.style.transform = `scaleX(${progress})`;
  }

  function scheduleScrollUpdate() {
    if (!scrollFrame) scrollFrame = window.requestAnimationFrame(updateScrollEffects);
  }

  window.addEventListener("scroll", scheduleScrollUpdate, { passive: true });
  window.addEventListener("resize", scheduleScrollUpdate);
  window.addEventListener("load", scheduleScrollUpdate, { once: true });
  updateScrollEffects();

  const lightbox = document.querySelector(".lightbox");
  const albumCards = [...document.querySelectorAll(".album-card")];

  albumCards.forEach((card) => {
    const frame = card.querySelector(".photo-frame");

    function resetTilt() {
      frame.style.removeProperty("--photo-tilt-x");
      frame.style.removeProperty("--photo-tilt-y");
    }

    card.addEventListener("pointermove", (event) => {
      if (motionPreference.matches || event.pointerType !== "mouse" || !event.isPrimary) return;
      const { left, top, width, height } = card.getBoundingClientRect();
      const x = Math.max(-0.5, Math.min(0.5, (event.clientX - left) / width - 0.5));
      const y = Math.max(-0.5, Math.min(0.5, (event.clientY - top) / height - 0.5));
      frame.style.setProperty("--photo-tilt-x", `${-y * 6}deg`);
      frame.style.setProperty("--photo-tilt-y", `${x * 6}deg`);
    }, { passive: true });

    card.addEventListener("pointerleave", resetTilt);
    card.addEventListener("pointercancel", resetTilt);
  });

  if (typeof lightbox.showModal === "function") {
    const photo = lightbox.querySelector("img");
    const figure = lightbox.querySelector("figure");
    const caption = lightbox.querySelector("figcaption");
    const closeButton = lightbox.querySelector(".lightbox-close");
    let active = 0;

    function showPhoto(index, opening = false) {
      const direction = opening ? 0 : Math.sign(index - active);
      active = (index + albumCards.length) % albumCards.length;
      const card = albumCards[active];
      photo.src = card.href;
      photo.alt = card.querySelector("img").alt;
      caption.textContent = `${card.querySelector(".photo-caption").textContent} · ${active + 1} / ${albumCards.length}`;
      photo.style.setProperty("--slide-offset", `${direction * 22}px`);
      photo.classList.remove("photo-enter");
      void photo.offsetWidth;
      photo.classList.add("photo-enter");
    }

    albumCards.forEach((card, index) => {
      card.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        card.focus({ preventScroll: true });
        showPhoto(index, true);
        lightbox.showModal();
        closeButton.focus();
      });
    });

    closeButton.addEventListener("click", () => lightbox.close());
    lightbox.querySelector(".lightbox-prev").addEventListener("click", () => showPhoto(active - 1));
    lightbox.querySelector(".lightbox-next").addEventListener("click", () => showPhoto(active + 1));
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) lightbox.close();
    });
    lightbox.addEventListener("keydown", (event) => {
      const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      showPhoto(active + direction);
    });
    onSwipe(figure, (step) => showPhoto(active + step));
  }
}
