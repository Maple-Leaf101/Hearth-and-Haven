/* Browser persistence helpers for the storefront. */
(function () {
  const CATALOG_VERSION = '5';
  const KEYS = {
    products:'hh_products_v1', cart:'hh_cart_v1', users:'hh_users_v1',
    session:'hh_session_v1', orders:'hh_orders_v1', welcome:'hh_welcome_used_v1',
    catalogVersion:'hh_catalog_version'
  };
  function read(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      console.warn('Could not read saved store data:', error);
      return fallback;
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn('Could not save store data:', error);
      return false;
    }
  }
  function getProducts() {
    const saved = read(KEYS.products, null);
    const version = read(KEYS.catalogVersion, '0');
    if (!Array.isArray(saved)) {
      const fresh = window.HH_SEED_PRODUCTS.map(product => ({...product, options:{...product.options}}));
      write(KEYS.products, fresh);
      write(KEYS.catalogVersion, CATALOG_VERSION);
      return fresh;
    }
    if (version !== CATALOG_VERSION) {
      const migrated = window.HH_SEED_PRODUCTS.map(seed => {
        const previous = saved.find(product => product.id === seed.id);
        if (!previous) return {...seed, options:{...seed.options}};
        return {
          ...seed,
          ...previous,
          // Keep manager stock adjustments while refreshing catalog copy and photography.
          name:seed.name,
          category:seed.category,
          material:seed.material,
          description:seed.description,
          image:seed.image,
          options:{...seed.options},
          stock:Number.isInteger(Number(previous.stock)) ? Math.max(0, Number(previous.stock)) : seed.stock
        };
      });
      // Preserve additional products created by the store manager.
      saved.filter(product => !window.HH_SEED_PRODUCTS.some(seed => seed.id === product.id)).forEach(product => migrated.push(product));
      write(KEYS.products, migrated);
      write(KEYS.catalogVersion, CATALOG_VERSION);
      return migrated;
    }
    return saved;
  }
  window.HHStore = {
    keys:KEYS,
    getProducts,
    saveProducts(value) { return write(KEYS.products, value); },
    getCart() { return read(KEYS.cart, []); },
    saveCart(value) { return write(KEYS.cart, value); },
    getUsers() { return read(KEYS.users, []); },
    saveUsers(value) { return write(KEYS.users, value); },
    getSession() { return read(KEYS.session, null); },
    saveSession(value) { return write(KEYS.session, value); },
    getOrders() { return read(KEYS.orders, []); },
    saveOrders(value) { return write(KEYS.orders, value); },
    getWelcomeUsed() { return read(KEYS.welcome, []); },
    saveWelcomeUsed(value) { return write(KEYS.welcome, value); },
    resetAll() { Object.values(KEYS).forEach(key => localStorage.removeItem(key)); }
  };
})();
