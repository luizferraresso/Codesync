"""Instala e testa somente os pacotes HospedJa no único Android USB autorizado."""
import hashlib
import json
from pathlib import Path
import subprocess

root=Path(__file__).resolve().parents[2]
adb=root.parent/'ferramentas-mobile/android-sdk/platform-tools/adb.exe'
apk=root/'frontend/android/app/build/outputs/apk/debug/app-debug.apk'
tests=root/'frontend/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk'
def run(*args,timeout=60):
    result=subprocess.run([str(adb),'-d',*map(str,args)],capture_output=True,text=True,encoding='utf8',errors='replace',timeout=timeout)
    if result.returncode:raise RuntimeError('ADB falhou: '+result.stderr)
    return result.stdout.strip()
if run('get-state')!='device':raise SystemExit('Conecte e autorize um único celular Android por USB.')
model=run('shell','getprop','ro.product.model')
version=run('shell','getprop','ro.build.version.release')
sdk=run('shell','getprop','ro.build.version.sdk')
for target in [apk,tests]:
    if 'Success' not in run('install','-r',target,timeout=120):raise SystemExit('Instalação interrompida; não apagar dados do aplicativo automaticamente.')
output=run('shell','am','instrument','-w','-r','br.com.codesync.hospedja.test/androidx.test.runner.AndroidJUnitRunner',timeout=240)
evidence=root/'docs/mobile/evidencias'
evidence.mkdir(exist_ok=True)
(evidence/'physical-instrumentation.txt').write_text(output+'\n',encoding='utf8')
passed='OK (4 tests)' in output
report={'deviceModel':model,'androidVersion':version,'sdk':int(sdk),'apkSha256':hashlib.sha256(apk.read_bytes()).hexdigest(),
    'passed':4 if passed else 0,'success':passed,'httpsCertificateBypassed':False,'productionBusinessWrites':False,
    'authenticationWithRealUserPerformed':False}
(evidence/'physical-device.json').write_text(json.dumps(report,indent=2),encoding='utf8')
if not passed:print(output);raise SystemExit(1)
print(json.dumps(report,ensure_ascii=False))
run('shell','am','start','-n','br.com.codesync.hospedja/.MainActivity')
