
import { auth, db } from "./firebase-config.js";

import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================================
// PARSHD V2 — ALL INDIA GEOGRAPHY DATA
// File: js/geo-data.js
//
// Collections:
// geoStates
// geoDistricts
// geoSubdivisions
// geoLocalBodies
// =====================================================

const COLLECTIONS = {
  states: "geoStates",
  districts: "geoDistricts",
  subdivisions: "geoSubdivisions",
  localBodies: "geoLocalBodies"
};

const SUBDIVISION_TYPES = [
  "tehsil",
  "block",
  "taluk",
  "mandal",
  "subdivision",
  "other"
];

const LOCAL_BODY_TYPES = [
  "municipal_corporation",
  "municipality",
  "municipal_council",
  "nagar_panchayat",
  "gram_panchayat",
  "cantonment",
  "other"
];

// =====================================================
// HELPERS
// =====================================================

function cleanName(value) {
  if (typeof value !== "string") {
    throw new Error("कृपया जगह का नाम दर्ज करें।");
  }

  const name = value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");

  if (name.length < 2) {
    throw new Error("नाम कम से कम 2 अक्षरों का होना चाहिए।");
  }

  if (name.length > 100) {
    throw new Error("नाम अधिकतम 100 अक्षरों का हो सकता है।");
  }

  return name;
}

function normalizeName(value) {
  return cleanName(value).toLocaleLowerCase("en-IN");
}

function cleanId(value, label = "Location ID") {
  const id = String(value || "").trim();

  if (!id || id.length > 150) {
    throw new Error(`${label} सही नहीं है।`);
  }

  return id;
}

function sortByName(items) {
  return items.sort((a, b) =>
    String(a.name || "").localeCompare(
      String(b.name || ""),
      "hi"
    )
  );
}

function activeOnly(items) {
  return items.filter(item => item.active !== false);
}

function getCreatorId() {
  return auth?.currentUser?.uid || null;
}

function locationCollection(name) {
  return collection(db, name);
}

// =====================================================
// GET COLLECTION DATA
// =====================================================

async function getLocations(collectionName, filters = []) {
  let locationQuery = locationCollection(collectionName);

  if (filters.length) {
    locationQuery = query(
      locationQuery,
      ...filters
    );
  }

  const snapshot = await getDocs(locationQuery);

  const items = snapshot.docs.map(item => ({
    id: item.id,
    ...item.data()
  }));

  return sortByName(activeOnly(items));
}

// =====================================================
// DUPLICATE CHECK
// =====================================================

async function checkDuplicate(
  collectionName,
  normalizedName,
  parentFilters = []
) {
  const filters = [
    where("normalizedName", "==", normalizedName),
    ...parentFilters
  ];

  const duplicateQuery = query(
    locationCollection(collectionName),
    ...filters
  );

  const snapshot = await getDocs(duplicateQuery);

  return snapshot.docs.some(item => {
    const data = item.data();
    return data.active !== false;
  });
}

// =====================================================
// CREATE LOCATION
// =====================================================

