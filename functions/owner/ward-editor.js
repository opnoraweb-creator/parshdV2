function createOwnerWardEditor({
  onCall,
  HttpsError,
  db,
  FieldValue,
  REGION,
  OWNER_UID
}) {
  return onCall(
    {
      region: REGION,
      enforceAppCheck: false
    },
    async (request) => {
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

      const input = request.data || {};
      const parshadUid =
        typeof input.parshadUid === "string"
          ? input.parshadUid.trim()
          : "";

      if (
        !parshadUid ||
        parshadUid.length > 128 ||
        /\s/.test(parshadUid) ||
        parshadUid === OWNER_UID
      ) {
        throw new HttpsError(
          "invalid-argument",
          "Invalid Parshad account."
        );
      }

      function requiredString(value, label, maxLength) {
        if (typeof value !== "string") {
          throw new HttpsError("invalid-argument", `${label} is required.`);
        }

        const clean = value.normalize("NFC").trim().replace(/\s+/g, " ");

        if (!clean || clean.length > maxLength) {
          throw new HttpsError("invalid-argument", `${label} is invalid.`);
        }

        return clean;
      }

      const stateId = requiredString(input.stateId, "State ID", 150);
      const districtId = requiredString(input.districtId, "District ID", 150);
      const subdivisionId = requiredString(
        input.subdivisionId,
        "Tehsil ID",
        150
      );
      const localBodyId = requiredString(
        input.localBodyId,
        "Local Body ID",
        150
      );
      const wardNumber = requiredString(input.wardNumber, "Ward Number", 30);
      const areaName = requiredString(input.areaName, "Area Name", 120);

      const [stateSnap, districtSnap, subdivisionSnap, localBodySnap] =
        await Promise.all([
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
          "One or more selected geography records were not found."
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

      const parshadRef = db.collection("parshads").doc(parshadUid);
      const wardRef = db.collection("wards");

      const auditRef = db.collection("ownerAuditLogs").doc();

      const updatedLocation = {
        stateId,
        stateName: state.name,
        districtId,
        districtName: district.name,
        subdivisionId,
        subdivisionName: subdivision.name,
        subdivisionType: subdivision.subdivisionType || "tehsil",
        localBodyId,
        localBodyName: localBody.name,
        localBodyType: localBody.bodyType || "other",
        wardNumber,
        areaName
      };

      await db.runTransaction(async (transaction) => {
        const parshadSnap = await transaction.get(parshadRef);

        if (!parshadSnap.exists) {
          throw new HttpsError("not-found", "Parshad account not found.");
        }

        const parshad = parshadSnap.data();
        const existingWardId =
          parshad.primaryWardId || parshad.wardId;

        if (
          typeof existingWardId !== "string" ||
          !existingWardId ||
          !Array.isArray(parshad.assignedWardIds) ||
          !parshad.assignedWardIds.includes(existingWardId)
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Invalid existing Ward assignment."
          );
        }

        const existingWardRef = wardRef.doc(existingWardId);
        const wardSnap = await transaction.get(existingWardRef);

        if (!wardSnap.exists) {
          throw new HttpsError("not-found", "Assigned Ward not found.");
        }

        const ward = wardSnap.data();

        if (
          ward.parshadId !== parshadUid ||
          ward.wardId !== existingWardId
        ) {
          throw new HttpsError(
            "failed-precondition",
            "Ward ownership mismatch."
          );
        }

        const previousLocation = {
          stateId: parshad.stateId || "",
          stateName: parshad.stateName || "",
          districtId: parshad.districtId || "",
          districtName: parshad.districtName || "",
          subdivisionId: parshad.subdivisionId || "",
          subdivisionName: parshad.subdivisionName || "",
          subdivisionType: parshad.subdivisionType || "",
          localBodyId: parshad.localBodyId || "",
          localBodyName: parshad.localBodyName || "",
          localBodyType: parshad.localBodyType || "",
          wardNumber: parshad.wardNumber || "",
          areaName: parshad.areaName || ""
        };

        const timestamp = FieldValue.serverTimestamp();

        transaction.update(parshadRef, {
          ...updatedLocation,
          updatedAt: timestamp,
          ownerLocationUpdatedAt: timestamp,
          ownerLocationUpdatedBy: OWNER_UID
        });

        transaction.update(existingWardRef, {
          ...updatedLocation,
          updatedAt: timestamp,
          ownerLocationUpdatedAt: timestamp
        });

        transaction.set(auditRef, {
          action: "ward_location_updated",
          actorUid: OWNER_UID,
          parshadUid,
          wardId: existingWardId,
          before: previousLocation,
          after: updatedLocation,
          createdAt: timestamp
        });
      });

      return {
        success: true,
        parshadUid,
        message: "Ward details updated successfully."
      };
    }
  );
}

module.exports = {
  createOwnerWardEditor
};
