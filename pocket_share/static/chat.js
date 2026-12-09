const chatForm = document.querySelector("#chat-form");
const historyBox = document.querySelector("#messages");
const chatStatus = document.querySelector("#chat-status");
const nameInput = chatForm.elements.name;
const messageInput = chatForm.elements.body;
let nickname = "";
try { nickname = localStorage.getItem("share-chat-name") || ""; } catch {}
nameInput.value = nickname || "Guest " + crypto.randomUUID().slice(0, 4);

function messageNode(message) {
  const line = document.createElement("div");
  line.className = "chat-line";
  line.dataset.id = message.id;
  line.dataset.mine = String(message.mine);
  const byline = document.createElement("div");
  byline.className = "chat-byline";
  const name = document.createElement("strong");
  name.textContent = message.name;
  const time = document.createElement("time");
  time.dateTime = message.created;
  const date = new Date(message.created);
  time.textContent = date.toLocaleTimeString([], {hour:"numeric", minute:"2-digit"});
  time.title = date.toLocaleString();
  byline.append(name, time);
  const body = document.createElement("p");
  body.textContent = message.body;
  line.append(byline, body);
  if (message.mine) {
    const button = document.createElement("button");
    button.className = "chat-delete";
    button.type = "button";
    button.textContent = "Delete";
    button.addEventListener("click", async () => {
      if (!confirm("Delete this message for everyone?")) return;
      button.disabled = true;
      try {
        const response = await fetch(chatForm.action + "/" + message.id + "/remove", {
          method:"POST", signal:AbortSignal.timeout(15000)
        });
        if (!response.ok) throw new Error();
        chatStatus.textContent = "Message deleted";
        await refreshChat();
      } catch {
        chatStatus.textContent = "Couldn’t delete the message. Try again.";
      } finally {
        button.disabled = false;
      }
    });
    byline.append(button);
  }
  return line;
}

let chatVersion = "";
let loading = false;
async function refreshChat() {
  if (loading || document.hidden || !historyBox.getClientRects().length) return;
  loading = true;
  try {
    const response = await fetch(chatForm.action, {
      headers: chatVersion ? {"If-None-Match":chatVersion} : {},
      cache:"no-store", signal:AbortSignal.timeout(12000)
    });
    if (response.status === 304) return;
    if (!response.ok) throw new Error();
    const {messages} = await response.json();
    if (!chatVersion) historyBox.replaceChildren();
    const follow = historyBox.scrollHeight - historyBox.scrollTop - historyBox.clientHeight < 45;
    const currentIds = new Set(messages.map(message => String(message.id)));
    for (const child of [...historyBox.children]) {
      if (!currentIds.has(child.dataset.id)) child.remove();
    }
    for (const [index, message] of messages.entries()) {
      const current = historyBox.children[index];
      if (current?.dataset.id !== String(message.id)) {
        historyBox.insertBefore(messageNode(message), current || null);
      } else if (current.dataset.mine !== String(message.mine)) {
        current.replaceWith(messageNode(message));
      }
    }
    if (!messages.length) {
      const empty = document.createElement("p");
      empty.className = "chat-empty";
      empty.textContent = "No messages yet.";
      historyBox.append(empty);
    }
    if (follow) historyBox.scrollTop = historyBox.scrollHeight;
    chatVersion = response.headers.get("ETag");
  } catch {
    if (!chatVersion) historyBox.textContent = "Connecting to chat…";
  } finally {
    loading = false;
  }
}

let draftRequest;
chatForm.addEventListener("submit", async event => {
  event.preventDefault();
  const button = chatForm.querySelector("button");
  if (button.disabled) return;
  const name = nameInput.value.trim();
  const body = messageInput.value.trim();
  if (!name || !body) {
    chatStatus.textContent = "Enter a name and message.";
    return;
  }
  if (!draftRequest || draftRequest.name !== name || draftRequest.body !== body) {
    draftRequest = {name, body, request_id:crypto.randomUUID()};
  }
  button.disabled = true;
  chatStatus.textContent = "Sending…";
  try {
    const response = await fetch(chatForm.action, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(draftRequest), signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error();
    try { localStorage.setItem("share-chat-name", name); } catch {}
    if (messageInput.value.trim() === body) messageInput.value = "";
    draftRequest = null;
    chatStatus.textContent = "Sent";
    await refreshChat();
    historyBox.scrollTop = historyBox.scrollHeight;
  } catch {
    chatStatus.textContent = "Send failed. Try again.";
  } finally {
    button.disabled = false;
  }
});

refreshChat();
window.setInterval(refreshChat, 2500);
window.addEventListener("hashchange", refreshChat);
window.addEventListener("resize", refreshChat);
document.addEventListener("visibilitychange", refreshChat);
