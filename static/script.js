const STORAGE_KEY = "gemini-ai-conversations-v1";

const elements = {
  sidebar: document.querySelector("#sidebar"),
  sidebarBackdrop: document.querySelector("#sidebarBackdrop"),
  chatHistory: document.querySelector("#chatHistory"),
  conversation: document.querySelector("#conversation"),
  welcome: document.querySelector("#welcome"),
  messageList: document.querySelector("#messageList"),
  chatForm: document.querySelector("#chatForm"),
  messageInput: document.querySelector("#messageInput"),
  sendButton: document.querySelector("#sendButton"),
  toast: document.querySelector("#toast"),
  settingsDialog: document.querySelector("#settingsDialog"),
};

let conversations = loadConversations();
let activeConversationId = conversations[0]?.id ?? null;
let isSending = false;
let toastTimer;

function loadConversations() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        Array.isArray(item.messages),
    );
  } catch (error) {
    console.warn("Could not read saved conversations.", error);
    return [];
  }
}

function saveConversations() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch (error) {
    console.warn("Could not save conversations in this browser.", error);
    showToast("Conversation could not be saved in this browser.");
  }
}

function activeConversation() {
  return conversations.find((item) => item.id === activeConversationId) ?? null;
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("visible");
  }, 3600);
}

async function requestJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Could not reach the local chat server. Is Flask running?");
  }

  let payload = {};
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) throw new Error("The server returned an unexpected response.");
  }

  if (!response.ok) {
    const error = new Error(payload.error || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return payload;
}

function makeChat() {
  return {
    id: "",
    title: "New chat",
    messages: [],
    updatedAt: Date.now(),
  };
}

async function createConversation() {
  const result = await requestJson("/api/chats/new", { method: "POST" });
  const conversation = makeChat();
  conversation.id = result.conversation_id;
  conversation.model = result.model;
  conversations.unshift(conversation);
  activeConversationId = conversation.id;
  saveConversations();
  renderHistory();
  renderConversation();
  return conversation;
}

function renderHistory() {
  elements.chatHistory.replaceChildren();

  if (conversations.length === 0) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will appear here.";
    elements.chatHistory.append(empty);
    return;
  }

  for (const conversation of conversations) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item";
    button.classList.toggle("active", conversation.id === activeConversationId);
    button.setAttribute("aria-current", conversation.id === activeConversationId ? "page" : "false");

    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.8a2.5 2.5 0 0 1-1-2Z");
    icon.append(path);

    const title = document.createElement("span");
    title.textContent = conversation.title || "New chat";
    button.append(icon, title);
    button.addEventListener("click", () => selectConversation(conversation.id));
    elements.chatHistory.append(button);
  }
}

function selectConversation(conversationId) {
  activeConversationId = conversationId;
  renderHistory();
  renderConversation();
  closeSidebar();
}

function renderMarkdown(text, container) {
  if (window.marked?.parse && window.DOMPurify?.sanitize) {
    const rendered = window.marked.parse(text, { breaks: true, gfm: true });
    container.innerHTML = window.DOMPurify.sanitize(rendered);
    if (window.hljs?.highlightElement) {
      container.querySelectorAll("pre code").forEach((code) => {
        window.hljs.highlightElement(code);
      });
    }
    return;
  }
  container.textContent = text;
}

function addCopyButton(messageElement, text) {
  const tools = document.createElement("div");
  tools.className = "message-tools";
  const copyButton = document.createElement("button");
  copyButton.className = "copy-button";
  copyButton.type = "button";
  copyButton.setAttribute("aria-label", "Copy response");
  copyButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg><span>Copy</span>';
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      copyButton.querySelector("span").textContent = "Copied";
      window.setTimeout(() => {
        copyButton.querySelector("span").textContent = "Copy";
      }, 1600);
    } catch {
      showToast("Clipboard access is unavailable in this browser.");
    }
  });
  tools.append(copyButton);
  messageElement.append(tools);
}

