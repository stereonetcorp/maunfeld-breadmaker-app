// --- ЭЛЕМЕНТЫ ---
const recipeList = document.getElementById('recipe-list');
const shoppingPanel = document.getElementById('shopping-panel');
const shoppingListEl = document.getElementById('shopping-list');
const cartBtn = document.getElementById('cart-btn');
const cartCountEl = document.getElementById('cart-count');
const closeShoppingBtn = document.getElementById('close-shopping');
const clearShoppingBtn = document.getElementById('clear-shopping');
const copyShoppingBtn = document.getElementById('copy-shopping');

// --- СТОП-ЛИСТ ---
// Эти продукты не добавляются в список покупок.
// Слово "масло" уберет любое масло: сливочное, растительное, подсолнечное и т.д.
const PANTRY_ITEMS = [
    'вода',
    'соль',
    'сахар',
    'дрожжи',
    'масло',
    'маргарин'
];

// --- ШРИФТ ---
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

// --- СПИСОК ПОКУПОК ---
let shoppingList = [];
let addedRecipes = [];

try {
    shoppingList = JSON.parse(localStorage.getItem('shoppingList')) || [];
} catch (e) {
    shoppingList = [];
}

try {
    addedRecipes = JSON.parse(localStorage.getItem('addedRecipes')) || [];
} catch (e) {
    addedRecipes = [];
}

// --- ИЗБРАННОЕ ---
let favorites = [];

try {
    favorites = JSON.parse(localStorage.getItem('favorites')) || [];
} catch (e) {
    favorites = [];
}

let currentFilter = 'all';

function saveFavorites() {
    localStorage.setItem('favorites', JSON.stringify(favorites));
}

function toggleFavorite(title) {
    if (favorites.includes(title)) {
        favorites = favorites.filter(item => item !== title);
    } else {
        favorites.push(title);
    }

    saveFavorites();
    renderRecipes();
}

function cleanupAddedRecipes() {
    const usedRecipes = new Set(shoppingList.flatMap(item => item.recipes || []));
    addedRecipes = addedRecipes.filter(title => usedRecipes.has(title));
}

// Автоматически удаляем из сохраненного списка покупок воду, соль, сахар, дрожжи и любое масло
function removePantryFromShopping() {
    const cleaned = shoppingList.filter(item => {
        const name = (item.name || '').toLowerCase();

        const isPantry = PANTRY_ITEMS.some(pantry =>
            name.includes(pantry.toLowerCase())
        );

        return !isPantry;
    });

    if (cleaned.length !== shoppingList.length) {
        shoppingList = cleaned;
        cleanupAddedRecipes();
        localStorage.setItem('shoppingList', JSON.stringify(shoppingList));
        localStorage.setItem('addedRecipes', JSON.stringify(addedRecipes));
    }
}

removePantryFromShopping();

function saveShopping() {
    localStorage.setItem('shoppingList', JSON.stringify(shoppingList));
    localStorage.setItem('addedRecipes', JSON.stringify(addedRecipes));
    renderShopping();
}

function openShopping() {
    shoppingPanel.hidden = false;
    document.body.style.overflow = 'hidden';
}

function closeShopping() {
    shoppingPanel.hidden = true;
    document.body.style.overflow = '';
}

function addRecipeToShopping(recipe) {
    const lines = (recipe.ingredients || '')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean);

    let skippedCount = 0;

    lines.forEach(line => {
        const parts = line.split(':');
        const name = parts.shift().trim();
        const amount = parts.join(':').trim();

        const isPantryItem = PANTRY_ITEMS.some(pantry =>
            name.toLowerCase().includes(pantry.toLowerCase())
        );

        if (isPantryItem) {
            skippedCount++;
            return;
        }

        const existing = shoppingList.find(
            item => item.name.toLowerCase() === name.toLowerCase()
        );

        if (existing) {
            if (amount && !existing.amounts.includes(amount)) {
                existing.amounts.push(amount);
            }

            if (!existing.recipes.includes(recipe.title)) {
                existing.recipes.push(recipe.title);
            }
        } else {
            shoppingList.push({
                name: name,
                amounts: amount ? [amount] : [],
                recipes: [recipe.title]
            });
        }
    });

    if (!addedRecipes.includes(recipe.title)) {
        addedRecipes.push(recipe.title);
    }

    saveShopping();
    renderRecipes();

    if (skippedCount > 0) {
        cartBtn.style.transform = 'scale(1.2)';
        setTimeout(() => cartBtn.style.transform = 'scale(1)', 200);
    }
}

function removeShoppingItem(index) {
    shoppingList.splice(index, 1);
    cleanupAddedRecipes();
    saveShopping();
    renderRecipes();
}

function clearShopping() {
    if (!shoppingList.length) {
        return;
    }

    if (confirm('Очистить весь список покупок?')) {
        shoppingList = [];
        addedRecipes = [];
        saveShopping();
        renderRecipes();
    }
}

