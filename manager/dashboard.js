import {
  auth,
  authPersistenceReady,
  functions
} from "../js/firebase-config.js";

import {
  onAuthStateChanged,
  getIdTokenResult,
  signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  httpsCallable
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

const OWNER_UID = "FXiJxBuYW2ObxLtjWeIey9pNOdE3";

const totalElement = document.getElementById("totalParshads");
const activeElement = document.getElementById("activeParshads");
const approvedElement = document.getElementById("approvedParshads");
const noticeElement = document.getElementById("dashboardNotice");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");

let currentOwner = null;

function showNotice(message, type = "error") {
  noticeElement.textContent = message;
  noticeElement.className = `notice ${type}`;
}

function hideNotice() {
  noticeElement.textContent = "";
  noticeElement.className = "notice";
}

function setLoading(loading) {
  refreshButton.disabled = loading;
  refreshButton.textContent = loading ? "Loading..." : "Refresh Data";
}

function displayOverview(data) {
  totalElement.textContent = data.total ?? 0;
  activeElement.textContent = data.active ?? 0;
  approvedElement.textContent = data.approved ?? 0;
}

async function loadDashboardData() {
  if (!currentOwner) return;

  hideNotice();
  setLoading(true);

  try {
    const getOverview = httpsCallable(
      functions,
      "getParshdV2OwnerDashboardOverview"
    );

    const result = await getOverview();

    if (!result.data || result.data.success !== true) {
      throw new Error("Invalid dashboard response.");
    }

    displayOverview(result.data);

  } catch (error) {
    console.error("Dashboard data error:", error);

    showNotice(
      error.message || "Dashboard data load nahi ho saka."
    );

  } finally {
    setLoading(false);
  }
}

async function verifyOwner(user) {
  if (!user || user.uid !== OWNER_UID) {
    await signOut(auth);
    window.location.replace("./login.html");
    return false;
  }

  await user.reload();

  if (!user.emailVerified) {
    showNotice("Manager email verification required.");
    await signOut(auth);
    window.location.replace("./login.html");
    return false;
  }

  const tokenResult = await getIdTokenResult(user, true);

  if (tokenResult.claims.managerRole !== "owner") {
    showNotice("Owner authorization not found.");
    await signOut(auth);
    window.location.replace("./login.html");
    return false;
  }

  currentOwner = user;
  await loadDashboardData();
  await loadParshadList();
  await loadReplacementRequests();

  return true;
}

refreshButton.addEventListener("click", () => {
  loadDashboardData();
});

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;

  try {
    await signOut(auth);
    window.location.replace("./login.html");
  } catch (error) {
    console.error("Logout error:", error);
    showNotice("Logout nahi ho saka. Dobara try karein.");
    logoutButton.disabled = false;
  }
});

async function initializeDashboard() {
  try {
    await authPersistenceReady;

    onAuthStateChanged(auth, async (user) => {
      try {
        if (!user) {
          window.location.replace("./login.html");
          return;
        }

        await verifyOwner(user);

      } catch (error) {
        console.error("Owner verification error:", error);
        showNotice("Owner verification failed.");
        await signOut(auth);
        window.location.replace("./login.html");
      }
    });

  } catch (error) {
    console.error("Dashboard initialization error:", error);
    showNotice("Dashboard initialize nahi ho saka.");
  }
}

initializeDashboard();



// PARSHAD_MANAGEMENT_LOGIC

const parshadTableBody = document.getElementById("parshadTableBody");
const parshadSearch = document.getElementById("parshadSearch");
const parshadCount = document.getElementById("parshadCount");
const parshadNotice = document.getElementById("parshadNotice");
const refreshParshadsButton = document.getElementById("refreshParshadsButton");

let allParshads = [];

function escapeParshadHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showParshadNotice(message) {
  parshadNotice.textContent = message;
  parshadNotice.className = "notice error";
}

