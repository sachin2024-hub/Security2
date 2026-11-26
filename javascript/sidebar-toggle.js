/* Collapsible sidebar shared by Super Admin, Admin and Player pages.
   Load in <head> so the saved state is applied before first paint. */
(function () {
    var KEY = 'csuSidebarCollapsed';
    var root = document.documentElement;
    var MQ = window.matchMedia ? window.matchMedia('(min-width: 801px)') : { matches: true };

    function readSaved() {
        try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
    }
    function save(v) {
        try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {}
    }

    root.classList.add('sb-no-anim');
    if (readSaved()) root.classList.add('sidebar-collapsed');

    var ICON_CLOSE = '<svg class="ic-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/></svg>';
    var ICON_OPEN = '<svg class="ic-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/></svg>';

    var tip = null;
    var btn = null;

    function isCollapsed() { return root.classList.contains('sidebar-collapsed'); }

    function syncButton() {
        if (!btn) return;
        var c = isCollapsed();
        btn.setAttribute('aria-expanded', c ? 'false' : 'true');
        btn.setAttribute('aria-label', c ? 'Expand sidebar' : 'Collapse sidebar');
        btn.title = c ? 'Expand sidebar' : 'Collapse sidebar';
    }

    function hideTip() { if (tip) tip.classList.remove('show'); }

    function setCollapsed(v) {
        root.classList.toggle('sidebar-collapsed', v);
        save(v);
        syncButton();
        hideTip();
    }

    function showTip(el) {
        if (!isCollapsed() || !MQ.matches) return;
        var label = el.getAttribute('data-sb-label');
        if (!label) return;
        if (!tip) {
            tip = document.createElement('div');
            tip.className = 'sb-tip';
            tip.setAttribute('role', 'tooltip');
            document.body.appendChild(tip);
        }
        tip.textContent = label;
        var r = el.getBoundingClientRect();
        tip.style.left = (r.right + 10) + 'px';
        tip.style.top = (r.top + r.height / 2) + 'px';
        tip.classList.add('show');
    }

    function labelNav(side) {
        var links = side.querySelectorAll('.sidebar-nav a, .player-nav a');
        links.forEach(function (a) {
            var l = a.querySelector('.nav-label');
            var text = l ? l.textContent.trim() : '';
            if (text && a.getAttribute('data-sb-label') !== text) a.setAttribute('data-sb-label', text);
            if (text && !a.hasAttribute('aria-label')) a.setAttribute('aria-label', text);
        });
    }

    function setup() {
        var side = document.querySelector('.sidebar, .player-sidebar');
        if (!side) return false;

        if (!side.querySelector('.sidebar-toggle')) {
            var row = document.createElement('div');
            row.className = 'sidebar-toggle-row';
            row.innerHTML = '<button type="button" class="sidebar-toggle">' + ICON_CLOSE + ICON_OPEN + '</button>';
            side.insertBefore(row, side.firstChild);
            btn = row.firstChild;
            btn.addEventListener('click', function () { setCollapsed(!isCollapsed()); });
        } else {
            btn = side.querySelector('.sidebar-toggle');
        }
        syncButton();
        labelNav(side);

        var nav = side.querySelector('.sidebar-nav, .player-nav');
        if (nav && !nav._sbObserved) {
            nav._sbObserved = true;
            if (window.MutationObserver) {
                new MutationObserver(function () { labelNav(side); }).observe(nav, { childList: true, subtree: true, characterData: true });
            }
            nav.addEventListener('mouseover', function (e) {
                var a = e.target.closest ? e.target.closest('a') : null;
                if (a && nav.contains(a)) showTip(a);
            });
            nav.addEventListener('mouseout', hideTip);
            nav.addEventListener('focusin', function (e) {
                var a = e.target.closest ? e.target.closest('a') : null;
                if (a) showTip(a);
            });
            nav.addEventListener('focusout', hideTip);
            nav.addEventListener('scroll', hideTip);
        }
        return true;
    }

    function init() {
        // Player pages build the sidebar in their own script on DOMContentLoaded, so wait a tick.
        setTimeout(function () {
            if (!setup()) window.addEventListener('load', setup);
            requestAnimationFrame(function () {
                requestAnimationFrame(function () { root.classList.remove('sb-no-anim'); });
            });
        }, 0);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    // Keep other open tabs in sync with the saved preference.
    window.addEventListener('storage', function (e) {
        if (e.key === KEY) {
            root.classList.toggle('sidebar-collapsed', e.newValue === '1');
            syncButton();
        }
    });
})();
