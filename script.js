import { secp256k1 } from "https://esm.sh/ethereum-cryptography/secp256k1";
import { keccak256 } from "https://esm.sh/ethereum-cryptography/keccak.js";
import { utf8ToBytes, bytesToHex, hexToBytes } from "https://esm.sh/ethereum-cryptography/utils.js";

const HOST = "http://104.236.222.102";
const ENDPOINTS = {
  continuebee: `${HOST}:2999`,
  bdo: `${HOST}:3003`
};
const SANORA = `${HOST}:7243`;
const PROF = `${HOST}:3012`;
const ADDIE = `${HOST}:3005`;

const state = {
  keys: null,
  uuid: "",
  hash: "",
  emojicode: "",
  bdo: null,
  profile: {},
  store: {},
  sanoraUuid: "",
  addieUuid: "",
  editingProduct: null,
  products: [],
  globalProducts: [],
  profProfile: null,
  filters: {
    storeId: "",
    query: "",
    visibility: "all"
  }
};

const SEED_PRODUCTS = [
  {
    title: "BizBuz Digital Card",
    description: "Privacy-first digital business card with QR and vCard export.",
    price: "0",
    photoUrl: "https://dummyimage.com/600x400/111827/ffffff&text=BizBuz",
    isPublic: true
  },
  {
    title: "LinkityLink",
    description: "Link-in-bio style hub powered by allyabase.",
    price: "0",
    photoUrl: "https://dummyimage.com/600x400/0f172a/ffffff&text=LinkityLink",
    isPublic: true
  },
  {
    title: "nineandfour",
    description: "Dev tools suite (Ledecky boards and more) for teams.",
    price: "0",
    photoUrl: "https://dummyimage.com/600x400/1f2937/ffffff&text=nineandfour",
    isPublic: true
  }
];

const sessionless = {
  // Match server-side sessionless-node (ECDSA secp256k1 + keccak256 over UTF-8 message)
  async generateKeys() {
    const priv = secp256k1.utils.randomPrivateKey();
    const pub = secp256k1.getPublicKey(priv); // uncompressed
    return { privateKey: bytesToHex(priv), pubKey: bytesToHex(pub) };
  },
  async sign(message, privateKey) {
    const privBytes = typeof privateKey === "string" ? hexToBytes(privateKey) : privateKey;
    const messageHash = keccak256(utf8ToBytes(message));
    const sig = secp256k1.sign(messageHash, privBytes);
    return sig.toCompactHex(); // 64-byte r||s hex
  }
};

const log = (msg) => {
  const el = document.getElementById("log");
  const t = new Date().toLocaleTimeString();
  if (el) {
    el.textContent = `[${t}] ${msg}\n` + el.textContent;
  }
  console.log(msg);
};

const copyToClipboard = async (text) => {
  if (!text) throw new Error("Nothing to copy");
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Fallback for insecure contexts
  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
};

const randHash = () => `hash-${Math.random().toString(16).slice(2, 8)}`;

const setInput = (id, value) => {
  const el = document.getElementById(id);
  if (el) el.value = value ?? "";
};

const getInputValue = (id) => {
  const el = document.getElementById(id);
  return el ? el.value.trim() : "";
};

const setText = (id, value) => {
  const el = document.getElementById(id);
  if (el) el.textContent = value ?? "";
};

const saveState = () => {
  try {
    localStorage.setItem(
      "allya-session",
      JSON.stringify({
        keys: state.keys,
        uuid: state.uuid,
        sanoraUuid: state.sanoraUuid,
        addieUuid: state.addieUuid,
        hash: state.hash,
        emojicode: state.emojicode,
        profile: state.profile,
        store: state.store
      })
    );
  } catch (err) {
    console.warn("Persist failed", err);
  }
};

const restoreState = () => {
  try {
    const data = localStorage.getItem("allya-session");
    if (!data) return;
    const parsed = JSON.parse(data);
    state.keys = parsed.keys || null;
    state.uuid = parsed.uuid || "";
    state.sanoraUuid = parsed.sanoraUuid || "";
    state.addieUuid = parsed.addieUuid || "";
    state.hash = parsed.hash || "";
    state.emojicode = parsed.emojicode || "";
    state.profile = parsed.profile || {};
    state.store = parsed.store || {};

    if (state.keys) {
      setInput("pubkey-display", state.keys.pubKey);
      setInput("privkey-display", state.keys.privateKey);
      setInput("login-pub", state.keys.pubKey);
      setInput("login-priv", state.keys.privateKey);
    }
    if (state.uuid) setInput("login-uuid", state.uuid);
    if (state.hash) {
      setInput("hash-input", state.hash);
      setInput("login-hash", state.hash);
    }
    if (state.profile) {
      setProfileForm(state.profile);
    }
    if (state.store) {
      setStoreForm(state.store);
    }
  } catch (err) {
    console.warn("Restore failed", err);
  }
};