function renderParshads() {
  const query = parshadSearch.value.trim().toLowerCase();

  const filtered = allParshads.filter((parshad) => {
    const searchable = [
      parshad.name,
      parshad.email,
      parshad.phone,
      parshad.wardNumber,
      parshad.areaName,
      parshad.districtName,
      parshad.localBodyName
    ].join(" ").toLowerCase();

    return searchable.includes(query);
  });

  parshadCount.textContent =
    `${filtered.length} of ${allParshads.length} accounts`;

  if (filtered.length === 0) {
    parshadTableBody.innerHTML =
      '<tr><td colspan="7">No Parshad accounts found.</td></tr>';
    return;
  }

  parshadTableBody.innerHTML = filtered.map((parshad) => {
    const status = String(parshad.status || "unknown").toLowerCase();
    const safeStatus = escapeParshadHTML(status);
    const registered = parshad.createdAt
      ? new Date(parshad.createdAt).toLocaleDateString("en-IN")
      : "—";

    return `
      <tr>
        <td>
          <strong>${escapeParshadHTML(parshad.name || "Unnamed")}</strong>
        </td>
        <td>
          ${escapeParshadHTML(parshad.email || "—")}<br>
          ${escapeParshadHTML(parshad.phone || "—")}
        </td>
        <td>
          Tehsil: ${escapeParshadHTML(parshad.subdivisionName || "—")}<br>
          District: ${escapeParshadHTML(parshad.districtName || "—")}
        </td>
        <td>
          ${escapeParshadHTML(parshad.wardNumber || "—")}<br>
          ${escapeParshadHTML(parshad.areaName || "")}
        </td>
        <td>
          <span class="parshad-status ${safeStatus}">
            ${safeStatus}
          </span>
          <br>
          ${parshad.approved ? "Approved" : "Not approved"}
        </td>
        <td>${escapeParshadHTML(registered)}</td>
        <td>
          <div class="parshad-actions">
            ${
              status === "active"
                ? `
                  <button class="parshad-action-btn pause"
                    data-action="pause"
                    data-uid="${escapeParshadHTML(parshad.uid)}">Pause</button>
                  <button class="parshad-action-btn deactivate"
                    data-action="deactivate"
                    data-uid="${escapeParshadHTML(parshad.uid)}">Deactivate</button>
                `
                : status === "paused"
                  ? `
                    <button class="parshad-action-btn resume"
                      data-action="resume"
                      data-uid="${escapeParshadHTML(parshad.uid)}">Resume</button>
                    <button class="parshad-action-btn deactivate"
                      data-action="deactivate"
                      data-uid="${escapeParshadHTML(parshad.uid)}">Deactivate</button>
                  `
                  : status === "deactivated"
                    ? `
                      <button class="parshad-action-btn reactivate"
                        data-action="reactivate"
                        data-uid="${escapeParshadHTML(parshad.uid)}">Reactivate</button>
                    `
                    : "—"
            }
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

async function loadParshadList() {
  if (!currentOwner) return;

  refreshParshadsButton.disabled = true;
  refreshParshadsButton.textContent = "Loading...";
  parshadCount.textContent = "Loading accounts...";
  parshadNotice.textContent = "";
  parshadNotice.className = "notice";

  try {
    const getParshadList = httpsCallable(
      functions,
      "getParshdV2OwnerParshadList"
    );

    const result = await getParshadList();

    if (!result.data || result.data.success !== true ||
        !Array.isArray(result.data.parshads)) {
      throw new Error("Invalid Parshad list response.");
    }

    allParshads = result.data.parshads;
    renderParshads();

  } catch (error) {
    console.error("Parshad list error:", error);
    parshadCount.textContent = "Unable to load accounts";
    parshadTableBody.innerHTML =
      '<tr><td colspan="7">Parshad list load nahi ho saki.</td></tr>';
    showParshadNotice(error.message || "Parshad list load nahi ho saki.");

  } finally {
    refreshParshadsButton.disabled = false;
    refreshParshadsButton.textContent = "Refresh List";
  }
}

parshadSearch.addEventListener("input", renderParshads);
refreshParshadsButton.addEventListener("click", loadParshadList);

// OWNER PARSHAD ACCOUNT ACTION HANDLER

parshadTableBody.addEventListener("click", async (event) => {
  const button = event.target.closest(".parshad-action-btn");
  if (!button || button.disabled) return;

  const action = button.dataset.action;
  const parshadUid = button.dataset.uid;

  const actionLabels = {
    pause: "pause this Parshad account",
    resume: "resume this Parshad account",
    deactivate: "deactivate this Parshad account",
    reactivate: "reactivate this Parshad account"
  };

  if (!actionLabels[action] || !parshadUid) return;

  const confirmed = window.confirm(
    `Are you sure you want to ${actionLabels[action]}?`
  );

  if (!confirmed) return;

  button.disabled = true;
  button.textContent = "Processing...";

  try {
    const manageParshad = httpsCallable(
      functions,
      "manageParshdV2OwnerParshad"
    );

    const result = await manageParshad({
      parshadUid,
      action
    });

    if (!result.data || result.data.success !== true) {
      throw new Error("Account action could not be completed.");
    }

    const successMessages = {
      pause: "Parshad account paused successfully.",
      resume: "Parshad account resumed successfully.",
      deactivate: "Parshad account deactivated successfully.",
      reactivate: "Parshad account reactivated successfully."
    };

    showParshadNotice(successMessages[action]);
    parshadNotice.className = "notice success";

    await loadParshadList();
    await loadDashboardData();

  } catch (error) {
    console.error("Parshad account action error:", error);
    showParshadNotice(
      error.message || "Account action failed. Please try again."
    );
    await loadParshadList();

  } finally {
    button.disabled = false;
  }
});


// ------------------------------------------------------------
// OWNER: WARD REPLACEMENT REQUESTS
// ------------------------------------------------------------

const replacementRequestsList = document.getElementById("replacementRequestsList");
const replacementRequestsCount = document.getElementById("replacementRequestsCount");
const replacementRequestsNotice = document.getElementById("replacementRequestsNotice");
const refreshReplacementRequestsButton = document.getElementById("refreshReplacementRequestsButton");

let allReplacementRequests = [];

function showReplacementNotice(message, type = "info") {
  if (!replacementRequestsNotice) return;
  replacementRequestsNotice.textContent = message;
  replacementRequestsNotice.className = `notice ${type}`;
  replacementRequestsNotice.style.display = "block";
}

function clearReplacementNotice() {
  if (!replacementRequestsNotice) return;
  replacementRequestsNotice.textContent = "";
  replacementRequestsNotice.style.display = "none";
}

function replacementDate(value) {
  if (!value) return "—";

  let date = null;
  if (typeof value === "string" || typeof value === "number") {
    date = new Date(value);
  } else if (typeof value.toDate === "function") {
    date = value.toDate();
  } else if (typeof value.seconds === "number") {
    date = new Date(value.seconds * 1000);
  }

  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString()
    : "—";
}

function replacementField(label, value) {
  return `
    <div class="replacement-field">
      <span>${escapeParshadHTML(label)}</span>
      <strong>${escapeParshadHTML(value ?? "—")}</strong>
    </div>
  `;
}

function renderReplacementRequests() {
  if (!replacementRequestsList || !replacementRequestsCount) return;

  replacementRequestsCount.textContent =
    `${allReplacementRequests.length} replacement request(s)`;

  if (!allReplacementRequests.length) {
    replacementRequestsList.innerHTML =
      '<p class="empty-state">No ward replacement requests found.</p>';
    return;
  }

  replacementRequestsList.innerHTML = allReplacementRequests.map((request) => {
    const applicant = request.applicant || {};
    const old = request.currentParshad || {};
    const status = applicant.status || "pending";
    const requestId = escapeParshadHTML(request.requestId || "");

    const canReview = ["pending", "more_info_required"].includes(status);

    const actions = canReview ? `
      <div class="replacement-actions">
        <button type="button" class="replacement-action approve"
          data-replacement-action="approve" data-request-id="${requestId}">
          Approve
        </button>
        <button type="button" class="replacement-action more-info"
          data-replacement-action="more_info" data-request-id="${requestId}">
          Request More Info
        </button>
        <button type="button" class="replacement-action reject"
          data-replacement-action="reject" data-request-id="${requestId}">
          Reject
        </button>
      </div>
    ` : "";

    return `
      <article class="replacement-card">
        <div class="replacement-card-header">
          <div>
            <h3>${escapeParshadHTML(applicant.name || "Applicant")}</h3>
            <p>Request ID: ${requestId}</p>
          </div>
          <span class="replacement-status ${escapeParshadHTML(status)}">
            ${escapeParshadHTML(status.replaceAll("_", " "))}
          </span>
        </div>

        <details class="replacement-details" ${canReview ? "open" : ""}>
          <summary>View / Hide Details</summary>
          <div class="replacement-details-content">
            <div class="replacement-details-grid">
          <div class="replacement-detail-panel">
            <h4>New Applicant</h4>
            ${replacementField("Name", applicant.name)}
            ${replacementField("Email", applicant.email)}
            ${replacementField("Phone", applicant.phone)}
            ${replacementField("Email Verified", applicant.emailVerified ? "Yes" : "No")}
          </div>

          <div class="replacement-detail-panel">
            <h4>Existing Parshad</h4>
            ${replacementField("Name", old.name)}
            ${replacementField("Email", old.email)}
            ${replacementField("Phone", old.phone)}
            ${replacementField("Account Status", old.status)}
          </div>

          <div class="replacement-detail-panel">
            <h4>Ward Details</h4>
            ${replacementField("State", applicant.stateName)}
            ${replacementField("District", applicant.districtName)}
            ${replacementField("Subdivision / Tehsil", applicant.subdivisionName)}
            ${replacementField("Local Body", applicant.localBodyName)}
            ${replacementField("Ward Number", applicant.wardNumber)}
            ${replacementField("Area", applicant.areaName)}
            ${replacementField("Submitted", replacementDate(applicant.createdAt))}
          </div>
        </div>

        ${applicant.reviewNote ? `
          <div class="replacement-review-note">
            <strong>Previous review note:</strong>
            ${escapeParshadHTML(applicant.reviewNote)}
          </div>
        ` : ""}

            ${actions}
          </div>
        </details>
      </article>
    `;
  }).join("");
}

async function loadReplacementRequests() {
  if (!replacementRequestsList) return;

  clearReplacementNotice();
  replacementRequestsList.innerHTML =
    '<p class="empty-state">Loading replacement requests...</p>';

  if (refreshReplacementRequestsButton) {
    refreshReplacementRequestsButton.disabled = true;
  }

  try {
    const callable = httpsCallable(
      functions,
      "getParshdV2OwnerReplacementRequests"
    );

    const result = await callable({});
    allReplacementRequests = Array.isArray(result.data?.requests)
      ? result.data.requests
      : [];

    renderReplacementRequests();
  } catch (error) {
    console.error("Replacement request loading failed:", error);
    replacementRequestsList.innerHTML =
      '<p class="empty-state">Could not load replacement requests.</p>';
    showReplacementNotice(
      error.message || "Unable to load replacement requests.",
      "error"
    );
  } finally {
    if (refreshReplacementRequestsButton) {
      refreshReplacementRequestsButton.disabled = false;
    }
  }
}

if (refreshReplacementRequestsButton) {
  refreshReplacementRequestsButton.addEventListener(
    "click",
    loadReplacementRequests
  );
}

if (replacementRequestsList) {
  replacementRequestsList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-replacement-action]");
    if (!button || button.disabled) return;

    const action = button.dataset.replacementAction;
    const requestId = button.dataset.requestId;

    if (!requestId || !["approve", "reject", "more_info"].includes(action)) {
      return;
    }

    let note = "";

    if (action === "reject" || action === "more_info") {
      note = window.prompt(
        action === "reject"
          ? "Enter the reason for rejection:"
          : "Enter the additional information required:"
      );

      if (note === null) return;
      note = note.trim();

      if (!note) {
        showReplacementNotice("A review note is required for this action.", "error");
        return;
      }
    }

    const actionLabel = {
      approve: "approve this replacement request",
      reject: "reject this replacement request",
      more_info: "request more information"
    }[action];

    if (!window.confirm(`Are you sure you want to ${actionLabel}?`)) return;

    button.disabled = true;

    try {
      const callable = httpsCallable(
        functions,
        "reviewParshdV2OwnerReplacementRequest"
      );

      const result = await callable({
        requestId,
        action,
        ...(note ? { note } : {})
      });

      showReplacementNotice(
        result.data?.message || "Request review completed.",
        "success"
      );

      await loadReplacementRequests();
    } catch (error) {
      console.error("Replacement request review failed:", error);
      showReplacementNotice(
        error.message || "Could not review this request.",
        "error"
      );
    } finally {
      button.disabled = false;
    }
  });
}
