/* =============================================================================
   FinTrack — Expense Tracker
   Vanilla JavaScript implementation with LocalStorage persistence.
   ============================================================================= */

(function () {
  "use strict";

  // ---------- Constants ----------
  const STORAGE_KEY = "fintrack.transactions.v1";
  const THEME_KEY = "fintrack.theme";
  const CATEGORY_ICONS = {
    Food: "🍔", Shopping: "🛍️", Travel: "✈️", Bills: "🧾",
    Salary: "💼", Entertainment: "🎬", Health: "🩺",
    Education: "📚", Other: "📦",
  };

  // ---------- State ----------
  let transactions = [];
  let editingId = null;
  let pendingDeleteId = null;

  // ---------- Utilities ----------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const formatCurrency = (n) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(Number(n) || 0);
  const formatDate = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  };
  const escapeHtml = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- Storage ----------
  function loadTransactions() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      transactions = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(transactions)) transactions = [];
    } catch (err) {
      console.error("Failed to load transactions", err);
      transactions = [];
    }
  }
  function saveTransactions() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  }

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
  }
  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(THEME_KEY, next);
    showToast(`${next === "dark" ? "🌙" : "☀️"} ${next[0].toUpperCase() + next.slice(1)} mode enabled`, "info");
  }

  // ---------- Toast ----------
  function showToast(message, type = "info") {
    const container = $("#toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add("leaving");
      toast.addEventListener("animationend", () => toast.remove(), { once: true });
    }, 2600);
  }

  // ---------- Stats & animated counters ----------
  function animateCounter(el, from, to, duration = 700) {
    const start = performance.now();
    const diff = to - from;
    function frame(now) {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = formatCurrency(from + diff * eased);
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function updateStats() {
    const income = transactions.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
    const expense = transactions.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
    const balance = income - expense;
    const now = new Date();
    const monthTotal = transactions
      .filter((t) => {
        const d = new Date(t.date);
        return t.type === "expense" && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      })
      .reduce((s, t) => s + Number(t.amount), 0);

    setCounter("balance", balance);
    setCounter("income", income);
    setCounter("expense", expense);
    setCounter("month", monthTotal);

    $("#txCount").textContent = transactions.length;

    // Progress bars relative to total flow
    const total = income + expense || 1;
    $("#incomeBar").style.width = `${(income / total) * 100}%`;
    $("#expenseBar").style.width = `${(expense / total) * 100}%`;

    $("#monthSub").textContent = income > 0
      ? `${((monthTotal / income) * 100).toFixed(0)}% of income spent`
      : "Spent this month";
  }
  function setCounter(key, value) {
    const el = document.querySelector(`[data-counter="${key}"]`);
    if (!el) return;
    const prev = Number(el.dataset.value || 0);
    el.dataset.value = String(value);
    animateCounter(el, prev, value);
  }

  // ---------- Filters ----------
  function getFilteredTransactions() {
    const q = $("#searchInput").value.trim().toLowerCase();
    const type = $("#filterType").value;
    const cat = $("#filterCategory").value;
    const sort = $("#sortBy").value;

    let list = transactions.filter((t) => {
      if (q && !t.title.toLowerCase().includes(q)) return false;
      if (type !== "all" && t.type !== type) return false;
      if (cat !== "all" && t.category !== cat) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sort === "newest") return new Date(b.date) - new Date(a.date);
      if (sort === "oldest") return new Date(a.date) - new Date(b.date);
      if (sort === "high") return b.amount - a.amount;
      if (sort === "low") return a.amount - b.amount;
      return 0;
    });
    return list;
  }

  // ---------- Render list ----------
  function renderTransactions() {
    const listEl = $("#txList");
    const emptyEl = $("#emptyState");
    const list = getFilteredTransactions();

    $("#listCount").textContent = list.length;

    if (transactions.length === 0) {
      listEl.innerHTML = "";
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    if (list.length === 0) {
      listEl.innerHTML = `<div class="empty-state" style="padding:24px"><h4>No matches</h4><p>Try adjusting your search or filters.</p></div>`;
      return;
    }

    listEl.innerHTML = list.map((t) => `
      <div class="tx-item" data-id="${t.id}">
        <div class="tx-cat" title="${escapeHtml(t.category)}">${CATEGORY_ICONS[t.category] || "📦"}</div>
        <div class="tx-info">
          <p class="tx-title">${escapeHtml(t.title)}</p>
          <div class="tx-meta">
            <span class="badge ${t.type}">${t.type}</span>
            <span>${escapeHtml(t.category)}</span>
            <span>•</span>
            <span>${formatDate(t.date)}</span>
          </div>
        </div>
        <div class="tx-amount ${t.type}">${t.type === "expense" ? "-" : "+"}${formatCurrency(t.amount)}</div>
        <div class="tx-actions">
          <button class="icon-btn edit" data-action="edit" data-id="${t.id}" title="Edit" aria-label="Edit">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="icon-btn delete" data-action="delete" data-id="${t.id}" title="Delete" aria-label="Delete">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    `).join("");
  }

  // ---------- Form ----------
  function resetForm() {
    editingId = null;
    $("#txForm").reset();
    $("#txId").value = "";
    $("#formTitle").textContent = "Add Transaction";
    $("#submitBtn").querySelector("span").textContent = "Add Transaction";
    $("#cancelEditBtn").hidden = true;
    $("#type-expense").checked = true;
    $("#date").valueAsDate = new Date();
    clearErrors();
  }
  function clearErrors() {
    $$(".err").forEach((e) => (e.textContent = ""));
  }
  function validate({ title, amount, date }) {
    clearErrors();
    let ok = true;
    if (!title || title.trim().length < 2) {
      $('[data-err="title"]').textContent = "Please enter a title (min 2 chars).";
      ok = false;
    }
    if (!amount || isNaN(amount) || Number(amount) <= 0) {
      $('[data-err="amount"]').textContent = "Enter a valid amount greater than 0.";
      ok = false;
    }
    if (!date) {
      $('[data-err="date"]').textContent = "Please choose a date.";
      ok = false;
    }
    return ok;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const data = {
      title: $("#title").value.trim(),
      amount: parseFloat($("#amount").value),
      type: document.querySelector('input[name="type"]:checked').value,
      category: $("#category").value,
      date: $("#date").value,
    };
    if (!validate(data)) return;

    if (editingId) {
      const idx = transactions.findIndex((t) => t.id === editingId);
      if (idx !== -1) {
        transactions[idx] = { ...transactions[idx], ...data };
        showToast("Transaction updated", "success");
      }
    } else {
      transactions.push({ id: uid(), ...data, createdAt: Date.now() });
      showToast("Transaction added", "success");
    }
    saveTransactions();
    resetForm();
    renderTransactions();
    updateStats();
  }

  function startEdit(id) {
    const t = transactions.find((x) => x.id === id);
    if (!t) return;
    editingId = id;
    $("#txId").value = id;
    $("#title").value = t.title;
    $("#amount").value = t.amount;
    $("#category").value = t.category;
    $("#date").value = t.date;
    document.querySelector(`input[name="type"][value="${t.type}"]`).checked = true;
    $("#formTitle").textContent = "Edit Transaction";
    $("#submitBtn").querySelector("span").textContent = "Save Changes";
    $("#cancelEditBtn").hidden = false;
    $("#title").focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---------- Delete + confirmation modal ----------
  function askDelete(id) {
    pendingDeleteId = id;
    $("#confirmModal").hidden = false;
  }
  function closeModal() {
    pendingDeleteId = null;
    $("#confirmModal").hidden = true;
  }
  function confirmDelete() {
    if (!pendingDeleteId) return;
    transactions = transactions.filter((t) => t.id !== pendingDeleteId);
    saveTransactions();
    closeModal();
    renderTransactions();
    updateStats();
    showToast("Transaction deleted", "error");
    if (editingId === pendingDeleteId) resetForm();
  }

  // ---------- Export CSV ----------
  function exportCSV() {
    if (transactions.length === 0) return showToast("No transactions to export", "info");
    const header = ["Date", "Title", "Category", "Type", "Amount"];
    const rows = transactions.map((t) => [t.date, t.title, t.category, t.type, t.amount]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fintrack-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("CSV exported", "success");
  }

  // ---------- Event wiring ----------
  function bindEvents() {
    $("#txForm").addEventListener("submit", handleSubmit);
    $("#cancelEditBtn").addEventListener("click", resetForm);

    $("#txList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.dataset.action === "edit") startEdit(id);
      if (btn.dataset.action === "delete") askDelete(id);
    });

    ["searchInput", "filterType", "filterCategory", "sortBy"].forEach((id) => {
      $("#" + id).addEventListener("input", renderTransactions);
      $("#" + id).addEventListener("change", renderTransactions);
    });

    $("#themeToggle").addEventListener("click", toggleTheme);
    $("#exportBtn").addEventListener("click", exportCSV);
    $("#printBtn").addEventListener("click", () => window.print());

    $("#confirmModal").addEventListener("click", (e) => {
      if (e.target.matches("[data-close]")) closeModal();
    });
    $("#confirmDeleteBtn").addEventListener("click", confirmDelete);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("#confirmModal").hidden) closeModal();
    });
  }

  // ---------- Init ----------
  function init() {
    initTheme();
    loadTransactions();
    bindEvents();
    resetForm();
    renderTransactions();
    updateStats();
    $("#year").textContent = new Date().getFullYear();

    // Hide loader
    setTimeout(() => {
      $("#loader").classList.add("hide");
      setTimeout(() => ($("#loader").style.display = "none"), 500);
    }, 500);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
