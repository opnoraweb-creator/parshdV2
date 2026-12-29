
import { auth, db } from "../js/firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

/*
 * PARSHD V2 COMPLAINTS
 * Collections: parshads/{uid}, wards/{wardId}, complaints/{complaintId}
 * Complaints are loaded only for the authenticated Parshad's assigned Wards.
 */

const $ = (id) => document.getElementById(id);

const ui = {
  account: $("accountInfo"),
  container: $("complaintsContainer"),
  notice: $("pageNotice"),
  modal: $("detailsModal"),
  details: $("detailsContent"),
  close: $("closeModal"),
  refresh: $("refreshButton"),
  all: $("allCount"),
  fresh: $("newCount"),
  pending: $("pendingCount"),
  solved: $("solvedCount")
};

const state = {
  user: null,
  parshad: null,
  wards: [],
  complaints: [],
  filter: "all",
  busy: new Set()
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[ch]));
}

function showNotice(message) {
  ui.notice.textContent = message;
  ui.notice.hidden = false;
}

function clearNotice() {
  ui.notice.textContent = "";
  ui.notice.hidden = true;
}

function timeValue(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value.seconds === "number") return value.seconds * 1000;

  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDate(value) {
  const ms = timeValue(value);

  return ms
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(ms))
    : "—";
}

function statusLabel(status) {
  return ({
    new: "New",
    pending: "Pending",
    solved: "Solved"
  })[status] || "New";
}

function mediaList(complaint) {
  const media = complaint.media || {};
  const images = Array.isArray(media.images) ? media.images : [];

  return {
    images,
    video: media.video || null
  };
}

function assignedWardIds(data) {
  const ids = Array.isArray(data.assignedWardIds)
    ? data.assignedWardIds
    : [];

  const primary = String(
    data.primaryWardId || data.wardId || ""
  ).trim();

  return [
    ...new Set([
      primary,
      ...ids.map(String)
    ].filter(Boolean))
  ];
}

function wardCaption(ward) {
  const num =
    ward.wardNumber ||
    ward.number ||
    ward.name ||
    ward.wardName ||
    "Ward";

  const place = [
    ward.localBodyName,
    ward.subdivisionName,
    ward.districtName,
    ward.stateName
  ].filter(Boolean).join(", ");

  return `Ward ${num}${place ? " — " + place : ""}`;
}

async function waitForUser() {
  if (auth.currentUser) return auth.currentUser;

  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};

    const timer = setTimeout(() => {
      unsubscribe();
      reject(
        new Error("Login session nahi mila. Please login karein.")
      );
    }, 12000);

    unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(user || null);
      },
      (error) => {
        clearTimeout(timer);
        unsubscribe();
        reject(error);
      }
    );
  });
}

async function initialize() {
  try {
    state.user = await waitForUser();

    if (!state.user) {
      throw new Error("Login session nahi mila.");
    }

    const parshadSnap = await getDoc(
      doc(db, "parshads", state.user.uid)
    );

    if (!parshadSnap.exists()) {
      throw new Error("Parshad account record nahi mila.");
    }

    state.parshad = parshadSnap.data();

    if (
      state.parshad.status &&
      !["approved", "active"].includes(
        String(state.parshad.status).toLowerCase()
      )
    ) {
      throw new Error(
        "Parshad account abhi active/approved nahi hai."
      );
    }

    if (state.parshad.approved === false) {
      throw new Error("Parshad account approval pending hai.");
    }

    const ids = assignedWardIds(state.parshad);

    if (!ids.length) {
      throw new Error(
        "Aapke account ke saath abhi koi Ward assign nahi hai."
      );
    }

    const wardResults = await Promise.all(
      ids.map((id) => getDoc(doc(db, "wards", id)))
    );

    state.wards = wardResults
      .filter((snap) => snap.exists())
      .map((snap) => ({
        id: snap.id,
        ...snap.data()
      }));

    if (!state.wards.length) {
      throw new Error("Assigned Ward record nahi mila.");
    }

    const invalid = state.wards.find(
      (ward) =>
        ward.parshadId &&
        ward.parshadId !== state.user.uid
    );

    if (invalid) {
      throw new Error(
        "Assigned Ward ownership mismatch. Admin se contact karein."
      );
    }

    ui.account.innerHTML = `
      <div>
        <strong>${esc(state.parshad.name || "Parshad")}</strong>
      </div>
      <div>
        Assigned Wards:
        <strong>
          ${state.wards.map((w) => esc(wardCaption(w))).join(" | ")}
        </strong>
      </div>
      <div>
        Complaint access:
        <strong>
          ${
            state.wards.every(
              (w) => w.complaintEnabled === false
            )
              ? "OFF"
              : "ON"
          }
        </strong>
      </div>
    `;

    initializeFilters();
    await loadComplaints();

  } catch (error) {
    console.error("V2 complaints initialization:", error);

    ui.container.innerHTML = `
      <div class="empty">
        ${esc(error.message || "Complaints page load nahi ho paya.")}
      </div>
    `;
  }
}

