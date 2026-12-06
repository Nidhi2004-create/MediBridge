import { apiRequest, openAuthenticatedFile } from "./api.js";
import { performLogout } from "./auth.js";
import { joinConversationRoom, onSocketEvent } from "./socketClient.js";

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatDate(d) {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(d) {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function showToast(message, type = "success") {
  let stack = document.getElementById("mbToastStack");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "mbToastStack";
    stack.className = "toast-stack";
    document.body.appendChild(stack);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  const icon =
    type === "success" ? "fa-circle-check" : type === "error" ? "fa-circle-exclamation" : "fa-circle-info";
  el.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s";
    setTimeout(() => el.remove(), 250);
  }, 3600);
}

export function renderStatusBadge(status) {
  const s = String(status || "Pending");
  const lower = s.toLowerCase();
  let cls = "badge-neutral";
  if (
    ["approved", "taken", "active", "completed", "resolved", "responded", "stable", "routine"].some((k) =>
      lower.includes(k)
    )
  ) {
    cls = "badge-teal";
  } else if (
    ["pending", "due", "rescheduled", "needs_attention", "high", "awaiting", "contact attempted", "acknowledged"].some(
      (k) => lower.includes(k)
    )
  ) {
    cls = "badge-coral";
  } else if (
    ["missed", "rejected", "cancelled", "revoked", "suspended", "critical", "urgent", "escalated"].some((k) =>
      lower.includes(k)
    )
  ) {
    cls = "badge-danger";
  }
  return `<span class="badge ${cls}">${escapeHtml(s.replace(/_/g, " "))}</span>`;
}

export function renderEmptyState(title, subtitle = "", icon = "fa-folder-open") {
  return `
    <div class="empty-state">
      <div style="font-size:28px; color:var(--brand-teal); margin-bottom:8px;"><i class="fa-regular ${icon}"></i></div>
      <div style="font-weight:700; color:var(--text-dark);">${escapeHtml(title)}</div>
      ${subtitle ? `<div style="font-size:13px; margin-top:4px;">${escapeHtml(subtitle)}</div>` : ""}
    </div>
  `;
}

export function renderSkeletonCards(count = 3) {
  return `<div class="grid-stats">${Array.from({ length: count })
    .map(
      () => `
      <div class="stat-card">
        <div style="flex:1;">
          <div class="skeleton" style="width:60%; margin-bottom:10px;"></div>
          <div class="skeleton" style="width:40%; height:28px;"></div>
        </div>
      </div>`
    )
    .join("")}</div>`;
}

export function openModal(title, bodyHtml, { wide = false } = {}) {
  let backdrop = document.getElementById("mbGlobalModal");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "mbGlobalModal";
    backdrop.className = "modal-backdrop";
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.body.appendChild(backdrop);
  }

  backdrop.innerHTML = `
    <div class="modal-panel ${wide ? "wide" : ""}">
      <div class="card-header" style="border-bottom:1px solid var(--border-color); padding-bottom:12px;">
        <h3 class="card-title">${escapeHtml(title)}</h3>
        <button type="button" class="icon-btn" id="mbModalCloseBtn" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div id="mbModalBody">${bodyHtml}</div>
    </div>
  `;
  backdrop.classList.add("open");
  document.getElementById("mbModalCloseBtn").onclick = closeModal;
}

export function closeModal() {
  const backdrop = document.getElementById("mbGlobalModal");
  if (backdrop) backdrop.classList.remove("open");
}

export function confirmDialog({ title, message, confirmLabel = "Confirm", coral = false }) {
  return new Promise((resolve) => {
    openModal(
      title,
      `
        <p style="font-size:14px; color:var(--text-dark); margin-bottom:20px;">${escapeHtml(message)}</p>
        <div style="display:flex; justify-content:flex-end; gap:10px;">
          <button type="button" class="btn btn-outline" id="mbConfirmCancel">Cancel</button>
          <button type="button" class="btn ${coral ? "btn-coral" : "btn-primary"}" id="mbConfirmOk">${escapeHtml(confirmLabel)}</button>
        </div>
      `
    );
    document.getElementById("mbConfirmCancel").onclick = () => {
      closeModal();
      resolve(false);
    };
    document.getElementById("mbConfirmOk").onclick = () => {
      closeModal();
      resolve(true);
    };
  });
}

