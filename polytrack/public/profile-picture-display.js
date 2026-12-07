(() => {
  "use strict";

  const attempted = new Set();
  const pending = new Set();
  const selector = [
    "button.main[data-polytrack-user-id]",
    ".profile-selection-ui .slot > button.main",
  ].join(",");
  const flagSelector = [
    ".country-flag",
    "img.flag",
    "img.country-flag",
    "img[class*='flag' i]",
    "img[alt*='flag' i]",
    "img[src*='flag' i]",
    "img[src*='country' i]",
  ].join(",");

  function profileIdFromRow(row) {
    const dataId = row.getAttribute("data-polytrack-user-id");
    if (dataId && /^[a-f0-9]{64}$/i.test(dataId)) return dataId.toLowerCase();

    // The native Garage profile picker displays this profile's token hash in
    // its user-token-hash field. This is the same SHA-256 ID used by the API.
    const displayedId = row.querySelector(".user-token-hash")?.textContent || "";
    return /\b([a-f0-9]{64})\b/i.exec(displayedId)?.[1]?.toLowerCase() || null;
  }

  function pictureUrl(userId, refresh = false) {
    const url = `/api/v6/profilePicture?userId=${encodeURIComponent(userId)}`;
    return refresh ? `${url}&refresh=${Date.now()}` : url;
  }

  function applyPicture(row, userId, source) {
    const alt = `${row.textContent?.trim().slice(0, 80) || "Player"} profile picture`;
    let flag = row.querySelector(flagSelector);

    if (flag?.tagName === "IMG") {
      flag.src = source;
      flag.alt = alt;
      flag.title = alt;
      flag.dataset.polytrackProfilePicture = userId;
      // Keep the native country-flag sizing/layout; use a flag-like 4:3 crop.
      Object.assign(flag.style, {
        objectFit: "cover",
        aspectRatio: "4 / 3",
      });
      return;
    }

    if (flag?.style) {
      flag.style.backgroundImage = `url("${source}")`;
      flag.style.backgroundSize = "cover";
      flag.style.backgroundPosition = "center";
      flag.dataset.polytrackProfilePicture = userId;
      return;
    }

    // If a game revision doesn't expose a recognizable flag element, add an
    // image in the existing player button rather than silently skipping it.
    flag = document.createElement("img");
    flag.className = "country-flag polytrack-profile-picture";
    flag.src = source;
    flag.alt = alt;
    flag.title = alt;
    flag.draggable = false;
    flag.dataset.polytrackProfilePicture = userId;
    Object.assign(flag.style, { objectFit: "cover", aspectRatio: "4 / 3" });
    const nameContainer = row.querySelector(".name-container");
    if (nameContainer) row.insertBefore(flag, nameContainer);
    else row.insertBefore(flag, row.firstChild);
  }

  function loadPicture(row, { refresh = false } = {}) {
    const userId = profileIdFromRow(row);
    if (!userId || attempted.has(userId) || pending.has(userId)) return;
    attempted.add(userId);
    pending.add(userId);

    const probe = new Image();
    probe.onload = () => {
      // Apply to every duplicate representation on screen (e.g. Garage and
      // leaderboard) once the API confirms this player has an uploaded image.
      document.querySelectorAll(selector).forEach((candidate) => {
        if (profileIdFromRow(candidate) === userId) {
          applyPicture(candidate, userId, pictureUrl(userId, refresh));
        }
      });
      pending.delete(userId);
    };
    probe.onerror = () => pending.delete(userId);
    probe.src = pictureUrl(userId, refresh);
  }

  function scan(root) {
    if (!(root instanceof Element)) return;
    if (root.matches(selector)) loadPicture(root);
    root.querySelectorAll(selector).forEach((row) => loadPicture(row));
  }

  function refreshProfilePicture(userId) {
    userId = String(userId || "").toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(userId)) return;
    attempted.delete(userId);
    pending.delete(userId);
    const source = pictureUrl(userId, true);
    document.querySelectorAll(selector).forEach((row) => {
      if (profileIdFromRow(row) === userId) applyPicture(row, userId, source);
    });
  }

  function start() {
    scan(document.body);
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") scan(record.target);
        else for (const node of record.addedNodes) scan(node);
      }
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-polytrack-user-id"],
    });

    window.addEventListener("polytrack:profile-picture-updated", (event) => {
      refreshProfilePicture(event.detail?.userId);
    });

    // The upload action uses fetch; listen for its successful response so the
    // active Garage/leaderboard view updates immediately without a reload.
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await nativeFetch(input, init);
      const url = typeof input === "string" ? input : input?.url || "";
      const method = init?.method?.toUpperCase() || "GET";
      if (method === "POST" && url.includes("/api/v6/profilePicture") && response.ok) {
        response.clone().json().then(({ userId }) => refreshProfilePicture(userId)).catch(() => {});
      }
      return response;
    };
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
