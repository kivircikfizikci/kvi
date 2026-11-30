# -*- mode: python ; coding: utf-8 -*-
import os
from PyInstaller.utils.hooks import collect_data_files
from PyInstaller.utils.hooks import collect_dynamic_libs

datas = []
binaries = []
datas += collect_data_files('rapidocr')
# Keep only the detector and the Latin/Hangul recognizer used by the app.
# Bundling every optional language model would exceed GitHub's file limit.
allowed_models = {'PP-OCRv6_det_small.onnx', 'korean_PP-OCRv4_rec_mobile.onnx'}
datas = [
    entry for entry in datas
    if not entry[0].lower().endswith('.onnx')
    or os.path.basename(entry[0]) in allowed_models
]
binaries += collect_dynamic_libs('onnxruntime')


a = Analysis(
    [os.path.join(SPECPATH, 'darkwar_sync_gui.py')],
    pathex=[],
    binaries=binaries,
    datas=datas,
    hiddenimports=['onnxruntime.capi._pybind_state', 'win32timezone'],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
# Ranking OCR never reads videos or AVIF images. Omitting these optional
# codecs keeps the downloadable one-file helper below GitHub's file limit.
a.binaries = [
    entry for entry in a.binaries
    if 'opencv_videoio_ffmpeg' not in entry[0].lower()
    and '_avif' not in entry[0].lower()
    and '_imagingft' not in entry[0].lower()
    and '_imagingcms' not in entry[0].lower()
    and '_webp' not in entry[0].lower()
]
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='KVI-DarkWar-Sync',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