async function loadComplaints() {
  clearNotice();

  ui.container.innerHTML = `
    <div class="loading">Complaints load ho rahi hain...</div>
  `;

  ui.refresh.disabled = true;

  try {
    /*
     * IMPORTANT:
     * Both filters are required by the proposed Firestore Rules.
     * This prevents cross-Parshad complaint access.
     */

    const results = await Promise.all(
      state.wards.map(async (ward) => {
        const q = query(
          collection(db, "complaints"),
          where("wardId", "==", ward.id),
          where("parshadId", "==", state.user.uid)
        );

        return await getDocs(q);
      })
    );

    const unique = new Map();

    for (const snapshot of results) {
      snapshot.forEach((item) => {
        const data = item.data();

        // Additional client-side ownership check.
        if (
          !state.wards.some(
            (w) => w.id === data.wardId
          )
        ) {
          return;
        }

        if (data.parshadId !== state.user.uid) {
          return;
        }

        unique.set(item.id, {
          id: item.id,
          ...data
        });
      });
    }

    state.complaints = [...unique.values()].sort(
      (a, b) =>
        timeValue(b.createdAt) - timeValue(a.createdAt)
    );

    updateCounts();
    renderComplaints();

  } catch (error) {
    console.error("V2 complaints load error:", error);

    ui.container.innerHTML = `
      <div class="empty">
        Complaints load nahi ho payi:
        ${esc(error.message || "")}
      </div>
    `;

    if (error.code === "permission-denied") {
      showNotice(
        "Firebase permission denied. Firestore Rules aur complaint ownership check karein."
      );
    }

  } finally {
    ui.refresh.disabled = false;
  }
}

function initializeFilters() {
  document.querySelectorAll("[data-filter]").forEach(
    (button) => {
      button.addEventListener("click", () => {
        state.filter = button.dataset.filter || "all";

        document.querySelectorAll("[data-filter]").forEach(
          (b) => {
            b.classList.toggle("active", b === button);
          }
        );

        renderComplaints();
      });
    }
  );
}

function updateCounts() {
  ui.all.textContent = state.complaints.length;

  ui.fresh.textContent = state.complaints.filter(
    (c) => (c.status || "new") === "new"
  ).length;

  ui.pending.textContent = state.complaints.filter(
    (c) => c.status === "pending"
  ).length;

  ui.solved.textContent = state.complaints.filter(
    (c) => c.status === "solved"
  ).length;
}

