/* Hearth & Haven storefront — HTML, CSS and JavaScript. */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
  const money = amount => currency.format(Math.max(0, Number(amount) || 0));
  const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const today = () => new Date().toLocaleDateString('en-PH', { year:'numeric', month:'short', day:'numeric' });

  let products = HHStore.getProducts();
  let cart = [];
  // Keep any saved cart within current inventory when the page is reopened.
  HHStore.getCart().forEach(savedLine => {
    const product = products.find(item => item.id === savedLine.productId);
    if (!product || !Number.isInteger(Number(savedLine.qty)) || Number(savedLine.qty) <= 0) return;
    const alreadyAdded = cart.filter(line => line.productId === product.id).reduce((sum,line) => sum + line.qty,0);
    const safeQty = Math.min(Number(savedLine.qty), Math.max(0, product.stock - alreadyAdded));
    if (safeQty > 0) cart.push({ productId:product.id, qty:safeQty, options:savedLine.options || '' });
  });
  let session = HHStore.getSession();
  let currentPage = 'home';
  let activePromo = null;
  let activeProductId = null;
  let checkoutSubmitting = false;
  let adminTab = 'products';
  let editProductId = null;
  let toastTimer = null;
  let checkoutOrderId = null;
  let heroIndex = 0;
  let heroTimer = null;

  function persistProducts() { HHStore.saveProducts(products); }
  function persistCart() { HHStore.saveCart(cart); renderCartCount(); }
  function getCurrentUser() {
    if (!session) return null;
    return HHStore.getUsers().find(user => user.id === session.id) || null;
  }
  async function hashPassword(password, salt = null) {
    if (!window.crypto?.subtle) throw new Error('Secure password hashing is unavailable in this browser.');
    const saltValue = salt || Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${saltValue}:${password}`));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
    return { salt:saltValue, hash };
  }
  async function prepareAccounts() {
    const users = HHStore.getUsers();
    let changed = false;
    for (const user of users) {
      if (user.password && !user.passwordHash) {
        const result = await hashPassword(user.password);
        user.passwordSalt = result.salt;
        user.passwordHash = result.hash;
        delete user.password;
        changed = true;
      }
    }
    if (!users.some(user => user.email === 'admin@hearthhaven.demo')) {
      const result = await hashPassword('havenadmin');
      users.push({ id:'HH-ADMIN-001', name:'Hearth & Haven Manager', email:'admin@hearthhaven.demo', passwordSalt:result.salt, passwordHash:result.hash, role:'admin', createdAt:new Date().toISOString() });
      changed = true;
    }
    if (changed) HHStore.saveUsers(users);
  }
  async function passwordMatches(user, password) {
    if (!user?.passwordHash || !user?.passwordSalt) return false;
    const result = await hashPassword(password, user.passwordSalt);
    return result.hash === user.passwordHash;
  }
  function makeOrderId() {
    const date = new Date();
    const suffix = window.crypto?.getRandomValues ? Array.from(crypto.getRandomValues(new Uint8Array(3)), byte => byte.toString(16).padStart(2,'0')).join('').toUpperCase() : Math.random().toString(36).slice(2,8).toUpperCase();
    return `HH-${date.getFullYear()}${String(date.getMonth()+1).padStart(2,'0')}${String(date.getDate()).padStart(2,'0')}-${suffix}`;
  }
  function stockState(product) {
    if (product.stock <= 0) return { label:'Out of stock', className:'out' };
    if (product.stock <= 3) return { label:'Low stock', className:'low' };
    return { label:'In stock', className:'' };
  }
  function getProduct(id) { return products.find(product => product.id === id); }
  function cartLines() {
    return cart.map(line => {
      const product = getProduct(line.productId);
      if (!product) return null;
      return { ...line, product, lineTotal: product.price * line.qty };
    }).filter(Boolean);
  }
  function cartSubtotal() { return cartLines().reduce((sum, line) => sum + line.lineTotal, 0); }
  function cartHasBulkyItems() { return cartLines().some(line => line.product.type === 'bulky'); }
  function calculateShipping(delivery = 'standard', subtotal = cartSubtotal(), lines = cartLines()) {
    if (delivery === 'pickup' || lines.length === 0) return 0;
    if (lines.some(line => line.product.type === 'bulky')) return 850;
    if (delivery === 'express') return 300;
    return subtotal > 5000 ? 0 : 150;
  }
  function getDiscount(subtotal = cartSubtotal()) {
    if (!activePromo) return 0;
    if (activePromo.code === 'COZY10') return Math.round(subtotal * .10);
    if (activePromo.code === 'HAVEN500') return Math.min(500, subtotal);
    return 0;
  }
  function totalFor(delivery = 'standard') {
    const subtotal = cartSubtotal();
    const discount = getDiscount(subtotal);
    const shipping = calculateShipping(delivery, subtotal);
    return { subtotal, discount, shipping, total:Math.max(0, subtotal - discount + shipping) };
  }
  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2700);
  }
  function updateNavigation() {
    $$('.nav-link').forEach(link => {
      const category = link.dataset.categoryNav;
      const selectedCategory = $('#categoryFilter')?.value || 'All';
      const active = currentPage === 'shop'
        ? (category ? category === selectedCategory : link.dataset.nav === 'shop' && selectedCategory === 'All')
        : link.dataset.nav === currentPage;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
  }
  function navigateShopAll() {
    $('#categoryFilter').value = 'All';
    $('#materialFilter').value = 'All';
    $('#sortFilter').value = 'featured';
    $('#inStockFilter').checked = false;
    $('#shopSearch').value = '';
    $('#headerSearch').value = '';
    setPage('shop');
  }
  function setPage(page, shouldScroll = true) {
    if ($('#cartDrawer').classList.contains('open')) closeCart();
    const validPages = ['home','shop','account','orders','admin'];
    currentPage = validPages.includes(page) ? page : 'home';
    $$('.page-view').forEach(view => view.classList.add('hidden'));
    const target = $(`#${currentPage}View`);
    if (target) target.classList.remove('hidden');
    updateNavigation();
    $('#mainNav').classList.remove('open');
    $('#mobileMenuButton').setAttribute('aria-expanded','false');
    if (currentPage === 'shop') renderShop();
    if (currentPage === 'account') renderAccount();
    if (currentPage === 'orders') renderOrders();
    if (currentPage === 'admin') renderAdmin();
    if (shouldScroll) window.scrollTo({ top:0, behavior:'smooth' });
  }
  function setCategory(category) {
    $('#categoryFilter').value = category || 'All';
    $('#materialFilter').value = 'All';
    $('#shopSearch').value = '';
    $('#headerSearch').value = '';
    $('#inStockFilter').checked = false;
    setPage('shop');
  }
  function renderCartCount() {
    const count = cart.reduce((sum, line) => sum + line.qty, 0);
    $('#cartCount').textContent = count;
    $('#drawerCartCount').textContent = `(${count})`;
  }
  function productCard(product) {
    const stock = stockState(product);
    const badge = product.badge ? `<span class="product-badge ${product.badge.toLowerCase().includes('best') ? '' : 'terracotta'}">${safe(product.badge)}</span>` : (product.isNew ? '<span class="product-badge">New arrival</span>' : '');
    const addDisabled = product.stock <= 0 ? 'disabled' : '';
    return `<article class="product-card">
      <div class="product-image-wrap">
        ${badge}
        <img src="${safe(product.image)}" alt="${safe(product.name)}" loading="lazy" onerror="this.onerror=null;this.src='assets/product-placeholder.svg'" />
        <span class="stock-badge ${stock.className}">${stock.label}</span>
      </div>
      <div class="product-meta"><div><button class="product-name" data-action="open-details" data-id="${safe(product.id)}">${safe(product.name)}</button><p class="product-category">${safe(product.category)} · ${safe(product.material)}</p></div><span class="product-price">${money(product.price)}</span></div>
      <button class="quick-add" data-action="quick-add" data-id="${safe(product.id)}" ${addDisabled}>${product.stock <= 0 ? 'Currently unavailable' : 'Add to bag +'}</button>
    </article>`;
  }
  function renderFeatured() {
    const featured = products.filter(product => product.featured && product.stock > 0).slice(0,4);
    $('#featuredProducts').innerHTML = featured.map(productCard).join('') || '<p class="section-subtitle">New pieces are on their way.</p>';
  }
  function filteredProducts() {
    const term = ($('#shopSearch').value || '').trim().toLowerCase();
    const category = $('#categoryFilter').value;
    const material = $('#materialFilter').value;
    const onlyStock = $('#inStockFilter').checked;
    let result = products.filter(product => {
      const matchesTerm = !term || [product.name,product.style,product.category,product.material,product.color,product.description,product.id].join(' ').toLowerCase().includes(term);
      return matchesTerm && (category === 'All' || product.category === category) && (material === 'All' || product.material === material) && (!onlyStock || product.stock > 0);
    });
    const sort = $('#sortFilter').value;
    if (sort === 'price-low') result.sort((a,b) => a.price - b.price);
    if (sort === 'price-high') result.sort((a,b) => b.price - a.price);
    if (sort === 'name') result.sort((a,b) => a.name.localeCompare(b.name));
    if (sort === 'newest') result.sort((a,b) => Number(b.isNew) - Number(a.isNew));
    if (sort === 'featured') result.sort((a,b) => Number(b.featured) - Number(a.featured));
    return result;
  }
  function renderShop() {
    const results = filteredProducts();
    $('#shopResultCount').textContent = `${results.length} ${results.length === 1 ? 'piece' : 'pieces'}`;
    $('#shopProductGrid').innerHTML = results.map(productCard).join('');
    $('#emptyShopState').classList.toggle('hidden', results.length > 0);
    updateNavigation();
  }
  function renderCart() {
    if (activePromo?.code === 'HAVEN500' && cartSubtotal() < 4000) activePromo = null;
    const lines = cartLines();
    const itemsContainer = $('#cartItems');
    if (!lines.length) {
      itemsContainer.innerHTML = '<div class="empty-cart"><span>♧</span><h3>Your bag is taking a breather.</h3><p>There is room for something lovely.</p><button class="button button-primary" data-nav="shop">Explore the collection →</button></div>';
      $('#cartFooter').innerHTML = '';
      return;
    }
    itemsContainer.innerHTML = lines.map(line => `<div class="cart-line">
      <img src="${safe(line.product.image)}" alt="${safe(line.product.name)}" loading="lazy" onerror="this.onerror=null;this.src='assets/product-placeholder.svg'" />
      <div><h3>${safe(line.product.name)}</h3><p class="cart-variant">${safe(line.options || line.product.color || line.product.material)}</p><div class="quantity-control"><button data-action="qty-change" data-id="${safe(line.product.id)}" data-delta="-1" aria-label="Decrease quantity">−</button><span>${line.qty}</span><button data-action="qty-change" data-id="${safe(line.product.id)}" data-delta="1" aria-label="Increase quantity">+</button></div><button class="remove-link" data-action="remove-cart" data-id="${safe(line.product.id)}">Remove</button></div>
      <strong class="cart-line-price">${money(line.lineTotal)}</strong>
    </div>`).join('');
    const totals = totalFor();
    const progress = totals.subtotal > 5000 ? 100 : Math.min(99, Math.round((totals.subtotal / 5001) * 100));
    const freeText = cartHasBulkyItems() ? 'Furniture delivery is a flat ₱850.' : totals.subtotal > 5000 ? 'You unlocked free standard shipping!' : totals.subtotal === 5000 ? 'Add ₱1 more to unlock free standard shipping.' : `You're ${money(5001 - totals.subtotal)} away from free standard shipping.`;
    $('#cartFooter').innerHTML = `<div class="free-shipping-message">${freeText}<div class="progress-track"><div class="progress-fill" style="width:${cartHasBulkyItems() ? 0 : progress}%"></div></div></div>
      <form id="promoForm" class="promo-form"><div style="display:flex;gap:7px"><input id="promoInput" aria-label="Promo code" placeholder="Promo code" value="${activePromo ? safe(activePromo.code) : ''}" style="min-width:0;flex:1;border:1px solid var(--line);padding:9px;background:#fffdf9;font-size:10px"/><button class="small-button" type="submit">${activePromo ? 'Applied' : 'Apply'}</button></div>${activePromo ? `<small style="display:block;color:var(--olive);margin-top:5px;font-size:9px">${safe(activePromo.code)} applied · <button type="button" data-action="remove-promo" style="border:0;background:none;color:var(--terracotta);text-decoration:underline;padding:0;font-size:9px">Remove</button></small>` : '<small style="display:block;color:#968b80;margin-top:5px;font-size:8px">Try COZY10 (first order) or HAVEN500 (₱500 off ₱4,000+).</small>'}</form>
      <div class="cart-summary-row"><span>Subtotal</span><strong>${money(totals.subtotal)}</strong></div>
      <div class="cart-summary-row"><span>Discount</span><strong>− ${money(totals.discount)}</strong></div>
      <div class="cart-summary-row"><span>Est. standard shipping</span><strong>${totals.shipping ? money(totals.shipping) : 'FREE'}</strong></div>
      <div class="cart-summary-row total"><span>Estimated total</span><strong>${money(totals.total)}</strong></div>
      <button class="button button-primary" id="checkoutButton">Continue to checkout <span>→</span></button><p class="cart-note">Shipping may change with your delivery choice at checkout.</p>`;
    $('#promoForm').addEventListener('submit', applyPromo);
  }
  function applyPromo(event) {
    event.preventDefault();
    const code = ($('#promoInput')?.value || '').trim().toUpperCase();
    const subtotal = cartSubtotal();
    const user = getCurrentUser();
    if (code === 'COZY10') {
      if (!user) { showToast('Sign in first to use the first-order welcome code.'); return; }
      const used = HHStore.getWelcomeUsed().includes(user.id) || HHStore.getOrders().some(order => order.userId === user.id);
      if (used) { showToast('COZY10 is available on your first order only.'); return; }
      activePromo = {code, userId:user.id};
    } else if (code === 'HAVEN500') {
      if (subtotal < 4000) { showToast('HAVEN500 applies to orders of ₱4,000 or more.'); return; }
      activePromo = {code, userId:user.id};
    } else {
      showToast('That promo code is not recognized.'); return;
    }
    renderCart();
    showToast(`${code} has been applied.`);
  }
  function addToCart(id, qty = 1, options = '') {
    const product = getProduct(id);
    if (!product || product.stock <= 0) { showToast('This piece is currently out of stock.'); return; }
    const existing = cart.find(line => line.productId === id && line.options === options);
    const alreadyInCart = cart.filter(line => line.productId === id).reduce((sum,line) => sum + line.qty,0);
    if (alreadyInCart + qty > product.stock) { showToast(`Only ${product.stock} available for ${product.name}.`); return; }
    if (existing) existing.qty += qty;
    else cart.push({ productId:id, qty, options });
    persistCart();
    renderCart();
    showToast(`${product.name} added to your bag.`);
  }
  function changeCartQuantity(id, delta) {
    const line = cart.find(item => item.productId === id);
    const product = getProduct(id);
    if (!line || !product) return;
    const next = line.qty + delta;
    const sameProductTotal = cart.filter(item => item.productId === id).reduce((sum,item) => sum + item.qty,0);
    if (delta > 0 && sameProductTotal >= product.stock) { showToast(`Only ${product.stock} available in stock.`); return; }
    if (next <= 0) cart = cart.filter(item => item !== line);
    else line.qty = next;
    persistCart();
    renderCart();
  }
  function removeCartItem(id) {
    cart = cart.filter(line => line.productId !== id);
    if (!cart.length) activePromo = null;
    persistCart();
    renderCart();
  }
  function openCart() {
    renderCart();
    $('#overlay').classList.remove('hidden');
    $('#cartDrawer').classList.add('open');
    $('#cartDrawer').setAttribute('aria-hidden','false');
    document.body.classList.add('no-scroll');
  }
  function closeCart() {
    $('#overlay').classList.add('hidden');
    $('#cartDrawer').classList.remove('open');
    $('#cartDrawer').setAttribute('aria-hidden','true');
    document.body.classList.remove('no-scroll');
  }
  function openModal(id) {
    closeCart();
    $$('.modal-shell').forEach(modal => modal.classList.add('hidden'));
    $(id).classList.remove('hidden');
    document.body.classList.add('no-scroll');
  }
  function closeModals() {
    $$('.modal-shell').forEach(modal => modal.classList.add('hidden'));
    document.body.classList.remove('no-scroll');
  }
  function openProductDetails(id) {
    const product = getProduct(id);
    if (!product) return;
    activeProductId = id;
    const optionEntries = Object.entries(product.options || {});
    const optionHtml = optionEntries.map(([label, values], index) => `<label class="detail-option"><span>${safe(label)}</span><select class="product-option" data-label="${safe(label)}" id="detailOption${index}">${values.map(value => `<option>${safe(value)}</option>`).join('')}</select></label>`).join('');
    const stock = stockState(product);
    $('#productModalContent').innerHTML = `<div class="product-detail-layout"><img class="product-detail-image" src="${safe(product.image)}" alt="${safe(product.name)}" onerror="this.onerror=null;this.src='assets/product-placeholder.svg'" /><div class="product-detail-copy"><p class="eyebrow">${safe(product.category)} · ${safe(product.material)}</p><h2>${safe(product.name)}</h2><p class="detail-price">${money(product.price)}</p><p class="detail-description">${safe(product.description)}</p><div class="detail-specs"><div><span>Product code</span><span>${safe(product.id)}</span></div><div><span>Material</span><span>${safe(product.material)}</span></div><div><span>Style</span><span>${safe(product.style || 'Organic Modern')}</span></div><div><span>Color / finish</span><span>${safe(product.color)}</span></div><div><span>Availability</span><span class="${stock.className}">${stock.label} · ${product.stock} left</span></div></div>${optionHtml}<div class="detail-purchase"><div class="quantity-control"><button type="button" id="detailQtyMinus">−</button><span id="detailQty">1</span><button type="button" id="detailQtyPlus">+</button></div><button class="button button-primary" id="detailAddButton" ${product.stock <= 0 ? 'disabled' : ''}>${product.stock <= 0 ? 'Out of stock' : 'Add to bag'} <span>→</span></button></div></div></div>`;
    let qty = 1;
    $('#detailQtyMinus').addEventListener('click', () => { qty = Math.max(1,qty-1); $('#detailQty').textContent = qty; });
    $('#detailQtyPlus').addEventListener('click', () => { qty = Math.min(product.stock,qty+1); $('#detailQty').textContent = qty; });
    $('#detailAddButton').addEventListener('click', () => {
      const selectedOptions = $$('.product-option', $('#productModalContent')).map(select => `${select.dataset.label}: ${select.value}`).join(' · ');
      addToCart(id, qty, selectedOptions || product.color);
      closeModals();
      openCart();
    });
    openModal('#productModal');
  }
  function renderAccount() {
    const user = getCurrentUser();
    if (user) {
      const isAdmin = user.role === 'admin';
      const orderCount = HHStore.getOrders().filter(order => order.userId === user.id).length;
      $('#accountContent').innerHTML = `<div class="account-welcome"><div class="account-welcome-top"><div><p class="eyebrow">WELCOME HOME</p><h2>Hello, ${safe(user.name.split(' ')[0])}.</h2><p>${safe(user.email)} · ${isAdmin ? 'Store manager' : 'Hearth & Haven customer'}</p></div><button class="small-button" id="logoutButton">Sign out</button></div><div class="account-quick-links"><button class="button button-primary" data-nav="orders">View my orders (${orderCount}) →</button>${isAdmin ? '<button class="button button-secondary" data-nav="admin">Open store management →</button>' : '<button class="button button-outline" data-nav="shop">Continue shopping →</button>'}</div></div>`;
      return;
    }
    $('#accountContent').innerHTML = `<div class="account-panel"><p class="eyebrow">WELCOME BACK</p><h2>Sign in.</h2><p>Good to have you here again. Sign in to see your orders and saved details.</p><form id="loginForm"><div class="form-field"><label for="loginEmail">Email address</label><input id="loginEmail" type="email" autocomplete="username" required placeholder="you@example.com" /></div><div class="form-field"><label for="loginPassword">Password</label><input id="loginPassword" type="password" autocomplete="current-password" required placeholder="Your password" /></div><button class="button button-primary" type="submit">Sign in <span>→</span></button><p id="loginMessage" class="account-message" aria-live="polite"></p></form></div>
      <div class="account-panel"><p class="eyebrow">NEW AROUND HERE?</p><h2>Create an account.</h2><p>Make an account to keep your purchases and order history together.</p><form id="registerForm"><div class="form-field"><label for="registerName">Full name</label><input id="registerName" required minlength="2" autocomplete="name" placeholder="Your full name" /></div><div class="form-field"><label for="registerEmail">Email address</label><input id="registerEmail" type="email" required autocomplete="email" placeholder="you@example.com" /></div><div class="form-field"><label for="registerPassword">Password (at least 6 characters)</label><input id="registerPassword" type="password" required minlength="6" autocomplete="new-password" placeholder="Create a password" /></div><button class="button button-secondary" type="submit">Create account <span>→</span></button><p id="registerMessage" class="account-message" aria-live="polite"></p></form></div>`;
  }
  async function login(event) {
    event.preventDefault();
    const email = $('#loginEmail').value.trim().toLowerCase();
    const password = $('#loginPassword').value;
    const user = HHStore.getUsers().find(item => item.email.toLowerCase() === email);
    if (!user || !(await passwordMatches(user, password))) { $('#loginMessage').textContent = 'The email or password does not match. Please try again.'; return; }
    session = { id:user.id };
    activePromo = null;
    HHStore.saveSession(session);
    renderAccount();
    showToast(`Welcome back, ${user.name.split(' ')[0]}.`);
    if (cart.length) renderCart();
  }
  async function register(event) {
    event.preventDefault();
    const name = $('#registerName').value.trim();
    const email = $('#registerEmail').value.trim().toLowerCase();
    const password = $('#registerPassword').value;
    const users = HHStore.getUsers();
    if (users.some(user => user.email.toLowerCase() === email)) { $('#registerMessage').textContent = 'An account with this email already exists.'; return; }
    try {
      const result = await hashPassword(password);
      const user = { id:`HH-U-${Date.now()}`, name, email, passwordSalt:result.salt, passwordHash:result.hash, role:'customer', createdAt:new Date().toISOString() };
      users.push(user);
      HHStore.saveUsers(users);
      session = { id:user.id };
      activePromo = null;
      HHStore.saveSession(session);
      renderAccount();
      showToast('Your Hearth & Haven account is ready.');
    } catch (error) {
      $('#registerMessage').textContent = 'Account security is unavailable in this browser. Please use an up-to-date browser.';
    }
  }
  function logout() {
    activePromo = null;
    session = null;
    HHStore.saveSession(null);
    setPage('account');
    showToast('You have signed out.');
  }
  function renderOrders() {
    const user = getCurrentUser();
    if (!user) {
      $('#ordersContent').innerHTML = `<div class="empty-state"><span>♧</span><h3>Your orders live here.</h3><p>Sign in to see your purchase history and delivery updates.</p><button class="button button-primary" data-nav="account">Sign in / Create account</button></div>`;
      return;
    }
    const orders = HHStore.getOrders().filter(order => order.userId === user.id).sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt));
    if (!orders.length) {
      $('#ordersContent').innerHTML = `<div class="empty-state"><span>⌂</span><h3>No orders just yet.</h3><p>Your next favorite piece might be waiting in the collection.</p><button class="button button-primary" data-nav="shop">Explore the collection</button></div>`;
      return;
    }
    $('#ordersContent').innerHTML = orders.map(order => {
      const statusClass = order.status.toLowerCase().replaceAll(' ','-');
      const canCancel = ['Pending','Processing'].includes(order.status);
      return `<article class="order-card"><div class="order-card-header"><div><strong>${safe(order.id)}</strong><small>Placed ${new Date(order.createdAt).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})}</small></div><span class="status-pill ${statusClass}">${safe(order.status)}</span></div><div class="order-card-body"><div class="order-items-list">${order.items.map(item => `<div class="order-item-line"><span>${safe(item.name)} × ${item.qty}${item.variant ? ` · ${safe(item.variant)}` : ''}</span><strong>${money(item.price * item.qty)}</strong></div>`).join('')}</div><div class="order-card-footer"><div><span style="color:#8d8175;font-size:9px">${safe(order.deliveryLabel)} · ${safe(order.paymentLabel)}</span><br/><strong>Total ${money(order.total)}</strong></div><div class="order-actions"><button class="small-button" data-action="print-order" data-id="${safe(order.id)}">Print receipt</button>${canCancel ? `<button class="small-button" data-action="cancel-order" data-id="${safe(order.id)}">Cancel order</button>` : ''}</div></div></div></article>`;
    }).join('');
  }
  function checkoutStart() {
    if (!cart.length) { showToast('Your bag is empty.'); return; }
    const user = getCurrentUser();
    if (!user) { closeCart(); setPage('account'); showToast('Please sign in or create an account before checkout.'); return; }
    renderCheckout();
    openModal('#checkoutModal');
  }
  function renderCheckout() {
    const user = getCurrentUser();
    if (!user) return;
    const bulky = cartHasBulkyItems();
    checkoutOrderId = makeOrderId();
    $('#checkoutModalContent').innerHTML = `<div class="checkout-header"><p class="eyebrow">JUST A FEW DETAILS</p><h2>Let's bring it <em>home.</em></h2><p>Review your pieces, choose delivery, and complete your order.</p></div>
      <form id="checkoutForm" novalidate><div class="checkout-layout"><div>
        <section class="form-section"><h3>01 &nbsp; YOUR DETAILS</h3><div class="form-grid"><div class="form-field"><label for="checkoutName">Recipient name *</label><input id="checkoutName" name="name" required value="${safe(user.name)}" /></div><div class="form-field"><label for="checkoutPhone">Contact number *</label><input id="checkoutPhone" name="phone" type="tel" required pattern="[0-9+() -]{7,18}" value="${safe(user.savedShipping?.phone || '')}" placeholder="09XX XXX XXXX" /></div><div class="form-field full"><label for="checkoutEmail">Email address *</label><input id="checkoutEmail" name="email" type="email" required value="${safe(user.email)}" /></div><div class="form-field full"><label for="checkoutAddress">Delivery address *</label><textarea id="checkoutAddress" name="address" required placeholder="House / unit, street, barangay, city, province">${safe(user.savedShipping?.address || '')}</textarea></div><div class="form-field"><label for="checkoutCity">City / service area *</label><input id="checkoutCity" name="city" required value="${safe(user.savedShipping?.city || '')}" placeholder="e.g. Cebu City" /></div><div class="form-field"><label for="checkoutNotes">Delivery notes</label><input id="checkoutNotes" name="notes" placeholder="Optional" /></div></div></section>
        <section class="form-section"><h3>02 &nbsp; DELIVERY METHOD</h3><div class="choice-list"><label class="choice-card"><input type="radio" name="delivery" value="standard" checked /><span><strong>Standard delivery · 3–5 business days</strong><small id="standardDeliveryNote">${bulky ? '₱850 furniture truck delivery' : (cartSubtotal() > 5000 ? 'Free standard delivery unlocked' : '₱150 small parcel delivery')}</small></span></label><label class="choice-card ${bulky ? 'disabled-choice' : ''}"><input type="radio" name="delivery" value="express" ${bulky ? 'disabled' : ''} /><span><strong>Express delivery · 1–2 business days</strong><small>${bulky ? 'Available for smaller decor items only' : '₱300 · local service areas only'}</small></span></label><label class="choice-card"><input type="radio" name="delivery" value="pickup" /><span><strong>Store pickup · Free</strong><small>Collect your order from the showroom / warehouse</small></span></label></div></section>
        <section class="form-section"><h3>03 &nbsp; PAYMENT METHOD</h3><div class="choice-list"><label class="choice-card"><input type="radio" name="payment" value="COD" checked /><span><strong>Cash on Delivery</strong><small id="codAvailabilityNote">Available for orders below ₱15,000</small></span></label><label class="choice-card"><input type="radio" name="payment" value="GCash" /><span><strong>GCash</strong><small>Scan the order QR and enter your payment reference</small></span></label><label class="choice-card"><input type="radio" name="payment" value="Card" /><span><strong>Credit / Debit Card</strong><small>Provide the transaction reference after payment</small></span></label><label class="choice-card"><input type="radio" name="payment" value="Bank Transfer" /><span><strong>Bank Transfer</strong><small>Provide your transfer reference</small></span></label></div><div id="paymentFields" class="payment-fields"></div></section>
      </div><aside class="checkout-summary"><h3>Your order</h3><div id="checkoutSummaryItems">${cartLines().map(line => `<div class="summary-product"><span>${safe(line.product.name)} × ${line.qty}</span><strong>${money(line.lineTotal)}</strong></div>`).join('')}</div><div id="checkoutSummaryTotals">${checkoutTotalsHtml('standard')}</div><button class="button button-primary" type="submit" id="placeOrderButton">Place order <span>→</span></button></aside></div></form>`;
    updateCheckoutTotals();
    updatePaymentFields();
    $('#checkoutForm').addEventListener('change', event => {
      if (event.target.name === 'delivery') {
        updateCheckoutTotals();
        if (selectedPayment() === 'GCash') updatePaymentFields();
      }
      if (event.target.name === 'payment') updatePaymentFields();
    });
    $('#checkoutForm').addEventListener('submit', placeOrder);
  }
  function selectedDelivery() { return $('input[name="delivery"]:checked', $('#checkoutForm'))?.value || 'standard'; }
  function selectedPayment() { return $('input[name="payment"]:checked', $('#checkoutForm'))?.value || 'GCash'; }
  function checkoutTotalsHtml(delivery) {
    const totals = totalFor(delivery);
    return `<div class="cart-summary-row"><span>Subtotal</span><strong>${money(totals.subtotal)}</strong></div><div class="cart-summary-row"><span>Discount${activePromo ? ` (${safe(activePromo.code)})` : ''}</span><strong>− ${money(totals.discount)}</strong></div><div class="cart-summary-row"><span>Delivery</span><strong>${totals.shipping ? money(totals.shipping) : 'FREE'}</strong></div><div class="cart-summary-row total"><span>Total</span><strong>${money(totals.total)}</strong></div>`;
  }
  function updateCheckoutTotals() {
    if (!$('#checkoutSummaryTotals')) return;
    const delivery = selectedDelivery();
    const isPickup = delivery === 'pickup';
    $('#checkoutAddress').required = !isPickup;
    $('#checkoutCity').required = !isPickup;
    $('#checkoutAddress').placeholder = isPickup ? 'Optional for store pickup' : 'House / unit, street, barangay, city, province';
    const totals = totalFor(delivery);
    const codRadio = $('input[name="payment"][value="COD"]');
    const codAllowed = totals.total < 15000;
    codRadio.disabled = !codAllowed;
    $('#codAvailabilityNote').textContent = codAllowed ? 'Available for order totals below ₱15,000' : 'Unavailable for order totals of ₱15,000 or more';
    if (!codAllowed && codRadio.checked) {
      $('input[name="payment"][value="GCash"]').checked = true;
      updatePaymentFields();
    }
    const standardNote = $('#standardDeliveryNote');
    if (standardNote) {
      standardNote.textContent = cartHasBulkyItems() ? '₱850 furniture truck delivery' : cartSubtotal() > 5000 ? 'Free standard delivery unlocked' : '₱150 small parcel delivery';
    }
    $('#checkoutSummaryTotals').innerHTML = checkoutTotalsHtml(delivery);
  }
  function paymentPayload() {
    const totals = totalFor(selectedDelivery());
    return [
      'HEARTH & HAVEN ORDER',
      `Reference: ${checkoutOrderId}`,
      `Amount: PHP ${totals.total.toFixed(2)}`,
      `Delivery: ${selectedDelivery()}`,
      'Payment method: GCash'
    ].join('\n');
  }
  function drawOrderQr() {
    const target = $('#orderQrCode');
    if (!target) return;
    const payload = paymentPayload();
    target.innerHTML = '';
    if (window.QRCode) {
      new QRCode(target, { text:payload, width:190, height:190, colorDark:'#2C2520', colorLight:'#FFFFFF', correctLevel:QRCode.CorrectLevel.M });
    } else {
      const image = document.createElement('img');
      image.alt = 'Scannable order information QR code';
      image.width = 190;
      image.height = 190;
      image.onerror = () => { target.textContent = 'QR image could not be loaded. Please check your internet connection and reopen the payment section.'; };
      image.src = `https://api.qrserver.com/v1/create-qr-code/?size=190x190&margin=8&data=${encodeURIComponent(payload)}`;
      target.appendChild(image);
    }
  }
  function updatePaymentFields() {
    const method = selectedPayment();
    const holder = $('#paymentFields');
    if (!holder) return;
    if (method === 'GCash') {
      holder.innerHTML = `<div class="order-qr-panel"><div id="orderQrCode" class="order-qr-code"></div><div><strong>Hearth & Haven order QR</strong><p>Scan to view this order's reference, amount, and delivery choice.</p><small>${safe(checkoutOrderId || '')}</small></div></div><div class="form-field"><label for="paymentReference">GCash payment reference *</label><input id="paymentReference" name="paymentReference" required minlength="6" maxlength="32" placeholder="Enter your payment reference" /></div>`;
      drawOrderQr();
    } else if (method === 'Card') {
      holder.innerHTML = `<div class="form-field"><label for="paymentReference">Card transaction reference *</label><input id="paymentReference" name="paymentReference" required minlength="6" maxlength="32" placeholder="Enter your transaction reference" /></div>`;
    } else if (method === 'Bank Transfer') {
      holder.innerHTML = `<div class="form-field"><label for="paymentReference">Bank transfer reference *</label><input id="paymentReference" name="paymentReference" required minlength="6" maxlength="32" placeholder="Enter your transfer reference" /></div>`;
    } else {
      holder.innerHTML = `<p>Payment is due when your order arrives. Cash on Delivery is available only for order totals below ₱15,000.</p>`;
    }
  }
  function placeOrder(event) {
    event.preventDefault();
    if (checkoutSubmitting) return;
    const form = $('#checkoutForm');
    const button = $('#placeOrderButton');
    const delivery = selectedDelivery();
    const payment = selectedPayment();
    if (delivery === 'express' && cartHasBulkyItems()) { showToast('Express delivery is only available for small decor parcels.'); return; }
    const totals = totalFor(delivery);
    if (payment === 'COD' && totals.total >= 15000) { showToast('COD is available only for orders under ₱15,000.'); return; }
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const user = getCurrentUser();
    if (!user || !cart.length) { showToast('Your session or cart has changed. Please try again.'); closeModals(); return; }
    // Re-check every item's current stock just before creating the order.
    const lines = cartLines();
    for (const line of lines) {
      const freshProduct = getProduct(line.product.id);
      if (!freshProduct || freshProduct.stock < line.qty) { showToast(`${line.product.name} no longer has enough stock. Please review your bag.`); return; }
    }
    checkoutSubmitting = true;
    button.disabled = true;
    button.textContent = 'Placing order…';
    const details = {
      name:$('#checkoutName').value.trim(), phone:$('#checkoutPhone').value.trim(), email:$('#checkoutEmail').value.trim(),
      address:$('#checkoutAddress').value.trim(), city:$('#checkoutCity').value.trim(), notes:$('#checkoutNotes').value.trim()
    };
    const date = new Date();
    const orderId = checkoutOrderId || makeOrderId();
    const paymentReference = payment === 'COD' ? '' : ($('#paymentReference')?.value.trim() || '');
    const order = {
      id:orderId, userId:user.id, customer:details, items:lines.map(line => ({ id:line.product.id, name:line.product.name, sku:line.product.id, price:line.product.price, qty:line.qty, variant:line.options, image:line.product.image })),
      subtotal:totals.subtotal, discount:totals.discount, promo:activePromo?.code || '', shipping:totals.shipping, total:totals.total,
      delivery, deliveryLabel:delivery === 'standard' ? 'Standard delivery' : delivery === 'express' ? 'Express delivery' : 'Store pickup',
      payment, paymentLabel:payment === 'COD' ? 'Cash on Delivery' : payment,
      paymentReference, paymentStatus:payment === 'COD' ? 'Pay on delivery' : 'Awaiting payment verification', status:'Pending', createdAt:date.toISOString(), notes:details.notes
    };
    // Keep the latest delivery details on the customer's account.
    const allUsers = HHStore.getUsers();
    const userIndex = allUsers.findIndex(item => item.id === user.id);
    if (userIndex >= 0) { allUsers[userIndex].savedShipping = { phone:details.phone, address:details.address, city:details.city }; HHStore.saveUsers(allUsers); }
    // Recheck and deduct stock together within this browser session.
    lines.forEach(line => { const p = getProduct(line.product.id); p.stock -= line.qty; });
    persistProducts();
    const orders = HHStore.getOrders();
    orders.push(order);
    HHStore.saveOrders(orders);
    if (activePromo?.code === 'COZY10') {
      const used = HHStore.getWelcomeUsed();
      if (!used.includes(user.id)) used.push(user.id);
      HHStore.saveWelcomeUsed(used);
    }
    cart = [];
    activePromo = null;
    persistCart();
    renderFeatured();
    checkoutSubmitting = false;
    checkoutOrderId = null;
    showConfirmation(order);
  }
  function showConfirmation(order) {
    $('#confirmationContent').innerHTML = `<div class="confirmation-mark">✓</div><p class="eyebrow">A NEW CHAPTER AT HOME</p><h2>Order received.</h2><p>Thank you, ${safe(order.customer.name.split(' ')[0])}. Your order reference has been created.</p><div class="order-reference"><small>Order reference</small><strong>${safe(order.id)}</strong></div><p>${safe(order.deliveryLabel)} · ${safe(order.paymentLabel)}<br/>Status: <strong>${safe(order.status)}</strong></p><p style="font-size:10px">Total: <strong>${money(order.total)}</strong></p><div class="confirmation-actions"><button class="button button-primary" data-action="print-order" data-id="${safe(order.id)}">Print receipt</button><button class="button button-outline" id="confirmationOrdersButton">View my orders</button></div>`;
    openModal('#confirmationModal');
    $('#confirmationOrdersButton').addEventListener('click', () => { closeModals(); setPage('orders'); });
  }
  function receiptHtml(order) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Receipt ${safe(order.id)}</title><style>body{font-family:Arial,sans-serif;color:#2c2520;padding:34px;max-width:720px;margin:auto}h1{font-family:Georgia,serif;font-size:30px;margin-bottom:3px}p{font-size:12px;line-height:1.6}.muted{color:#756b61}.ref{padding:12px;background:#f1e9de;margin:20px 0}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{text-align:left;padding:10px 6px;border-bottom:1px solid #ddd;font-size:12px}th:last-child,td:last-child{text-align:right}.total{text-align:right;font-size:17px;font-weight:bold;margin-top:15px}.note{margin-top:35px;font-size:10px;color:#887d72}@media print{button{display:none}}</style></head><body><h1>Hearth &amp; Haven</h1><p class="muted">Furniture &amp; Decor · Warm pieces for lived-in spaces.</p><div class="ref"><strong>Receipt / ${safe(order.id)}</strong><br><span class="muted">${new Date(order.createdAt).toLocaleString('en-PH')}</span></div><p><strong>Customer:</strong> ${safe(order.customer.name)}<br><strong>Contact:</strong> ${safe(order.customer.phone)} · ${safe(order.customer.email)}<br><strong>Address:</strong> ${safe(order.customer.address)}, ${safe(order.customer.city)}<br><strong>Delivery:</strong> ${safe(order.deliveryLabel)}<br><strong>Payment:</strong> ${safe(order.paymentLabel)}<br><strong>Status:</strong> ${safe(order.status)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${order.items.map(item=>`<tr><td>${safe(item.name)}${item.variant?`<br><span class="muted">${safe(item.variant)}</span>`:''}</td><td>${item.qty}</td><td>${money(item.price)}</td><td>${money(item.price*item.qty)}</td></tr>`).join('')}</tbody></table><p>Subtotal: ${money(order.subtotal)}<br>Discount (${safe(order.promo || 'none')}): − ${money(order.discount)}<br>Shipping: ${money(order.shipping)}</p><div class="total">Total: ${money(order.total)}</div><p class="note">Thank you for choosing Hearth &amp; Haven.</p><script>window.onload=()=>window.print();<\/script></body></html>`;
  }
  function printOrder(id) {
    const order = HHStore.getOrders().find(item => item.id === id);
    if (!order) { showToast('Receipt could not be found.'); return; }
    const printWindow = window.open('', '_blank', 'width=800,height=700');
    if (!printWindow) { showToast('Please allow pop-ups to print your receipt.'); return; }
    printWindow.document.open();
    printWindow.document.write(receiptHtml(order));
    printWindow.document.close();
  }
  function cancelOrder(id) {
    const orders = HHStore.getOrders();
    const order = orders.find(item => item.id === id);
    const user = getCurrentUser();
    if (!order || !user || order.userId !== user.id) return;
    if (!['Pending','Processing'].includes(order.status)) { showToast('This order can no longer be cancelled.'); return; }
    if (!window.confirm(`Cancel order ${id}?`)) return;
    order.status = 'Cancelled';
    if (!order.stockRestored) {
      order.items.forEach(item => { const product = getProduct(item.id); if (product) product.stock += item.qty; });
      order.stockRestored = true;
      persistProducts();
    }
    HHStore.saveOrders(orders);
    renderOrders();
    renderFeatured();
    showToast('Your order has been cancelled and the items are back in stock.');
  }
  function renderAdmin() {
    const user = getCurrentUser();
    if (!user || user.role !== 'admin') {
      $('#adminContent').innerHTML = `<div class="empty-state"><span>⌂</span><h3>Manager access only.</h3><p>Sign in with a store manager account to manage the collection.</p><button class="button button-primary" data-nav="account">Go to sign in</button></div>`;
      return;
    }
    const orders = HHStore.getOrders().slice().sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt));
    const lowStock = products.filter(p => p.stock <= 3).length;
    $('#adminContent').innerHTML = `<div class="admin-welcome"><div><h2>Good day, manager.</h2><p style="color:var(--muted);font-size:10px;margin:5px 0 0">Here is a look at how the store is doing.</p></div><button class="small-button" data-action="logout">Sign out</button></div><div class="admin-stats"><div class="stat-card"><small>Products in catalog</small><strong>${products.length}</strong></div><div class="stat-card"><small>Low / out of stock</small><strong>${lowStock}</strong></div><div class="stat-card"><small>Orders received</small><strong>${orders.length}</strong></div></div><div class="admin-tabs"><button class="admin-tab ${adminTab==='products'?'active':''}" data-action="admin-tab" data-tab="products">Products & inventory</button><button class="admin-tab ${adminTab==='orders'?'active':''}" data-action="admin-tab" data-tab="orders">Customer orders</button></div><div id="adminPanel" class="admin-panel">${adminTab==='products' ? renderAdminProducts() : renderAdminOrders(orders)}</div>`;
  }
  function renderAdminProducts() {
    const editing = editProductId ? getProduct(editProductId) : null;
    const p = editing || {name:'',id:'',price:'',category:'Living Room',material:'Wood',style:'Organic Modern',stock:1,type:'small',color:'Natural',image:'',description:''};
    return `<h3>${editing ? 'Edit a piece' : 'Add a new piece'}</h3><form id="adminProductForm"><div class="admin-form-grid"><div class="form-field span-2"><label for="adminProductName">Product name *</label><input id="adminProductName" required value="${safe(p.name)}" placeholder="Product name" /></div><div class="form-field"><label for="adminProductPrice">Price (₱) *</label><input id="adminProductPrice" type="number" min="1" step="1" required value="${safe(p.price)}" /></div><div class="form-field"><label for="adminProductCategory">Category *</label><select id="adminProductCategory"><option ${p.category==='Living Room'?'selected':''}>Living Room</option><option ${p.category==='Bedroom'?'selected':''}>Bedroom</option><option ${p.category==='Dining Room'?'selected':''}>Dining Room</option><option ${p.category==='Home Office'?'selected':''}>Home Office</option><option ${p.category==='Lighting'?'selected':''}>Lighting</option><option ${p.category==='Home Decor'?'selected':''}>Home Decor</option></select></div><div class="form-field"><label for="adminProductMaterial">Material *</label><select id="adminProductMaterial">${['Wood','Fabric','Metal','Ceramic','Glass','Rattan'].map(m=>`<option ${p.material===m?'selected':''}>${m}</option>`).join('')}</select></div><div class="form-field"><label for="adminProductStyle">Style</label><input id="adminProductStyle" value="${safe(p.style || 'Organic Modern')}" placeholder="e.g. Scandinavian, Japandi" /></div><div class="form-field"><label for="adminProductColor">Color / finish</label><input id="adminProductColor" value="${safe(p.color)}" /></div><div class="form-field"><label for="adminProductStock">Stock quantity *</label><input id="adminProductStock" type="number" min="0" step="1" required value="${safe(p.stock)}" /></div><div class="form-field"><label for="adminProductType">Shipping type</label><select id="adminProductType"><option value="small" ${p.type==='small'?'selected':''}>Small parcel</option><option value="bulky" ${p.type==='bulky'?'selected':''}>Bulky furniture</option></select></div><div class="form-field span-2"><label for="adminProductImage">Image URL *</label><input id="adminProductImage" type="url" required value="${safe(p.image)}" placeholder="https://..." /></div><div class="form-field span-2"><label for="adminProductDescription">Description</label><input id="adminProductDescription" value="${safe(p.description)}" placeholder="Short product description" /></div></div><button class="button button-primary" type="submit">${editing ? 'Save product changes' : 'Add product'} <span>→</span></button>${editing ? '<button type="button" class="small-button" id="cancelEditProduct">Cancel edit</button>' : ''}</form><div style="height:1px;background:var(--line);margin:24px 0"></div><h3>Product inventory</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Availability</th><th>Actions</th></tr></thead><tbody>${products.map(product=>`<tr><td><div class="admin-product-cell"><img src="${safe(product.image)}" alt="${safe(product.name)}" loading="lazy" onerror="this.onerror=null;this.src='assets/product-placeholder.svg'"/><div><strong>${safe(product.name)}</strong><br><span>${safe(product.id)}</span></div></div></td><td>${safe(product.category)}</td><td>${money(product.price)}</td><td><input type="number" min="0" step="1" value="${product.stock}" aria-label="Stock for ${safe(product.name)}" data-stock-id="${safe(product.id)}" /></td><td>${stockState(product).label}</td><td><div style="display:flex;gap:5px"><button class="small-button" data-action="save-stock" data-id="${safe(product.id)}">Save</button><button class="small-button" data-action="edit-product" data-id="${safe(product.id)}">Edit</button><button class="small-button" data-action="delete-product" data-id="${safe(product.id)}">Delete</button></div></td></tr>`).join('')}</tbody></table></div>`;
  }
  function renderAdminOrders(orders) {
    if (!orders.length) return '<h3>Customer orders</h3><p style="color:var(--muted);font-size:10px">No orders have been placed yet.</p>';
    const statuses = ['Pending','Processing','Shipped','Ready for Pickup','Delivered','Cancelled'];
    return `<h3>Customer orders</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th><th>Receipt</th></tr></thead><tbody>${orders.map(order=>`<tr><td><strong>${safe(order.id)}</strong><br><span>${safe(order.deliveryLabel)}</span></td><td>${safe(order.customer.name)}<br><span>${safe(order.customer.email)}</span></td><td>${new Date(order.createdAt).toLocaleDateString('en-PH')}</td><td>${money(order.total)}</td><td><select data-order-status="${safe(order.id)}" aria-label="Status for ${safe(order.id)}">${statuses.map(status=>`<option ${order.status===status?'selected':''}>${status}</option>`).join('')}</select></td><td><button class="small-button" data-action="print-order" data-id="${safe(order.id)}">Print</button></td></tr>`).join('')}</tbody></table></div>`;
  }
  function saveAdminProduct(event) {
    event.preventDefault();
    const name = $('#adminProductName').value.trim();
    const price = Number($('#adminProductPrice').value);
    const stock = Number($('#adminProductStock').value);
    const image = $('#adminProductImage').value.trim();
    if (!name || !Number.isFinite(price) || price <= 0 || !Number.isInteger(stock) || stock < 0 || !image) { showToast('Check the product name, price, stock, and image URL.'); return; }
    const edit = editProductId ? getProduct(editProductId) : null;
    const product = {
      id:edit?.id || `HH-NEW-${Date.now().toString().slice(-7)}`, name, category:$('#adminProductCategory').value,
      price:Math.round(price), material:$('#adminProductMaterial').value, style:$('#adminProductStyle').value.trim() || 'Organic Modern', color:$('#adminProductColor').value.trim() || 'Natural', stock,
      type:$('#adminProductType').value, badge:'', isNew:true, description:$('#adminProductDescription').value.trim() || 'A thoughtful piece for your home.', image,
      options:{ Finish:[$('#adminProductColor').value.trim() || 'Natural'] }, featured:false
    };
    if (edit) products = products.map(p => p.id === edit.id ? product : p);
    else products.push(product);
    editProductId = null;
    persistProducts();
    renderAdmin();
    renderFeatured();
    showToast(edit ? 'Product details updated.' : 'New product added to the catalog.');
  }
  function saveStock(id) {
    const product = getProduct(id);
    const input = $(`[data-stock-id="${CSS.escape(id)}"]`);
    const stock = Number(input?.value);
    if (!product || !Number.isInteger(stock) || stock < 0) { showToast('Stock must be a whole number of zero or more.'); return; }
    product.stock = stock;
    persistProducts();
    renderAdmin(); renderFeatured();
    showToast('Stock level updated.');
  }
  function deleteProduct(id) {
    const product = getProduct(id);
    if (!product) return;
    if (!window.confirm(`Delete ${product.name} from the catalog?`)) return;
    products = products.filter(item => item.id !== id);
    cart = cart.filter(line => line.productId !== id);
    persistProducts(); persistCart(); renderAdmin(); renderFeatured();
    showToast('Product removed from the catalog.');
  }
  function changeOrderStatus(id, status) {
    const orders = HHStore.getOrders();
    const order = orders.find(item => item.id === id);
    if (!order) return;
    if (status === 'Cancelled' && order.status !== 'Cancelled' && !order.stockRestored) {
      order.items.forEach(item => { const product = getProduct(item.id); if (product) product.stock += item.qty; });
      order.stockRestored = true;
      persistProducts();
    }
    if (order.status === 'Cancelled' && status !== 'Cancelled' && order.stockRestored) {
      const canRestock = order.items.every(item => { const product = getProduct(item.id); return !product || product.stock >= item.qty; });
      if (!canRestock) { showToast('Not enough stock to reactivate this cancelled order.'); renderAdmin(); return; }
      order.items.forEach(item => { const product = getProduct(item.id); if (product) product.stock -= item.qty; });
      order.stockRestored = false;
      persistProducts();
    }
    order.status = status;
    HHStore.saveOrders(orders);
    showToast(`Order ${id} updated to ${status}.`);
    renderAdmin();
    renderFeatured();
  }

  const HERO_SLIDES = [
    { src:'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=88', alt:'Warm organic modern living room with a sofa, coffee table and natural textures', title:'THE SLOW LIVING EDIT' },
    { src:'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1600&q=88', alt:'Calm bedroom with soft neutral bedding and warm wood furniture', title:'A QUIETER KIND OF REST' },
    { src:'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1600&q=88', alt:'Bright dining space with a natural wood table and comfortable chairs', title:'MADE TO GATHER' },
    { src:'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1600&q=88', alt:'Thoughtful home decor with warm natural finishes and soft details', title:'THE FINISHING TOUCHES' }
  ];
  function renderHeroSlide(index) {
    const image = $('#heroImage');
    const slide = HERO_SLIDES[index];
    if (!image || !slide) return;
    image.classList.add('is-changing');
    const nextImage = new Image();
    nextImage.onload = () => {
      image.src = slide.src;
      image.alt = slide.alt;
      image.classList.remove('is-changing');
    };
    nextImage.onerror = () => {
      image.src = 'assets/product-placeholder.svg';
      image.alt = 'Hearth & Haven interior image';
      image.classList.remove('is-changing');
    };
    nextImage.src = slide.src;
    $('#heroSlideTitle').textContent = slide.title;
    $('#heroSlideCount').textContent = `${String(index + 1).padStart(2,'0')} / ${String(HERO_SLIDES.length).padStart(2,'0')}`;
    $('#heroDots').innerHTML = HERO_SLIDES.map((item,i) => `<button class="hero-dot ${i === index ? 'active' : ''}" type="button" data-hero-slide="${i}" aria-label="Show slide ${i + 1}" aria-pressed="${i === index}"></button>`).join('');
  }
  function stopHeroTimer() {
    if (heroTimer) clearInterval(heroTimer);
    heroTimer = null;
  }
  function startHeroTimer() {
    stopHeroTimer();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    heroTimer = setInterval(() => {
      heroIndex = (heroIndex + 1) % HERO_SLIDES.length;
      renderHeroSlide(heroIndex);
    }, 6500);
  }
  function initHeroCarousel() {
    if (!$('#heroCarousel')) return;
    renderHeroSlide(heroIndex);
    $('#heroPrev').addEventListener('click', () => {
      heroIndex = (heroIndex - 1 + HERO_SLIDES.length) % HERO_SLIDES.length;
      renderHeroSlide(heroIndex);
      startHeroTimer();
    });
    $('#heroNext').addEventListener('click', () => {
      heroIndex = (heroIndex + 1) % HERO_SLIDES.length;
      renderHeroSlide(heroIndex);
      startHeroTimer();
    });
    $('#heroDots').addEventListener('click', event => {
      const dot = event.target.closest('[data-hero-slide]');
      if (!dot) return;
      heroIndex = Number(dot.dataset.heroSlide);
      renderHeroSlide(heroIndex);
      startHeroTimer();
    });
    $('#heroCarousel').addEventListener('mouseenter', stopHeroTimer);
    $('#heroCarousel').addEventListener('mouseleave', startHeroTimer);
    $('#heroCarousel').addEventListener('focusin', stopHeroTimer);
    $('#heroCarousel').addEventListener('focusout', event => {
      if (!$('#heroCarousel').contains(event.relatedTarget)) startHeroTimer();
    });
    document.addEventListener('visibilitychange', () => document.hidden ? stopHeroTimer() : startHeroTimer());
    startHeroTimer();
  }

  // Navigation and shared UI events.

  // Navigation and shared UI events.
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closeCart();
      closeModals();
    }
  });

  document.addEventListener('click', event => {
    const nav = event.target.closest('[data-nav]');
    const categoryNav = event.target.closest('[data-category-nav]');
    const action = event.target.closest('[data-action]');
    const scrollButton = event.target.closest('[data-scroll]');

    // Explore Our Rooms button.
    if (scrollButton) {
      const targetId = scrollButton.dataset.scroll;
      const targetSection = document.getElementById(targetId);

      if (targetSection) {
        targetSection.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
      }
      return;
    }

    // Main navigation.
    if (nav) {
      event.preventDefault();

      if (nav.dataset.nav === 'shop') {
        navigateShopAll();
      } else {
        setPage(nav.dataset.nav);
      }
      return;
    }

    // Room category navigation.
    if (categoryNav) {
      event.preventDefault();
      setCategory(categoryNav.dataset.categoryNav);
      return;
    }

    if (event.target.closest('#cartButton')) {
      openCart();
      return;
    }

    if (event.target.closest('#accountButton')) {
      setPage('account');
      return;
    }

    if (
      event.target.closest('#closeCartButton') ||
      event.target.id === 'overlay'
    ) {
      closeCart();
      return;
    }

    if (event.target.closest('[data-close-modal]')) {
      closeModals();
      return;
    }

    if (event.target.closest('#checkoutButton')) {
      checkoutStart();
      return;
    }

    if (
      event.target.closest('#logoutButton') ||
      action?.dataset.action === 'logout'
    ) {
      logout();
      return;
    }

    if (
      event.target.closest('#detailQtyMinus') ||
      event.target.closest('#detailQtyPlus')
    ) {
      return;
    }

    if (event.target.closest('#cancelEditProduct')) {
      editProductId = null;
      renderAdmin();
      return;
    }

    if (event.target.closest('#footerAdminButton')) {
      setPage('admin');
      return;
    }

    if (event.target.closest('#mobileMenuButton')) {
      const open = $('#mainNav').classList.toggle('open');
      $('#mobileMenuButton').setAttribute(
        'aria-expanded',
        String(open)
      );
      return;
    }

    if (event.target.closest('#confirmationOrdersButton')) {
      return;
    }

    if (!action) return;

    const id = action.dataset.id;

    switch (action.dataset.action) {
      case 'open-details':
        openProductDetails(id);
        break;

      case 'quick-add':
        addToCart(id, 1, getProduct(id)?.color || '');
        break;

      case 'qty-change':
        changeCartQuantity(id, Number(action.dataset.delta));
        break;

      case 'remove-cart':
        removeCartItem(id);
        break;

      case 'remove-promo':
        activePromo = null;
        renderCart();
        showToast('Promo code removed.');
        break;

      case 'print-order':
        printOrder(id);
        break;

      case 'cancel-order':
        cancelOrder(id);
        break;

      case 'admin-tab':
        adminTab = action.dataset.tab;
        editProductId = null;
        renderAdmin();
        break;

      case 'save-stock':
        saveStock(id);
        break;

      case 'edit-product':
        editProductId = id;
        renderAdmin();
        $('#adminProductName')?.focus();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;

      case 'delete-product':
        deleteProduct(id);
        break;
    }
  });
  document.addEventListener('change', event => {
    if (event.target.matches('#categoryFilter,#materialFilter,#sortFilter,#inStockFilter')) renderShop();
    if (event.target.matches('[data-order-status]')) changeOrderStatus(event.target.dataset.orderStatus,event.target.value);
  });
  let synchronizingSearch = false;
  function syncSearch(source) {
    if (synchronizingSearch) return;
    synchronizingSearch = true;
    const value = source.value;
    const other = source.id === 'headerSearch' ? $('#shopSearch') : $('#headerSearch');
    other.value = value; // Copy the full current value, including an empty string from the clear control.
    synchronizingSearch = false;
    if (source.id === 'headerSearch' && value.trim() && currentPage !== 'shop') {
      // Open the shop without stealing focus; keep typing in the header search field.
      setPage('shop', false);
      return;
    }
    if (currentPage === 'shop') renderShop();
  }
  $('#shopSearch').addEventListener('input', event => syncSearch(event.target));
  $('#shopSearch').addEventListener('search', event => syncSearch(event.target));
  $('#headerSearch').addEventListener('input', event => syncSearch(event.target));
  $('#headerSearch').addEventListener('search', event => syncSearch(event.target));
  $('#headerSearch').addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      if (currentPage !== 'shop') setPage('shop');
      $('#shopSearch').value = $('#headerSearch').value;
      $('#shopSearch').focus({ preventScroll:true });
      renderShop();
    }
  });
  $('#clearFiltersButton').addEventListener('click', () => {
    $('#shopSearch').value = ''; $('#headerSearch').value = ''; $('#categoryFilter').value = 'All'; $('#materialFilter').value = 'All'; $('#sortFilter').value = 'featured'; $('#inStockFilter').checked = false; renderShop();
  });
  $('#newsletterForm').addEventListener('submit', event => {
    event.preventDefault();
    const email = $('#newsletterEmail').value.trim().toLowerCase();
    if (!email) return;
    try {
      const subscribers = JSON.parse(localStorage.getItem('hh_newsletter_subscribers') || '[]');
      if (!subscribers.includes(email)) subscribers.push(email);
      localStorage.setItem('hh_newsletter_subscribers', JSON.stringify(subscribers));
      $('#newsletterForm').reset();
      showToast('Thanks for your interest in Hearth & Haven.');
    } catch (error) { showToast('We could not save your sign-up. Please try again.'); }
  });
  $('#accountContent').addEventListener('submit', event => {
    if (event.target.id === 'loginForm') login(event);
    if (event.target.id === 'registerForm') register(event);
  });
  $('#adminContent').addEventListener('submit', event => { if (event.target.id === 'adminProductForm') saveAdminProduct(event); });

  // Initial setup.
  $('#currentYear').textContent = new Date().getFullYear();
  (async () => {
    try { await prepareAccounts(); }
    catch (error) { console.warn('Account preparation failed:', error); }
    if (session && !getCurrentUser()) { session = null; HHStore.saveSession(null); }
    persistCart();
    renderFeatured();
    renderCart();
    setPage('home');
    initHeroCarousel();
  })();
})();
