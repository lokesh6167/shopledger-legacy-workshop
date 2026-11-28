'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

test('invoice uses the HSN slab charged by order pricing', function () {
  var items = [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 }];
  var billed = pricing.computeTotals(items, '');
  var order = {
    id: 1,
    date: '2026-11-28',
    items: items,
    coupon: '',
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };

  assert.equal(billed.tax, 5);
  assert.equal(billed.total, 105);
  assert.deepEqual(invoice.computeInvoiceFigures(order), {
    subtotal: 100,
    discount: 0,
    tax: 5,
    cgst: 2.5,
    sgst: 2.5,
    total: 105,
    rows: [{
      name: 'Rice', sku: 'RICE', hsn: '1006', qty: 1, price: 100,
      gstPercent: 5, line: 100, lineTax: 5
    }]
  });

  var recon = reports.getGstReconciliation({ orders: [order], products: [], customers: [] });
  assert.equal(recon.mismatchCount, 0);
  assert.equal(recon.rows[0].delta, 0);
  assert.equal(recon.rows[0].invoiceTax, 5);
});

test('invoice GST breakdown and total match the amount billed for HSN-priced lines', function () {
  var items = [
    { id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 },
    { id: 2, name: 'Tea', sku: 'TEA', hsn: '0902', price: 100, qty: 1 }
  ];
  var billed = pricing.computeTotals(items, '');
  var order = {
    id: 5,
    items: items,
    coupon: '',
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };

  var figures = invoice.computeInvoiceFigures(order);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.cgst, billed.cgst);
  assert.equal(figures.sgst, billed.sgst);
  assert.equal(figures.total, billed.total);
  assert.deepEqual(figures.rows.map(function (row) { return [row.gstPercent, row.lineTax]; }), [
    [5, 5],
    [18, 18]
  ]);
});

test('invoice applies the same percent coupon cap and post-discount tax as order pricing', function () {
  var items = [{ id: 2, name: 'Tea', sku: 'TEA', hsn: '0902', price: 2000, qty: 1 }];
  var billed = pricing.computeTotals(items, 'SAVE10');
  var order = {
    id: 2,
    items: items,
    coupon: 'SAVE10',
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(billed.discount, 150);
  assert.equal(billed.tax, 333);
  assert.equal(billed.total, 2183);
  assert.equal(figures.discount, billed.discount);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.total, billed.total);
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
});

test('invoice interprets a decimal gstRate the same way as order pricing', function () {
  var order = {
    id: 3,
    coupon: '',
    items: [{ name: 'Item', price: 100, qty: 1, gstRate: 0.18 }]
  };

  var pricingFigures = pricing.computeTotals(order.items, '');
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(pricingFigures.tax, 18);
  assert.equal(invoiceFigures.tax, pricingFigures.tax);
  assert.equal(invoiceFigures.total, pricingFigures.total);
  assert.equal(invoiceFigures.rows[0].gstPercent, 18);
});

test('invoice applies percentage coupon to subtotal before calculating GST', function () {
  var order = {
    id: 4,
    coupon: 'WELCOME',
    items: [{ name: 'Item', price: 100, qty: 1, hsn: '1006' }]
  };

  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.subtotal, 100);
  assert.equal(figures.tax, 4.75);
  assert.equal(figures.discount, 5);
  assert.equal(figures.total, 99.75);
});