function appendMessage(message) {
  const isAssistant = message.role === "assistant";
  const wrapper = document.createElement("article");
  wrapper.className = `message ${isAssistant ? "message--assistant" : "message--user"}`;

  if (isAssistant) {
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-label", "Gemini");
    avatar.innerHTML = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 1.5c1.2 4.9 2.6 6.3 8.5 8.5-5.9 1.2-7.3 2.6-8.5 8.5-1.2-5.9-2.6-7.3-8.5-8.5C7.4 7.8 8.8 6.4 10 1.5Z" fill="currentColor"/></svg>';
    wrapper.append(avatar);
  }

  const body = document.createElement("div");
  body.className = "message-body";
  const heading = document.createElement("div");
  heading.className = "message-heading";
  heading.textContent = isAssistant ? "Gemini" : "You";
  const content = document.createElement("div");
  content.className = "message-content";

  if (isAssistant) {
    renderMarkdown(message.text, content);
  } else {
    content.textContent = message.text;
  }

  body.append(heading, content);
  wrapper.append(body);
  if (isAssistant) addCopyButton(body, message.text);
  elements.messageList.append(wrapper);
  return wrapper;
}

function renderConversation() {
  const conversation = activeConversation();
  elements.messageList.replaceChildren();
  const hasMessages = Boolean(conversation?.messages.length);
  elements.welcome.hidden = hasMessages;

  if (conversation) {
    for (const message of conversation.messages) appendMessage(message);
  }
  scrollToLatest();
}

function appendTypingIndicator() {
  const wrapper = document.createElement("article");
  wrapper.className = "message message--assistant";
  wrapper.id = "typingIndicator";
  wrapper.setAttribute("aria-label", "Gemini is generating a response");
  wrapper.innerHTML = '<span class="message-avatar" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none"><path d="M10 1.5c1.2 4.9 2.6 6.3 8.5 8.5-5.9 1.2-7.3 2.6-8.5 8.5-1.2-5.9-2.6-7.3-8.5-8.5C7.4 7.8 8.8 6.4 10 1.5Z" fill="currentColor"/></svg></span><div class="message-body"><div class="message-heading">Gemini</div><div class="typing-indicator" role="status"><span></span><span></span><span></span></div></div>';
  elements.messageList.append(wrapper);
  scrollToLatest();
}

function removeTypingIndicator() {
  document.querySelector("#typingIndicator")?.remove();
}

function addMemoryConfirmation(messageElement, confirmationId) {
  const actions = document.createElement("div");
  actions.className = "memory-confirm-actions";
  const label = document.createElement("span");
  label.textContent = "This cannot be undone.";

  const confirmButton = document.createElement("button");
  confirmButton.type = "button";
  confirmButton.textContent = "Clear all memories";

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.textContent = "Cancel";
  cancelButton.addEventListener("click", () => {
    actions.remove();
    showToast("No memories were deleted.");
  });

  confirmButton.addEventListener("click", async () => {
    confirmButton.disabled = true;
    cancelButton.disabled = true;
    try {
      const result = await requestJson("/api/memories/clear", {
        method: "POST",
        body: JSON.stringify({ confirmation_id: confirmationId }),
      });
      label.textContent = `${result.deleted} saved memories deleted.`;
      confirmButton.remove();
      cancelButton.remove();
      showToast("Saved memories cleared.");
    } catch (error) {
      confirmButton.disabled = false;
      cancelButton.disabled = false;
      showToast(error.message);
    }
  });

  actions.append(label, confirmButton, cancelButton);
  messageElement.querySelector(".message-body")?.append(actions);
}

function appendError(message) {
  const error = document.createElement("div");
  error.className = "message-error";
  error.setAttribute("role", "alert");
  error.textContent = message;
  const lastMessage = elements.messageList.lastElementChild;
  if (lastMessage?.classList.contains("message--user")) {
    lastMessage.querySelector(".message-body")?.append(error);
  } else {
    const wrapper = document.createElement("article");
    wrapper.className = "message message--assistant";
    const body = document.createElement("div");
    body.className = "message-body";
    body.append(error);
    wrapper.append(body);
    elements.messageList.append(wrapper);
  }
  scrollToLatest();
}

function scrollToLatest() {
  requestAnimationFrame(() => {
    elements.messageList.scrollTop = elements.messageList.scrollHeight;
  });
}

function resizeInput() {
  elements.messageInput.style.height = "auto";
  elements.messageInput.style.height = `${Math.min(elements.messageInput.scrollHeight, 180)}px`;
}

