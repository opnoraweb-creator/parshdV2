
// =========================================================
// PARSHD V2 — CITIZEN COMPLAINT REGISTRATION
// File: js/complaints.js
// Firebase Project: parshdv2
// =========================================================

import {
  db,
  storage,
  functions
} from "./firebase-config.js";

import {
  doc,
  getDoc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  httpsCallable
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

import {
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";

// =========================================================
// CLOUD FUNCTION
// =========================================================

const registerCitizenComplaint = httpsCallable(
  functions,
  "registerCitizenComplaint"
);

// =========================================================
// CONFIGURATION
// =========================================================

const MAX_IMAGES = 2;
const MAX_IMAGE_SIZE = 15 * 1024 * 1024;

const MAX_VIDEO_SIZE = 25 * 1024 * 1024;
const MAX_VIDEO_DURATION = 15;

const State = {
  wardId: null,
  ward: null,
  location: null,
  submitting: false,
  registeredComplaintId: null
};

// =========================================================
// DOM HELPERS
// =========================================================

function getElement(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  const element = getElement(id);

  if (element) {
    element.textContent = value ?? "";
  }
}

function showNotice(message, type = "error") {
  const notice = getElement("formNotice");

  if (!notice) return;

  notice.textContent = message;
  notice.className = `notice ${type}`;
  notice.style.display = "block";
}

function clearNotice() {
  const notice = getElement("formNotice");

  if (!notice) return;

  notice.textContent = "";
  notice.className = "notice";
  notice.style.display = "none";
}

function setSubmitting(value) {
  State.submitting = value;

  const button = getElement("submitComplaintButton");

  if (button) {
    button.disabled = value;
    button.textContent = value
      ? "शिकायत दर्ज हो रही है..."
      : "शिकायत दर्ज करें";
  }
}

// =========================================================
// GET WARD ID FROM URL
// =========================================================

function getWardIdFromURL() {
  const params = new URLSearchParams(location.search);

  const queryWardId =
    params.get("wardId") ||
    params.get("ward");

  if (queryWardId) {
    return queryWardId.trim();
  }

  const parts = location.pathname
    .split("/")
    .filter(Boolean);

  const wardIndex = parts.indexOf("ward");

  if (wardIndex >= 0 && parts[wardIndex + 1]) {
    return decodeURIComponent(parts[wardIndex + 1]).trim();
  }

  return null;
}

// =========================================================
// LOAD AND VERIFY WARD
// =========================================================

async function loadWard() {
  State.wardId = getWardIdFromURL();

  if (!State.wardId) {
    throw new Error(
      "Ward की जानकारी URL में उपलब्ध नहीं है। कृपया सही Ward QR Scan करें।"
    );
  }

  const wardRef = doc(db, "wards", State.wardId);
  const wardSnap = await getDoc(wardRef);

  if (!wardSnap.exists()) {
    throw new Error(
      "यह Ward उपलब्ध नहीं है। कृपया सही QR Code Scan करें।"
    );
  }

  const ward = {
    id: wardSnap.id,
    ...wardSnap.data()
  };

  if (ward.active === false) {
    throw new Error("यह Ward फिलहाल सक्रिय नहीं है।");
  }

  if (
    ward.complaintEnabled === false ||
    ward.complaintEnabled === "false" ||
    ward.complaintEnabled === 0 ||
    ward.complaintEnabled === "0"
  ) {
    throw new Error(
      "इस Ward में फिलहाल शिकायत दर्ज करने की सुविधा बंद है।"
    );
  }

  const parshadId = String(
    ward.parshadId || ""
  ).trim();

  if (!parshadId) {
    throw new Error(
      "इस Ward के लिए अधिकृत Parshad उपलब्ध नहीं है।"
    );
  }

  State.ward = ward;

  renderWardInfo();
}

// =========================================================
// WARD INFORMATION
// =========================================================

function renderWardInfo() {
  const ward = State.ward;

  if (!ward) return;

  const wardNumber =
    ward.wardNumber ||
    ward.number ||
    "—";

  const location = [
    ward.stateName,
    ward.districtName,
    ward.subdivisionName,
    ward.localBodyName
  ].filter(Boolean).join(" · ");

  const info = getElement("wardInfo");

  if (info) {
    info.textContent =
      `Ward ${wardNumber}` +
      (location ? ` · ${location}` : "");
  }
}

// =========================================================
// VALIDATE TEXT FIELDS
// =========================================================

function getFormData() {
  const citizenName = getElement("citizenName")
    ?.value.trim() || "";

  const citizenPhone = getElement("citizenPhone")
    ?.value.trim().replace(/\D/g, "") || "";

  const address = getElement("citizenAddress")
    ?.value.trim() || "";

  const complaintText = getElement("complaintText")
    ?.value.trim() || "";

  if (citizenName.length < 2) {
    throw new Error("कृपया अपना सही नाम दर्ज करें।");
  }

  if (citizenName.length > 80) {
    throw new Error("नाम अधिकतम 80 अक्षरों का हो सकता है।");
  }

  if (!/^[6-9]\d{9}$/.test(citizenPhone)) {
    throw new Error(
      "कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।"
    );
  }

  if (!address) {
    throw new Error("कृपया अपना पूरा पता दर्ज करें।");
  }

  if (address.length > 500) {
    throw new Error("पता अधिकतम 500 अक्षरों का हो सकता है।");
  }

  if (complaintText.length < 5) {
    throw new Error("कृपया अपनी शिकायत का विवरण लिखें।");
  }

  if (complaintText.length > 3000) {
    throw new Error(
      "शिकायत अधिकतम 3000 अक्षरों की हो सकती है।"
    );
  }

  return {
    citizenName,
    citizenPhone,
    address,
    complaintText
  };
}

// =========================================================
// SELECTED MEDIA
// =========================================================

function getSelectedPhotos() {
  const input = getElement("complaintPhotos");

  return Array.from(input?.files || []);
}

function getSelectedVideo() {
  const input = getElement("complaintVideo");

  return input?.files?.[0] || null;
}

// =========================================================
// IMAGE VALIDATION
// =========================================================

function validatePhotos(photos) {
  if (photos.length > MAX_IMAGES) {
    throw new Error("अधिकतम 2 फोटो अपलोड कर सकते हैं।");
  }

  for (const file of photos) {
    if (!file.type.startsWith("image/")) {
      throw new Error("कृपया केवल image files चुनें।");
    }

    if (file.size > MAX_IMAGE_SIZE) {
      throw new Error(
        `${file.name}: एक फोटो अधिकतम 15 MB की हो सकती है।`
      );
    }
  }
}

// =========================================================
// VIDEO DURATION
// =========================================================

function getVideoDuration(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const objectURL = URL.createObjectURL(file);

    video.preload = "metadata";

    video.onloadedmetadata = () => {
      const duration = video.duration;

      URL.revokeObjectURL(objectURL);
      resolve(duration);
    };

    video.onerror = () => {
      URL.revokeObjectURL(objectURL);

      reject(
        new Error("वीडियो की अवधि पढ़ी नहीं जा सकी।")
      );
    };

    video.src = objectURL;
  });
}

