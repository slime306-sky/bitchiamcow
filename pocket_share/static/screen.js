const screenPanel = document.querySelector("#screen");
if (screenPanel) {
  const apiBase = screenPanel.dataset.base;
  const stage = document.querySelector("#screen-stage");
  const video = document.querySelector("#screen-video");
  const statusEl = document.querySelector("#screen-status");
  const shareBtn = document.querySelector("#screen-share-btn");
  const watchBtn = document.querySelector("#screen-watch-btn");
  const fullscreenBtn = document.querySelector("#screen-fullscreen-btn");
  const stopBtn = document.querySelector("#screen-stop-btn");
  const banner = document.querySelector("#screen-banner");
  const bannerText = document.querySelector("#screen-banner-text");
  const bannerWatchBtn = document.querySelector("#screen-banner-watch");
  const screenTabBtn = document.querySelector('.composer .switch [aria-controls="screen"]');

  const peerId = crypto.randomUUID();
  const rtcConfig = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

  let mode = "idle"; // "idle" | "hosting" | "watching"
  let sessionId = null;
  let hostPeerId = null;
  let activeSession = null;
  let localStream = null;
  let viewerPeers = new Map(); // viewerPeerId -> { pc, pendingIce: [] }
  let viewerPc = null;
  let viewerPendingIce = [];
  let lastSignalId = 0;
  let signalTimer = null;
  let heartbeatTimer = null;
  let statusTimer = null;
  let signalPolling = false;
  let statusPolling = false;

  function getDisplayName() {
    const chatName = document.querySelector("#chat-name")?.value.trim();
    if (chatName) return chatName.slice(0, 32);
    try {
      const saved = localStorage.getItem("share-chat-name")?.trim();
      if (saved) return saved.slice(0, 32);
    } catch {}
    return "Guest " + peerId.slice(0, 4);
  }

  function setTabIndicator(live) {
    if (!screenTabBtn) return;
    screenTabBtn.textContent = live ? "Screen ●" : "Screen";
  }

  function updateControls() {
    const hosting = mode === "hosting";
    const watching = mode === "watching";
    const hasRemote = Boolean(activeSession && activeSession.host_peer_id !== peerId);

    shareBtn.hidden = hosting || watching || hasRemote;
    watchBtn.hidden = hosting || watching || !hasRemote;
    stopBtn.hidden = !(hosting || watching);
    stopBtn.textContent = hosting ? "Stop sharing" : "Leave";
    fullscreenBtn.hidden = !(hosting || watching);
    stage.hidden = !(hosting || watching);

    if (hasRemote && mode === "idle" && screenPanel.hidden) {
      banner.hidden = false;
      bannerText.textContent = `${activeSession.name} is sharing their screen.`;
    } else {
      banner.hidden = true;
    }

    setTabIndicator(hosting || watching || Boolean(activeSession));
  }

  async function postJson(path, body) {
    const response = await fetch(apiBase + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    return response;
  }

  async function sendSignal(toPeer, kind, payload) {
    if (!sessionId) return;
    await postJson("/signal", {
      session_id: sessionId,
      from_peer: peerId,
      to_peer: toPeer,
      kind,
      payload: JSON.stringify(payload ?? {}),
    });
  }

  function clearTimers() {
    if (signalTimer) {
      clearTimeout(signalTimer);
      signalTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function closeViewerPc() {
    if (viewerPc) {
      viewerPc.onicecandidate = null;
      viewerPc.ontrack = null;
      viewerPc.oniceconnectionstatechange = null;
      viewerPc.close();
      viewerPc = null;
    }
    viewerPendingIce = [];
  }

  function closeHostPeer(remotePeerId) {
    const entry = viewerPeers.get(remotePeerId);
    if (!entry) return;
    entry.pc.onicecandidate = null;
    entry.pc.oniceconnectionstatechange = null;
    entry.pc.close();
    viewerPeers.delete(remotePeerId);
    if (mode === "hosting") {
      const count = viewerPeers.size;
      statusEl.textContent = count
        ? `Sharing live · ${count} viewer${count === 1 ? "" : "s"}`
        : "Sharing live · Waiting for viewers…";
    }
  }

  function resetVideo() {
    video.srcObject = null;
    video.muted = true;
    video.controls = false;
  }

  async function stopAll(notifyServer = true, message = "") {
    const prevMode = mode;
    const prevSessionId = sessionId;
    const prevHostPeerId = hostPeerId;

    mode = "idle";
    clearTimers();
    lastSignalId = 0;

    if (prevMode === "hosting") {
      for (const id of [...viewerPeers.keys()]) {
        if (notifyServer && prevSessionId) {
          postJson("/signal", {
            session_id: prevSessionId,
            from_peer: peerId,
            to_peer: id,
            kind: "leave",
            payload: "{}",
          }).catch(() => {});
        }
        closeHostPeer(id);
      }
      if (localStream) {
        for (const track of localStream.getTracks()) track.stop();
        localStream = null;
      }
      if (notifyServer && prevSessionId) {
        postJson("/stop", { session_id: prevSessionId, peer_id: peerId }).catch(() => {});
      }
      activeSession = null;
    } else if (prevMode === "watching") {
      if (notifyServer && prevSessionId && prevHostPeerId) {
        postJson("/signal", {
          session_id: prevSessionId,
          from_peer: peerId,
          to_peer: prevHostPeerId,
          kind: "leave",
          payload: "{}",
        }).catch(() => {});
      }
      closeViewerPc();
    }

    sessionId = null;
    hostPeerId = null;
    resetVideo();
    statusEl.textContent = message || "Share your screen live with everyone on this link.";
    updateControls();
    refreshScreenStatus();
  }

  function scheduleSignalPoll(delayMs) {
    if (mode === "idle") return;
    if (signalTimer) clearTimeout(signalTimer);
    signalTimer = setTimeout(pollSignals, delayMs);
  }

  async function handleHostSignal(sig) {
    const remotePeer = sig.from_peer;
    const payload = JSON.parse(sig.payload || "{}");

    if (sig.kind === "join") {
      closeHostPeer(remotePeer);
      const pc = new RTCPeerConnection(rtcConfig);
      const entry = { pc, pendingIce: [] };
      viewerPeers.set(remotePeer, entry);

      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }

      pc.onicecandidate = event => {
        if (event.candidate) {
          sendSignal(remotePeer, "ice", event.candidate).catch(() => {});
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "failed" || pc.iceConnectionState === "closed") {
          closeHostPeer(remotePeer);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal(remotePeer, "offer", pc.localDescription);
      const count = viewerPeers.size;
      statusEl.textContent = `Sharing live · ${count} viewer${count === 1 ? "" : "s"}`;
    } else if (sig.kind === "answer") {
      const entry = viewerPeers.get(remotePeer);
      if (!entry) return;
      await entry.pc.setRemoteDescription(new RTCSessionDescription(payload));
      for (const ice of entry.pendingIce) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(ice));
      }
      entry.pendingIce = [];
    } else if (sig.kind === "ice") {
      const entry = viewerPeers.get(remotePeer);
      if (!entry) return;
      if (entry.pc.remoteDescription) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(payload));
      } else {
        entry.pendingIce.push(payload);
      }
    } else if (sig.kind === "leave") {
      closeHostPeer(remotePeer);
    }
  }

  async function handleViewerSignal(sig) {
    const payload = JSON.parse(sig.payload || "{}");

    if (sig.kind === "offer") {
      closeViewerPc();
      const pc = new RTCPeerConnection(rtcConfig);
      viewerPc = pc;

      pc.ontrack = event => {
        if (event.streams && event.streams[0]) {
          video.srcObject = event.streams[0];
          video.muted = false;
          video.controls = true;
          video.play().catch(() => {});
          statusEl.textContent = `Watching ${activeSession?.name || "screen share"}`;
        }
      };

      pc.onicecandidate = event => {
        if (event.candidate && hostPeerId) {
          sendSignal(hostPeerId, "ice", event.candidate).catch(() => {});
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          statusEl.textContent = `Watching ${activeSession?.name || "screen share"}`;
        } else if (pc.iceConnectionState === "failed") {
          statusEl.textContent = "Connection lost. Click Leave and try again.";
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(payload));
      for (const ice of viewerPendingIce) {
        await pc.addIceCandidate(new RTCIceCandidate(ice));
      }
      viewerPendingIce = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal(sig.from_peer, "answer", pc.localDescription);
    } else if (sig.kind === "ice") {
      if (viewerPc && viewerPc.remoteDescription) {
        await viewerPc.addIceCandidate(new RTCIceCandidate(payload));
      } else {
        viewerPendingIce.push(payload);
      }
    } else if (sig.kind === "leave") {
      await stopAll(false, "Screen share ended.");
    }
  }

  async function pollSignals() {
    if (mode === "idle" || !sessionId || signalPolling) return;
    signalPolling = true;
    try {
      const params = new URLSearchParams({
        session_id: sessionId,
        peer_id: peerId,
        after_id: String(lastSignalId),
      });
      const response = await fetch(`${apiBase}/signals?${params}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data.active) {
        await stopAll(false, "Screen share ended.");
        return;
      }
      for (const sig of data.signals || []) {
        lastSignalId = Math.max(lastSignalId, sig.id);
        if (mode === "hosting") {
          await handleHostSignal(sig);
        } else if (mode === "watching") {
          await handleViewerSignal(sig);
        }
      }
    } catch {
      // Retry on next poll.
    } finally {
      signalPolling = false;
      if (mode !== "idle") {
        const connected = mode === "watching" && viewerPc &&
          (viewerPc.iceConnectionState === "connected" || viewerPc.iceConnectionState === "completed");
        scheduleSignalPoll(connected ? 2000 : 650);
      }
    }
  }

  async function startSharing() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      statusEl.textContent = "Screen sharing requires HTTPS (or localhost) in a supported browser.";
      return;
    }
    shareBtn.disabled = true;
    try {
      localStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    } catch {
      shareBtn.disabled = false;
      statusEl.textContent = "Screen share cancelled.";
      return;
    }

    try {
      const response = await postJson("/start", { peer_id: peerId, name: getDisplayName() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        for (const track of localStream.getTracks()) track.stop();
        localStream = null;
        statusEl.textContent = data.error || "Could not start screen share.";
        return;
      }
      mode = "hosting";
      sessionId = data.session_id;
      hostPeerId = peerId;
      lastSignalId = 0;

      video.srcObject = localStream;
      video.muted = true;
      video.controls = false;
      video.play().catch(() => {});

      const [videoTrack] = localStream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener("ended", () => {
          if (mode === "hosting") stopAll(true, "Screen share stopped.");
        });
      }

      heartbeatTimer = setInterval(() => {
        if (mode !== "hosting" || !sessionId) return;
        postJson("/heartbeat", { session_id: sessionId, peer_id: peerId }).catch(() => {});
      }, 4000);

      statusEl.textContent = "Sharing live · Waiting for viewers…";
      updateControls();
      scheduleSignalPoll(400);
    } catch {
      if (localStream) {
        for (const track of localStream.getTracks()) track.stop();
        localStream = null;
      }
      statusEl.textContent = "Could not start screen share. Try again.";
    } finally {
      shareBtn.disabled = false;
    }
  }

  async function startWatching(session) {
    if (!session || !session.active) {
      statusEl.textContent = "No active screen share right now.";
      return;
    }
    mode = "watching";
    sessionId = session.session_id;
    hostPeerId = session.host_peer_id;
    lastSignalId = 0;
    statusEl.textContent = `Connecting to ${session.name}…`;
    updateControls();

    try {
      await sendSignal(hostPeerId, "join", {});
      scheduleSignalPoll(350);
    } catch {
      await stopAll(false, "Could not connect to screen share.");
    }
  }

  async function refreshScreenStatus() {
    if (document.hidden || statusPolling || mode === "hosting") return;
    statusPolling = true;
    try {
      const response = await fetch(`${apiBase}/status`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) return;
      const data = await response.json();
      activeSession = data.active ? data : null;
      if (mode === "watching" && (!data.active || data.session_id !== sessionId)) {
        await stopAll(false, "Screen share ended.");
        return;
      }
      if (mode === "idle") {
        if (activeSession) {
          statusEl.textContent = `${activeSession.name} is sharing their screen.`;
        } else {
          statusEl.textContent = "Share your screen live with everyone on this link.";
        }
      }
      updateControls();
    } catch {
      // Ignore transient network errors.
    } finally {
      statusPolling = false;
    }
  }

  shareBtn.addEventListener("click", startSharing);
  watchBtn.addEventListener("click", () => startWatching(activeSession));
  stopBtn.addEventListener("click", () => stopAll(true, "Stopped."));
  fullscreenBtn.addEventListener("click", () => {
    if (video.requestFullscreen) video.requestFullscreen().catch(() => {});
  });
  bannerWatchBtn.addEventListener("click", () => {
    screenTabBtn?.click();
    if (activeSession && mode === "idle") {
      startWatching(activeSession);
    }
  });
  screenTabBtn?.addEventListener("click", updateControls);

  window.addEventListener("pagehide", () => {
    if (mode === "hosting" && sessionId) {
      navigator.sendBeacon(
        `${apiBase}/stop`,
        new Blob([JSON.stringify({ session_id: sessionId, peer_id: peerId })], { type: "application/json" })
      );
    } else if (mode === "watching" && sessionId && hostPeerId) {
      navigator.sendBeacon(
        `${apiBase}/signal`,
        new Blob(
          [JSON.stringify({ session_id: sessionId, from_peer: peerId, to_peer: hostPeerId, kind: "leave", payload: "{}" })],
          { type: "application/json" }
        )
      );
    }
  });

  document.addEventListener("visibilitychange", refreshScreenStatus);
  refreshScreenStatus();
  statusTimer = setInterval(refreshScreenStatus, 2500);
}
