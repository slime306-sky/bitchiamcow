import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { SHARE_BASE } from "@/app/apis/axiosClient";
import { sendPttAudio, sendPttState } from "@/app/apis";

const TARGET_RATE = 16000;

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

export function usePtt(activeGroupId) {
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [activeSpeaker, setActiveSpeaker] = useState("");
  const [isTalking, setIsTalking] = useState(false);

  const [cid] = useState(() => `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
  const groupIdRef = useRef(activeGroupId);
  const talkingRef = useRef(false);
  const playCtxRef = useRef(null);
  const nextPlayTimeRef = useRef(0);
  const micStreamRef = useRef(null);
  const micCtxRef = useRef(null);
  const micProcRef = useRef(null);
  const pcmQueueRef = useRef([]);
  const flushTimerRef = useRef(null);

  useEffect(() => {
    groupIdRef.current = activeGroupId;
  }, [activeGroupId]);

  const ensurePlayCtx = useCallback(() => {
    if (!playCtxRef.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) playCtxRef.current = new AC();
    }
    if (playCtxRef.current?.state === "suspended") {
      playCtxRef.current.resume().catch(() => {});
    }
    return playCtxRef.current;
  }, []);

  const playPcmB64 = useCallback(
    (b64) => {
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
      if (nextPlayTimeRef.current < now) nextPlayTimeRef.current = now + 0.02;
      src.start(nextPlayTimeRef.current);
      nextPlayTimeRef.current += buf.duration;
    },
    [ensurePlayCtx],
  );

  const flushPcm = useCallback(() => {
    const queue = pcmQueueRef.current;
    if (!queue.length) return;
    let total = 0;
    queue.forEach((a) => {
      total += a.length;
    });
    const merged = new Int16Array(total);
    let off = 0;
    queue.forEach((a) => {
      merged.set(a, off);
      off += a.length;
    });
    pcmQueueRef.current = [];
    sendPttAudio({
      cid,
      groupId: groupIdRef.current || null,
      audio: int16ToB64(merged),
    }).catch(() => {});
  }, [cid]);

  const stopTalk = useCallback(() => {
    if (!talkingRef.current) return;
    talkingRef.current = false;
    setIsTalking(false);
    if (flushTimerRef.current) {
      clearInterval(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    flushPcm();
    if (micProcRef.current) {
      micProcRef.current.disconnect();
      micProcRef.current = null;
    }
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    sendPttState({
      cid,
      groupId: groupIdRef.current || null,
      talking: false,
    }).catch(() => {});
  }, [cid, flushPcm]);

  const startTalk = useCallback(async () => {
    if (talkingRef.current) return;
    talkingRef.current = true;
    setIsTalking(true);
    ensurePlayCtx();
    sendPttState({
      cid,
      groupId: groupIdRef.current || null,
      talking: true,
    }).catch(() => {});

    try {
      if (!micStreamRef.current) {
        micStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      if (!talkingRef.current) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(micStreamRef.current);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      micProcRef.current = proc;
      proc.onaudioprocess = (ev) => {
        if (!talkingRef.current) return;
        const ch = ev.inputBuffer.getChannelData(0);
        pcmQueueRef.current.push(downsampleToInt16(ch, ctx.sampleRate));
      };
      src.connect(proc);
      proc.connect(ctx.destination);
      flushTimerRef.current = setInterval(flushPcm, 180);
    } catch {
      stopTalk();
      toast.error("Microphone permission is needed for Push-to-Talk.");
    }
  }, [cid, ensurePlayCtx, flushPcm, stopTalk]);

  // SSE presence + live audio subscription per room.
  useEffect(() => {
    const groupParam = activeGroupId ? String(activeGroupId) : "personal";
    const es = new EventSource(
      `${SHARE_BASE}/ptt/stream?cid=${encodeURIComponent(cid)}&group=${encodeURIComponent(groupParam)}`,
    );

    const onPresence = (e) => {
      try {
        const d = JSON.parse(e.data);
        setOnlineUsers(d.online || []);
      } catch {
        // ignore malformed event
      }
    };
    const onTalking = (e) => {
      try {
        const d = JSON.parse(e.data);
        setActiveSpeaker(d.talking ? d.user || "" : "");
      } catch {
        // ignore
      }
    };
    const onAudio = (e) => {
      try {
        const d = JSON.parse(e.data);
        if (d.audio) playPcmB64(d.audio);
      } catch {
        // ignore
      }
    };

    es.addEventListener("presence", onPresence);
    es.addEventListener("talking", onTalking);
    es.addEventListener("audio", onAudio);

    return () => {
      es.close();
      setActiveSpeaker("");
    };
  }, [activeGroupId, cid, playPcmB64]);

  // Global unlock + Hold [T] keyboard shortcut + blur/pointerup safety.
  useEffect(() => {
    const onKeyDown = (e) => {
      ensurePlayCtx();
      if (e.repeat) return;
      const tag = (e.target?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
      if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        startTalk();
      }
    };
    const onKeyUp = (e) => {
      if (e.key === "t" || e.key === "T") stopTalk();
    };

    window.addEventListener("pointerdown", ensurePlayCtx, { passive: true });
    window.addEventListener("pointerup", stopTalk);
    window.addEventListener("pointercancel", stopTalk);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", stopTalk);

    return () => {
      stopTalk();
      window.removeEventListener("pointerdown", ensurePlayCtx);
      window.removeEventListener("pointerup", stopTalk);
      window.removeEventListener("pointercancel", stopTalk);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", stopTalk);
    };
  }, [ensurePlayCtx, startTalk, stopTalk]);

  return { onlineUsers, activeSpeaker, isTalking, startTalk, stopTalk };
}
