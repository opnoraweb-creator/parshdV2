
import { db } from "./firebase-config.js";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================================
// PARSHD V2 — SECURE PUBLIC COMPLAINT TRACKING
// Collection: publicComplaintTracking/{complaintId}
// Private complaints collection is never read here.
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

  if (Number.isNaN(date.getTime())) return "—";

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
// RENDER PUBLIC RESULT
// =====================================================

function renderResult(data) {
  const resultBox = $("trackResult");
  if (!resultBox) return;

  resultBox.style.display = "block";

  setText("resultComplaintId", data.publicComplaintId || "—");
  setText("resultWard", data.wardNumber || "—");
  setText("resultName", data.citizenName || "—");
  setText("resultPhone", data.citizenPhone || "—");
  setText("resultAddress", data.address || "—");
  setText("resultComplaint", data.complaintText || "—");
  setText("resultDate", formatDate(data.createdAt));

  // Render uploaded photo/video safely.
  const mediaElement = $("resultMedia");

  if (mediaElement) {
    mediaElement.textContent = "";

    const media = data.media || {};
    const images = Array.isArray(media.images) ? media.images : [];
    const video = media.video || null;
    let hasMedia = false;

    function validMediaUrl(value) {
      try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
      } catch {
        return false;
      }
    }

    images.forEach((item, index) => {
      if (!item || !validMediaUrl(item.url)) return;

      hasMedia = true;

      const link = document.createElement("a");
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.style.display = "inline-block";
      link.style.margin = "5px";

      const image = document.createElement("img");
      image.src = item.url;
      image.alt = `शिकायत की फोटो ${index + 1}`;
      image.loading = "lazy";
      image.style.width = "120px";
      image.style.maxWidth = "100%";
      image.style.height = "auto";
      image.style.borderRadius = "8px";

      link.appendChild(image);
      mediaElement.appendChild(link);
    });

    if (video && validMediaUrl(video.url)) {
      hasMedia = true;

      const player = document.createElement("video");
      player.src = video.url;
      player.controls = true;
      player.preload = "metadata";
      player.style.display = "block";
      player.style.width = "100%";
      player.style.maxWidth = "320px";
      player.style.marginTop = "8px";

      mediaElement.appendChild(player);
    }

    if (!hasMedia) {
      mediaElement.textContent = "कोई फोटो/वीडियो उपलब्ध नहीं है।";
    }
  }

  const status = getStatusDetails(data.status);
  const statusElement = $("resultStatus");

  if (statusElement) {
    statusElement.textContent = status.label;
    statusElement.className =
      `status-badge ${status.className}`;
  }

  const solvedDateRow = $("solvedDateRow");

  if (data.solvedAt && solvedDateRow) {
    solvedDateRow.style.display = "flex";
    setText("resultSolvedDate", formatDate(data.solvedAt));
  } else if (solvedDateRow) {
    solvedDateRow.style.display = "none";
  }
}

// =====================================================
// FIND PUBLIC TRACKING RECORD
// =====================================================

async function findComplaint(inputId) {
  const complaintId = String(inputId || "").trim();

  if (!complaintId) {
    throw new Error("कृपया Complaint ID दर्ज करें।");
  }

  if (complaintId.length > 100) {
    throw new Error("Complaint ID सही नहीं है।");
  }

  const trackingCollection = collection(
    db,
    "publicComplaintTracking"
  );

  let result = null;

  // Direct lookup when opened from complaint submission success.
  // Document ID is the original Firestore complaint ID.
  if (/^[a-zA-Z0-9_-]{1,100}$/.test(complaintId)) {
    const directRef = doc(
      db,
      "publicComplaintTracking",
      complaintId
    );

    const directSnap = await getDoc(directRef);

    if (directSnap.exists()) {
      result = {
        id: directSnap.id,
        ...directSnap.data()
      };
    }
  }

  // Search using public complaint ID.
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

    const trackingQuery = query(
      trackingCollection,
      ...constraints
    );

    const snapshot = await getDocs(trackingQuery);

    if (!snapshot.empty) {
      const item = snapshot.docs[0];

      result = {
        id: item.id,
        ...item.data()
      };
    }
  }

  if (!result) {
    throw new Error(
      "इस Complaint ID से कोई शिकायत नहीं मिली। कृपया ID जाँचें।"
    );
  }

  // If Ward is provided in URL, verify the tracking record belongs to it.
  if (
    State.wardId &&
    result.wardId !== State.wardId
  ) {
    throw new Error("यह Complaint इस Ward से संबंधित नहीं है।");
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

  const resultBox = $("trackResult");
  if (resultBox) resultBox.style.display = "none";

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
      error.message ||
      "शिकायत की जानकारी प्राप्त नहीं हो सकी।"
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

    handleTrack({
      preventDefault() {}
    });
  }
}

document.addEventListener(
  "DOMContentLoaded",
  initialize
);

window.ParshdTracking = {
  search: findComplaint
};
