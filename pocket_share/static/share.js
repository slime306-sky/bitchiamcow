const toastEl = document.querySelector("#toast");
const statusEl = document.querySelector("#status");
let toastTimer = null;

function notify(message) {
  if (statusEl) statusEl.textContent = message;
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200);
}

function flashButton(button, tempLabel, restoreLabel) {
  button.textContent = tempLabel;
  setTimeout(() => { button.textContent = restoreLabel; }, 1500);
}

async function toPngBlob(blob) {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob(out => (out ? resolve(out) : reject(new Error("png encode failed"))), "image/png");
  });
}

async function copyImageUrl(url, button, restoreLabel = "Copy image") {
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    notify("Image copy is not supported in this browser.");
    return;
  }
  const orig = button.textContent;
  button.disabled = true;
  button.textContent = "Copying…";
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error();
    const pngBlob = await toPngBlob(await response.blob());
    await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
    notify("Image copied to clipboard");
    flashButton(button, "Copied", restoreLabel);
  } catch {
    notify("Could not copy image. Try opening preview.");
    button.textContent = orig;
  } finally {
    button.disabled = false;
  }
}

function linkifyInto(el, text) {
  el.textContent = "";
  const urlRe = /(https?:\/\/[^\s<>"'`]+)/g;
  let last = 0;
  for (const match of text.matchAll(urlRe)) {
    const idx = match.index ?? 0;
    if (idx > last) el.append(document.createTextNode(text.slice(last, idx)));
    let raw = match[0];
    let trailing = "";
    while (/[.,!?;:)\]]$/.test(raw)) {
      trailing = raw.slice(-1) + trailing;
      raw = raw.slice(0, -1);
    }
    const a = document.createElement("a");
    a.href = raw;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = raw;
    el.append(a);
    if (trailing) el.append(document.createTextNode(trailing));
    last = idx + match[0].length;
  }
  if (last < text.length) el.append(document.createTextNode(text.slice(last)));
}

const composer = document.querySelector(".composer");
if (composer) {
  const panels = [...composer.querySelectorAll("details")];
  const toggle = document.createElement("div");
  toggle.className = "switch";
  composer.prepend(toggle);
  const select = id => {
    for (const panel of panels) {
      panel.open = panel.id === id;
      panel.hidden = !panel.open;
      toggle.querySelector('[aria-controls="' + panel.id + '"]').setAttribute("aria-pressed", String(panel.open));
    }
  };
  for (const panel of panels) {
    const summary = panel.querySelector("summary");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = summary.textContent;
    summary.hidden = true;
    button.setAttribute("aria-controls", panel.id);
    button.addEventListener("click", () => select(panel.id));
    toggle.append(button);
  }
  select("files");
  const input = composer.querySelector("input[type=file]");
  const drop = composer.querySelector("#drop");
  const pasteStatus = document.querySelector("#paste-status");
  input.addEventListener("change", () => {
    pasteStatus.textContent = "";
    document.querySelector("#file-name").textContent = input.files[0]?.name || "Choose a file";
    input.setCustomValidity(input.files[0]?.size > 128 * 1024 ** 2 ? "Choose a file up to 128 MiB." : "");
    input.reportValidity();
  });
  if (drop) {
    for (const evt of ["dragenter", "dragover"]) {
      drop.addEventListener(evt, e => { e.preventDefault(); drop.classList.add("drag"); });
    }
    for (const evt of ["dragleave", "drop"]) {
      drop.addEventListener(evt, e => { e.preventDefault(); drop.classList.remove("drag"); });
    }
    drop.addEventListener("drop", e => {
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      input.files = files;
      input.dispatchEvent(new Event("change"));
    });
  }
  const noteArea = composer.querySelector("#notes textarea");
  if (noteArea) {
    noteArea.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        noteArea.form?.requestSubmit();
      }
    });
  }
  document.addEventListener("paste", event => {
    if (!composer.getClientRects().length || event.target.closest?.("#chat-form")) return;
    const photo = [...(event.clipboardData?.files || [])].find(file => file.type.startsWith("image/"));
    if (!photo) return;
    event.preventDefault();
    const selection = new DataTransfer();
    selection.items.add(photo);
    select("files");
    input.files = selection.files;
    input.dispatchEvent(new Event("change"));
    pasteStatus.textContent = input.validity.valid ? "Photo ready. Select Share file to send it." : "Photos must be 128 MiB or smaller.";
  });
  for (const form of composer.querySelectorAll("form")) {
    form.addEventListener("submit", () => {
      const button = form.querySelector("button");
      button.disabled = true;
      button.textContent = "Sharing…";
    });
  }
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
}

const lightbox = document.querySelector("#lightbox");
const lightboxImg = document.querySelector("#lightbox-img");
const lightboxTitle = document.querySelector("#lightbox-title");
const lightboxCopy = document.querySelector("#lightbox-copy");
const lightboxDownload = document.querySelector("#lightbox-download");
const lightboxOpen = document.querySelector("#lightbox-open");
const lightboxClose = document.querySelector("#lightbox-close");
const canCopyImage = !!(navigator.clipboard?.write && typeof ClipboardItem !== "undefined");

