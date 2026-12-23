const memoryList = document.querySelector("#memoryList");
const clearAllButton = document.querySelector("#clearAllMemoriesButton");
const clearDialog = document.querySelector("#clearMemoriesDialog");
const confirmClearButton = document.querySelector("#confirmClearMemoriesButton");
const toast = document.querySelector("#memoryToast");
let confirmationId = null;
let toastTimer;

const categoryLabels = {
  name: "Name",
  preference: "Preference",
  personal: "Personal detail",
  fact: "Important fact",
  goal: "Learning or personal goal",
  conversation: "Ongoing context",
};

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
    throw new Error(payload.error || "The request could not be completed.");
  }
  return payload;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3500);
}

function makeMemoryCard(item) {
  const card = document.createElement("article");
  card.className = "memory-card";

  const icon = document.createElement("span");
  icon.className = "memory-card-icon";
  icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a7 7 0 0 0-4 12.7c.8.6 1.3 1.5 1.3 2.3h5.4c0-.8.5-1.7 1.3-2.3A7 7 0 0 0 12 3ZM9.5 21h5"/></svg>';

  const content = document.createElement("div");
  content.className = "memory-card-content";
  const category = document.createElement("p");
  category.className = "memory-card-category";
  category.textContent = categoryLabels[item.category] || "Saved detail";
  const text = document.createElement("p");
  text.className = "memory-card-text";
  text.textContent = item.category === "name" ? `Name: ${item.content}` : item.content;
  const date = document.createElement("p");
  date.className = "memory-card-date";
  const createdAt = new Date(item.created_at);
  date.textContent = Number.isNaN(createdAt.getTime())
    ? "Saved memory"
    : `Saved ${createdAt.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`;
  content.append(category, text, date);

  const remove = document.createElement("button");
  remove.className = "memory-delete-button";
  remove.type = "button";
  remove.setAttribute("aria-label", `Delete ${category.textContent.toLowerCase()} memory`);
  remove.title = "Delete this memory";
  remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg>';
  remove.addEventListener("click", () => deleteMemory(item.id, remove));

  card.append(icon, content, remove);
  return card;
}

function renderMemories(items) {
  memoryList.replaceChildren();
  memoryList.setAttribute("aria-busy", "false");
  clearAllButton.disabled = items.length === 0;

  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "memory-empty";
    empty.innerHTML = '<span class="memory-empty-icon" aria-hidden="true">✦</span><h2>No saved memories yet</h2><p>Share a preference, personal detail, or goal in chat. Gemini will save useful details and bring them up when relevant.</p>';
    memoryList.append(empty);
    return;
  }

  items.forEach((item) => memoryList.append(makeMemoryCard(item)));
}

async function loadMemories() {
  memoryList.setAttribute("aria-busy", "true");
  memoryList.replaceChildren();
  const loading = document.createElement("div");
  loading.className = "memory-loading";
  loading.textContent = "Loading your saved memories…";
  memoryList.append(loading);

  try {
    const result = await requestJson("/api/memories");
    renderMemories(result.memories);
  } catch (error) {
    memoryList.setAttribute("aria-busy", "false");
    memoryList.replaceChildren();
    const failure = document.createElement("div");
    failure.className = "memory-error-state";
    failure.textContent = error.message;
    memoryList.append(failure);
    clearAllButton.disabled = true;
  }
}

async function deleteMemory(memoryId, button) {
  button.disabled = true;
  try {
    await requestJson(`/api/memories/${encodeURIComponent(memoryId)}`, {
      method: "DELETE",
    });
    showToast("Memory deleted.");
    await loadMemories();
  } catch (error) {
    button.disabled = false;
    showToast(error.message);
  }
}

clearAllButton.addEventListener("click", async () => {
  clearAllButton.disabled = true;
  try {
    const result = await requestJson("/api/memories/clear/prepare", {
      method: "POST",
    });
    confirmationId = result.confirmation_id;
    confirmClearButton.disabled = false;
    clearDialog.showModal();
  } catch (error) {
    showToast(error.message);
  } finally {
    clearAllButton.disabled = false;
  }
});

document.querySelector("#cancelClearMemoriesButton").addEventListener("click", () => {
  confirmationId = null;
  clearDialog.close();
});

confirmClearButton.addEventListener("click", async () => {
  if (!confirmationId) return;
  confirmClearButton.disabled = true;
  try {
    const result = await requestJson("/api/memories/clear", {
      method: "POST",
      body: JSON.stringify({ confirmation_id: confirmationId }),
    });
    confirmationId = null;
    clearDialog.close();
    showToast(`${result.deleted} ${result.deleted === 1 ? "memory" : "memories"} cleared.`);
    await loadMemories();
  } catch (error) {
    showToast(error.message);
  } finally {
    confirmClearButton.disabled = false;
  }
});

clearDialog.addEventListener("click", (event) => {
  if (event.target === clearDialog) {
    confirmationId = null;
    clearDialog.close();
  }
});

loadMemories();