export function renderTimeline(events = []) {
  if (!events.length) {
    return renderEmptyState("No care activity recorded yet", "Actions by your care team will appear here chronologically.");
  }
  return `
    <div class="timeline">
      ${events
        .map((ev) => {
          const isAlert = ["MEDICATION_MISSED", "EMERGENCY_REQUESTED", "NURSE_ESCALATED_TO_DOCTOR"].includes(ev.eventType);
          return `
            <div class="timeline-item ${isAlert ? "coral" : ""}">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong style="font-size:14px; color:var(--text-dark);">${escapeHtml(ev.title)}</strong>
                <span style="font-size:12px; color:var(--text-muted);">${formatDateTime(ev.createdAt)}</span>
              </div>
              <p style="font-size:13px; color:var(--text-dark); margin-top:4px;">${escapeHtml(ev.description)}</p>
              <div style="font-size:11px; color:var(--text-muted); margin-top:6px;">
                By ${escapeHtml(ev.initiatingName || ev.initiatingRole)} (${escapeHtml(ev.initiatingRole)})
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

export function renderAppShell({
  user,
  roleLabel,
  navItems,
  activeSection,
  onNavigate,
  onSearch = null,
  searchPlaceholder = "Search..."
}) {
  const initials = (user.name || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const root = document.getElementById("appRoot");
  root.innerHTML = `
    <div class="app-shell">
      <aside class="app-sidebar" id="appSidebar">
        <a href="/index.html" class="sidebar-brand">
          <div class="brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M4 13h3.2l2.1-5.2L13 17l2.3-4H20" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="19.5" cy="7.5" r="2.5" fill="#F08A5D"/>
            </svg>
          </div>
          <div>
            <div class="brand-name">MediBridge</div>
            <div class="brand-role-tag">${escapeHtml(roleLabel)}</div>
          </div>
        </a>
        <div class="sidebar-nav" id="sidebarNav">
          <div class="sidebar-section-label">Workspace</div>
          ${navItems
            .map(
              (item) => `
              <button type="button" class="nav-item ${item.id === activeSection ? "active" : ""}" data-section="${item.id}">
                <span class="nav-item-left"><i class="fa-solid ${item.icon}"></i><span>${escapeHtml(item.label)}</span></span>
                ${item.badge ? `<span class="nav-item-badge" id="navBadge-${item.id}">${escapeHtml(item.badge)}</span>` : `<span id="navBadge-${item.id}"></span>`}
              </button>
            `
            )
            .join("")}
        </div>
        <div class="sidebar-footer">
          <button type="button" class="nav-item" id="btnSidebarLogout" style="color:var(--brand-coral-dark);">
            <span class="nav-item-left"><i class="fa-solid fa-right-from-bracket"></i><span>Sign Out</span></span>
          </button>
        </div>
      </aside>

      <div class="app-workspace">
        <header class="app-header">
          <div class="header-left">
            <button type="button" class="mobile-menu-btn" id="mobileSidebarToggle" aria-label="Menu">
              <i class="fa-solid fa-bars"></i>
            </button>
            <div class="header-crumb">
              <span>${escapeHtml(roleLabel)}</span>
              <span style="opacity:0.4;">/</span>
              <h1 class="page-title" id="headerPageTitle">${escapeHtml(navItems.find((n) => n.id === activeSection)?.label || "Overview")}</h1>
            </div>
          </div>

          <div class="header-actions">
            ${
              onSearch
                ? `<div class="header-search"><i class="fa-solid fa-magnifying-glass"></i><input type="text" id="globalHeaderSearch" placeholder="${escapeHtml(searchPlaceholder)}"></div>`
                : ""
            }
            <button type="button" class="cmd-trigger" id="openCmdPaletteBtn" title="Quick jump (Ctrl+K / ⌘K)">
              <span><i class="fa-solid fa-magnifying-glass" style="margin-right:6px;"></i>Jump to...</span>
              <span class="kbd-pill">⌘K</span>
            </button>
            <div style="position:relative;">
              <button type="button" class="icon-btn" id="notifBellBtn" aria-label="Notifications">
                <i class="fa-regular fa-bell"></i>
                <span class="notif-dot" id="headerNotifCount" style="display:none;">0</span>
              </button>
              <div class="dropdown-menu" id="notifDropdown">
                <div style="padding:12px 16px; border-bottom:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center;">
                  <strong style="font-size:13px;">Notifications</strong>
                  <button type="button" class="btn btn-sm btn-outline" id="btnMarkAllNotifsRead">Mark all read</button>
                </div>
                <div id="notifDropdownList" style="max-height:340px; overflow-y:auto;"></div>
              </div>
            </div>

            <div style="position:relative;">
              <button type="button" class="profile-trigger" id="profileDropdownBtn">
                <div class="avatar-circle">${escapeHtml(initials)}</div>
                <div style="text-align:left; line-height:1.2;">
                  <div style="font-size:13px; font-weight:700; color:var(--text-dark);">${escapeHtml(user.name)}</div>
                  <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(roleLabel)}</div>
                </div>
                <i class="fa-solid fa-chevron-down" style="font-size:11px; color:var(--text-muted);"></i>
              </button>
              <div class="dropdown-menu" id="profileDropdown" style="width:220px;">
                <div style="padding:12px 16px; border-bottom:1px solid var(--border-color); font-size:12px; color:var(--text-muted);">
                  Signed in as<br><strong style="color:var(--text-dark);">${escapeHtml(user.email)}</strong>
                </div>
                <button type="button" class="nav-item" id="btnProfileSettings"><span class="nav-item-left"><i class="fa-solid fa-gear"></i><span>Settings</span></span></button>
                <button type="button" class="nav-item" id="btnProfileLogout" style="color:#B91C1C;"><span class="nav-item-left"><i class="fa-solid fa-right-from-bracket"></i><span>Logout</span></span></button>
              </div>
            </div>
          </div>
        </header>

        <main class="app-main" id="mainContentArea"></main>
      </div>
    </div>
  `;

  // Sidebar navigation
  document.querySelectorAll("#sidebarNav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sec = btn.dataset.section;
      document.querySelectorAll("#sidebarNav .nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("headerPageTitle").textContent =
        navItems.find((n) => n.id === sec)?.label || "Dashboard";
      document.getElementById("appSidebar").classList.remove("open");
      onNavigate(sec);
    });
  });

  document.getElementById("mobileSidebarToggle").onclick = () => {
    document.getElementById("appSidebar").classList.toggle("open");
  };

  if (onSearch) {
    document.getElementById("globalHeaderSearch").addEventListener("input", (e) => {
      onSearch(e.target.value);
    });
  }

  // Dropdown toggles
  const notifBtn = document.getElementById("notifBellBtn");
  const notifMenu = document.getElementById("notifDropdown");
  const profBtn = document.getElementById("profileDropdownBtn");
  const profMenu = document.getElementById("profileDropdown");

  notifBtn.onclick = (e) => {
    e.stopPropagation();
    profMenu.classList.remove("open");
    notifMenu.classList.toggle("open");
    refreshNotificationsUI();
  };

  profBtn.onclick = (e) => {
    e.stopPropagation();
    notifMenu.classList.remove("open");
    profMenu.classList.toggle("open");
  };

  document.addEventListener("click", () => {
    notifMenu.classList.remove("open");
    profMenu.classList.remove("open");
  });

  document.getElementById("btnMarkAllNotifsRead").onclick = async () => {
    await apiRequest("/notifications/read-all", { method: "POST" });
    await refreshNotificationsUI();
    showToast("All notifications marked as read");
  };

  document.getElementById("btnProfileSettings").onclick = () => {
    profMenu.classList.remove("open");
    const settingsBtn = document.querySelector('#sidebarNav .nav-item[data-section="settings"]');
    if (settingsBtn) settingsBtn.click();
  };

  document.getElementById("btnSidebarLogout").onclick = performLogout;
  document.getElementById("btnProfileLogout").onclick = performLogout;

  // Linear-style ⌘K / Ctrl+K Command Palette
  setupCommandPalette(navItems, onNavigate);

  refreshNotificationsUI();
  onSocketEvent("notification", () => {
    refreshNotificationsUI();
  });
}

