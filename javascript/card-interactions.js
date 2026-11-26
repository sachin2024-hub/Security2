document.addEventListener('DOMContentLoaded', function() {
    const cards = document.querySelectorAll('.position-card');
    const overlay = document.getElementById('fullscreen-overlay');
    if (!overlay) return;
    const closeBtn = document.getElementById('close-fullscreen');
    const fullscreenMedia = overlay.querySelector('.fullscreen-media');
    const fullscreenTitle = overlay.querySelector('.fullscreen-body h2');
    const fullscreenDesc = overlay.querySelector('.fullscreen-description');

    cards.forEach(card => {
        card.addEventListener('click', () => {
            const title = card.querySelector('h3').textContent;
            const description = card.getAttribute('data-description');
            const media = card.querySelector('.card-media');
            fullscreenTitle.textContent = title;
            fullscreenDesc.textContent = description;
            fullscreenMedia.style.backgroundImage = media ? media.style.backgroundImage : '';
            overlay.classList.add('active');
            document.body.style.overflow = 'hidden';
        });
    });

    function closeOverlay() {
        overlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    closeBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeOverlay();
    });
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeOverlay();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overlay.classList.contains('active')) closeOverlay();
    });
});
