// --- ЛОГИКА ШРИФТА ---
let scale = parseFloat(localStorage.getItem('fontScale')) || 1;

function applyScale() {
    document.documentElement.style.setProperty('--font-scale', scale);
}

document.getElementById('decrease').onclick = () => {
    scale = Math.max(scale - 0.1, 0.8);
    localStorage.setItem('fontScale', scale);
    applyScale();
};

document.getElementById('increase').onclick = () => {
    scale = Math.min(scale + 0.1, 1.6);
    localStorage.setItem('fontScale', scale);
    applyScale();
};

document.getElementById('reset').onclick = () => {
    scale = 1;
    localStorage.setItem('fontScale', scale);
    applyScale();
};

applyScale();

// --- ОТРИСОВКА РЕЦЕПТОВ ---
const recipeList = document.getElementById('recipe-list');
recipeList.innerHTML = ''; // Очищаем заглушку

RECIPES.forEach(recipe => {
    const card = document.createElement('div');
    card.className = 'recipe-card';
    
    // Заменяем переносы строк \n на html-тег <br>
    const formattedIngredients = recipe.ingredients.replace(/\n/g, '<br>');
    
    card.innerHTML = `
        <h3>🍞 ${recipe.title}</h3>
        <p class="program">⚙️ Программа: ${recipe.program}</p>
        <div class="ingredients"><strong>Ингредиенты:</strong><br>${formattedIngredients}</div>
        ${recipe.note ? `<p class="note">💡 ${recipe.note}</p>` : ''}
    `;
    recipeList.appendChild(card);
});