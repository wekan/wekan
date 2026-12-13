#!/usr/bin/env python3
"""Append the SEA note without changing the existing LoongArch load addresses."""

import os
from pathlib import Path
import shutil
import stat
import struct
import sys

ELF_HEADER = struct.Struct('<16sHHIQQQIHHHHHH')
PROGRAM_HEADER = struct.Struct('<IIQQQQQQ')
EM_LOONGARCH = 258
ET_DYN = 3
PT_LOAD = 1
PT_NOTE = 4
PT_PHDR = 6
PF_R = 4
RESOURCE = b'NODE_SEA_BLOB\x00'
FUSE = b'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:'


def aligned(value, alignment):
    return (value + alignment - 1) & -alignment


def inject(node, blob, output):
    data = bytearray(node.read_bytes())
    if len(data) < ELF_HEADER.size:
        raise ValueError('truncated ELF header')
    ident, kind, machine, _, _, phoff, _, _, _, phentsize, phnum, *_ = ELF_HEADER.unpack_from(data)
    if ident[:7] != b'\x7fELF\x02\x01\x01' or (kind, machine) != (ET_DYN, EM_LOONGARCH):
        raise ValueError('expected a little-endian 64-bit LoongArch PIE')
    if phentsize != PROGRAM_HEADER.size or not 0 < phnum < 0xfffd:
        raise ValueError('invalid program header size or count')
    if phoff < ELF_HEADER.size or phoff + phnum * phentsize > len(data):
        raise ValueError('invalid program header table')
    segments = [PROGRAM_HEADER.unpack_from(data, phoff + i * phentsize) for i in range(phnum)]
    loads = [segment for segment in segments if segment[0] == PT_LOAD]
    phdr = [i for i, segment in enumerate(segments) if segment[0] == PT_PHDR]
    if not loads or len(phdr) != 1 or phdr[0] >= segments.index(loads[0]):
        raise ValueError('expected a program-header segment before the load segments')
    if any(segment[2] + segment[5] > len(data) or segment[5] > segment[6] for segment in loads):
        raise ValueError('invalid load segment size')
    alignment = max(segment[7] for segment in loads)
    if alignment < 8 or alignment & (alignment - 1):
        raise ValueError('invalid load segment alignment')

    fuse = data.find(FUSE)
    if fuse < 0 or data.rfind(FUSE) != fuse:
        raise ValueError('expected exactly one SEA fuse')
    flag = fuse + len(FUSE)
    if data[flag:flag + 1] != b'0':
        raise ValueError('expected an unmarked SEA fuse')

    # LIEF shifts the original load segments when enlarging the header table.
    # That breaks the LoongArch Node.js release binary during dynamic linking.
    # Map a new table and note together after both the file and existing loads.
    # Keep file offset and virtual address equal for the new load.
    position = aligned(max(len(data), max(segment[3] + segment[6] for segment in loads)), alignment)
    table_size = (phnum + 2) * phentsize
    note_position = position + table_size
    blob_size = blob.stat().st_size
    if not 0 < blob_size <= 0xffffffff:
        raise ValueError('SEA blob size is outside ELF note limits')
    note_header = struct.pack('<III', len(RESOURCE), blob_size, 0)
    note_header += RESOURCE.ljust(aligned(len(RESOURCE), 4), b'\x00')
    padded_size = aligned(blob_size, 4)
    note_size = len(note_header) + padded_size
    load_size = table_size + note_size
    segments[phdr[0]] = (PT_PHDR, PF_R, position, position, position, table_size, table_size, 8)
    segments.extend([
        (PT_LOAD, PF_R, position, position, position, load_size, load_size, alignment),
        (PT_NOTE, PF_R, note_position, note_position, note_position, note_size, note_size, 4),
    ])
    struct.pack_into('<Q', data, 32, position)
    struct.pack_into('<H', data, 56, len(segments))
    data[flag] = ord('1')

    with output.open('wb') as executable, blob.open('rb') as payload:
        executable.write(data)
        executable.seek(position)
        for segment in segments:
            executable.write(PROGRAM_HEADER.pack(*segment))
        executable.write(note_header)
        shutil.copyfileobj(payload, executable)
        executable.write(b'\x00' * (padded_size - blob_size))
    os.chmod(output, stat.S_IMODE(node.stat().st_mode))


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit('usage: sea-inject-loong64.py <node> <sea-prep.blob> <out>')
    try:
        inject(*map(Path, sys.argv[1:]))
    except (OSError, ValueError) as error:
        sys.exit(f'sea-inject-loong64: {error}')
