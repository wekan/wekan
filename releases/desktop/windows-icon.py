"""Add the desktop icon after Free Pascal has linked its own resources."""
import ctypes
from ctypes import wintypes
from pathlib import Path
import struct
import sys


def resources(ico):
    reserved, kind, count = struct.unpack_from('<HHH', ico)
    if reserved or kind != 1 or not count or len(ico) < 6 + 16 * count:
        raise ValueError('Invalid ICO directory')
    group = bytearray(ico[:6])
    images = []
    for index in range(count):
        pos = 6 + index * 16
        size, offset = struct.unpack_from('<II', ico, pos + 8)
        if not size or offset < 6 + count * 16 or offset + size > len(ico):
            raise ValueError('Invalid ICO image')
        # A PE group references RT_ICON ids instead of byte offsets.
        group.extend(ico[pos:pos + 12] + struct.pack('<H', index + 1))
        images.append((3, index + 1, ico[offset:offset + size]))
    return images + [(14, 1, bytes(group))]


def install(executable, ico):
    entries = resources(ico)
    dll = ctypes.WinDLL('kernel32', use_last_error=True)
    pointer = ctypes.c_void_p
    begin = dll.BeginUpdateResourceW
    begin.argtypes = [wintypes.LPCWSTR, wintypes.BOOL]
    begin.restype = wintypes.HANDLE
    update = dll.UpdateResourceW
    update.argtypes = [wintypes.HANDLE, pointer, pointer, wintypes.WORD, pointer, wintypes.DWORD]
    update.restype = wintypes.BOOL
    end = dll.EndUpdateResourceW
    end.argtypes = [wintypes.HANDLE, wintypes.BOOL]
    end.restype = wintypes.BOOL
    handle = begin(executable, False)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    discard = True
    try:
        for kind, name, data in entries:
            if not update(handle, kind, name, 0, data, len(data)):
                raise ctypes.WinError(ctypes.get_last_error())
        discard = False
    finally:
        if not end(handle, discard):
            raise ctypes.WinError(ctypes.get_last_error())

    # Reopen as data only. This also checks the x86 dashboard on x64 CI.
    load = dll.LoadLibraryExW
    load.argtypes = [wintypes.LPCWSTR, wintypes.HANDLE, wintypes.DWORD]
    load.restype = wintypes.HMODULE
    find = dll.FindResourceW
    find.argtypes = [wintypes.HMODULE, pointer, pointer]
    find.restype = pointer
    free = dll.FreeLibrary
    free.argtypes = [wintypes.HMODULE]
    module = load(executable, None, 2)  # LOAD_LIBRARY_AS_DATAFILE
    if not module:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        for kind, name, _ in entries:
            if not find(module, name, kind):
                raise ctypes.WinError(ctypes.get_last_error())
    finally:
        free(module)


if __name__ == '__main__':
    install(sys.argv[1], Path('../../public/favicon.ico').read_bytes())
