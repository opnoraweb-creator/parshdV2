
import {
  loadStates,
  addState,
  loadDistricts,
  addDistrict,
  loadSubdivisions,
  addSubdivision,
  loadLocalBodies,
  addLocalBody
} from "../js/geo-data.js";

// =====================================================
// PARSHD V2 — REGISTRATION LOCATION UI
// This file handles geography only.
// Authentication is intentionally not implemented here.
// =====================================================

const State = {
  states: [],
  districts: [],
  subdivisions: [],
  localBodies: [],

  selectedState: null,
  selectedDistrict: null,
  selectedSubdivision: null,
  selectedLocalBody: null,

  loading: false
};

const $ = id => document.getElementById(id);

// =====================================================
// NOTICE
// =====================================================

function showNotice(message, type = "error") {
  const element = $("geoNotice");

  if (!element) return;

  element.textContent = message;
  element.className = `notice ${type}`;
}

function clearNotice() {
  const element = $("geoNotice");

  if (!element) return;

  element.textContent = "";
  element.className = "notice";
}

// =====================================================
// DROPDOWN HELPERS
// =====================================================

function fillDropdown(selectId, items, placeholder) {
  const select = $(selectId);

  if (!select) return;

  select.replaceChildren();

  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = placeholder;

  select.appendChild(defaultOption);

  items.forEach(item => {
    const option = document.createElement("option");

    option.value = item.id;
    option.textContent = item.name;

    select.appendChild(option);
  });

  select.disabled = items.length === 0;
}

function resetDropdown(selectId, placeholder) {
  fillDropdown(selectId, [], placeholder);
}

// =====================================================
// LOAD STATES
// =====================================================

async function initializeStates() {
  try {
    clearNotice();

    const states = await loadStates();

    State.states = states;

    fillDropdown(
      "stateSelect",
      states,
      "Select State / UT"
    );

    if (states.length === 0) {
      showNotice(
        "अभी State list खाली है। + Add से नया State जोड़ सकते हैं।"
      );
    }

  } catch (error) {
    console.error(error);

    showNotice(
      "State list लोड नहीं हो सकी। Firebase connection और permissions जाँचें।"
    );
  }
}

// =====================================================
// STATE CHANGE
// =====================================================

async function handleStateChange() {
  clearNotice();

  const stateId = $("stateSelect").value;

  State.selectedState = State.states.find(
    item => item.id === stateId
  ) || null;

  State.selectedDistrict = null;
  State.selectedSubdivision = null;
  State.selectedLocalBody = null;

  State.districts = [];
  State.subdivisions = [];
  State.localBodies = [];

  resetDropdown("districtSelect", "Select District");
  resetDropdown("subdivisionSelect", "पहले District चुनें");
  resetDropdown("localBodySelect", "पहले Tehsil / Block चुनें");

  $("addDistrict").disabled = !stateId;
  $("addSubdivision").disabled = true;
  $("addLocalBody").disabled = true;

  updatePreview();

  if (!stateId) return;

  try {
    const districts = await loadDistricts(stateId);

    State.districts = districts;

    fillDropdown(
      "districtSelect",
      districts,
      "Select District"
    );

  } catch (error) {
    console.error(error);
    showNotice("District list लोड नहीं हो सकी।");
  }
}

// =====================================================
// DISTRICT CHANGE
// =====================================================

async function handleDistrictChange() {
  clearNotice();

  const districtId = $("districtSelect").value;

  State.selectedDistrict = State.districts.find(
    item => item.id === districtId
  ) || null;

  State.selectedSubdivision = null;
  State.selectedLocalBody = null;

  State.subdivisions = [];
  State.localBodies = [];

  resetDropdown(
    "subdivisionSelect",
    "Select Tehsil / Block"
  );

  resetDropdown(
    "localBodySelect",
    "पहले Tehsil / Block चुनें"
  );

  $("addSubdivision").disabled = !districtId;
  $("addLocalBody").disabled = true;

  updatePreview();

  if (!districtId || !State.selectedState) return;

  try {
    const subdivisions = await loadSubdivisions(
      State.selectedState.id,
      districtId
    );

    State.subdivisions = subdivisions;

    fillDropdown(
      "subdivisionSelect",
      subdivisions,
      "Select Tehsil / Block"
    );

  } catch (error) {
    console.error(error);
    showNotice("Tehsil / Block list लोड नहीं हो सकी।");
  }
}

// =====================================================
// SUBDIVISION CHANGE
// =====================================================

async function handleSubdivisionChange() {
  clearNotice();

  const subdivisionId = $("subdivisionSelect").value;

  State.selectedSubdivision = State.subdivisions.find(
    item => item.id === subdivisionId
  ) || null;

  State.selectedLocalBody = null;
  State.localBodies = [];

  resetDropdown(
    "localBodySelect",
    "Select Local Body"
  );

  $("addLocalBody").disabled = !subdivisionId;

  updatePreview();

  if (
    !subdivisionId ||
    !State.selectedState ||
    !State.selectedDistrict
  ) return;

  try {
    const localBodies = await loadLocalBodies(
      State.selectedState.id,
      State.selectedDistrict.id,
      subdivisionId
    );

    State.localBodies = localBodies;

    fillDropdown(
      "localBodySelect",
      localBodies,
      "Select Local Body"
    );

  } catch (error) {
    console.error(error);
    showNotice("Local Body list लोड नहीं हो सकी।");
  }
}

// =====================================================
// LOCAL BODY CHANGE
// =====================================================

function handleLocalBodyChange() {
  const id = $("localBodySelect").value;

  State.selectedLocalBody = State.localBodies.find(
    item => item.id === id
  ) || null;

  updatePreview();
}