// =========================================================
// VALIDATE VIDEO
// =========================================================

async function validateVideo(video) {
  if (!video) return;

  if (!video.type.startsWith("video/")) {
    throw new Error("कृपया सही वीडियो फाइल चुनें।");
  }

  if (video.size > MAX_VIDEO_SIZE) {
    throw new Error("वीडियो अधिकतम 25 MB का हो सकता है।");
  }

  const duration = await getVideoDuration(video);

  if (
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    throw new Error("वीडियो की अवधि सही नहीं है।");
  }

  if (duration > MAX_VIDEO_DURATION) {
    throw new Error("वीडियो अधिकतम 15 सेकंड का हो सकता है।");
  }
}

// =========================================================
// VALIDATE ALL MEDIA
// =========================================================

async function validateMedia(photos, video) {
  validatePhotos(photos);
  await validateVideo(video);
}

// =========================================================
// GPS LOCATION
// =========================================================

function getCurrentLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(
        new Error("आपके डिवाइस में GPS उपलब्ध नहीं है।")
      );

      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy || null
        });
      },

      (error) => {
        let message = "लोकेशन प्राप्त नहीं हो सकी।";

        if (error.code === 1) {
          message = "लोकेशन permission नहीं मिली।";
        } else if (error.code === 2) {
          message = "डिवाइस की लोकेशन उपलब्ध नहीं है।";
        } else if (error.code === 3) {
          message = "लोकेशन प्राप्त करने में समय समाप्त हो गया।";
        }

        reject(new Error(message));
      },

      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      }
    );
  });
}

