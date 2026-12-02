// Order Acknowledgement editor + history. Numbers are assigned per-company
// (CL-/CS-/LS- + running counter, starting at 1001) via a Firestore transaction on
// companies/{companyId}.oaCounter, so two people issuing OAs at once never collide.
(function (global) {
  const Core = global.Core;
  const DRAFT_KEY = 'sales-suite-oa-draft-v1';
  const DEFAULT_PREFIX = { 'chemsol-limited': 'CL', 'chemsol-scientific': 'CS', 'labmall-scientific': 'LS', 'innoveyt': 'IN' };

  const el = (id) => document.getElementById(id);

  const editorView = el('oaEditorView');
  const historyView = el('oaHistoryView');
  const navEditorBtn = el('oaNavEditorBtn');
  const navHistoryBtn = el('oaNavHistoryBtn');

  const oaNumberDisplay = el('oaNumberDisplay');
  const statusToggle = el('oaStatusToggle');
  const sourceQuoteLine = el('oaSourceQuoteLine');
  const attributionTextEl = el('oaAttributionText');

  const dateIssuedInput = el('oaDateIssuedInput');
  const customerPoRefInput = el('oaCustomerPoRefInput');
  const salesRepInput = el('oaSalesRepInput');
  const acknowledgedByInput = el('oaAcknowledgedByInput');
  const contactInput = el('oaContactInput');

  const billToNameInput = el('oaBillToNameInput');
  const billToAddressInput = el('oaBillToAddressInput');
  const billToPhoneInput = el('oaBillToPhoneInput');
  const shipToNameInput = el('oaShipToNameInput');
  const shipToAddressInput = el('oaShipToAddressInput');
  const shipToAttnInput = el('oaShipToAttnInput');
  const sameAsBillToBtn = el('oaSameAsBillToBtn');
  const pickCustomerBtn = el('oaPickCustomerBtn');
  const saveCustomerBtn = el('oaSaveCustomerBtn');

  const lineItemsContainer = el('oaLineItemsContainer');
  const addLineItemBtn = el('oaAddLineItemBtn');
  const createPoBtn = el('oaCreatePoBtn');
  const sourcePoModal = el('oaSourcePoModal');
  const sourcePoModalClose = el('oaSourcePoModalClose');
  const sourcePoItemList = el('oaSourcePoItemList');
  const sourcePoConfirmBtn = el('oaSourcePoConfirmBtn');

  const paymentTermsInput = el('oaPaymentTermsInput');
  const incotermsInput = el('oaIncotermsInput');
  const currencyInput = el('oaCurrencyInput');
  const specialInstructionsInput = el('oaSpecialInstructionsInput');
  const notesInput = el('oaNotesInput');

  const vatInput = el('oaVatInput');
  const subtotalDisplay = el('oaSubtotalDisplay');
  const vatAmountDisplay = el('oaVatAmountDisplay');
  const totalDisplay = el('oaTotalDisplay');

  const saveBtn = el('oaSaveBtn');
  const saveAndNewBtn = el('oaSaveAndNewBtn');
  const downloadPdfBtn = el('oaDownloadPdfBtn');
  const newBtn = el('oaNewBtn');
  const saveStatusText = el('oaSaveStatusText');

  const historySearchInput = el('oaHistorySearchInput');
  const historyListEl = el('oaHistoryList');
  const historyEmptyState = el('oaHistoryEmptyState');

  // ---------- shared picker (used by Customer PO's "Pull from acknowledgement") ----------
  const oaPickerModal = el('oaPickerModal');
  const oaPickerModalClose = el('oaPickerModalClose');
  const oaPickerSearchInput = el('oaPickerSearchInput');
  const oaPickerList = el('oaPickerList');
  const oaPickerEmptyState = el('oaPickerEmptyState');
  let pickerCallback = null;

  function renderOaPickerList() {
    const q = (oaPickerSearchInput.value || '').trim().toLowerCase();
    const filtered = state.historyItems.filter((item) => {
      if (!q) return true;
      return (item.oaNumber || '').toLowerCase().includes(q)
        || (item.customerPoRef || '').toLowerCase().includes(q)
        || ((item.billTo && item.billTo.name) || '').toLowerCase().includes(q);
    });
    oaPickerEmptyState.style.display = filtered.length ? 'none' : 'block';
    oaPickerList.innerHTML = filtered.map((item) => `
      <div class="history-row" data-item-id="${item.id}" role="button" tabindex="0">
        <div class="history-main">
          <div class="history-title">${Core.escapeHtml(item.oaNumber)}</div>
          <div class="history-sub">${Core.escapeHtml((item.billTo && item.billTo.name) || 'No customer')} · Their PO ${Core.escapeHtml(item.customerPoRef || '—')}</div>
        </div>
      </div>`).join('');
  }
  oaPickerSearchInput.addEventListener('input', renderOaPickerList);
  oaPickerList.addEventListener('click', (e) => {
    const row = e.target.closest('[data-item-id]');
    if (!row || !pickerCallback) return;
    const item = state.historyItems.find((i) => i.id === row.dataset.itemId);
    if (!item) return;
    const cb = pickerCallback;
    pickerCallback = null;
    oaPickerModal.classList.remove('open');
    cb(item);
  });
  oaPickerModalClose.addEventListener('click', () => { oaPickerModal.classList.remove('open'); pickerCallback = null; });
  oaPickerModal.addEventListener('click', (e) => { if (e.target === oaPickerModal) { oaPickerModal.classList.remove('open'); pickerCallback = null; } });

  function openPicker(onSelect) {
    pickerCallback = onSelect;
    oaPickerSearchInput.value = '';
    renderOaPickerList();
    oaPickerModal.classList.add('open');
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function saveDraftLocal() {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state.oa));
  }

  function blankLineItem() {
    return { id: Core.uid(), description: '', itemCode: '', qty: 1, unit: 'Each', unitPrice: 0, leadTime: '' };
  }

  function blankOa(oaNumber) {
    return {
      id: null,
      oaNumber: oaNumber,
      status: 'draft',
      sourceQuoteId: null,
      sourceQuoteNumber: null,
      customerPoRef: '',
      // Left blank on purpose — filled in by hand for each Acknowledgement rather than
      // defaulting to whoever's signed in, since the person creating the record isn't
      // necessarily the sales rep or the one acknowledging the order.
      salesRep: '',
      dateIssued: Core.todayIso(),
      acknowledgedBy: '',
      contact: '',
      billTo: { name: '', address: '', phone: '' },
      shipTo: { name: '', address: '', attn: '' },
      lineItems: [],
      paymentTerms: '',
      incoterms: '',
      currency: Core.baseCurrency(),
      specialInstructions: '',
      notes: '',
      vatPercent: Core.defaultVatPercent(),
      createdByName: '',
      lastEditedByName: ''
    };
  }

  const state = {
    oa: loadDraft() || null, // resolved to a real (numbered) OA on first render via ensureLoaded()
    historyItems: [],
    historyUnsub: null,
    saving: false,
    // Fingerprint of state.oa as of the last save/load from Firestore — lets Download/View
    // warn when what's on screen hasn't actually reached the database yet, instead of
    // silently exporting a PDF that could be lost the moment you move on.
    lastSavedJson: null
  };
  // An in-progress (never-saved) draft persists in localStorage across logins and days —
  // without this, reopening the editor after a break shows whatever date was on screen
  // when the draft was last touched. An already-saved acknowledgement keeps its real date.
  if (state.oa && !state.oa.id && state.oa.dateIssued !== Core.todayIso()) {
    state.oa.dateIssued = Core.todayIso();
    saveDraftLocal();
  }
  if (state.oa && state.oa.id) state.lastSavedJson = JSON.stringify(state.oa);

  function isUnsaved() {
    return state.lastSavedJson === null || state.lastSavedJson !== JSON.stringify(state.oa);
  }

  function confirmUnsavedExport(actionLabel) {
    if (!isUnsaved()) return true;
    return confirm('This acknowledgement hasn\'t been saved yet, or has changes since it was last saved. ' +
      'If you don\'t save it, those changes could be lost later. ' + actionLabel + ' anyway?');
  }

  function defaultPrefix() {
    return DEFAULT_PREFIX[Core.state.activeCompanyId] || 'OA';
  }

  // Atomically increments companies/{companyId}.oaCounter and returns "PREFIX-<n>".
  function assignOaNumber() {
    const companyRef = Core.state.db.collection('companies').doc(Core.state.activeCompanyId);
    return Core.state.db.runTransaction((tx) => tx.get(companyRef).then((doc) => {
      const data = doc.exists ? doc.data() : {};
      const prefix = data.oaPrefix || defaultPrefix();
      const next = (Number(data.oaCounter) || 1000) + 1;
      tx.set(companyRef, { oaCounter: next, oaPrefix: prefix }, { merge: true });
      return prefix + '-' + next;
    }));
  }

  function newBlankAndRender() {
    // The number is issued the first time it's saved, so starting a document (or
    // switching company) and then abandoning it never uses one up.
    state.oa = blankOa(null);
    state.lastSavedJson = null;
    saveDraftLocal();
    renderAll();
    setSaveStatus('');
  }

  // Called from quotes.js when the user hits "To OA" on a saved quotation.
  function startFromQuote(quote) {
    if (!confirm('Convert quotation ' + quote.quoteNumber + ' into a new Acknowledgement? Any unsaved Acknowledgement changes will be lost.')) return;
    // The acknowledgement number is issued when it's first saved, not now.
    Promise.resolve()
      .then(() => {
        const oa = blankOa(null);
        oa.sourceQuoteId = quote.id;
        oa.sourceQuoteNumber = quote.quoteNumber;
        oa.currency = quote.baseCurrency || Core.baseCurrency();
        // Carry the quote's VAT rate so the OA total matches what the customer was quoted.
        if (quote.outputTaxPercent != null) oa.vatPercent = Number(quote.outputTaxPercent) || 0;
        oa.notes = quote.notes || '';
        oa.billTo = {
          name: quote.client.company || quote.client.name || '',
          address: quote.client.address || '',
          phone: quote.client.phone || ''
        };
        oa.shipTo = Object.assign({}, oa.billTo, { attn: '' });
        // computeLineItem's unitSellingPrice is the price BEFORE that line's own
        // discount — lineTotal is what the customer actually agreed to pay for it.
        // A quote can also carry a document-wide discount on top of any per-line ones,
        // so scale every line by that same ratio before carrying prices into the OA.
        const quoteTotals = Pricing.computeTotals(quote);
        const documentDiscountRatio = quoteTotals.subtotal > 0
          ? (quoteTotals.subtotal - quoteTotals.discountAmount) / quoteTotals.subtotal
          : 1;
        oa.lineItems = (quote.lineItems || []).map((li) => {
          const computed = Pricing.computeLineItem(li);
          const qty = Number(li.qty) || 0;
          const discountedUnitPrice = qty > 0
            ? Pricing.round2((computed.lineTotal / qty) * documentDiscountRatio)
            : computed.unitSellingPrice;
          return {
            id: Core.uid(),
            description: li.description || '',
            itemCode: li.itemCode || '',
            qty: qty,
            unit: 'Each',
            unitPrice: discountedUnitPrice,
            leadTime: li.leadTime || ''
          };
        });
        state.oa = oa;
        state.lastSavedJson = null;
        saveDraftLocal();
        renderAll();
        switchView('editor');
        setSaveStatus('Converted from ' + quote.quoteNumber + ' — review line items, then Save.');
        // The conversion actually happened (confirmed, number assigned) — that's the
        // real signal the quote succeeded, so mark it won now rather than in quotes.js
        // where we couldn't yet tell if the user would cancel the confirm() above.
        global.QuotesModule.markQuoteWonIfUndecided(quote.id);
      })
      .catch((err) => setSaveStatus('Could not convert the quotation: ' + err.message, true));
  }

  function ensureLoaded() {
    if (!state.oa) newBlankAndRender();
  }

  // ---------- rendering ----------
  function renderHeader() {
    const oa = state.oa;
    oaNumberDisplay.textContent = oa.oaNumber || 'Assigned when saved';
    [...statusToggle.children].forEach((btn) => btn.classList.toggle('active', btn.dataset.status === oa.status));
    sourceQuoteLine.textContent = oa.sourceQuoteNumber ? ('Converted from quotation ' + oa.sourceQuoteNumber) : '';
    sourceQuoteLine.style.display = oa.sourceQuoteNumber ? '' : 'none';
    const attribution = attributionText(oa);
    attributionTextEl.textContent = attribution;
    attributionTextEl.style.display = attribution ? '' : 'none';

    dateIssuedInput.value = oa.dateIssued || '';
    customerPoRefInput.value = oa.customerPoRef || '';
    salesRepInput.value = oa.salesRep || '';
    acknowledgedByInput.value = oa.acknowledgedBy || '';
    contactInput.value = oa.contact || '';

    billToNameInput.value = oa.billTo.name || '';
    billToAddressInput.value = oa.billTo.address || '';
    billToPhoneInput.value = oa.billTo.phone || '';
    shipToNameInput.value = oa.shipTo.name || '';
    shipToAddressInput.value = oa.shipTo.address || '';
    shipToAttnInput.value = oa.shipTo.attn || '';

    paymentTermsInput.value = oa.paymentTerms || '';
    incotermsInput.value = oa.incoterms || '';
    currencyInput.value = oa.currency || '';
    specialInstructionsInput.value = oa.specialInstructions || '';
    notesInput.value = oa.notes || '';
    vatInput.value = oa.vatPercent || 0;
  }

  function renderLineItemCard(item, index, total) {
    return `
      <div class="li-card card" data-item-id="${item.id}">
        <div class="li-top-row">
          <span class="li-index">Item ${index + 1}</span>
          <div class="li-move-actions">
            <button type="button" class="icon-btn" data-move="up" ${index === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
            <button type="button" class="icon-btn" data-move="down" ${index === total - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
            <button type="button" class="icon-btn danger" data-remove-item aria-label="Remove item">✕</button>
          </div>
        </div>

        <input type="text" class="li-desc" data-field="description" placeholder="Product description" value="${Core.escapeHtml(item.description)}" />
        <button type="button" class="text-btn" data-pick-catalog>Pick from catalog</button>

        <div class="li-grid oa">
          <label>Item code<input type="text" data-field="itemCode" value="${Core.escapeHtml(item.itemCode)}" /></label>
          <label>Qty<input type="number" min="0" step="1" data-field="qty" value="${item.qty}" /></label>
          <label>Unit<input type="text" data-field="unit" value="${Core.escapeHtml(item.unit)}" /></label>
          <label>Unit price<input type="number" min="0" step="0.01" data-field="unitPrice" value="${item.unitPrice}" /></label>
          <label>Lead time<input type="text" data-field="leadTime" placeholder="3-4 weeks" value="${Core.escapeHtml(item.leadTime)}" /></label>
        </div>

        <div class="li-summary-row total"><span>Line total</span><strong>${Core.escapeHtml(state.oa.currency)} ${Core.fmt(Pricing.computeOaLineTotal(item))}</strong></div>
      </div>`;
  }

  function renderLineItems() {
    const items = state.oa.lineItems;
    lineItemsContainer.innerHTML = items.length
      ? items.map((item, i) => renderLineItemCard(item, i, items.length)).join('')
      : '<p class="empty-state">No line items yet — add your first one.</p>';
  }

  function updateTotals() {
    const totals = Pricing.computeOaTotals(state.oa);
    subtotalDisplay.textContent = `${state.oa.currency} ${Core.fmt(totals.subtotal)}`;
    vatAmountDisplay.textContent = `${state.oa.currency} ${Core.fmt(totals.vatAmount)}`;
    totalDisplay.textContent = `${state.oa.currency} ${Core.fmt(totals.total)}`;
    return totals;
  }

  function renderAll() {
    renderHeader();
    renderLineItems();
    updateTotals();
  }

  // ---------- header events ----------
  statusToggle.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-status]');
    if (!btn) return;
    state.oa.status = btn.dataset.status;
    renderHeader();
    saveDraftLocal();
  });

  function bindText(inputEl, path) {
    inputEl.addEventListener('input', () => {
      const keys = path.split('.');
      let obj = state.oa;
      while (keys.length > 1) { obj = obj[keys.shift()]; }
      obj[keys[0]] = inputEl.value;
      saveDraftLocal();
    });
  }
  bindText(dateIssuedInput, 'dateIssued');
  bindText(customerPoRefInput, 'customerPoRef');
  bindText(salesRepInput, 'salesRep');
  bindText(acknowledgedByInput, 'acknowledgedBy');
  bindText(contactInput, 'contact');
  bindText(billToNameInput, 'billTo.name');
  bindText(billToAddressInput, 'billTo.address');
  bindText(billToPhoneInput, 'billTo.phone');
  bindText(shipToNameInput, 'shipTo.name');
  bindText(shipToAddressInput, 'shipTo.address');
  bindText(shipToAttnInput, 'shipTo.attn');
  bindText(paymentTermsInput, 'paymentTerms');
  bindText(incotermsInput, 'incoterms');
  bindText(specialInstructionsInput, 'specialInstructions');
  bindText(notesInput, 'notes');

  currencyInput.addEventListener('input', () => {
    state.oa.currency = currencyInput.value.toUpperCase();
    updateTotals();
    saveDraftLocal();
  });
  vatInput.addEventListener('input', () => {
    state.oa.vatPercent = Number(vatInput.value) || 0;
    updateTotals();
    saveDraftLocal();
  });

  sameAsBillToBtn.addEventListener('click', () => {
    state.oa.shipTo = { name: state.oa.billTo.name, address: state.oa.billTo.address, attn: state.oa.shipTo.attn || '' };
    renderHeader();
    saveDraftLocal();
  });

  // Picking a saved customer fills both Bill To and Ship To with the same saved address —
  // Ship To stays a normal editable field afterward for orders going to a different site.
  pickCustomerBtn.addEventListener('click', () => {
    CustomersModule.openPicker((customer) => {
      state.oa.billTo = { name: customer.company || customer.name || '', address: customer.address || '', phone: customer.phone || '' };
      state.oa.shipTo = { name: customer.company || customer.name || '', address: customer.address || '', attn: state.oa.shipTo.attn || '' };
      renderHeader();
      saveDraftLocal();
    });
  });
  saveCustomerBtn.addEventListener('click', () => {
    const b = state.oa.billTo;
    if (!b.name) { setSaveStatus('Enter a Bill To name before saving as a customer.', true); return; }
    CustomersModule.saveQuick({ name: '', company: b.name, email: '', phone: b.phone || '', address: b.address || '' }, (ok, err) => {
      setSaveStatus(ok ? 'Saved to Customers' : ('Save failed: ' + (err && err.message ? err.message : '')), !ok);
    });
  });

  // ---------- line item events ----------
  lineItemsContainer.addEventListener('input', (e) => {
    const card = e.target.closest('[data-item-id]');
    if (!card) return;
    const item = state.oa.lineItems.find((i) => i.id === card.dataset.itemId);
    if (!item) return;
    const fieldTarget = e.target.closest('[data-field]');
    if (!fieldTarget) return;
    const field = fieldTarget.dataset.field;
    item[field] = (field === 'qty' || field === 'unitPrice') ? Number(fieldTarget.value) || 0 : fieldTarget.value;
    const totalEl = card.querySelector('.li-summary-row.total strong');
    if (totalEl) totalEl.textContent = `${state.oa.currency} ${Core.fmt(Pricing.computeOaLineTotal(item))}`;
    updateTotals();
    saveDraftLocal();
  });

  lineItemsContainer.addEventListener('click', (e) => {
    const card = e.target.closest('[data-item-id]');
    if (!card) return;
    const item = state.oa.lineItems.find((i) => i.id === card.dataset.itemId);
    if (!item) return;

    if (e.target.closest('[data-pick-catalog]')) {
      CatalogModule.openPicker((catalogItem) => {
        item.description = catalogItem.description;
        item.itemCode = catalogItem.itemCode;
        item.unit = catalogItem.unit;
        if (catalogItem.sellingPrice) {
          item.unitPrice = catalogItem.sellingPrice;
          if (state.oa.lineItems.length === 1) {
            state.oa.currency = catalogItem.sellingCurrency;
            renderHeader();
          }
        } else {
          // No standalone selling price on this catalog item — a hard 0 would silently
          // wipe out whatever price was already on the line, so fall back to a price
          // computed from its cost + margin and flag it for review instead.
          item.unitPrice = Pricing.computeLineItem({
            qty: 1, costPrice: catalogItem.costPrice, exchangeRate: 1, components: [],
            marginMethod: catalogItem.marginMethod, marginValue: catalogItem.marginValue
          }).unitSellingPrice;
          setSaveStatus('This catalog item has no default selling price set — used ' +
            (catalogItem.costCurrency || state.oa.currency) + ' ' + Core.fmt(item.unitPrice) +
            ' computed from its cost + margin instead. Please double-check.', true);
        }
        renderLineItems(); updateTotals(); saveDraftLocal();
      });
      return;
    }
    if (e.target.closest('[data-remove-item]')) {
      state.oa.lineItems = state.oa.lineItems.filter((i) => i.id !== item.id);
      renderLineItems(); updateTotals(); saveDraftLocal();
      return;
    }
    const moveBtn = e.target.closest('[data-move]');
    if (moveBtn) {
      const idx = state.oa.lineItems.indexOf(item);
      const swapIdx = idx + (moveBtn.dataset.move === 'up' ? -1 : 1);
      if (swapIdx >= 0 && swapIdx < state.oa.lineItems.length) {
        const items = state.oa.lineItems;
        [items[idx], items[swapIdx]] = [items[swapIdx], items[idx]];
        renderLineItems(); updateTotals(); saveDraftLocal();
      }
    }
  });

  addLineItemBtn.addEventListener('click', () => {
    state.oa.lineItems.push(blankLineItem());
    renderLineItems(); updateTotals(); saveDraftLocal();
  });

  // ---------- save / pdf / new ----------
  function setSaveStatus(text, isError) {
    saveStatusText.textContent = text;
    saveStatusText.classList.toggle('error', !!isError);
  }

  function companyCollection() {
    return Core.state.db.collection('companies').doc(Core.state.activeCompanyId).collection('acknowledgements');
  }

  function buildFirestoreDoc() {
    const totals = Pricing.computeOaTotals(state.oa);
    const oa = state.oa;
    return {
      oaNumber: oa.oaNumber,
      status: oa.status,
      sourceQuoteId: oa.sourceQuoteId,
      sourceQuoteNumber: oa.sourceQuoteNumber,
      customerPoRef: oa.customerPoRef,
      salesRep: oa.salesRep,
      dateIssued: oa.dateIssued,
      acknowledgedBy: oa.acknowledgedBy,
      contact: oa.contact,
      billTo: oa.billTo,
      shipTo: oa.shipTo,
      lineItems: oa.lineItems,
      paymentTerms: oa.paymentTerms,
      incoterms: oa.incoterms,
      currency: oa.currency,
      specialInstructions: oa.specialInstructions,
      notes: oa.notes,
      vatPercent: oa.vatPercent,
      subtotal: totals.subtotal,
      vatAmount: totals.vatAmount,
      total: totals.total,
      // createdBy/createdAt are set once at creation (below) and never overwritten on
      // later saves, so "who started this" survives someone else editing and saving it.
      lastEditedBy: Core.state.user.uid,
      lastEditedByName: Core.state.profile.displayName || Core.state.user.email,
      lastEditedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  }

  // onSaved (optional) fires only after a successful save — used by "Save & new" to chain
  // straight into a freshly-numbered Acknowledgement without a second click.
  function saveOa(onSaved) {
    if (state.saving) return;
    saveDraftLocal();
    if (!Core.state.db) {
      setSaveStatus('Not connected — see SETUP.md.', true);
      return;
    }
    if (!state.oa.customerPoRef) {
      setSaveStatus('Add the customer PO reference before saving.', true);
      return;
    }
    state.saving = true;
    saveBtn.disabled = true;
    saveAndNewBtn.disabled = true;
    setSaveStatus('Saving…');
    const colRef = companyCollection();
    const done = (ok, err) => {
      state.saving = false;
      saveBtn.disabled = false;
      saveAndNewBtn.disabled = false;
      if (ok) state.lastSavedJson = JSON.stringify(state.oa);
      setSaveStatus(ok ? 'Saved' : ('Save failed: ' + (err && err.message ? err.message : 'check your connection and permissions')), !ok);
      if (ok && onSaved) onSaved();
    };
    // The number is issued the first time it's saved — never earlier — so abandoned
    // documents and company switches don't use one up. If the save fails after this, the
    // number stays on the draft and the retry reuses it.
    const ensureNumber = state.oa.oaNumber ? Promise.resolve() : assignOaNumber().then((number) => {
      state.oa.oaNumber = number;
      oaNumberDisplay.textContent = number;
      saveDraftLocal();
    });
    ensureNumber.then(() => {
      const docData = buildFirestoreDoc();
      if (state.oa.id) return colRef.doc(state.oa.id).set(docData, { merge: true });
      docData.createdBy = Core.state.user.uid;
      docData.createdByName = Core.state.profile.displayName || Core.state.user.email;
      docData.createdAt = firebase.firestore.FieldValue.serverTimestamp();
      const newRef = colRef.doc();
      return newRef.set(docData).then(() => { state.oa.id = newRef.id; saveDraftLocal(); });
    }).then(() => done(true)).catch((err) => done(false, err));
  }
  saveBtn.addEventListener('click', () => saveOa());

  downloadPdfBtn.addEventListener('click', () => {
    if (!confirmUnsavedExport('Download')) return;
    const totals = Pricing.computeOaTotals(state.oa);
    OaPdf.generateOaPdf(state.oa, totals, Core.companyForPdf());
  });

  newBtn.addEventListener('click', () => {
    if (!confirm('Start a new Acknowledgement? Unsaved changes to the current one will be lost.')) return;
    newBlankAndRender();
  });

  saveAndNewBtn.addEventListener('click', () => saveOa(newBlankAndRender));

  // ---------- create a Purchase Order from this acknowledgement's line items ----------
  createPoBtn.addEventListener('click', () => {
    if (!state.oa.lineItems.length) { setSaveStatus('Add line items before sourcing a purchase order.', true); return; }
    sourcePoItemList.innerHTML = state.oa.lineItems.map((item) => `
      <label class="checkbox-row" data-item-id="${item.id}">
        <input type="checkbox" checked />
        ${Core.escapeHtml(item.description || 'Untitled item')} — Qty ${item.qty || 0}
      </label>`).join('');
    sourcePoModal.classList.add('open');
  });
  sourcePoModalClose.addEventListener('click', () => sourcePoModal.classList.remove('open'));
  sourcePoConfirmBtn.addEventListener('click', () => {
    const checkedIds = [...sourcePoItemList.querySelectorAll('[data-item-id]')]
      .filter((row) => row.querySelector('input[type="checkbox"]').checked)
      .map((row) => row.dataset.itemId);
    const selected = state.oa.lineItems.filter((li) => checkedIds.includes(li.id));
    if (!selected.length) { alert('Pick at least one item to source.'); return; }
    sourcePoModal.classList.remove('open');
    global.PurchaseOrdersModule.startFromOa(state.oa, selected);
    document.getElementById('navPurchaseOrdersBtn').click();
    document.getElementById('poTypeSupplierBtn').click();
  });

  // ---------- history ----------
  function normalizeLoaded(doc) {
    return Object.assign(blankOa(doc.oaNumber), doc, {
      id: doc.id,
      // Never let today's default VAT add tax to an acknowledgement saved without one.
      vatPercent: doc.vatPercent != null ? doc.vatPercent : 0,
      billTo: doc.billTo || { name: '', address: '', phone: '' },
      shipTo: doc.shipTo || { name: '', address: '', attn: '' },
      lineItems: (doc.lineItems || []).map((li) => Object.assign({}, li, { id: li.id || Core.uid() }))
    });
  }

  function attributionText(item) {
    const creator = item.createdByName || '';
    const editor = item.lastEditedByName || '';
    if (editor && editor !== creator) return 'by ' + (creator || '—') + ' · edited by ' + editor;
    return creator ? 'by ' + creator : '';
  }

  function renderHistory() {
    const q = (historySearchInput.value || '').trim().toLowerCase();
    const filtered = state.historyItems.filter((item) => {
      if (!q) return true;
      return (item.oaNumber || '').toLowerCase().includes(q)
        || (item.customerPoRef || '').toLowerCase().includes(q)
        || ((item.billTo && item.billTo.name) || '').toLowerCase().includes(q);
    });

    historyEmptyState.style.display = filtered.length ? 'none' : 'block';

    historyListEl.innerHTML = filtered.map((item) => `
      <div class="history-row" data-history-id="${item.id}">
        <div class="history-main">
          <div class="history-title">${Core.escapeHtml(item.oaNumber)} <span class="badge ${item.status}">${item.status}</span></div>
          <div class="history-sub">${Core.escapeHtml((item.billTo && item.billTo.name) || 'No customer')} · PO ${Core.escapeHtml(item.customerPoRef || '—')} · ${Core.escapeHtml(item.dateIssued || '')}${attributionText(item) ? ' · ' + Core.escapeHtml(attributionText(item)) : ''}</div>
        </div>
        <div class="history-total">${item.currency} ${Core.fmt(item.total)}</div>
        <div class="history-actions">
          <button type="button" class="text-btn" data-view-history>View</button>
          <button type="button" class="text-btn" data-download-history>Download</button>
          <button type="button" class="text-btn" data-open-history>Edit</button>
          <button type="button" class="text-btn danger" data-delete-history>Delete</button>
        </div>
      </div>`).join('');
  }

  historyListEl.addEventListener('click', (e) => {
    const row = e.target.closest('[data-history-id]');
    if (!row) return;
    const id = row.dataset.historyId;
    const item = state.historyItems.find((i) => i.id === id);
    if (!item) return;

    if (e.target.closest('[data-view-history]')) {
      const loaded = normalizeLoaded(item);
      OaPdf.viewOaPdf(loaded, Pricing.computeOaTotals(loaded), Core.companyForPdf());
    } else if (e.target.closest('[data-download-history]')) {
      const loaded = normalizeLoaded(item);
      OaPdf.generateOaPdf(loaded, Pricing.computeOaTotals(loaded), Core.companyForPdf());
    } else if (e.target.closest('[data-open-history]')) {
      state.oa = normalizeLoaded(item);
      state.lastSavedJson = JSON.stringify(state.oa);
      saveDraftLocal();
      renderAll();
      switchView('editor');
      setSaveStatus('');
    } else if (e.target.closest('[data-delete-history]')) {
      if (!confirm(`Delete acknowledgement ${item.oaNumber}? This cannot be undone.`)) return;
      companyCollection().doc(id).delete().catch((err) => alert('Delete failed: ' + err.message));
    }
  });

  el('oaDownloadAllBtn').addEventListener('click', () => {
    const company = Core.companyForPdf();
    BulkExport.run({
      button: el('oaDownloadAllBtn'),
      statusEl: el('oaDownloadAllStatus'),
      label: 'acknowledgement',
      zipName: 'Acknowledgements-' + (company.name || 'export') + '.zip',
      items: state.historyItems.map((item) => {
        const loaded = normalizeLoaded(item);
        return {
          name: 'Acknowledgement-' + (loaded.oaNumber || item.id) + '.pdf',
          build: () => OaPdf.getOaPdfBlob(loaded, Pricing.computeOaTotals(loaded), company)
        };
      })
    });
  });

  historySearchInput.addEventListener('input', renderHistory);

  // ---------- view switching ----------
  function switchView(view) {
    editorView.style.display = view === 'editor' ? '' : 'none';
    historyView.style.display = view === 'history' ? '' : 'none';
    navEditorBtn.classList.toggle('active', view === 'editor');
    navHistoryBtn.classList.toggle('active', view === 'history');
  }
  navEditorBtn.addEventListener('click', () => switchView('editor'));
  navHistoryBtn.addEventListener('click', () => switchView('history'));

  // ---------- company-scoped Firestore subscription ----------
  let lastCompanyId = null;
  Core.onBeforeCompanySwitch(() => {
    const o = state.oa;
    const hasContent = o && ((o.lineItems || []).length || o.customerPoRef || (o.billTo && o.billTo.name));
    return (hasContent && isUnsaved()) ? 'Acknowledgement' + (o.oaNumber ? ' ' + o.oaNumber : '') : '';
  });

  Core.onCompanyChange((companyId) => {
    if (state.historyUnsub) { state.historyUnsub(); state.historyUnsub = null; }
    state.historyItems = [];
    renderHistory();
    // Switching to a *different* company mid-edit doesn't make sense (OA numbers/prefixes
    // are per-company) — but don't discard a locally-saved draft on the very first load.
    if (lastCompanyId !== null && lastCompanyId !== companyId) state.oa = null;
    lastCompanyId = companyId;
    if (state.oa) renderAll(); else ensureLoaded(); // ensureLoaded renders once a number is assigned
    state.historyUnsub = companyCollection()
      .orderBy('updatedAt', 'desc')
      .onSnapshot((snap) => {
        state.historyItems = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
        renderHistory();
        renderOaPickerList();
      }, (err) => setSaveStatus('History sync error: ' + err.message, true));
  });

  // A save reaching Firestore's servers is the only thing offline persistence can't make
  // instant — closing the tab mid-save is now queued and retried, but warning here means
  // you never have to wonder whether that happened before you walked away.
  global.addEventListener('beforeunload', (e) => {
    if (!state.saving) return;
    e.preventDefault();
    e.returnValue = '';
  });

  switchView('editor');
  renderHistory();

  global.OAModule = { startFromQuote, openPicker, state };
})(window);
