
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  getStorage
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";

import {
  getFunctions
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

// =====================================================
// PARSHD V2 — FIREBASE CONFIGURATION
// Project: parshdv2
// =====================================================

const firebaseConfig = {
  apiKey: "AIzaSyD-svujzOC4iWLkYBSEu58F9UyULiy6BP4",
  authDomain: "parshdv2.firebaseapp.com",
  projectId: "parshdv2",
  storageBucket: "parshdv2.firebasestorage.app",
  messagingSenderId: "981709483376",
  appId: "1:981709483376:web:455eb3804255531fcb73b5"
};

// =====================================================
// INITIALIZE FIREBASE
// =====================================================

const app = initializeApp(firebaseConfig);

// =====================================================
// FIREBASE SERVICES
// =====================================================

const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const functions = getFunctions(app, "asia-south1");

// =====================================================
// AUTH PERSISTENCE
// =====================================================

const authPersistenceReady = setPersistence(
  auth,
  browserLocalPersistence
).catch((error) => {
  console.error("Firebase Auth persistence error:", error);
  throw error;
});

// =====================================================
// EXPORTS
// =====================================================

export {
  app,
  auth,
  db,
  storage,
  functions,
  authPersistenceReady
};
