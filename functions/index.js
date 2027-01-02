
const crypto = require("crypto");

const {
  onDocumentCreated,
  onDocumentUpdated
} = require("firebase-functions/v2/firestore");

const {
  onCall,
  HttpsError
} = require("firebase-functions/v2/https");

const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getStorage } = require("firebase-admin/storage");

const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const {
  getFirestore,
  FieldValue
} = require("firebase-admin/firestore");

initializeApp({
  storageBucket: "parshdv2.firebasestorage.app"
});

const db = getFirestore();
const bucket = getStorage().bucket();
const REGION = "asia-south1";
const { createOwnerWardEditor } = require("./owner/ward-editor");

const {
  createReplacementRequests
} = require("./owner/replacement-requests");

// =====================================================
// HELPERS
// =====================================================

function makePublicTrackingData(data) {
  return {
    publicComplaintId: data.publicComplaintId || "",
    wardId: data.wardId || "",
    wardNumber: data.wardNumber || "",

    citizenName: data.citizenName || "",
    citizenPhone: data.citizenPhone || "",
    address: data.address || "",
    complaintText: data.complaintText || "",

    media: data.media || {
      images: [],
      video: null
    },

    status: data.status || "new",
    createdAt: data.createdAt || null,
    solvedAt: data.solvedAt || null,
    updatedAt: data.updatedAt || data.createdAt || null
  };
}

function makeDuplicateLockId(wardId, phone) {
  return crypto
    .createHash("sha256")
    .update(`${wardId}:${phone}`)
    .digest("hex");
}

function createPublicComplaintId(wardNumber) {
  const date = new Date()
    .toISOString()
    .slice(2, 10)
    .replace(/-/g, "");

  const random = crypto
    .randomBytes(4)
    .toString("hex")
    .toUpperCase();

  return `P-${wardNumber}-${date}-${random}`;
}

function validText(value, min, max) {
  return (
    typeof value === "string" &&
    value.trim().length >= min &&
    value.trim().length <= max
  );
}

// =====================================================
// SECURE CITIZEN COMPLAINT REGISTRATION
// =====================================================

