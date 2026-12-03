"""Instala ferramentas Android portáveis no workspace; não muda o Java/SDK global do Windows."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.request
import zipfile

workspace=Path(__file__).resolve().parents[2]
tools=workspace/'ferramentas-mobile'
tools.mkdir(exist_ok=True)
sdk=tools/'android-sdk'
headers={'User-Agent':'Codesync-mobile-build'}

def fetch_json(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=60) as response:return json.load(response)

def download(url,target,expected):
    if target.exists() and hashlib.file_digest(target.open('rb'),'sha256').hexdigest()==expected:return target
    print('Downloading '+target.name,flush=True)
    digest=hashlib.sha256()
    with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=120) as response,target.open('wb') as output:
        while chunk:=response.read(1024*1024):output.write(chunk);digest.update(chunk)
    if digest.hexdigest()!=expected:raise RuntimeError('Checksum divergente: '+target.name)
    print('SHA256 OK: '+target.name,flush=True)
    return target

def extract(archive,destination,strip_prefix=''):
    destination.mkdir(parents=True,exist_ok=True)
    base=destination.resolve()
    with zipfile.ZipFile(archive) as source:
        for info in source.infolist():
            if info.is_dir():continue
            name=info.filename
            if strip_prefix:
                if not name.startswith(strip_prefix):raise RuntimeError('Archive prefix divergente')
                name=name[len(strip_prefix):]
            target=(base/name).resolve()
            if not target.is_relative_to(base):raise RuntimeError('Archive path fora do destino')
            target.parent.mkdir(parents=True,exist_ok=True)
            with source.open(info) as incoming,target.open('wb') as output:
                while chunk:=incoming.read(1024*1024):output.write(chunk)

assets=fetch_json('https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse')
package=assets[0]['binary']['package']
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
    java=executor.submit(download,package['link'],tools/'jdk21.zip',package['checksum'])
    android=executor.submit(download,'https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip',tools/'android-command-tools.zip',
        '90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a')
    java_zip,android_zip=java.result(),android.result()
extract(java_zip,tools/'jdk')
extract(android_zip,sdk/'cmdline-tools/latest','cmdline-tools/')
java_home=next(folder for folder in (tools/'jdk').iterdir() if (folder/'bin/java.exe').is_file())
command=[str(java_home/'bin/java.exe'),'-Dcom.android.sdklib.toolsdir='+str(sdk/'cmdline-tools/latest'),'-classpath',
    str(sdk/'cmdline-tools/latest/lib/sdkmanager-classpath.jar'),'com.android.sdklib.tool.sdkmanager.SdkManagerCli',
    '--sdk_root='+str(sdk),'--install','platform-tools','platforms;android-35','build-tools;34.0.0','build-tools;35.0.0']
log=tools/'sdk-install.log'
with log.open('w',encoding='utf8') as output:
    result=subprocess.run(command,input='y\n'*30,text=True,stdout=output,stderr=subprocess.STDOUT)
if result.returncode:raise SystemExit('SDK install falhou; consultar '+str(log))
print('Ferramentas prontas: '+str(tools),flush=True)
print('JDK 21: '+str(java_home),flush=True)
print('SDK: '+str(sdk),flush=True)
