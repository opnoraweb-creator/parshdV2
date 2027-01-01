import {
  auth,
  authPersistenceReady,
  functions
} from "../js/firebase-config.js";

import {
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  reload,
  getIdTokenResult
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  httpsCallable
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

import {
  signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

// Fixed Owner account UID.
// Never accept Owner identity from user-entered data.
const OWNER_UID = "FXiJxBuYW2ObxLtjWeIey9pNOdE3";

const $ = id => document.getElementById(id);

let submitting = false;

function showNotice(message, type = "error") {
  const element = $("managerNotice");
  if (!element) return;

  element.textContent = message;
  element.className = `notice ${type}`;
  element.style.display = "block";
}

function clearNotice() {
  const element = $("managerNotice");
  if (!element) return;

  element.textContent = "";
  element.className = "notice";
  element.style.display = "none";
}

function setLoading(value) {
  const button = $("managerLoginButton");
  if (!button) return;

  button.disabled = value;
  button.textContent = value
    ? "Checking account..."
    : "Login to Manager Portal";
}

function getErrorMessage(error) {
  const messages = {
    "auth/invalid-email": "Email address सही नहीं है।",
    "auth/invalid-credential": "Email या Password गलत है।",
    "auth/user-not-found": "Account नहीं मिला।",
    "auth/wrong-password": "Password गलत है।",
    "auth/user-disabled": "यह Account बंद है।",
    "auth/too-many-requests": "बहुत अधिक प्रयास हुए हैं। बाद में कोशिश करें।",
    "auth/network-request-failed": "Internet connection जाँचें।",
    "auth/email-already-in-use": "यह Email पहले से इस्तेमाल हो रहा है।"
  };

  return messages[error?.code] ||
    "Request पूरा नहीं हो सका। दोबारा कोशिश करें।";
}

// =====================================================
// OWNER LOGIN
// =====================================================

async function handleLogin(event) {
  event.preventDefault();

  if (submitting) return;

  clearNotice();

  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value;

  if (!email || !password) {
    showNotice("Email और Password दर्ज करें।");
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

    // Only the pre-approved Owner UID is accepted.
    if (user.uid !== OWNER_UID) {
      await signOut(auth);
      showNotice("इस Account को Manager Portal access नहीं है।");
      return;
    }

    await reload(user);

    if (!user.emailVerified) {
      const resendButton = $("resendVerification");
      if (resendButton) resendButton.style.display = "block";

      showNotice(
        "Owner Email verify नहीं है। Verification email भेजने के लिए Resend Verification Email दबाएँ। Inbox और Spam folder भी चेक करें।"
      );
      return;
    }

    // Request secure Owner authorization from backend.
    const authorizeOwner = httpsCallable(
      functions,
      "authorizeParshdV2Owner"
    );

    await authorizeOwner();

    // Refresh and check server-issued Owner Custom Claim.
    const tokenResult = await getIdTokenResult(user, true);

    if (tokenResult.claims.managerRole !== "owner") {
      showNotice(
        "Email verified है, लेकिन Owner authorization अभी activate नहीं हुआ है। Backend setup पूरा होने के बाद Login करें।"
      );
      return;
    }

    showNotice("Owner verification सफल। Dashboard खोला जा रहा है...", "success");

    window.location.href = "./dashboard.html";

  } catch (error) {
    console.error("Manager login error:", error);
    showNotice(getErrorMessage(error));
  } finally {
    submitting = false;
    setLoading(false);
  }
}

// =====================================================
// RESEND VERIFICATION
// =====================================================

async function handleResendVerification() {
  clearNotice();

  const user = auth.currentUser;

  if (!user || user.uid !== OWNER_UID) {
    showNotice("पहले Owner Email और Password से Login करें।");
    return;
  }

  try {
    await reload(user);

    if (user.emailVerified) {
      showNotice("Email पहले से verified है।", "success");
      return;
    }

    await sendEmailVerification(user);

    showNotice(
      "Verification email भेज दी गई है। Inbox और Spam folder चेक करें।",
      "success"
    );

  } catch (error) {
    console.error("Manager verification error:", error);
    showNotice(getErrorMessage(error));
  }
}

// =====================================================
// FORGOT PASSWORD
// =====================================================

async function handlePasswordReset(event) {
  event.preventDefault();

  clearNotice();

  const email = $("email").value.trim().toLowerCase();

  if (!email) {
    showNotice("पहले Owner Email दर्ज करें।");
    $("email").focus();
    return;
  }

  if (email !== "prajapatmanish8618@gmail.com") {
    showNotice("Password reset केवल Owner Email के लिए उपलब्ध है।");
    return;
  }

  try {
    await authPersistenceReady;

    await sendPasswordResetEmail(auth, email);

    showNotice(
      "Password reset email भेज दी गई है। Inbox और Spam folder चेक करें।",
      "success"
    );

  } catch (error) {
    console.error("Manager password reset error:", error);
    showNotice(getErrorMessage(error));
  }
}

// =====================================================
// INITIALIZE
// =====================================================

function initializeManagerLogin() {
  $("managerLoginForm")?.addEventListener(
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
  initializeManagerLogin
);
