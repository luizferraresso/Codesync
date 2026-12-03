"""Confere o APK e prepara uma cópia para instalação, sem incluir credenciais."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

root=Path(__file__).resolve().parents[1]
tools=root.parent/'ferramentas-mobile'
apk=root/'frontend/android/app/build/outputs/apk/debug/app-debug.apk'
if not apk.is_file():raise SystemExit('Execute npm run android:apk --prefix frontend primeiro.')
sdk=tools/'android-sdk'
java=next((tools/'jdk').glob('*/bin/java.exe'))
def command(*args):
    result=subprocess.run([str(arg) for arg in args],capture_output=True,text=True,encoding='utf8',errors='replace')
    if result.returncode:raise RuntimeError('Falha na ferramenta de verificação do APK: '+result.stderr)
    return result.stdout
badging=command(sdk/'build-tools/35.0.0/aapt.exe','dump','badging',apk)
assert "package: name='br.com.codesync.hospedja'" in badging
assert "sdkVersion:'23'" in badging and "targetSdkVersion:'35'" in badging
signature=command(java,'-jar',sdk/'build-tools/35.0.0/lib/apksigner.jar','verify','--verbose',apk)
assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in signature
with zipfile.ZipFile(apk) as source:
    config=json.loads(source.read('assets/capacitor.config.json'))
    assert config['server']['androidScheme']=='https' and config['server']['hostname']=='localhost'
    assert 'url' not in config['server']
    index=source.read('assets/public/index.html').decode('utf8')
    # O bundle do app é o script type="module"; o theme-init (tema antes da primeira pintura) vem antes dele.
    bundle=re.search(r'<script type="module"[^>]*src="(/assets/[^\"]+\.js)"',index).group(1)
    script=source.read('assets/public'+bundle).decode('utf8')
    assert '/assets/theme-init-v1.js' in index and 'hospedja.theme' in source.read('assets/public/assets/theme-init-v1.js').decode('utf8')
    assert 'https://44.201.28.10/api/v1' in script
destination=root.parent/'entrega-mobile/HospedJa-android-aws-debug.apk'
destination.parent.mkdir(exist_ok=True)
shutil.copy2(apk,destination)
digest=hashlib.sha256(apk.read_bytes()).hexdigest()
physical_path=root/'docs/mobile/evidencias/physical-device.json'
physical=json.loads(physical_path.read_text(encoding='utf8')) if physical_path.exists() else {}
report={'package':'br.com.codesync.hospedja','variant':'debug','minSdk':23,'targetSdk':35,'build':'SUCCESSFUL',
    'apkSha256':digest,'bytes':apk.stat().st_size,
    'signatureV2Verified':True,'apiBaseUrl':'https://44.201.28.10/api/v1','nativeOrigin':'https://localhost',
    'remoteFrontendLoaded':False,'delivery':str(destination),'physicalDeviceValidated':physical.get('success') is True and physical.get('apkSha256')==digest}
evidence=root/'docs/mobile/evidencias';evidence.mkdir(parents=True,exist_ok=True)
(evidence/'apk.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps(report,ensure_ascii=False))
