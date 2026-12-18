/* Версия, имя приложения и подписанный release.
   Запуск: APP_VERSION=1.0.0 APP_CODE=42 npm run android:config */
import { readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const gradlePath = path.join(ROOT, 'android', 'app', 'build.gradle');
const resValues = path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'values');

const APP_NAME = 'Хлебопечь MBM-900';
const APP_ID = 'com.stereonetcorp.mbm900';
const MARK = '// mbm900-signing';

const version = (process.env.APP_VERSION || '1.0.0').replace(/^v/, '');
const parts = version.split('.').map(n => parseInt(n, 10) || 0);
const code = Number(process.env.APP_CODE || (parts[0] * 10000 + (parts[1] || 0) * 100 + (parts[2] || 0)) || 1);

let gradle = await readFile(gradlePath, 'utf8');
const before = gradle;
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${code}`);
gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
if (gradle === before) console.warn('! versionCode/versionName не найдены — оставлены значения шаблона');
await writeFile(gradlePath, gradle);

await writeFile(path.join(resValues, 'strings.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${APP_NAME}</string>
    <string name="title_activity_main">${APP_NAME}</string>
    <string name="package_name">${APP_ID}</string>
    <string name="custom_url_scheme">${APP_ID}</string>
</resources>
`);

let hasStore = false;
try { await access(path.join(ROOT, 'android', 'keystore.properties')); hasStore = true; } catch {}

if (hasStore && !gradle.includes(MARK)) {
  const block = `
${MARK}
def mbmKeystoreFile = rootProject.file("keystore.properties")
if (mbmKeystoreFile.exists()) {
    def mbmProps = new Properties()
    mbmKeystoreFile.withInputStream { mbmProps.load(it) }
    android {
        signingConfigs {
            release {
                storeFile file(mbmProps["storeFile"])
                storePassword mbmProps["storePassword"]
                keyAlias mbmProps["keyAlias"]
                keyPassword mbmProps["keyPassword"]
            }
        }
        buildTypes {
            release {
                signingConfig signingConfigs.release
                minifyEnabled false
            }
        }
    }
}
`;
  await writeFile(gradlePath, (await readFile(gradlePath, 'utf8')) + block);
  console.log('✓ release-подпись подключена');
} else if (!hasStore) {
  console.warn('! android/keystore.properties нет — release останется неподписанным');
} else {
  console.log('• блок подписи уже присутствует');
}

console.log(`✓ ${APP_NAME} · versionName ${version} · versionCode ${code}`);