function loadNextIdNumber() {
    const el = document.getElementById("idNumber");
    if (!el) return;
    fetch("../php/generate_id.php")
        .then(response => response.text())
        .then(data => {
            el.value = String(data).trim();
        });
}
window.loadNextIdNumber = loadNextIdNumber;
document.addEventListener("DOMContentLoaded", loadNextIdNumber);