const updateSessionView = () => {
  const uuidEl = document.getElementById("session-uuid");
  const emojiEl = document.getElementById("session-emoji");
  const hashEl = document.getElementById("session-hash");
  const addieEl = document.getElementById("addie-uuid");
  if (uuidEl) uuidEl.textContent = state.uuid || "-";
  if (emojiEl) emojiEl.textContent = state.emojicode || "-";
  if (hashEl) hashEl.textContent = state.hash || "-";
  if (addieEl) addieEl.textContent = state.addieUuid || "-";

  const mintBtn = document.getElementById("btn-mint");
  if (mintBtn) mintBtn.disabled = !state.keys;
};

const ensureKeys = () => {
  if (!state.keys || !state.keys.privateKey || !state.keys.pubKey) {
    throw new Error("No keys loaded. Generate or paste keys first.");
  }
};

// ---------------------------
// BDO sync queue (retry)
// ---------------------------
const bdoQueue = [];
let bdoQueueActive = false;

const enqueueBdoUpdate = (fn) => {
  bdoQueue.push(fn);
  processBdoQueue();
};

const processBdoQueue = async () => {
  if (bdoQueueActive || bdoQueue.length === 0) return;
  bdoQueueActive = true;
  const job = bdoQueue[0];
  try {
    await job();
    bdoQueue.shift();
  } catch (err) {
    log(`BDO sync retrying: ${err.message}`);
    // simple backoff
    await new Promise((r) => setTimeout(r, 1000));
  }
  bdoQueueActive = false;
  processBdoQueue();
};

const setProfileForm = (profile = {}) => {
  setInput("profile-name", profile.displayName || "");
  setInput("profile-email", profile.email || "");
  const bioEl = document.getElementById("profile-bio");
  if (bioEl) bioEl.value = profile.bio || "";
};

const getProfileForm = () => ({
  displayName: getInputValue("profile-name"),
  email: getInputValue("profile-email"),
  bio: document.getElementById("profile-bio")?.value.trim() || ""
});

const extractProfile = (bdoData) => (bdoData && typeof bdoData === "object" ? bdoData.profile || {} : {});

const extractStore = (bdoData) => (bdoData && typeof bdoData === "object" ? bdoData.store || {} : {});

const clearProductForm = () => {
  setInput("product-title", "");
  setInput("product-price", "");
  setInput("product-photo", "");
  const descEl = document.getElementById("product-description");
  if (descEl) descEl.value = "";
};

const populateProductForm = (product = {}) => {
  setInput("product-title", product.title || "");
  setInput("product-price", product.price || "");
  setInput("product-photo", product.photoUrl || "");
  const descEl = document.getElementById("product-description");
  if (descEl) descEl.value = product.description || "";
  const visEl = document.getElementById("product-public");
  if (visEl) visEl.value = product.visibility || (product.isPublic ? "global" : "store") || "global";
};

const updateProductEditStatus = () => {
  if (state.editingProduct) {
    const { title, storeId } = state.editingProduct;
    setText("product-editing-status", `Editing "${title || "(untitled)"}"${storeId ? ` · storeId ${storeId}` : ""}`);
    const saveBtn = document.getElementById("btn-save-product");
    if (saveBtn) saveBtn.textContent = "Update product";
  } else {
    setText("product-editing-status", "");
    const saveBtn = document.getElementById("btn-save-product");
    if (saveBtn) saveBtn.textContent = "Save product";
  }
};