async function sendMessage(text) {
  if (isSending || !text.trim()) return;
  isSending = true;
  elements.sendButton.disabled = true;
  elements.messageInput.value = "";
  resizeInput();

  try {
    let conversation = activeConversation();
    if (!conversation) conversation = await createConversation();

    const userMessage = { role: "user", text };
    conversation.messages.push(userMessage);
    conversation.updatedAt = Date.now();
    if (conversation.title === "New chat") {
      conversation.title = text.trim().replace(/\s+/g, " ").slice(0, 36);
    }
    saveConversations();
    renderHistory();
    elements.welcome.hidden = true;
    appendMessage(userMessage);
    appendTypingIndicator();

    const result = await requestJson("/api/chat", {
      method: "POST",
      body: JSON.stringify({
        conversation_id: conversation.id,
        message: text,
      }),
    });

    removeTypingIndicator();
    const assistantMessage = { role: "assistant", text: result.reply };
    conversation.messages.push(assistantMessage);
    conversation.updatedAt = Date.now();
    saveConversations();
    const assistantElement = appendMessage(assistantMessage);
    if (result.confirmation_required && result.confirmation_id) {
      addMemoryConfirmation(assistantElement, result.confirmation_id);
    }
    if (result.memories_saved > 0) {
      showToast(`${result.memories_saved} new ${result.memories_saved === 1 ? "memory" : "memories"} saved.`);
    }
    if (result.memory_status === "unavailable") {
      showToast("I couldn't access saved memories for this reply.");
    }
    renderHistory();
  } catch (error) {
    removeTypingIndicator();
    appendError(error.message);
  } finally {
    isSending = false;
    elements.sendButton.disabled = !elements.messageInput.value.trim();
    elements.messageInput.focus();
  }
}

async function startNewChat() {
  if (isSending) return;
  try {
    await createConversation();
    closeSidebar();
    elements.messageInput.focus();
  } catch (error) {
    showToast(error.message);
  }
}

async function clearCurrentConversation() {
  if (isSending) return;
  const conversation = activeConversation();
  if (conversation) {
    try {
      await requestJson(`/api/chats/${encodeURIComponent(conversation.id)}`, {
        method: "DELETE",
      });
    } catch (error) {
      if (error.status !== 404) {
        showToast(error.message);
        return;
      }
    }
    conversations = conversations.filter((item) => item.id !== conversation.id);
  }

  activeConversationId = null;
  saveConversations();
  renderHistory();
  renderConversation();
  elements.messageInput.focus();
}

function openSidebar() {
  elements.sidebar.classList.add("open");
  elements.sidebarBackdrop.classList.add("visible");
}

function closeSidebar() {
  elements.sidebar.classList.remove("open");
  elements.sidebarBackdrop.classList.remove("visible");
}

elements.chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = elements.messageInput.value.trim();
  if (text) sendMessage(text);
});

elements.messageInput.addEventListener("input", () => {
  resizeInput();
  elements.sendButton.disabled = isSending || !elements.messageInput.value.trim();
});

elements.messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    elements.chatForm.requestSubmit();
  }
});

document.querySelectorAll(".suggestion-card").forEach((button) => {
  button.addEventListener("click", () => {
    elements.messageInput.value = button.dataset.prompt || "";
    resizeInput();
    elements.sendButton.disabled = !elements.messageInput.value.trim();
    elements.chatForm.requestSubmit();
  });
});

document.querySelector("#newChatButton").addEventListener("click", startNewChat);
document.querySelector("#topbarNewChatButton")?.addEventListener("click", startNewChat);
document.querySelector("#clearConversationButton").addEventListener("click", clearCurrentConversation);
document.querySelector("#topbarClearButton").addEventListener("click", clearCurrentConversation);
document.querySelector("#menuButton").addEventListener("click", openSidebar);
document.querySelector("#closeSidebarButton").addEventListener("click", closeSidebar);
elements.sidebarBackdrop.addEventListener("click", closeSidebar);

document.querySelector("#settingsButton").addEventListener("click", () => {
  elements.settingsDialog.showModal();
  closeSidebar();
});
document.querySelector("#closeSettingsButton").addEventListener("click", () => {
  elements.settingsDialog.close();
});
document.querySelector("#doneSettingsButton").addEventListener("click", () => {
  elements.settingsDialog.close();
});
elements.settingsDialog.addEventListener("click", (event) => {
  if (event.target === elements.settingsDialog) elements.settingsDialog.close();
});

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    startNewChat();
  }
  if (event.key === "Escape") closeSidebar();
});

renderHistory();
renderConversation();
elements.messageInput.focus({ preventScroll: true });
