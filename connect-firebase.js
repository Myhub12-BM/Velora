const fs = require("fs");

const file = "index.html";
let html = fs.readFileSync(file, "utf8");

if (html.includes("VELORA_FIREBASE_COMPAT_V1")) {
  console.log("Firebase SDK already added. No changes made.");
  process.exit(0);
}

const sdk = `  <!-- VELORA_FIREBASE_COMPAT_V1 -->
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"><\/script>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"><\/script>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js"><\/script>

`;

const init = `
    // VELORA_FIREBASE_INITIALIZATION_V1
    const firebaseConfig = {
      apiKey: "AIzaSyDcHoqg-umEl9iLRud_EnugnsY8z3c0XBo",
      authDomain: "velora-fragnace.firebaseapp.com",
      projectId: "velora-fragnace",
      storageBucket: "velora-fragnace.firebasestorage.app",
      messagingSenderId: "884318544354",
      appId: "1:884318544354:web:c545cec96a30e6404359bb",
      measurementId: "G-C6DXCTZRXS"
    };

    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }

    window.veloraAuth = firebase.auth();
    window.veloraDb = firebase.firestore();

    console.log("VELORA Firebase initialized.");
`;

if (!html.includes('  <script>')) {
  console.error("Could not find the existing JavaScript script tag.");
  process.exit(1);
}

html = html.replace('  <script>', sdk + '  <script>' + init);
fs.writeFileSync(file, html);

console.log("VELORA Firebase SDK connected to the website code.");
