(function () {
    const form = document.getElementById('password-form');
    if (!form) return;
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
            const d = await fetch(form.dataset.api, {
                method: 'POST',
                body: new FormData(form),
                credentials: 'same-origin'
            }).then(r => r.json());
            alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
            if (d.status === 'success') form.reset();
        } catch (err) {
            alertBox('alert-box', 'Could not change password. Please try again.', 'error');
        }
        btn.disabled = false;
    });
})();
