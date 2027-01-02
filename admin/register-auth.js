
import {
  auth,
  db,
  functions,
  authPersistenceReady
} from "../js/firebase-config.js";

import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  deleteUser
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  doc,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  httpsCallable
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

// =====================================================
// PARSHD V2 — PARSHAD REGISTRATION AUTH
// File: admin/register-auth.js
// Firebase Project: parshdv2
// =====================================================

const $ = id => document.getElementById(id);

let submitting = false;

// =====================================================
// NOTICE
// =====================================================

function showRegisterNotice(message, type = "error") {
  const element = $("registerNotice");

  if (!element) return;

  element.textContent = message;
  element.className = `notice ${type}`;
  element.style.display = "block";
}

function showReplacementModal(message) {
  const modal = $("replacementModal");
  const messageElement = $("replacementModalMessage");
  const closeButton = $("closeReplacementModal");

  if (!modal || !messageElement || !closeButton) {
    showRegisterNotice(message, "success");
    return;
  }

  messageElement.textContent = message;
  modal.classList.add("is-open");
  closeButton.onclick = () => {
    modal.classList.remove("is-open");
  };
  modal.onclick = event => {
    if (event.target === modal) {
      modal.classList.remove("is-open");
    }
  };
  closeButton.focus();
}

function clearRegisterNotice() {
  const element = $("registerNotice");

  if (!element) return;

  element.textContent = "";
  element.className = "notice";
  element.style.display = "none";
}

// =====================================================
// BUTTON STATE
// =====================================================

function setButtonLoading(value) {
  const button = $("registerButton");

  if (!button) return;

  button.disabled = value;
  button.textContent = value
    ? "Account बनाया जा रहा है..."
    : "Create Account";
}

// =====================================================
// FORM DATA
// =====================================================

function getRegistrationData() {
  const name = $("name").value.trim();
  const email = $("email").value.trim().toLowerCase();

  const mobile = $("mobile").value
    .trim()
    .replace(/\D/g, "");

  const password = $("password").value;
  const confirmPassword = $("confirmPassword").value;

  const locationSelection =
    window.ParshdRegistrationLocation?.getSelection();

  if (!locationSelection) {
    throw new Error("Location module अभी तैयार नहीं है।");
  }

  if (name.length < 2 || name.length > 80) {
    throw new Error("Parshad का सही नाम दर्ज करें।");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("सही Email address दर्ज करें।");
  }

  if (!/^[6-9]\d{9}$/.test(mobile)) {
    throw new Error("सही 10 अंकों का Mobile Number दर्ज करें।");
  }

  if (password.length < 8) {
    throw new Error("Password कम से कम 8 characters का होना चाहिए।");
  }

  if (password !== confirmPassword) {
    throw new Error("दोनों Password एक जैसे नहीं हैं।");
  }

  const {
    state,
    district,
    subdivision,
    localBody,
    subdivisionType,
    localBodyType,
    wardNumber,
    areaName
  } = locationSelection;

  if (!state?.id || !district?.id ||
      !subdivision?.id || !localBody?.id) {
    throw new Error("कृपया पूरी Location Information चुनें।");
  }

  if (!wardNumber || wardNumber.length > 30) {
    throw new Error("सही Ward Number दर्ज करें।");
  }

  if (!areaName || areaName.length > 120) {
    throw new Error("सही Area / Ward Name दर्ज करें।");
  }

  return {
    name,
    email,
    mobile,
    password,

    state,
    district,
    subdivision,
    localBody,

    subdivisionType,
    localBodyType,

    wardNumber,
    areaName
  };
}

// =====================================================
// WARD ID
// =====================================================

function createWardId(localBodyId, wardNumber) {
  const normalizedWard = String(wardNumber)
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-IN");

  const safeWard = encodeURIComponent(normalizedWard)
    .replace(/%/g, "_");

  return `ward_${localBodyId}_${safeWard}`;
}

// =====================================================
// SAVE PARSHAD AND WARD
// =====================================================

