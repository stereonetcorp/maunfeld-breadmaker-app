// --- ЭЛЕМЕНТЫ ---
const recipeList = document.getElementById('recipe-list');
const shoppingPanel = document.getElementById('shopping-panel');
const shoppingListEl = document.getElementById('shopping-list');
const cartBtn = document.getElementById('cart-btn');
const cartCountEl = document.getElementById('cart-count');
const closeShoppingBtn = document.getElementById('close-shopping');
const clearShoppingBtn = document.getElementById('clear-shopping');
const copyShoppingBtn = document.getElementById('copy-shopping');
const themeBtn = document.getElementById('theme-btn');

// --- СТОП-ЛИСТ ДЛЯ СПИСКА ПОКУПОК ---
const PANTRY_ITEMS = [
    'вода',
    'соль',
    'сахар',
    'дрожжи',
    'масло',
    'маргарин'
];

// --- ШРИФТ: только две кнопки A- и A+ ---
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

applyScale();

// --- ТЕМЫ ---
const THEMES = ['light', 'dark', 'bread', 'bun'];

const THEME_ICONS = {
    light: '☀️',
    dark: '🌙',
    bread: '🍞',
    bun: '🥐'
};

const THEME_NAMES = {
    light: 'Светлая',
    dark: 'Тёмная',
    bread: 'Хлебная',
    bun: 'Булочная'
};

let theme = localStorage.getItem('mbm900-theme') || 'bread';

if (!THEMES.includes(theme)) {
    theme = 'bread';
}

function applyTheme() {
    document.body.setAttribute('data-theme', theme);
    themeBtn.textContent = THEME_ICONS[theme];
    themeBtn.title = `Тема: ${THEME_NAMES[theme]}. Нажми, чтобы сменить.`;
}

themeBtn.addEventListener('click', () => {
    const currentIndex = THEMES.indexOf(theme);
    theme = THEMES[(currentIndex + 1) % THEMES.length];
    localStorage.setItem('mbm900-theme', theme);
    applyTheme();
});

applyTheme();

// --- ДАННЫЕ ---
let shoppingList = [];
let addedRecipes = [];
let favorites = [];
let currentFilter = 'all';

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

try {
    favorites = JSON.parse(localStorage.getItem('favorites')) || [];
} catch (e) {
    favorites = [];
}

function saveFavorites() {
    localStorage.setItem('favorites', JSON.stringify(favorites));
}

// Удаляем из избранного справки, если они случайно попали туда в старой версии
const guideTitles = new Set(
    RECIPES
        .filter(recipe => (recipe.category || 'instruction') === 'guide')
        .map(recipe => recipe.title)
);

const cleanedFavorites = favorites.filter(title => !guideTitles.has(title));

if (cleanedFavorites.length !== favorites.length) {
    favorites = cleanedFavorites;
    saveFavorites();
}

function categoryLabel(category) {
    const labels = {
        instruction: 'По инструкции',
        home: 'Домашние',
        expert: 'Экспертные (БЖУ)',
        guide: 'Справка'
    };

    return labels[category] || category || 'Раздел';
}

// --- СПИСОК ПОКУПОК ---
function saveShopping() {
    localStorage.setItem('shoppingList', JSON.stringify(shoppingList));
    localStorage.setItem('addedRecipes', JSON.stringify(addedRecipes));
    renderShopping();
}

function cleanupAddedRecipes() {
    const usedRecipes = new Set(shoppingList.flatMap(item => item.recipes || []));
    addedRecipes = addedRecipes.filter(title => usedRecipes.has(title));
}

function removePantryFromShopping() {
    const cleaned = shoppingList.filter(item => {
        const name = (item.name || '').toLowerCase();

        return !PANTRY_ITEMS.some(pantry =>
            name.includes(pantry.toLowerCase())
        );
    });

    if (cleaned.length !== shoppingList.length) {
        shoppingList = cleaned;
        cleanupAddedRecipes();
        localStorage.setItem('shoppingList', JSON.stringify(shoppingList));
        localStorage.setItem('addedRecipes', JSON.stringify(addedRecipes));
    }
}

removePantryFromShopping();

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
                name,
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
        cartBtn.style.transform = 'scale(1.15)';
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
function toggleFavorite(title) {
    if (favorites.includes(title)) {
        favorites = favorites.filter(item => item !== title);
    } else {
        favorites.push(title);
    }

    saveFavorites();
    renderRecipes();
}

function renderRecipes() {
    recipeList.innerHTML = '';

    let filtered;

    if (currentFilter === 'favorite') {
        filtered = RECIPES.filter(recipe => {
            const category = recipe.category || 'instruction';
            return category !== 'guide' && favorites.includes(recipe.title);
        });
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
        const category = recipe.category || 'instruction';
        const isGuide = category === 'guide';
        const isInfo = recipe.type === 'info';

        const canAddToCart = !isGuide && !isInfo && (recipe.ingredients || '').trim().length > 0;
        const showFav = !isGuide;

        const formattedIngredients = escapeHtml(recipe.ingredients || '').replace(/\n/g, '<br>');
        const formattedInfo = escapeHtml(recipe.info || '').replace(/\n/g, '<br>');

        let bodyHtml = '';

        if (isInfo) {
            bodyHtml = `<div class="info-text">${formattedInfo}</div>`;
        } else if ((recipe.ingredients || '').trim()) {
            bodyHtml = `
                <div class="ingredients">
                    <strong>Ингредиенты:</strong><br>
                    ${formattedIngredients}
                </div>
            `;
        } else {
            bodyHtml = '<div class="info-text">Это режим хлебопечки, отдельный рецепт не требуется.</div>';
        }

        const noteHtml = recipe.note
            ? `<div class="note">💡 ${escapeHtml(recipe.note)}</div>`
            : '';

        const macrosHtml = recipe.macros
            ? `<div class="macros">📊 <b>КБЖУ примерно на 100 г:</b> ${escapeHtml(recipe.macros)}</div>`
            : '';

        const programHtml = recipe.program && !isGuide
            ? `<p class="program">⚙️ ${escapeHtml(recipe.program)}</p>`
            : '';

        const isFavorite = favorites.includes(recipe.title);
        const inList = addedRecipes.includes(recipe.title);

        let actionsHtml = '';

        if (showFav || canAddToCart) {
            actionsHtml = `
                <div class="actions">
                    ${showFav ? `
                        <button class="fav-btn ${isFavorite ? 'active' : ''}" type="button">
                            ${isFavorite ? '★ В избранном' : '☆ В избранное'}
                        </button>
                    ` : ''}

                    ${canAddToCart ? `
                        <button class="add-to-cart ${inList ? 'added' : ''}" type="button">
                            ${inList ? '✓ В списке' : '🛒 Купить'}
                        </button>
                    ` : ''}
                </div>
            `;
        }

        const card = document.createElement('div');
        card.className = 'recipe-card';

        card.innerHTML = `
            <span class="category-badge">${escapeHtml(categoryLabel(category))}</span>
            <h3>${escapeHtml(recipe.title)}</h3>
            ${programHtml}
            ${bodyHtml}
            ${noteHtml}
            ${macrosHtml}
            ${actionsHtml}
        `;

        const favBtn = card.querySelector('.fav-btn');
        if (favBtn) {
            favBtn.addEventListener('click', () => {
                toggleFavorite(recipe.title);
            });
        }

        const addBtn = card.querySelector('.add-to-cart');
        if (addBtn) {
            addBtn.addEventListener('click', () => {
                if (addedRecipes.includes(recipe.title)) {
                    openShopping();
                } else {
                    addRecipeToShopping(recipe);
                }
            });
        }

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