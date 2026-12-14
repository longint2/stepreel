"""Install an optional, local-only voice model and its private Python environment."""
from pathlib import Path
import hashlib
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import venv

HOME = Path(__file__).resolve().parents[1] / '.voice'
MODEL = 'kokoro-int8-multi-lang-v1_1'
SHA256 = '259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c'
URL = f'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{MODEL}.tar.bz2'


def install_mlx():
    if sys.platform != 'darwin' or platform.machine() != 'arm64':
        raise SystemExit('This option requires Apple Silicon.')
    env=HOME/'mlx'
    venv.create(env, with_pip=True)
    python=env/'bin/python'
    subprocess.run([str(python),'-m','pip','install','--upgrade','pip'], check=True)
    subprocess.run([str(python),'-m','pip','install','mlx-audio==0.6.10'],check=True)
    subprocess.run([str(env/'bin/hf'),'download',
                    'mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit',
                    '--local-dir',str(HOME/'qwen'),'--include','*.json','*.safetensors','*.txt'],check=True)
    print('Ready. Use --voice qwen for a local preview.')


def install():
    if sys.version_info < (3, 12):
        raise SystemExit('Use Python 3.12 or 3.13 for setup.')
    HOME.mkdir(exist_ok=True)
    if sys.argv[1:] == ['--qwen']:
        return install_mlx()
    if not (HOME / MODEL).exists():
        with tempfile.TemporaryDirectory(dir=HOME) as location:
            archive = Path(location) / 'model.tar.bz2'
            if len(sys.argv) > 1:
                archive = Path(sys.argv[1])
            else:
                print('Downloading Kokoro v1.1 (147 MB)', flush=True)
                with urllib.request.urlopen(URL, timeout=90) as response, archive.open('wb') as out:
                    shutil.copyfileobj(response, out)
            with archive.open('rb') as src:
                if hashlib.file_digest(src, 'sha256').hexdigest() != SHA256:
                    raise SystemExit('Unexpected archive checksum. No model installed.')
            with tarfile.open(archive, 'r:bz2') as src:
                src.extractall(location, filter='data')
            (Path(location) / MODEL).rename(HOME / MODEL)
    env = HOME / 'env'
    venv.create(env, with_pip=True)
    python = env / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    subprocess.run([str(python), '-m', 'pip', 'install', 'sherpa-onnx==2.0.4', 'numpy>=2,<3'], check=True)
    print('Ready. Use --narrate to synthesize locally.')


if __name__ == '__main__':
    install()