// =========================================================
// GET GPS BUTTON
// =========================================================

async function captureLocation() {
  const button = getElement("getLocationButton");

  if (button) {
    button.disabled = true;
    button.textContent = "लोकेशन प्राप्त हो रही है...";
  }

  setText("locationStatus", "कृपया GPS permission दें...");

  try {
    State.location = await getCurrentLocation();

    setText(
      "locationStatus",
      "✓ लोकेशन सफलतापूर्वक प्राप्त हो गई।"
    );

    if (button) {
      button.textContent = "✓ लोकेशन प्राप्त हुई";
    }

  } catch (error) {
    State.location = null;

    setText(
      "locationStatus",
      error.message +
      " आप बिना GPS के भी शिकायत दर्ज कर सकते हैं।"
    );

    if (button) {
      button.textContent = "📍 दोबारा प्रयास करें";
    }

  } finally {
    if (button) {
      button.disabled = false;
    }
  }
}

// =========================================================
// FILE EXTENSION
// =========================================================

function getFileExtension(file) {
  const nameParts = String(file.name || "").split(".");

  const extension = nameParts.length > 1
    ? nameParts.pop().toLowerCase()
    : "";

  return extension.replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
}

// =========================================================
// UPLOAD ONE FILE
// =========================================================

async function uploadComplaintFile(
  file,
  wardId,
  complaintId,
  mediaType,
  index = 1
) {
  const extension = getFileExtension(file);

  const filePath =
    `complaints/${wardId}/${complaintId}/${mediaType}-${index}.${extension}`;

  const fileRef = ref(storage, filePath);

  const metadata = {
    contentType: file.type || "application/octet-stream",

    customMetadata: {
      wardId: String(wardId),
      complaintId: String(complaintId),
      mediaType
    }
  };

  const snapshot = await uploadBytes(
    fileRef,
    file,
    metadata
  );

  const downloadURL = await getDownloadURL(snapshot.ref);

  return {
    name: file.name,
    path: filePath,
    url: downloadURL,
    size: file.size,
    contentType: file.type || ""
  };
}

// =========================================================
// UPLOAD ALL MEDIA
// =========================================================

async function uploadComplaintMedia(
  photos,
  video,
  wardId,
  complaintId
) {
  const uploadedImages = [];

  for (let i = 0; i < photos.length; i++) {
    const uploaded = await uploadComplaintFile(
      photos[i],
      wardId,
      complaintId,
      "image",
      i + 1
    );

    uploadedImages.push(uploaded);
  }

  let uploadedVideo = null;

  if (video) {
    uploadedVideo = await uploadComplaintFile(
      video,
      wardId,
      complaintId,
      "video",
      1
    );

    uploadedVideo.duration = await getVideoDuration(video);
  }

  return {
    images: uploadedImages,
    video: uploadedVideo
  };
}

// =========================================================
// CREATE COMPLAINT THROUGH CLOUD FUNCTION
// =========================================================

