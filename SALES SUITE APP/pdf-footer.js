// Shared footer bar for every PDF (quotes, acknowledgements, supplier POs, catalog,
// reports). The company's contact and registration details appear only here, not
// under the header:
//   line 1: company name | address
//   line 2: phone | email | registration / tax / VAT number
// A line too wide for the page wraps, and the bar grows to fit.
(function (global) {
  function taxText(taxId) {
    if (!taxId) return '';
    // "Co Reg. … | VAT No. …" is already labelled; a bare number gets a label.
    return /[A-Za-z]/.test(taxId) ? taxId : ('Tax ID: ' + taxId);
  }

  function footerLines(doc, company, maxWidth) {
    // Address is a free-text textarea in Settings and may contain line breaks.
    const flatAddress = (company.address || '').replace(/\s*\n+\s*/g, ', ');
    const rows = [
      [company.name, flatAddress],
      [company.phone, company.email, taxText(company.taxId)]
    ].map(function (r) { return r.filter(Boolean).join('  |  '); }).filter(Boolean);
    doc.setFontSize(8);
    return rows.reduce(function (acc, r) { return acc.concat(doc.splitTextToSize(r, maxWidth)); }, []);
  }

  // Draws the bar on the current page.
  function draw(doc, company, rgb) {
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    const lines = footerLines(doc, company, w - 40);
    if (!lines.length) return;
    const lineHeight = 10;
    const barHeight = 10 + lines.length * lineHeight;
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.rect(0, h - barHeight, w, barHeight, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    lines.forEach(function (l, i) {
      doc.text(l, w / 2, h - barHeight + 12 + i * lineHeight, { align: 'center' });
    });
    doc.setTextColor(0, 0, 0);
  }

  global.PdfFooter = { draw: draw };
})(window);
