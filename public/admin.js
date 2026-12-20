// VELORA_SEPARATE_ADMIN_PANEL_V2

const VELORA_ADMIN_UID = "ptdsntdKl9bDlQgs0D3Q2GQySQB2";

const VELORA_R2_WORKER =
  "https://velora-image-auth.amilaruwanbandara96.workers.dev";

const VELORA_R2_PUBLIC =
  "https://pub-4445d139cb074097a117284fba3335f7.r2.dev";

const firebaseConfig = {
  apiKey: "AIzaSyDcHoqg-umEl9iLRud_EnugnsY8z3c0XBo",
  authDomain: "velora-fragnace.firebaseapp.com",
  projectId: "velora-fragnace",
  storageBucket: "velora-fragnace.firebasestorage.app",
  messagingSenderId: "884318544354",
  appId: "1:884318544354:web:c545cec96a30e6404359bb",
  measurementId: "G-C6DXCTZRXS"
};

if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);

const adminAuth = firebase.auth();
const adminDb = firebase.firestore();
const $ = id => document.getElementById(id);

let adminProducts = [];
let productSaveMode = "draft";

const STANDARD_SIZES = [
  "2ml", "3ml", "5ml", "10ml", "15ml",
  "20ml", "30ml", "50ml", "100ml"
];

function escapeAdminHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function showLogin(message = "") {
  $("loginScreen").hidden = false;
  $("adminApp").hidden = true;
  $("loginMessage").textContent = message;
}

function showAdmin(user) {
  $("loginScreen").hidden = true;
  $("adminApp").hidden = false;
  $("adminEmailLabel").textContent = user.email || "Administrator";
  loadAdminProducts();
}

function requireAdmin() {
  const user = adminAuth.currentUser;
  if (!user || user.uid !== VELORA_ADMIN_UID) {
    throw new Error("Administrator authentication required.");
  }
  return user;
}

function addAdminPriceRow(size, price = "") {
  const row = document.createElement("div");
  row.className = "admin-price-row";
  row.dataset.size = size;

  row.innerHTML = `
    <label>${escapeAdminHTML(size)}</label>
    <input type="number" min="0" step="0.01"
      class="admin-price-input"
      data-size="${escapeAdminHTML(size)}"
      value="${escapeAdminHTML(price)}"
      placeholder="Price in LKR">
    <button type="button" class="remove-size-button">Remove</button>
  `;

  row.querySelector(".remove-size-button").addEventListener("click", () => {
    row.remove();
  });

  $("adminPriceRows").appendChild(row);
}

function initializePriceRows() {
  $("adminPriceRows").innerHTML = "";
  STANDARD_SIZES.forEach(size => addAdminPriceRow(size));
}

function getAdminVariants() {
  const variants = {};

  document.querySelectorAll(".admin-price-input").forEach(input => {
    const price = Number(input.value);
    if (input.value.trim() !== "" && Number.isFinite(price) && price > 0) {
      variants[input.dataset.size] = price;
    }
  });

  return variants;
}

function previewAdminPhotos() {
  const files = Array.from($("adminProductPhotoFiles").files || []);
  const preview = $("adminPhotoUploadPreview");

  if (files.length > 4) {
    preview.textContent = "Maximum 4 photos allowed.";
    $("adminProductPhotoFiles").value = "";
    return;
  }

  const invalid = files.find(file =>
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  );

  if (invalid) {
    preview.textContent = "Use JPG, PNG or WEBP images up to 5MB each.";
    $("adminProductPhotoFiles").value = "";
    return;
  }

  preview.textContent = files.length
    ? files.length + " photo(s) selected: " +
      files.map(file => file.name).join(", ")
    : "";
}

async function uploadAdminPhotos(files, user) {
  const uploaded = [];
  const token = await user.getIdToken();

  for (let i = 0; i < files.length; i++) {
    $("adminProductMessage").textContent =
      "Uploading photo " + (i + 1) + " of " + files.length + "...";

    const formData = new FormData();
    formData.append("file", files[i]);

    const response = await fetch(VELORA_R2_WORKER + "/upload", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: formData
    });

    const result = await response.json();

    if (!response.ok || !result.success || !result.url) {
      throw new Error(result.error || "Photo upload failed.");
    }

    uploaded.push(result.url);
  }

  return uploaded;
}

async function cleanupAdminPhoto(url) {
  const prefix = VELORA_R2_PUBLIC + "/products/";

  if (typeof url !== "string" || !url.startsWith(prefix)) return;

  try {
    const refs = await adminDb.collection("products")
      .where("photos", "array-contains", url)
      .limit(1).get();

    if (!refs.empty) return;

    const user = requireAdmin();
    const token = await user.getIdToken();

    const response = await fetch(VELORA_R2_WORKER + "/delete", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ url })
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || "R2 delete failed.");
    }
  } catch (error) {
    console.warn("VELORA photo cleanup skipped:", error);
  }
}

