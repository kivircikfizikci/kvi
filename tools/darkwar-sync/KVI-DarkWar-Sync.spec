# -*- mode: python ; coding: utf-8 -*-
import os
from PyInstaller.utils.hooks import collect_data_files

pydivert_data = collect_data_files('pydivert')

a = Analysis(
    [os.path.join(SPECPATH, 'darkwar_sync_gui.py')],
    pathex=[],
    binaries=[],
    datas=pydivert_data,
    hiddenimports=[],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='KVI-DarkWar-Sync',
    version=os.path.join(SPECPATH, 'version_info.txt') if os.path.exists(os.path.join(SPECPATH, 'version_info.txt')) else None,
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    uac_admin=True,
)
