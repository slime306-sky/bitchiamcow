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
    button.textContent = summary.textContent;
    summary.hidden = true;
    button.setAttribute("aria-controls", panel.id);
    button.addEventListener("click", () => select(panel.id));
    toggle.append(button);
  }
  select("files");
  const input = composer.querySelector("input[type=file]");
  const pasteStatus = document.querySelector("#paste-status");
  input.addEventListener("change", () => {
    pasteStatus.textContent = "";
    document.querySelector("#file-name").textContent = input.files[0]?.name || "Choose a file";
    input.setCustomValidity(input.files[0]?.size > 128 * 1024 ** 2 ? "Choose a file up to 128 MiB." : "");
    input.reportValidity();
  });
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
function enableItemActions(list) {
  for (const time of list.querySelectorAll("time")) {
    time.textContent = new Date(time.dateTime).toLocaleString(undefined, {dateStyle:"medium", timeStyle:"short"});
  }
  for (const button of list.querySelectorAll(".copy")) {
    button.hidden = !navigator.clipboard;
    button.addEventListener("click", async () => {
      try {
        const response = await fetch(button.dataset.url);
        if (!response.ok) throw new Error();
        await navigator.clipboard.writeText(await response.text());
        button.textContent = "Copied";
        document.querySelector("#status").textContent = "Text copied";
      } catch {
        document.querySelector("#status").textContent = "Open the note to copy its text.";
        button.textContent = "Open text to copy";
      }
    });
  }
  for (const form of list.querySelectorAll(".remove")) {
    form.addEventListener("submit", event => {
      if (!confirm("Remove this item from the share for everyone?")) event.preventDefault();
    });
  }
}

const list = document.querySelector("#shared-items");
if (list) {
  enableItemActions(list);
  let etag = '"' + list.dataset.version + '"';
  let pending = false;
  async function refreshItems() {
    if (document.hidden || pending) return;
    pending = true;
    try {
      const response = await fetch(list.dataset.url, {
        headers: {"If-None-Match": etag},
        cache: "no-store",
        signal: AbortSignal.timeout(12000)
      });
      if (response.status === 304 || !response.ok) return;
      const nextTag = response.headers.get("ETag");
      if (!nextTag || nextTag === etag) return;
      list.innerHTML = await response.text();
      enableItemActions(list);
      etag = nextTag;
      document.querySelector("#status").textContent = "Shared items updated";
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
