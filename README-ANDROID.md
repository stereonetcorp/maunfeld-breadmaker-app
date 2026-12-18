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
```

Через несколько минут на странице **Releases** появится `MBM900-1.0.0.apk`.

Либо: **Actions → Android APK → Run workflow → version 1.0.0 → publish ✔**.

## Ключ подписи

Чтобы обновления ставились поверх установленного приложения, ключ должен быть постоянным.

Первая сборка без секретов создаёт ключ сама и кладёт его в артефакт `signing-keystore-SAVE-THIS`
(файлы `release.keystore` и `keystore.properties`). Скачайте его и добавьте секреты в
**Settings → Secrets and variables → Actions**:

| Секрет | Значение |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | содержимое `release.keystore` в base64 |
| `ANDROID_KEYSTORE_PASSWORD` | `storePassword` из `keystore.properties` |
| `ANDROID_KEY_ALIAS` | `keyAlias` (по умолчанию `mbm900`) |
| `ANDROID_KEY_PASSWORD` | `keyPassword` |

Base64 в Git Bash:

```bash
base64 -w 0 release.keystore > keystore.txt
```

Дальше все сборки подписываются этим ключом, и APK обновляет приложение без удаления.

## Локальная сборка

```bash
npm install
npm run icons
npx cap add android
npx cap sync android
npm run icons
APP_VERSION=1.0.0 npm run android:config
cd android && ./gradlew assembleRelease
```

APK: `android/app/build/outputs/apk/release/app-release.apk`.

Без `keystore.properties` release будет неподписанным — для локальной проверки используйте
`./gradlew assembleDebug`.

## Локальный просмотр интерфейса

```bash
cd docs
python3 -m http.server 8080
```

Откройте `http://localhost:8080`. Двойной клик по `index.html` не подойдёт: приложение использует
ES-модули, которым нужен http-сервер.

## Структура

```
docs/                        приложение (веб-ассеты попадают в APK)
  index.html
  styles.css
  app.js                     каталог, карточки, drawer, редактор, список покупок
  store.js                   состояние, localStorage, undo, CRUD
  panel.js                   пульт хлебопечки, показ нажатий, таймеры, звук
  recipes.js                 рецепты инструкции + домашние + экспертные + справка, buildPlan()
  sw.js                      офлайн-кэш
  manifest.webmanifest
  icons/                     icon.svg, maskable.svg (+ PNG из сборки)
assets/icon-foreground.svg   передний слой adaptive-иконки
scripts/generate-icons.mjs
scripts/configure-android.mjs
.github/workflows/android-release.yml
capacitor.config.json
package.json
```