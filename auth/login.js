
import {
  auth,
  db,
  functions,
  authPersistenceReady
} from "../js/firebase-config.js";

import {
  httpsCallable
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

import {
  signInWithEmailAndPassword,
  sendEmailVerification,
  reload,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================================
// PARSHD V2 — PARSHAD LOGIN
// =====================================================

const $ = id => document.getElementById(id);

let submitting = false;

function showNotice(message, type = "error") {
  const element = $("loginNotice");

  if (!element) return;

  element.textContent = message;
  element.className = `notice ${type}`;
  element.style.display = "block";
}

function clearNotice() {
  const element = $("loginNotice");

  if (!element) return;

  element.textContent = "";
  element.className = "notice";
  element.style.display = "none";
}

function setLoading(value) {
  const button = $("loginButton");

  if (!button) return;

  button.disabled = value;
  button.textContent = value ? "Logging in..." : "Login";
}

// =====================================================
// FRIENDLY ERRORS
// =====================================================

function getErrorMessage(error) {
  const messages = {
    "auth/invalid-email":
      "Email address सही नहीं है।",

    "auth/invalid-credential":
      "Email या Password गलत है।",

    "auth/user-not-found":
      "इस Email से कोई Account नहीं मिला।",

    "auth/wrong-password":
      "Password गलत है।",

    "auth/user-disabled":
      "यह Account फिलहाल बंद है।",

    "auth/too-many-requests":
      "बहुत अधिक Login प्रयास हुए हैं। बाद में कोशिश करें।",

    "auth/network-request-failed":
      "Internet connection जाँचें।"
  };

  return messages[error?.code] ||
    error?.message ||
    "Login नहीं हो सका। दोबारा प्रयास करें।";
}

// =====================================================
// LOGIN
// =====================================================

async function handleLogin(event) {
  event.preventDefault();

  if (submitting) return;

  clearNotice();

  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value;

  if (!email || !password) {
    showNotice("Email और Password दोनों दर्ज करें।");
    return;
  }

  submitting = true;
  setLoading(true);

  try {
    await authPersistenceReady;

    const credential = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user = credential.user;

    // Refresh Firebase email verification status.
    await reload(user);

    if (!user.emailVerified) {
      showNotice(
        "आपका Email अभी verify नहीं हुआ है। Verification email के लिए Inbox चेक करें। कभी-कभी email Spam या Junk folder में भी पहुँच सकता है, इसलिए वहाँ भी ज़रूर चेक करें। Email न मिले तो नीचे Resend Verification Email दबाएँ।",
        "error"
      );

      const resendButton = $("resendVerification");
      if (resendButton) resendButton.style.display = "block";

      return;
    }

    const resendButton = $("resendVerification");
    if (resendButton) resendButton.style.display = "none";

    // Verify that the signed-in user has a Parshad profile.
    const parshadRef = doc(db, "parshads", user.uid);
    const parshadSnap = await getDoc(parshadRef);

    if (!parshadSnap.exists()) {
      const getReplacementStatus = httpsCallable(
        functions,
        "getMyWardReplacementRequestForLogin"
      );

      const result = await getReplacementStatus({});
      const replacement = result.data || {};

      if (replacement.success && replacement.found) {
        showNotice(
          replacement.message ||
            "आपकी Ward replacement request की स्थिति उपलब्ध है।",
          "success"
        );
        return;
      }

      throw new Error(
        "इस Account का Parshad Profile नहीं मिला। Support से संपर्क करें।"
      );
    }

    const parshad = parshadSnap.data();

    if (
      parshad.status !== "active" ||
      parshad.approved === false
    ) {
      throw new Error(
        "आपका Parshad Account अभी Active नहीं है।"
      );
    }

    showNotice(
      "Login सफल! Dashboard खोला जा रहा है...",
      "success"
    );

    window.location.href = "../admin/dashboard.html";

  } catch (error) {
    console.error("Parshad login error:", error);

    showNotice(
      getErrorMessage(error),
      "error"
    );

  } finally {
    submitting = false;
    setLoading(false);
  }
}

// =====================================================
// RESEND EMAIL VERIFICATION
// =====================================================

async function handleResendVerification() {
  clearNotice();

  const user = auth.currentUser;

  if (!user) {
    showNotice("पहले Email और Password से Login करें।");
    return;
  }

  try {
    await reload(user);

    if (user.emailVerified) {
      showNotice("Email पहले से verify है। अब Login करें।", "success");
      $("resendVerification").style.display = "none";
      return;
    }

    await sendEmailVerification(user);

    showNotice(
      "Verification email दोबारा भेज दी गई है। Inbox चेक करें। कभी-कभी email Spam या Junk folder में भी पहुँच सकता है, इसलिए वहाँ भी ज़रूर चेक करें।",
      "success"
    );
  } catch (error) {
    console.error("Resend verification error:", error);
    showNotice(getErrorMessage(error), "error");
  }
}

// =====================================================
// PASSWORD RESET
// =====================================================

async function handlePasswordReset(event) {
  event.preventDefault();

  clearNotice();

  const email = $("email").value.trim().toLowerCase();

  if (!email) {
    showNotice(
      "Password reset करने के लिए पहले Email दर्ज करें।"
    );
    $("email").focus();
    return;
  }

  try {
    await authPersistenceReady;

    await sendPasswordResetEmail(auth, email);

    showNotice(
      "Password reset email भेज दी गई है। Inbox और Spam folder जाँचें।",
      "success"
    );

  } catch (error) {
    console.error("Password reset error:", error);

    showNotice(
      getErrorMessage(error),
      "error"
    );
  }
}

// =====================================================
// INITIALIZE
// =====================================================

function initializeLogin() {
  $("loginForm")?.addEventListener(
    "submit",
    handleLogin
  );

  $("forgotPassword")?.addEventListener(
    "click",
    handlePasswordReset
  );

  $("resendVerification")?.addEventListener(
    "click",
    handleResendVerification
  );
}

document.addEventListener(
  "DOMContentLoaded",
  initializeLogin
);
