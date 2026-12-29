const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp();

const db = getFirestore();
const REGION = "asia-south1";

// केवल सुरक्षित tracking fields — citizen की निजी जानकारी नहीं।
function makePublicTrackingData(data) {
  return {
    publicComplaintId: data.publicComplaintId || "",
    wardId: data.wardId || "",
    wardNumber: data.wardNumber || "",
    status: data.status || "new",
    createdAt: data.createdAt || null,
    solvedAt: data.solvedAt || null,
    updatedAt: data.updatedAt || data.createdAt || null
  };
}

// नई शिकायत दर्ज होने पर tracking record बनाओ।
exports.createPublicComplaintTracking = onDocumentCreated(
  {
    document: "complaints/{complaintId}",
    region: REGION
  },
  async (event) => {
    const complaint = event.data?.data();
    if (!complaint) return;

    const trackingRef = db
      .collection("publicComplaintTracking")
      .doc(event.params.complaintId);

    await trackingRef.set(makePublicTrackingData(complaint), {
      merge: true
    });
  }
);

// Parshad status बदले तो tracking भी update करो।
exports.updatePublicComplaintTracking = onDocumentUpdated(
  {
    document: "complaints/{complaintId}",
    region: REGION
  },
  async (event) => {
    const complaint = event.data?.after?.data();
    if (!complaint) return;

    const trackingRef = db
      .collection("publicComplaintTracking")
      .doc(event.params.complaintId);

    await trackingRef.set(makePublicTrackingData(complaint), {
      merge: true
    });
  }
);
