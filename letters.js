'use strict';
/* =========================================================================
   DakMitra — My Letters Helpers (Phase 3)
   - Priority suggested due-date offsets (Most Immediate: 0, Immediate: 1,
     Urgent: 2, Time-bound: custom, Ordinary: 5)
   - Document range parser (#4, #7, #8-#11, 12-A, max 50)
   - WhatsApp tap-to-send prompt HTML (no paid API, user taps Send)
   - Action History timeline HTML
   ========================================================================= */

window.DAKMITRA_LETTERS = (function () {
  const PRIORITY_DAYS = {
    'Most Immediate': 0,
    'Immediate': 1,
    'Urgent': 2,
    'Time-bound': 0,
    'Ordinary': 5
  };
  const RECEIVED_BY = ['Email', 'Post', 'By hand', 'Drive inbox', 'Fax', 'Other'];
  const PROBLEMS = ['Not my subject', 'Enclosure missing', 'Not signed', 'Not legible'];
  const ATR_KINDS = [
    'Reply to the sender',
    'Letter to block / school officials',
    'Request for information / data',
    'Letter to an office',
    'Other'
  ];

  function suggestedDueDate(priority) {
    const days = Object.prototype.hasOwnProperty.call(PRIORITY_DAYS, priority) ? PRIORITY_DAYS[priority] : 5;
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseRangesClient(raw, maxItems) {
    const cap = maxItems || 50;
    const text = String(raw || '').trim();
    if (!text) return [];
    const tokens = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    const out = [];
    const seen = {};
    const push = (v) => {
      const k = String(v).toUpperCase();
      if (!seen[k] && out.length < cap) { seen[k] = true; out.push(k); }
    };
    tokens.forEach((tok) => {
      const m = tok.match(/^#?(\d+)\s*[-–to]+\s*#?(\d+)$/i);
      if (m) {
        const a = parseInt(m[1], 10);
        const b = parseInt(m[2], 10);
        if (Number.isFinite(a) && Number.isFinite(b) && b >= a && (b - a) <= 100) {
          for (let i = a; i <= b; i++) push(String(i));
          return;
        }
      }
      const single = tok.replace(/^(?:#|no\.?\s*)/i, '').trim();
      if (/^\d+(?:\.\d+)?(?:-[A-Za-z]+)?$/.test(single)) push(single);
    });
    return out;
  }

  function stateBadgeClass(st) {
    if (st === 'Closed') return 'b-sage';
    if (st === 'Action taken') return 'b-info';
    if (st === 'Returned' || st === 'Not my subject') return 'b-danger';
    return 'b-amber';
  }

  function renderWaPromptHtml(waList, esc) {
    if (!Array.isArray(waList) || !waList.length) return '';
    return `<div class="draft-restore-bar" style="margin:0 0 14px">
      <span><strong>Share on WhatsApp (tap to send):</strong></span>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${waList.map((w) => `<a class="btn btn-sage btn-xs" href="${esc(w.url)}" target="_blank" rel="noopener">WhatsApp ${esc(w.name)}${w.role ? ` (${esc(w.role)})` : ''}</a>`).join('')}
      </div>
    </div>`;
  }

  function renderHistoryHtml(history, esc, fmtDate) {
    if (!Array.isArray(history) || !history.length) return '<p class="tiny muted">No history recorded yet.</p>';
    return `<div class="rcp-list">${history.map((h) => `
      <div class="rcp-row" style="flex-direction:column;align-items:flex-start;gap:3px">
        <div style="display:flex;justify-content:space-between;width:100%;gap:8px;flex-wrap:wrap">
          <span><strong class="mono">${esc(h.StepNo)}.</strong> <strong>${esc(h.EventType)}</strong> · ${esc(h.ActorName || h.ActorEmail)}</span>
          <span class="tiny muted">${esc(fmtDate(h.CreatedAt))}</span>
        </div>
        ${h.Note ? `<div class="small">${esc(h.Note)}</div>` : ''}
        ${h.VerbalOrders ? `<div class="tiny muted"><strong>Verbal orders:</strong> ${esc(h.VerbalOrders)}</div>` : ''}
        ${h.DelayReason ? `<div class="tiny" style="color:var(--danger)"><strong>Delay reason:</strong> ${esc(h.DelayReason)}</div>` : ''}
        ${h.LetterDocNos ? `<div class="tiny muted"><strong>Letters:</strong> ${esc(h.LetterDocNos)}</div>` : ''}
        ${h.AttachedDocNos ? `<div class="tiny muted"><strong>Attached:</strong> ${esc(h.AttachedDocNos)}</div>` : ''}
      </div>
    `).join('')}</div>`;
  }

  return {
    PRIORITY_DAYS,
    RECEIVED_BY,
    PROBLEMS,
    ATR_KINDS,
    suggestedDueDate,
    parseRangesClient,
    stateBadgeClass,
    renderWaPromptHtml,
    renderHistoryHtml
  };
})();
