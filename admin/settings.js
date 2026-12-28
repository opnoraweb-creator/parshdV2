
import { auth, db } from "../js/firebase-config.js";

import {
  doc,
  getDoc,
  setDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================================
// PARSHD V2 — PARSHAD SETTINGS
// Collection: parshads/{uid}
// Field: settings
// =====================================================

const State = {
  uid: null,
  originalSettings: null,
  loading: false,
  saving: false
};

const $ = (id) => document.getElementById(id);

// =====================================================
// DEFAULT SETTINGS
// =====================================================

const DEFAULT_SETTINGS = {
  notifications: {
    newComplaint: true,
    statusUpdate: true,
    email: false
  },

  language: "hi",

  display: {
    theme: "system",
    compact: false
  }
};

// =====================================================
// CLONE DEFAULT SETTINGS
// =====================================================

function getDefaultSettings() {
  return JSON.parse(
    JSON.stringify(DEFAULT_SETTINGS)
  );
}

// =====================================================
// NOTICE
// =====================================================

function showNotice(message, type = "error") {
  const notice = $("settingsNotice");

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
  const notice = $("settingsNotice");

  if (!notice) return;

  notice.textContent = "";
  notice.style.display = "none";
}

// =====================================================
// BUTTON STATE
// =====================================================

function setSaving(value) {
  State.saving = value;

  const button = $("saveSettings");

  if (!button) return;

  button.disabled = value;
  button.textContent = value
    ? "Saving..."
    : "Save Settings";
}

// =====================================================
// LOAD USER
// =====================================================

async function loadUser() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "आपका Account Login नहीं है। कृपया पहले Login करें।"
    );
  }

  State.uid = user.uid;

  const userRef = doc(db, "parshads", State.uid);

  const snapshot = await getDoc(userRef);

  if (!snapshot.exists()) {
    throw new Error(
      "Parshad Account की जानकारी नहीं मिली।"
    );
  }

  return snapshot.data();
}

// =====================================================
// NORMALIZE SETTINGS
// =====================================================

function normalizeSettings(saved) {
  const defaults = getDefaultSettings();

  if (!saved || typeof saved !== "object") {
    return defaults;
  }

  return {
    notifications: {
      newComplaint:
        typeof saved.notifications?.newComplaint === "boolean"
          ? saved.notifications.newComplaint
          : defaults.notifications.newComplaint,

      statusUpdate:
        typeof saved.notifications?.statusUpdate === "boolean"
          ? saved.notifications.statusUpdate
          : defaults.notifications.statusUpdate,

      email:
        typeof saved.notifications?.email === "boolean"
          ? saved.notifications.email
          : defaults.notifications.email
    },

    language: ["hi", "en"].includes(saved.language)
      ? saved.language
      : defaults.language,

    display: {
      theme: ["system", "light", "dark"].includes(
        saved.display?.theme
      )
        ? saved.display.theme
        : defaults.display.theme,

      compact:
        typeof saved.display?.compact === "boolean"
          ? saved.display.compact
          : defaults.display.compact
    }
  };
}

// =====================================================
// APPLY SETTINGS TO FORM
// =====================================================

function applySettings(settings) {
  $("newComplaintNotification").checked =
    settings.notifications.newComplaint;

  $("statusUpdateNotification").checked =
    settings.notifications.statusUpdate;

  $("emailNotification").checked =
    settings.notifications.email;

  $("preferredLanguage").value =
    settings.language;

  $("dashboardTheme").value =
    settings.display.theme;

  $("compactDashboard").checked =
    settings.display.compact;
}

// =====================================================
// GET SETTINGS FROM FORM
// =====================================================

function readSettingsFromForm() {
  return {
    notifications: {
      newComplaint:
        $("newComplaintNotification").checked,

      statusUpdate:
        $("statusUpdateNotification").checked,

      email:
        $("emailNotification").checked
    },

    language:
      $("preferredLanguage").value,

    display: {
      theme:
        $("dashboardTheme").value,

      compact:
        $("compactDashboard").checked
    }
  };
}

// =====================================================
// VALIDATE SETTINGS
// =====================================================

function validateSettings(settings) {
  if (!["hi", "en"].includes(settings.language)) {
    throw new Error("कृपया सही भाषा चुनें।");
  }

  if (
    !["system", "light", "dark"].includes(
      settings.display.theme
    )
  ) {
    throw new Error("कृपया सही Dashboard Theme चुनें।");
  }

  return true;
}

// =====================================================
// SAVE SETTINGS
// =====================================================

async function saveSettings(event) {
  event.preventDefault();

  if (State.saving) return;

  clearNotice();

  try {
    if (!State.uid) {
      throw new Error("Account की जानकारी उपलब्ध नहीं है।");
    }

    const settings = readSettingsFromForm();

    validateSettings(settings);

    setSaving(true);

    const userRef = doc(db, "parshads", State.uid);

    // Merge only the settings field.
    // Existing profile and Ward data remain untouched.

    await setDoc(
      userRef,
      {
        settings,
        settingsUpdatedAt: new Date()
      },
      {
        merge: true
      }
    );

    State.originalSettings = settings;

    showNotice(
      "आपकी Settings सफलतापूर्वक Save हो गई हैं।",
      "success"
    );

  } catch (error) {
    console.error("Settings save error:", error);

    showNotice(
      error.message || "Settings Save नहीं हो सकीं।"
    );

  } finally {
    setSaving(false);
  }
}

// =====================================================
// RESET SETTINGS
// =====================================================

function resetSettings() {
  clearNotice();

  const defaults = getDefaultSettings();

  applySettings(defaults);

  showNotice(
    "Default Settings लागू कर दी गई हैं। Save Settings दबाकर सेव करें।",
    "success"
  );
}

// =====================================================
// INITIALIZE
// =====================================================

async function initialize() {
  if (State.loading) return;

  State.loading = true;

  $("settingsForm")?.addEventListener(
    "submit",
    saveSettings
  );

  $("resetSettings")?.addEventListener(
    "click",
    resetSettings
  );

  try {
    const parshad = await loadUser();

    const settings = normalizeSettings(
      parshad.settings
    );

    State.originalSettings = settings;

    applySettings(settings);

  } catch (error) {
    console.error("Settings loading error:", error);

    showNotice(
      error.message || "Settings लोड नहीं हो सकीं।"
    );

  } finally {
    State.loading = false;
  }
}

// =====================================================
// GLOBAL API
// =====================================================

window.ParshdSettings = {
  reload: initialize,

  getSettings: () => State.originalSettings
};

document.addEventListener(
  "DOMContentLoaded",
  initialize
);
