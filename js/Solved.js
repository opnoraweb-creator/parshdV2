
import { db } from "./firebase-config.js";

import {
  collection,
  query,
  where,
  getDocs,
  orderBy,
  limit
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================================
// PARSHD V2 — PUBLIC SOLVED COMPLAINTS
// =====================================================

const State = {
  wardId: null,
  loading: false
};

const $ = (id) => document.getElementById(id);

const MAX_RESULTS = 50;

// =====================================================
// URL
// =====================================================

function getWardId() {
  const params = new URLSearchParams(location.search);

  return (
    params.get("wardId") ||
    params.get("ward") ||
    null
  );
}

// =====================================================
// MESSAGE
// =====================================================

function showMessage(message) {
  const element = $("solvedMessage");

  if (!element) return;

  element.textContent = message;
  element.style.display = "block";
}

function hideMessage() {
  const element = $("solvedMessage");

  if (element) {
    element.style.display = "none";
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

  return date.toLocaleDateString("hi-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

// =====================================================
// SAFE ELEMENT
// =====================================================

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text !== undefined && text !== null) {
    element.textContent = String(text);
  }

  return element;
}

// =====================================================
// RENDER SINGLE CARD
// =====================================================

function renderCard(data) {
  const card = createElement("article", "solved-card");

  const top = createElement("div", "solved-card-top");

  const complaintId = createElement(
    "span",
    "solved-id",
    `Complaint ID: ${data.publicComplaintId || "—"}`
  );

  const badge = createElement(
    "span",
    "solved-badge",
    "✓ समाधान हो गया"
  );

  top.append(complaintId, badge);

  const heading = createElement(
    "h3",
    "",
    data.title || "नागरिक शिकायत"
  );

  const description = createElement(
    "p",
    "solved-description",
    data.publicDescription || data.complaintText || "शिकायत का विवरण उपलब्ध नहीं है।"
  );

  const meta = createElement("div", "solved-meta");

  const ward = createElement(
    "span",
    "",
    `Ward: ${data.wardNumber || "—"}`
  );

  const solvedDate = createElement(
    "span",
    "",
    `समाधान: ${formatDate(data.solvedAt)}`
  );

  meta.append(ward, solvedDate);

  card.append(top, heading, description, meta);

  return card;
}

// =====================================================
// LOAD SOLVED COMPLAINTS
// =====================================================

async function loadSolvedComplaints() {
  if (State.loading) return;

  if (!State.wardId) {
    showMessage(
      "Ward की जानकारी URL में नहीं मिली। कृपया Ward QR Code Scan करें।"
    );

    $("wardInformation").textContent = "Ward उपलब्ध नहीं है";
    return;
  }

  State.loading = true;

  const list = $("solvedList");

  if (list) {
    list.replaceChildren();
  }

  $("solvedCount").textContent = "…";

  showMessage("हल हुई शिकायतें लोड हो रही हैं...");

  try {
    // IMPORTANT:
    // This is a separate public collection.
    // Never expose private complaint documents directly
    // to unauthenticated visitors.

    const solvedQuery = query(
      collection(db, "publicSolvedComplaints"),
      where("wardId", "==", State.wardId),
      orderBy("solvedAt", "desc"),
      limit(MAX_RESULTS)
    );

    const snapshot = await getDocs(solvedQuery);

    const complaints = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    $("solvedCount").textContent = String(complaints.length);

    $("wardInformation").textContent =
      `Ward ID: ${State.wardId}`;

    if (complaints.length === 0) {
      showMessage(
        "इस Ward में अभी तक कोई शिकायत हल नहीं हुई है।"
      );

      return;
    }

    hideMessage();

    for (const complaint of complaints) {
      const card = renderCard(complaint);
      list.appendChild(card);
    }

  } catch (error) {
    console.error("Solved complaints loading error:", error);

    if (error.code === "failed-precondition") {
      showMessage(
        "Firebase में इस query के लिए index बनाना आवश्यक है।"
      );
    } else if (error.code === "permission-denied") {
      showMessage(
        "हल हुई शिकायतों को देखने की permission उपलब्ध नहीं है।"
      );
    } else {
      showMessage(
        "शिकायतों की जानकारी लोड नहीं हो सकी। कृपया दोबारा प्रयास करें।"
      );
    }

  } finally {
    State.loading = false;
  }
}

// =====================================================
// INITIALIZE
// =====================================================

function initialize() {
  State.wardId = getWardId();

  const backButton = $("backToWard");

  if (backButton && State.wardId) {
    backButton.href =
      `./index.html?wardId=${encodeURIComponent(State.wardId)}`;
  }

  $("refreshSolved")?.addEventListener(
    "click",
    loadSolvedComplaints
  );

  loadSolvedComplaints();
}

// =====================================================
// GLOBAL API
// =====================================================

window.ParshdSolvedComplaints = {
  reload: loadSolvedComplaints,
  getWardId: () => State.wardId
};

document.addEventListener(
  "DOMContentLoaded",
  initialize
);