// =====================================================
// ADD STATE
// =====================================================

async function handleAddState() {
  clearNotice();

  const name = prompt("नया State / Union Territory नाम लिखें:");

  if (name === null || !name.trim()) return;

  try {
    const item = await addState(name.trim());

    await initializeStates();

    $("stateSelect").value = item.id;

    await handleStateChange();

    showNotice(
      "नया State shared list में जोड़ दिया गया।",
      "success"
    );

  } catch (error) {
    console.error(error);
    showNotice(error.message || "State add नहीं हो सका।");
  }
}

// =====================================================
// ADD DISTRICT
// =====================================================

async function handleAddDistrict() {
  clearNotice();

  if (!State.selectedState) {
    showNotice("पहले State चुनें।");
    return;
  }

  const name = prompt("नया District नाम लिखें:");

  if (name === null || !name.trim()) return;

  try {
    const item = await addDistrict(
      State.selectedState.id,
      name.trim()
    );

    State.districts = await loadDistricts(
      State.selectedState.id
    );

    fillDropdown(
      "districtSelect",
      State.districts,
      "Select District"
    );

    $("districtSelect").value = item.id;

    await handleDistrictChange();

    showNotice(
      "नया District shared list में जोड़ दिया गया।",
      "success"
    );

  } catch (error) {
    console.error(error);
    showNotice(error.message || "District add नहीं हो सका।");
  }
}

// =====================================================
// ADD SUBDIVISION
// =====================================================

async function handleAddSubdivision() {
  clearNotice();

  if (!State.selectedState || !State.selectedDistrict) {
    showNotice("पहले State और District चुनें।");
    return;
  }

  const name = prompt("नया Tehsil / Block / Taluk नाम लिखें:");

  if (name === null || !name.trim()) return;

  const type = $("subdivisionType").value;

  try {
    const item = await addSubdivision(
      State.selectedState.id,
      State.selectedDistrict.id,
      name.trim(),
      type
    );

    State.subdivisions = await loadSubdivisions(
      State.selectedState.id,
      State.selectedDistrict.id
    );

    fillDropdown(
      "subdivisionSelect",
      State.subdivisions,
      "Select Tehsil / Block"
    );

    $("subdivisionSelect").value = item.id;

    await handleSubdivisionChange();

    showNotice(
      "नई Tehsil / Block shared list में जोड़ दी गई।",
      "success"
    );

  } catch (error) {
    console.error(error);
    showNotice(error.message || "Subdivision add नहीं हो सका।");
  }
}

// =====================================================
// ADD LOCAL BODY
// =====================================================

async function handleAddLocalBody() {
  clearNotice();

  if (
    !State.selectedState ||
    !State.selectedDistrict ||
    !State.selectedSubdivision
  ) {
    showNotice("पहले State, District और Tehsil / Block चुनें।");
    return;
  }

  const name = prompt("नया Local Body नाम लिखें:");

  if (name === null || !name.trim()) return;

  const type = $("localBodyType").value;

  try {
    const item = await addLocalBody(
      State.selectedState.id,
      State.selectedDistrict.id,
      State.selectedSubdivision.id,
      name.trim(),
      type
    );

    State.localBodies = await loadLocalBodies(
      State.selectedState.id,
      State.selectedDistrict.id,
      State.selectedSubdivision.id
    );

    fillDropdown(
      "localBodySelect",
      State.localBodies,
      "Select Local Body"
    );

    $("localBodySelect").value = item.id;

    handleLocalBodyChange();

    showNotice(
      "नया Local Body shared list में जोड़ दिया गया।",
      "success"
    );

  } catch (error) {
    console.error(error);
    showNotice(error.message || "Local Body add नहीं हो सका।");
  }
}

// =====================================================
// PREVIEW
// =====================================================

function updatePreview() {
  const parts = [
    State.selectedState?.name,
    State.selectedDistrict?.name,
    State.selectedSubdivision?.name,
    State.selectedLocalBody?.name,
    $("ward")?.value
      ? `Ward ${$("ward").value.trim()}`
      : null
  ].filter(Boolean);

  $("locationPreview").textContent =
    parts.length
      ? parts.join(" → ")
      : "State → District → Tehsil/Block → Local Body → Ward";
}

// =====================================================
// INITIALIZE
// =====================================================

function initialize() {
  $("stateSelect").addEventListener(
    "change",
    handleStateChange
  );

  $("districtSelect").addEventListener(
    "change",
    handleDistrictChange
  );

  $("subdivisionSelect").addEventListener(
    "change",
    handleSubdivisionChange
  );

  $("localBodySelect").addEventListener(
    "change",
    handleLocalBodyChange
  );

  $("addState").addEventListener(
    "click",
    handleAddState
  );

  $("addDistrict").addEventListener(
    "click",
    handleAddDistrict
  );

  $("addSubdivision").addEventListener(
    "click",
    handleAddSubdivision
  );

  $("addLocalBody").addEventListener(
    "click",
    handleAddLocalBody
  );

  $("ward").addEventListener("input", updatePreview);

  initializeStates();
}

// =====================================================
// EXPOSE SELECTED LOCATION FOR FUTURE REGISTRATION
// =====================================================

window.ParshdRegistrationLocation = {
  getSelection() {
    return {
      state: State.selectedState,
      district: State.selectedDistrict,
      subdivision: State.selectedSubdivision,
      localBody: State.selectedLocalBody,

      subdivisionType: $("subdivisionType").value,
      localBodyType: $("localBodyType").value,

      wardNumber: $("ward").value.trim(),
      areaName: $("area").value.trim()
    };
  },

  reload: initializeStates
};

document.addEventListener(
  "DOMContentLoaded",
  initialize
);