function copyShopping() {
    if (!shoppingList.length) {
        return;
    }

    const text = 'Список покупок:\n' + shoppingList
        .map(item => {
            const amounts = item.amounts.length ? ': ' + item.amounts.join(' + ') : '';
            return `- ${item.name}${amounts}`;
        })
        .join('\n');

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
            .then(() => {
                const oldText = copyShoppingBtn.textContent;
                copyShoppingBtn.textContent = 'Скопировано!';
                setTimeout(() => {
                    copyShoppingBtn.textContent = oldText;
                }, 1500);
            })
            .catch(() => {
                alert(text);
            });
    } else {
        alert(text);
    }
}

function renderShopping() {
    cartCountEl.textContent = shoppingList.length;

    if (!shoppingList.length) {
        shoppingListEl.innerHTML = '<div class="empty">Список пуст. Добавь рецепт в список покупок.</div>';
        return;
    }

    shoppingListEl.innerHTML = '';

    shoppingList.forEach((item, index) => {
        const div = document.createElement('div');
        div.className = 'shopping-item';

        const amountsHtml = item.amounts.length
            ? `<div class="small">${escapeHtml(item.amounts.join(' + '))}</div>`
            : '';

        div.innerHTML = `
            <div>
                <strong>${escapeHtml(item.name)}</strong>
                ${amountsHtml}
                <div class="small">Для: ${escapeHtml(item.recipes.join(', '))}</div>
            </div>
            <button class="remove-item" type="button" data-index="${index}">Удалить</button>
        `;

        shoppingListEl.appendChild(div);
    });
}

// --- РЕЦЕПТЫ ---
function renderRecipes() {
    recipeList.innerHTML = '';

    let filtered;

    if (currentFilter === 'favorite') {
        filtered = RECIPES.filter(recipe => favorites.includes(recipe.title));
    } else {
        filtered = RECIPES.filter(recipe => {
            const category = recipe.category || 'instruction';
            return currentFilter === 'all' || category === currentFilter;
        });
    }

    if (!filtered.length) {
        if (currentFilter === 'favorite') {
            recipeList.innerHTML = '<div class="empty">Пока нет избранных рецептов. Нажми «☆ В избранное» на любом рецепте.</div>';
        } else {
            recipeList.innerHTML = '<div class="empty">Ничего не найдено.</div>';
        }

        return;
    }

    filtered.forEach(recipe => {
        const card = document.createElement('div');
        card.className = 'recipe-card';

        const formattedIngredients = (recipe.ingredients || '').replace(/\n/g, '<br>');
        const macrosHtml = recipe.macros
            ? `<div class="macros">📊 <b>КБЖУ (примерно на 100г):</b> ${escapeHtml(recipe.macros)}</div>`
            : '';

        const inList = addedRecipes.includes(recipe.title);
        const isFavorite = favorites.includes(recipe.title);

        card.innerHTML = `
            <h3>🍞 ${escapeHtml(recipe.title)}</h3>
            <p class="program">⚙️ Программа: ${escapeHtml(recipe.program)}</p>

            <div class="ingredients">
                <strong>Ингредиенты:</strong><br>
                ${formattedIngredients}
            </div>

            ${recipe.note ? `<p class="note">💡 ${escapeHtml(recipe.note)}</p>` : ''}
            ${macrosHtml}

            <button class="fav-btn ${isFavorite ? 'active' : ''}" type="button">
                ${isFavorite ? '★ В избранном' : '☆ В избранное'}
            </button>

            <button class="add-to-cart ${inList ? 'added' : ''}" type="button">
                ${inList ? '✓ Уже в списке' : '🛒 В список покупок'}
            </button>
        `;

        card.querySelector('.fav-btn').addEventListener('click', () => {
            toggleFavorite(recipe.title);
        });

        card.querySelector('.add-to-cart').addEventListener('click', () => {
            if (addedRecipes.includes(recipe.title)) {
                openShopping();
            } else {
                addRecipeToShopping(recipe);
            }
        });

        recipeList.appendChild(card);
    });
}

// --- ВСПОМОГАТЕЛЬНОЕ ---
function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

// --- СОБЫТИЯ ---
cartBtn.addEventListener('click', openShopping);
closeShoppingBtn.addEventListener('click', closeShopping);
clearShoppingBtn.addEventListener('click', clearShopping);
copyShoppingBtn.addEventListener('click', copyShopping);

shoppingPanel.addEventListener('click', event => {
    if (event.target === shoppingPanel) {
        closeShopping();
    }
});

shoppingListEl.addEventListener('click', event => {
    const button = event.target.closest('.remove-item');

    if (button) {
        removeShoppingItem(Number(button.dataset.index));
    }
});

document.querySelectorAll('.filter-btn').forEach(button => {
    button.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.classList.remove('active');
        });

        button.classList.add('active');
        currentFilter = button.dataset.filter;
        renderRecipes();
    });
});

// --- СТАРТ ---
renderRecipes();
renderShopping();