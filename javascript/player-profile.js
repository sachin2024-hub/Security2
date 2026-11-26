function renderPhoto(user) {
    const box = document.getElementById('photo-box');
    if (user.photo_url) box.innerHTML = `<img class="avatar" src="${esc(user.photo_url)}" alt="Profile picture">`;
    else box.innerHTML = `<div class="avatar-fallback">${esc(initials(user))}</div>`;
}

async function onPlayerReady(d) {
    fillProfile(d.user, d.player);
}

// Live update: only the admin-assigned fields, so anything being typed in the form is left alone.
window.onPlayerLiveUpdate = function (d) {
    const player = d.player;
    document.getElementById('p-pos').textContent = (player && player.position) || '-';
    document.getElementById('p-jer').textContent = (player && player.jersey_number) ? '#' + player.jersey_number : '-';
    const eid = document.getElementById('p-eid');
    if (eid && player && player.employee_id) eid.textContent = player.employee_id;
};

function fillProfile(user, player) {
    const name = [user.first_name, user.middle_name, user.last_name, user.suffix].filter(Boolean).join(' ');
    document.getElementById('p-name').textContent = name || user.username;
    document.getElementById('p-eid').textContent = (player && player.employee_id) || user.employee_id || user.id_number || '-';
    document.getElementById('p-pos').textContent = (player && player.position) || '-';
    document.getElementById('p-jer').textContent = (player && player.jersey_number) ? '#' + player.jersey_number : '-';
    document.getElementById('f-email').value = user.email || '';
    document.getElementById('f-street').value = user.street || '';
    document.getElementById('f-brgy').value = user.barangay || '';
    document.getElementById('f-city').value = user.city || '';
    document.getElementById('f-prov').value = user.province || '';
    document.getElementById('f-country').value = user.country || '';
    document.getElementById('f-zip').value = user.zip_code || '';
    renderPhoto(user);
}

document.getElementById('profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.append('action', 'update_profile');
    const d = await api(API, { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success' && d.user) renderPhoto(d.user);
});

document.getElementById('photo-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.append('action', 'upload_photo');
    const d = await api(API, { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success' && d.photo) {
        document.getElementById('photo-box').innerHTML = `<img class="avatar" src="${esc(d.photo)}" alt="Profile picture">`;
    }
});
