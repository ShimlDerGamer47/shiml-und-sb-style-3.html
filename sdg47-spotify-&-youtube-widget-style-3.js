/**
 * SDG47 – Spotify & YT Music Widget | Style 3 (Compact Card)
 * FIXES:
 * • isTrackRepeated: progressBack ignoriert Loop-Wiederholungen (Guard davor)
 * • performSongTransition: early return wenn direction === "none"
 * • handleSongData: trackRepeated nicht mehr in der Transition-Bedingung
 */
document.addEventListener("DOMContentLoaded", () => {
  try {
    const params = new URLSearchParams(location.search);
    const client = new StreamerbotClient({
      host: params.get("host") || "127.0.0.1",
      port: parseInt(params.get("port") || 8080, 10),
      endpoint: params.get("endpoint") || "/",
      password: params.get("password") || "",
      autoReconnect: true,
      immediate: true,
      onConnect: () => console.log("✅ Verbunden!"),
      onDisconnect: () => console.warn("⚠️ Getrennt…"),
      onError: () => console.error("❌ Fehler!"),
    });

    let songImageUrl = "";
    let requestUserImageUrl = "";
    let requestUserName = "";
    let requestLoading = 300,
      requestOnOff = 1250,
      requestDuration = 0,
      requestClearTime = 300;
    let requestAnimation = false;

    let _pendingTransition = null,
      _transitionActive = false;
    let lastProgress = 0,
      duration = 0,
      lastUpdate = 0;
    let animReq = null,
      vizInterval = null;
    let prevIsPlaying = null,
      prevProgressMs = null,
      prevTrackId = null;

    const PROGRESS_BACK_TOLERANCE = 1500;
    const TRANSITION_RESTART_DELAY = 40;

    const copy = "copy",
      dragstart = "dragstart",
      keydown = "keydown",
      select = "select";
    const none = "none",
      def = "default";

    const html = document.documentElement;
    const head = document.head;
    const body = document.body;
    const get = (id) => document.getElementById(id);

    const mainBgColorDiv = get("mainBackgroundColorContainerId");
    const subBgColorDiv = get("subBackgroundColorContainerId");
    const mainBlurDiv = get("mainBlurContainerId");
    const mainCoverDiv = get("mainCoverContainerId");
    const subCoverDiv = get("subCoverContainerId");
    const mainControlDiv = get("mainControlContainerId");
    const songNameHOne = get("songNameHOneId");
    const artistNameHTwo = get("artistNameHTwoId");
    const songTimeTxt = get("songTimeTxtId");
    const mainProgressBarDiv = get("mainProgressBarContainerId");
    const visualizerDiv = get("visualizerContainerId");
    const trackLineDiv = get("trackLineContainerId");
    const knobDiv = get("knobContainerId");
    const songTimeLengthTxt = get("songTimeLengthTxtId");
    const requestImgDiv = get("requestImgContainerId");
    const requestImg = get("requestImgId");
    const requestNameDiv = get("requestNameContainerId");
    const requestNameHThree = get("requestNameHThreeId");
    const volumeIcon = get("volumeIconId");
    const volumeFillDiv = get("volumeFillContainerId");

    if (songNameHOne) songNameHOne.innerText = "Song Name";
    if (artistNameHTwo) artistNameHTwo.innerText = "Artist Name";
    if (songTimeTxt) songTimeTxt.innerText = "0:00";
    if (songTimeLengthTxt) songTimeLengthTxt.innerText = "0:00";
    if (requestImg) {
      requestImg.src = "";
      requestImg.alt = "";
    }
    if (requestNameHThree) requestNameHThree.innerText = "";

    [requestImg, requestNameHThree].forEach((el) => {
      if (!el) return;
      el.style.visibility = "hidden";
      el.style.opacity = "0";
    });

    function flashBrightness(el) {
      if (!el) return;
      el.style.transition = "filter 80ms ease";
      el.style.filter = "brightness(0.55)";
      setTimeout(() => {
        el.style.filter = "brightness(1)";
        setTimeout(() => {
          el.style.filter = "";
          el.style.transition = "";
        }, 160);
      }, 100);
    }

    if (visualizerDiv) {
      for (let i = 0; i < 30; i++) {
        const bar = document.createElement("div");
        bar.classList.add("bar");
        visualizerDiv.appendChild(bar);
      }
    }

    function formatTime(ms) {
      const t = Math.floor(ms / 1000);
      return Math.floor(t / 60) + ":" + (t % 60 < 10 ? "0" : "") + (t % 60);
    }
    function updateVolumeUI(vol, isMuted) {
      vol = Math.max(0, Math.min(100, Math.round(Number(vol) || 0)));
      if (volumeFillDiv) {
        volumeFillDiv.style.transition = "width 400ms ease";
        volumeFillDiv.style.background =
          "linear-gradient(90deg, #00f7ff, #7700ff)";
        volumeFillDiv.style.width = `${vol}%`;
      }
      const _vBar = document.getElementById("volumeBarContainerId");
      if (_vBar) {
        _vBar.style.overflow = "hidden";
        _vBar.style.position = "relative";
      }
      if (!volumeIcon) return;
      let icon = "volume_up";
      if (isMuted || vol === 0) icon = "volume_off";
      else if (vol <= 6) icon = "volume_mute";
      else if (vol <= 50) icon = "volume_down";
      if (volumeIcon.textContent !== icon) volumeIcon.textContent = icon;
    }
    function sanitizeText(str) {
      let t = (str || "")
        .replace(/\s*\([^)]*\)/g, "")
        .replace(/\s*-.*$/, "")
        .trim();
      return t.length <= 30
        ? t
        : t.slice(0, 30).replace(/\s+\S*$/, "") + " (…)";
    }
    function sanitizeArtists(str) {
      const list = (str || "").split(",").map((s) => s.trim());
      return list.length <= 3
        ? list.join(", ")
        : list.slice(0, 3).join(", ") + " (…)";
    }
    function sleep(ms) {
      return new Promise((r) => setTimeout(r, ms));
    }

    const fontFamilyVar = "--font-family-var";
    const robotoBold = getComputedStyle(html)
      .getPropertyValue(fontFamilyVar)
      .trim();
    let styleElToken;

    (function htmlToken() {
      function styleDataToken() {
        const cssWidthVar = getComputedStyle(html)
          .getPropertyValue("--width-var")
          .trim();
        const cssHeightVar = getComputedStyle(html)
          .getPropertyValue("--height-var")
          .trim();
        const cssBorderRadiusVar = getComputedStyle(html)
          .getPropertyValue("--border-radius-var")
          .trim();
        const cssBrPaddingVar = getComputedStyle(html)
          .getPropertyValue("--border-radius-padding-var")
          .trim();
        const cssBrMarginVar = getComputedStyle(html)
          .getPropertyValue("--border-radius-margin-var")
          .trim();
        return `
@import url("sdg47-spotify-&-youtube-widget-style-3.css");

.sub-cover-container {
  -webkit-background-composite: padding !important;
  background: rgba(0,0,0,0) url("${songImageUrl}") center / cover no-repeat padding-box content-box !important;
  background-blend-mode: darken !important;
  filter: brightness(75%) saturate(110%) !important;
  width: ${cssWidthVar} !important; height: ${cssHeightVar} !important;
  aspect-ratio: 1 / 1 !important;
  display: flex !important;
  align-items: center !important; align-content: center !important;
  justify-items: center !important; justify-content: center !important;
  border: 2px solid rgb(255,255,255) !important;
  border-radius: ${cssBorderRadiusVar} !important;
  padding: ${cssBrPaddingVar} !important; margin: ${cssBrMarginVar} !important;
  -webkit-user-select: ${none} !important; user-select: ${none} !important;
  cursor: ${def} !important; pointer-events: ${none} !important;
}
.request-img[alt="${requestUserName}"] {
  background: rgba(0,0,0,0) !important;
  display: flex !important;
  align-items: center !important; align-content: center !important;
  justify-items: center !important; justify-content: center !important;
  text-align: center !important; font-size: 20px !important;
  color: rgba(0,0,0,0) !important; text-decoration: ${none} !important;
  -webkit-user-select: ${none} !important; user-select: ${none} !important;
  cursor: ${def} !important; pointer-events: ${none} !important;
}
        `;
      }
      function styleElTokenFn() {
        const style = document.querySelector("style");
        if (!style) {
          console.warn("Style-Tag fehlt im HTML-Dokument!");
          return;
        }
        style.innerHTML = styleDataToken();
      }
      styleElToken = styleElTokenFn;
      styleElToken();

      (function bodyToken() {
        [copy, dragstart, keydown, select].forEach((event) => {
          if (html && body)
            body.addEventListener(event, (e) => e.preventDefault());
        });
        if (body && robotoBold) {
          Object.assign(body.style, {
            fontFamily: robotoBold,
            webkitUserSelect: none,
            userSelect: none,
            cursor: def,
            pointerEvents: none,
          });
        }
      })();
    })();

    function updateCoverStyle() {
      if (styleElToken) styleElToken();
      if (subCoverDiv) {
        subCoverDiv.style.backgroundImage = songImageUrl
          ? `url("${songImageUrl}")`
          : "";
        subCoverDiv.style.backgroundSize = "cover";
        subCoverDiv.style.backgroundPosition = "center";
        subCoverDiv.style.backgroundRepeat = "no-repeat";
      }
    }

    function applyGlows() {
      const rnd = () => Math.floor(Math.random() * 256);
      const g = `drop-shadow(0 0 5px rgba(255,255,255,0.25)) drop-shadow(0 0 12px rgba(${rnd()},${rnd()},${rnd()},0.55)) drop-shadow(0 0 12px rgba(${rnd()},${rnd()},${rnd()},0.45))`;
      const trans = "filter 1.5s ease";
      [
        mainBgColorDiv,
        mainCoverDiv,
        songNameHOne,
        artistNameHTwo,
        songTimeTxt,
        mainProgressBarDiv,
        songTimeLengthTxt,
        requestImgDiv,
        requestNameHThree,
      ].forEach((el) => {
        if (el) {
          el.style.filter = g;
          el.style.transition = trans;
        }
      });
    }
    applyGlows();
    setInterval(applyGlows, 1500);

    function updateBars() {
      if (!visualizerDiv) return;
      const bars = visualizerDiv.querySelectorAll(".bar");
      const knobLeft = parseFloat(knobDiv?.style.left) || 0;
      const total = bars.length;
      const rnd = () => Math.floor(Math.random() * 256);
      const [r1, g1, b1] = [rnd(), rnd(), rnd()];
      const [r2, g2, b2] = [rnd(), rnd(), rnd()];
      bars.forEach((bar, i) => {
        const v = Math.max(
          0,
          (Math.random() * 1.2 + 0.2) *
            (0.6 + 0.4 * Math.sin(Date.now() / 200 + i)),
        );
        bar.style.transform = `scaleY(${v})`;
        const pct = total > 1 ? (i / (total - 1)) * 100 : 0;
        bar.style.background =
          pct <= knobLeft
            ? `rgba(${r1},${g1},${b1},0.9)`
            : `rgba(${r2},${g2},${b2},0.28)`;
      });
    }
    function startVisualizer() {
      if (vizInterval) return;
      updateBars();
      vizInterval = setInterval(updateBars, 180);
    }
    function stopVisualizer() {
      clearInterval(vizInterval);
      vizInterval = null;
      visualizerDiv
        ?.querySelectorAll(".bar")
        .forEach((b) => (b.style.transform = "scaleY(0)"));
    }

    function animate(isPlaying) {
      cancelAnimationFrame(animReq);
      if (!isPlaying) {
        if (songTimeTxt)
          songTimeTxt.textContent = formatTime(Math.round(lastProgress));
        return;
      }
      function step() {
        const now = performance.now();
        lastProgress = Math.min(lastProgress + (now - lastUpdate), duration);
        lastUpdate = now;
        if (songTimeTxt)
          songTimeTxt.textContent = formatTime(Math.round(lastProgress));
        const pct = duration > 0 ? (lastProgress / duration) * 100 : 0;
        if (knobDiv) knobDiv.style.left = pct + "%";
        animReq = requestAnimationFrame(step);
      }
      lastUpdate = performance.now();
      animReq = requestAnimationFrame(step);
    }

    // FIX: isTrackRepeated — muss VOR progressBack ausgewertet werden
    function isTrackRepeated(pId, pMs, s) {
      return (
        !!pId &&
        pId === s.trackId &&
        s.progressMs <= 2000 &&
        pMs != null &&
        pMs > Math.max(0, s.durationMs - 3000)
      );
    }

    async function performSongTransition(s, direction) {
      // FIX: sofortiger Abbruch bei Wiederholung — kein visueller Transition
      if (direction === "none") return;

      if (_transitionActive) {
        _pendingTransition = { s, direction };
        return;
      }
      _transitionActive = true;
      try {
        [songNameHOne, artistNameHTwo].forEach((el) => {
          if (!el) return;
          el.style.transition = "opacity 300ms, transform 300ms";
          el.style.opacity = "0";
          el.style.transform =
            direction === "next" ? "translateX(-16px)" : "translateX(16px)";
        });
        if (subCoverDiv) {
          subCoverDiv.style.transition = "opacity 400ms";
          subCoverDiv.style.opacity = "0.4";
        }
        await sleep(220);

        songImageUrl = s.coverImageUrl || "";
        updateCoverStyle();
        if (songNameHOne) songNameHOne.textContent = sanitizeText(s.trackName);
        if (artistNameHTwo)
          artistNameHTwo.textContent = sanitizeArtists(s.artists);
        await sleep(40);

        if (subCoverDiv) subCoverDiv.style.opacity = "1";
        [songNameHOne, artistNameHTwo].forEach((el) => {
          if (!el) return;
          el.style.transform =
            direction === "next" ? "translateX(16px)" : "translateX(-16px)";
          void el.offsetHeight;
          el.style.transition = "opacity 380ms, transform 380ms";
          el.style.transform = "translateX(0)";
          el.style.opacity = "1";
        });
      } catch (e) {
        console.error(e);
      } finally {
        await sleep(TRANSITION_RESTART_DELAY);
        _transitionActive = false;
        if (_pendingTransition) {
          const n = _pendingTransition;
          _pendingTransition = null;
          performSongTransition(n.s, n.direction).catch(console.error);
        }
      }
    }

    function handleSongData(data) {
      const s = data.songInfo;
      if (!s) return;

      const vol = s.volume_percent ?? s.volumePercent ?? s.volume ?? 0;
      const muted = s.isMuted ?? s.muted ?? vol === 0;
      updateVolumeUI(vol, muted);

      cancelAnimationFrame(animReq);
      lastProgress = s.progressMs || 0;
      duration = s.durationMs || 0;
      lastUpdate = performance.now();
      if (knobDiv) knobDiv.style.transition = "left .12s linear";
      if (songTimeLengthTxt)
        songTimeLengthTxt.textContent = formatTime(s.durationMs || 0);

      if (s.isPlaying) {
        startVisualizer();
        if (trackLineDiv) trackLineDiv.style.display = "none";
      } else {
        stopVisualizer();
        const pct = duration > 0 ? (lastProgress / duration) * 100 : 0;
        if (trackLineDiv) {
          trackLineDiv.style.display = "block";
          trackLineDiv.style.background = `linear-gradient(to right,rgba(255,255,255,0.8) ${pct}%,rgba(255,255,255,0.18) ${pct}%)`;
        }
      }
      animate(s.isPlaying);

      const trackChanged = prevTrackId !== null && s.trackId !== prevTrackId;
      // FIX: Wiederholung ZUERST prüfen — Loop springt zu ~0ms zurück,
      // was progressBack sonst fälschlicherweise als "prev" triggert.
      const trackRepeated = isTrackRepeated(prevTrackId, prevProgressMs, s);
      const progressBack =
        !trackRepeated &&
        prevProgressMs !== null &&
        s.progressMs + PROGRESS_BACK_TOLERANCE < prevProgressMs;

      let direction = "auto";
      if (trackChanged)
        direction =
          prevProgressMs !== null
            ? s.progressMs < prevProgressMs
              ? "next"
              : "prev"
            : "next";
      else if (progressBack) direction = "prev";
      // trackRepeated → direction "auto", KEIN Transition

      // FIX: trackRepeated komplett aus der Bedingung entfernt
      if (trackChanged || progressBack)
        performSongTransition(s, direction).catch(console.error);
      else {
        // Auch bei Wiederholung: Cover & Text still-update
        songImageUrl = s.coverImageUrl || "";
        updateCoverStyle();
        if (songNameHOne) songNameHOne.textContent = sanitizeText(s.trackName);
        if (artistNameHTwo)
          artistNameHTwo.textContent = sanitizeArtists(s.artists);
      }

      if ((trackChanged || progressBack) && s.isRequested && s.user) {
        requestUserImageUrl = s.userProfileImageUrl || "";
        requestUserName = s.user;
        if (!requestAnimation) animateRequest();
      }

      prevIsPlaying = s.isPlaying;
      prevProgressMs = s.progressMs;
      prevTrackId = s.trackId;
    }

    client.on("Misc.GlobalVariableUpdated", ({ data }) => {
      if (!data?.name || data.name !== "SHIML_SB_INFO") return;
      try {
        const parsed =
          typeof data.newValue === "string"
            ? JSON.parse(data.newValue)
            : data.newValue;
        if (parsed?.songInfo) handleSongData(parsed);
      } catch (e) {
        console.error("Parse-Fehler:", e);
      }
    });

    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    async function animateRequest() {
      if (requestAnimation) return;
      requestAnimation = true;
      [requestImg, requestNameHThree].forEach((el) => {
        if (!el) return;
        el.style.visibility = "hidden";
        el.style.opacity = "0";
        el.classList.remove(
          "fade-in",
          "fade-out",
          "scale-rotate-img-in",
          "scale-rotate-img-out",
        );
      });
      if (requestImg) {
        requestImg.src = requestUserImageUrl;
        requestImg.alt = requestUserName;
      }
      if (requestNameHThree) requestNameHThree.textContent = requestUserName;
      await wait(requestLoading);

      if (requestImg) {
        requestImg.style.visibility = "visible";
        requestImg.style.opacity = "1";
        requestImg.classList.add("scale-rotate-img-in");
      }
      await wait(requestOnOff);
      if (requestNameHThree) {
        requestNameHThree.style.visibility = "visible";
        requestNameHThree.style.opacity = "1";
        requestNameHThree.classList.add("fade-in");
      }
      await wait(requestOnOff + requestDuration);

      if (requestNameHThree) {
        requestNameHThree.classList.replace("fade-in", "fade-out");
        requestNameHThree.style.opacity = "0";
        requestNameHThree.style.visibility = "hidden";
      }
      await wait(requestOnOff);
      if (requestImg) {
        requestImg.classList.replace(
          "scale-rotate-img-in",
          "scale-rotate-img-out",
        );
        requestImg.style.opacity = "0";
        requestImg.style.visibility = "hidden";
      }
      await wait(requestOnOff);

      setTimeout(() => {
        requestUserImageUrl = "";
        requestUserName = "";
        if (requestImg) {
          requestImg.src = "";
          requestImg.alt = "";
        }
        if (requestNameHThree) requestNameHThree.innerText = "";
        requestAnimation = false;
      }, requestClearTime);
    }

    (function elementToken() {
      const elementArray = [
        mainBgColorDiv,
        subBgColorDiv,
        mainBlurDiv,
        mainCoverDiv,
        subCoverDiv,
        mainControlDiv,
        songNameHOne,
        artistNameHTwo,
        songTimeTxt,
        mainProgressBarDiv,
        visualizerDiv,
        trackLineDiv,
        knobDiv,
        songTimeLengthTxt,
        requestImgDiv,
        requestImg,
        requestNameDiv,
        requestNameHThree,
      ];
      const eventArray = [copy, dragstart, keydown, select];
      elementArray.forEach((element) => {
        if (!element) return;
        eventArray.forEach((event) => {
          if (!event) return;
          element.addEventListener(event, (e) => e.preventDefault());
        });
      });
      elementArray.filter(Boolean).forEach((element) => {
        if (element && robotoBold) {
          Object.assign(element.style, {
            fontFamily: robotoBold,
            webkitUserSelect: none,
            userSelect: none,
            cursor: def,
            pointerEvents: none,
          });
        }
      });
    })();
  } catch (e) {
    console.error("Haupt-Fehler:", e);
  }
});
