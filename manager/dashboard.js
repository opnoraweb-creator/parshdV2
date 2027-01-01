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