async function saveRegistration(user, data) {
  const parshadId = user.uid;

  const wardId = createWardId(
    data.localBody.id,
    data.wardNumber
  );

  const parshadRef = doc(db, "parshads", parshadId);
  const wardRef = doc(db, "wards", wardId);

  await runTransaction(db, async transaction => {
    const existingWard = await transaction.get(wardRef);

    if (existingWard.exists()) {
      throw new Error(
        "यह Ward पहले से registered है। कृपया सही Ward चुनें।"
      );
    }

    const parshadData = {
      uid: parshadId,

      name: data.name,
      email: data.email,
      phone: data.mobile,
      mobile: data.mobile,

      stateId: data.state.id,
      stateName: data.state.name,

      districtId: data.district.id,
      districtName: data.district.name,

      subdivisionId: data.subdivision.id,
      subdivisionName: data.subdivision.name,
      subdivisionType: data.subdivisionType,

      localBodyId: data.localBody.id,
      localBodyName: data.localBody.name,
      localBodyType: data.localBodyType,

      wardNumber: data.wardNumber,
      areaName: data.areaName,

      primaryWardId: wardId,
      wardId,
      assignedWardIds: [wardId],

      status: "active",
      approved: true,

      complaintEnabled: true,

      profilePhotoUrl: "",
      partyLogoUrl: "",

      designation: "Parshad",
      organizationName: "",
      whatsapp: data.mobile,
      about: "",

      settings: {
        newComplaint: true,
        statusUpdate: true,
        emailNotifications: true,
        language: "hi",
        theme: "system",
        compactDashboard: false
      },

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const wardData = {
      wardId,

      wardNumber: data.wardNumber,
      name: data.name,
      designation: "Parshad",

      parshadId,

      stateId: data.state.id,
      stateName: data.state.name,

      districtId: data.district.id,
      districtName: data.district.name,

      subdivisionId: data.subdivision.id,
      subdivisionName: data.subdivision.name,
      subdivisionType: data.subdivisionType,

      localBodyId: data.localBody.id,
      localBodyName: data.localBody.name,
      localBodyType: data.localBodyType,

      areaName: data.areaName,

      profilePhoto: "",
      profilePhotoUrl: "",
      partyLogo: "",
      partyLogoUrl: "",

      whatsapp: data.mobile,
      about: "",

      active: true,
      complaintEnabled: true,

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    transaction.set(parshadRef, parshadData);
    transaction.set(wardRef, wardData);
  });

  return {
    parshadId,
    wardId
  };
}

// =====================================================
// FIREBASE ERROR MESSAGE
// =====================================================

function getFriendlyError(error) {
  const code = error?.code || "";

  const messages = {
    "auth/email-already-in-use":
      "इस Email से Account पहले से बना हुआ है। Login करें।",

    "auth/invalid-email":
      "Email address सही नहीं है।",

    "auth/weak-password":
      "Password मजबूत नहीं है। कम से कम 8 characters रखें।",

    "auth/network-request-failed":
      "Internet connection जाँचें और दोबारा प्रयास करें।",

    "auth/too-many-requests":
      "बहुत अधिक प्रयास हुए हैं। कुछ समय बाद दोबारा कोशिश करें।",

    "permission-denied":
      "Firebase permission नहीं मिली। Firestore Rules जाँचें।",

    "unavailable":
      "Firebase service अभी उपलब्ध नहीं है। दोबारा प्रयास करें।"
  };

  return messages[code] ||
    error?.message ||
    "Registration पूरा नहीं हो सका।";
}

// =====================================================
// SUBMIT REGISTRATION
// =====================================================

async function handleRegistration(event) {
  event.preventDefault();

  if (submitting) return;

  clearRegisterNotice();

  let createdUser = null;
  let registrationSaved = false;
  let registrationData = null;

  try {
    const data = getRegistrationData();
    registrationData = data;

    submitting = true;
    setButtonLoading(true);

    await authPersistenceReady;

    // Anonymous connection-test session को हटाएँ।
    if (auth.currentUser?.isAnonymous) {
      await signOut(auth);
    }

    // किसी दूसरे account से पहले से login होने पर रोकें।
    if (auth.currentUser) {
      throw new Error(
        "पहले वर्तमान Account से Logout करें। फिर नया Registration करें।"
      );
    }

    // Firebase Email/Password Account
    const credential = await createUserWithEmailAndPassword(
      auth,
      data.email,
      data.password
    );

    createdUser = credential.user;

    // Parshad और Ward दोनों Firestore में एक transaction में save होंगे।
    await saveRegistration(
      createdUser,
      data
    );

    registrationSaved = true;

    // Send Firebase email verification.
    await sendEmailVerification(createdUser);

    // Verification होने तक Dashboard access नहीं मिलेगा।
    await signOut(auth);

    showRegisterNotice(
      "Account बन गया है! अपने Email Inbox में Parshd verification link खोलकर Email verify करें। ध्यान दें: Verification Email कभी-कभी Spam या Junk Folder में भी जा सकती है। इसलिए Inbox के साथ Spam और Junk Folder भी ज़रूर चेक करें। फिर Login करें।",
      "success"
    );

    $("registerForm").reset();

  } catch (error) {
    console.error("Parshad registration error:", error);

    // Exact duplicate Ward पर replacement request submit करें।
    // Callable invoke होने के बाद Auth account preserve रहेगा।
    const duplicateWardMessage =
      "यह Ward पहले से registered है। कृपया सही Ward चुनें।";

    if (
      createdUser &&
      !registrationSaved &&
      registrationData &&
      error?.message === duplicateWardMessage
    ) {
      // Network error में भी Auth account delete नहीं होगा।
      registrationSaved = true;

      let replacementResult;

      try {
        const submitReplacementRequest = httpsCallable(
          functions,
          "submitWardReplacementRequest"
        );

        replacementResult = await submitReplacementRequest({
          name: registrationData.name,
          phone: registrationData.mobile,
          stateId: registrationData.state.id,
          districtId: registrationData.district.id,
          subdivisionId: registrationData.subdivision.id,
          localBodyId: registrationData.localBody.id,
          wardNumber: registrationData.wardNumber,
          areaName: registrationData.areaName
        });

      } catch (replacementError) {
        console.error(
          "Ward replacement request submission could not be confirmed:",
          replacementError
        );

        showRegisterNotice(
          "Ward पहले से registered है, लेकिन Replacement Request का result confirm नहीं हो सका। आपका Auth Account सुरक्षित रखा गया है; कृपया इसी Email से नया registration न करें। Email verification और request status की पुष्टि के लिए Support से संपर्क करें। Approval से पहले कोई payment न करें।",
          "error"
        );
        return;
      }

      // Request confirmed. Email delivery is a separate step.
      const existingRequest =
        replacementResult?.data?.existing === true;

      let verificationWarning = "";

      try {
        await sendEmailVerification(createdUser);
      } catch (emailError) {
        console.error("Replacement verification email failed:", emailError);
        verificationWarning =
          " Request दर्ज है, लेकिन verification email अभी नहीं भेजा जा सका। Login page से verification email दोबारा भेजें।";
      }

      try {
        await signOut(auth);
      } catch (signOutError) {
        console.error("Replacement applicant sign-out failed:", signOutError);
      }

      showReplacementModal(
        (existingRequest
          ? "इस Ward के लिए आपकी Replacement Request पहले से दर्ज है।"
          : "यह Ward पहले से registered है। आपकी Replacement Request दर्ज हो गई है।") +
        (verificationWarning
          ? "\n\nVerification email अभी नहीं भेजी जा सकी। Login page से Resend Verification Email दबाकर दोबारा भेजें। Inbox, Spam और Junk Folder भी चेक करें।"
          : "\n\nFirebase verification email भेजी गई है। Email Inbox के साथ Spam और Junk Folder भी ज़रूर चेक करें। Verification link खोलकर अपना email verify करें।") +
        "\n\nइसके बाद Login page पर अपनी request का status देखें। Approval से पहले कोई payment न करें।"
      );

      $("registerForm").reset();
      return;
    }

    // यदि Auth account बन गया लेकिन Firestore save fail हुआ,
    // तो newly-created Auth account rollback करने का प्रयास।
    if (createdUser && !registrationSaved) {
      try {
        await deleteUser(createdUser);
      } catch (rollbackError) {
        console.error(
          "Auth rollback failed:",
          rollbackError
        );

        showRegisterNotice(
          "Firestore registration fail हुआ और Auth rollback भी नहीं हो सका। इस Email से दोबारा registration करने से पहले account status जाँचें।",
          "error"
        );

        return;
      }
    }

    showRegisterNotice(
      getFriendlyError(error),
      "error"
    );

  } finally {
    submitting = false;
    setButtonLoading(false);
  }
}

// =====================================================
// INITIALIZE
// =====================================================

function initializeRegistration() {
  const form = $("registerForm");

  if (!form) return;

  form.addEventListener(
    "submit",
    handleRegistration
  );
}

document.addEventListener(
  "DOMContentLoaded",
  initializeRegistration
);