async function createLocation(
  collectionName,
  name,
  extraData = {},
  parentFilters = []
) {
  const clean = cleanName(name);
  const normalized = normalizeName(clean);

  const duplicate = await checkDuplicate(
    collectionName,
    normalized,
    parentFilters
  );

  if (duplicate) {
    throw new Error(
      `"${clean}" पहले से उपलब्ध है। कृपया dropdown से चुनें।`
    );
  }

  const data = {
    ...extraData,

    name: clean,
    normalizedName: normalized,

    countryCode: "IN",
    active: true,

    createdBy: getCreatorId(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const reference = await addDoc(
    locationCollection(collectionName),
    data
  );

  return {
    id: reference.id,
    ...data,
    name: clean
  };
}

// =====================================================
// 1. STATES
// =====================================================

export async function loadStates() {
  return getLocations(COLLECTIONS.states);
}

export async function addState(name, options = {}) {
  return createLocation(
    COLLECTIONS.states,
    name,
    {
      adminType: options.adminType || "STATE",
      code: options.code || ""
    }
  );
}

// =====================================================
// 2. DISTRICTS
// =====================================================

export async function loadDistricts(stateId) {
  const parentId = cleanId(stateId, "State");

  return getLocations(
    COLLECTIONS.districts,
    [
      where("stateId", "==", parentId)
    ]
  );
}

export async function addDistrict(stateId, name, options = {}) {
  const parentId = cleanId(stateId, "State");

  return createLocation(
    COLLECTIONS.districts,
    name,
    {
      stateId: parentId,
      code: options.code || ""
    },
    [
      where("stateId", "==", parentId)
    ]
  );
}

// =====================================================
// 3. TEHSIL / BLOCK / TALUK / MANDAL
// =====================================================

export async function loadSubdivisions(stateId, districtId) {
  const state = cleanId(stateId, "State");
  const district = cleanId(districtId, "District");

  return getLocations(
    COLLECTIONS.subdivisions,
    [
      where("stateId", "==", state),
      where("districtId", "==", district)
    ]
  );
}

export async function addSubdivision(
  stateId,
  districtId,
  name,
  type = "tehsil"
) {
  const state = cleanId(stateId, "State");
  const district = cleanId(districtId, "District");

  if (!SUBDIVISION_TYPES.includes(type)) {
    throw new Error("Subdivision का प्रकार सही नहीं है।");
  }

  return createLocation(
    COLLECTIONS.subdivisions,
    name,
    {
      stateId: state,
      districtId: district,
      subdivisionType: type
    },
    [
      where("stateId", "==", state),
      where("districtId", "==", district)
    ]
  );
}

// =====================================================
// 4. LOCAL BODIES
// =====================================================

export async function loadLocalBodies(
  stateId,
  districtId,
  subdivisionId
) {
  const state = cleanId(stateId, "State");
  const district = cleanId(districtId, "District");
  const subdivision = cleanId(subdivisionId, "Tehsil / Block");

  return getLocations(
    COLLECTIONS.localBodies,
    [
      where("stateId", "==", state),
      where("districtId", "==", district),
      where("subdivisionId", "==", subdivision)
    ]
  );
}

export async function addLocalBody(
  stateId,
  districtId,
  subdivisionId,
  name,
  bodyType = "municipality"
) {
  const state = cleanId(stateId, "State");
  const district = cleanId(districtId, "District");
  const subdivision = cleanId(subdivisionId, "Tehsil / Block");

  if (!LOCAL_BODY_TYPES.includes(bodyType)) {
    throw new Error("Local Body का प्रकार सही नहीं है।");
  }

  return createLocation(
    COLLECTIONS.localBodies,
    name,
    {
      stateId: state,
      districtId: district,
      subdivisionId: subdivision,
      bodyType
    },
    [
      where("stateId", "==", state),
      where("districtId", "==", district),
      where("subdivisionId", "==", subdivision)
    ]
  );
}

// =====================================================
// LOAD COMPLETE LOCATION HIERARCHY
// =====================================================

export async function getLocationHierarchy(
  stateId,
  districtId,
  subdivisionId
) {
  const state = cleanId(stateId, "State");
  const district = cleanId(districtId, "District");
  const subdivision = cleanId(subdivisionId, "Tehsil / Block");

  const [
    states,
    districts,
    subdivisions,
    localBodies
  ] = await Promise.all([
    loadStates(),
    loadDistricts(state),
    loadSubdivisions(state, district),
    loadLocalBodies(state, district, subdivision)
  ]);

  return {
    states,
    districts,
    subdivisions,
    localBodies
  };
}

// =====================================================
// GET SINGLE LOCATION
// =====================================================

export async function getLocationById(
  collectionName,
  id
) {
  const allowed = Object.values(COLLECTIONS);

  if (!allowed.includes(collectionName)) {
    throw new Error("Location collection सही नहीं है।");
  }

  const locationId = cleanId(id);

  const snapshot = await getDocs(
    query(
      locationCollection(collectionName),
      where("__name__", "==", locationId)
    )
  );

  if (snapshot.empty) {
    return null;
  }

  const item = snapshot.docs[0];

  return {
    id: item.id,
    ...item.data()
  };
}

// =====================================================
// LOCATION TYPE LABELS
// =====================================================

export function getSubdivisionLabel(type) {
  const labels = {
    tehsil: "Tehsil",
    block: "Block",
    taluk: "Taluk",
    mandal: "Mandal",
    subdivision: "Subdivision",
    other: "Other"
  };

  return labels[type] || "Tehsil / Block";
}

export function getLocalBodyLabel(type) {
  const labels = {
    municipal_corporation: "Municipal Corporation",
    municipality: "Municipality",
    municipal_council: "Municipal Council",
    nagar_panchayat: "Nagar Panchayat",
    gram_panchayat: "Gram Panchayat",
    cantonment: "Cantonment Board",
    other: "Other"
  };

  return labels[type] || "Local Body";
}

// =====================================================
// PUBLIC API
// =====================================================

export const ParshdGeo = {
  loadStates,
  addState,

  loadDistricts,
  addDistrict,

  loadSubdivisions,
  addSubdivision,

  loadLocalBodies,
  addLocalBody,

  getLocationHierarchy,
  getLocationById,

  getSubdivisionLabel,
  getLocalBodyLabel,

  normalizeName
};

window.ParshdGeo = ParshdGeo;