export async function refreshNotificationsUI() {
  try {
    const res = await apiRequest("/notifications?limit=20");
    const { notifications = [], unreadCount = 0 } = res.data || {};
    const dot = document.getElementById("headerNotifCount");
    if (dot) {
      dot.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
      dot.style.display = unreadCount > 0 ? "flex" : "none";
    }
    const navBadge = document.getElementById("navBadge-notifications");
    if (navBadge) {
      navBadge.className = unreadCount > 0 ? "nav-item-badge" : "";
      navBadge.textContent = unreadCount > 0 ? String(unreadCount) : "";
    }
    const listEl = document.getElementById("notifDropdownList");
    if (listEl) {
      listEl.innerHTML = notifications.length
        ? notifications
            .slice(0, 8)
            .map(
              (n) => `
            <div style="padding:12px 16px; border-bottom:1px solid var(--border-color); background:${n.isRead ? "#fff" : "var(--brand-mint-soft)"}; cursor:pointer;" data-nid="${n._id}">
              <div style="display:flex; justify-content:space-between; gap:8px;">
                <strong style="font-size:13px; color:var(--text-dark);">${escapeHtml(n.title)}</strong>
                ${n.priority === "URGENT" || n.priority === "HIGH" ? `<span class="badge badge-coral">${escapeHtml(n.priority)}</span>` : ""}
              </div>
              <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">${escapeHtml(n.message)}</div>
              <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${formatDateTime(n.createdAt)}</div>
            </div>`
            )
            .join("")
        : `<div style="padding:20px; text-align:center; color:var(--text-muted); font-size:13px;">No notifications yet</div>`;

      listEl.querySelectorAll("[data-nid]").forEach((row) => {
        row.onclick = async () => {
          await apiRequest(`/notifications/${row.dataset.nid}/read`, { method: "PATCH" }).catch(() => {});
          refreshNotificationsUI();
        };
      });
    }
  } catch {
    // ignore transient poll failures
  }
}