const startEditingProduct = (product) => {
  state.editingProduct = {
    title: product.title,
    description: product.description,
    price: product.price,
    photoUrl: product.photoUrl,
    visibility: product.visibility || (product.isPublic ? "global" : "store"),
    storeId: product.storeId
  };
  populateProductForm(state.editingProduct);
  updateProductEditStatus();
  const card = document.getElementById("products-card");
  if (card) {
    card.classList.add("editing");
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  log(`Editing product "${product.title || ""}"`);
};

const clearProductEditState = () => {
  state.editingProduct = null;
  clearProductForm();
  updateProductEditStatus();
  const card = document.getElementById("products-card");
  if (card) card.classList.remove("editing");
};

const deriveStoreId = () => {
  return state.store?.referralCode || state.sanoraUuid || state.uuid || state.emojicode || "";
};

const buildStoreLink = (storeId = deriveStoreId()) => {
  if (!storeId) return "";
  const origin = (window?.location?.origin || HOST || "").replace(/\/$/, "");
  return `${origin}/store.html?storeId=${encodeURIComponent(storeId)}`;
};

const resolveStoreLink = (store = {}) => {
  const code = store?.referralCode || deriveStoreId();
  const hasLink = !!store?.referralCode || (state.products?.length || 0) > 0;
  if (store.referralLink && store.referralLink.startsWith("http")) return store.referralLink;
  return hasLink && code ? buildStoreLink(code) : "";
};

const setStoreForm = (store = {}) => {
  setInput("store-name", store.name || "");
  const pubEl = document.getElementById("store-public");
  if (pubEl) pubEl.value = (store.isPublic ?? true).toString();
  const refEl = document.getElementById("store-referral");
  const link = resolveStoreLink(store);
  if (refEl) refEl.textContent = link || "-";
  const codeEl = document.getElementById("store-code");
  if (codeEl) codeEl.textContent = store.referralCode || deriveStoreId() || "-";
  const visitBtn = document.getElementById("btn-visit-store");
  if (visitBtn) {
    visitBtn.disabled = !link;
    visitBtn.dataset.href = link || "";
  }
};

const setProfPreview = (profile = null, message = "") => {
  const list = document.getElementById("prof-preview");
  if (!list) return;
  list.innerHTML = "";
  if (message) {
    const li = document.createElement("li");
    li.textContent = message;
    list.appendChild(li);
    return;
  }
  if (!profile) {
    const li = document.createElement("li");
    li.textContent = "No profile loaded";
    list.appendChild(li);
    return;
  }
  const fields = [
    ["Name", profile.name],
    ["Title", profile.title],
    ["Company", profile.company],
    ["Email", profile.email],
    ["Phone", profile.phone],
    ["Website", profile.website],
    ["Bio", profile.bio]
  ];
  fields.forEach(([label, value]) => {
    if (!value) return;
    const li = document.createElement("li");
    const left = document.createElement("div");
    left.innerHTML = `<span class="title">${label}</span>`;
    const right = document.createElement("div");
    right.className = "meta";
    right.textContent = value;
    li.appendChild(left);
    li.appendChild(right);
    list.appendChild(li);
  });
};

const fetchJSON = async (url, options) => {
  const res = await fetch(url, options);
  const text = await res.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch (e) { body = { raw: text }; }
  if (!res.ok) {
    const msg = body?.error || body?.message || res.statusText;
    log(`HTTP ${res.status} on ${url} → ${text}`);
    throw new Error(`${res.status}: ${msg}`);
  }
  log(`HTTP ${res.status} on ${url} → ${text || "{}"}`);
  return body;
};

const continuebeeCreate = async (hash) => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + state.keys.pubKey + hash;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  const payload = { timestamp, pubKey: state.keys.pubKey, hash, signature };
  log("POST continuebee /user/create");
  return await fetchJSON(`${ENDPOINTS.continuebee}/user/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
};

const continuebeeVerify = async (uuid, hash) => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + uuid + hash;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  log(`GET continuebee /user/${uuid}`);
  return await fetchJSON(
    `${ENDPOINTS.continuebee}/user/${uuid}?timestamp=${timestamp}&hash=${encodeURIComponent(hash)}&signature=${signature}`
  );
};

const bdoCreate = async (hash) => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + state.keys.pubKey + hash;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  const payload = {
    timestamp,
    pubKey: state.keys.pubKey,
    hash,
    bdo: {},
    public: true,
    signature
  };
  log("PUT bdo /user/create");
  return await fetchJSON(`${ENDPOINTS.bdo}/user/create`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
};

const bdoFetchEmojicode = async (pubKey) => {
  log(`GET bdo /pubkey/${pubKey}/emojicode`);
  return await fetchJSON(`${ENDPOINTS.bdo}/pubkey/${pubKey}/emojicode`);
};

const bdoFetch = async (uuid, hash) => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + uuid + hash;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  log(`GET bdo /user/${uuid}/bdo`);
  return await fetchJSON(
    `${ENDPOINTS.bdo}/user/${uuid}/bdo?timestamp=${timestamp}&hash=${encodeURIComponent(hash)}&signature=${signature}`
  );
};

const bdoUpdate = async (uuid, hash, bdoData) => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + uuid + hash;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  const payload = {
    timestamp,
    hash,
    bdo: bdoData,
    pub: true,
    public: true,
    pubKey: state.keys.pubKey,
    signature
  };
  log(`PUT bdo /user/${uuid}/bdo`);
  return await fetchJSON(`${ENDPOINTS.bdo}/user/${uuid}/bdo`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
};

const bdoDelete = async (uuid, hash) => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + uuid + hash;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  const payload = { timestamp, uuid, hash, signature };
  log("DELETE bdo /user/delete");
  return await fetchJSON(`${ENDPOINTS.bdo}/user/delete`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
};

// Sanora client
const sanoraCreateUser = async () => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + state.keys.pubKey;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  log("PUT sanora /user/create");
  const user = await fetchJSON(`${SANORA}/user/create`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ timestamp, pubKey: state.keys.pubKey, signature })
  });
  state.sanoraUuid = user.uuid || user.userUUID || state.sanoraUuid;
  saveState();
  return user;
};

// Addie client
const addieCreateUser = async () => {
  ensureKeys();
  const timestamp = Date.now().toString();
  const message = timestamp + state.keys.pubKey;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  log("PUT addie /user/create");
  const user = await fetchJSON(`${ADDIE}/user/create`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ timestamp, pubKey: state.keys.pubKey, signature })
  });
  state.addieUuid = user.uuid || user.userUUID || state.addieUuid;
  const badge = document.getElementById("addie-uuid");
  if (badge) badge.textContent = state.addieUuid || "-";
  saveState();
  return user;
};

const addieAttachStripe = async (name, email) => {
  ensureKeys();
  if (!state.addieUuid) throw new Error("No Addie user yet");
  const timestamp = Date.now().toString();
  const message = timestamp + state.addieUuid + name + email;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  const country = (getInputValue("addie-country") || "US").toUpperCase();
  log("PUT addie /user/:uuid/processor/stripe");
  return await fetchJSON(`${ADDIE}/user/${state.addieUuid}/processor/stripe`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      timestamp,
      name,
      email,
      country,
      signature
    })
  });
};

const fetchProfProfile = async (identifier) => {
  try {
    const url = `${PROF}/profile/${encodeURIComponent(identifier)}`;
    log(`GET prof ${url}`);
    const res = await fetch(url);
    const text = await res.text();
    let body = {};
    try { body = text ? JSON.parse(text) : {}; } catch (e) { body = { raw: text }; }
    if (!res.ok) throw new Error(body?.error || res.statusText);
    return body.profile || body;
  } catch (err) {
    throw err;
  }
};

const sanoraUpsertProduct = async ({ title, description, price, photoUrl, visibility }) => {
  ensureKeys();
  const sanoraUuid = state.sanoraUuid || state.uuid;
  if (!sanoraUuid) throw new Error("Need UUID for Sanora");
  const timestamp = Date.now().toString();
  const message = timestamp + sanoraUuid + title + description + price;
  const signature = await sessionless.sign(message, state.keys.privateKey);
  const isPublic = visibility === "global";
  const storeId = state.editingProduct?.storeId || deriveStoreId();
  const payload = {
    title,
    description,
    price,
    timestamp,
    signature,
    photoUrl,
    isPublic,
    visibility: visibility || (isPublic ? "global" : "store"),
    storeId
  };
  log(`PUT sanora product ${title}`);
  return await fetchJSON(`${SANORA}/user/${sanoraUuid}/product/${encodeURIComponent(title)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
};

const sanoraListMyProducts = async () => {
  ensureKeys();
  const sanoraUuid = state.sanoraUuid || state.uuid;
  if (!sanoraUuid) throw new Error("Need UUID for Sanora");
  log("GET sanora /products/:uuid");
  return await fetchJSON(`${SANORA}/products/${sanoraUuid}`);
};

const sanoraListGlobal = async () => {
  log("GET sanora /products/base");
  return await fetchJSON(`${SANORA}/products/base`);
};

const handleProfileLoad = async () => {
  try {
    if (!state.uuid || !state.hash) throw new Error("Need UUID and hash");
    const resp = await bdoFetch(state.uuid, state.hash);
    state.bdo = resp.bdo || {};
    state.profile = extractProfile(state.bdo);
    setProfileForm(state.profile);
    saveState();
    log("Loaded profile from BDO");
  } catch (err) {
    log(`Load profile failed: ${err.message}`);
  }
};

const handleProfileSave = async () => {
  try {
    if (!state.uuid || !state.hash) throw new Error("Need UUID and hash");
    // ensure latest BDO
    const baseBdo = state.bdo || (await bdoFetch(state.uuid, state.hash)).bdo || {};
    const profile = getProfileForm();
    const nextBdo = { ...baseBdo, profile };
    enqueueBdoUpdate(async () => {
      const resp = await bdoUpdate(state.uuid, state.hash, nextBdo);
      state.bdo = resp.bdo || nextBdo;
      state.profile = extractProfile(state.bdo);
      setProfileForm(state.profile);
      saveState();
      log("Saved profile to BDO");
    });
  } catch (err) {
    log(`Save profile failed: ${err.message}`);
  }
};

const generateStoreCode = () => Math.random().toString(16).slice(2, 8);

const handleStoreSave = async () => {
  try {
    if (!state.uuid || !state.hash) throw new Error("Need UUID and hash");
    const baseBdo = state.bdo || (await bdoFetch(state.uuid, state.hash)).bdo || {};
    const storeName = getInputValue("store-name") || "My Fledge Store";
    const isPublic = (document.getElementById("store-public")?.value || "true") === "true";
    const referralCode = state.store.referralCode || generateStoreCode();
    const referralLink = resolveStoreLink({ referralCode });
    const store = {
      name: storeName,
      isPublic,
      referralCode,
      referralLink
    };
    const nextBdo = { ...baseBdo, store };
    enqueueBdoUpdate(async () => {
      const resp = await bdoUpdate(state.uuid, state.hash, nextBdo);
      state.bdo = resp.bdo || nextBdo;
      state.store = extractStore(state.bdo);
      if (resp.emojiShortcode && !state.emojicode) state.emojicode = resp.emojiShortcode;
      setStoreForm(state.store);
      updateSessionView();
      saveState();
      log("Store saved to BDO");
    });
  } catch (err) {
    log(`Save store failed: ${err.message}`);
  }
};

const handleStoreLoad = async () => {
  try {
    if (!state.uuid || !state.hash) throw new Error("Need UUID and hash");
    const resp = await bdoFetch(state.uuid, state.hash);
    state.bdo = resp.bdo || {};
    state.store = extractStore(state.bdo);
    setStoreForm(state.store);
    saveState();
    log("Loaded store from BDO");
  } catch (err) {
    log(`Load store failed: ${err.message}`);
  }
};

const renderList = (targetId, items) => {
  const ul = document.getElementById(targetId);
  if (!ul) return;
  ul.innerHTML = "";
  items.forEach((p) => {
    const li = document.createElement("li");
    const left = document.createElement("div");
    left.innerHTML = `<span class="title">${p.title || "(untitled)"}</span><div class="meta">${p.price || "-"} USD • ${p.isPublic ? "Public" : "Private"}</div>`;
    const right = document.createElement("div");
    right.className = "meta";
    right.textContent = p.productId ? p.productId.slice(0, 8) : "";
    li.appendChild(left);
    li.appendChild(right);
    ul.appendChild(li);
  });
};

const applyFilters = (items) => {
  const { storeId, query, visibility } = state.filters;
  return (items || []).filter((p) => {
    const vis = p.visibility || (p.isPublic ? "global" : "store");
    if (visibility === "public" && vis !== "global") return false;
    if (visibility === "private" && vis !== "private") return false;
    if (visibility === "store" && vis !== "store") return false;
    if (storeId && (p.storeId || "") !== storeId) return false;
    if (query && !(p.title || "").toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });
};

const normalizeSanoraProducts = (data) => {
  const arr = Array.isArray(data)
    ? data
    : Array.isArray(data?.value)
    ? data.value
    : Array.isArray(data?.products)
    ? data.products
    : Array.isArray(data?.data)
    ? data.data
    : [];
  const expanded = [];
  arr.forEach((item) => {
    if (!item) return;
    if (Array.isArray(item)) {
      expanded.push(...item);
      return;
    }
    if (typeof item === "object") {
      const keys = Object.keys(item);
      if (keys.length && !item.title && !item.description) {
        keys.forEach((key) => {
          const val = item[key];
          if (val && typeof val === "object") {
            expanded.push({ ...val, productId: val.productId || val.id || key, title: val.title || key });
          }
        });
        return;
      }
    }
    expanded.push(item);
  });
  return expanded.map((p) => {
    const vis = p.visibility || (p.isPublic ? "global" : "store") || "global";
    return {
      ...p,
      title: p.title || p.name || "",
      visibility: vis,
      isPublic: vis === "global",
      storeId: p.storeId || ""
    };
  });
};

const renderProductList = (targetId, items) => {
  const ul = document.getElementById(targetId);
  if (!ul) return;
  ul.innerHTML = "";
  if (!items || items.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No products.";
    ul.appendChild(li);
    return;
  }
  items.forEach((p) => {
    const li = document.createElement("li");
    const left = document.createElement("div");
    const vis = p.visibility || (p.isPublic ? "global" : "store");
    left.innerHTML = `<span class="title">${p.title || "(untitled)"} </span>
      <div class="meta">${p.price || 0} USD • ${vis}</div>
      <div class="meta">storeId: ${p.storeId || "-"} | productId: ${p.productId || p.id || "-"}</div>`;
    const right = document.createElement("div");
    right.className = "pills compact";
    const copyId = document.createElement("span");
    copyId.className = "pill";
    copyId.textContent = "Copy ID";
    copyId.style.cursor = "pointer";
    copyId.onclick = () => navigator.clipboard?.writeText(p.productId || p.id || "");
    const edit = document.createElement("span");
    edit.className = "pill";
    edit.textContent = "Edit";
    edit.style.cursor = "pointer";
    edit.onclick = () => startEditingProduct(p);
    const toggle = document.createElement("span");
    toggle.className = "pill";
    toggle.textContent = vis === "global" ? "Set store-only" : "Set global";
    toggle.style.cursor = "pointer";
    toggle.onclick = async () => {
      try {
        const nextVis = vis === "global" ? "store" : "global";
        await sanoraUpsertProduct({
          title: p.title,
          description: p.description,
          price: p.price,
          photoUrl: p.photoUrl,
          visibility: nextVis,
          storeId: p.storeId
        });
        await handleLoadMyProducts();
        await handleLoadGlobal();
      } catch (err) {
        log(`Toggle failed: ${err.message}`);
      }
    };
    right.appendChild(copyId);
    right.appendChild(edit);
    right.appendChild(toggle);
    li.appendChild(left);
    li.appendChild(right);
    ul.appendChild(li);
  });
};

const handleLoadMyProducts = async () => {
  try {
    const products = await sanoraListMyProducts();
    state.products = normalizeSanoraProducts(products);
    renderProductList("product-list", applyFilters(state.products));
    setStoreForm(state.store);
    saveState();
    log("Loaded my products");
  } catch (err) {
    log(`Load my products failed: ${err.message}`);
  }
};

const handleLoadGlobal = async () => {
  try {
    const products = await sanoraListGlobal();
    const normalized = normalizeSanoraProducts(products).map((p) => ({
      ...p,
      storeId: p.storeId || deriveStoreId() || p.storeId
    })).filter((p) => p.visibility === "global");
    state.globalProducts = normalized;
    renderProductList("global-list", applyFilters(normalized));
    log("Loaded global products");
  } catch (err) {
    log(`Load global failed: ${err.message}`);
  }
};

const handleSaveProduct = async () => {
  try {
    if (!state.uuid) throw new Error("Login/mint first");
    const title = getInputValue("product-title");
    const description = document.getElementById("product-description")?.value || "";
    const price = getInputValue("product-price") || "0";
    const photoUrl = getInputValue("product-photo");
    const visVal = document.getElementById("product-public")?.value || "global";
    const visibility = visVal;
    if (!title || !description) throw new Error("Title and description required");
    await sanoraUpsertProduct({
      title,
      description,
      price,
      photoUrl,
      visibility,
      storeId: state.editingProduct?.storeId
    });
    await handleLoadMyProducts();
    clearProductEditState();
    log("Product saved");
  } catch (err) {
    log(`Save product failed: ${err.message}`);
  }
};

const handleSeedProducts = async () => {
  try {
    if (!state.uuid) throw new Error("Login/mint first");
    for (const p of SEED_PRODUCTS) {
      await sanoraUpsertProduct(p);
      log(`Seeded product: ${p.title}`);
    }
    await handleLoadMyProducts();
    await handleLoadGlobal();
  } catch (err) {
    log(`Seed products failed: ${err.message}`);
  }
};

const handleLoadProf = async () => {
  try {
    const id = getInputValue("prof-id") || "demo";
    const profile = await fetchProfProfile(id);
    state.profProfile = profile;
    setProfPreview(profile);
    log("Loaded Prof profile");
  } catch (err) {
    log(`Prof load failed: ${err.message}`);
    setProfPreview(null);
  }
};

const handleCopyProfLink = () => {
  const id = getInputValue("prof-id") || "";
  if (!id) return;
  const url = `${PROF}/profile/${encodeURIComponent(id)}`;
  navigator.clipboard?.writeText(url).then(() => log("Profile URL copied"));
};

const handleAddieUser = async () => {
  try {
    const user = await addieCreateUser();
    const badge = document.getElementById("addie-uuid");
    if (badge) badge.textContent = user.uuid || user.userUUID || "-";
    log("Addie user created");
  } catch (err) {
    log(`Addie user failed: ${err.message}`);
  }
};

const handleAddieStripe = async () => {
  try {
    const name = getInputValue("addie-name");
    const email = getInputValue("addie-email");
    if (!name || !email) throw new Error("Name and email required");
    const res = await addieAttachStripe(name, email);
    log(`Stripe processor attached: ${JSON.stringify(res)}`);
  } catch (err) {
    log(`Attach Stripe failed: ${err.message}`);
  }
};

const handleRestoreLogin = async () => {
  try {
    if (!state.keys || !state.uuid || !state.hash) {
      throw new Error("No saved identity found");
    }
    await handleLogin();
  } catch (err) {
    log(`Restore login failed: ${err.message}`);
  }
};

const handleExportIdentity = () => {
  try {
    if (!state.keys || !state.uuid || !state.hash) {
      throw new Error("Need identity to export");
    }
    const bundle = {
      uuid: state.uuid,
      hash: state.hash,
      sanoraUuid: state.sanoraUuid,
      keys: state.keys
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fledge-identity.json";
    a.click();
    URL.revokeObjectURL(url);
    log("Identity exported");
  } catch (err) {
    log(`Export failed: ${err.message}`);
  }
};

const handleImportIdentity = (file) => {
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const data = JSON.parse(e.target.result);
      state.uuid = data.uuid || "";
      state.hash = data.hash || "";
      state.sanoraUuid = data.sanoraUuid || "";
      state.keys = data.keys || null;
      if (state.keys) {
        setInput("pubkey-display", state.keys.pubKey);
        setInput("privkey-display", state.keys.privateKey);
        setInput("login-pub", state.keys.pubKey);
        setInput("login-priv", state.keys.privateKey);
      }
      if (state.uuid) setInput("login-uuid", state.uuid);
      if (state.hash) {
        setInput("hash-input", state.hash);
        setInput("login-hash", state.hash);
      }
      saveState();
      updateSessionView();
      log("Identity imported");
    } catch (err) {
      log(`Import failed: ${err.message}`);
    }
  };
  reader.readAsText(file);
};

const handleGenerateKeys = async () => {
  const keys = await sessionless.generateKeys();
  state.keys = keys;
  setInput("pubkey-display", keys.pubKey);
  setInput("privkey-display", keys.privateKey);
  setInput("login-pub", keys.pubKey);
  setInput("login-priv", keys.privateKey);
  updateSessionView();
  saveState();
  log("Generated new Sessionless keypair");
};

const handleMint = async () => {
  try {
    ensureKeys();
    const hash = getInputValue("hash-input") || randHash();
    state.hash = hash;
    setInput("hash-input", hash);
    setInput("login-hash", hash);

    const cont = await continuebeeCreate(hash);
    const bdoResp = await bdoCreate(hash);
    const sanoraUser = await sanoraCreateUser();
    const addieUser = await addieCreateUser().catch(() => null);

    state.uuid = bdoResp.uuid || cont.userUUID || cont.uuid || "";
    state.sanoraUuid = sanoraUser.uuid || sanoraUser.userUUID || state.uuid;
    state.addieUuid = addieUser?.uuid || addieUser?.userUUID || state.addieUuid || "";
    state.emojicode = bdoResp.emojiShortcode || "";

    setInput("login-uuid", state.uuid);

    // load profile/BDo after creation
    await handleProfileLoad();
    await handleStoreLoad();
    await handleLoadMyProducts();
    await handleLoadGlobal();

    saveState();
    updateSessionView();
    log(`Minted user ${state.uuid} (emojicode: ${state.emojicode || "n/a"})`);
  } catch (err) {
    log(`Mint failed: ${err.message}`);
  }
};

const handleLogin = async () => {
  try {
    const uuid = getInputValue("login-uuid") || state.uuid;
    const hash = getInputValue("login-hash") || state.hash;
    const pub = getInputValue("login-pub") || state.keys?.pubKey;
    const priv = getInputValue("login-priv") || state.keys?.privateKey;

    if (!uuid || !hash || !pub || !priv) {
      throw new Error("Need UUID, hash, pubKey, and privateKey to login.");
    }

    state.uuid = uuid;
    state.hash = hash;
    state.keys = { pubKey: pub, privateKey: priv };

    setInput("pubkey-display", pub);
    setInput("privkey-display", priv);
    setInput("hash-input", hash);

    await continuebeeVerify(uuid, hash);
    const sanoraUser = await sanoraCreateUser();
    state.sanoraUuid = sanoraUser.uuid || sanoraUser.userUUID || state.sanoraUuid || uuid;
    const addieUser = await addieCreateUser().catch(() => null);
    state.addieUuid = addieUser?.uuid || addieUser?.userUUID || state.addieUuid || "";

    try {
      const emoji = await bdoFetchEmojicode(pub);
      state.emojicode = emoji.emojicode || state.emojicode;
    } catch (err) {
      log(`Emojicode lookup: ${err.message}`);
    }

    await handleProfileLoad();
    await handleStoreLoad();
    await handleLoadMyProducts();
    await handleLoadGlobal();

    saveState();
    updateSessionView();
    log(`Logged in as ${uuid}`);
  } catch (err) {
    log(`Login failed: ${err.message}`);
  }
};

const handleFetchBDO = async () => {
  try {
    if (!state.uuid || !state.hash) throw new Error("Need UUID and hash");
    const resp = await bdoFetch(state.uuid, state.hash);
    state.bdo = resp.bdo || {};
    const editor = document.getElementById("bdo-editor");
    if (editor) editor.value = JSON.stringify(state.bdo, null, 2);
    log("Fetched BDO");
  } catch (err) {
    log(`Fetch BDO failed: ${err.message}`);
  }
};

const handleUpdateBDO = async () => {
  try {
    if (!state.uuid || !state.hash) throw new Error("Need UUID and hash");
    const editor = document.getElementById("bdo-editor");
    let parsed = {};
    if (editor && editor.value.trim()) {
      parsed = JSON.parse(editor.value);
    }
    // preserve profile unless explicitly overwritten
    if (state.profile && !parsed.profile) {
      parsed.profile = state.profile;
    }
    enqueueBdoUpdate(async () => {
      const resp = await bdoUpdate(state.uuid, state.hash, parsed);
      state.emojicode = resp.emojiShortcode || state.emojicode;
      state.bdo = resp.bdo || parsed;
      state.profile = extractProfile(state.bdo);
      state.store = extractStore(state.bdo);
      setProfileForm(state.profile);
      setStoreForm(state.store);
      saveState();
      updateSessionView();
      log("Updated BDO (public)");
    });
  } catch (err) {
    log(`Update BDO failed: ${err.message}`);
  }
};

const handleDeleteUser = async () => {
  try {
    if (!state.uuid || !state.hash) throw new Error("Need UUID and hash");
    await bdoDelete(state.uuid, state.hash);
    log("User delete requested");
    clearSession();
  } catch (err) {
    log(`Delete failed: ${err.message}`);
  }
};

const clearSession = () => {
  state.uuid = "";
  state.hash = "";
  state.emojicode = "";
  state.bdo = null;
  state.editingProduct = null;
  // keep keys unless full logout
  clearProductEditState();
  saveState();
  updateSessionView();
};

const handleLogout = () => {
  state.uuid = "";
  state.hash = "";
  state.emojicode = "";
  state.bdo = null;
  state.keys = null;
  setInput("hash-input", "");
  setInput("login-uuid", "");
  setInput("login-hash", "");
  setInput("login-pub", "");
  setInput("login-priv", "");
  setInput("pubkey-display", "");
  setInput("privkey-display", "");
  updateSessionView();
  log("Logged out / cleared session");
};

const wireEvents = () => {
  document.getElementById("btn-gen-keys")?.addEventListener("click", handleGenerateKeys);
  document.getElementById("btn-mint")?.addEventListener("click", handleMint);
  document.getElementById("btn-login")?.addEventListener("click", handleLogin);
  document.getElementById("btn-logout")?.addEventListener("click", handleLogout);
  document.getElementById("btn-fetch-bdo")?.addEventListener("click", handleFetchBDO);
  document.getElementById("btn-update-bdo")?.addEventListener("click", handleUpdateBDO);
  document.getElementById("btn-delete-user")?.addEventListener("click", handleDeleteUser);
  document.getElementById("btn-load-profile")?.addEventListener("click", handleProfileLoad);
  document.getElementById("btn-save-profile")?.addEventListener("click", handleProfileSave);
  document.getElementById("btn-create-store")?.addEventListener("click", handleStoreSave);
  document.getElementById("btn-visit-store")?.addEventListener("click", () => {
    const link = resolveStoreLink(state.store || {});
    if (!link) {
      log("No store link yet. Save store first.");
      return;
    }
    window.open(link, "_blank");
  });
  document.getElementById("btn-copy-ref")?.addEventListener("click", async () => {
    const ref = resolveStoreLink(state.store || {});
    if (!ref) {
      log("No store link yet. Save store first.");
      return;
    }
    try {
      await copyToClipboard(ref);
      log("Store link copied");
    } catch (err) {
      log(`Copy failed: ${err.message}`);
    }
  });
  document.getElementById("btn-save-product")?.addEventListener("click", handleSaveProduct);
  document.getElementById("btn-load-my-products")?.addEventListener("click", handleLoadMyProducts);
  document.getElementById("btn-load-global")?.addEventListener("click", handleLoadGlobal);
  document.getElementById("btn-seed-products")?.addEventListener("click", handleSeedProducts);
  document.getElementById("btn-cancel-edit")?.addEventListener("click", () => clearProductEditState());
  document.getElementById("btn-restore-login")?.addEventListener("click", handleRestoreLogin);
  document.getElementById("btn-export-id")?.addEventListener("click", handleExportIdentity);
  document.getElementById("btn-import-id")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleImportIdentity(file);
  });
  document.getElementById("btn-addie-user")?.addEventListener("click", handleAddieUser);
  document.getElementById("btn-addie-stripe")?.addEventListener("click", handleAddieStripe);
  document.getElementById("btn-copy-uuid")?.addEventListener("click", () => {
    if (state.uuid) navigator.clipboard?.writeText(state.uuid).then(() => log("UUID copied"));
  });
  document.getElementById("btn-copy-emojicode")?.addEventListener("click", () => {
    if (state.emojicode) navigator.clipboard?.writeText(state.emojicode).then(() => log("Emojicode copied"));
  });
  document.getElementById("btn-load-prof")?.addEventListener("click", handleLoadProf);
  document.getElementById("btn-copy-prof")?.addEventListener("click", handleCopyProfLink);
  document.getElementById("btn-random-hash")?.addEventListener("click", () => {
    const h = randHash();
    setInput("hash-input", h);
    setInput("login-hash", h);
  });
  document.getElementById("btn-apply-filters")?.addEventListener("click", () => {
    state.filters.storeId = getInputValue("filter-store");
    state.filters.query = getInputValue("filter-query");
    const vis = document.getElementById("filter-visibility")?.value || "all";
    state.filters.visibility = vis;
    renderProductList("product-list", applyFilters(state.products));
    renderProductList("global-list", applyFilters(state.globalProducts));
  });
  document.getElementById("btn-clear-filters")?.addEventListener("click", () => {
    state.filters = { storeId: "", query: "", visibility: "all" };
    setInput("filter-store", "");
    setInput("filter-query", "");
    const visEl = document.getElementById("filter-visibility");
    if (visEl) visEl.value = "all";
    renderProductList("product-list", applyFilters(state.products));
    renderProductList("global-list", applyFilters(state.globalProducts));
  });
};

window.addEventListener("DOMContentLoaded", () => {
  if (window.location.protocol === "https:") {
    log("Warning: page over HTTPS; backend is HTTP. Use http://localhost or allow mixed content.");
  }
  restoreState();
  if (!getInputValue("hash-input")) setInput("hash-input", randHash());
  if (!getInputValue("addie-country")) setInput("addie-country", "US");
  updateSessionView();
  updateProductEditStatus();
  wireEvents();
});
