/* Progressive enhancements for the bilingual homepage. */
(function () {
  "use strict";

  function onFrame(callback) {
    let pending = false;
    return function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        callback();
      });
    };
  }

  // Both disclosures use native links and share one source of open/closed state.
  function disclosure(button) {
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    function setOpen(open) {
      if (panel.hidden === !open) return;
      panel.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
    }
    function dismissOutside(event) {
      if (!button.contains(event.target) && !panel.contains(event.target))
        setOpen(false);
    }
    function move(event) {
      const key = event.key;
      if (key !== "ArrowUp" && key !== "ArrowDown" &&
          !(panel.contains(event.target) && (key === "Home" || key === "End")))
        return;
      const items = Array.from(panel.querySelectorAll("a[href]"));
      if (!items.length) return;
      event.preventDefault();
      setOpen(true);
      const current = items.indexOf(document.activeElement);
      const last = items.length - 1;
      let next = key === "Home" || key === "ArrowDown" ? 0 : last;
      if (current !== -1 && key === "ArrowUp") next = current === 0 ? last : current - 1;
      if (current !== -1 && key === "ArrowDown") next = current === last ? 0 : current + 1;
      items[next].focus();
    }
    button.addEventListener("click", (event) => {
      setOpen(panel.hidden);
      // Keyboard activation should not depend on whether Tab visits links
      // in the operating system's current keyboard navigation settings.
      if (!panel.hidden && event.detail === 0) {
        const first = panel.querySelector("a[href]");
        if (first) first.focus();
      }
    });
    button.addEventListener("keydown", move);
    panel.addEventListener("keydown", move);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("a")) setOpen(false);
    });
    document.addEventListener("click", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || panel.hidden) return;
      event.preventDefault();
      setOpen(false);
      button.focus();
    });
    return { button, panel, setOpen };
  }

  function initNavigation() {
    const nav = document.getElementById("site-nav");
    if (!nav) return;
    const header = nav.closest(".masthead");
    const visible = nav.querySelector(".visible-links");
    const language = disclosure(nav.querySelector(".lang-menu__trigger"));
    const overflow = disclosure(nav.querySelector(".greedy-nav__toggle"));
    const items = Array.from(visible.children);

    function fitLinks() {
      const focused = document.activeElement;
      const wasInMenu = overflow.panel.contains(focused);
      // Re-measure the complete list. Cached breakpoints become invalid when
      // the font, translated labels or responsive spacing change.
      if (overflow.panel.childElementCount)
        visible.append(...overflow.panel.children);
      const gap = parseFloat(getComputedStyle(nav).columnGap) || 0;
      const edge = nav.getBoundingClientRect().right -
        language.button.getBoundingClientRect().width - gap;
      const ends = items.map((item) => item.getBoundingClientRect().right);
      const needsMenu = ends[ends.length - 1] > edge;
      overflow.button.hidden = !needsMenu;
      if (needsMenu) {
        const limit = edge - gap - overflow.button.getBoundingClientRect().width;
        overflow.panel.append(...items.filter((_, i) => ends[i] > limit));
      } else {
        overflow.setOpen(false);
      }
      if (overflow.panel.hidden && overflow.panel.contains(focused))
        overflow.button.focus({ preventScroll: true });
      else if (focused === overflow.button && !needsMenu)
        language.button.focus({ preventScroll: true });
      else if (wasInMenu)
        focused.focus({ preventScroll: true });

      document.documentElement.style.setProperty(
        "--masthead-height", Math.ceil(header.getBoundingClientRect().height) + "px",
      );
    }

    const onResize = onFrame(fitLinks);
    window.addEventListener("resize", onResize);
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(onResize);
      observer.observe(nav);
      observer.observe(language.button);
    }
    if (document.fonts) document.fonts.ready.then(onResize);
    fitLinks();
  }

  function initSectionTracking() {
    const sections = Array.from(document.querySelectorAll(".page__content > .anchor[id]"));
    if (!sections.length) return;
    const header = document.querySelector(".masthead");
    const links = document.querySelectorAll(".masthead__menu-item a[href^='#']");
    const languages = document.querySelectorAll("a.lang-menu__option");
    const cards = document.querySelectorAll(".paper-box[id]");
    let requested = location.hash.slice(1);
    let active = "";
    let destination = "";

    function update() {
      const top = header.getBoundingClientRect().bottom;
      const threshold = top + 48;
      let current = sections[0].id;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= threshold)
          current = section.id;
      }
      // Several short sections can share the same final scroll position.
      // Prefer a deliberately chosen target until the reader scrolls again.
      if (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 4) {
        const target = sections.find((section) => section.id === requested);
        current = target && target.getBoundingClientRect().top >= top - 2
          ? target.id : sections[sections.length - 1].id;
      }
      if (active !== current) {
        links.forEach((link) => {
          if (link.hash === "#" + current) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
        active = current;
      }

      // Carry only public, shared anchors to the other language. Scroll tracking
      // should never add entries to browser history or copy a stale URL hash.
      let id = current;
      if (current === "publications" || current === "projects") {
        for (const card of cards) {
          const rect = card.getBoundingClientRect();
          if (rect.top > threshold) break;
          if (rect.bottom > threshold) id = card.id;
        }
      } else if (current === "about-me" && scrollY === 0) {
        id = requested === "about-me" ? requested : "";
      }
      if (id !== destination) {
        languages.forEach((link) => {
          link.setAttribute("href", link.pathname + (id ? "#" + id : ""));
        });
        destination = id;
      }
    }

    const schedule = onFrame(update);
    function readHash() {
      requested = location.hash.slice(1);
      schedule();
    }
    function resumeTracking() {
      if (!requested) return;
      requested = "";
      schedule();
    }
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("pageshow", readHash);
    window.addEventListener("hashchange", readHash);
    window.addEventListener("wheel", resumeTracking, { passive: true });
    window.addEventListener("touchmove", resumeTracking, { passive: true });
    window.addEventListener("keydown", (event) => {
      if (!event.target.closest("nav, dialog, input, textarea") &&
          ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key))
        resumeTracking();
    });
    // Re-selecting the same hash doesn't fire hashchange.
    links.forEach((link) => link.addEventListener("click", (event) => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        requested = link.hash.slice(1);
        schedule();
      }
    }));
    document.querySelector(".lang-menu__trigger").addEventListener("click", update);
    update();
  }

  function initLightbox() {
    const links = document.querySelectorAll(".paper-image-link");
    if (!links.length) return;
    const dialog = document.createElement("dialog");
    // Keep native full-size links in browsers without dialog support.
    if (typeof dialog.showModal !== "function") return;
    const zh = document.documentElement.lang === "zh-CN";
    dialog.className = "lightbox-dialog";
    dialog.setAttribute("aria-label", zh ? "图片预览" : "Image preview");
    dialog.innerHTML =
      '<button type="button" class="lightbox-close" aria-label="' +
      (zh ? "关闭图片预览" : "Close image preview") +
      '">&times;</button>' +
      '<img class="lightbox-img" alt="">' +
      '<p class="lightbox-status" role="status"></p>' +
      '<div class="lightbox-caption"><span></span><a target="_blank" rel="noopener noreferrer">' +
      (zh ? "查看原图" : "Open full size") +
      "</a></div>";
    document.body.appendChild(dialog);
    const img = dialog.querySelector(".lightbox-img");
    const status = dialog.querySelector(".lightbox-status");
    const closeBtn = dialog.querySelector(".lightbox-close");
    const caption = dialog.querySelector(".lightbox-caption span");
    const original = dialog.querySelector(".lightbox-caption a");
    let previousFocus = null;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    img.addEventListener("load", function () {
      img.hidden = false;
      status.hidden = true;
    });
    img.addEventListener("error", function () {
      if (!img.hasAttribute("src")) return;
      img.hidden = true;
      status.hidden = false;
      status.textContent = zh
        ? "图片暂时无法加载，可尝试打开原图。"
        : "Image unavailable. Try opening the full-size image.";
    });
    function open(link) {
      if (dialog.open) return;
      dialog.classList.remove("is-closing");
      previousFocus = link;
      const preview = link.querySelector("img");
      const description = preview ? preview.alt : "";
      caption.textContent = description;
      original.href = link.href;
      status.hidden = false;
      status.textContent = zh ? "正在加载图片…" : "Loading image…";
      img.hidden = true;
      img.alt = description;
      img.src = link.href;
      dialog.showModal();
      document.body.classList.add("lightbox-open");
    }
    function close() {
      if (!dialog.open || dialog.classList.contains("is-closing")) return;
      if (reducedMotion.matches) {
        dialog.close();
        return;
      }
      dialog.classList.add("is-closing");
      window.setTimeout(() => dialog.close(), 180);
    }
    links.forEach(function (link) {
      link.setAttribute("role", "button");
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", function (e) {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
          return;
        e.preventDefault();
        open(link);
      });
      link.addEventListener("keydown", function (e) {
        if (e.key === " ") {
          e.preventDefault();
          open(link);
        }
      });
    });
    closeBtn.addEventListener("click", close);
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog) close();
    });
    dialog.addEventListener("cancel", function (e) {
      e.preventDefault();
      close();
    });
    dialog.addEventListener("close", function () {
      // A second image may already be open when this queued event arrives.
      if (dialog.open) return;
      dialog.classList.remove("is-closing");
      document.body.classList.remove("lightbox-open");
      img.removeAttribute("src");
      img.alt = "";
      if (previousFocus) previousFocus.focus({ preventScroll: true });
    });
  }

  function initBackToTop() {
    const link = document.getElementById("back-to-top");
    if (!link) return;
    const wide = window.matchMedia("(min-width: 1400px)");
    let previousY = scrollY;
    function update() {
      // On smaller screens reveal the control on the way up and at the end,
      // keeping it clear of text and paper links during normal reading.
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
      const show = wide.matches || atEnd || scrollY < previousY || link.matches(":focus-visible");
      link.classList.toggle("visible", scrollY > 300 && show);
      previousY = scrollY;
    }
    const schedule = onFrame(update);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("pageshow", update);
    update();
  }

  function initExternalLinks() {
    document
      .querySelectorAll(".page__content a[href], .sidebar a[href]")
      .forEach(function (link) {
        if (
          /^https?:$/.test(link.protocol) &&
          link.origin !== window.location.origin
        ) {
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        }
      });
  }

  function initPage() {
    document.documentElement.classList.replace("no-js", "js");
    initNavigation();
    initSectionTracking();
    initLightbox();
    initBackToTop();
    initExternalLinks();
  }

  /* ------------------------------------------------------------------
     Init when DOM is ready
     ------------------------------------------------------------------ */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPage, { once: true });
  } else {
    initPage();
  }
})();
