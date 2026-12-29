import {
  auth,
  db,
  authPersistenceReady
} from "../js/firebase-config.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================================
// PARSHD V2 — WARD QR + POSTER
// =====================================================

const State = {
  parshad: null,
  wards: [],
  selectedWard: null,
  qr: null,
  portalURL: null
};

const $ = (id) => document.getElementById(id);

// =====================================================
// AUTH SESSION
// =====================================================

function waitForAuthUser() {
  return new Promise((resolve, reject) => {
    let unsubscribe = null;

    unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        unsubscribe?.();
        resolve(user);
      },
      (error) => {
        unsubscribe?.();
        reject(error);
      }
    );
  });
}

// =====================================================
// NOTICE
// =====================================================

function showNotice(message, type = "error") {
  const element = $("qrNotice");
  if (!element) return;

  element.textContent = message;
  element.style.display = "block";

  if (type === "success") {
    element.style.background = "#dcfce7";
    element.style.color = "#166534";
  } else {
    element.style.background = "#fee2e2";
    element.style.color = "#991b1b";
  }
}

function clearNotice() {
  const element = $("qrNotice");

  if (element) {
    element.textContent = "";
    element.style.display = "none";
  }
}

// =====================================================
// SAFE TEXT AND IMAGE
// =====================================================

function setText(id, value) {
  const element = $(id);

  if (element) {
    element.textContent =
      value === undefined || value === null || value === ""
        ? "—"
        : String(value);
  }
}

function setPosterImage(id, source, fallback) {
  const element = $(id);
  if (!element) return;

  element.onerror = () => {
    element.onerror = null;
    element.src = fallback;
  };

  element.src = source || fallback;
}

// =====================================================
// LOAD PARSHAD
// =====================================================

async function loadParshad() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "Parshad login उपलब्ध नहीं है। कृपया पहले Login करें।"
    );
  }

  const parshadRef = doc(db, "parshads", user.uid);
  const parshadSnap = await getDoc(parshadRef);

  if (!parshadSnap.exists()) {
    throw new Error("Parshad Profile नहीं मिली।");
  }

  State.parshad = {
    id: parshadSnap.id,
    ...parshadSnap.data()
  };

  return State.parshad;
}

// =====================================================
// LOAD ASSIGNED WARDS
// =====================================================

async function loadAssignedWards() {
  const parshad = State.parshad;
  const wardIds = new Set();

  if (parshad.primaryWardId) {
    wardIds.add(String(parshad.primaryWardId));
  }

  if (parshad.wardId) {
    wardIds.add(String(parshad.wardId));
  }

  if (Array.isArray(parshad.assignedWardIds)) {
    parshad.assignedWardIds.forEach((id) => {
      if (id) wardIds.add(String(id));
    });
  }

  if (wardIds.size === 0) {
    throw new Error("आपके Account में अभी कोई Ward Assign नहीं है।");
  }

  const wards = [];

  for (const wardId of wardIds) {
    const wardRef = doc(db, "wards", wardId);
    const wardSnap = await getDoc(wardRef);

    if (!wardSnap.exists()) continue;

    const ward = {
      id: wardSnap.id,
      ...wardSnap.data()
    };

    if (String(ward.parshadId || "") !== State.parshad.id) {
      continue;
    }

    wards.push(ward);
  }

  if (wards.length === 0) {
    throw new Error(
      "आपके Account से जुड़ा कोई सक्रिय Ward Record नहीं मिला।"
    );
  }

  State.wards = wards;
  renderWardOptions();
}

// =====================================================
// WARD DROPDOWN
// =====================================================

function renderWardOptions() {
  const select = $("wardSelect");
  if (!select) return;

  select.replaceChildren();

  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "Ward चुनें";
  select.appendChild(defaultOption);

  State.wards.forEach((ward) => {
    const option = document.createElement("option");
    option.value = ward.id;

    const number = ward.wardNumber || ward.number || "—";
    const name = ward.wardName || ward.name || "";

    option.textContent =
      `Ward ${number}${name ? " - " + name : ""}`;

    select.appendChild(option);
  });

  if (State.wards.length === 1) {
    select.value = State.wards[0].id;
    selectWard(State.wards[0].id);
  }
}