exports.registerCitizenComplaint = onCall(
  {
    region: REGION,
    enforceAppCheck: false
  },
  async (request) => {
    const data = request.data || {};

    const wardId =
      typeof data.wardId === "string"
        ? data.wardId.trim()
        : "";

    const citizenName =
      typeof data.citizenName === "string"
        ? data.citizenName.trim()
        : "";

    const citizenPhone =
      typeof data.citizenPhone === "string"
        ? data.citizenPhone.trim()
        : "";

    const address =
      typeof data.address === "string"
        ? data.address.trim()
        : "";

    const complaintText =
      typeof data.complaintText === "string"
        ? data.complaintText.trim()
        : "";

    if (!wardId) {
      throw new HttpsError(
        "invalid-argument",
        "Ward information is missing."
      );
    }

    if (!validText(citizenName, 2, 80)) {
      throw new HttpsError(
        "invalid-argument",
        "Please enter a valid name."
      );
    }

    if (!/^[6-9][0-9]{9}$/.test(citizenPhone)) {
      throw new HttpsError(
        "invalid-argument",
        "Please enter a valid 10-digit mobile number."
      );
    }

    if (!validText(address, 1, 500)) {
      throw new HttpsError(
        "invalid-argument",
        "Please enter a valid address."
      );
    }

    if (!validText(complaintText, 5, 3000)) {
      throw new HttpsError(
        "invalid-argument",
        "Please enter a valid complaint description."
      );
    }

    const location =
      data.location &&
      typeof data.location === "object" &&
      Number.isFinite(data.location.latitude) &&
      Number.isFinite(data.location.longitude)
        ? {
            latitude: data.location.latitude,
            longitude: data.location.longitude
          }
        : null;

    const hasMedia = data.hasMedia === true;

    const duplicateLockId =
      makeDuplicateLockId(wardId, citizenPhone);

    const lockRef = db
      .collection("complaintDuplicateLocks")
      .doc(duplicateLockId);

    const wardRef = db
      .collection("wards")
      .doc(wardId);

    const complaintRef = db
      .collection("complaints")
      .doc();

    const result = await db.runTransaction(async (transaction) => {
      const wardSnapshot = await transaction.get(wardRef);

      if (!wardSnapshot.exists) {
        throw new HttpsError(
          "not-found",
          "This Ward does not exist."
        );
      }

      const ward = wardSnapshot.data();

      if (
        ward.active !== true ||
        ward.complaintEnabled !== true ||
        !ward.parshadId
      ) {
        throw new HttpsError(
          "failed-precondition",
          "Complaint registration is not available for this Ward."
        );
      }

      const parshadRef = db
        .collection("parshads")
        .doc(ward.parshadId);

      const parshadSnapshot = await transaction.get(parshadRef);

      if (
        !parshadSnapshot.exists ||
        parshadSnapshot.data().status !== "active" ||
        parshadSnapshot.data().approved !== true ||
        parshadSnapshot.data().active === false
      ) {
        throw new HttpsError(
          "failed-precondition",
          "Complaint registration is not available for this Parshad."
        );
      }

      const lockSnapshot = await transaction.get(lockRef);

      if (lockSnapshot.exists) {
        const lock = lockSnapshot.data();

        if (lock.complaintId) {
          const previousComplaintRef = db
            .collection("complaints")
            .doc(lock.complaintId);

          const previousComplaintSnapshot =
            await transaction.get(previousComplaintRef);

          if (
            previousComplaintSnapshot.exists &&
            previousComplaintSnapshot.data().status !== "solved"
          ) {
            throw new HttpsError(
              "already-exists",
              "A complaint from this mobile number is already active in this Ward."
            );
          }
        }
      }

      const publicComplaintId =
        createPublicComplaintId(ward.wardNumber || "NA");

      const complaintData = {
        complaintId: complaintRef.id,
        publicComplaintId,

        wardId,
        parshadId: ward.parshadId,
        wardNumber: ward.wardNumber || "",

        stateId: ward.stateId || "",
        stateName: ward.stateName || "",
        districtId: ward.districtId || "",
        districtName: ward.districtName || "",
        subdivisionId: ward.subdivisionId || "",
        subdivisionName: ward.subdivisionName || "",
        localBodyId: ward.localBodyId || "",
        localBodyName: ward.localBodyName || "",

        citizenName,
        citizenPhone,
        address,
        complaintText,
        location,

        media: {
          images: [],
          video: null
        },

        mediaUploadStatus: hasMedia
          ? "pending"
          : "not_required",

        status: "new",
        createdAt: FieldValue.serverTimestamp(),
        solvedAt: null
      };

      transaction.set(complaintRef, complaintData);

      transaction.set(lockRef, {
        wardId,
        complaintId: complaintRef.id,
        createdAt: FieldValue.serverTimestamp()
      });

      return {
        complaintId: complaintRef.id,
        publicComplaintId,
        wardId
      };
    });

    return {
      success: true,
      ...result
    };
  }
);

// =====================================================
// RELEASE DUPLICATE LOCK WHEN COMPLAINT IS SOLVED
// =====================================================

exports.triggerSolvedComplaintLockReleaseV2 = onDocumentUpdated(
  {
    document: "complaints/{complaintId}",
    region: REGION
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();

    if (!before || !after) return;

    if (
      before.status === "solved" ||
      after.status !== "solved"
    ) {
      return;
    }

    const wardId = after.wardId;
    const phone = after.citizenPhone;

    if (!wardId || !phone) return;

    const lockId = makeDuplicateLockId(wardId, phone);

    const lockRef = db
      .collection("complaintDuplicateLocks")
      .doc(lockId);

    await db.runTransaction(async (transaction) => {
      const lockSnapshot = await transaction.get(lockRef);

      if (
        lockSnapshot.exists &&
        lockSnapshot.data().complaintId === event.params.complaintId
      ) {
        transaction.delete(lockRef);
      }
    });
  }
);

// =====================================================
// PUBLIC TRACKING — CREATE
// =====================================================

exports.triggerComplaintTrackingCreatedV2 = onDocumentCreated(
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

    await trackingRef.set(
      makePublicTrackingData(complaint),
      { merge: true }
    );
  }
);

// =====================================================
// PUBLIC TRACKING — UPDATE
// =====================================================

exports.triggerComplaintTrackingUpdatedV2 = onDocumentUpdated(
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

    await trackingRef.set(
      makePublicTrackingData(complaint),
      { merge: true }
    );
  }
);

// =====================================================
// AUTOMATIC SOLVED COMPLAINT MEDIA DELETION
// Runs every 15 minutes
// Deletes media after 12 hours of complaint resolution
// =====================================================

