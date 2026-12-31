// =========================================================
// PARSHD V2 — PARSHAD DASHBOARD
// Firebase Authentication + Dashboard Data
// Firebase Project: parshdv2
// =========================================================

import {
    auth,
    db,
    authPersistenceReady
} from "../js/firebase-config.js";

import {
    onAuthStateChanged,
    signOut,
    reload
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    where,
    limit
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

const elements = {
    welcomeTitle: $("welcomeTitle"),
    partyLogo: $("partyLogo"),
    profilePhoto: $("profilePhoto"),
    profileName: $("profileName"),
    profileMeta: $("profileMeta"),
    profileStatus: $("profileStatus"),
    newCount: $("newCount"),
    pendingCount: $("pendingCount"),
    solvedCount: $("solvedCount"),
    recentComplaints: $("recentComplaints"),
    loading: $("dashboardLoading"),
    notice: $("dashboardNotice")
};

const COLLECTIONS = {
    parshads: "parshads",
    wards: "wards",
    complaints: "complaints"
};

let currentUser = null;
let currentParshad = null;
let currentWard = null;
let myComplaints = [];

// =========================================================
// LOADING
// =========================================================

function showLoading() {
    if (elements.loading) {
        elements.loading.style.display = "flex";
    }
}

function hideLoading() {
    if (elements.loading) {
        elements.loading.style.display = "none";
    }
}

// =========================================================
// NOTICE
// =========================================================

function showNotice(message) {
    if (!elements.notice) return;

    elements.notice.textContent = message;
    elements.notice.classList.add("show");
}

function hideNotice() {
    if (!elements.notice) return;

    elements.notice.textContent = "";
    elements.notice.classList.remove("show");
}

// =========================================================
// SAFE TEXT AND IMAGE
// =========================================================

function setText(element, value) {
    if (element) {
        element.textContent =
            value == null ? "" : String(value);
    }
}

function setImage(element, source, fallback) {
    if (!element) return;

    element.onerror = () => {
        element.onerror = null;
        element.src = fallback;
    };

    element.src = source || fallback;
}

function escapeHTML(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// =========================================================
// DATE
// =========================================================

function toMillis(value) {
    if (!value) return 0;

    if (typeof value.toMillis === "function") {
        return value.toMillis();
    }

    if (typeof value.toDate === "function") {
        return value.toDate().getTime();
    }

    const parsed = new Date(value).getTime();

    return Number.isFinite(parsed) ? parsed : 0;
}

function formatDate(value) {
    const millis = toMillis(value);

    if (!millis) {
        return "तारीख उपलब्ध नहीं";
    }

    return new Date(millis).toLocaleString("hi-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

// =========================================================
// COMPLAINT STATUS
// =========================================================

function normalizeStatus(value) {
    const status = String(value || "new")
        .trim()
        .toLowerCase();

    if (
        ["solved", "resolved", "closed"].includes(status)
    ) {
        return "solved";
    }

    if (
        ["pending", "in_progress", "in-progress", "processing"]
            .includes(status)
    ) {
        return "pending";
    }

    return "new";
}

// =========================================================
// RENDER PROFILE
// =========================================================

function renderProfile() {

    const parshad = currentParshad || {};
    const ward = currentWard || {};

    const name =
        parshad.name ||
        parshad.fullName ||
        ward.name ||
        "Parshad";

    const designation =
        parshad.designation ||
        ward.designation ||
        "Ward Parshad";

    const wardNumber =
        parshad.wardNumber ||
        ward.wardNumber ||
        parshad.assignedWardNumber ||
        ward.number ||
        "";

    const area =
        parshad.areaName ||
        ward.areaName ||
        ward.localBodyName ||
        parshad.localBodyName ||
        ward.subdivisionName ||
        parshad.subdivisionName ||
        "";

    const phone =
        parshad.phone ||
        parshad.mobile ||
        ward.phone ||
        "";

    const logoUrl =
        parshad.partyLogoUrl ||
        ward.partyLogoUrl ||
        parshad.partyLogo ||
        ward.partyLogo ||
        parshad.organizationLogo ||
        "";

    const photoUrl =
        parshad.profilePhotoUrl ||
        ward.profilePhotoUrl ||
        parshad.profilePhoto ||
        ward.profilePhoto ||
        parshad.photoURL ||
        "";

    setText(
        elements.welcomeTitle,
        `नमस्ते, ${name}`
    );

    setText(elements.profileName, name);

    const locationParts = [
        designation,
        wardNumber ? `Ward ${wardNumber}` : "",
        area,
        phone
    ].filter(Boolean);

    setText(
        elements.profileMeta,
        locationParts.length
            ? locationParts.join(" • ")
            : "आपकी वार्ड जानकारी उपलब्ध नहीं है।"
    );

    setImage(
        elements.partyLogo,
        logoUrl,
        "../assets/images/default-logo.png"
    );

    setImage(
        elements.profilePhoto,
        photoUrl,
        "../assets/images/default-profile.png"
    );

    const complaintsEnabled =
        ward.complaintEnabled !== false &&
        ward.active !== false &&
        parshad.active !== false;

    setText(
        elements.profileStatus,
        complaintsEnabled ? "सक्रिय" : "शिकायतें बंद"
    );

    if (elements.profileStatus) {
        elements.profileStatus.classList.toggle(
            "is-off",
            !complaintsEnabled
        );
    }
}

// =========================================================
// STATISTICS
// =========================================================

function updateStatistics(complaints) {

    const counts = {
        new: 0,
        pending: 0,
        solved: 0
    };

    complaints.forEach((complaint) => {
        counts[normalizeStatus(complaint.status)]++;
    });

    setText(elements.newCount, counts.new);
    setText(elements.pendingCount, counts.pending);
    setText(elements.solvedCount, counts.solved);
}

// =========================================================
// RECENT COMPLAINTS
// =========================================================

function createComplaintRow(complaint) {

    const citizen = escapeHTML(
        complaint.citizenName ||
        complaint.name ||
        "नागरिक"
    );

    const description = escapeHTML(
        complaint.complaintText ||
        complaint.description ||
        "शिकायत का विवरण उपलब्ध नहीं है।"
    );

    const publicId = escapeHTML(
        complaint.publicComplaintId ||
        complaint.complaintCode ||
        complaint.id ||
        ""
    );

    const status = normalizeStatus(complaint.status);

    const statusLabel =
        status === "solved"
            ? "समाधान हुआ"
            : status === "pending"
                ? "प्रक्रिया में"
                : "नई";

    const date = escapeHTML(
        formatDate(complaint.createdAt || complaint.createdOn)
    );

    const wardLabel = complaint.wardNumber
        ? ` • Ward ${escapeHTML(complaint.wardNumber)}`
        : "";

    return `
        <article class="complaint-row">

            <div class="complaint-main">

                <strong class="complaint-name">
                    ${citizen}
                </strong>

                <span class="complaint-text">
                    ${description}
                </span>

                <small class="complaint-meta">
                    ${publicId} • ${date}${wardLabel}
                </small>

            </div>

            <span class="status-pill ${status}">
                ${statusLabel}
            </span>

        </article>
    `;
}

function renderRecentComplaints(complaints) {

    if (!elements.recentComplaints) return;

    if (!complaints.length) {

        elements.recentComplaints.innerHTML = `
            <div class="empty-state">

                <div class="empty-icon">📭</div>

                <strong>
                    अभी कोई शिकायत नहीं है
                </strong>

                <span>
                    नई नागरिक शिकायतें यहाँ दिखाई देंगी।
                </span>

            </div>
        `;

        return;
    }

    const latest = [...complaints]
        .sort(
            (a, b) =>
                toMillis(b.createdAt || b.createdOn) -
                toMillis(a.createdAt || a.createdOn)
        )
        .slice(0, 5);

    elements.recentComplaints.innerHTML =
        latest.map(createComplaintRow).join("");
}

// =========================================================
// LOAD PARSHAD + WARD
// =========================================================

async function loadParshadAndWard(uid) {

    const parshadSnapshot = await getDoc(
        doc(db, COLLECTIONS.parshads, uid)
    );

    if (!parshadSnapshot.exists()) {
        throw new Error(
            "इस login के लिए V2 Parshad profile नहीं मिली।"
        );
    }

    currentParshad = {
        id: parshadSnapshot.id,
        ...parshadSnapshot.data()
    };

    const wardId = String(
        currentParshad.primaryWardId ||
        currentParshad.wardId ||
        (
            Array.isArray(currentParshad.assignedWardIds)
                ? currentParshad.assignedWardIds[0]
                : ""
        ) ||
        ""
    ).trim();

    if (!wardId) {
        currentWard = null;
        return;
    }

    const wardSnapshot = await getDoc(
        doc(db, COLLECTIONS.wards, wardId)
    );

    currentWard = wardSnapshot.exists()
        ? {
            id: wardSnapshot.id,
            ...wardSnapshot.data()
        }
        : null;
}

// =========================================================
// LOAD COMPLAINTS
// =========================================================

async function loadMyComplaints(uid) {

    const complaintsQuery = query(
        collection(db, COLLECTIONS.complaints),
        where("parshadId", "==", uid),
        limit(200)
    );

    const snapshot = await getDocs(complaintsQuery);

    return snapshot.docs.map((item) => ({
        id: item.id,
        ...item.data()
    }));
}

// =========================================================
// NAVIGATION
// =========================================================

function setupNavigation() {

    const go = (path) => {
        window.location.href = path;
    };

    $("complaintsButton")?.addEventListener(
        "click",
        () => go("complaints.html")
    );

    $("viewAllComplaintsButton")?.addEventListener(
        "click",
        () => go("complaints.html")
    );

    $("profileActionButton")?.addEventListener(
        "click",
        () => go("profile.html")
    );

    $("editProfileButton")?.addEventListener(
        "click",
        () => go("profile.html")
    );

 $("qrButton")?.addEventListener(
    "click",
    () => go("qr.html")
);
    
    $("settingsButton")?.addEventListener(
        "click",
        () => go("profile.html#complaintSettings")
    );

    $("viewPortalButton")?.addEventListener("click", () => {

        const wardId =
            currentWard?.id ||
            currentParshad?.primaryWardId ||
            currentParshad?.wardId;

        if (!wardId) {

            showNotice(
                "आपके account में अभी Ward assign नहीं है। Ward assignment के बाद Citizen Portal खुलेगा।"
            );

            return;
        }

        const url = new URL(
            `../index.html?ward=${encodeURIComponent(wardId)}`,
            window.location.href
        );

        window.open(
            url.href,
            "_blank",
            "noopener,noreferrer"
        );
    });

    document.querySelectorAll(".stat-card").forEach((card) => {

        card.addEventListener("click", () => {

            const status = card.dataset.status;

            window.location.href =
                `complaints.html?status=${encodeURIComponent(status)}`;
        });
    });

    // REAL FIREBASE LOGOUT

    $("logoutButton")?.addEventListener(
        "click",
        async () => {

            try {

                await signOut(auth);

                window.location.href = "../auth/login.html";

            } catch (error) {

                console.error("Logout error:", error);

                showNotice(
                    "Logout नहीं हो सका। कृपया दोबारा प्रयास करें।"
                );
            }
        }
    );
}

// =========================================================
// WAIT FOR FIREBASE AUTH SESSION
// =========================================================

function waitForAuthUser() {

    return new Promise((resolve, reject) => {

        let unsubscribe = null;

        unsubscribe = onAuthStateChanged(
            auth,

            (user) => {

                if (unsubscribe) {
                    unsubscribe();
                }

                resolve(user);
            },

            (error) => {

                if (unsubscribe) {
                    unsubscribe();
                }

                reject(error);
            }
        );
    });
}

// =========================================================
// INITIALIZE DASHBOARD
// =========================================================

async function initializeDashboard() {

    showLoading();
    hideNotice();

    try {

        // Wait until Firebase persistence is ready.
        await authPersistenceReady;

        // Wait for Firebase to restore the saved login session.
        currentUser = await waitForAuthUser();

        if (!currentUser) {

            window.location.href = "../auth/login.html";
            return;
        }

        // Refresh email verification status before allowing dashboard access.
        await reload(currentUser);

        if (!currentUser.emailVerified) {
            await signOut(auth);
            window.location.href =
                "../auth/login.html?verification=pending";
            return;
        }

        // Load Parshad and Ward information.
        await loadParshadAndWard(currentUser.uid);

        // Render profile and images.
        renderProfile();

        // Load complaints.
        myComplaints = await loadMyComplaints(
            currentUser.uid
        );

        updateStatistics(myComplaints);

        renderRecentComplaints(myComplaints);

    } catch (error) {

        console.error(
            "Parshd V2 dashboard error:",
            error
        );

        setText(
            elements.profileName,
            "Dashboard data load नहीं हुआ"
        );

        setText(
            elements.profileMeta,
            error?.message ||
            "कृपया बाद में दोबारा प्रयास करें।"
        );

        setText(
            elements.profileStatus,
            "Data unavailable"
        );

        updateStatistics([]);

        renderRecentComplaints([]);

        showNotice(
            "Dashboard data load नहीं हो सका। Firebase configuration, profile documents और Firestore Rules जाँचें।"
        );

    } finally {

        hideLoading();
    }
}

// =========================================================
// START
// =========================================================

setupNavigation();
initializeDashboard();