// =====================================================
// CREATE CITIZEN PORTAL URL
// =====================================================

function createPortalURL(wardId) {
  const portal = new URL(
    "../index.html",
    window.location.href
  );

  portal.search = "";
  portal.hash = "";
  portal.searchParams.set("wardId", wardId);

  return portal.toString();
}

// =====================================================
// RENDER POSTER DETAILS
// =====================================================

function renderPoster(ward) {
  const parshad = State.parshad || {};

  const name =
    parshad.name ||
    parshad.fullName ||
    ward.name ||
    "Parshad";

  const organization =
    parshad.organizationName ||
    ward.organizationName ||
    ward.localBodyName ||
    parshad.localBodyName ||
    "Ward Organization";

  const logo =
    parshad.partyLogoUrl ||
    ward.partyLogoUrl ||
    parshad.partyLogo ||
    ward.partyLogo ||
    parshad.organizationLogo ||
    "";

  const photo =
    parshad.profilePhotoUrl ||
    ward.profilePhotoUrl ||
    parshad.profilePhoto ||
    ward.profilePhoto ||
    parshad.photoURL ||
    "";

  setPosterImage(
    "posterLogo",
    logo,
    "../assets/images/default-logo.png"
  );

  setPosterImage(
    "posterProfilePhoto",
    photo,
    "../assets/images/default-profile.png"
  );

  setText("posterOrganizationName", organization);

  const wardNumber =
    ward.wardNumber ||
    ward.number ||
    "—";

  const wardTitle = `WARD ${wardNumber} COMPLAINT PORTAL`;

  setText("posterWardTitle", wardTitle);
  setText("posterParshadName", name);

  const footerParts = [
    ward.wardName,
    ward.localBodyName || parshad.localBodyName,
    ward.subdivisionName || parshad.subdivisionName,
    ward.districtName || parshad.districtName,
    ward.stateName || parshad.stateName,
    parshad.mobile || parshad.phone
  ].filter(Boolean);

  setText(
    "posterFooter",
    footerParts.length
      ? footerParts.join(" • ")
      : "Ward Representative"
  );
}

// =====================================================
// RESET QR
// =====================================================

function resetQR() {
  const container = $("qrCode");

  if (container) {
    container.replaceChildren();

    const placeholder = document.createElement("span");
    placeholder.className = "qr-placeholder";
    placeholder.textContent = "Ward चुनें।";

    container.appendChild(placeholder);
  }

  State.qr = null;
  State.portalURL = null;

  $("downloadQR").disabled = true;
  $("copyLink").disabled = true;
  $("openPortal").disabled = true;

  $("citizenLink").textContent =
    "Citizen Portal Link यहाँ दिखाई देगा।";
}

// =====================================================
// SELECT WARD
// =====================================================

function selectWard(wardId) {
  clearNotice();

  const ward = State.wards.find(
    (item) => item.id === wardId
  );

  if (!ward) {
    State.selectedWard = null;

    $("wardDetails").style.display = "none";

    resetQR();
    return;
  }

  State.selectedWard = ward;

  const wardNumber =
    ward.wardNumber ||
    ward.number ||
    "—";

  setText("wardNumber", wardNumber);

  setText(
    "wardName",
    ward.wardName || ward.name || "—"
  );

  setText("localBody", ward.localBodyName);
  setText("districtName", ward.districtName);
  setText("stateName", ward.stateName);
  setText("uniqueWardId", ward.id);

  $("wardDetails").style.display = "block";

  renderPoster(ward);
  generateQR(ward);
}

// =====================================================
// GENERATE QR
// =====================================================