async function createComplaint(formData, photos, video) {
  if (!State.ward || !State.wardId) {
    throw new Error("Ward की जानकारी उपलब्ध नहीं है।");
  }

  const hasMedia = photos.length > 0 || Boolean(video);

  // Server verifies Ward, Parshad and duplicate complaint.
  // Citizen cannot supply or override the Parshad ID.

  let response;

  try {
    response = await registerCitizenComplaint({
      wardId: State.wardId,

      citizenName: formData.citizenName,
      citizenPhone: formData.citizenPhone,
      address: formData.address,
      complaintText: formData.complaintText,

      location: State.location || null,

      hasMedia
    });

  } catch (error) {
    console.error("Cloud Function registration error:", error);

    if (
      error.code === "functions/already-exists" ||
      error.code === "already-exists"
    ) {
      throw new Error(
        "इस मोबाइल नंबर से इस Ward में पहले से एक शिकायत लंबित है। कृपया पुरानी शिकायत का समाधान होने तक प्रतीक्षा करें।"
      );
    }

    if (
      error.code === "functions/failed-precondition" ||
      error.code === "failed-precondition"
    ) {
      throw new Error(
        error.message ||
        "इस Ward में फिलहाल शिकायत दर्ज नहीं की जा सकती।"
      );
    }

    if (
      error.code === "functions/invalid-argument" ||
      error.code === "invalid-argument"
    ) {
      throw new Error(
        error.message || "कृपया शिकायत की जानकारी जाँचें।"
      );
    }

    throw new Error(
      error.message ||
      "शिकायत दर्ज नहीं हो सकी। कृपया दोबारा प्रयास करें।"
    );
  }

  const result = response.data;

  if (
    !result ||
    result.success !== true ||
    !result.complaintId ||
    !result.publicComplaintId
  ) {
    throw new Error(
      "शिकायत का जवाब सही नहीं मिला। कृपया स्थिति जाँचें।"
    );
  }

  const complaintId = result.complaintId;
  let mediaUploadError = null;

  // =====================================================
  // MEDIA VALIDATION AND UPLOAD
  // Complaint is already safely registered at this point.
  // =====================================================

  if (hasMedia) {
    let mediaStage = "validation";

    try {
      console.info("[MEDIA DEBUG] Starting validation");
      await validateMedia(photos, video);

      mediaStage = "storage-upload";
      console.info("[MEDIA DEBUG] Starting Storage upload");

      const media = await uploadComplaintMedia(
        photos,
        video,
        State.wardId,
        complaintId
      );

      mediaStage = "firestore-completed-update";
      console.info("[MEDIA DEBUG] Storage upload finished; updating Firestore");

      const complaintRef = doc(
        db,
        "complaints",
        complaintId
      );

      await updateDoc(complaintRef, {
        media,
        mediaUploadStatus: "completed"
      });

      console.info("[MEDIA DEBUG] Firestore update completed");

    } catch (error) {
      console.error("[MEDIA DEBUG] Failed stage:", mediaStage);
      console.error("[MEDIA DEBUG] Error code:", error?.code);
      console.error("[MEDIA DEBUG] Error message:", error?.message);
      console.error("Media upload/validation failed:", error);

      mediaUploadError = error;

      try {
        const complaintRef = doc(
          db,
          "complaints",
          complaintId
        );

        await updateDoc(complaintRef, {
          mediaUploadStatus: "failed"
        });

      } catch (updateError) {
        console.error(
          "Could not update media status:",
          updateError
        );
      }
    }
  }

  return {
    complaintId,
    publicComplaintId: result.publicComplaintId,
    wardId: result.wardId || State.wardId,
    status: "new",
    mediaUploadError
  };
}

// =========================================================
// SHOW SUCCESS
// =========================================================

