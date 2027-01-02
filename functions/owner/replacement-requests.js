const crypto = require("crypto");

function createReplacementRequests({
  onCall,
  HttpsError,
  db,
  FieldValue,
  REGION,
  OWNER_UID,
  getAuth
}) {
  function cleanString(value, label, maxLength) {
    if (typeof value !== "string") {
      throw new HttpsError("invalid-argument", `${label} is required.`);
    }

    const clean = value.normalize("NFC").trim().replace(/\s+/g, " ");

    if (!clean || clean.length > maxLength) {
      throw new HttpsError("invalid-argument", `${label} is invalid.`);
    }

    return clean;
  }

  function makeWardId(localBodyId, wardNumber) {
    const normalizedWard = wardNumber
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("en-IN");

    const safeWard = encodeURIComponent(normalizedWard)
      .replace(/%/g, "_");

    return `ward_${localBodyId}_${safeWard}`;
  }

  function makeLockId(wardId, uid) {
    return crypto
      .createHash("sha256")
      .update(`${wardId}:${uid}`)
      .digest("hex");
  }

  function requireApplicant(request) {
    if (!request.auth || request.auth.uid === OWNER_UID) {
      throw new HttpsError(
        "unauthenticated",
        "Applicant authentication required."
      );
    }

    return request.auth.uid;
  }

  const submitRequest = onCall(
    {
      region: REGION,
      enforceAppCheck: false
    },
    async (request) => {
      const uid = requireApplicant(request);
      const input = request.data || {};

      const name = cleanString(input.name, "Name", 100);
      const phone = cleanString(input.phone, "Phone", 20);
      const stateId = cleanString(input.stateId, "State ID", 150);
      const districtId = cleanString(input.districtId, "District ID", 150);
      const subdivisionId = cleanString(
        input.subdivisionId,
        "Tehsil ID",
        150
      );
      const localBodyId = cleanString(
        input.localBodyId,
        "Local Body ID",
        150
      );
      const wardNumber = cleanString(
        input.wardNumber,
        "Ward Number",
        30
      );
      const areaName = cleanString(input.areaName, "Area Name", 120);

      const wardId = makeWardId(localBodyId, wardNumber);

      const authUser = await getAuth().getUser(uid);

      if (!authUser.email) {
        throw new HttpsError(
          "failed-precondition",
          "A valid email address is required."
        );
      }

      const [
        stateSnap,
        districtSnap,
        subdivisionSnap,
        localBodySnap
      ] = await Promise.all([
        db.collection("geoStates").doc(stateId).get(),
        db.collection("geoDistricts").doc(districtId).get(),
        db.collection("geoSubdivisions").doc(subdivisionId).get(),
        db.collection("geoLocalBodies").doc(localBodyId).get()
      ]);

      if (
        !stateSnap.exists ||
        !districtSnap.exists ||
        !subdivisionSnap.exists ||
        !localBodySnap.exists
      ) {
        throw new HttpsError(
          "not-found",
          "Selected geography records were not found."
        );
      }

      const state = stateSnap.data();
      const district = districtSnap.data();
      const subdivision = subdivisionSnap.data();
      const localBody = localBodySnap.data();

      if (
        state.active === false ||
        district.active === false ||
        subdivision.active === false ||
        localBody.active === false ||
        district.stateId !== stateId ||
        subdivision.stateId !== stateId ||
        subdivision.districtId !== districtId ||
        localBody.stateId !== stateId ||
        localBody.districtId !== districtId ||
        localBody.subdivisionId !== subdivisionId
      ) {
        throw new HttpsError(
          "failed-precondition",
          "Selected geography hierarchy is invalid or inactive."
        );
      }

      const parshadRef = db.collection("parshads").doc(uid);
      const wardRef = db.collection("wards").doc(wardId);
      const lockRef = db.collection("wardReplacementApplicantLocks")
        .doc(makeLockId(wardId, uid));

      const requests = db.collection("wardReplacementRequests");
      const newRequestRef = requests.doc();

      const applicantData = {
        uid,
        name,
        email: authUser.email,
        emailVerified: authUser.emailVerified === true,
        phone,
        stateId,
        stateName: state.name,
        districtId,
        districtName: district.name,
        subdivisionId,
        subdivisionName: subdivision.name,
        localBodyId,
        localBodyName: localBody.name,
        wardId,
        wardNumber,
        areaName
      };

      const result = await db.runTransaction(async (transaction) => {
        const parshadSnap = await transaction.get(parshadRef);
        const wardSnap = await transaction.get(wardRef);
        const lockSnap = await transaction.get(lockRef);

        if (parshadSnap.exists) {
          throw new HttpsError(
            "already-exists",
            "This account is already registered as a Parshad."
          );
        }

        if (!wardSnap.exists) {
          throw new HttpsError(
            "not-found",
            "This Ward is not currently registered."
          );
        }

        const ward = wardSnap.data();

        if (
          ward.wardId !== wardId ||
          ward.localBodyId !== localBodyId ||
          ward.stateId !== stateId ||
          ward.districtId !== districtId ||
          ward.subdivisionId !== subdivisionId ||
          String(ward.wardNumber || "")
            .normalize("NFC")
            .trim()
            .replace(/\s+/g, " ")
            .toLocaleLowerCase("en-IN") !==
            wardNumber
              .normalize("NFC")
              .trim()
              .replace(/\s+/g, " ")
              .toLocaleLowerCase("en-IN") ||
          typeof ward.parshadId !== "string" ||
          !ward.parshadId
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Existing Ward identity could not be verified."
          );
        }

        if (lockSnap.exists) {
          const previousRequestId = lockSnap.data().requestId;

          if (typeof previousRequestId === "string") {
            const previousRef = requests.doc(previousRequestId);
            const previousSnap = await transaction.get(previousRef);

            if (previousSnap.exists) {
              const previous = previousSnap.data();

              if (
                previous.status === "pending" ||
                previous.status === "approved" ||
                previous.status === "payment_pending" ||
                previous.status === "paid"
              ) {
                return {
                  requestId: previousRef.id,
                  status: previous.status,
                  existing: true
                };
              }
            }
          }
        }

        transaction.set(newRequestRef, {
          ...applicantData,
          existingParshadUid: ward.parshadId,
          status: "pending",
          verificationTargetHours: 48,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });

        transaction.set(lockRef, {
          requestId: newRequestRef.id,
          applicantUid: uid,
          wardId,
          updatedAt: FieldValue.serverTimestamp()
        });

        return {
          requestId: newRequestRef.id,
          status: "pending",
          existing: false
        };
      });

      return {
        success: true,
        requestId: result.requestId,
        status: result.status,
        existing: result.existing,
        message:
          "Your Ward replacement request is under verification. " +
          "Verification is expected within 48 hours. " +
          "Payment will be available only after approval."
      };
    }
  );

  const getMyRequest = onCall(
    {
      region: REGION,
      enforceAppCheck: false
    },
    async (request) => {
      const uid = requireApplicant(request);
      const wardId = cleanString(request.data?.wardId, "Ward ID", 250);

      const lockRef = db.collection("wardReplacementApplicantLocks")
        .doc(makeLockId(wardId, uid));

      const lockSnap = await lockRef.get();

      if (!lockSnap.exists) {
        return {
          success: true,
          found: false
        };
      }

      const requestId = lockSnap.data().requestId;

      if (typeof requestId !== "string") {
        throw new HttpsError(
          "data-loss",
          "Replacement request reference is invalid."
        );
      }

      const requestSnap = await db.collection("wardReplacementRequests")
        .doc(requestId)
        .get();

      if (
        !requestSnap.exists ||
        requestSnap.data().uid !== uid ||
        requestSnap.data().wardId !== wardId
      ) {
        throw new HttpsError(
          "not-found",
          "Replacement request not found."
        );
      }

      const data = requestSnap.data();

      return {
        success: true,
        found: true,
        requestId,
        status: data.status || "pending",
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null,
        message:
          data.status === "approved"
            ? "Your request is approved. Payment instructions will be available shortly."
            : data.status === "rejected"
              ? "Your request was not approved."
              : "Your request is under verification. Please allow up to 48 hours."
      };
    }
  );


  // Authenticated applicant status lookup for the login page.
  // Uses existing applicant locks, so historical requests remain discoverable.
  const getMyRequestForLogin = onCall(
    {
      region: REGION,
      enforceAppCheck: false
    },
    async (request) => {
      const uid = requireApplicant(request);

      const lockQuery = await db
        .collection("wardReplacementApplicantLocks")
        .where("applicantUid", "==", uid)
        .get();

      if (lockQuery.empty) {
        return { success: true, found: false };
      }

      const requestIds = [...new Set(
        lockQuery.docs
          .map((doc) => doc.data().requestId)
          .filter((id) => typeof id === "string" && id.length > 0)
      )];

      const requestSnaps = await Promise.all(
        requestIds.map((id) =>
          db.collection("wardReplacementRequests").doc(id).get()
        )
      );

      const ownRequests = requestSnaps
        .filter((snap) => snap.exists && snap.data().uid === uid)
        .map((snap) => ({ id: snap.id, data: snap.data() }));

      if (!ownRequests.length) {
        return { success: true, found: false };
      }

      ownRequests.sort((a, b) => {
        const aTime = a.data.createdAt?.toMillis?.() || 0;
        const bTime = b.data.createdAt?.toMillis?.() || 0;
        return bTime - aTime;
      });

      const latest = ownRequests[0];
      const data = latest.data;
      const status = data.status || "pending";

      const messages = {
        pending:
          "आपकी Ward replacement request प्राप्त हो गई है। Verification जारी है। कृपया 48 घंटे तक प्रतीक्षा करें। Approval से पहले payment न करें।",
        approved:
          "आपकी Ward replacement request approve हो गई है। Payment instructions के लिए आगे की सूचना देखें।",
        payment_pending:
          "आपकी request approve हो चुकी है। Payment प्रक्रिया पूरी होने की प्रतीक्षा है।",
        paid:
          "आपकी payment verify हो गई है। Ward transfer प्रक्रिया की स्थिति अपडेट की जाएगी।",
        rejected:
          "आपकी Ward replacement request approve नहीं हुई। अधिक जानकारी के लिए Support से संपर्क करें।",
        more_info_required:
          "आपकी request पर आगे बढ़ने के लिए अतिरिक्त जानकारी आवश्यक है। Support/verification team की सूचना देखें।"
      };

      return {
        success: true,
        found: true,
        requestId: latest.id,
        status,
        message: messages[status] ||
          "आपकी Ward replacement request की जाँच जारी है। कृपया बाद में दोबारा देखें।"
      };
    }
  );


  function requireOwner(request) {
    if (
      !request.auth ||
      request.auth.uid !== OWNER_UID ||
      request.auth.token.managerRole !== "owner"
    ) {
      throw new HttpsError("permission-denied", "Owner access required.");
    }

    return request.auth.uid;
  }

  // Owner-only: list replacement requests with current Parshad details.
  const getOwnerRequests = onCall(
    { region: REGION, enforceAppCheck: false },
    async (request) => {
      requireOwner(request);

      const snapshot = await db.collection("wardReplacementRequests")
        .orderBy("createdAt", "desc")
        .limit(100)
        .get();

      const rows = await Promise.all(snapshot.docs.map(async (item) => {
        const data = item.data();
        let currentParshad = null;

        if (typeof data.existingParshadUid === "string") {
          const oldSnap = await db.collection("parshads")
            .doc(data.existingParshadUid)
            .get();

          if (oldSnap.exists) {
            const old = oldSnap.data();
            currentParshad = {
              uid: oldSnap.id,
              name: old.name || "",
              email: old.email || "",
              phone: old.phone || old.mobile || "",
              status: old.status || "unknown"
            };
          }
        }

        return {
          requestId: item.id,
          applicant: data,
          currentParshad
        };
      }));

      return { success: true, requests: rows };
    }
  );

  // Owner-only review actions. Payment is deliberately not handled here.
  const reviewOwnerRequest = onCall(
    { region: REGION, enforceAppCheck: false },
    async (request) => {
      const ownerUid = requireOwner(request);
      const requestId = cleanString(request.data?.requestId, "Request ID", 150);
      const action = cleanString(request.data?.action, "Action", 40);
      const allowedActions = ["approve", "reject", "more_info"];

      if (!allowedActions.includes(action)) {
        throw new HttpsError("invalid-argument", "Unsupported review action.");
      }

      let note = "";
      if (action === "reject" || action === "more_info") {
        note = cleanString(request.data?.note, "Review note", 1000);
      } else if (typeof request.data?.note === "string") {
        note = request.data.note.trim().slice(0, 1000);
      }

      const requestRef = db.collection("wardReplacementRequests").doc(requestId);
      const requestSnap = await requestRef.get();

      if (!requestSnap.exists) {
        throw new HttpsError("not-found", "Replacement request not found.");
      }

      const initial = requestSnap.data();

      if (action === "approve") {
        if (typeof initial.uid !== "string" || !initial.uid) {
          throw new HttpsError("data-loss", "Applicant account reference is invalid.");
        }

        const applicantAuth = await getAuth().getUser(initial.uid);
        if (
          applicantAuth.emailVerified !== true ||
          !applicantAuth.email ||
          applicantAuth.disabled === true
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Applicant must have an active account and verified email before approval."
          );
        }
      }

      const result = await db.runTransaction(async (transaction) => {
        const freshSnap = await transaction.get(requestRef);

        if (!freshSnap.exists) {
          throw new HttpsError("not-found", "Replacement request not found.");
        }

        const data = freshSnap.data();
        if (!["pending", "more_info_required"].includes(data.status)) {
          throw new HttpsError(
            "failed-precondition",
            "Only pending or information-requested applications can be reviewed."
          );
        }

        let wardRef = null;
        let wardData = null;

        if (action === "approve") {
          if (
            typeof data.wardId !== "string" ||
            typeof data.existingParshadUid !== "string" ||
            typeof data.uid !== "string" ||
            data.uid === data.existingParshadUid
          ) {
            throw new HttpsError("failed-precondition", "Request Ward ownership data is invalid.");
          }

          wardRef = db.collection("wards").doc(data.wardId);
          const wardSnap = await transaction.get(wardRef);

          if (
            !wardSnap.exists ||
            wardSnap.data().parshadId !== data.existingParshadUid
          ) {
            throw new HttpsError(
              "failed-precondition",
              "Ward ownership has changed. This request cannot be approved."
            );
          }

          wardData = wardSnap.data();
          if (
            wardData.localBodyId !== data.localBodyId ||
            wardData.stateId !== data.stateId ||
            wardData.districtId !== data.districtId ||
            wardData.subdivisionId !== data.subdivisionId
          ) {
            throw new HttpsError(
              "failed-precondition",
              "Ward geography no longer matches the application."
            );
          }
        }

        const nextStatus = action === "approve"
          ? "approved"
          : action === "reject"
            ? "rejected"
            : "more_info_required";

        transaction.update(requestRef, {
          status: nextStatus,
          reviewNote: note,
          reviewedBy: ownerUid,
          reviewedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });

        const auditRef = db.collection("ownerAuditLogs").doc();
        transaction.set(auditRef, {
          action: `ward_replacement_${action}`,
          requestId,
          wardId: data.wardId || "",
          applicantUid: data.uid || "",
          existingParshadUid: data.existingParshadUid || "",
          ownerUid,
          note,
          createdAt: FieldValue.serverTimestamp()
        });

        return { status: nextStatus };
      });

      return {
        success: true,
        requestId,
        status: result.status,
        message: action === "approve"
          ? "Request approved. Payment integration has not been activated."
          : action === "reject"
            ? "Replacement request rejected."
            : "Additional information requested."
      };
    }
  );

  return {
    submitRequest,
    getMyRequest,
    getMyRequestForLogin,
    getOwnerRequests,
    reviewOwnerRequest
  };
}

module.exports = {
  createReplacementRequests
};