function renderComplaints() {
  const list = state.complaints.filter(
    (c) =>
      state.filter === "all" ||
      (c.status || "new") === state.filter
  );

  if (!list.length) {
    ui.container.innerHTML = `
      <div class="empty">
        Is category mein abhi koi complaint nahi hai.
      </div>
    `;
    return;
  }

  ui.container.innerHTML = list.map((c) => {
    const status = c.status || "new";
    const media = mediaList(c);
    const count =
      media.images.length + (media.video ? 1 : 0);

    return `
      <article class="complaint-card">

        <div class="complaint-top">
          <div class="complaint-id">
            Complaint ID:
            ${esc(c.publicComplaintId || c.complaintId || c.id)}
          </div>

          <span class="status status-${esc(status)}">
            ${esc(statusLabel(status))}
          </span>
        </div>

        <div class="complaint-info">

          <div>
            <strong>Name:</strong>
            ${esc(c.citizenName || "—")}
          </div>

          <div>
            <strong>Mobile:</strong>
            ${esc(c.citizenPhone || "—")}
          </div>

          <div>
            <strong>Ward:</strong>
            ${esc(
              c.wardNumber ||
              wardCaption(
                state.wards.find((w) => w.id === c.wardId) || {}
              )
            )}
          </div>

          <div>
            <strong>Date:</strong>
            ${esc(formatDate(c.createdAt))}
          </div>

          <div>
            <strong>Complaint:</strong>
            ${esc(c.complaintText || "—").slice(0, 260)}
            ${
              String(c.complaintText || "").length > 260
                ? "…"
                : ""
            }
          </div>

          ${count ? `
            <div>
              <strong>Media:</strong>
              ${count} attachment(s)
            </div>
          ` : ""}

        </div>

        <div class="complaint-actions">

          <button
            class="btn btn-details"
            data-details="${esc(c.id)}"
          >
            Details
          </button>

          ${
            status !== "pending"
              ? `
                <button
                  class="btn btn-pending"
                  data-status="pending"
                  data-id="${esc(c.id)}"
                  ${state.busy.has(c.id) ? "disabled" : ""}
                >
                  Mark Pending
                </button>
              `
              : ""
          }

          ${
            status !== "solved"
              ? `
                <button
                  class="btn btn-solved"
                  data-status="solved"
                  data-id="${esc(c.id)}"
                  ${state.busy.has(c.id) ? "disabled" : ""}
                >
                  Mark Solved
                </button>
              `
              : ""
          }

        </div>

      </article>
    `;
  }).join("");

  ui.container.querySelectorAll("[data-details]").forEach(
    (button) => {
      button.addEventListener("click", () => {
        const complaint = state.complaints.find(
          (c) => c.id === button.dataset.details
        );

        if (complaint) showDetails(complaint);
      });
    }
  );

  ui.container.querySelectorAll("[data-status]").forEach(
    (button) => {
      button.addEventListener("click", () => {
        updateStatus(
          button.dataset.id,
          button.dataset.status
        );
      });
    }
  );
}

function safeMediaUrl(item) {
  if (!item) return "";

  const url =
    typeof item === "string"
      ? item
      : item.url || item.downloadURL || item.downloadUrl || "";

  try {
    const parsed = new URL(url);

    return ["https:", "http:"].includes(parsed.protocol)
      ? parsed.href
      : "";

  } catch {
    return "";
  }
}

