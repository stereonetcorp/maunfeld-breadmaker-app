# Пекарня MBM-900 — сборка Android

Веб-приложение лежит в `docs/` и работает офлайн. Android-обёртка собирается через Capacitor в GitHub Actions.

## Что делает сборка

1. Генерирует иконки: `docs/icons/*.png`, Android `mipmap-*`, adaptive-icon.
2. Создаёт Android-проект, ставит имя «Хлебопечь MBM-900», версию и versionCode.
3. Подписывает **release** APK и собирает AAB.
4. Кладёт файлы в артефакты сборки.
5. Публикует их в **GitHub Releases** — при пуше тега `v*` или ручном запуске с галочкой «Опубликовать».
6. Отдельная задача коммитит PNG-иконки в `docs/icons`, чтобы они работали на GitHub Pages.

## Выпустить релиз

```bash
git tag v1.0.0
git push origin v1.0.0