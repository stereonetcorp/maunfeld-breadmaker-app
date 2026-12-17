// --- ЛОГИКА ШРИФТА ---
let scale = parseFloat(localStorage.getItem('fontScale')) || 1;
function applyScale() { document.documentElement.style.setProperty('--font-scale', scale); }
document.getElementById('decrease').onclick = () => { scale = Math.max(scale - 0.1, 0.8); localStorage.setItem('fontScale', scale); applyScale(); };
document.getElementById('increase').onclick = () => { scale = Math.min(scale + 0.1, 1.6); localStorage.setItem('fontScale', scale); applyScale(); };
document.getElementById('reset').onclick = () => { scale = 1; localStorage.setItem('fontScale', scale); applyScale(); };
applyScale();

// --- ЛОГИКА РЕЦЕПТОВ И ФИЛЬТРОВ ---
const recipeList = document.getElementById('recipe-list');
let currentFilter = 'all';

function renderRecipes() {
    recipeList.innerHTML = '';
    // Если у рецепта нет категории, считаем его рецептом из инструкции
    const filtered = RECIPES.filter(r => currentFilter === 'all' || (r.category || 'instruction') === currentFilter);

    filtered.forEach(recipe => {
        const card = document.createElement('div');
        card.className = 'recipe-card';
        const formattedIngredients = recipe.ingredients.replace(/\n/g, '<br>');
        const macrosHtml = recipe.macros ? `<div class="macros">📊 <b>КБЖУ (примерно на 100г):</b> ${recipe.macros}</div>` : '';
        
        card.innerHTML = `
            <h3>🍞 ${recipe.title}</h3>
            <p class="program">⚙️ Программа: ${recipe.program}</p>
            <div class="ingredients"><strong>Ингредиенты:</strong><br>${formattedIngredients}</div>
            ${recipe.note ? `<p class="note">💡 ${recipe.note}</p>` : ''}
            ${macrosHtml}
        `;
        recipeList.appendChild(card);
    });
}

document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.onclick = () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.filter;
        renderRecipes();
    };
});

renderRecipes();