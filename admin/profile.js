
import { auth, db, storage, functions } from "../js/firebase-config.js";

import {
  onAuthStateChanged,
  reload,
  verifyBeforeUpdateEmail
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import { httpsCallable } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";

/*
 * PARSHD V2 PROFILE MANAGER
 *
 * Existing account:
 * parshads/{uid}
 *
 * Assigned ward:
 * wards/{wardId}
 *
 * Existing registration and ward assignment remain unchanged.
 */

// =====================================================
// ELEMENTS
// =====================================================

const $ = (id) => document.getElementById(id);

const el = {
  loading: $("pageLoading"),
  success: $("successMessage"),
  error: $("errorMessage"),
  info: $("infoMessage"),

  save: $("saveButton"),
  back: $("backButton"),
  currentEmail: $("currentEmail"),
  newEmail: $("newEmail"),
  changeEmail: $("changeEmailButton"),
  emailMessage: $("emailMessage"),

  name: $("name"),
  designation: $("designation"),
  wardIdentity: $("wardIdentity"),
  area: $("area"),
  organization: $("organizationName"),
  phone: $("phone"),
  whatsapp: $("whatsapp"),
  about: $("about"),
  complaint: $("complaintEnabled"),

  profileFile: $("profilePhoto"),
  logoFile: $("partyLogo"),

  profilePreview: $("profilePreview"),
  logoPreview: $("logoPreview"),

  qrLogo: $("qrTopLogo"),
  qrArea: $("qrAreaName"),
  qrTitle: $("qrMainTitle"),
  qrCode: $("qrCode"),
  qrUrl: $("qrUrl"),

  qrPhoto: $("qrParshadPhoto"),
  qrName: $("qrParshadName"),
  qrDesignation: $("qrDesignation"),
  qrOrganization: $("qrOrganization"),

  copy: $("copyQrUrlButton"),
  open: $("openPortalButton")
};

// =====================================================
// DEFAULT IMAGES
// =====================================================

function makePlaceholder(label) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg"
      width="400" height="400">

      <rect width="400" height="400"
        rx="45" fill="#f3f4f6"/>

      <circle cx="200" cy="145" r="75"
        fill="#d1d5db"/>

      <path d="M65 365c15-115 255-115 270 0"
        fill="#d1d5db"/>

      <text x="200" y="390"
        text-anchor="middle"
        font-family="Arial"
        font-size="22"
        fill="#6b7280">${label}</text>

    </svg>
  `;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const DEFAULT_PROFILE = makePlaceholder("PARSHAD");
const DEFAULT_LOGO = makePlaceholder("LOGO");

// =====================================================
// STATE
// =====================================================

let currentUser = null;
let parshadData = null;
let wardData = null;

let wardId = "";

let profilePhotoUrl = "";
let partyLogoUrl = "";
let portalUrl = "";

// =====================================================
// MESSAGES
// =====================================================

function showMessage(type, message) {
  for (const node of [
    el.success,
    el.error,
    el.info
  ]) {
    node.style.display = "none";
  }

  const target =
    type === "success"
      ? el.success
      : type === "info"
        ? el.info
        : el.error;

  target.textContent = message;
  target.style.display = "block";
}

function clearMessages() {
  for (const node of [
    el.success,
    el.error,
    el.info
  ]) {
    node.style.display = "none";
  }
}

function hideLoading() {
  el.loading.style.display = "none";
}

function clean(value) {
  return String(value ?? "").trim();
}

// =====================================================
// WARD DETAILS
// =====================================================

function getWardLabel(data = {}) {
  const number = clean(
    data.wardNumber ||
    data.number ||
    data.wardName
  );

  const localBody = clean(
    data.localBodyName ||
    data.localBody
  );

  const subdivision = clean(
    data.subdivisionName ||
    data.tehsilName ||
    data.blockName
  );

  const district = clean(data.districtName);
  const state = clean(data.stateName);

  const place = [
    localBody,
    subdivision,
    district,
    state
  ].filter(Boolean).join(", ");

  return [
    number
      ? `Ward ${number}`
      : clean(data.name || data.wardName || "Assigned Ward"),
    place
  ].filter(Boolean).join(" — ");
}

function getPortalUrl() {
  if (!wardId) return "";

  const url = new URL("../", window.location.href);

  url.searchParams.set("wardId", wardId);

  return url.toString();
}

// =====================================================
// IMAGE HANDLING
// =====================================================

function setImage(element, source, fallback) {
  if (!element) return;

  element.onerror = () => {
    element.onerror = null;
    element.src = fallback;
  };

  element.src = source || fallback;
}

// =====================================================
// QR POSTER
// =====================================================

function renderQr() {
  const p = parshadData || {};
  const w = wardData || {};

  const label = getWardLabel(w);

  // Area name
  el.qrArea.textContent = clean(
    w.areaName ||
    w.localBodyName ||
    p.areaName ||
    "WARD AREA"
  ).toUpperCase();

  // Ward title
  el.qrTitle.textContent = label
    ? `${label} COMPLAINT PORTAL`.toUpperCase()
    : "WARD COMPLAINT PORTAL";

  // Organization logo
  setImage(
    el.qrLogo,
    partyLogoUrl,
    DEFAULT_LOGO
  );

  // Parshad photo
  setImage(
    el.qrPhoto,
    profilePhotoUrl,
    DEFAULT_PROFILE
  );

  // Parshad name
  el.qrName.textContent = clean(
    p.name ||
    p.fullName ||
    w.name ||
    "Parshad"
  );

  // Designation
  el.qrDesignation.textContent = clean(
    p.designation ||
    w.designation ||
    "Ward Parshad"
  );

  // Organization name
  el.qrOrganization.textContent = clean(
    p.organizationName ||
    w.organizationName ||
    w.localBodyName ||
    "Organization"
  );

  // Citizen portal URL
  portalUrl = getPortalUrl();

  el.qrCode.replaceChildren();

  if (!portalUrl) {
    el.qrUrl.textContent =
      "Ward assignment milne ke baad QR generate hoga.";
    return;
  }

  el.qrUrl.textContent = portalUrl;

  if (typeof QRCode !== "undefined") {
    new QRCode(el.qrCode, {
      text: portalUrl,
      width: 200,
      height: 200,
      correctLevel: QRCode.CorrectLevel.H
    });
  } else {
    el.qrCode.textContent =
      "QR library load nahi hui.";
  }
}

// =====================================================
// FILL PROFILE FORM
// =====================================================

function fillForm() {
  const p = parshadData || {};
  const w = wardData || {};

  el.currentEmail.value = currentUser?.email || p.email || "";

  el.name.value = clean(
    p.name || p.fullName
  );

  el.designation.value = clean(
    p.designation || "Ward Parshad"
  );

  el.area.value = clean(
    p.areaName ||
    w.areaName ||
    w.localBodyName
  );

  el.organization.value = clean(
    p.organizationName ||
    w.organizationName
  );

  el.phone.value = clean(
    p.phone || p.mobile
  );

  el.whatsapp.value = clean(
    p.whatsapp ||
    p.phone ||
    p.mobile
  );

  el.about.value = clean(p.about);

  el.complaint.checked =
    w.complaintEnabled !== false;

  el.wardIdentity.value = wardId
    ? getWardLabel(w)
    : "No ward assigned";

  // Read existing saved image URLs
  profilePhotoUrl = clean(
    p.profilePhotoUrl ||
    p.profilePhoto ||
    w.profilePhotoUrl ||
    w.profilePhoto
  );

  partyLogoUrl = clean(
    p.partyLogoUrl ||
    p.partyLogo ||
    w.partyLogoUrl ||
    w.partyLogo
  );

  setImage(
    el.profilePreview,
    profilePhotoUrl,
    DEFAULT_PROFILE
  );

  setImage(
    el.logoPreview,
    partyLogoUrl,
    DEFAULT_LOGO
  );

  renderQr();
}

// =====================================================
// AUTH SESSION
// =====================================================

async function waitForUser() {
  if (auth.currentUser) {
    return auth.currentUser;
  }

  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};

    const timeout = setTimeout(() => {
      unsubscribe();

      reject(
        new Error(
          "Login session nahi mila. Please login karke dobara kholein."
        )
      );
    }, 12000);

    unsubscribe = onAuthStateChanged(
      auth,

      (user) => {
        clearTimeout(timeout);
        unsubscribe();
        resolve(user || null);
      },

      (error) => {
        clearTimeout(timeout);
        unsubscribe();
        reject(error);
      }
    );
  });
}

// =====================================================
// LOAD FIRESTORE DATA
// =====================================================

async function loadData() {
  currentUser = await waitForUser();

  if (!currentUser) {
    throw new Error(
      "Login session nahi mila. Please login karein."
    );
  }

  // Existing Parshad account
  const parshadSnap = await getDoc(
    doc(db, "parshads", currentUser.uid)
  );

  if (!parshadSnap.exists()) {
    throw new Error(
      "Parshad account record nahi mila."
    );
  }


  parshadData = parshadSnap.data();

  // Sync Firestore only after Firebase Auth confirms the new email.
  await reload(currentUser);
  await currentUser.getIdToken(true);

  if (
    currentUser.emailVerified === true &&
    currentUser.email &&
    currentUser.email !== parshadData.email
  ) {
    const syncEmail = httpsCallable(
      functions,
      "syncVerifiedParshadEmailV2"
    );

    await syncEmail();
    parshadData.email = currentUser.email;
  }


  if (
    parshadData.status &&
    !["approved", "active"].includes(
      String(parshadData.status).toLowerCase()
    )
  ) {
    throw new Error(
      "Aapka Parshad account abhi active/approved nahi hai."
    );
  }

  if (parshadData.approved === false) {
    throw new Error(
      "Parshad account approval pending hai."
    );
  }

  // Existing Ward assignment
  wardId = clean(
    parshadData.primaryWardId ||
    parshadData.wardId ||
    (
      Array.isArray(parshadData.assignedWardIds)
        ? parshadData.assignedWardIds[0]
        : ""
    )
  );

  if (wardId) {
    const wardSnap = await getDoc(
      doc(db, "wards", wardId)
    );

    if (!wardSnap.exists()) {
      throw new Error(
        "Assigned Ward record nahi mila. Admin/ward assignment check karein."
      );
    }

    wardData = wardSnap.data();

    if (
      wardData.parshadId &&
      wardData.parshadId !== currentUser.uid
    ) {
      throw new Error(
        "Yeh ward kisi doosre Parshad ko assigned hai."
      );
    }

  } else {
    wardData = null;

    showMessage(
      "info",
      "Abhi account ke saath koi Ward assign nahi hai. Profile details save ho sakti hain; QR ward assign hone ke baad banega."
    );
  }

  fillForm();
}

// =====================================================
// VALIDATION
// =====================================================

function validate() {
  const name = clean(el.name.value);
  const phone = clean(el.phone.value);
  const whatsapp = clean(el.whatsapp.value);

  if (!name) {
    throw new Error(
      "Parshad name enter karein."
    );
  }

  if (
    phone &&
    !/^[0-9]{10}$/.test(phone)
  ) {
    throw new Error(
      "Phone number 10 digit ka hona chahiye."
    );
  }

  if (
    whatsapp &&
    !/^[0-9]{10}$/.test(whatsapp)
  ) {
    throw new Error(
      "WhatsApp number 10 digit ka hona chahiye."
    );
  }

  return {
    name,
    phone,
    whatsapp
  };
}

function validateImage(file) {
  if (!file) return;

  if (
    ![
      "image/jpeg",
      "image/png",
      "image/webp"
    ].includes(file.type)
  ) {
    throw new Error(
      "Sirf JPG, PNG ya WEBP image upload karein."
    );
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error(
      "Image size 5 MB se kam honi chahiye."
    );
  }
}

// =====================================================
// UPLOAD PROFILE IMAGES
// =====================================================

async function uploadImage(file, kind) {
  if (!file) {
    return kind === "profile"
      ? profilePhotoUrl
      : partyLogoUrl;
  }

  validateImage(file);

  const extension =
    file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
        ? "webp"
        : "jpg";

  const path =
    `parshads/${currentUser.uid}/profile/${kind}-${Date.now()}.${extension}`;

  const destination = storageRef(
    storage,
    path
  );

  await uploadBytes(
    destination,
    file,
    {
      contentType: file.type
    }
  );

  return await getDownloadURL(destination);
}

// =====================================================
// SAVE PROFILE
// =====================================================

async function saveProfile() {
  clearMessages();

  let validated;

  try {
    validated = validate();

    validateImage(
      el.profileFile.files[0]
    );

    validateImage(
      el.logoFile.files[0]
    );

  } catch (error) {
    showMessage("error", error.message);
    return;
  }

  el.save.disabled = true;
  el.save.textContent = "Saving...";

  try {
    // Upload images only if new files selected
    const [
      newProfilePhoto,
      newPartyLogo
    ] = await Promise.all([
      uploadImage(
        el.profileFile.files[0],
        "profile"
      ),

      uploadImage(
        el.logoFile.files[0],
        "logo"
      )
    ]);

    const now = serverTimestamp();

    const profileUpdate = {
      name: validated.name,

      designation:
        clean(el.designation.value) ||
        "Ward Parshad",

      areaName: clean(el.area.value),

      organizationName:
        clean(el.organization.value),

      phone: validated.phone,

      whatsapp:
        validated.whatsapp ||
        validated.phone,

      about: clean(el.about.value),

      profilePhotoUrl: newProfilePhoto,

      partyLogoUrl: newPartyLogo,

      updatedAt: now
    };

    const batch = writeBatch(db);

    // Existing Parshad document
    batch.set(
      doc(db, "parshads", currentUser.uid),
      profileUpdate,
      { merge: true }
    );

    // Existing assigned Ward document
    if (wardId && wardData) {
      batch.set(
        doc(db, "wards", wardId),
        {
          name: validated.name,

          designation:
            profileUpdate.designation,

          areaName:
            profileUpdate.areaName,

          organizationName:
            profileUpdate.organizationName,

          phone:
            profileUpdate.phone,

          whatsapp:
            profileUpdate.whatsapp,

          about:
            profileUpdate.about,

          profilePhotoUrl:
            newProfilePhoto,

          partyLogoUrl:
            newPartyLogo,

          complaintEnabled:
            el.complaint.checked,

          updatedAt: now
        },
        { merge: true }
      );
    }

    await batch.commit();

    // Update local state
    parshadData = {
      ...parshadData,
      ...profileUpdate
    };

    if (wardData) {
      wardData = {
        ...wardData,
        ...profileUpdate,
        complaintEnabled: el.complaint.checked
      };
    }

    profilePhotoUrl = newProfilePhoto;
    partyLogoUrl = newPartyLogo;

    // Update image previews
    setImage(
      el.profilePreview,
      profilePhotoUrl,
      DEFAULT_PROFILE
    );

    setImage(
      el.logoPreview,
      partyLogoUrl,
      DEFAULT_LOGO
    );

    // Clear selected files
    el.profileFile.value = "";
    el.logoFile.value = "";

    // Refresh QR poster using saved data
    renderQr();

    showMessage(
      "success",
      "Profile successfully save ho gayi."
    );

  } catch (error) {
    console.error(
      "V2 PROFILE SAVE ERROR:",
      error
    );

    const message =
      error.code === "permission-denied"
        ? "Firebase permission denied. V2 Firestore/Storage rules aur account access check karein."
        : error.message ||
          "Profile save nahi ho payi.";

    showMessage("error", message);

  } finally {
    el.save.disabled = false;
    el.save.textContent = "Save Profile";
  }
}

// =====================================================
// EMAIL CHANGE — VERIFY BEFORE UPDATE
// =====================================================

async function requestEmailChange() {
  const newEmail = clean(el.newEmail.value).toLowerCase();
  const currentEmail = clean(currentUser?.email).toLowerCase();

  el.emailMessage.style.display = "none";

  if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    el.emailMessage.textContent = "Valid new email address enter karein.";
    el.emailMessage.className = "message error";
    el.emailMessage.style.display = "block";
    return;
  }

  if (newEmail === currentEmail) {
    el.emailMessage.textContent = "New email current email se alag hona chahiye.";
    el.emailMessage.className = "message error";
    el.emailMessage.style.display = "block";
    return;
  }

  el.changeEmail.disabled = true;
  el.changeEmail.textContent = "Sending...";

  try {
    await verifyBeforeUpdateEmail(currentUser, newEmail);

    el.emailMessage.textContent =
      "Verification link naye email par bhej diya gaya hai. Inbox, Spam aur Junk check karein. Link verify hone ke baad dobara Profile open karein.";
    el.emailMessage.className = "message success";
    el.emailMessage.style.display = "block";
    el.newEmail.value = "";

  } catch (error) {
    console.error("EMAIL CHANGE REQUEST ERROR:", error);

    let message = error.message || "Verification email nahi bheja ja saka.";

    if (error.code === "auth/requires-recent-login") {
      message = "Security ke liye dobara login karein, phir email change request karein.";
    } else if (error.code === "auth/email-already-in-use") {
      message = "Yeh email kisi doosre account se already linked hai.";
    } else if (error.code === "auth/invalid-email") {
      message = "Email address valid nahi hai.";
    } else if (error.code === "auth/too-many-requests") {
      message = "Bahut requests ho chuki hain. Kuch der baad try karein.";
    }

    el.emailMessage.textContent = message;
    el.emailMessage.className = "message error";
    el.emailMessage.style.display = "block";

  } finally {
    el.changeEmail.disabled = false;
    el.changeEmail.textContent = "Send Verification Link";
  }
}

// =====================================================
// IMAGE PREVIEW
// =====================================================

function previewFile(input, image, fallback) {
  input.addEventListener("change", () => {
    const file = input.files?.[0];

    if (!file) return;

    try {
      validateImage(file);

      const reader = new FileReader();

      reader.onload = () => {
        image.src = String(reader.result);
      };

      reader.onerror = () => {
        showMessage(
          "error",
          "Image preview load nahi ho paya."
        );
      };

      reader.readAsDataURL(file);

    } catch (error) {
      input.value = "";
      image.src = fallback;

      showMessage(
        "error",
        error.message
      );
    }
  });
}

// =====================================================
// EVENTS
// =====================================================

el.profilePreview.addEventListener(
  "click",
  () => el.profileFile.click()
);

el.logoPreview.addEventListener(
  "click",
  () => el.logoFile.click()
);

previewFile(
  el.profileFile,
  el.profilePreview,
  DEFAULT_PROFILE
);

previewFile(
  el.logoFile,
  el.logoPreview,
  DEFAULT_LOGO
);

el.save.addEventListener(
  "click",
  saveProfile
);

el.changeEmail.addEventListener(
  "click",
  requestEmailChange
);

el.back.addEventListener(
  "click",
  () => {
    window.location.href = "./dashboard.html";
  }
);

el.copy.addEventListener(
  "click",
  async () => {
    if (!portalUrl) {
      return showMessage(
        "error",
        "Pehle Ward assign hona zaroori hai."
      );
    }

    try {
      await navigator.clipboard.writeText(
        portalUrl
      );

      showMessage(
        "success",
        "Ward portal link copy ho gaya."
      );

    } catch {
      showMessage(
        "error",
        "Link copy nahi ho paya. Browser permission check karein."
      );
    }
  }
);

el.open.addEventListener(
  "click",
  () => {
    if (!portalUrl) {
      return showMessage(
        "error",
        "Pehle Ward assign hona zaroori hai."
      );
    }

    window.open(
      portalUrl,
      "_blank",
      "noopener,noreferrer"
    );
  }
);

el.complaint.addEventListener(
  "change",
  () => {
    showMessage(
      "info",
      "Complaint setting Save Profile dabane par update hogi."
    );
  }
);

// =====================================================
// INITIALIZE
// =====================================================

async function initialize() {
  try {
    clearMessages();

    await loadData();

  } catch (error) {
    console.error(
      "V2 PROFILE INIT ERROR:",
      error
    );

    showMessage(
      "error",
      error.message ||
      "Profile load nahi ho payi."
    );

  } finally {
    hideLoading();
  }
}

initialize();