async function cleanupAdminPhotos(urls) {
  for (const url of [...new Set(urls || [])]) {
    await cleanupAdminPhoto(url);
  }
}

async function loadAdminProducts() {
  $("dashboardMessage").textContent = "Loading products...";
  $("productsMessage").textContent = "Loading products...";

  try {
    requireAdmin();

    const snapshot = await adminDb.collection("products").get();

    adminProducts = snapshot.docs.map(doc => ({
      ...doc.data(),
      firestoreId: doc.id
    }));

    const drafts = adminProducts.filter(p => p.status === "draft");
    const active = adminProducts.filter(p =>
      p.status !== "draft" && p.active !== false
    );
    const inactive = adminProducts.filter(p =>
      p.status !== "draft" && p.active === false
    );

    $("totalProducts").textContent = adminProducts.length;
    $("activeProducts").textContent = active.length;
    $("inactiveProducts").textContent = inactive.length;
    $("draftProducts").textContent = drafts.length;

    renderAdminProducts();
    renderDraftProducts();

    $("dashboardMessage").textContent =
      "Connected successfully. Products loaded from Firestore.";
    $("productsMessage").textContent =
      adminProducts.length + " product(s) found.";

  } catch (error) {
    console.error("VELORA loading error:", error);
    $("dashboardMessage").textContent = "Could not load: " + error.message;
    $("productsMessage").textContent =
      "Check Firestore permissions and internet connection.";
    $("productsList").innerHTML =
      '<div class="panel-card">Unable to load products.</div>';
    $("draftProductsList").textContent = "Unable to load drafts.";
  }
}

function productPriceText(product) {
  if (!product.variants || typeof product.variants !== "object") {
    return "No prices recorded";
  }

  const entries = Object.entries(product.variants);
  return entries.length
    ? entries.map(([size, price]) =>
        escapeAdminHTML(size) + ": Rs. " +
        escapeAdminHTML(price)
      ).join(" · ")
    : "No prices recorded";
}

function renderProductRow(product) {
  const id = String(product.firestoreId || product.id || "");
  const name = escapeAdminHTML(product.name || "Unnamed Product");
  const brand = escapeAdminHTML(product.brand || "");
  const category = escapeAdminHTML(product.category || "");
  const photo = Array.isArray(product.photos) ? product.photos[0] : "";
  const safePhoto = /^https:\/\//i.test(photo || "")
    ? escapeAdminHTML(photo)
    : "";

  const draft = product.status === "draft";
  const active = !draft && product.active !== false;
  const status = draft ? "Draft" : active ? "Active" : "Inactive";

  return `
    <article class="product-row">
      ${safePhoto
        ? `<img src="${safePhoto}" alt="${name}" loading="lazy">`
        : '<div class="product-placeholder">V</div>'}
      <div class="product-info">
        <strong>${name}</strong>
        <small>${brand} · ${category}</small>
        <small class="${active ? "status-active" : "status-inactive"}">${status}</small>
        <small>${productPriceText(product)}</small>
        <div class="product-actions">
          <button type="button" data-action="edit" data-id="${escapeAdminHTML(id)}">Edit</button>
          ${draft
            ? `<button type="button" data-action="publish" data-id="${escapeAdminHTML(id)}">Publish</button>`
            : `<button type="button" data-action="toggle" data-id="${escapeAdminHTML(id)}">${active ? "Deactivate" : "Activate"}</button>`}
          <button type="button" class="delete-product-button"
            data-action="delete" data-id="${escapeAdminHTML(id)}">Delete</button>
        </div>
      </div>
    </article>
  `;
}

function renderAdminProducts() {
  const list = $("productsList");
  const published = adminProducts.filter(p => p.status !== "draft");

  list.innerHTML = published.length
    ? published.map(renderProductRow).join("")
    : '<div class="panel-card">No published products found.</div>';
}

function renderDraftProducts() {
  const list = $("draftProductsList");
  if (!list) return;

  const drafts = adminProducts.filter(p => p.status === "draft");

  list.innerHTML = drafts.length
    ? drafts.map(renderProductRow).join("")
    : '<p class="muted">No draft products found.</p>';
}

function openAdminPage(page) {
  const titles = {
    dashboard: "Overview",
    products: "Products",
    drafts: "Draft Products",
    orders: "Orders",
    delivery: "Delivery",
    stock: "Stock Management",
    customers: "Customers",
    ads: "Ads & Banners",
    payments: "Payments",
    settings: "Store Settings"
  };

  if (!titles[page]) return;

  document.querySelectorAll(".content-page").forEach(section => {
    section.hidden = section.id !== "page-" + page;
  });

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  $("pageTitle").textContent = titles[page];
  if (page === "drafts") renderDraftProducts();
}

