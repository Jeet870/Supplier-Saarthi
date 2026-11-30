/**
 * history.js - Frontend interactions for Purchases and Activity History.
 * Owned by Person B (Task 2B-5).
 */

let currentTab = 'purchases';
let activityOffset = 0;
const ACTIVITY_LIMIT = 50;

function switchHistoryTab(tab) {
  currentTab = tab;
  const purchasesView = document.getElementById('tab-purchases-view');
  const activityView = document.getElementById('tab-activity-view');
  const btnPurchases = document.getElementById('tab-btn-purchases');
  const btnActivity = document.getElementById('tab-btn-activity');

  if (tab === 'purchases') {
    purchasesView.style.display = 'block';
    activityView.style.display = 'none';
    btnPurchases.classList.add('tab-active');
    btnPurchases.classList.remove('tab-inactive');
    btnActivity.classList.add('tab-inactive');
    btnActivity.classList.remove('tab-active');
  } else {
    purchasesView.style.display = 'none';
    activityView.style.display = 'block';
    btnActivity.classList.add('tab-active');
    btnActivity.classList.remove('tab-inactive');
    btnPurchases.classList.add('tab-inactive');
    btnPurchases.classList.remove('tab-active');
    if (activityOffset === 0) {
      loadActivity(false);
    }
  }
}

async function handleAddPurchase(event) {
  event.preventDefault();
  const supplierSelect = document.getElementById('pur-supplier');
  const dateInput = document.getElementById('pur-date');
  const totalInput = document.getElementById('pur-total');
  const paidInput = document.getElementById('pur-paid');
  const invoiceInput = document.getElementById('pur-invoice');
  const notesInput = document.getElementById('pur-notes');
  const errDiv = document.getElementById('purchase-form-error');
  const submitBtn = document.getElementById('btn-add-purchase');

  errDiv.style.display = 'none';

  const supplierId = parseInt(supplierSelect.value, 10);
  const purchaseDate = dateInput.value || new Date().toISOString().split('T')[0];
  const totalAmount = parseFloat(totalInput.value) || 0;
  const paidAmount = parseFloat(paidInput.value) || 0;
  const invoiceNo = (invoiceInput.value || '').trim();
  const notes = (notesInput.value || '').trim();

  if (!supplierId) {
    errDiv.textContent = 'Kripya vyapari chunein.';
    errDiv.style.display = 'block';
    return;
  }
  if (totalAmount <= 0) {
    errDiv.textContent = 'Kul rashi (Total amount) 0 se zyada honi chahiye.';
    errDiv.style.display = 'block';
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Save ho raha hai...';

  try {
    const res = await fetch('/api/purchases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        supplier_id: supplierId,
        purchase_date: purchaseDate,
        invoice_no: invoiceNo || null,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        notes: notes || null,
        source: 'MANUAL',
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      errDiv.textContent = data.error || (data.detail && data.detail.error) || 'Kharidari save nahi ho saki.';
      errDiv.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = '+ Kharidari Jodein';
      return;
    }

    // Success: reload page to refresh summary & list
    window.location.reload();
  } catch (e) {
    errDiv.textContent = 'Server se sampark nahi ho saka.';
    errDiv.style.display = 'block';
    submitBtn.disabled = false;
    submitBtn.textContent = '+ Kharidari Jodein';
  }
}

async function loadActivity(append = true) {
  const listEl = document.getElementById('activity-list');
  const loadMoreBtn = document.getElementById('btn-load-more-activity');
  const emptyEl = document.getElementById('activity-empty');

  if (loadMoreBtn) loadMoreBtn.textContent = 'Load ho raha hai...';
  if (!append && listEl && window.SaarthiBookLoaderHtml) {
    listEl.innerHTML = window.SaarthiBookLoaderHtml('Gatividhi load ho rahi hai...', false);
  }

  const loaderStartedAt = Date.now();
  try {
    const res = await fetch(`/api/activity?limit=${ACTIVITY_LIMIT}&offset=${activityOffset}`);
    const data = await res.json();
    if (!res.ok) return;

    if (!append && window.SaarthiWaitMinLoader) {
      await window.SaarthiWaitMinLoader(loaderStartedAt, 1000);
    }

    if (!append) {
      listEl.innerHTML = '';
    }

    if (data.length === 0 && activityOffset === 0) {
      if (emptyEl) emptyEl.style.display = 'block';
      if (loadMoreBtn) loadMoreBtn.style.display = 'none';
      return;
    }

    if (emptyEl) emptyEl.style.display = 'none';
    listEl.classList.add('saarthi-timeline');

    data.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'saarthi-timeline-item';
      const indCls = idx === 0 && activityOffset === 0
        ? 'saarthi-timeline-indicator saarthi-timeline-indicator--current'
        : 'saarthi-timeline-indicator saarthi-timeline-indicator--completed';

      card.innerHTML = `
        <div class="saarthi-timeline-separator"></div>
        <div class="${indCls}">•</div>
        <div class="box-card" style="padding: 14px 16px; display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="font-size: 15px; font-weight: 700; color: var(--text-main);">${escapeHtml(item.sentence)}</div>
            <div style="font-size: 12px; color: var(--text-muted); margin-top: 3px;">Action: ${escapeHtml(item.action)}</div>
          </div>
          <div style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap; margin-left: 12px;">
            ${escapeHtml(item.time_str || '')}
          </div>
        </div>
      `;
      listEl.appendChild(card);
    });

    activityOffset += data.length;

    if (loadMoreBtn) {
      if (data.length < ACTIVITY_LIMIT) {
        loadMoreBtn.style.display = 'none';
      } else {
        loadMoreBtn.style.display = 'block';
        loadMoreBtn.textContent = 'Aur dikhao';
      }
    }
  } catch (e) {
    console.error('Failed to load activity:', e);
  }
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
