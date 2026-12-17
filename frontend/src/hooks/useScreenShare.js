import { useCallback, useEffect, useRef, useState } from "react";
import { SHARE_BASE } from "@/app/apis/axiosClient";
import {
  getScreenStatus,
  heartbeatScreenSession,
  pollScreenSignals,
  sendScreenSignal,
  startScreenSession,
  stopScreenSession,
} from "@/app/apis";

const RTC_CONFIG = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

export function useScreenShare(currentUser) {
  const [mode, setMode] = useState("idle"); // "idle" | "hosting" | "watching"
  const [activeSession, setActiveSession] = useState(null);
  const [statusText, setStatusText] = useState("Share your screen live with everyone on this link.");
  const [starting, setStarting] = useState(false);

  const [peerId] = useState(() => crypto.randomUUID());
  const videoElRef = useRef(null);
  const modeRef = useRef("idle");
  const sessionIdRef = useRef(null);
  const hostPeerIdRef = useRef(null);
  const activeSessionRef = useRef(null);
  const localStreamRef = useRef(null);
  const viewerPeersRef = useRef(new Map());
  const viewerPcRef = useRef(null);
  const viewerPendingIceRef = useRef([]);
  const lastSignalIdRef = useRef(0);
  const signalTimerRef = useRef(null);
  const heartbeatTimerRef = useRef(null);
  const signalPollingRef = useRef(false);
  const statusPollingRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (signalTimerRef.current) {
      clearTimeout(signalTimerRef.current);
      signalTimerRef.current = null;
    }
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const closeViewerPc = useCallback(() => {
    const pc = viewerPcRef.current;
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.oniceconnectionstatechange = null;
      pc.close();
      viewerPcRef.current = null;
    }
    viewerPendingIceRef.current = [];
  }, []);

  const closeHostPeer = useCallback((remotePeerId) => {
    const entry = viewerPeersRef.current.get(remotePeerId);
    if (!entry) return;
    entry.pc.onicecandidate = null;
    entry.pc.oniceconnectionstatechange = null;
    entry.pc.close();
    viewerPeersRef.current.delete(remotePeerId);
    if (modeRef.current === "hosting") {
      const count = viewerPeersRef.current.size;
      setStatusText(
        count ? `Sharing live · ${count} viewer${count === 1 ? "" : "s"}` : "Sharing live · Waiting for viewers…",
      );
    }
  }, []);

  const setVideoElement = useCallback((el) => {
    videoElRef.current = el;
  }, []);

  const resetVideo = useCallback(() => {
    const v = videoElRef.current;
    if (!v) return;
    v.srcObject = null;
    v.muted = true;
    v.controls = false;
  }, []);

  const refreshStatus = useCallback(async () => {
    if (document.hidden || statusPollingRef.current || modeRef.current === "hosting") return;
    statusPollingRef.current = true;
    try {
      const data = await getScreenStatus();
      const next = data?.active ? data : null;
      activeSessionRef.current = next;
      setActiveSession(next);
      if (modeRef.current === "watching" && (!data?.active || data.session_id !== sessionIdRef.current)) {
        // Host ended session.
        modeRef.current = "idle";
        setMode("idle");
        clearTimers();
        closeViewerPc();
        sessionIdRef.current = null;
        hostPeerIdRef.current = null;
        lastSignalIdRef.current = 0;
        resetVideo();
        setStatusText("Screen share ended.");
        return;
      }
      if (modeRef.current === "idle") {
        setStatusText(
          next
            ? `${next.name} is sharing their screen.`
            : "Share your screen live with everyone on this link.",
        );
      }
    } catch {
      // ignore transient network errors
    } finally {
      statusPollingRef.current = false;
    }
  }, [clearTimers, closeViewerPc, resetVideo]);

  const stopAll = useCallback(
    async (notifyServer = true, message = "") => {
      const prevMode = modeRef.current;
      const prevSessionId = sessionIdRef.current;
      const prevHostPeerId = hostPeerIdRef.current;

      modeRef.current = "idle";
      setMode("idle");
      clearTimers();
      lastSignalIdRef.current = 0;

      if (prevMode === "hosting") {
        for (const id of [...viewerPeersRef.current.keys()]) {
          if (notifyServer && prevSessionId) {
            sendScreenSignal({
              sessionId: prevSessionId,
              fromPeer: peerId,
              toPeer: id,
              kind: "leave",
              payload: {},
            }).catch(() => {});
          }
          closeHostPeer(id);
        }
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((t) => t.stop());
          localStreamRef.current = null;
        }
        if (notifyServer && prevSessionId) {
          stopScreenSession({ sessionId: prevSessionId, peerId }).catch(() => {});
        }
        activeSessionRef.current = null;
        setActiveSession(null);
      } else if (prevMode === "watching") {
        if (notifyServer && prevSessionId && prevHostPeerId) {
          sendScreenSignal({
            sessionId: prevSessionId,
            fromPeer: peerId,
            toPeer: prevHostPeerId,
            kind: "leave",
            payload: {},
          }).catch(() => {});
        }
        closeViewerPc();
      }

      sessionIdRef.current = null;
      hostPeerIdRef.current = null;
      resetVideo();
      setStatusText(message || "Share your screen live with everyone on this link.");
      refreshStatus();
    },
    [clearTimers, closeHostPeer, closeViewerPc, peerId, refreshStatus, resetVideo],
  );

  const handleHostSignal = useCallback(
    async (sig) => {
      const remotePeer = sig.from_peer;
      const payload = JSON.parse(sig.payload || "{}");
      if (sig.kind === "join" && localStreamRef.current) {
        closeHostPeer(remotePeer);
        const pc = new RTCPeerConnection(RTC_CONFIG);
        viewerPeersRef.current.set(remotePeer, { pc, pendingIce: [] });
        localStreamRef.current.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current));
        pc.onicecandidate = (ev) => {
          if (ev.candidate && sessionIdRef.current) {
            sendScreenSignal({
              sessionId: sessionIdRef.current,
              fromPeer: peerId,
              toPeer: remotePeer,
              kind: "ice",
              payload: ev.candidate,
            }).catch(() => {});
          }
        };
        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === "failed" || pc.iceConnectionState === "closed") {
            closeHostPeer(remotePeer);
          }
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendScreenSignal({
          sessionId: sessionIdRef.current,
          fromPeer: peerId,
          toPeer: remotePeer,
          kind: "offer",
          payload: pc.localDescription,
        });
        const count = viewerPeersRef.current.size;
        setStatusText(`Sharing live · ${count} viewer${count === 1 ? "" : "s"}`);
      } else if (sig.kind === "answer") {
        const entry = viewerPeersRef.current.get(remotePeer);
        if (!entry) return;
        await entry.pc.setRemoteDescription(new RTCSessionDescription(payload));
        for (const ice of entry.pendingIce) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(ice));
        }
        entry.pendingIce = [];
      } else if (sig.kind === "ice") {
        const entry = viewerPeersRef.current.get(remotePeer);
        if (!entry) return;
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(payload));
        } else {
          entry.pendingIce.push(payload);
        }
      } else if (sig.kind === "leave") {
        closeHostPeer(remotePeer);
      }
    },
    [closeHostPeer, peerId],
  );

  const handleViewerSignal = useCallback(
    async (sig) => {
      const payload = JSON.parse(sig.payload || "{}");
      if (sig.kind === "offer") {
        closeViewerPc();
        const pc = new RTCPeerConnection(RTC_CONFIG);
        viewerPcRef.current = pc;
        pc.ontrack = (ev) => {
          if (ev.streams?.[0] && videoElRef.current) {
            videoElRef.current.srcObject = ev.streams[0];
            videoElRef.current.muted = false;
            videoElRef.current.controls = true;
            videoElRef.current.play().catch(() => {});
            setStatusText(`Watching ${activeSessionRef.current?.name || "screen share"}`);
          }
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate && hostPeerIdRef.current && sessionIdRef.current) {
            sendScreenSignal({
              sessionId: sessionIdRef.current,
              fromPeer: peerId,
              toPeer: hostPeerIdRef.current,
              kind: "ice",
              payload: ev.candidate,
            }).catch(() => {});
          }
        };
        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
            setStatusText(`Watching ${activeSessionRef.current?.name || "screen share"}`);
          } else if (pc.iceConnectionState === "failed") {
            setStatusText("Connection lost. Click Leave and try again.");
          }
        };
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        for (const ice of viewerPendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(ice));
        }
        viewerPendingIceRef.current = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendScreenSignal({
          sessionId: sessionIdRef.current,
          fromPeer: peerId,
          toPeer: sig.from_peer,
          kind: "answer",
          payload: pc.localDescription,
        });
      } else if (sig.kind === "ice") {
        if (viewerPcRef.current?.remoteDescription) {
          await viewerPcRef.current.addIceCandidate(new RTCIceCandidate(payload));
        } else {
          viewerPendingIceRef.current.push(payload);
        }
      } else if (sig.kind === "leave") {
        await stopAll(false, "Screen share ended.");
      }
    },
    [closeViewerPc, peerId, stopAll],
  );

  const pollSignalsRef = useRef(null);
  const scheduleSignalPoll = useCallback((delayMs) => {
    if (modeRef.current === "idle") return;
    if (signalTimerRef.current) clearTimeout(signalTimerRef.current);
    signalTimerRef.current = setTimeout(() => pollSignalsRef.current?.(), delayMs);
  }, []);

  useEffect(() => {
    pollSignalsRef.current = async () => {
      if (modeRef.current === "idle" || !sessionIdRef.current || signalPollingRef.current) return;
      signalPollingRef.current = true;
      try {
        const data = await pollScreenSignals({
          sessionId: sessionIdRef.current,
          peerId,
          afterId: lastSignalIdRef.current,
        });
        if (!data?.active) {
          await stopAll(false, "Screen share ended.");
          return;
        }
        for (const sig of data.signals || []) {
          lastSignalIdRef.current = Math.max(lastSignalIdRef.current, sig.id);
          if (modeRef.current === "hosting") await handleHostSignal(sig);
          else if (modeRef.current === "watching") await handleViewerSignal(sig);
        }
      } catch {
        // retry on next tick
      } finally {
        signalPollingRef.current = false;
        if (modeRef.current !== "idle") {
          const connected =
            modeRef.current === "watching" &&
            viewerPcRef.current &&
            (viewerPcRef.current.iceConnectionState === "connected" ||
              viewerPcRef.current.iceConnectionState === "completed");
          scheduleSignalPoll(connected ? 2000 : 650);
        }
      }
    };
  }, [handleHostSignal, handleViewerSignal, peerId, scheduleSignalPoll, stopAll]);

  const startSharing = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStatusText("Screen sharing requires HTTPS (or localhost) in a supported browser.");
      return;
    }
    setStarting(true);
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    } catch {
      setStarting(false);
      setStatusText("Screen share cancelled.");
      return;
    }

    try {
      const displayName = (currentUser || `Guest ${peerId.slice(0, 4)}`).slice(0, 32);
      const data = await startScreenSession({ peerId, name: displayName });
      localStreamRef.current = stream;
      modeRef.current = "hosting";
      setMode("hosting");
      sessionIdRef.current = data.session_id;
      hostPeerIdRef.current = peerId;
      lastSignalIdRef.current = 0;

      if (videoElRef.current) {
        videoElRef.current.srcObject = stream;
        videoElRef.current.muted = true;
        videoElRef.current.controls = false;
        videoElRef.current.play().catch(() => {});
      }

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener("ended", () => {
          if (modeRef.current === "hosting") stopAll(true, "Screen share stopped.");
        });
      }

      heartbeatTimerRef.current = setInterval(() => {
        if (modeRef.current !== "hosting" || !sessionIdRef.current) return;
        heartbeatScreenSession({ sessionId: sessionIdRef.current, peerId }).catch(() => {});
      }, 4000);

      setStatusText("Sharing live · Waiting for viewers…");
      scheduleSignalPoll(400);
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      setStatusText(err?.message || "Could not start screen share.");
    } finally {
      setStarting(false);
    }
  }, [currentUser, peerId, scheduleSignalPoll, stopAll]);

  const startWatching = useCallback(
    async (session = activeSessionRef.current) => {
      if (!session?.active) {
        setStatusText("No active screen share right now.");
        return;
      }
      modeRef.current = "watching";
      setMode("watching");
      sessionIdRef.current = session.session_id;
      hostPeerIdRef.current = session.host_peer_id;
      lastSignalIdRef.current = 0;
      setStatusText(`Connecting to ${session.name}…`);
      try {
        await sendScreenSignal({
          sessionId: session.session_id,
          fromPeer: peerId,
          toPeer: session.host_peer_id,
          kind: "join",
          payload: {},
        });
        scheduleSignalPoll(350);
      } catch {
        await stopAll(false, "Could not connect to screen share.");
      }
    },
    [peerId, scheduleSignalPoll, stopAll],
  );

  const requestFullscreen = useCallback(() => {
    videoElRef.current?.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      refreshStatus();
    });
    const timer = setInterval(refreshStatus, 2500);
    const onVisibility = () => refreshStatus();
    const onPageHide = () => {
      if (modeRef.current === "hosting" && sessionIdRef.current) {
        navigator.sendBeacon(
          `${SHARE_BASE}/screen/stop`,
          new Blob([JSON.stringify({ session_id: sessionIdRef.current, peer_id: peerId })], {
            type: "application/json",
          }),
        );
      } else if (modeRef.current === "watching" && sessionIdRef.current && hostPeerIdRef.current) {
        navigator.sendBeacon(
          `${SHARE_BASE}/screen/signal`,
          new Blob(
            [
              JSON.stringify({
                session_id: sessionIdRef.current,
                from_peer: peerId,
                to_peer: hostPeerIdRef.current,
                kind: "leave",
                payload: "{}",
              }),
            ],
            { type: "application/json" },
          ),
        );
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      clearTimers();
    };
  }, [clearTimers, peerId, refreshStatus]);

  const hasRemoteSession = Boolean(activeSession && activeSession.host_peer_id !== peerId);

  return {
    setVideoElement,
    mode,
    activeSession,
    hasRemoteSession,
    statusText,
    starting,
    startSharing,
    startWatching,
    stopAll,
    requestFullscreen,
  };
}