function showSuccess(result) {
  State.registeredComplaintId = result.complaintId;

  const form = getElement("complaintForm");
  const resultBox = getElement("complaintResult");

  if (form) {
    form.style.display = "none";
  }

  setText(
    "publicComplaintId",
    result.publicComplaintId
  );

  if (resultBox) {
    resultBox.style.display = "block";
  }

  if (result.mediaUploadError) {
    showNotice(
      "आपकी शिकायत दर्ज हो गई है, लेकिन फोटो/वीडियो अपलोड नहीं हो सके। आपकी शिकायत सुरक्षित है।",
      "error"
    );
  } else {
    showNotice(
      "आपकी शिकायत सफलतापूर्वक दर्ज हो गई है।",
      "success"
    );
  }

  const trackButton = getElement("trackNowButton");

  if (trackButton) {
    trackButton.onclick = () => {
      const params = new URLSearchParams({
        wardId: State.wardId,
        complaintId: result.complaintId
      });

      location.href = `track.html?${params.toString()}`;
    };
  }

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

// =========================================================
// SUBMIT FORM
// =========================================================

async function handleSubmit(event) {
  event.preventDefault();

  if (State.submitting) return;

  clearNotice();

  try {
    if (!State.ward) {
      throw new Error(
        "Ward की जानकारी अभी लोड नहीं हुई है।"
      );
    }

    const formData = getFormData();

    const photos = getSelectedPhotos();
    const video = getSelectedVideo();

    setSubmitting(true);

    const result = await createComplaint(
      formData,
      photos,
      video
    );

    showSuccess(result);

  } catch (error) {
    console.error(
      "Complaint registration error:",
      error
    );

    showNotice(
      error.message ||
      "शिकायत दर्ज नहीं हो सकी। कृपया दोबारा प्रयास करें।",
      "error"
    );

  } finally {
    setSubmitting(false);
  }
}

// =========================================================
// PHOTO PREVIEW
// =========================================================

function renderPhotoPreview() {
  const files = getSelectedPhotos();
  const container = getElement("photoPreview");

  if (!container) return;

  container.innerHTML = "";

  for (const file of files) {
    const item = document.createElement("div");
    item.className = "preview-item";

    const image = document.createElement("img");
    image.alt = "Selected complaint photo";
    image.src = URL.createObjectURL(file);

    const name = document.createElement("div");
    name.textContent = file.name;

    item.append(image, name);
    container.appendChild(item);
  }
}

// =========================================================
// VIDEO PREVIEW
// =========================================================

function renderVideoPreview() {
  const file = getSelectedVideo();
  const container = getElement("videoPreview");

  if (!container) return;

  container.innerHTML = "";

  if (!file) return;

  const item = document.createElement("div");
  item.className = "preview-item";

  const video = document.createElement("video");
  video.controls = true;
  video.preload = "metadata";
  video.src = URL.createObjectURL(file);

  const name = document.createElement("div");
  name.textContent = file.name;

  item.append(video, name);
  container.appendChild(item);
}

// =========================================================
// INITIALIZE
// =========================================================

async function initializeComplaintPage() {
  const form = getElement("complaintForm");

  if (form) {
    form.addEventListener("submit", handleSubmit);
  }

  getElement("getLocationButton")
    ?.addEventListener("click", captureLocation);

  getElement("complaintPhotos")
    ?.addEventListener("change", renderPhotoPreview);

  getElement("complaintVideo")
    ?.addEventListener("change", renderVideoPreview);

  try {
    await loadWard();

  } catch (error) {
    console.error("Ward loading failed:", error);

    showNotice(
      error.message ||
      "Ward की जानकारी लोड नहीं हो सकी।",
      "error"
    );

    const form = getElement("complaintForm");

    if (form) {
      form.style.display = "none";
    }

    setText("wardInfo", "Ward उपलब्ध नहीं है।");
  }
}

// =========================================================
// GLOBAL API
// =========================================================

window.ParshdComplaintForm = {
  getWard: () => State.ward,
  getLocation: () => State.location,
  reload: initializeComplaintPage
};

document.addEventListener(
  "DOMContentLoaded",
  initializeComplaintPage
);
