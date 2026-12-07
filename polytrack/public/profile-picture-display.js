(() => {
  "use strict";

  const pictureTypes = new Map();
  const attempted = new Set();
  const pending = new Set();
  const selectors = [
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

  function findFlag(row) {
    const image = row.querySelector(selectors);
    if (image) return image;

    // Some bundle revisions render the flag as a CSS background instead of an
    // <img>. Restrict replacement to flag/country-named classes or URLs.
    for (const element of row.querySelectorAll("[class], [style]")) {
      const marker = `${element.className || ""} ${element.getAttribute("style") || ""} ${element.style?.backgroundImage || ""}`;
      if (/flag|country/i.test(marker)) return element;
    }
    return null;
  }

  function renderPicture(row, userId, source) {
    if (row.querySelector(`[data-polytrack-profile-picture="${userId}"]`)) return;
    const label = row.textContent?.trim().slice(0, 80) || "Player";
    const avatar = makeAvatar(userId, source, label);
    const flag = findFlag(row);

    if (flag?.tagName === "IMG") {
      const originalSource = flag.getAttribute("src");
      flag.dataset.polytrackOriginalFlag = originalSource || "";
      flag.src = source;
      flag.alt = avatar.alt;
      flag.title = avatar.title;
      flag.dataset.polytrackProfilePicture = userId;
      Object.assign(flag.style, {
        width: "1.5em",
        height: "1.5em",
        borderRadius: "50%",
        objectFit: "cover",
      });
      return;
    }

    if (flag?.style) {
      flag.dataset.polytrackProfilePicture = userId;
      flag.dataset.polytrackOriginalFlagBackground = flag.style.backgroundImage || "";
      flag.style.backgroundImage = `url("${source}")`;
      flag.style.backgroundSize = "cover";
      flag.style.backgroundPosition = "center";
      flag.style.borderRadius = "50%";
      return;
    }

    // Fallback for game bundle versions whose flag markup is not recognizable:
    // show the avatar at the start of the leaderboard row rather than silently
    // omitting it.
    row.insertBefore(avatar, row.firstChild);
  }

  function showOnRow(row) {
    const userId = row.getAttribute("data-polytrack-user-id")?.toLowerCase();
    if (!userId || !/^[0-9a-f]{64}$/.test(userId) || attempted.has(userId) || pending.has(userId)) return;
    attempted.add(userId);
    pending.add(userId);

    const source = `/api/v6/profilePicture?userId=${encodeURIComponent(userId)}`;
    const probe = new Image();
    probe.onload = () => {
      pictureTypes.set(userId, source);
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

  function start() {
    scan(document.body);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") {
          scan(record.target);
          continue;
        }
        for (const node of record.addedNodes) scan(node);
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-polytrack-user-id"],
    });

    // Site UI code tags leaderboard rows after fetching their entries. This
    // also lets a newly uploaded picture replace the current profile's flag
    // without waiting for a full page reload.
    window.addEventListener("polytrack:profile-picture-updated", (event) => {
      const userId = String(event.detail?.userId || "").toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(userId)) return;
      attempted.delete(userId);
      pending.delete(userId);
      const source = `/api/v6/profilePicture?userId=${encodeURIComponent(userId)}&refresh=${Date.now()}`;
      pictureTypes.set(userId, source);
      document.querySelectorAll(`[data-polytrack-user-id="${userId}"]`).forEach((row) => {
        const existing = row.querySelector(`[data-polytrack-profile-picture="${userId}"]`);
        existing?.remove();
        renderPicture(row, userId, source);
      });
    });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
