// Shared bootstrap: Firebase init, auth, user profile, active-company context,
// top-level nav, and the company-settings modal. quotes.js and oa.js register
// callbacks here rather than touching Firebase directly.
(function (global) {
  const COMPANIES = [
    // Zambian companies: new quotes/acknowledgements/POs default to Zambia's 16% VAT.
    { id: 'chemsol-limited', label: 'Chemsol Limited', defaultVatPercent: 16 },
    { id: 'chemsol-scientific', label: 'Chemsol Scientific', defaultVatPercent: 16 },
    { id: 'labmall-scientific', label: 'Labmall Scientific', defaultVatPercent: 16 },
    // South African company: new quotes/acknowledgements/POs default to Rand, its PO and
    // report valuations are in Rand, and new documents default to SA's 15% VAT.
    { id: 'innoveyt', label: 'Innoveyt (Pty) Ltd', baseCurrency: 'ZAR', defaultVatPercent: 15 }
  ];
  const ACTIVE_COMPANY_KEY = 'sales-suite-active-company-v1';

  const el = (id) => document.getElementById(id);

  const loginScreen = el('loginScreen');
  const loginForm = el('loginForm');
  const loginEmailInput = el('loginEmailInput');
  const loginPasswordInput = el('loginPasswordInput');
  const loginErrorText = el('loginErrorText');
  const loginSubmitBtn = el('loginSubmitBtn');

  const gateScreen = el('gateScreen');
  const gateMessageText = el('gateMessageText');
  const gateSignOutBtn = el('gateSignOutBtn');

  const appShell = el('appShell');
  const topBarUserText = el('topBarUserText');
  const companySwitcherWrap = el('companySwitcherWrap');
  const companySwitcherSelect = el('companySwitcherSelect');
  const settingsBtn = el('settingsBtn');
  const signOutBtn = el('signOutBtn');

  const navDashboardBtn = el('navDashboardBtn');
  const navQuotesBtn = el('navQuotesBtn');
  const navAcknowledgementsBtn = el('navAcknowledgementsBtn');
  const navCatalogBtn = el('navCatalogBtn');
  const navCustomersBtn = el('navCustomersBtn');
  const navSuppliersBtn = el('navSuppliersBtn');
  const navPurchaseOrdersBtn = el('navPurchaseOrdersBtn');
  const navReportsBtn = el('navReportsBtn');
  const dashboardSection = el('dashboardSection');
  const quotesSection = el('quotesSection');
  const acknowledgementsSection = el('acknowledgementsSection');
  const catalogSection = el('catalogSection');
  const customersSection = el('customersSection');
  const suppliersSection = el('suppliersSection');
  const purchaseOrdersSection = el('purchaseOrdersSection');
  const reportsSection = el('reportsSection');
  const dashboardGreetingText = el('dashboardGreetingText');
  const dashboardGrid = document.querySelector('.dashboard-grid');

  const settingsModal = el('settingsModal');
  const settingsModalClose = el('settingsModalClose');
  const companyNameInput = el('companyNameInput');
  const companyAddressInput = el('companyAddressInput');
  const companyPhoneInput = el('companyPhoneInput');
  const companyEmailInput = el('companyEmailInput');
  const companyTaxIdInput = el('companyTaxIdInput');
  const companyBrandColorInput = el('companyBrandColorInput');
  const companyLogoInput = el('companyLogoInput');
  const companyLogoPreview = el('companyLogoPreview');
  const companyLogoRemoveBtn = el('companyLogoRemoveBtn');
  const companySaleConditionsInput = el('companySaleConditionsInput');
  const companyOaNotesInput = el('companyOaNotesInput');
  const saveSettingsBtn = el('saveSettingsBtn');
  const settingsStatusText = el('settingsStatusText');
  let pendingLogoDataUrl = undefined; // undefined = unchanged, null = removed, string = new upload

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // Sensible defaults for the boilerplate sections on exported PDFs — shown pre-filled
  // in Settings (so staff can see and edit them) and used as a fallback if a company
  // hasn't customized them yet, so every document carries them even before anyone
  // opens Settings.
  function defaultSaleConditions(companyName) {
    const name = companyName || 'the Company';
    return [
      '1. This quotation is valid for 30 days from the date of issue, unless a different validity date is stated above.',
      '2. Prices are quoted in the currency shown and exclude VAT unless otherwise stated; VAT is applied at the prevailing statutory rate.',
      '3. This quotation does not constitute a binding order. An order is confirmed only once we issue a written Order Acknowledgement.',
      '4. Delivery lead times are estimates only and commence from the date of order confirmation.',
      '5. Special-order and imported items may not be cancelled, amended, or returned once an order has been confirmed.',
      '6. Goods remain the property of ' + name + ' until paid for in full.'
    ].join('\n');
  }

  // Sampled from each company's actual logo (Quotation template/*.xlsm embedded images) —
  // Chemsol Limited's mark is a deep purple (not the flat blue used before), Chemsol
  // Scientific's is a dark green, Labmall Scientific's is blue.
  const DEFAULT_BRAND_COLORS = {
    'chemsol-limited': '#412D73',
    'chemsol-scientific': '#17493C',
    'labmall-scientific': '#1F3E78',
    'innoveyt': '#3580BD'
  };
  function defaultBrandColor(companyId) {
    return DEFAULT_BRAND_COLORS[companyId] || '#27376C';
  }

  // Letterhead used until someone saves their own in Settings — a newly added company has
  // no companies/{id} document yet, so PDFs would otherwise carry only the company name.
  const DEFAULT_LETTERHEADS = {
    'innoveyt': {
      name: 'Innoveyt (Pty) Ltd',
      address: ['4th Floor', '96 Rivonia Road', 'Sandton, 2196', 'South Africa'].join(String.fromCharCode(10)),
      phone: '+27 82 750 3160',
      email: 'info@innoveyt.co.za',
      taxId: 'Co Reg. 2016/167511/07 | VAT No. 4310279049'
    }
  };
  function defaultLetterhead(companyId) {
    return DEFAULT_LETTERHEADS[companyId] || {};
  }

  function companyConfig(companyId) {
    return COMPANIES.find((c) => c.id === (companyId || state.activeCompanyId)) || {};
  }
  // The currency new documents default to, and that PO / report valuations are in.
  function baseCurrency(companyId) {
    return companyConfig(companyId).baseCurrency || 'ZMW';
  }
  function defaultVatPercent(companyId) {
    return companyConfig(companyId).defaultVatPercent || 0;
  }

  function defaultOaNotes() {
    return [
      '1. Please check the product descriptions, quantities, prices and delivery details above carefully.',
      '2. If we do not receive written notice of any discrepancy within 48 hours of the date of this Acknowledgement, the order will be treated as confirmed and correct in every respect.',
      '3. Once confirmed, special-order and imported items cannot be cancelled, amended or returned.',
      '4. Lead times quoted are estimates and may be affected by supplier or freight delays outside our control.',
      '5. Please quote the Acknowledgement Number above in all correspondence relating to this order.'
    ].join('\n');
  }

  const state = {
    auth: null,
    db: null,
    configured: false,
    user: null,        // { uid, email }
    profile: null,      // { displayName, companyId, role }
    activeCompanyId: null,
    company: null,       // active company's letterhead doc data
    companyUnsub: null
  };

  const companyChangeCallbacks = [];
  function onCompanyChange(cb) { companyChangeCallbacks.push(cb); }

  // Each quotation / acknowledgement / PO belongs to one company, so switching company
  // throws away whatever is open in the editors. A module registers a check here that
  // returns a short description of its unsaved work (e.g. "Quotation Q-2026…"), or ''
  // when there is nothing to lose — and the switcher asks before discarding it.
  const beforeSwitchChecks = [];
  function onBeforeCompanySwitch(check) { beforeSwitchChecks.push(check); }

  function isAdmin() { return !!(state.profile && state.profile.role === 'admin'); }

  // Merges in per-company defaults (brand colour, sale conditions, standard OA notes)
  // for whatever the company doc hasn't customized yet — so PDFs look right (correct
  // brand colour, not just a generic one) even before anyone has opened Settings.
  function companyForPdf() {
    const c = Object.assign({}, state.company);
    const lh = defaultLetterhead(state.activeCompanyId);
    ['name', 'address', 'phone', 'email', 'taxId'].forEach((k) => { if (!c[k] && lh[k]) c[k] = lh[k]; });
    const label = c.name || companyLabel(state.activeCompanyId);
    if (!c.brandColor) c.brandColor = defaultBrandColor(state.activeCompanyId);
    if (!c.saleConditions) c.saleConditions = defaultSaleConditions(label);
    if (!c.oaStandardNotes) c.oaStandardNotes = defaultOaNotes();
    return c;
  }

  // ---------- Firebase init ----------
  function initFirebase() {
    if (typeof firebaseConfig === 'undefined' || !firebaseConfig.apiKey || firebaseConfig.apiKey.indexOf('YOUR_') === 0) {
      state.configured = false;
      showLogin('Sales Suite isn’t connected to Firebase yet. See SETUP.md to create a project and fill in firebase-config.js.');
      return;
    }
    state.configured = true;
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    state.auth = firebase.auth();
    state.db = firebase.firestore();
    // Queues writes locally (IndexedDB) so a dropped connection, a closed tab, or a
    // sleeping laptop between clicking Save and the server acknowledging it can no longer
    // lose the write silently — the SDK retries automatically once back online, even in a
    // later session. synchronizeTabs lets it work across multiple open tabs instead of
    // only the first one. If the browser doesn't support it, the app just falls back to
    // its previous behavior rather than failing to load.
    state.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
    state.auth.onAuthStateChanged(handleAuthChange);
  }

  function handleAuthChange(user) {
    if (!user) {
      state.user = null;
      state.profile = null;
      showLogin();
      return;
    }
    state.user = { uid: user.uid, email: user.email };
    state.db.collection('users').doc(user.uid).get()
      .then((doc) => {
        if (!doc.exists) {
          showGate('Your account (' + user.email + ') is signed in, but not yet set up. Ask your admin to add you — see SETUP.md.');
          return;
        }
        state.profile = doc.data();
        bootApp();
      })
      .catch(() => {
        showGate('Could not load your account profile. Check your connection and try reloading.');
      });
  }

  function bootApp() {
    const savedCompany = localStorage.getItem(ACTIVE_COMPANY_KEY);
    if (isAdmin()) {
      state.activeCompanyId = (savedCompany && COMPANIES.some((c) => c.id === savedCompany))
        ? savedCompany
        : COMPANIES[0].id;
    } else {
      state.activeCompanyId = state.profile.companyId;
    }
    showApp();
    renderTopBar();
    attachCompanyListener();
  }

  // ---------- view switching ----------
  function showLogin(message) {
    loginScreen.style.display = '';
    gateScreen.style.display = 'none';
    appShell.style.display = 'none';
    loginErrorText.classList.remove('show');
    if (message) {
      loginErrorText.textContent = message;
      loginErrorText.classList.add('show');
    }
  }

  function showGate(message) {
    loginScreen.style.display = 'none';
    appShell.style.display = 'none';
    gateScreen.style.display = '';
    gateMessageText.textContent = message;
  }

  function showApp() {
    loginScreen.style.display = 'none';
    gateScreen.style.display = 'none';
    appShell.style.display = '';
  }

  function renderTopBar() {
    const displayName = state.profile.displayName || state.user.email;
    topBarUserText.innerHTML = `<strong>${escapeHtml(displayName)}</strong>` +
      (isAdmin() ? ' <span class="badge admin">admin</span>' : '');
    const firstName = displayName.split(/\s+/)[0];
    dashboardGreetingText.textContent = 'Welcome back, ' + firstName;

    if (isAdmin()) {
      companySwitcherWrap.style.display = '';
      companySwitcherSelect.innerHTML = COMPANIES.map((c) =>
        `<option value="${c.id}" ${c.id === state.activeCompanyId ? 'selected' : ''}>${escapeHtml(c.label)}</option>`
      ).join('');
    } else {
      companySwitcherWrap.style.display = 'none';
    }
  }

  companySwitcherSelect.addEventListener('change', () => {
    const next = companySwitcherSelect.value;
    if (next === state.activeCompanyId) return;
    const unsaved = beforeSwitchChecks.map((check) => {
      try { return check(); } catch (e) { return ''; }
    }).filter(Boolean);
    if (unsaved.length && !confirm(
      'You have unsaved work for ' + companyLabel(state.activeCompanyId) + ':\n\n' +
      unsaved.map((u) => '  \u2022 ' + u).join('\n') +
      '\n\nEach document belongs to one company, so switching to ' + companyLabel(next) +
      ' will discard it. Switch anyway?\n\n(Press Cancel, then Save it first.)')) {
      companySwitcherSelect.value = state.activeCompanyId;
      return;
    }
    state.activeCompanyId = next;
    localStorage.setItem(ACTIVE_COMPANY_KEY, next);
    attachCompanyListener();
  });

  // ---------- active company letterhead ----------
  function attachCompanyListener() {
    if (state.companyUnsub) { state.companyUnsub(); state.companyUnsub = null; }
    const ref = state.db.collection('companies').doc(state.activeCompanyId);
    state.companyUnsub = ref.onSnapshot((doc) => {
      state.company = doc.exists ? doc.data() : { name: companyLabel(state.activeCompanyId) };
      renderBaseCurrencyLabels();
      companyChangeCallbacks.forEach((cb) => cb(state.activeCompanyId, state.company));
    }, () => {
      state.company = { name: companyLabel(state.activeCompanyId) };
      renderBaseCurrencyLabels();
      companyChangeCallbacks.forEach((cb) => cb(state.activeCompanyId, state.company));
    });
  }

  function renderBaseCurrencyLabels() {
    document.querySelectorAll('.base-ccy').forEach((n) => { n.textContent = baseCurrency(); });
  }

  function companyLabel(id) {
    const found = COMPANIES.find((c) => c.id === id);
    return found ? found.label : id;
  }

  // ---------- login form ----------
  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.configured) return;
    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;
    if (!email || !password) return;
    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = 'Signing in…';
    loginErrorText.classList.remove('show');
    state.auth.signInWithEmailAndPassword(email, password)
      .catch((err) => {
        loginErrorText.textContent = friendlyAuthError(err);
        loginErrorText.classList.add('show');
      })
      .finally(() => {
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.textContent = 'Sign in';
      });
  });

  function friendlyAuthError(err) {
    const code = err && err.code;
    if (code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
      return 'Incorrect email or password.';
    }
    if (code === 'auth/too-many-requests') return 'Too many attempts — try again in a moment.';
    if (code === 'auth/network-request-failed') return 'Network error — check your connection.';
    return 'Sign-in failed: ' + (err && err.message ? err.message : 'unknown error');
  }

  function doSignOut() {
    if (state.auth) state.auth.signOut();
  }
  signOutBtn.addEventListener('click', doSignOut);
  gateSignOutBtn.addEventListener('click', doSignOut);

  // ---------- top-level nav ----------
  function switchTopNav(view) {
    dashboardSection.style.display = view === 'dashboard' ? '' : 'none';
    quotesSection.style.display = view === 'quotes' ? '' : 'none';
    acknowledgementsSection.style.display = view === 'acknowledgements' ? '' : 'none';
    catalogSection.style.display = view === 'catalog' ? '' : 'none';
    customersSection.style.display = view === 'customers' ? '' : 'none';
    suppliersSection.style.display = view === 'suppliers' ? '' : 'none';
    purchaseOrdersSection.style.display = view === 'purchase-orders' ? '' : 'none';
    reportsSection.style.display = view === 'reports' ? '' : 'none';
    navDashboardBtn.classList.toggle('active', view === 'dashboard');
    navQuotesBtn.classList.toggle('active', view === 'quotes');
    navAcknowledgementsBtn.classList.toggle('active', view === 'acknowledgements');
    navCatalogBtn.classList.toggle('active', view === 'catalog');
    navCustomersBtn.classList.toggle('active', view === 'customers');
    navSuppliersBtn.classList.toggle('active', view === 'suppliers');
    navPurchaseOrdersBtn.classList.toggle('active', view === 'purchase-orders');
    navReportsBtn.classList.toggle('active', view === 'reports');
  }
  navDashboardBtn.addEventListener('click', () => switchTopNav('dashboard'));
  navQuotesBtn.addEventListener('click', () => switchTopNav('quotes'));
  navAcknowledgementsBtn.addEventListener('click', () => switchTopNav('acknowledgements'));
  navCatalogBtn.addEventListener('click', () => switchTopNav('catalog'));
  navCustomersBtn.addEventListener('click', () => switchTopNav('customers'));
  navSuppliersBtn.addEventListener('click', () => switchTopNav('suppliers'));
  navPurchaseOrdersBtn.addEventListener('click', () => switchTopNav('purchase-orders'));
  navReportsBtn.addEventListener('click', () => switchTopNav('reports'));

  // ---------- dashboard quick actions ----------
  // Each card just jumps to the relevant tab/sub-view (Editor or History) by forwarding a
  // click to that section's own nav button, reusing its existing switchView logic rather
  // than duplicating it here.
  dashboardGrid.addEventListener('click', (e) => {
    const card = e.target.closest('[data-dash-action]');
    if (!card) return;
    switch (card.dataset.dashAction) {
      case 'new-quote':
        switchTopNav('quotes');
        el('quoteNavEditorBtn').click();
        el('quoteNewBtn').click();
        break;
      case 'new-oa':
        switchTopNav('acknowledgements');
        el('oaNavEditorBtn').click();
        el('oaNewBtn').click();
        break;
      case 'quote-history':
        switchTopNav('quotes');
        el('quoteNavHistoryBtn').click();
        break;
      case 'oa-history':
        switchTopNav('acknowledgements');
        el('oaNavHistoryBtn').click();
        break;
      case 'catalog':
        switchTopNav('catalog');
        break;
      case 'customers':
        switchTopNav('customers');
        break;
      case 'suppliers':
        switchTopNav('suppliers');
        break;
      case 'purchase-orders':
        switchTopNav('purchase-orders');
        break;
      case 'reports':
        switchTopNav('reports');
        break;
    }
  });

  // ---------- combo fields (text input + datalist "dropdown" caret) ----------
  // A plain <input list="..."> shows no arrow or hint that preset options exist, so
  // every combo-caret button forces that native suggestion list open. Browsers filter
  // datalist suggestions against whatever the field already contains — so a field
  // pre-filled with "ZMW" only ever suggests "ZMW" itself, since nothing else starts
  // with it, which looks exactly like the dropdown is broken. Clearing the field first
  // (restored on blur if nothing was picked) makes every option show up regardless of
  // the current value, while the field itself stays fully free-text.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.combo-caret');
    if (!btn) return;
    const input = el(btn.dataset.comboTarget);
    if (!input) return;
    const previousValue = input.value;
    input.value = '';
    input.focus();
    if (typeof input.showPicker === 'function') {
      try { input.showPicker(); } catch (err) { /* not supported in this browser/state — focus is still useful */ }
    }
    const restoreIfUntouched = () => {
      if (input.value === '') input.value = previousValue;
      input.removeEventListener('blur', restoreIfUntouched);
    };
    input.addEventListener('blur', restoreIfUntouched);
  });

  // ---------- purchase orders: customer/supplier type toggle ----------
  const poTypeCustomerBtn = el('poTypeCustomerBtn');
  const poTypeSupplierBtn = el('poTypeSupplierBtn');
  const cpoTypeView = el('cpoTypeView');
  const poTypeView = el('poTypeView');
  function switchPoType(type) {
    cpoTypeView.style.display = type === 'customer' ? '' : 'none';
    poTypeView.style.display = type === 'supplier' ? '' : 'none';
    poTypeCustomerBtn.classList.toggle('active', type === 'customer');
    poTypeSupplierBtn.classList.toggle('active', type === 'supplier');
  }
  poTypeCustomerBtn.addEventListener('click', () => switchPoType('customer'));
  poTypeSupplierBtn.addEventListener('click', () => switchPoType('supplier'));

  // ---------- settings modal (company letterhead) ----------
  function renderLogoPreview(dataUrl) {
    if (dataUrl) {
      companyLogoPreview.src = dataUrl;
      companyLogoPreview.style.display = '';
      companyLogoRemoveBtn.style.display = '';
    } else {
      companyLogoPreview.removeAttribute('src');
      companyLogoPreview.style.display = 'none';
      companyLogoRemoveBtn.style.display = 'none';
    }
  }

  settingsBtn.addEventListener('click', () => {
    const c = state.company || {};
    const lh = defaultLetterhead(state.activeCompanyId);
    companyNameInput.value = c.name || lh.name || '';
    companyAddressInput.value = c.address || lh.address || '';
    companyPhoneInput.value = c.phone || lh.phone || '';
    companyEmailInput.value = c.email || lh.email || '';
    companyTaxIdInput.value = c.taxId || lh.taxId || '';
    companyBrandColorInput.value = c.brandColor || defaultBrandColor(state.activeCompanyId);
    companySaleConditionsInput.value = c.saleConditions || defaultSaleConditions(c.name || companyLabel(state.activeCompanyId));
    companyOaNotesInput.value = c.oaStandardNotes || defaultOaNotes();
    pendingLogoDataUrl = undefined;
    companyLogoInput.value = '';
    renderLogoPreview(c.logoDataUrl || null);
    settingsStatusText.textContent = 'Editing letterhead for ' + companyLabel(state.activeCompanyId) + '.';
    settingsModal.classList.add('open');
  });
  settingsModalClose.addEventListener('click', () => settingsModal.classList.remove('open'));

  companyLogoInput.addEventListener('change', () => {
    const file = companyLogoInput.files && companyLogoInput.files[0];
    if (!file) return;
    if (file.size > 900 * 1024) {
      settingsStatusText.textContent = 'That image is too large (max ~900KB) — please use a smaller/compressed logo.';
      companyLogoInput.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      pendingLogoDataUrl = reader.result;
      renderLogoPreview(pendingLogoDataUrl);
    };
    reader.readAsDataURL(file);
  });

  companyLogoRemoveBtn.addEventListener('click', () => {
    pendingLogoDataUrl = null;
    companyLogoInput.value = '';
    renderLogoPreview(null);
  });

  saveSettingsBtn.addEventListener('click', () => {
    const data = {
      name: companyNameInput.value.trim(),
      address: companyAddressInput.value.trim(),
      phone: companyPhoneInput.value.trim(),
      email: companyEmailInput.value.trim(),
      taxId: companyTaxIdInput.value.trim(),
      brandColor: companyBrandColorInput.value || defaultBrandColor(state.activeCompanyId),
      saleConditions: companySaleConditionsInput.value.trim(),
      oaStandardNotes: companyOaNotesInput.value.trim()
    };
    if (pendingLogoDataUrl !== undefined) {
      data.logoDataUrl = pendingLogoDataUrl; // string = new logo, null = removed
    }
    saveSettingsBtn.disabled = true;
    state.db.collection('companies').doc(state.activeCompanyId).set(data, { merge: true })
      .then(() => { settingsModal.classList.remove('open'); })
      .catch(() => { settingsStatusText.textContent = 'Save failed — you may not have permission to edit this company.'; })
      .finally(() => { saveSettingsBtn.disabled = false; });
  });

  global.Core = {
    state,
    COMPANIES,
    escapeHtml,
    uid,
    todayIso,
    fmt,
    isAdmin,
    onCompanyChange,
    onBeforeCompanySwitch,
    companyLabel,
    defaultSaleConditions,
    defaultOaNotes,
    defaultBrandColor,
    companyForPdf,
    baseCurrency,
    defaultVatPercent
  };

  initFirebase();
})(window);