function generateQR(ward) {
  const container = $("qrCode");

  if (!container) return;

  if (typeof window.QRCode !== "function") {
    showNotice(
      "QR Code Library लोड नहीं हुई। Internet Connection जाँचें।"
    );
    return;
  }

  container.replaceChildren();

  const portalURL = createPortalURL(ward.id);
  State.portalURL = portalURL;

  try {
    State.qr = new window.QRCode(container, {
      text: portalURL,
      width: 240,
      height: 240,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: window.QRCode.CorrectLevel.H
    });

    $("citizenLink").textContent = portalURL;

    $("downloadQR").disabled = false;
    $("copyLink").disabled = false;
    $("openPortal").disabled = false;

  } catch (error) {
    console.error("QR generation error:", error);
    showNotice("QR Code नहीं बन सका।");
  }
}

// =====================================================
// DOWNLOAD COMPLETE POSTER
// =====================================================

async function downloadQR() {
  if (!State.selectedWard || !State.portalURL) {
    showNotice("पहले Ward चुनें।");
    return;
  }

  if (typeof window.html2canvas !== "function") {
    showNotice(
      "Poster Download Library लोड नहीं हुई।"
    );
    return;
  }

  const button = $("downloadQR");
  button.disabled = true;
  button.textContent = "Poster तैयार हो रहा है...";

  try {
    const poster = $("poster");

    const images = Array.from(poster.querySelectorAll("img"));

    await Promise.all(
      images.map((img) => {
        if (img.complete) return Promise.resolve();

        return new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
        });
      })
    );

    const canvas = await window.html2canvas(poster, {
      scale: 2,
      backgroundColor: "#ffffff",
      useCORS: true,
      allowTaint: false,
      logging: false
    });

    const imageURL = canvas.toDataURL("image/png");

    const wardNumber =
      State.selectedWard.wardNumber ||
      State.selectedWard.number ||
      "ward";

    const link = document.createElement("a");

    link.href = imageURL;
    link.download = `Parshd-Ward-${wardNumber}-Poster.png`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    showNotice(
      "पूरा Ward Poster डाउनलोड हो गया।",
      "success"
    );

  } catch (error) {
    console.error("Poster download error:", error);

    showNotice(
      "Poster डाउनलोड नहीं हुआ। कृपया दोबारा प्रयास करें।"
    );

  } finally {
    button.disabled = false;
    button.textContent = "पूरा Poster Download करें";
  }
}

// =====================================================
// COPY LINK
// =====================================================

async function copyLink() {
  if (!State.portalURL) return;

  try {
    await navigator.clipboard.writeText(State.portalURL);

    showNotice(
      "Citizen Portal Link कॉपी हो गया।",
      "success"
    );

  } catch (error) {
    console.error(error);

    showNotice(
      "Link Copy नहीं हो सका। कृपया manually copy करें।"
    );
  }
}

// =====================================================
// OPEN PORTAL
// =====================================================

function openPortal() {
  if (!State.portalURL) return;

  window.open(
    State.portalURL,
    "_blank",
    "noopener,noreferrer"
  );
}

// =====================================================
// INITIALIZE
// =====================================================

async function initialize() {
  $("wardSelect")?.addEventListener(
    "change",
    (event) => selectWard(event.target.value)
  );

  $("downloadQR")?.addEventListener(
    "click",
    downloadQR
  );

  $("copyLink")?.addEventListener(
    "click",
    copyLink
  );

  $("openPortal")?.addEventListener(
    "click",
    openPortal
  );

  try {
    await authPersistenceReady;

    const user = await waitForAuthUser();

    if (!user) {
      throw new Error(
        "Login Session नहीं मिली। कृपया दोबारा Login करें।"
      );
    }

    await loadParshad();
    await loadAssignedWards();

  } catch (error) {
    console.error("QR module error:", error);

    showNotice(
      error.message || "QR Module लोड नहीं हो सका।"
    );

    const select = $("wardSelect");

    if (select) {
      select.innerHTML =
        '<option value="">Ward उपलब्ध नहीं है</option>';
    }
  }
}

// =====================================================
// GLOBAL API
// =====================================================

window.ParshdQR = {
  reload: initialize,
  getSelectedWard: () => State.selectedWard,
  getPortalURL: () => State.portalURL
};

document.addEventListener(
  "DOMContentLoaded",
  initialize
);