exports.cleanupSolvedComplaintMediaV2 = onSchedule(
  {
    schedule: "every 15 minutes",
    timeZone: "Asia/Kolkata",
    region: REGION,
    timeoutSeconds: 540,
    memory: "512MiB"
  },
  async () => {
    const retentionMs = 12 * 60 * 60 * 1000;
    const cutoffTime = Date.now() - retentionMs;

    const snapshot = await db
      .collection("complaints")
      .where("status", "==", "solved")
      .get();

    let deletedCount = 0;
    let failedCount = 0;

    for (const complaintDoc of snapshot.docs) {
      const complaint = complaintDoc.data();

      if (complaint.mediaDeletionStatus === "completed") {
        continue;
      }

      const solvedAt = complaint.solvedAt;

      if (
        !solvedAt ||
        typeof solvedAt.toMillis !== "function" ||
        solvedAt.toMillis() > cutoffTime
      ) {
        continue;
      }

      const complaintId = complaintDoc.id;
      const wardId = complaint.wardId;

      if (!wardId) continue;

      const media = complaint.media || {};

      const images = Array.isArray(media.images)
        ? media.images
        : [];

      const video = media.video || null;

      const mediaFiles = [
        ...images,
        ...(video ? [video] : [])
      ];

      try {
        const staleProcessingBefore =
          Date.now() - 20 * 60 * 1000;

        const lockAcquired = await db.runTransaction(
          async (transaction) => {
            const freshSnapshot =
              await transaction.get(complaintDoc.ref);

            if (!freshSnapshot.exists) return false;

            const freshData = freshSnapshot.data();

            if (freshData.status !== "solved") return false;
            if (freshData.mediaDeletionStatus === "completed") {
              return false;
            }

            const freshSolvedAt = freshData.solvedAt;

            if (
              !freshSolvedAt ||
              typeof freshSolvedAt.toMillis !== "function" ||
              freshSolvedAt.toMillis() > cutoffTime
            ) {
              return false;
            }

            if (freshData.mediaDeletionStatus === "processing") {
              const startedAt = freshData.mediaDeletionStartedAt;

              if (
                startedAt &&
                typeof startedAt.toMillis === "function" &&
                startedAt.toMillis() > staleProcessingBefore
              ) {
                return false;
              }
            }

            transaction.update(complaintDoc.ref, {
              mediaDeletionStatus: "processing",
              mediaDeletionStartedAt: FieldValue.serverTimestamp()
            });

            return true;
          }
        );

        if (!lockAcquired) continue;

        for (const mediaFile of mediaFiles) {
          const filePath = mediaFile?.path;

          if (!filePath) {
            throw new Error("Media file path is missing.");
          }

          const expectedPrefix =
            `complaints/${wardId}/${complaintId}/`;

          if (!filePath.startsWith(expectedPrefix)) {
            throw new Error("Invalid media path. Deletion blocked.");
          }

          await bucket.file(filePath).delete({
            ignoreNotFound: true
          });
        }

        await complaintDoc.ref.update({
          media: {
            images: [],
            video: null
          },
          mediaDeletionStatus: "completed",
          mediaDeletedAt: FieldValue.serverTimestamp(),
          mediaDeletionError: FieldValue.delete()
        });

        deletedCount++;

        console.info(
          "Complaint media deleted:",
          complaintId
        );

      } catch (error) {
        failedCount++;

        console.error(
          "Complaint media deletion failed:",
          complaintId,
          error
        );

        await complaintDoc.ref.update({
          mediaDeletionStatus: "failed",
          mediaDeletionError: String(
            error.message || error
          ).slice(0, 500),
          mediaDeletionLastAttemptAt:
            FieldValue.serverTimestamp()
        }).catch(console.error);
      }
    }

    console.info("Media cleanup summary:", {
      deletedCount,
      failedCount
    });
  }
);


// =====================================================
// SYNC VERIFIED PARSHAD EMAIL
// Firebase Auth is the source of truth for the email.
// =====================================================

exports.syncVerifiedParshadEmailV2 = onCall(
  {
    region: REGION,
    enforceAppCheck: false
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Please login first."
      );
    }

    const uid = request.auth.uid;
    const authUser = await getAuth().getUser(uid);

    if (!authUser.email || authUser.emailVerified !== true) {
      throw new HttpsError(
        "failed-precondition",
        "Your current email must be verified first."
      );
    }

    const parshadRef = db.collection("parshads").doc(uid);
    const parshadSnapshot = await parshadRef.get();

    if (!parshadSnapshot.exists) {
      throw new HttpsError(
        "not-found",
        "Parshad account was not found."
      );
    }

    await parshadRef.update({
      email: authUser.email,
      updatedAt: FieldValue.serverTimestamp()
    });

    return {
      success: true,
      message: "Verified email synchronized successfully."
    };
  }
);