function resetProductForm() {
  $("adminProductForm").reset();
  $("adminEditProductId").value = "";
  $("productFormHeading").textContent = "Add New Product";
  $("adminProductPhotos").value = "";
  $("adminProductPhotoFiles").value = "";
  $("adminPhotoUploadPreview").textContent = "";
  $("adminProductMessage").textContent = "";
  $("adminProductActive").checked = true;
  initializePriceRows();
  productSaveMode = "draft";
}

function editAdminProduct(id) {
  const product = adminProducts.find(p =>
    String(p.firestoreId || p.id) === String(id)
  );

  if (!product) {
    alert("Product not found.");
    return;
  }

  openAdminPage("products");
  $("adminEditProductId").value = product.firestoreId || product.id;
  $("productFormHeading").textContent = "Edit Product";

  $("adminProductBrand").value = product.brand || "";
  $("adminProductName").value = product.name || "";
  $("adminProductCategory").value = product.category || "Unisex";
  $("adminProductTags").value = (product.tags || []).join(", ");
  $("adminProductDesc").value = product.desc || "";
  $("adminProductActive").checked = product.active !== false;
  $("adminProductPhotos").value =
    Array.isArray(product.photos) ? product.photos.join("\n") : "";

  $("adminPriceRows").innerHTML = "";
  const variants = product.variants || {};
  const sizes = [...new Set([...STANDARD_SIZES, ...Object.keys(variants)])];

  sizes.forEach(size => addAdminPriceRow(size, variants[size] ?? ""));

  $("adminProductMessage").textContent =
    "Editing: " + (product.name || "Product");

  $("adminProductForm").scrollIntoView({ behavior: "smooth" });
}

