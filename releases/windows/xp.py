"""Use the same pinned YY-Thunks objects and XP exports as wekan/node-patches."""
import hashlib
from pathlib import Path
import sys
import urllib.request
import zipfile

PACKAGE = 'https://api.nuget.org/v3-flatcontainer/yy-thunks/1.2.3/yy-thunks.1.2.3.nupkg'
DIGEST = 'b6bd2e5cb854c4c822b1ceec46a14f8e9af7dc017d0d24e142ec2b6183d95685'
CONFIG = 'https://raw.githubusercontent.com/Chuyu-Team/YY-Thunks/v1.2.3/src/YY.Depends.Analyzer/Config'
TARGETS = {
    'x86': (0x14c, '5.1.2600', '3b050a47046c6a0ee8b48222f8c4bff842739dbcf02c61f195f4a451e1691d6f'),
    'x64': (0x8664, '5.2.3790', '72c1f42e6fcaa13a6d847390229e38bd1625a94a597fd9f95bf8ba39dbbf378d'),
}


def checked(path, digest):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f'Checksum mismatch for {path}')
    return data


def prepare(arch, root):
    _, version, digest = TARGETS[arch]
    root.mkdir(exist_ok=True, parents=True)
    package = root / 'thunks.zip'
    urllib.request.urlretrieve(PACKAGE, package)
    checked(package, DIGEST)
    with zipfile.ZipFile(package) as archive:
        (root / 'xp.obj').write_bytes(archive.read(f'build/native/objs/{arch}/YY_Thunks_for_WinXP.obj'))
    urllib.request.urlretrieve(f'{CONFIG}/{arch}/{version}.txt', root / 'exports.txt')
    checked(root / 'exports.txt', digest)
    minimum = '5.01' if arch == 'x86' else '5.02'
    # node-gyp imports this after its generated project settings. Link the
    # dispatchers before import libraries and use the static release CRT.
    (root / 'xp.targets').write_text(f"""<Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003">
  <ItemDefinitionGroup Condition="'$(ConfigurationType)'=='DynamicLibrary'">
    <ClCompile><RuntimeLibrary>MultiThreaded</RuntimeLibrary></ClCompile>
    <Link>
      <SubSystem>Windows</SubSystem>
      <MinimumRequiredVersion>{minimum}</MinimumRequiredVersion>
      <AdditionalDependencies>$(MSBuildThisFileDirectory)xp.obj;%(AdditionalDependencies)</AdditionalDependencies>
    </Link>
  </ItemDefinitionGroup>
</Project>
""", encoding='utf-8')


def verify(arch, root, paths):
    import pefile
    machine, version, digest = TARGETS[arch]
    exports = {}
    for line in checked(root / 'exports.txt', digest).decode('ascii').splitlines():
        if line.startswith('[') and line.endswith(']'):
            symbols = exports.setdefault(line[1:-1].lower(), set())
        elif '=' in line:
            ordinal, name = line.split('=', 1)
            symbols.update((name, '#' + ordinal))

    for path in paths:
        with pefile.PE(str(path), fast_load=True) as image:
            header = image.OPTIONAL_HEADER
            minimum = header.MajorSubsystemVersion, header.MinorSubsystemVersion
            if image.FILE_HEADER.Machine != machine or minimum > tuple(map(int, version.split('.')[:2])):
                raise ValueError(f'{path} requires a different CPU or newer Windows ({minimum})')
            image.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_IMPORT']])
            for module in image.DIRECTORY_ENTRY_IMPORT:
                dll = module.dll.decode('ascii').lower()
                if dll == 'node.exe' and path.suffix == '.node':
                    continue
                for item in module.imports:
                    name = item.name.decode('ascii') if item.name else f'#{item.ordinal}'
                    if name not in exports.get(dll, ()):
                        raise ValueError(f'{path} needs {dll}!{name}, unavailable on XP {arch}')
        print(f'Checked XP {arch} imports for {path}')


if __name__ == '__main__':
    action, arch, directory, *files = sys.argv[1:]
    if action == 'prepare':
        prepare(arch, Path(directory))
    elif action == 'verify' and files:
        verify(arch, Path(directory), map(Path, files))
    else:
        sys.exit('Expected prepare ARCH DIR or verify ARCH DIR FILE ...')
