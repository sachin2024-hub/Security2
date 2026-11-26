/*
 * Shared behaviour for clickable table rows (Account Management, Admin + Super Admin).
 *
 *   initClickableRows({ tbodyId, modalId, open })
 *
 * - Clicking anywhere on a <tr data-row-id="..."> calls open(id) (the View Details modal).
 * - Clicks on controls inside the row (the three-dot menu, its items, buttons, links, inputs) are ignored,
 *   so the action menu keeps working independently.
 * - Enter / Space on a focused row opens it. Escape or a click on the dark backdrop closes the modal.
 * - The opened row is highlighted (.row-selected) until the modal closes; focus then returns to that row.
 */
(function () {
    let selectedRow = null;

    function clearSelection(restoreFocus) {
        if (!selectedRow) return;
        const row = selectedRow;
        selectedRow = null;
        row.classList.remove('row-selected');
        row.removeAttribute('aria-selected');
        if (restoreFocus && document.contains(row)) {
            try { row.focus({ preventScroll: true }); } catch (e) {}
        }
    }

    function selectRow(tr) {
        clearSelection(false);
        selectedRow = tr;
        tr.classList.add('row-selected');
        tr.setAttribute('aria-selected', 'true');
    }

    window.initClickableRows = function (opts) {
        const tbody = document.getElementById(opts.tbodyId);
        const modal = opts.modalId ? document.getElementById(opts.modalId) : null;
        if (!tbody || typeof opts.open !== 'function') return;

        function openRow(tr) {
            const id = tr.getAttribute('data-row-id');
            if (!id) return;
            selectRow(tr);
            Promise.resolve(opts.open(id)).catch(() => {}).then(() => {
                // The details could not be loaded (error shown elsewhere): do not leave a stale highlight.
                if (modal && !modal.classList.contains('show')) clearSelection(false);
            });
        }

        tbody.addEventListener('click', (ev) => {
            const tr = ev.target.closest('tr[data-row-id]');
            if (!tr || !tbody.contains(tr)) return;
            if (ev.target.closest('.row-menu, button, a, input, select, textarea, label')) return;
            openRow(tr);
        });

        tbody.addEventListener('keydown', (ev) => {
            if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
            const tr = ev.target;
            // Only when the row itself has focus, never for the buttons inside it.
            if (!tr || !tr.matches || !tr.matches('tr[data-row-id]')) return;
            ev.preventDefault();
            openRow(tr);
        });

        if (modal) {
            new MutationObserver(() => {
                if (!modal.classList.contains('show')) clearSelection(true);
            }).observe(modal, { attributes: true, attributeFilter: ['class'] });
            modal.addEventListener('click', (ev) => {
                if (ev.target === modal && typeof closeModal === 'function') closeModal(opts.modalId);
            });
            document.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape' && modal.classList.contains('show') && typeof closeModal === 'function') {
                    closeModal(opts.modalId);
                }
            });
        }
    };
})();