export async function renderNotificationsSection(container) {
  container.innerHTML = renderSkeletonCards(2);
  const res = await apiRequest("/notifications?limit=60");
  const { notifications = [], unreadCount = 0 } = res.data || {};
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Notification Center</h2>
          <p class="card-subtitle">${unreadCount} unread notification(s)</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="secMarkAllRead">Mark All Read</button>
      </div>
      ${
        notifications.length
          ? `<div style="display:flex; flex-direction:column; gap:10px;">
              ${notifications
                .map(
                  (n) => `
                  <div style="padding:14px 16px; border:1px solid var(--border-color); border-radius:var(--radius-sm); background:${n.isRead ? "var(--bg-white)" : "var(--brand-mint-soft)"}; display:flex; justify-content:space-between; align-items:center; gap:12px;">
                    <div>
                      <div style="display:flex; align-items:center; gap:8px;">
                        <strong>${escapeHtml(n.title)}</strong>
                        ${renderStatusBadge(n.priority === "NORMAL" ? (n.isRead ? "Read" : "New") : n.priority)}
                      </div>
                      <p style="font-size:13px; color:var(--text-muted); margin-top:4px;">${escapeHtml(n.message)}</p>
                      <div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${formatDateTime(n.createdAt)}</div>
                    </div>
                    ${
                      !n.isRead
                        ? `<button class="btn btn-outline btn-sm mark-read-btn" data-id="${n._id}">Mark Read</button>`
                        : `<span style="font-size:12px; color:var(--text-muted);">Read</span>`
                    }
                  </div>
                `
                )
                .join("")}
            </div>`
          : renderEmptyState("You're all caught up", "No notifications in your history.")
      }
    </div>
  `;

  document.getElementById("secMarkAllRead").onclick = async () => {
    await apiRequest("/notifications/read-all", { method: "POST" });
    await refreshNotificationsUI();
    renderNotificationsSection(container);
  };
  container.querySelectorAll(".mark-read-btn").forEach((b) => {
    b.onclick = async () => {
      await apiRequest(`/notifications/${b.dataset.id}/read`, { method: "PATCH" });
      await refreshNotificationsUI();
      renderNotificationsSection(container);
    };
  });
}

export function openPrintablePrescription(rx) {
  const medsRows = (rx.medications || [])
    .map(
      (m, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(m.name)}</strong></td>
        <td>${escapeHtml(m.dosage)}</td>
        <td>${escapeHtml(m.frequency)}</td>
        <td>${escapeHtml(m.timing || "—")}</td>
        <td>${escapeHtml(m.duration || `${m.durationDays || 30} days`)}</td>
        <td>${escapeHtml(m.instructions || "")}</td>
      </tr>`
    )
    .join("");

  const html = `
    <div id="printableRxSheet">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid var(--brand-teal); padding-bottom:16px; margin-bottom:16px;">
        <div>
          <h2 style="color:var(--brand-teal); font-size:22px; font-weight:800;">MediBridge Clinical Prescription</h2>
          <p style="font-size:13px; color:var(--text-muted);">Connected Care. Better Living.</p>
        </div>
        <div style="text-align:right; font-size:13px;">
          <strong>${escapeHtml(rx.doctorName || rx.doctorId?.name || "Attending Physician")}</strong><br>
          <span>${escapeHtml(rx.doctorId?.specialty || "Medical Specialist")}</span><br>
          ${rx.doctorId?.registrationNumber ? `<span>Reg: ${escapeHtml(rx.doctorId.registrationNumber)}</span><br>` : ""}
          <span>Date: ${formatDate(rx.prescriptionDate || rx.createdAt)}</span>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; background:var(--bg-offwhite); padding:12px 16px; border-radius:8px; margin-bottom:16px; font-size:13px;">
        <div><strong>Patient:</strong> ${escapeHtml(rx.patientName || rx.patientId?.name || "Patient")}</div>
        <div><strong>Diagnosis:</strong> ${escapeHtml(rx.diagnosis)}</div>
        <div><strong>Follow-up Date:</strong> ${rx.followUpDate ? formatDate(rx.followUpDate) : "As advised"}</div>
        <div><strong>Status:</strong> ${escapeHtml(rx.status || "Active")}</div>
      </div>

      <div class="table-wrap" style="margin-bottom:16px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Timing</th><th>Duration</th><th>Instructions</th>
            </tr>
          </thead>
          <tbody>${medsRows}</tbody>
        </table>
      </div>

      ${rx.notes ? `<div style="padding:12px; background:var(--brand-mint-soft); border-radius:8px; font-size:13px; margin-bottom:16px;"><strong>Clinical Notes:</strong> ${escapeHtml(rx.notes)}</div>` : ""}

      <div class="no-print" style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px;">
        <button type="button" class="btn btn-primary" onclick="window.print()"><i class="fa-solid fa-print"></i> Print / Save PDF</button>
      </div>
    </div>
  `;
  openModal("Digital Prescription", html, { wide: true });
}

