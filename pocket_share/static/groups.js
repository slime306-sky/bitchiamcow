(() => {
  const bar = document.getElementById("group-card");
  if (!bar) return;
  const base = (bar.dataset.base || "/share/bitchiamcow").replace(/\/$/, "");
  const activeGid = bar.dataset.gid || "";

  const sel = document.getElementById("group-select");
  const newBtn = document.getElementById("new-group-btn");
  const addBtn = document.getElementById("add-friend-btn");
  const invBtn = document.getElementById("invite-link-btn");
  const clearBtn = document.getElementById("clear-group-btn");
  const delBtn = document.getElementById("delete-group-btn");
  const pttBtn = document.getElementById("ptt-btn");
  const pttStatus = document.getElementById("ptt-status");

  const drawer = document.getElementById("group-drawer");
  const drawerForm = document.getElementById("group-drawer-form");
  const drawerInput = document.getElementById("group-drawer-input");
  const drawerSubmit = document.getElementById("group-drawer-submit");
  const drawerCancel = document.getElementById("group-drawer-cancel");
  const drawerMsg = document.getElementById("group-drawer-msg");

  let drawerMode = "";

  function openDrawer(mode, placeholder, btnText) {
    drawerMode = mode;
    drawerInput.value = "";
    drawerInput.placeholder = placeholder;
    drawerSubmit.textContent = btnText;
    drawerMsg.textContent = "";
    drawerMsg.hidden = true;
    drawer.hidden = false;
    drawerInput.focus();
  }

  if (sel) {
    sel.addEventListener("change", async () => {
      await fetch(base + "/groups/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ group_id: sel.value ? Number(sel.value) : null }),
      });
      location.href = base + "/";
    });
  }

  if (newBtn) newBtn.addEventListener("click", () => openDrawer("create", "Group name (e.g. Study Bros)", "Create group"));
  if (addBtn) addBtn.addEventListener("click", () => openDrawer("invite", "Friend's username (must be approved)", "Add friend"));
  if (drawerCancel) drawerCancel.addEventListener("click", () => { drawer.hidden = true; });

  if (drawerForm) {
    drawerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = drawerInput.value.trim();
      if (!val) return;
      drawerSubmit.disabled = true;
      drawerMsg.hidden = true;
      try {
        if (drawerMode === "create") {
          const r = await fetch(base + "/groups/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: val }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) {
            drawerMsg.textContent = d.error || "Could not create group.";
            drawerMsg.hidden = false;
            return;
          }
          location.href = base + "/?group=" + d.id;
        } else if (drawerMode === "invite") {
          const gid = addBtn.dataset.gid;
          const r = await fetch(base + "/groups/" + gid + "/invite", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: val }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) {
            drawerMsg.textContent = d.error || "Could not add friend.";
            drawerMsg.hidden = false;
            return;
          }
          drawerMsg.textContent = "Added " + d.username + "!";
          drawerMsg.className = "group-drawer-msg ok";
          drawerMsg.hidden = false;
          setTimeout(() => location.reload(), 600);
        }
      } finally {
        drawerSubmit.disabled = false;
      }
    });
  }

  if (invBtn) {
    invBtn.addEventListener("click", async () => {
      const url = location.origin + base + "/join/" + invBtn.dataset.code;
      await navigator.clipboard.writeText(url);
      const old = invBtn.textContent;
      invBtn.textContent = "Copied!";
      setTimeout(() => { invBtn.textContent = old; }, 1500);
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      if (!confirm("Clear all shared items and chat in this group?")) return;
      const r = await fetch(base + "/groups/" + clearBtn.dataset.gid + "/clear", { method: "POST" });
      if (r.ok) location.reload();
      else alert("Failed to clear group");
    });
  }

  if (delBtn) {
    delBtn.addEventListener("click", async () => {
      if (!confirm("Delete this group permanently?")) return;
      const r = await fetch(base + "/groups/" + delBtn.dataset.gid + "/delete", { method: "POST" });
      if (r.ok) location.href = base + "/";
      else alert("Failed to delete group");
    });
  }

  // --- Real-time Walkie-Talkie PTT (Hold T or button) ---
  const cid = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const TARGET_RATE = 16000;
  let playCtx = null;
  let nextPlayTime = 0;
  let onlineList = [];
  let activeSpeaker = "";

  function updatePttStatus() {
    if (!pttStatus) return;
    if (activeSpeaker) {
      pttStatus.textContent = "@" + activeSpeaker + " talking...";
      pttStatus.style.color = "#4ade80";
    } else {
      pttStatus.textContent = "online (" + onlineList.length + "): " + (onlineList.join(", ") || "you");
      pttStatus.style.color = "#888";
    }
  }

  function ensurePlayCtx() {
    if (!playCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) playCtx = new AC();
    }
    if (playCtx && playCtx.state === "suspended") {
      playCtx.resume().catch(() => {});
    }
    return playCtx;
  }

  window.addEventListener("pointerdown", ensurePlayCtx, { passive: true });
  window.addEventListener("keydown", ensurePlayCtx, { passive: true });

  function playPcmB64(b64) {
    const ctx = ensurePlayCtx();
    if (!ctx || ctx.state !== "running") return;
    const bin = atob(b64);
    const len = bin.length >> 1;
    if (!len) return;
    const f32 = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const lo = bin.charCodeAt(i * 2);
      const hi = bin.charCodeAt(i * 2 + 1);
      let s = (hi << 8) | lo;
      if (s >= 0x8000) s -= 0x10000;
      f32[i] = s / 32768;
    }
    const buf = ctx.createBuffer(1, len, TARGET_RATE);
    buf.copyToChannel(f32, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    if (nextPlayTime < now) nextPlayTime = now + 0.02;
    src.start(nextPlayTime);
    nextPlayTime += buf.duration;
  }

  const es = new EventSource(
    base + "/ptt/stream?cid=" + encodeURIComponent(cid) + "&group=" + encodeURIComponent(activeGid || "personal")
  );
  es.addEventListener("presence", (e) => {
    const d = JSON.parse(e.data);
    onlineList = d.online || [];
    updatePttStatus();
  });
  es.addEventListener("talking", (e) => {
    const d = JSON.parse(e.data);
    activeSpeaker = d.talking ? d.user : "";
    updatePttStatus();
  });
  es.addEventListener("audio", (e) => {
    const d = JSON.parse(e.data);
    if (d.audio) playPcmB64(d.audio);
  });

  // Mic capture while holding T or button
  let isTalking = false;
  let micStream = null;
  let micCtx = null;
  let micProc = null;
  let pcmQueue = [];
  let flushTimer = null;

  function downsampleToInt16(input, srcRate) {
    const ratio = srcRate / TARGET_RATE;
    const outLen = Math.floor(input.length / ratio);
    const out = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const s = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  function int16ToB64(arr) {
    const bytes = new Uint8Array(arr.buffer);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function flushPcm() {
    if (!pcmQueue.length) return;
    let total = 0;
    pcmQueue.forEach((a) => { total += a.length; });
    const merged = new Int16Array(total);
    let off = 0;
    pcmQueue.forEach((a) => { merged.set(a, off); off += a.length; });
    pcmQueue = [];
    fetch(base + "/ptt/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cid, group_id: activeGid || null, audio: int16ToB64(merged) }),
    }).catch(() => {});
  }

  async function startTalk() {
    if (isTalking) return;
    isTalking = true;
    ensurePlayCtx();
    if (pttBtn) {
      pttBtn.classList.add("recording");
      pttBtn.textContent = "Talking (release T)";
    }
    fetch(base + "/ptt/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cid, group_id: activeGid || null, talking: true }),
    }).catch(() => {});

    try {
      if (!micStream) {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      if (!isTalking) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      micCtx = new AC();
      const src = micCtx.createMediaStreamSource(micStream);
      micProc = micCtx.createScriptProcessor(4096, 1, 1);
      micProc.onaudioprocess = (ev) => {
        if (!isTalking) return;
        const ch = ev.inputBuffer.getChannelData(0);
        pcmQueue.push(downsampleToInt16(ch, micCtx.sampleRate));
      };
      src.connect(micProc);
      micProc.connect(micCtx.destination);
      flushTimer = setInterval(flushPcm, 180);
    } catch (err) {
      stopTalk();
      alert("Microphone permission needed for Push-to-Talk.");
    }
  }

  function stopTalk() {
    if (!isTalking) return;
    isTalking = false;
    clearInterval(flushTimer);
    flushTimer = null;
    flushPcm();
    if (micProc) { micProc.disconnect(); micProc = null; }
    if (micCtx) { micCtx.close().catch(() => {}); micCtx = null; }
    if (pttBtn) {
      pttBtn.classList.remove("recording");
      pttBtn.textContent = "Hold [T] to talk";
    }
    fetch(base + "/ptt/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cid, group_id: activeGid || null, talking: false }),
    }).catch(() => {});
  }

  if (pttBtn) {
    pttBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); startTalk(); });
    window.addEventListener("pointerup", stopTalk);
    window.addEventListener("pointercancel", stopTalk);
  }

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const tag = (e.target?.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (e.key === "t" || e.key === "T") {
      e.preventDefault();
      startTalk();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === "t" || e.key === "T") stopTalk();
  });
  window.addEventListener("blur", stopTalk);
})();