function openLightbox({ src, name, downloadUrl }) {
  if (!lightbox) return;
  lightboxImg.src = src;
  lightboxImg.alt = name || "";
  lightboxTitle.textContent = name || "Image preview";
  lightboxDownload.href = downloadUrl || src;
  lightboxOpen.href = src;
  lightboxCopy.hidden = !canCopyImage;
  lightboxCopy.dataset.url = src;
  lightboxCopy.textContent = "Copy image";
  lightbox.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  if (!lightbox || lightbox.hidden) return;
  lightbox.hidden = true;
  lightboxImg.src = "";
  document.body.style.overflow = "";
}

if (lightbox) {
  lightboxClose.addEventListener("click", closeLightbox);
  lightboxCopy.addEventListener("click", () => copyImageUrl(lightboxCopy.dataset.url, lightboxCopy));
  lightbox.addEventListener("click", e => { if (e.target === lightbox) closeLightbox(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeLightbox(); });
}

const expandedNotes = new Map();
const filterInput = document.querySelector("#items-filter");

function applyFilter(container) {
  if (!filterInput || !container) return;
  const q = filterInput.value.trim().toLowerCase();
  for (const article of container.querySelectorAll("article")) {
    if (!q) {
      article.hidden = false;
      continue;
    }
    const name = (article.dataset.name || "").toLowerCase();
    const preview = (article.querySelector(".preview")?.textContent || "").toLowerCase();
    article.hidden = !(name.includes(q) || preview.includes(q));
  }
}

if (filterInput) {
  filterInput.addEventListener("input", () => applyFilter(document.querySelector("#shared-items")));
}

function enableItemActions(container) {
  for (const time of container.querySelectorAll("time")) {
    time.textContent = new Date(time.dateTime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }

  for (const article of container.querySelectorAll("article")) {
    const id = article.dataset.id;
    const preview = article.querySelector(".preview");
    const readMore = article.querySelector(".read-more");
    if (preview && readMore) {
      const shortText = preview.textContent;
      preview.dataset.shortText = shortText;
      const isExpanded = expandedNotes.has(id);
      const displayText = isExpanded ? expandedNotes.get(id) : shortText;
      linkifyInto(preview, displayText);
      if (isExpanded) {
        preview.classList.add("expanded");
        readMore.hidden = false;
        readMore.textContent = "Show less";
      } else {
        const size = Number(article.dataset.size || 0);
        const clipped = size > 320 || preview.scrollHeight > preview.clientHeight + 2;
        readMore.hidden = !clipped;
      }
      readMore.addEventListener("click", async () => {
        if (preview.classList.contains("expanded")) {
          expandedNotes.delete(id);
          preview.classList.remove("expanded");
          linkifyInto(preview, preview.dataset.shortText || "");
          readMore.textContent = "Read more";
          return;
        }
        readMore.disabled = true;
        readMore.textContent = "Loading…";
        try {
          let full = expandedNotes.get(id);
          if (full === undefined) {
            const response = await fetch(preview.dataset.url);
            if (!response.ok) throw new Error();
            full = await response.text();
          }
          expandedNotes.set(id, full);
          linkifyInto(preview, full);
          preview.classList.add("expanded");
          readMore.textContent = "Show less";
        } catch {
          notify("Couldn’t load full text.");
          readMore.textContent = "Read more";
        } finally {
          readMore.disabled = false;
        }
      });
    }
  }

  for (const link of container.querySelectorAll("a[data-lightbox='image']")) {
    link.addEventListener("click", e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openLightbox({
        src: link.href,
        name: link.dataset.name,
        downloadUrl: link.dataset.download,
      });
    });
  }

  for (const button of container.querySelectorAll(".copy-image")) {
    button.hidden = !canCopyImage;
    button.addEventListener("click", () => copyImageUrl(button.dataset.url, button));
  }

  for (const button of container.querySelectorAll(".copy")) {
    button.hidden = !navigator.clipboard;
    button.addEventListener("click", async () => {
      try {
        const response = await fetch(button.dataset.url);
        if (!response.ok) throw new Error();
        await navigator.clipboard.writeText(await response.text());
        notify("Text copied");
        flashButton(button, "Copied", "Copy text");
      } catch {
        notify("Open the note to copy its text.");
        button.textContent = "Open text to copy";
      }
    });
  }

  for (const form of container.querySelectorAll(".remove")) {
    form.addEventListener("submit", event => {
      if (!confirm("Remove this item from the share for everyone?")) event.preventDefault();
    });
  }

  applyFilter(container);
}

const list = document.querySelector("#shared-items");
if (list) {
  enableItemActions(list);
  let etag = '"' + list.dataset.version + '"';
  let pending = false;
  async function refreshItems() {
    if (document.hidden || pending) return;
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0 && list.contains(sel.anchorNode)) return;
    pending = true;
    try {
      const response = await fetch(list.dataset.url, {
        headers: { "If-None-Match": etag },
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 304 || !response.ok) return;
      const nextTag = response.headers.get("ETag");
      if (!nextTag || nextTag === etag) return;
      list.innerHTML = await response.text();
      enableItemActions(list);
      etag = nextTag;
      notify("Shared items updated");
    } catch {
      // Keep the current items when offline and retry on the next check.
    } finally {
      pending = false;
    }
  }
  window.setInterval(refreshItems, 3000);
  document.addEventListener("visibilitychange", refreshItems);
  window.addEventListener("online", refreshItems);
}