function showDetails(c) {
  const { images, video } = mediaList(c);

  let html = `
    <div class="detail-row">
      <strong>Complaint ID:</strong>
      ${esc(c.publicComplaintId || c.complaintId || c.id)}
    </div>

    <div class="detail-row">
      <strong>Status:</strong>
      ${esc(statusLabel(c.status || "new"))}
    </div>

    <div class="detail-row">
      <strong>Name:</strong>
      ${esc(c.citizenName || "—")}
    </div>

    <div class="detail-row">
      <strong>Mobile:</strong>
      ${esc(c.citizenPhone || "—")}
    </div>

    <div class="detail-row">
      <strong>Ward:</strong>
      ${esc(c.wardNumber || c.wardId || "—")}
    </div>

    <div class="detail-row">
      <strong>Address:</strong>
      ${esc(c.address || "—")}
    </div>

    <div class="detail-row">
      <strong>Complaint:</strong>
      <div style="white-space:pre-wrap;margin-top:6px">
        ${esc(c.complaintText || "—")}
      </div>
    </div>

    <div class="detail-row">
      <strong>Date:</strong>
      ${esc(formatDate(c.createdAt))}
    </div>

    ${
      c.solvedAt
        ? `
          <div class="detail-row">
            <strong>Solved Date:</strong>
            ${esc(formatDate(c.solvedAt))}
          </div>
        `
        : ""
    }
  `;

  const loc = c.location || {};
  const lat = Number(loc.latitude);
  const lng = Number(loc.longitude);

  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    const mapUrl =
      `https://www.google.com/maps?q=${lat},${lng}`;

    html += `
      <div class="detail-row">
        <strong>GPS:</strong>
        <a
          class="map-link"
          href="${mapUrl}"
          target="_blank"
          rel="noopener noreferrer"
        >
          📍 Open Location
        </a>
      </div>
    `;

  } else if (c.locationText) {
    html += `
      <div class="detail-row">
        <strong>Location:</strong>
        ${esc(c.locationText)}
      </div>
    `;
  }

  if (images.length || video) {
    html += `
      <div class="media-section">
        <h3>Complaint Media</h3>
    `;

    if (images.length) {
      html += `
        <div class="image-grid">
          ${images.map((item) => {
            const url = safeMediaUrl(item);

            return url
              ? `
                <div>
                  <a
                    href="${esc(url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <img
                      src="${esc(url)}"
                      alt="Complaint photo"
                      loading="lazy"
                    >
                  </a>

                  <a
                    class="download-btn"
                    href="${esc(url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Image
                  </a>
                </div>
              `
              : "";
          }).join("")}
        </div>
      `;
    }

    const videoUrl = safeMediaUrl(video);

    if (videoUrl) {
      html += `
        <div class="video-box" style="margin-top:15px">
          <video
            controls
            preload="metadata"
            src="${esc(videoUrl)}"
          ></video>

          <br>

          <a
            class="download-btn"
            href="${esc(videoUrl)}"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Video
          </a>
        </div>
      `;
    }

    html += `</div>`;
  }

  if ((c.status || "new") !== "solved") {
    html += `
      <div class="complaint-actions" style="margin-top:18px">

        ${
          (c.status || "new") !== "pending"
            ? `
              <button
                class="btn btn-pending"
                data-modal-status="pending"
                data-id="${esc(c.id)}"
              >
                Mark Pending
              </button>
            `
            : ""
        }

        <button
          class="btn btn-solved"
          data-modal-status="solved"
          data-id="${esc(c.id)}"
        >
          Mark Solved
        </button>

      </div>
    `;
  }

  ui.details.innerHTML = html;
  ui.modal.classList.add("show");

  ui.details.querySelectorAll("[data-modal-status]").forEach(
    (button) => {
      button.addEventListener("click", async () => {
        await updateStatus(
          button.dataset.id,
          button.dataset.modalStatus
        );

        const updated = state.complaints.find(
          (item) => item.id === c.id
        );

        if (
          updated?.status === "solved" ||
          updated?.status === "pending"
        ) {
          closeModal();
        }
      });
    }
  );
}

function closeModal() {
  ui.modal.classList.remove("show");
}

async function updateStatus(id, newStatus) {
  if (!["pending", "solved"].includes(newStatus)) return;

  const complaint = state.complaints.find(
    (item) => item.id === id
  );

  if (!complaint || state.busy.has(id)) return;

  if (
    newStatus === "solved" &&
    !window.confirm(
      "Kya aap is complaint ko Solved mark karna chahte hain?"
    )
  ) {
    return;
  }

  state.busy.add(id);
  renderComplaints();

  try {
    // Verify assigned Ward before updating.
    if (
      !state.wards.some(
        (ward) => ward.id === complaint.wardId
      )
    ) {
      throw new Error(
        "Complaint aapke assigned Ward ki nahi hai."
      );
    }

    if (complaint.parshadId !== state.user.uid) {
      throw new Error(
        "Complaint ownership verify nahi ho payi."
      );
    }

    const update = {
      status: newStatus,
      updatedAt: serverTimestamp(),
      solvedAt:
        newStatus === "solved"
          ? serverTimestamp()
          : null
    };

    await updateDoc(
      doc(db, "complaints", id),
      update
    );

    complaint.status = newStatus;
    complaint.solvedAt =
      newStatus === "solved" ? new Date() : null;

    updateCounts();
    renderComplaints();

    if (newStatus === "solved") {
      showNotice(
        "Complaint Solved mark ho gayi. Record aur attached media preserve kiye gaye hain."
      );
    }

  } catch (error) {
    console.error(
      "V2 complaint status update:",
      error
    );

    showNotice(
      error.code === "permission-denied"
        ? "Status update permission denied. Firestore Rules mein Parshad ko assigned Ward complaints update access chahiye."
        : error.message || "Status update nahi ho paya."
    );

    await loadComplaints();

  } finally {
    state.busy.delete(id);
    renderComplaints();
  }
}

ui.close.addEventListener("click", closeModal);

ui.modal.addEventListener("click", (event) => {
  if (event.target === ui.modal) closeModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});

ui.refresh.addEventListener("click", loadComplaints);

initialize();
