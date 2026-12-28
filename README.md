# Parshd V2 starter

This is a safe, separate starter scaffold for `opnoraweb-creator/parshdV2`.
It does not modify or deploy Parshd V1.

## Before running
1. Copy `js/firebase-config.js.example` to `js/firebase-config.js`.
2. Insert the web app config for Firebase project `parshdv2` only.
3. Keep the deny-by-default Firestore and Storage rules until the final V2
   schema and authorization model are implemented and tested.
4. Serve the folder using a local static server (ES modules do not work
   reliably from `file://`).

## Current scope
- Public landing page
- Placeholder routes for login, complaint submission and tracking
- Firebase app/auth/firestore/storage initialization
- Deny-by-default starter security rules

## Not implemented yet
Registration, approval workflow, citizen complaint creation, media upload,
tracking, admin/manager dashboards, notifications, scheduled automation,
and Razorpay. These must be implemented after the V1 audit and V2 data model
are approved. Razorpay must be added last using a secure backend secret store.
