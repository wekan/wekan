unit WeKanGtk;
{$mode objfpc}{$H+}

interface

implementation

uses SysUtils;

function SetEnv(Name, Value: PChar; Replace: LongInt): LongInt; cdecl; external 'c' name 'setenv';

procedure PrepareGtk;
var Modules, Kept, Item: string; Split: Integer;
begin
  // The host's GVFS modules can require newer symbols than our bundled
  // libgio and libglib provide. Use the built-in local file backend.
  SetEnv('GIO_MODULE_DIR', '/dev/null', 1);
  SetEnv('GIO_EXTRA_MODULES', '', 1);
  SetEnv('GIO_USE_VFS', 'local', 1);

  // The GTK2 bundle has no Canberra plugin. Keep accessibility modules.
  Modules := GetEnvironmentVariable('GTK_MODULES');
  Kept := '';
  while Modules <> '' do begin
    Split := Pos(':', Modules);
    if Split = 0 then Split := Length(Modules) + 1;
    Item := Copy(Modules, 1, Split - 1);
    Delete(Modules, 1, Split);
    if (Item = '') or (Item = 'canberra-gtk-module') then Continue;
    if Kept <> '' then Kept := Kept + ':';
    Kept := Kept + Item;
  end;
  SetEnv('GTK_MODULES', PChar(Kept), 1);
end;

initialization
  // Interfaces initializes GTK before the main program starts.
  PrepareGtk;
end.