async function saveAdminProduct(event, mode) {
  if (event) event.preventDefault();

  productSaveMode = mode;

  const message = $("adminProductMessage");
  const buttons = [
    $("saveDraftButton"),
    $("publishProductButton"),
    $("clearProductFormButton")
  ];

  buttons.forEach(button => button.disabled = true);
  message.textContent = "Saving product...";

  let newlyUploaded = [];

  try {
    const user = requireAdmin();
    const editId = $("adminEditProductId").value;

    const oldProduct = editId
      ? adminProducts.find(p =>
          String(p.firestoreId || p.id) === String(editId)
        )
      : null;

    if (editId && !oldProduct) {
      throw new Error("Product could not be found. Refresh and try again.");
    }

    const brand = $("adminProductBrand").value.trim();
    const name = $("adminProductName").value.trim();
    const category = $("adminProductCategory").value;
    const tags = $("adminProductTags").value
      .split(",").map(s => s.trim()).filter(Boolean);
    const desc = $("adminProductDesc").value.trim();
    const variants = getAdminVariants();

    if (!brand || !name) throw new Error("Brand and product name are required.");
    if (!Object.keys(variants).length) {
      throw new Error("Add at least one size and a valid price.");
    }

    let photos = $("adminProductPhotos").value
      .split("\n").map(s => s.trim()).filter(Boolean);

    if (photos.some(url => !/^https:\/\//i.test(url))) {
      throw new Error("Photo URLs must use HTTPS.");
    }

    const selectedFiles = Array.from(
      $("adminProductPhotoFiles").files || []
    );

    if (selectedFiles.length > 4 ||
        selectedFiles.some(file =>
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size > 5 * 1024 * 1024
        )) {
      throw new Error("Choose up to 4 JPG, PNG or WEBP photos, max 5MB each.");
    }

    if (photos.length + selectedFiles.length > 4) {
      throw new Error("Maximum 4 photos total.");
    }

    if (selectedFiles.length) {
      newlyUploaded = await uploadAdminPhotos(selectedFiles, user);
      photos = photos.concat(newlyUploaded);
    }

    if (mode === "publish" && !photos.length) {
      throw new Error("Add at least one product photo before publishing.");
    }

    const id = oldProduct
      ? (oldProduct.id || Date.now())
      : Date.now();

    const product = {
      id,
      brand,
      name,
      category,
      tags,
      variants,
      photos,
      desc,
      status: mode === "draft" ? "draft" : "published",
      active: mode === "draft" ? false : $("adminProductActive").checked,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    const docId = oldProduct
      ? oldProduct.firestoreId
      : "p-" + id;

    await adminDb.collection("products").doc(docId).set({
      ...product,
      createdAt: oldProduct && oldProduct.createdAt
        ? oldProduct.createdAt
        : firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    const oldPhotos = oldProduct && Array.isArray(oldProduct.photos)
      ? oldProduct.photos
      : [];

    await cleanupAdminPhotos(oldPhotos.filter(url => !photos.includes(url)));

    message.textContent = mode === "draft"
      ? "Draft saved successfully."
      : "Product published successfully.";

    resetProductForm();
    await loadAdminProducts();

  } catch (error) {
    console.error("VELORA product save error:", error);
    message.textContent = "Save failed: " + error.message;

    // Uploaded photos are deliberately retained if Firestore save fails.
    // This avoids deleting a photo that may have been saved elsewhere.
  } finally {
    buttons.forEach(button => button.disabled = false);
  }
}

async function toggleAdminProduct(id) {
  try {
    requireAdmin();

    const product = adminProducts.find(p =>
      String(p.firestoreId || p.id) === String(id)
    );

    if (!product) throw new Error("Product not found.");

    const nextActive = product.active === false;
    await adminDb.collection("products").doc(product.firestoreId).update({
      active: nextActive,
      status: "published",
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    await loadAdminProducts();

  } catch (error) {
    alert("Could not update product: " + error.message);
  }
}

async function publishAdminDraft(id) {
  editAdminProduct(id);
  $("adminProductActive").checked = true;
  $("adminProductMessage").textContent =
    "Review the draft, then select Publish Product.";
  $("publishProductButton").scrollIntoView({ behavior: "smooth" });
}

async function deleteAdminProduct(id) {
  try {
    requireAdmin();

    const product = adminProducts.find(p =>
      String(p.firestoreId || p.id) === String(id)
    );

    if (!product) throw new Error("Product not found.");

    if (!confirm(
      "Permanently delete " + (product.name || "this product") + "?"
    )) return;

    await adminDb.collection("products").doc(product.firestoreId).delete();

    await cleanupAdminPhotos(
      Array.isArray(product.photos) ? product.photos : []
    );

    await loadAdminProducts();
    alert("Product deleted.");

  } catch (error) {
    alert("Could not delete product: " + error.message);
  }
}

// Login
$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("loginButton");
  button.disabled = true;
  button.textContent = "Checking...";
  $("loginMessage").textContent = "";

  try {
    const result = await adminAuth.signInWithEmailAndPassword(
      $("adminEmail").value.trim(),
      $("adminPassword").value
    );

    if (result.user.uid !== VELORA_ADMIN_UID) {
      await adminAuth.signOut();
      throw new Error("This account is not authorized as a VELORA administrator.");
    }

  } catch (error) {
    $("loginMessage").textContent =
      error.code === "auth/invalid-credential"
        ? "Incorrect email or password."
        : error.message || "Login failed.";
  } finally {
    button.disabled = false;
    button.textContent = "Secure Login";
  }
});

$("logoutButton").addEventListener("click", async () => {
  await adminAuth.signOut();
  showLogin();
});

// Navigation
document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => openAdminPage(button.dataset.page));
});

$("refreshDashboard").addEventListener("click", loadAdminProducts);
$("refreshProducts").addEventListener("click", loadAdminProducts);

// Product form
$("adminProductForm").addEventListener("submit", event => {
  saveAdminProduct(event, "draft");
});

$("publishProductButton").addEventListener("click", () => {
  saveAdminProduct(null, "publish");
});

$("clearProductFormButton").addEventListener("click", resetProductForm);
$("newProductButton").addEventListener("click", resetProductForm);
$("adminProductPhotoFiles").addEventListener("change", previewAdminPhotos);

$("addCustomSizeButton").addEventListener("click", () => {
  const input = $("adminCustomSize");
  const size = input.value.trim();

  if (!size) {
    alert("Enter a custom size first.");
    return;
  }

  const exists = [...document.querySelectorAll(".admin-price-input")]
    .some(field => field.dataset.size.toLowerCase() === size.toLowerCase());

  if (exists) {
    alert("This size already exists.");
    return;
  }

  addAdminPriceRow(size);
  input.value = "";
});

// Product actions
document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const id = button.dataset.id;
  const action = button.dataset.action;

  if (action === "edit") editAdminProduct(id);
  if (action === "toggle") toggleAdminProduct(id);
  if (action === "delete") deleteAdminProduct(id);
  if (action === "publish") publishAdminDraft(id);
});

// Auth state
adminAuth.onAuthStateChanged(async user => {
  if (!user) {
    showLogin();
    return;
  }

  if (user.uid !== VELORA_ADMIN_UID) {
    await adminAuth.signOut();
    showLogin("This account does not have administrator access.");
    return;
  }

  showAdmin(user);
});

initializePriceRows();
console.log("VELORA separate admin panel V2 initialized.");
