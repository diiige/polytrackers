(() => {
  "use strict";

  const attempted = new Set();
  const pending = new Set();
  const profilePictureSelector = "[data-polytrack-profile-picture]";
  const flagSelector = [
    "img.flag",
    "img.country-flag",
    "img[class*='flag' i]",
    "img[alt*='flag' i]",
    "img[src*='flag' i]",
    "img[src*='country' i]",
    ".flag img",
    ".country-flag img",
  ].join(",");

  function makeAvatar(userId, source, label) {
    const image = document.createElement("img");
    image.className = "polytrack-profile-picture";
    image.src = source;
    image.alt = label ? `${label} profile picture` : "Player profile picture";
    image.title = image.alt;
    image.loading = "lazy";
    image.decoding = "async";
    image.dataset.polytrackProfilePicture = userId;
    Object.assign(image.style, {
      width: "1.5em",
      height: "1.5em",
      minWidth: "1.5em",
      borderRadius: "50%",
      objectFit: "cover",
      verticalAlign: "middle",
      flex: "0 0 1.5em",
    });
    return image;
  }

  function replaceFlag(row, userId, source, alt) {
    const flag = row.querySelector(flagSelector);
    if (flag?.tagName === "IMG") {
      flag.src = source;
      flag.alt = alt;
      flag.title = alt;
      flag.dataset.polytrackProfilePicture = userId;
      Object.assign(flag.style, {
        width: "1.5em",
        height: "1.5em",
        minWidth: "1.5em",
        borderRadius: "50%",
        objectFit: "cover",
      });
      return true;
    }

    if (flag?.style) {
      flag.dataset.polytrackProfilePicture = userId;
      flag.style.backgroundImage = `url("${source}")`;
      flag.style.backgroundSize = "cover";
      flag.style.backgroundPosition = "center";
      flag.style.borderRadius = "50%";
      return true;
    }

    // PolyTrack's bundled leaderboard has changed its flag markup between
    // releases. If its flag cannot be identified, show the avatar in the row
    // rather than silently leaving the successful upload invisible.
    if (!row.querySelector(`${profilePictureSelector}[data-polytrack-profile-picture="${userId}"]`)) {
      row.insertBefore(makeAvatar(userId, source, alt.replace(/ profile picture$/, "")), row.firstChild);
    }
    return false;
  }

  function renderPicture(row, userId, source) {
    const existing = row.querySelector(`${profilePictureSelector}[data-polytrack-profile-picture="${userId}"]`);
    if (existing) {
      if (existing.tagName === "IMG") existing.src = source;
      else existing.style.backgroundImage = `url("${source}")`;
      return;
    }
    const label = row.textContent?.trim().slice(0, 80) || "Player";
    replaceFlag(row, userId, source, `${label} profile picture`);
  }

  function showOnRow(row) {
    const userId = row.getAttribute("data-polytrack-user-id")?.toLowerCase();
    if (!userId || !/^[0-9a-f]{64}$/.test(userId) || attempted.has(userId) || pending.has(userId)) return;
    attempted.add(userId);
    pending.add(userId);

    const source = `/api/v6/profilePicture?userId=${encodeURIComponent(userId)}`;
    const probe = new Image();
    probe.onload = () => {
      document.querySelectorAll(`[data-polytrack-user-id="${userId}"]`).forEach((currentRow) => {
        renderPicture(currentRow, userId, source);
      });
      pending.delete(userId);
    };
    probe.onerror = () => pending.delete(userId);
    probe.src = source;
  }

  function scan(root) {
    if (!(root instanceof Element)) return;
    if (root.matches("button.main[data-polytrack-user-id]")) showOnRow(root);
    root.querySelectorAll("button.main[data-polytrack-user-id]").forEach(showOnRow);
  }

  function refreshUserPicture(userId) {
    userId = String(userId || "").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(userId)) return;
    attempted.delete(userId);
    pending.delete(userId);
    const source = `/api/v6/profilePicture?userId=${encodeURIComponent(userId)}&refresh=${Date.now()}`;
    document.querySelectorAll(`[data-polytrack-user-id="${userId}"]`).forEach((row) => {
      const existing = row.querySelector(`${profilePictureSelector}[data-polytrack-profile-picture="${userId}"]`);
      existing?.remove();
      renderPicture(row, userId, source);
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
      refreshUserPicture(event.detail?.userId);
    });

    // Observe successful uploads from the garage so the current leaderboard
    // can refresh its avatar immediately without a reload.
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await nativeFetch(input, init);
      const url = typeof input === "string" ? input : input?.url || "";
      const method = init?.method?.toUpperCase() || "GET";
      if (method === "POST" && url.includes("/api/v6/profilePicture") && response.ok) {
        response.clone().json().then(({ userId }) => refreshUserPicture(userId)).catch(() => {});
      }
      return response;
    };
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
