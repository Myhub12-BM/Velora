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

function addAdminPriceRow(size, price = "", stock = "") {
  const row = document.createElement("div");
  row.className = "admin-price-row";
  row.dataset.size = size;

  row.innerHTML = `
    <label>${escapeAdminHTML(size)}</label>
    <input type="number" min="0" step="0.01"
      class="admin-price-input"
      data-size="${escapeAdminHTML(size)}"
      value="${escapeAdminHTML(price)}"
      placeholder="Price (LKR)">
    <input type="number" min="0" step="1"
      class="admin-stock-input"
      data-size="${escapeAdminHTML(size)}"
      value="${escapeAdminHTML(stock)}"
      placeholder="Stock (units)">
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

function getAdminStockBySize(variants) {
  const stockBySize = {};

  document.querySelectorAll(".admin-stock-input").forEach(input => {
    const size = input.dataset.size;
    const raw = input.value.trim();

    if (!Object.prototype.hasOwnProperty.call(variants, size)) return;
    if (raw === "") return;

    const stock = Number(raw);

    if (!Number.isInteger(stock) || stock < 0) {
      throw new Error("Stock for " + size + " must be a whole number of 0 or more.");
    }

    stockBySize[size] = stock;
  });

  return stockBySize;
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
    renderStockManagement();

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


function getStockState(value) {
  if (value === undefined || value === null || value === "") {
    return "Not Set";
  }

  const stock = Number(value);

  if (!Number.isInteger(stock) || stock < 0) return "Invalid";
  if (stock === 0) return "Out of Stock";
  if (stock <= 5) return "Low Stock";
  return "In Stock";
}

function renderStockManagement() {
  const list = $("stockList");
  if (!list) return;

  let total = 0;
  let inStock = 0;
  let lowStock = 0;
  let outStock = 0;
  let notSet = 0;
  let invalid = 0;

  const rows = [];

  adminProducts.forEach(product => {
    if (product.status === "draft") return;

    const variants = product.variants || {};
    const stockBySize = product.stockBySize || {};

    Object.keys(variants).forEach(size => {
      const stock = stockBySize[size];
      const state = getStockState(stock);

      if (state === "Not Set") notSet++;
      else if (state === "Invalid") invalid++;
      else {
        total += Number(stock);
        if (state === "In Stock") inStock++;
        if (state === "Low Stock") lowStock++;
        if (state === "Out of Stock") outStock++;
      }

      rows.push({ product, size, stock, state });
    });
  });

  $("stockTotalUnits").textContent = total;
  $("stockInCount").textContent = inStock;
  $("stockLowCount").textContent = lowStock;
  $("stockOutCount").textContent = outStock;

  $("stockMessage").textContent =
    rows.length + " size variant(s) · " +
    notSet + " not set · " + invalid + " invalid.";

  list.innerHTML = rows.length ? rows.map(row => {
    const id = escapeAdminHTML(row.product.firestoreId);
    const size = escapeAdminHTML(row.size);
    const name = escapeAdminHTML(row.product.name || "Unnamed Product");
    const value = row.stock === undefined || row.stock === null
      ? "" : escapeAdminHTML(row.stock);

    return `
      <div class="stock-row">
        <div class="stock-product-info">
          <strong>${name}</strong>
          <small>${size} · ${row.state}</small>
        </div>
        <input type="number" min="0" step="1"
          class="stock-edit-input"
          value="${value}"
          placeholder="Units">
        <button type="button"
          class="stock-update-button"
          data-stock-update="true"
          data-product-id="${id}"
          data-size="${size}">Update</button>
      </div>
    `;
  }).join("") : '<p class="muted">No product variants found.</p>';
}

async function updateProductStock(productId, size, value) {
  requireAdmin();

  const raw = String(value).trim();
  const stock = Number(raw);

  if (raw === "" || !Number.isInteger(stock) || stock < 0) {
    throw new Error("Enter a whole number of 0 or more.");
  }

  const product = adminProducts.find(p =>
    String(p.firestoreId) === String(productId)
  );

  if (!product ||
      !Object.prototype.hasOwnProperty.call(product.variants || {}, size)) {
    throw new Error("Product size not found. Refresh and try again.");
  }

  const ref = adminDb.collection("products").doc(productId);

  await adminDb.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);

    if (!snapshot.exists) {
      throw new Error("Product no longer exists.");
    }

    const latest = snapshot.data() || {};
    const latestVariants = latest.variants || {};

    if (!Object.prototype.hasOwnProperty.call(latestVariants, size)) {
      throw new Error("This product size has changed. Refresh the page.");
    }

    const latestStock = { ...(latest.stockBySize || {}) };
    latestStock[size] = stock;

    transaction.update(ref, {
      stockBySize: latestStock,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  });

  product.stockBySize = {
    ...(product.stockBySize || {}),
    [size]: stock
  };

  renderStockManagement();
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
  if (page === "stock") renderStockManagement();
  if (page === "orders") loadAdminOrders();
  if (page === "delivery") loadAdminDelivery();
}


// VELORA ORDERS MANAGEMENT V1

let adminOrders = [];
let selectedAdminOrderId = "";

const ADMIN_ORDER_STATUSES = [
  "Pending", "Confirmed", "Processing",
  "Shipped", "Delivered", "Cancelled"
];

const ADMIN_PAYMENT_STATUSES = [
  "Pending", "Paid", "Failed", "Refunded"
];

function formatAdminOrderDate(value) {
  if (!value) return "Date unavailable";

  const date = typeof value.toDate === "function"
    ? value.toDate()
    : new Date(value);

  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return date.toLocaleString();
}

function getAdminOrderId(order) {
  return String(order.orderId || order.id || "");
}

function renderAdminOrders() {
  const list = $("ordersList");
  if (!list) return;

  const search = ($("ordersSearch")?.value || "").trim().toLowerCase();
  const filter = $("ordersStatusFilter")?.value || "All";

  $("ordersTotalCount").textContent = adminOrders.length;
  $("ordersPendingCount").textContent =
    adminOrders.filter(o => o.orderStatus === "Pending").length;
  $("ordersProcessingCount").textContent =
    adminOrders.filter(o => o.orderStatus === "Processing").length;
  $("ordersDeliveredCount").textContent =
    adminOrders.filter(o => o.orderStatus === "Delivered").length;

  const filtered = adminOrders.filter(order => {
    const id = getAdminOrderId(order).toLowerCase();
    const name = String(order.customerName || "").toLowerCase();
    const phone = String(order.phone || "").toLowerCase();

    const matchesSearch =
      !search || id.includes(search) ||
      name.includes(search) || phone.includes(search);

    const matchesStatus =
      filter === "All" || order.orderStatus === filter;

    return matchesSearch && matchesStatus;
  });

  $("ordersMessage").textContent =
    filtered.length + " order(s) found.";

  list.innerHTML = filtered.length
    ? filtered.map(order => {
        const id = getAdminOrderId(order);
        const safeId = escapeAdminHTML(id);

        return `
          <article class="order-card">
            <div class="order-card-top">
              <strong>Order #${safeId}</strong>
              <span class="order-status-label">
                ${escapeAdminHTML(order.orderStatus || "Unknown")}
              </span>
            </div>

            <div class="order-meta">
              Customer: ${escapeAdminHTML(order.customerName || "Unknown")}<br>
              Phone: ${escapeAdminHTML(order.phone || "-")}<br>
              City: ${escapeAdminHTML(order.city || "-")}<br>
              Date: ${escapeAdminHTML(formatAdminOrderDate(order.createdAt))}
            </div>

            <div class="order-card-bottom">
              <strong>Rs ${Number(order.total || 0).toLocaleString()}</strong>
              <button type="button"
                data-order-view="${safeId}">
                View Details
              </button>
            </div>
          </article>
        `;
      }).join("")
    : '<div class="orders-empty">No matching orders found.</div>';
}

async function loadAdminOrders() {
  requireAdmin();

  const message = $("ordersMessage");
  const list = $("ordersList");

  if (message) message.textContent = "Loading orders...";
  if (list) list.innerHTML = "";

  try {
    const snapshot = await adminDb
      .collection("orders")
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();

    adminOrders = snapshot.docs.map(doc => ({
      ...doc.data(),
      id: doc.id
    }));

    renderAdminOrders();

    if (!adminOrders.length) {
      message.textContent = "No orders have been placed yet.";
    }
  } catch (error) {
    console.error("VELORA orders load failed:", error);
    message.textContent =
      "Could not load orders: " + (error.message || "Unknown error");
  }
}

function showAdminOrderDetails(orderId) {
  const order = adminOrders.find(
    item => getAdminOrderId(item) === orderId
  );

  if (!order) {
    alert("Order not found. Please refresh orders.");
    return;
  }

  selectedAdminOrderId = orderId;

  const panel = $("orderDetailsPanel");
  const content = $("orderDetailsContent");

  const items = Array.isArray(order.items) ? order.items : [];

  const itemHTML = items.length
    ? items.map(item => `
        <div class="order-item-line">
          <span>
            ${escapeAdminHTML(item.name || "Product")}
            (${escapeAdminHTML(item.size || "-")})
            × ${Number(item.qty || 0)}
          </span>
          <strong>Rs ${(
            Number(item.price || 0) * Number(item.qty || 0)
          ).toLocaleString()}</strong>
        </div>
      `).join("")
    : '<p class="muted">No item details available.</p>';

  const orderOptions = ADMIN_ORDER_STATUSES.map(status => `
    <option value="${status}" ${order.orderStatus === status ? "selected" : ""}>
      ${status}
    </option>
  `).join("");

  const paymentOptions = ADMIN_PAYMENT_STATUSES.map(status => `
    <option value="${status}" ${order.paymentStatus === status ? "selected" : ""}>
      ${status}
    </option>
  `).join("");

  content.innerHTML = `
    <div class="order-card-top">
      <h2>Order Details</h2>
      <button type="button" id="closeOrderDetailsButton">Close</button>
    </div>

    <p class="order-meta">
      Order ID: ${escapeAdminHTML(orderId)}<br>
      Date: ${escapeAdminHTML(formatAdminOrderDate(order.createdAt))}
    </p>

    <div class="order-detail-grid">
      <div class="order-detail-field">
        <small>Customer</small>
        <strong>${escapeAdminHTML(order.customerName || "-")}</strong>
      </div>
      <div class="order-detail-field">
        <small>Phone</small>
        <strong>${escapeAdminHTML(order.phone || "-")}</strong>
      </div>
      <div class="order-detail-field">
        <small>City</small>
        <strong>${escapeAdminHTML(order.city || "-")}</strong>
      </div>
      <div class="order-detail-field">
        <small>Address</small>
        <strong>${escapeAdminHTML(order.address || "-")}</strong>
      </div>
      <div class="order-detail-field">
        <small>Payment Method</small>
        <strong>${escapeAdminHTML(order.paymentMethod || "-")}</strong>
      </div>
      <div class="order-detail-field">
        <small>Customer UID</small>
        <strong>${escapeAdminHTML(order.customerUid || "-")}</strong>
      </div>
    </div>

    <h3>Ordered Items</h3>
    <div class="order-items-list">${itemHTML}</div>

    <div class="order-detail-grid">
      <div class="order-detail-field">
        <small>Subtotal</small>
        <strong>Rs ${Number(order.subtotal || 0).toLocaleString()}</strong>
      </div>
      <div class="order-detail-field">
        <small>Delivery Fee</small>
        <strong>Rs ${Number(order.deliveryFee || 0).toLocaleString()}</strong>
      </div>
      <div class="order-detail-field">
        <small>Grand Total</small>
        <strong>Rs ${Number(order.total || 0).toLocaleString()}</strong>
      </div>
    </div>

    <h3>Order Status</h3>
    <div class="order-update-row">
      <select id="adminOrderStatusSelect">${orderOptions}</select>
      <button type="button" id="saveAdminOrderStatus">
        Save Order Status
      </button>
    </div>

    <h3 style="margin-top:20px">Payment Status</h3>
    <p class="order-meta">
      Payment method is the customer's original selection.
      Only verification status can be changed here.
      For COD, mark Paid after collecting the money.
    </p>
    <div class="order-update-row">
      <select id="adminPaymentStatusSelect">${paymentOptions}</select>
      <button type="button" id="saveAdminPaymentStatus">
        Save Payment Status
      </button>
    </div>
  `;

  panel.hidden = false;
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function updateAdminOrderField(field, value, allowedValues) {
  requireAdmin();

  if (!selectedAdminOrderId) {
    alert("Please select an order first.");
    return;
  }

  if (!allowedValues.includes(value)) {
    alert("Invalid status selected.");
    return;
  }

  if (!["orderStatus", "paymentStatus"].includes(field)) {
    alert("Invalid order field.");
    return;
  }

  const order = adminOrders.find(
    item => getAdminOrderId(item) === selectedAdminOrderId
  );

  if (!order) {
    alert("Order not found. Refresh and try again.");
    return;
  }

  try {
    const orderRef = adminDb.collection("orders").doc(order.id);
    const notificationRef = adminDb.collection("notifications").doc();

    const result = await adminDb.runTransaction(async transaction => {
      const orderSnapshot = await transaction.get(orderRef);

      if (!orderSnapshot.exists) {
        throw new Error("Order no longer exists. Refresh orders and try again.");
      }

      const currentOrder = orderSnapshot.data() || {};
      const previousValue = currentOrder[field];

      if (previousValue === value) {
        return { changed: false };
      }

      const updateData = {
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };

      updateData[field] = value;

      if (field === "orderStatus") {
        if (
          typeof currentOrder.customerUid !== "string" ||
          !currentOrder.customerUid.trim()
        ) {
          throw new Error("This order has no valid customer UID. No changes were saved.");
        }

        const orderId = String(currentOrder.orderId || order.id);
        const message = "Your order status has been updated to " + value + ".";

        transaction.update(orderRef, updateData);

        transaction.set(notificationRef, {
          customerUid: currentOrder.customerUid,
          orderId: orderId,
          orderStatus: value,
          message: message,
          read: false,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      } else {
        transaction.update(orderRef, updateData);
      }

      return { changed: true };
    });

    if (!result.changed) {
      alert("No change: this order already has that status.");
      return;
    }

    order[field] = value;

    renderAdminOrders();
    showAdminOrderDetails(selectedAdminOrderId);

    alert(
      field === "orderStatus"
        ? "Order status and customer notification saved successfully."
        : "Payment status updated successfully."
    );
  } catch (error) {
    console.error("VELORA order update failed:", error);
    alert("Could not update order: " + (error.message || "Unknown error"));
  }
}

// Orders page navigation and controls
document.addEventListener("click", event => {
  const viewButton = event.target.closest("[data-order-view]");

  if (viewButton) {
    showAdminOrderDetails(viewButton.dataset.orderView);
    return;
  }

  if (event.target.closest("#refreshOrdersButton")) {
    loadAdminOrders();
    return;
  }

  if (event.target.closest("#closeOrderDetailsButton")) {
    $("orderDetailsPanel").hidden = true;
    selectedAdminOrderId = "";
    return;
  }

  if (event.target.closest("#saveAdminOrderStatus")) {
    updateAdminOrderField(
      "orderStatus",
      $("adminOrderStatusSelect").value,
      ADMIN_ORDER_STATUSES
    );
    return;
  }

  if (event.target.closest("#saveAdminPaymentStatus")) {
    updateAdminOrderField(
      "paymentStatus",
      $("adminPaymentStatusSelect").value,
      ADMIN_PAYMENT_STATUSES
    );
  }
});

$("ordersSearch").addEventListener("input", renderAdminOrders);
$("ordersStatusFilter").addEventListener("change", renderAdminOrders);



// VELORA DELIVERY MANAGEMENT V1

let adminDeliveryOrders = [];

const ADMIN_DELIVERY_STATUSES = [
  "Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"
];

function renderAdminDelivery() {
  const list = $("deliveryOrdersList");
  if (!list) return;

  const search = ($("deliverySearch")?.value || "").trim().toLowerCase();
  const filter = $("deliveryStatusFilter")?.value || "All";

  $("deliveryPendingCount").textContent =
    adminDeliveryOrders.filter(o => ["Confirmed", "Processing"].includes(o.orderStatus)).length;
  $("deliveryShippedCount").textContent =
    adminDeliveryOrders.filter(o => o.orderStatus === "Shipped").length;
  $("deliveryDeliveredCount").textContent =
    adminDeliveryOrders.filter(o => o.orderStatus === "Delivered").length;

  const filtered = adminDeliveryOrders.filter(order => {
    const values = [
      getAdminOrderId(order), order.customerName, order.phone,
      order.city, order.address, order.trackingNumber, order.courierName
    ].join(" ").toLowerCase();

    return (!search || values.includes(search)) &&
      (filter === "All" || order.orderStatus === filter);
  });

  $("deliveryMessage").textContent = filtered.length + " delivery order(s) found.";

  list.innerHTML = filtered.length ? filtered.map(order => {
    const docId = escapeAdminHTML(order.id);
    const displayId = escapeAdminHTML(getAdminOrderId(order));

    const options = ADMIN_DELIVERY_STATUSES.map(status =>
      '<option value="' + status + '"' +
      (order.orderStatus === status ? " selected" : "") +
      '>' + status + '</option>'
    ).join("");

    return '<article class="order-card delivery-card" data-delivery-id="' + docId + '">' +
      '<div class="order-card-top"><strong>Order #' + displayId + '</strong>' +
      '<span class="order-status-label">' + escapeAdminHTML(order.orderStatus || "Unknown") + '</span></div>' +
      '<div class="order-meta">' +
      'Customer: ' + escapeAdminHTML(order.customerName || "-") + '<br>' +
      'Phone: ' + escapeAdminHTML(order.phone || "-") + '<br>' +
      'Address: ' + escapeAdminHTML(order.address || "-") + '<br>' +
      'City: ' + escapeAdminHTML(order.city || "-") + '<br>' +
      'Total: Rs ' + Number(order.total || 0).toLocaleString() +
      '</div>' +
      '<div class="delivery-edit-fields">' +
      '<label>Courier name<input class="delivery-courier" maxlength="100" value="' +
      escapeAdminHTML(order.courierName || "") + '" placeholder="Courier company / rider"></label>' +
      '<label>Tracking number<input class="delivery-tracking" maxlength="100" value="' +
      escapeAdminHTML(order.trackingNumber || "") + '" placeholder="Tracking number"></label>' +
      '<label>Delivery notes<textarea class="delivery-notes" maxlength="500" rows="2" placeholder="Delivery notes">' +
      escapeAdminHTML(order.deliveryNotes || "") + '</textarea></label>' +
      '<label>Order / delivery status<select class="delivery-status">' + options + '</select></label>' +
      '<button type="button" data-delivery-save>Save Delivery Details</button>' +
      '</div></article>';
  }).join("") : '<div class="orders-empty">No matching delivery orders found.</div>';
}

async function loadAdminDelivery() {
  requireAdmin();

  const message = $("deliveryMessage");
  const list = $("deliveryOrdersList");

  if (message) message.textContent = "Loading delivery orders...";
  if (list) list.innerHTML = "";

  try {
    const snapshot = await adminDb.collection("orders")
      .orderBy("createdAt", "desc").limit(200).get();

    adminDeliveryOrders = snapshot.docs.map(doc => ({
      ...doc.data(),
      id: doc.id
    })).filter(order => order.orderStatus !== "Pending");

    renderAdminDelivery();

    if (!adminDeliveryOrders.length) {
      message.textContent = "No confirmed delivery orders yet.";
    }
  } catch (error) {
    console.error("VELORA delivery load failed:", error);
    if (message) message.textContent =
      "Could not load delivery orders: " + (error.message || "Unknown error");
  }
}

async function saveAdminDelivery(card) {
  requireAdmin();

  const docId = card?.dataset.deliveryId;
  const order = adminDeliveryOrders.find(item => item.id === docId);

  if (!order) {
    alert("Order not found. Please refresh the Delivery page.");
    return;
  }

  const courierName = card.querySelector(".delivery-courier").value.trim();
  const trackingNumber = card.querySelector(".delivery-tracking").value.trim();
  const deliveryNotes = card.querySelector(".delivery-notes").value.trim();
  const orderStatus = card.querySelector(".delivery-status").value;

  if (courierName.length > 100 || trackingNumber.length > 100 ||
      deliveryNotes.length > 500) {
    alert("Please check the field lengths.");
    return;
  }

  if (!ADMIN_DELIVERY_STATUSES.includes(orderStatus)) {
    alert("Invalid delivery status.");
    return;
  }

  const button = card.querySelector("[data-delivery-save]");
  button.disabled = true;
  button.textContent = "Saving...";

  try {
    await adminDb.collection("orders").doc(docId).update({
      courierName,
      trackingNumber,
      deliveryNotes,
      orderStatus,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    Object.assign(order, {
      courierName, trackingNumber, deliveryNotes, orderStatus
    });

    renderAdminDelivery();
    alert("Delivery details saved successfully.");
  } catch (error) {
    console.error("VELORA delivery update failed:", error);
    alert("Could not save delivery details: " + (error.message || "Unknown error"));
    button.disabled = false;
    button.textContent = "Save Delivery Details";
  }
}

document.addEventListener("click", event => {
  const saveButton = event.target.closest("[data-delivery-save]");

  if (saveButton) {
    saveAdminDelivery(saveButton.closest("[data-delivery-id]"));
    return;
  }

  if (event.target.closest("#refreshDeliveryButton")) {
    loadAdminDelivery();
  }
});

$("deliverySearch")?.addEventListener("input", renderAdminDelivery);
$("deliveryStatusFilter")?.addEventListener("change", renderAdminDelivery);

// END VELORA DELIVERY MANAGEMENT V1

// END VELORA ORDERS MANAGEMENT V1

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

  sizes.forEach(size => addAdminPriceRow(
    size,
    variants[size] ?? "",
    (product.stockBySize || {})[size] ?? ""
  ));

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
    const stockBySize = getAdminStockBySize(variants);

    for (const size of Object.keys(variants)) {
      if (!Object.prototype.hasOwnProperty.call(stockBySize, size)) {
        throw new Error("Enter stock quantity for " + size + ". Use 0 if unavailable.");
      }
    }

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
      stockBySize,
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

// VELORA STOCK UPDATE EVENTS
document.addEventListener("click", async event => {
  const button = event.target.closest("[data-stock-update]");
  if (!button) return;

  const row = button.closest(".stock-row");
  const input = row ? row.querySelector(".stock-edit-input") : null;

  if (!input) return;

  button.disabled = true;

  try {
    await updateProductStock(
      button.dataset.productId,
      button.dataset.size,
      input.value
    );

    $("stockMessage").textContent = "Stock updated successfully.";
  } catch (error) {
    console.error("Stock update error:", error);
    alert("Stock update failed: " + error.message);
  } finally {
    button.disabled = false;
  }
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