// =====================================================
// AUTHORIZE PARSHD V2 OWNER
// Fixed Owner UID + verified email only.
// =====================================================

exports.authorizeParshdV2Owner = onCall(
  {
    region: REGION,
    enforceAppCheck: false
  },
  async (request) => {
    const OWNER_UID = "FXiJxBuYW2ObxLtjWeIey9pNOdE3";
    const OWNER_EMAIL = "prajapatmanish8618@gmail.com";

    if (!request.auth || request.auth.uid !== OWNER_UID) {
      throw new HttpsError(
        "permission-denied",
        "Only the designated Owner can authorize this account."
      );
    }

    const authUser = await getAuth().getUser(OWNER_UID);

    if (
      authUser.email !== OWNER_EMAIL ||
      authUser.emailVerified !== true
    ) {
      throw new HttpsError(
        "failed-precondition",
        "Owner email must match and be verified."
      );
    }

    await getAuth().setCustomUserClaims(
      OWNER_UID,
      {
        ...authUser.customClaims,
        managerRole: "owner"
      }
    );

    return {
      success: true,

      message: "Owner authorization completed."
    };
  }
);

exports.getParshdV2OwnerDashboardOverview = onCall(
  {
    region: REGION,
    enforceAppCheck: false
  },
  async (request) => {
    const OWNER_UID = "FXiJxBuYW2ObxLtjWeIey9pNOdE3";

    if (
      !request.auth ||
      request.auth.uid !== OWNER_UID ||
      request.auth.token.managerRole !== "owner"
    ) {
      throw new HttpsError(
        "permission-denied",
        "Owner access required."
      );
    }

    const snapshot = await db.collection("parshads").get();

    let total = 0;
    let active = 0;
    let approved = 0;
    const statusBreakdown = {};

    snapshot.forEach((doc) => {
      const data = doc.data();
      total++;

      const status = data.status || "unknown";
      statusBreakdown[status] =
        (statusBreakdown[status] || 0) + 1;

      if (status === "active") active++;
      if (data.approved === true) approved++;
    });

    return {
      success: true,
      total,
      active,
      approved,
      statusBreakdown
    };
  }
);
exports.getParshdV2OwnerParshadList = onCall(
  {
    region: REGION,
    enforceAppCheck: false
  },
  async (request) => {
    const OWNER_UID = "FXiJxBuYW2ObxLtjWeIey9pNOdE3";

    if (
      !request.auth ||
      request.auth.uid !== OWNER_UID ||
      request.auth.token.managerRole !== "owner"
    ) {
      throw new HttpsError(
        "permission-denied",
        "Owner access required."
      );
    }

    const snapshot = await db.collection("parshads").get();

    const parshads = snapshot.docs.map((doc) => {
      const data = doc.data();

      return {
        uid: doc.id,
        name: data.name || "",
        email: data.email || "",
        phone: data.phone || data.mobile || "",
        stateName: data.stateName || "",
        districtName: data.districtName || "",
        subdivisionName: data.subdivisionName || "",
        localBodyName: data.localBodyName || "",
        wardNumber: data.wardNumber || "",
        areaName: data.areaName || "",
        status: data.status || "unknown",
        approved: data.approved === true,
        createdAt: data.createdAt?.toDate
          ? data.createdAt.toDate().toISOString()
          : null
      };
    });

    return {
      success: true,
      total: parshads.length,
      parshads
    };
  }
);

// =====================================================
// OWNER: PARSHAD ACCOUNT STATUS MANAGEMENT
// =====================================================

