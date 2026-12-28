// =========================================================
// PARSHD V2 — CITIZEN WARD PORTAL
// Uses globally unique Firestore ward document IDs.
// =========================================================

import { db } from "./firebase-config.js";

import {
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const DEFAULT_PROFILE = {
  name: "Parshad",
  designation: "Ward Parshad",
  wardNumber: "",
  areaName: "",
  profilePhoto: "assets/images/default-profile.png",
  partyLogo: "assets/images/default-logo.png",
  whatsapp: "",
  about: "",
  complaintEnabled: true
};

const State = {
  wardId: null,
  ward: null,
  profile: null
};

// ---------------------------------------------------------
// GET WARD ID FROM URL
// Supports:
// ?wardId=UNIQUE_ID
// ?ward=UNIQUE_ID
// /ward/UNIQUE_ID
// ---------------------------------------------------------

function getWardIdFromURL() {
  const params = new URLSearchParams(location.search);

  const fromQuery =
    params.get("wardId") ||
    params.get("ward");

  if (fromQuery) {
    return decodeURIComponent(fromQuery).trim();
  }

  const parts = location.pathname
    .split("/")
    .filter(Boolean);

  const index = parts.indexOf("ward");

  return index >= 0 && parts[index + 1]
    ? decodeURIComponent(parts[index + 1]).trim()
    : null;
}

// ---------------------------------------------------------
// UI HELPERS
// ---------------------------------------------------------

function show(id) {
  document.getElementById(id)?.classList.remove("hidden");
}

function hide(id) {
  document.getElementById(id)?.classList.add("hidden");
}

function setText(id, value) {
  const el = document.getElementById(id);

  if (el) {
    el.textContent = value ?? "";
  }
}

function setImage(id, value, fallback) {
  const el = document.getElementById(id);

  if (!el) return;

  el.src = value || fallback;

  el.onerror = () => {
    el.onerror = null;
    el.src = fallback;
  };
}

// ---------------------------------------------------------
// WHATSAPP NUMBER VALIDATION
// ---------------------------------------------------------

function normalizeWhatsApp(value) {
  let digits = String(value || "")
    .replace(/\D/g, "");

  if (digits.length === 10) {
    digits = `91${digits}`;
  }

  if (digits.length === 11 && digits.startsWith("0")) {
    digits = `91${digits.slice(1)}`;
  }

  return /^91[6-9]\d{9}$/.test(digits)
    ? digits
    : "";
}

// ---------------------------------------------------------
// LOAD WARD FROM FIRESTORE
// ---------------------------------------------------------

async function loadWard() {
  State.wardId = getWardIdFromURL();

  if (!State.wardId) {
    hide("appLoader");
    show("landingPage");
    return;
  }

  hide("landingPage");
  show("appLoader");

  try {
    const ref = doc(db, "wards", State.wardId);

    const snap = await getDoc(ref);

    if (!snap.exists()) {
      throw new Error(
        "इस QR से जुड़ा Ward उपलब्ध नहीं है। कृपया सही Ward QR scan करें।"
      );
    }

    State.ward = {
      id: snap.id,
      ...snap.data()
    };

    if (State.ward.active === false) {
      throw new Error(
        "यह Ward फिलहाल active नहीं है।"
      );
    }

    // Public display fields are copied onto the Ward document
    // by the Profile Manager.

    State.profile = {
      ...DEFAULT_PROFILE,
      ...State.ward
    };

    renderPortal();

    hide("appLoader");
    show("app");

  } catch (error) {
    console.error(
      "Citizen portal load failed:",
      error
    );

    hide("appLoader");
    hide("app");
    hide("landingPage");

    setText(
      "errorText",
      error.message || "Ward जानकारी load नहीं हो सकी।"
    );

    show("errorMessage");
  }
}

// ---------------------------------------------------------
// RENDER CITIZEN PORTAL
// ---------------------------------------------------------

function renderPortal() {
  const p = State.profile;

  const wardNumber =
    p.wardNumber ||
    p.wardNo ||
    p.number ||
    "—";

  const area =
    p.areaName ||
    p.area ||
    p.localBodyName ||
    "";

  setImage(
    "partyLogo",
    p.partyLogo,
    DEFAULT_PROFILE.partyLogo
  );

  setImage(
    "parshadPhoto",
    p.profilePhoto,
    DEFAULT_PROFILE.profilePhoto
  );

  setText(
    "headerWardArea",
    area || `Ward ${wardNumber}`
  );

  setText(
    "headerWardNumber",
    `${p.designation || "Ward Parshad"} · Ward ${wardNumber}`
  );

  setText(
    "designation",
    p.designation || "Ward Parshad"
  );

  setText(
    "parshadName",
    p.name || "Parshad"
  );

  setText(
    "wardNumber",
    wardNumber
  );

  setText(
    "infoWardNumber",
    wardNumber
  );

  setText(
    "profileAddress",
    area || "Ward Area"
  );

  setText(
    "infoWardArea",
    area || "—"
  );

  setText(
    "aboutText",
    p.about || ""
  );

  if (p.about && String(p.about).trim()) {
    show("aboutSection");
  }

  // State → District → Tehsil/Block → Local Body

  const breadcrumb = [
    p.stateName,
    p.districtName,
    p.subdivisionName,
    p.localBodyName
  ]
    .filter(Boolean)
    .join(" · ");

  setText(
    "locationBreadcrumb",
    breadcrumb
  );

  // WhatsApp contact

  const wa = normalizeWhatsApp(
    p.whatsapp || p.phone
  );

  const waButton =
    document.getElementById("whatsappButton");

  if (wa && waButton) {
    waButton.href = `https://wa.me/${wa}`;
    show("contactSection");
  }

  // Complaint availability

  const enabled = !(
    p.complaintEnabled === false ||
    p.complaintEnabled === "false" ||
    p.complaintEnabled === 0 ||
    p.complaintEnabled === "0"
  );

  if (!enabled) {
    hide("registerComplaintButton");
    show("complaintClosedMessage");
  }

  document.title =
    `${p.name || "Parshad"} | Ward ${wardNumber} | Parshd`;

  bindPortalActions();
}

// ---------------------------------------------------------
// NAVIGATION
// ---------------------------------------------------------

function goToComplaint() {
  if (State.profile?.complaintEnabled === false) {
    return;
  }

  location.href =
    `complaint.html?wardId=${encodeURIComponent(State.wardId)}`;
}

function goToTracking(solved = false) {
  const query = new URLSearchParams({
    wardId: State.wardId
  });

  if (solved) {
    query.set("status", "solved");
  }

  location.href =
    `track.html?${query.toString()}`;
}

// ---------------------------------------------------------
// BUTTON EVENTS
// ---------------------------------------------------------

function bindPortalActions() {

  document
    .getElementById("registerComplaintButton")
    ?.addEventListener("click", goToComplaint);

  document
    .getElementById("trackComplaintButton")
    ?.addEventListener("click", () => {
      goToTracking(false);
    });

  document
    .getElementById("solvedProblemsButton")
    ?.addEventListener("click", () => {
      goToTracking(true);
    });

  document
    .getElementById("menuComplaint")
    ?.addEventListener("click", () => {
      closeMenu();
      goToComplaint();
    });

  document
    .getElementById("menuTrack")
    ?.addEventListener("click", () => {
      closeMenu();
      goToTracking(false);
    });

  document
    .getElementById("menuSolved")
    ?.addEventListener("click", () => {
      closeMenu();
      goToTracking(true);
    });

  document
    .getElementById("menuHome")
    ?.addEventListener("click", () => {
      closeMenu();

      scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });

  document
    .getElementById("menuButton")
    ?.addEventListener("click", openMenu);

  document
    .getElementById("closeMenuButton")
    ?.addEventListener("click", closeMenu);

  document
    .getElementById("menuOverlay")
    ?.addEventListener("click", closeMenu);

  document
    .getElementById("reloadButton")
    ?.addEventListener("click", () => {
      location.reload();
    });
}

// ---------------------------------------------------------
// SIDE MENU
// ---------------------------------------------------------

function openMenu() {
  show("menuOverlay");

  document
    .getElementById("sideMenu")
    ?.classList.add("open");

  document
    .getElementById("sideMenu")
    ?.setAttribute("aria-hidden", "false");
}

function closeMenu() {
  hide("menuOverlay");

  document
    .getElementById("sideMenu")
    ?.classList.remove("open");

  document
    .getElementById("sideMenu")
    ?.setAttribute("aria-hidden", "true");
}

// ---------------------------------------------------------
// GLOBAL ACCESS
// ---------------------------------------------------------

window.ParshdCitizenPortal = {
  getState: () => ({ ...State }),
  reload: loadWard
};

// ---------------------------------------------------------
// INITIALIZE
// ---------------------------------------------------------

document.addEventListener(
  "DOMContentLoaded",
  loadWard
);