/**
 * Reusable Real-Time Messaging Workspace (Authorized Conversations + Attachments + Read Receipts)
 */
export async function renderMessagingWorkspace(container, currentUser, channelOptions = []) {
  container.innerHTML = renderSkeletonCards(2);
  const res = await apiRequest("/messages/conversations");
  let conversations = res.data || [];
  let activeConvId = conversations[0]?._id || null;

  function renderLayout() {
    container.innerHTML = `
      <div class="card" style="padding:0; overflow:hidden;">
        <div style="padding:16px 20px; border-bottom:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <h2 class="card-title">Authorized Care Messaging</h2>
            <p class="card-subtitle">Encrypted role-authorized channels</p>
          </div>
          ${
            channelOptions.length
              ? `<div style="display:flex; gap:8px; flex-wrap:wrap;">
                  ${channelOptions
                    .map(
                      (opt, idx) =>
                        `<button type="button" class="btn btn-sm btn-secondary start-channel-btn" data-idx="${idx}">+ ${escapeHtml(opt.label)}</button>`
                    )
                    .join("")}
                </div>`
              : ""
          }
        </div>
        <div class="chat-layout">
          <div class="chat-list" id="chatThreadList">
            ${
              conversations.length
                ? conversations
                    .map((c) => {
                      const others = (c.participants || []).filter((p) => p.userId !== currentUser.id);
                      const isOnline = others.some((p) => p.online);
                      return `
                      <button type="button" class="chat-thread-item ${c._id === activeConvId ? "active" : ""}" data-cid="${c._id}">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                          <strong style="font-size:13px; color:var(--text-dark);">${escapeHtml(c.title)}</strong>
                          ${c.unreadCount ? `<span class="badge badge-coral">${c.unreadCount}</span>` : ""}
                        </div>
                        <div style="font-size:11px; color:var(--text-muted); margin-top:4px; display:flex; justify-content:space-between;">
                          <span>${isOnline ? "● Online" : "○ Offline"}</span>
                          <span>${formatDateTime(c.lastMessageAt)}</span>
                        </div>
                        <div style="font-size:12px; color:var(--text-muted); margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                          ${escapeHtml(c.lastMessagePreview || "No messages yet")}
                        </div>
                      </button>`;
                    })
                    .join("")
                : `<div style="padding:24px; text-align:center; color:var(--text-muted); font-size:13px;">No conversations yet. Start a channel above.</div>`
            }
          </div>
          <div class="chat-pane">
            <div style="padding:12px 18px; border-bottom:1px solid var(--border-color); background:var(--bg-offwhite); font-size:13px; font-weight:700;" id="activeChatHeader">
              Select a conversation
            </div>
            <div class="chat-messages" id="activeChatMessages"></div>
            <form id="chatSendForm" style="padding:12px 16px; border-top:1px solid var(--border-color); display:flex; gap:10px; align-items:center;">
              <label class="icon-btn" title="Attach PDF/Image" style="cursor:pointer;">
                <i class="fa-solid fa-paperclip"></i>
                <input type="file" id="chatAttachmentInput" accept=".pdf,.png,.jpg,.jpeg" style="display:none;">
              </label>
              <input type="text" class="form-control" id="chatMessageInput" placeholder="Write a care message..." autocomplete="off">
              <button type="submit" class="btn btn-primary">Send</button>
            </form>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll(".start-channel-btn").forEach((btn) => {
      btn.onclick = async () => {
        const opt = channelOptions[Number(btn.dataset.idx)];
        try {
          const created = await apiRequest("/messages/conversations", {
            method: "POST",
            body: JSON.stringify(opt.payload)
          });
          activeConvId = created.data.conversation._id;
          const listRes = await apiRequest("/messages/conversations");
          conversations = listRes.data || [];
          renderLayout();
          if (activeConvId) loadMessages(activeConvId);
        } catch (err) {
          showToast(err.message, "error");
        }
      };
    });

    container.querySelectorAll(".chat-thread-item").forEach((item) => {
      item.onclick = () => {
        activeConvId = item.dataset.cid;
        renderLayout();
        loadMessages(activeConvId);
      };
    });

    const form = document.getElementById("chatSendForm");
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!activeConvId) return showToast("Select or start a conversation first", "warning");
      const text = document.getElementById("chatMessageInput").value.trim();
      const fileInp = document.getElementById("chatAttachmentInput");
      const file = fileInp.files[0];
      if (!text && !file) return;

      try {
        const fd = new FormData();
        if (text) fd.append("content", text);
        if (file) fd.append("attachment", file);
        await apiRequest(`/messages/conversations/${activeConvId}`, {
          method: "POST",
          body: fd
        });
        document.getElementById("chatMessageInput").value = "";
        fileInp.value = "";
        await loadMessages(activeConvId);
      } catch (err) {
        showToast(err.message, "error");
      }
    };
  }

  async function loadMessages(convId) {
    if (!convId) return;
    joinConversationRoom(convId);
    const dataRes = await apiRequest(`/messages/conversations/${convId}`);
    const { conversation, messages } = dataRes.data;

    const header = document.getElementById("activeChatHeader");
    if (header) {
      const others = (conversation.participants || []).filter((p) => p.userId !== currentUser.id);
      const presence = others.map((p) => `${p.name} (${p.online ? "Online" : "Offline"})`).join(", ");
      header.innerHTML = `${escapeHtml(conversation.title)} <span style="font-weight:500; color:var(--text-muted); margin-left:8px;">${escapeHtml(presence)}</span>`;
    }

    const box = document.getElementById("activeChatMessages");
    if (!box) return;
    box.innerHTML = messages.length
      ? messages
          .map((m) => {
            const mine = m.senderId === currentUser.id;
            const atts = (m.attachments || [])
              .map(
                (a) =>
                  `<button type="button" class="btn btn-sm btn-outline att-dl-btn" data-mid="${m._id}" data-fn="${escapeHtml(a.storedFilename)}" data-orig="${escapeHtml(a.originalFilename)}" style="margin-top:6px;"><i class="fa-solid fa-file"></i> ${escapeHtml(a.originalFilename)}</button>`
              )
              .join("");
            const readCount = (m.readBy || []).length;
            return `
            <div class="chat-bubble ${mine ? "mine" : "theirs"}">
              <div style="font-size:11px; opacity:0.8; margin-bottom:4px;">
                <strong>${escapeHtml(m.senderName)}</strong> (${escapeHtml(m.senderRole)}) • ${formatDateTime(m.createdAt)}
              </div>
              <div>${escapeHtml(m.content)}</div>
              ${atts}
              ${mine && readCount > 1 ? `<div style="font-size:10px; opacity:0.85; margin-top:4px; text-align:right;">✓✓ Read</div>` : ""}
            </div>`;
          })
          .join("")
      : renderEmptyState("No messages yet", "Send the first message below.");

    box.querySelectorAll(".att-dl-btn").forEach((b) => {
      b.onclick = () =>
        openAuthenticatedFile(`/messages/attachments/${b.dataset.mid}/${b.dataset.fn}`, b.dataset.orig).catch((err) =>
          showToast(err.message, "error")
        );
    });
    box.scrollTop = box.scrollHeight;
  }

  renderLayout();
  if (activeConvId) await loadMessages(activeConvId);

  onSocketEvent("receive_message", (msg) => {
    if (msg.conversationId === activeConvId && document.getElementById("activeChatMessages")) {
      loadMessages(activeConvId);
    }
  });
}

/**
 * Reusable Settings Section (Profile + Password + Notification Preferences)
 */
export function renderSettingsSection(container, { user, profile, onUpdated }) {
  const prefs = user.notificationPreferences || {};
  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <h2 class="card-title">Account & Notification Settings</h2>
        <p class="card-subtitle" style="margin-bottom:16px;">Manage your profile details and alert preferences</p>
        <form id="settingsProfileForm">
          <div class="form-group">
            <label class="form-label">Full Name</label>
            <input class="form-control" id="setName" value="${escapeHtml(user.name)}" required>
          </div>
          <div class="form-group">
            <label class="form-label">Phone Number</label>
            <input class="form-control" id="setPhone" value="${escapeHtml(user.phone || "")}">
          </div>
          ${
            user.role === "DOCTOR" && profile
              ? `
            <div class="form-grid">
              <div class="form-group"><label class="form-label">Specialty</label><input class="form-control" id="setSpecialty" value="${escapeHtml(profile.specialty || "")}"></div>
              <div class="form-group"><label class="form-label">Consultation Fee (₹)</label><input class="form-control" type="number" id="setFee" value="${escapeHtml(profile.consultationFee || 500)}"></div>
            </div>
            <div class="form-group"><label class="form-label">Clinic Address</label><input class="form-control" id="setAddress" value="${escapeHtml(profile.address || "")}"></div>
            <div class="form-group"><label class="form-label">Available Hours</label><input class="form-control" id="setHours" value="${escapeHtml(profile.availableHours || "")}"></div>
          `
              : ""
          }
          <div style="margin:16px 0; padding:14px; background:var(--bg-offwhite); border-radius:var(--radius-sm);">
            <strong style="font-size:13px; display:block; margin-bottom:8px;">In-App Notification Preferences</strong>
            <label style="display:flex; gap:8px; align-items:center; font-size:13px; margin-bottom:6px;">
              <input type="checkbox" id="prefMed" ${prefs.medicationReminders !== false ? "checked" : ""}> Medication reminders
            </label>
            <label style="display:flex; gap:8px; align-items:center; font-size:13px; margin-bottom:6px;">
              <input type="checkbox" id="prefMissed" ${prefs.missedDoseAlerts !== false ? "checked" : ""}> Missed dose alerts
            </label>
            <label style="display:flex; gap:8px; align-items:center; font-size:13px; margin-bottom:6px;">
              <input type="checkbox" id="prefAppt" ${prefs.appointmentUpdates !== false ? "checked" : ""}> Appointment updates
            </label>
            <label style="display:flex; gap:8px; align-items:center; font-size:13px;">
              <input type="checkbox" id="prefMsg" ${prefs.careMessages !== false ? "checked" : ""}> Care team messages
            </label>
          </div>
          <button type="submit" class="btn btn-primary">Save Settings</button>
        </form>
      </div>

      <div class="card">
        <h2 class="card-title">Security & Password</h2>
        <p class="card-subtitle" style="margin-bottom:16px;">Changing your password invalidates all older sessions</p>
        <form id="settingsPasswordForm">
          <div class="form-group">
            <label class="form-label">Current Password</label>
            <input type="password" class="form-control" id="curPass" required>
          </div>
          <div class="form-group">
            <label class="form-label">New Password (min 6 chars)</label>
            <input type="password" class="form-control" id="newPass" minlength="6" required>
          </div>
          <button type="submit" class="btn btn-secondary">Update Password</button>
        </form>
      </div>
    </div>
  `;

  document.getElementById("settingsProfileForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: document.getElementById("setName").value.trim(),
        phone: document.getElementById("setPhone").value.trim(),
        notificationPreferences: {
          medicationReminders: document.getElementById("prefMed").checked,
          missedDoseAlerts: document.getElementById("prefMissed").checked,
          appointmentUpdates: document.getElementById("prefAppt").checked,
          careMessages: document.getElementById("prefMsg").checked
        }
      };
      if (user.role === "DOCTOR") {
        payload.specialty = document.getElementById("setSpecialty").value.trim();
        payload.consultationFee = Number(document.getElementById("setFee").value);
        payload.address = document.getElementById("setAddress").value.trim();
        payload.availableHours = document.getElementById("setHours").value.trim();
      }
      const res = await apiRequest("/auth/profile", {
        method: "PUT",
        body: JSON.stringify(payload)
      });
      showToast("Profile & preferences saved");
      if (onUpdated) onUpdated(res.data);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  document.getElementById("settingsPasswordForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: document.getElementById("curPass").value,
          newPassword: document.getElementById("newPass").value
        })
      });
      document.getElementById("settingsPasswordForm").reset();
      showToast("Password updated successfully");
    } catch (err) {
      showToast(err.message, "error");
    }
  };
}

