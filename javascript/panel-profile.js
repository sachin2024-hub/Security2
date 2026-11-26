const PROFILE_API = '../../php/my_profile.php';

function profileInitials(u) {
    const f = (u.first_name || u.username || '?').charAt(0);
    const l = (u.last_name || '').charAt(0);
    return (f + l).toUpperCase();
}

function renderProfilePhoto(u) {
    const box = document.getElementById('photo-box');
    box.innerHTML = u.photo_url
        ? `<img class="profile-avatar" src="${esc(u.photo_url)}" alt="Profile picture">`
        : `<div class="profile-avatar profile-avatar-fb">${esc(profileInitials(u))}</div>`;
}

function fmtProfileRole(r) {
    return { super_admin: 'Super Administrator', admin: 'Administrator', user: 'User' }[r] || r || '-';
}

function fillProfile(u) {
    const name = [u.first_name, u.middle_name, u.last_name, u.suffix].filter(Boolean).join(' ');
    document.getElementById('p-name').textContent = name || u.username;
    document.getElementById('p-id').textContent = u.id_number || '-';
    document.getElementById('p-user').textContent = u.username || '-';
    document.getElementById('p-role').textContent = fmtProfileRole(u.role);
    const set = (id, v) => { document.getElementById(id).value = v || ''; };
    set('f-email', u.email); set('f-street', u.street); set('f-brgy', u.barangay);
    set('f-city', u.city); set('f-prov', u.province); set('f-country', u.country); set('f-zip', u.zip_code);
    renderProfilePhoto(u);
}

async function loadProfile() {
    const d = await fetch(PROFILE_API + '?action=get', { credentials: 'same-origin' }).then(r => r.json());
    if (d.status === 'success') fillProfile(d.user);
    else alertBox('alert-box', d.message || 'Could not load profile.', 'error');
}

document.getElementById('profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.append('action', 'update');
    const d = await fetch(PROFILE_API, { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json());
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success' && d.user) fillProfile(d.user);
});

document.getElementById('photo-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.append('action', 'upload_photo');
    const d = await fetch(PROFILE_API, { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json());
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') {
        renderProfilePhoto({ photo_url: d.photo_url });
        e.target.reset();
    }
});

loadProfile();
