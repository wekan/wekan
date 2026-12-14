#!/usr/bin/env python3
"""Add a SEA note to a FreeBSD ARM64 PIE without shifting its load segments."""

import os
from pathlib import Path
import shutil
import stat
import struct
import sys

ELF_HEADER = struct.Struct('<16sHHIQQQIHHHHHH')
PROGRAM_HEADER = struct.Struct('<IIQQQQQQ')
SECTION_HEADER = struct.Struct('<IIQQQQIIQQ')
PT_LOAD, PT_INTERP, PT_NOTE, PT_PHDR = 1, 3, 4, 6
SHF_ALLOC = 2
PF_R = 4
RESOURCE = b'NODE_SEA_BLOB\x00'
FUSE = b'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:'


def aligned(value, alignment):
    return (value + alignment - 1) & -alignment


def unique_segment(segments, kind):
    matches = [segment for segment in segments if segment[0] == kind]
    if len(matches) != 1:
        raise ValueError(f'expected exactly one program header of type {kind}')
    return matches[0]


def inject(node, blob, output):
    data = bytearray(node.read_bytes())
    if len(data) < ELF_HEADER.size:
        raise ValueError('truncated ELF header')
    ident, kind, machine, _, _, phoff, shoff, _, _, phsize, phnum, shsize, shnum, _ = ELF_HEADER.unpack_from(data)
    if ident[:8] != b'\x7fELF\x02\x01\x01\x09' or (kind, machine) != (3, 183):
        raise ValueError('expected a little-endian FreeBSD ARM64 PIE')
    old_table_end = phoff + phsize * phnum
    new_table_end = old_table_end + phsize
    if (phsize != PROGRAM_HEADER.size or not 0 < phnum < 0xfffe
            or phoff < ELF_HEADER.size or new_table_end > len(data)
            or shsize != SECTION_HEADER.size or not shnum
            or shoff < new_table_end or shoff + shsize * shnum > len(data)):
        raise ValueError('invalid program or section header table')
    segments = [list(PROGRAM_HEADER.unpack_from(data, phoff + phsize * i)) for i in range(phnum)]
    interp = unique_segment(segments, PT_INTERP)
    notes = unique_segment(segments, PT_NOTE)
    phdr = unique_segment(segments, PT_PHDR)
    loads = [segment for segment in segments if segment[0] == PT_LOAD]
    if (not loads or loads[0][2] != 0 or new_table_end > loads[0][5]
            or phdr[2] != phoff or phdr[5] != phnum * phsize
            or any(segment[2] + segment[5] > len(data) or segment[5] > segment[6]
                   for segment in loads)
            or any(segment[2] < old_table_end or segment[2] + segment[5] > len(data)
                   for segment in (interp, notes))):
        raise ValueError('unsupported ELF segment layout')
    alignment = max(segment[7] for segment in loads)
    if alignment < 8 or alignment & (alignment - 1):
        raise ValueError('invalid ELF load alignment')
    fuse = data.find(FUSE)
    if fuse < new_table_end or data.rfind(FUSE) != fuse or data[fuse + len(FUSE):fuse + len(FUSE) + 1] != b'0':
        raise ValueError('expected exactly one unmarked SEA fuse')

    # FreeBSD needs the runtime's original load addresses. Keep the table in
    # place, moving the interpreter string and ABI notes out of its growth
    # area. The new read-only load holds both of those and the SEA note.
    position = aligned(max(len(data), max(segment[3] + segment[6] for segment in loads)), alignment)
    interp_data = data[interp[2]:interp[2] + interp[5]]
    notes_data = data[notes[2]:notes[2] + notes[5]]
    if len(notes_data) % 4:
        raise ValueError('ELF notes are not padded to four bytes')
    notes_position = aligned(position + len(interp_data), 4)
    blob_size = blob.stat().st_size
    if not 0 < blob_size <= 0xffffffff:
        raise ValueError('SEA blob size is outside ELF note limits')
    note_header = struct.pack('<III', len(RESOURCE), blob_size, 0)
    note_header += RESOURCE.ljust(aligned(len(RESOURCE), 4), b'\x00')
    padded_size = aligned(blob_size, 4)
    notes_size = len(notes_data) + len(note_header) + padded_size
    load_size = notes_position + notes_size - position

    for index in range(shnum):
        offset = shoff + shsize * index
        section = list(SECTION_HEADER.unpack_from(data, offset))
        if not section[2] & SHF_ALLOC or not section[5]:
            continue
        for segment, address in ((interp, position), (notes, notes_position)):
            if segment[2] <= section[4] and section[4] + section[5] <= segment[2] + segment[5]:
                section[3] += address - segment[3]
                section[4] += address - segment[2]
                SECTION_HEADER.pack_into(data, offset, *section)
                break
        else:
            if section[4] < new_table_end:
                raise ValueError('expanded ELF program table would overwrite an allocated section')

    interp[2:5] = [position] * 3
    notes[2:7] = [notes_position] * 3 + [notes_size] * 2
    phdr[5:7] = [(phnum + 1) * phsize] * 2
    segments.insert(segments.index(loads[-1]) + 1,
                    [PT_LOAD, PF_R, position, position, position, load_size, load_size, alignment])
    struct.pack_into('<H', data, 56, len(segments))
    for index, segment in enumerate(segments):
        PROGRAM_HEADER.pack_into(data, phoff + phsize * index, *segment)
    data[fuse + len(FUSE)] = ord('1')

    with output.open('wb') as executable, blob.open('rb') as payload:
        executable.write(data)
        executable.seek(position)
        executable.write(interp_data)
        executable.seek(notes_position)
        executable.write(notes_data)
        executable.write(note_header)
        shutil.copyfileobj(payload, executable)
        executable.write(b'\x00' * (padded_size - blob_size))
    os.chmod(output, stat.S_IMODE(node.stat().st_mode))


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit('usage: sea-inject-freebsd.py <node> <sea-prep.blob> <out>')
    try:
        inject(*map(Path, sys.argv[1:]))
    except (OSError, ValueError) as error:
        sys.exit(f'sea-inject-freebsd: {error}')