exports.manageParshdV2OwnerParshad = onCall(
  {
    region: REGION,
    enforceAppCheck: false
  },
  async (request) => {
    const OWNER_UID = "FXiJxBuYW2ObxLtjWeIey9pNOdE3";

    if (
      !request.auth ||
      request.auth.uid !== OWNER_UID ||
      request.auth.token.managerRole !== "owner"
    ) {
      throw new HttpsError("permission-denied", "Owner access required.");
    }

    const targetUid = request.data?.parshadUid;
    const action = request.data?.action;

    if (
      typeof targetUid !== "string" ||
      !targetUid.trim() ||
      targetUid === OWNER_UID
    ) {
      throw new HttpsError("invalid-argument", "Invalid Parshad account.");
    }

    const allowedActions = ["pause", "resume", "deactivate", "reactivate"];

    if (!allowedActions.includes(action)) {
      throw new HttpsError("invalid-argument", "Invalid account action.");
    }

    const parshadRef = db.collection("parshads").doc(targetUid);

    const initialSnapshot = await parshadRef.get();

    if (!initialSnapshot.exists) {
      throw new HttpsError("not-found", "Parshad account not found.");
    }

    const initialData = initialSnapshot.data();
    const wardId = initialData.primaryWardId || initialData.wardId;

    if (
      typeof wardId !== "string" ||
      !wardId ||
      (
        Array.isArray(initialData.assignedWardIds) &&
        !initialData.assignedWardIds.includes(wardId)
      )
    ) {
      throw new HttpsError("failed-precondition", "Invalid Ward assignment.");
    }

    const wardRef = db.collection("wards").doc(wardId);

    const transitions = {
      pause: { from: "active", to: "paused", disabled: false },
      resume: { from: "paused", to: "active", disabled: false },
      deactivate: { from: ["active", "paused"], to: "deactivated", disabled: true },
      reactivate: { from: "deactivated", to: "active", disabled: false }
    };

    const transition = transitions[action];
    const allowedFrom = Array.isArray(transition.from)
      ? transition.from
      : [transition.from];

    const auth = getAuth();
    let authUser = null;
    let authChanged = false;

    if (action === "deactivate" || action === "reactivate") {
      authUser = await auth.getUser(targetUid);

      if (authUser.disabled !== transition.disabled) {
        await auth.updateUser(targetUid, {
          disabled: transition.disabled
        });
        authChanged = true;
      }
    }

    try {
      await db.runTransaction(async (transaction) => {
        const parshadSnapshot = await transaction.get(parshadRef);
        const wardSnapshot = await transaction.get(wardRef);

        if (!parshadSnapshot.exists || !wardSnapshot.exists) {
          throw new HttpsError("not-found", "Parshad or assigned Ward not found.");
        }

        const parshad = parshadSnapshot.data();
        const ward = wardSnapshot.data();

        if (
          ward.parshadId !== targetUid ||
          (parshad.primaryWardId || parshad.wardId) !== wardId
        ) {
          throw new HttpsError("failed-precondition", "Ward ownership mismatch.");
        }

        if (!allowedFrom.includes(parshad.status || "unknown")) {
          throw new HttpsError(
            "failed-precondition",
            `Cannot ${action} an account with status ${parshad.status || "unknown"}.`
          );
        }

        if (
          (action === "resume" || action === "reactivate") &&
          parshad.approved !== true
        ) {
          throw new HttpsError("failed-precondition", "Account is not approved.");
        }

        transaction.update(parshadRef, {
          status: transition.to,
          active: transition.to === "active",
          ownerStatusUpdatedAt: FieldValue.serverTimestamp(),
          ownerStatusUpdatedBy: OWNER_UID
        });

        transaction.update(wardRef, {
          active: transition.to === "active",
          ownerStatusUpdatedAt: FieldValue.serverTimestamp()
        });
      });
    } catch (error) {
      if (authChanged && authUser) {
        try {
          await auth.updateUser(targetUid, {
            disabled: authUser.disabled
          });
        } catch (rollbackError) {
          console.error("Auth rollback failed:", rollbackError);
        }
      }

      throw error;
    }

    return {
      success: true,
      action,
      status: transition.to
    };
  }
);

// =====================================================
// OWNER: WARD LOCATION EDITOR
// =====================================================

exports.updateParshdV2OwnerWard = createOwnerWardEditor({
  onCall,
  HttpsError,
  db,
  FieldValue,
  REGION,
  OWNER_UID: "FXiJxBuYW2ObxLtjWeIey9pNOdE3"
});

// =====================================================
// OWNER: WARD REPLACEMENT REQUESTS
// =====================================================

const replacementRequests = createReplacementRequests({
  onCall,
  HttpsError,
  db,
  FieldValue,
  REGION,
  OWNER_UID: "FXiJxBuYW2ObxLtjWeIey9pNOdE3",
  getAuth
});

exports.submitWardReplacementRequest =
  replacementRequests.submitRequest;

exports.getMyWardReplacementRequest =
  replacementRequests.getMyRequest;

exports.getMyWardReplacementRequestForLogin =
  replacementRequests.getMyRequestForLogin;

exports.getParshdV2OwnerReplacementRequests =
  replacementRequests.getOwnerRequests;

exports.reviewParshdV2OwnerReplacementRequest =
  replacementRequests.reviewOwnerRequest;
