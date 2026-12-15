#!/usr/bin/env python3
"""Checks that an Android app works on phones with 16 KB memory pages.

  python3 check-16k.py Junctura.aab            fails (exit 1) when a library is not ready
  python3 check-16k.py Junctura.apk --warn     only warns

Google Play refuses updates that target Android 15 or later when a native library (.so file, 64-bit)
inside them is laid out for 4 KB pages only. Junctura's own code has no native library; plugins may
bring some. For each 64-bit library this checks that its loadable parts are aligned to 16 KB or more,
and in an APK also that a library stored without compression starts on a 16 KB boundary.
"""
import struct
import sys
import zipfile

PAGE = 16384
ABIS_64 = ('arm64-v8a', 'x86_64')


def load_alignments(data):
    """p_align of every PT_LOAD segment of an ELF file (None when it is not ELF)."""
    if data[:4] != b'\x7fELF':
        return None
    is64 = data[4] == 2
    end = '<' if data[5] == 1 else '>'
    if is64:
        phoff, = struct.unpack_from(end + 'Q', data, 0x20)
        phentsize, phnum = struct.unpack_from(end + 'HH', data, 0x36)
    else:
        phoff, = struct.unpack_from(end + 'I', data, 0x1c)
        phentsize, phnum = struct.unpack_from(end + 'HH', data, 0x2a)
    out = []
    for i in range(phnum):
        off = phoff + i * phentsize
        p_type, = struct.unpack_from(end + 'I', data, off)
        if p_type != 1:  # PT_LOAD
            continue
        p_align, = struct.unpack_from(end + ('Q' if is64 else 'I'), data, off + (0x30 if is64 else 0x1c))
        out.append(p_align)
    return out


def data_offset(zf, info):
    """Where an entry's bytes start inside the zip file."""
    zf.fp.seek(info.header_offset)
    header = zf.fp.read(30)
    name_len, extra_len = struct.unpack('<HH', header[26:30])
    return info.header_offset + 30 + name_len + extra_len


def check(path):
    problems, libs = [], []
    is_apk = path.lower().endswith('.apk')
    with zipfile.ZipFile(path) as zf:
        for info in zf.infolist():
            parts = info.filename.split('/')
            if not info.filename.endswith('.so') or 'lib' not in parts[:-1]:
                continue
            abi = parts[parts.index('lib') + 1] if len(parts) > parts.index('lib') + 2 else ''
            libs.append(info.filename)
            if abi not in ABIS_64:
                continue  # 32-bit phones do not use 16 KB pages
            aligns = load_alignments(zf.read(info))
            if aligns is None:
                problems.append(f'{info.filename} is not a native library file')
                continue
            bad = [a for a in aligns if a < PAGE or a % PAGE]
            if bad or not aligns:
                problems.append(f'{info.filename} is built for {min(bad) // 1024 if bad else "?"} KB pages; '
                                'update the plugin that brings this library')
            if is_apk and info.compress_type == zipfile.ZIP_STORED and data_offset(zf, info) % PAGE:
                problems.append(f'{info.filename} does not start on a 16 KB boundary inside the APK; '
                                'the build tools should align it (zipalign -P 16)')
    return libs, problems


if __name__ == '__main__':
    target = sys.argv[1]
    warn = '--warn' in sys.argv[2:]
    libs, problems = check(target)
    if not libs:
        print(f'{target}: no native libraries, so nothing can break on 16 KB phones.')
        sys.exit(0)
    print(f'{target}: {len(libs)} native libraries')
    for name in libs:
        print('  ' + name)
    if not problems:
        print('All 64-bit libraries are ready for 16 KB pages.')
        sys.exit(0)
    for p in problems:
        print(f'::{"warning" if warn else "error"}::Not ready for phones with 16 KB memory pages: {p}.')
    sys.exit(0 if warn else 1)
