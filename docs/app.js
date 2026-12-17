let scale = parseFloat(localStorage.getItem('fontScale')) || 1;

function applyScale() {
    document.documentElement.style.setProperty('--font-scale', scale);
}

document.getElementById('increase').onclick = () => {
    scale = Math.min(scale + 0.1, 1.6);
    localStorage.setItem('fontScale', scale);
    applyScale();
};

document.getElementById('decrease').onclick = () => {
    scale = Math.max(scale - 0.1, 0.8);
    localStorage.setItem('fontScale', scale);
    applyScale();
};

document.getElementById('reset').onclick = () => {
    scale = 1;
    localStorage.setItem('fontScale', scale);
    applyScale();
};

applyScale();