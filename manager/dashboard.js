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