export function renderProgressRing(percent, { size = 54, stroke = 5, coral = false } = {}) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const strokeColor = coral ? "var(--brand-coral)" : "var(--brand-teal)";
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg); flex-shrink:0;">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--brand-mint)" stroke-width="${stroke}" />
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="${stroke}"
        stroke-dasharray="${circ}" stroke-dashoffset="${offset}" stroke-linecap="round" />
    </svg>
  `;
}

function setupCommandPalette(navItems, onNavigate) {
  let backdrop = document.getElementById("mbCmdPalette");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "mbCmdPalette";
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="cmd-panel" role="dialog" aria-label="Quick navigation">
        <div class="cmd-input-row">
          <i class="fa-solid fa-magnifying-glass" style="color:var(--text-muted);"></i>
          <input type="text" id="mbCmdInput" placeholder="Jump to any section..." autocomplete="off">
          <span class="kbd-pill">ESC</span>
        </div>
        <div class="cmd-results" id="mbCmdResults"></div>
      </div>
    `;
    document.body.appendChild(backdrop);
  }

  const input = document.getElementById("mbCmdInput");
  const resultsEl = document.getElementById("mbCmdResults");
  const trigger = document.getElementById("openCmdPaletteBtn");

  function jumpTo(sectionId) {
    backdrop.classList.remove("open");
    const btn = document.querySelector(`#sidebarNav .nav-item[data-section="${sectionId}"]`);
    if (btn) btn.click();
    else if (onNavigate) onNavigate(sectionId);
  }

  function renderResults(query = "") {
    const q = query.trim().toLowerCase();
    const matches = navItems.filter((n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q));
    resultsEl.innerHTML = matches.length
      ? matches
          .map(
            (m, i) => `
          <button type="button" class="cmd-option ${i === 0 ? "selected" : ""}" data-sec="${m.id}">
            <span><i class="fa-solid ${m.icon}" style="width:20px; color:var(--brand-teal);"></i> ${escapeHtml(m.label)}</span>
            <span class="kbd-pill">↵</span>
          </button>`
          )
          .join("")
      : `<div style="padding:18px; text-align:center; font-size:13px; color:var(--text-muted);">No matching sections</div>`;

    resultsEl.querySelectorAll(".cmd-option").forEach((opt) => {
      opt.onclick = () => jumpTo(opt.dataset.sec);
    });
  }

  function openPalette() {
    backdrop.classList.add("open");
    input.value = "";
    renderResults("");
    setTimeout(() => input.focus(), 20);
  }

  if (trigger) trigger.onclick = openPalette;

  backdrop.onclick = (e) => {
    if (e.target === backdrop) backdrop.classList.remove("open");
  };

  input.oninput = () => renderResults(input.value);
  input.onkeydown = (e) => {
    if (e.key === "Escape") backdrop.classList.remove("open");
    if (e.key === "Enter") {
      const first = resultsEl.querySelector(".cmd-option");
      if (first) jumpTo(first.dataset.sec);
    }
  };

  if (!window.__mbCmdKeyBound) {
    window.__mbCmdKeyBound = true;
    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const el = document.getElementById("mbCmdPalette");
        if (el?.classList.contains("open")) el.classList.remove("open");
        else openPalette();
      }
    });
  }
}
