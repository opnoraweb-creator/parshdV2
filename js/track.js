
import { db } from "./firebase-config.js";

import {
  collection,
  getDocs,
  query,
  where,
  limit
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================================
// PARSHD V2 — CITIZEN COMPLAINT TRACKING
// =====================================================

const State = {
  wardId: null,
  loading: false
};

const $ = (id) => document.getElementById(id);

// =====================================================
// URL PARAMETERS
// =====================================================

function getURLParameters() {
  const params = new URLSearchParams(location.search);

  return {
    wardId: params.get("wardId") || params.get("ward"),
    complaintId:
      params.get("complaintId") ||
      params.get("complaint") ||
      ""
  };
}

// =====================================================
// NOTICE
// =====================================================

function showNotice(message, type = "error") {
  const notice = $("trackNotice");

  if (!notice) return;

  notice.textContent = message;
  notice.style.display = "block";

  if (type === "success") {
    notice.style.background = "#dcfce7";
    notice.style.color = "#166534";
  } else {
    notice.style.background = "#fee2e2";
    notice.style.color = "#991b1b";
  }
}

function clearNotice() {
  const notice = $("trackNotice");

  if (notice) {
    notice.style.display = "none";
    notice.textContent = "";
  }
}

// =====================================================
// BUTTON STATE
// =====================================================

function setLoading(value) {
  State.loading = value;

  const button = $("trackButton");

  if (!button) return;

  button.disabled = value;
  button.textContent = value ? "खोज रहे हैं..." : "Track करें";
}

// =====================================================
// SAFE TEXT
// =====================================================

function setText(id, value) {
  const element = $(id);

  if (element) {
    element.textContent =
      value === null || value === undefined || value === ""
        ? "—"
        : String(value);
  }
}

// =====================================================
// DATE FORMAT
// =====================================================

function formatDate(value) {
  if (!value) return "—";

  let date;

  if (typeof value.toDate === "function") {
    date = value.toDate();
  } else if (value instanceof Date) {
    date = value;
  } else {
    date = new Date(value);
  }

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString("hi-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

// =====================================================
// STATUS LABEL
// =====================================================

function getStatusDetails(status) {
  const normalized = String(status || "new")
    .toLowerCase()
    .trim();

  const statuses = {
    new: {
      label: "नई शिकायत",
      className: "status-new"
    },

    pending: {
      label: "प्रक्रिया में",
      className: "status-pending"
    },

    in_progress: {
      label: "प्रक्रिया में",
      className: "status-pending"
    },

    solved: {
      label: "समाधान हो गया",
      className: "status-solved"
    },

    resolved: {
      label: "समाधान हो गया",
      className: "status-solved"
    }
  };

  return statuses[normalized] || {
    label: "स्थिति अपडेट हो रही है",
    className: "status-new"
  };
}

// =====================================================
// RENDER RESULT
// =====================================================

function renderResult(data) {
  $("trackResult").style.display = "block";

  setText("resultComplaintId", data.publicComplaintId);
  setText("resultWard", data.wardNumber);
  setText("resultName", data.citizenName);
  setText("resultComplaint", data.complaintText);

  setText("resultDate", formatDate(data.createdAt));

  const status = getStatusDetails(data.status);

  const statusElement = $("resultStatus");

  if (statusElement) {
    statusElement.textContent = status.label;
    statusElement.className =
      `status-badge ${status.className}`;
  }

  const solvedDateRow = $("solvedDateRow");

  if (
    data.solvedAt &&
    solvedDateRow
  ) {
    solvedDateRow.style.display = "flex";

    setText(
      "resultSolvedDate",
      formatDate(data.solvedAt)
    );
  } else if (solvedDateRow) {
    solvedDateRow.style.display = "none";
  }
}

// =====================================================
// FIND COMPLAINT
// =====================================================

async function findComplaint(inputId) {
  const complaintId = inputId.trim();

  if (!complaintId) {
    throw new Error("कृपया Complaint ID दर्ज करें।");
  }

  // Search by publicComplaintId.
  // When a URL contains the Firestore complaint ID,
  // also support direct document lookup.

  let result = null;

  if (
    State.wardId &&
    complaintId.length < 150
  ) {
    const { doc, getDoc } =
      await import("https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js");

    const directRef = doc(db, "complaints", complaintId);
    const directSnap = await getDoc(directRef);

    if (directSnap.exists()) {
      const directData = directSnap.data();

      if (directData.wardId === State.wardId) {
        result = directData;
      }
    }
  }

  if (!result) {
    const constraints = [
      where("publicComplaintId", "==", complaintId),
      limit(1)
    ];

    if (State.wardId) {
      constraints.unshift(
        where("wardId", "==", State.wardId)
      );
    }

    const complaintsQuery = query(
      collection(db, "complaints"),
      ...constraints
    );

    const snapshot = await getDocs(complaintsQuery);

    if (!snapshot.empty) {
      result = snapshot.docs[0].data();
    }
  }

  if (!result) {
    throw new Error(
      "इस Complaint ID से कोई शिकायत नहीं मिली। कृपया ID जाँचें।"
    );
  }

  return result;
}

// =====================================================
// FORM SUBMIT
// =====================================================

async function handleTrack(event) {
  event.preventDefault();

  if (State.loading) return;

  clearNotice();

  $("trackResult").style.display = "none";

  const input = $("complaintId");
  const complaintId = input?.value.trim() || "";

  try {
    setLoading(true);

    const complaint = await findComplaint(complaintId);

    renderResult(complaint);

    showNotice(
      "शिकायत की जानकारी मिल गई।",
      "success"
    );

  } catch (error) {
    console.error("Tracking error:", error);

    showNotice(
      error.message || "शिकायत की जानकारी प्राप्त नहीं हो सकी।"
    );

  } finally {
    setLoading(false);
  }
}

// =====================================================
// INITIALIZE
// =====================================================

function initialize() {
  const params = getURLParameters();

  State.wardId = params.wardId || null;

  const form = $("trackForm");

  if (form) {
    form.addEventListener("submit", handleTrack);
  }

  const backButton = $("backToWard");

  if (backButton && State.wardId) {
    backButton.href =
      `./index.html?wardId=${encodeURIComponent(State.wardId)}`;
  }

  const input = $("complaintId");

  if (input && params.complaintId) {
    input.value = params.complaintId;

    // Automatically track when opened from complaint success page.
    handleTrack(new Event("submit", {
      cancelable: true
    }));
  }
}

document.addEventListener(
  "DOMContentLoaded",
  initialize
);

window.ParshdTracking = {
  search: findComplaint
};
