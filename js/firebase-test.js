import {
  app,
  auth,
  db,
  storage,
  authPersistenceReady
} from "./firebase-config.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  collection,
  getDocs,
  limit,
  query
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  ref,
  getMetadata
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";


const elements = {
  app: document.getElementById("appStatus"),
  auth: document.getElementById("authStatus"),
  db: document.getElementById("dbStatus"),
  storage: document.getElementById("storageStatus"),
  details: document.getElementById("details")
};


function updateStatus(element, message, type) {
  element.textContent = message;
  element.className = `status ${type}`;
}


function log(message) {
  elements.details.textContent += "\n" + message;
}


// 1. Firebase App check
if (app.options.projectId === "parshdv2") {
  updateStatus(elements.app, "Connected", "success");
  log("Firebase Project ID verified: parshdv2");
} else {
  updateStatus(elements.app, "Wrong Project", "error");
  log("ERROR: Unexpected Firebase Project ID: " + app.options.projectId);
}


// 2. Authentication initialization check
try {
  await authPersistenceReady;

  onAuthStateChanged(auth, (user) => {
    updateStatus(
      elements.auth,
      user ? "Initialized - User signed in" : "Initialized - No user signed in",
      "success"
    );
  });

  log("Firebase Authentication initialized.");
} catch (error) {
  updateStatus(elements.auth, "Failed", "error");
  log("Authentication Error: " + error.message);
}


// 3. Firestore read test (no data is written)
try {
  const testQuery = query(
    collection(db, "geoStates"),
    limit(1)
  );

  await getDocs(testQuery);

  updateStatus(elements.db, "Read successful", "success");
  log("Firestore read request successful.");
} catch (error) {
  if (error.code === "permission-denied") {
    updateStatus(elements.db, "Rules blocked read", "error");
    log("Firestore reached, but security rules denied the read.");
  } else {
    updateStatus(elements.db, "Test failed", "error");
    log("Firestore Error: " + error.code + " - " + error.message);
  }
}


// 4. Storage read test (no file is uploaded)
try {
  const testFile = ref(storage, "__connection_test__/probe.txt");

  await getMetadata(testFile);

  updateStatus(elements.storage, "Read successful", "success");
  log("Storage read request successful.");
} catch (error) {
  if (error.code === "storage/object-not-found") {
    updateStatus(elements.storage, "Service reachable", "success");
    log("Storage reached. Test file does not exist, as expected.");
  } else if (error.code === "storage/unauthorized") {
    updateStatus(elements.storage, "Rules blocked read", "error");
    log("Storage reached, but security rules denied the read.");
  } else {
    updateStatus(elements.storage, "Test failed", "error");
    log("Storage Error: " + error.code + " - " + error.message);
  }
}
