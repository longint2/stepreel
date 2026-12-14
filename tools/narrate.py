"""Synthesize a whole walkthrough in one process, using only local models."""
import json
import os
from pathlib import Path
import sys
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
HOME = ROOT / '.voice'


def lightweight(voice, zh):
    import sherpa_onnx as ort
    model = HOME / 'kokoro-int8-multi-lang-v1_1'
    kokoro = ort.OfflineTtsKokoroModelConfig(
        model=str(model / 'model.int8.onnx'), voices=str(model / 'voices.bin'),
        tokens=str(model / 'tokens.txt'),
        lexicon=','.join(str(model / name) for name in ('lexicon-zh.txt', 'lexicon-us-en.txt')))
    cfg = ort.OfflineTtsConfig(model=ort.OfflineTtsModelConfig(kokoro=kokoro, num_threads=4))
    if not cfg.validate():
        raise RuntimeError('Incomplete Kokoro model')
    tts = ort.OfflineTts(cfg)
    sid = (62 if zh else 1) if voice == 'kokoro' else int(voice.split(':')[1])
    if not 0 <= sid < tts.num_speakers:
        raise ValueError('Unknown speaker')
    def synthesize(text):
        result = tts.generate(text, sid=sid, speed=1.0)
        return np.asarray(result.samples), result.sample_rate
    return synthesize


def expressive(voice, zh):
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
    import mlx.core as mx
    from mlx_audio.tts.utils import load_model

    model = load_model(HOME / 'qwen')
    speaker = voice.split(':')[1] if ':' in voice else ('serena' if zh else 'ryan')
    style = ('语速稍快，干脆利落，轻松自然地给同事演示软件操作。'
             if zh else 'Give a friendly, brisk software demo. Sound conversational and confident, with short pauses.')
    def synthesize(text):
        mx.random.seed(42)
        parts = list(model.generate_custom_voice(
            text=text, speaker=speaker, language='chinese' if zh else 'english',
            instruct=style, temperature=.45, top_p=.9,
            max_tokens=min(1080,max(110,len(text)*(6 if zh else 3)))))
        if not parts:
            raise RuntimeError('No audio generated')
        return np.concatenate([np.asarray(part.audio).flatten() for part in parts]),parts[0].sample_rate
    return synthesize


def write_audio(dest, audio, rate):
    audio = np.array(audio, dtype=np.float32).reshape(-1)
    if not np.isfinite(audio).all() or len(audio)<rate*.18 or len(audio)>rate*90:
        raise ValueError('Invalid audio duration or samples')
    audio -= np.mean(audio)
    peak = float(np.max(np.abs(audio)))
    if peak < .001:
        raise ValueError('Empty voice track')
    active = np.flatnonzero(np.abs(audio) > peak*.006)
    # Preserve quiet consonants. Frame scheduling handles gaps between scenes.
    start = max(0, active[0]-int(.075*rate))
    end = min(len(audio), active[-1]+int(.12*rate))
    audio = audio[start:end]
    # Shorten only full stops with long near-silent gaps. Avoid time stretching speech.
    block = rate // 100
    size = len(audio) // block
    if size:
        level = np.max(np.abs(audio[:size * block].reshape(size, block)), axis=1)
        quiet = np.flatnonzero(np.diff(np.r_[False, level < peak * .006, False]))
        for a, b in reversed(quiet.reshape(-1, 2)):
            if b - a > 50 and a and b < size:
                audio = np.concatenate((audio[:(a+20)*block], audio[(b-20)*block:]))
    fade = min(len(audio)//2, int(.008*rate))
    if fade:
        audio[:fade] *= np.linspace(0,1,fade)
        audio[-fade:] *= np.linspace(1,0,fade)
    audio *= min(.89/peak,.12/max(.001,float(np.sqrt(np.mean(audio**2)))))
    with wave.open(str(dest), 'wb') as out:
        out.setparams((1,2,rate,0,'NONE','not compressed'))
        out.writeframes(np.round(audio*32767).astype('<i2').tobytes())


def main():
    request=json.load(sys.stdin)
    voice=request['voice']
    zh=request['locale'].lower().startswith('zh')
    output=Path(sys.argv[1])
    synthesize=lightweight(voice,zh) if voice.startswith('kokoro') else expressive(voice,zh)
    for i,line in enumerate(request['lines']):
        samples,rate=synthesize(line['text'])
        write_audio(output / f'{i}.wav',samples,rate)


if __name__ == '__main__':
    main()
