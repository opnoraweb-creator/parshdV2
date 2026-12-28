
import {
  app,
  auth,
  db,
  storage,
  authPersistenceReady
} from "./firebase-config.js";

import {
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  collection,
  doc,
  setDoc,
  getDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  ref,
  uploadBytes,
  getMetadata,
  getBytes,
  deleteObject
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";


const elements = {
  app: document.getElementById("appStatus"),
  auth: document.getElementById("authStatus"),
  db: document.getElementById("dbStatus"),
  storage: document.getElementById("storageStatus"),
  details: document.getElementById("details")
};

elements.details.textContent = "";

function updateStatus(element, message, type) {
  element.textContent = message;
  element.className = `status ${type}`;
}

function log(message) {
  elements.details.textContent += message + "\n";
}

function makeTestId() {
  return globalThis.crypto?.randomUUID?.()
    || `test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}


// 1. Firebase App Check
const correctProject = app.options.projectId === "parshdv2";

if (correctProject) {
  updateStatus(elements.app, "Connected", "success");
  log("Firebase project verified: parshdv2");
} else {
  updateStatus(elements.app, "Wrong Project", "error");
  updateStatus(elements.auth, "Not tested", "error");
  updateStatus(elements.db, "Not tested", "error");
  updateStatus(elements.storage, "Not tested", "error");

  log("ERROR: Wrong Firebase project: " + app.options.projectId);
  throw new Error("Stopped: Firebase project is not parshdv2.");
}


// 2. Authentication Check
let currentUser = null;

try {
  await authPersistenceReady;

  currentUser = auth.currentUser;

  if (!currentUser) {
    const credential = await signInAnonymously(auth);
    currentUser = credential.user;
  }

  if (!currentUser) {
    throw new Error("Authentication user not available.");
  }

  updateStatus(
    elements.auth,
    currentUser.isAnonymous
      ? "Anonymous sign-in successful"
      : "Authenticated user available",
    "success"
  );

  log("Authentication successful.");
  log("User UID: " + currentUser.uid);
} catch (error) {
  updateStatus(elements.auth, "Failed", "error");
  updateStatus(elements.db, "Not tested", "error");
  updateStatus(elements.storage, "Not tested", "error");

  log("Authentication Error: " + error.code + " - " + error.message);
  throw error;
}


const uid = currentUser.uid;


// 3. Firestore Write, Read and Delete Test
const firestoreTestId = makeTestId();
const firestoreTestRef = doc(
  collection(db, "connectionTests"),
  firestoreTestId
);

let firestoreCreated = false;

try {
  await setDoc(firestoreTestRef, {
    uid: uid,
    testId: firestoreTestId,
    purpose: "Parshd V2 Firebase connection test",
    createdAt: Date.now()
  });

  firestoreCreated = true;
  log("Firestore: Test document created.");

  const snapshot = await getDoc(firestoreTestRef);

  if (!snapshot.exists()) {
    throw new Error("Test document was not found after creation.");
  }

  if (snapshot.data().uid !== uid) {
    throw new Error("Firestore test document UID mismatch.");
  }

  log("Firestore: Test document read successfully.");

  await deleteDoc(firestoreTestRef);
  firestoreCreated = false;

  updateStatus(
    elements.db,
    "Write, Read and Delete successful",
    "success"
  );

  log("Firestore: Test document deleted successfully.");
} catch (error) {
  updateStatus(elements.db, "Test failed", "error");

  log(
    "Firestore Error: " +
    (error.code || "unknown") +
    " - " +
    error.message
  );

  if (firestoreCreated) {
    try {
      await deleteDoc(firestoreTestRef);
      log("Firestore: Temporary test document cleaned up.");
    } catch (cleanupError) {
      log("Firestore cleanup failed: " + cleanupError.message);
      log("Please check connectionTests/" + firestoreTestId);
    }
  }
}


// 4. Storage Upload, Read and Delete Test
const storageTestId = makeTestId();
const storageTestRef = ref(
  storage,
  `connection-tests/${uid}/${storageTestId}.txt`
);

let storageUploaded = false;

try {
  const testContent = `Parshd V2 Firebase test: ${storageTestId}`;

  const testBlob = new Blob(
    [testContent],
    { type: "text/plain" }
  );

  await uploadBytes(storageTestRef, testBlob, {
    contentType: "text/plain"
  });

  storageUploaded = true;
  log("Storage: Test file uploaded successfully.");

  const metadata = await getMetadata(storageTestRef);

  log("Storage: File metadata read successfully.");
  log("Storage file size: " + metadata.size + " bytes");

  const downloadedBytes = await getBytes(storageTestRef);
  const downloadedText = new TextDecoder().decode(downloadedBytes);

  if (downloadedText !== testContent) {
    throw new Error("Downloaded file content does not match.");
  }

  log("Storage: File downloaded and content verified.");

  await deleteObject(storageTestRef);
  storageUploaded = false;

  updateStatus(
    elements.storage,
    "Upload, Read and Delete successful",
    "success"
  );

  log("Storage: Temporary test file deleted successfully.");
} catch (error) {
  updateStatus(elements.storage, "Test failed", "error");

  log(
    "Storage Error: " +
    (error.code || "unknown") +
    " - " +
    error.message
  );

  if (storageUploaded) {
    try {
      await deleteObject(storageTestRef);
      log("Storage: Temporary test file cleaned up.");
    } catch (cleanupError) {
      log("Storage cleanup failed: " + cleanupError.message);
      log("Please check: " + storageTestRef.fullPath);
    }
  }
}

log("");
log("Firebase connection test completed.");
log("Only isolated temporary test paths were used.");
