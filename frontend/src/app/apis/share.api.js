import axiosClient, { SHARE_BASE } from "./axiosClient";

export const itemUrl = (id, preview = false) =>
  `${SHARE_BASE}/item/${id}${preview ? "?preview=1" : ""}`;

export const inviteUrl = (code) => `${window.location.origin}${SHARE_BASE}/join/${code}`;

export const getShareState = ({ before, group } = {}) =>
  axiosClient.get("/api/state", {
    params: {
      ...(before ? { before } : {}),
      ...(group ? { group } : {}),
    },
    skipErrorToast: true,
  });

export const fetchFullTextItem = (id) =>
  axiosClient.get(`/item/${id}`, {
    responseType: "text",
    headers: { Accept: "text/plain" },
  });

export const uploadFileItem = ({ file, onProgress }) => {
  const form = new FormData();
  form.append("file", file);
  return axiosClient.post("/add", form, {
    onUploadProgress: (e) => {
      if (e.total && onProgress) onProgress(Math.round((e.loaded * 100) / e.total));
    },
  });
};

export const shareTextItem = ({ note }) => {
  const form = new FormData();
  form.append("note", note);
  return axiosClient.post("/add", form);
};

export const removeItem = (itemId) => axiosClient.post(`/item/${itemId}/remove`);

export const getChatMessages = () =>
  axiosClient.get("/chat", { skipErrorToast: true });

export const sendChatMessage = ({ name, body, requestId }) =>
  axiosClient.post("/chat", { name, body, request_id: requestId });

export const removeChatMessage = (messageId) =>
  axiosClient.post(`/chat/${messageId}/remove`);

export const createGroup = ({ name }) =>
  axiosClient.post("/groups/create", { name }, { skipErrorToast: true });

export const inviteFriend = ({ groupId, username }) =>
  axiosClient.post(`/groups/${groupId}/invite`, { username }, { skipErrorToast: true });

export const switchGroup = (groupId) =>
  axiosClient.post("/groups/switch", { group_id: groupId || null });

export const clearGroup = (groupId) =>
  axiosClient.post(`/groups/${groupId}/clear`);

export const deleteGroup = (groupId) =>
  axiosClient.post(`/groups/${groupId}/delete`);

export const sendPttAudio = ({ cid, groupId, audio }) =>
  axiosClient.post("/ptt/send", { cid, group_id: groupId || null, audio }, { skipErrorToast: true });

export const sendPttState = ({ cid, groupId, talking }) =>
  axiosClient.post("/ptt/state", { cid, group_id: groupId || null, talking }, { skipErrorToast: true });

export const getScreenStatus = () =>
  axiosClient.get("/screen/status", { skipErrorToast: true });

export const startScreenSession = ({ peerId, name }) =>
  axiosClient.post("/screen/start", { peer_id: peerId, name }, { skipErrorToast: true });

export const heartbeatScreenSession = ({ sessionId, peerId }) =>
  axiosClient.post("/screen/heartbeat", { session_id: sessionId, peer_id: peerId }, { skipErrorToast: true });

export const stopScreenSession = ({ sessionId, peerId }) =>
  axiosClient.post("/screen/stop", { session_id: sessionId, peer_id: peerId }, { skipErrorToast: true });

export const sendScreenSignal = ({ sessionId, fromPeer, toPeer, kind, payload }) =>
  axiosClient.post(
    "/screen/signal",
    {
      session_id: sessionId,
      from_peer: fromPeer,
      to_peer: toPeer,
      kind,
      payload: JSON.stringify(payload ?? {}),
    },
    { skipErrorToast: true },
  );

export const pollScreenSignals = ({ sessionId, peerId, afterId }) =>
  axiosClient.get("/screen/signals", {
    params: { session_id: sessionId, peer_id: peerId, after_id: afterId },
    skipErrorToast: true,
  });
