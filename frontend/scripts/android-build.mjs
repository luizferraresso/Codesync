import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tools = path.resolve(root, '../../ferramentas-mobile');
const executable = process.platform === 'win32' ? 'java.exe' : 'java';
const portableJdk = fs.existsSync(path.join(tools, 'jdk'))
  ? fs.readdirSync(path.join(tools, 'jdk')).map(name => path.join(tools, 'jdk', name)).find(dir => fs.existsSync(path.join(dir, 'bin', executable))) : undefined;
const javaHome = process.env.MOBILE_JAVA_HOME || process.env.JAVA_HOME || portableJdk;
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(tools, 'android-sdk');
function run(file, args, options = {}) {
  const result = spawnSync(file, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) throw new Error('Não foi possível executar a ferramenta: ' + result.error.code);
  if (result.status !== 0) process.exit(result.status || 1);
}
try {
  if (!javaHome || !fs.existsSync(path.join(javaHome, 'bin', executable))) throw new Error('Configure JAVA_HOME com JDK 21 ou execute scripts/setup-mobile-tools.py.');
  const java = path.join(javaHome, 'bin', executable);
  const version = spawnSync(java, ['-version'], { encoding: 'utf8' });
  if (!/version "21[.\"]/.test(version.stderr + version.stdout)) throw new Error('Use JDK 21 neste projeto. MOBILE_JAVA_HOME permite selecionar a instalação sem mudar o Java global.');
  if (!fs.existsSync(path.join(sdk, 'platforms', 'android-35', 'android.jar'))) throw new Error('SDK Android 35 ausente; configure ANDROID_HOME ou execute scripts/setup-mobile-tools.py.');
  const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk,
    GRADLE_USER_HOME: process.env.GRADLE_USER_HOME || path.join(tools, 'gradle-cache') };
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw new Error('Execute com npm run android:apk ou npm run android:test.');
  run(process.execPath, [npmCli, 'run', 'android:sync'], { env });
  const tasks = process.argv.includes('--test') ? [':app:testDebugUnitTest', ':app:lintDebug', ':app:assembleDebugAndroidTest'] : [':app:assembleDebug'];
  run(java, ['-classpath', path.join(root, 'android/gradle/wrapper/gradle-wrapper.jar'), 'org.gradle.wrapper.GradleWrapperMain',
    ...tasks, '--no-daemon', '--no-watch-fs', '--max-workers=1', '--console=plain', '-Dorg.gradle.jvmargs=-Xmx1024m -XX:MaxMetaspaceSize=384m'],
  { cwd: path.join(root, 'android'), env });
  if (!process.argv.includes('--test')) console.log('APK: ' + path.join(root, 'android/app/build/outputs/apk/debug/app-debug.apk'));
} catch (error) { console.error(error.message); process.exitCode = 1; }
