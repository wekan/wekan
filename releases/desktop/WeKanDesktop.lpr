program WeKanDesktop;
{$mode objfpc}{$H+}{$codepage utf8}
{$IFDEF DARWIN}{$linkframework UserNotifications}{$ENDIF}
{$IFDEF WINDOWS}{$APPTYPE GUI}{$ENDIF}
uses
  {$IFDEF UNIX}cthreads, BaseUnix,{$ENDIF}
  {$IFDEF DARWIN}MacOSAll,{$ENDIF}
  {$IF DEFINED(LINUX) AND DEFINED(gtk2)}WeKanGtk,{$ENDIF}
  Interfaces, Math, Grids, Translations, Forms, Controls, Graphics, StdCtrls, ExtCtrls, Menus, Dialogs, ComCtrls,
  Classes, SysUtils, LazFileUtils, Process, fpjson, jsonparser, LCLIntf;

{$I wekantray.inc}
{$I desktop-languages.inc}

type
  TDashboard = class(TForm)
  private
    Bindings: array of record Widget: TComponent; ID: TCaptionID end;
    LanguageFile: string;
    CurrentLanguage: Integer;
    LanguagePage: TTabSheet;
    LanguageGrid: TStringGrid;
    SelectedLanguage: TLabel;
    Tray: TTrayIcon;
    MenuItems: TPopupMenu;
    Status: TLabel;
    Port, PublicURL: TEdit;
    Logs: TMemo;
    Poll: TTimer;
    Server, Helper: TProcess;
    Pages: TPageControl;
    LogPage, ConfigPage, StoragePage: TTabSheet;
    SQLitePath: TEdit;
    SQLiteFolder: TButton;
    Database, TLSMode, ComponentName: TComboBox;
    Connection, Token: TEdit;
    Automatic: array[0..2] of TCheckBox;
    HelperAction, HelperResult: string;
    SingleFile: Boolean;
    SmokeTicks: Integer;
    Settings: TJSONObject;
    Root, DataDir, Config, Engine, Script: string;
    Bun, Restarting, Quitting, Stopping: Boolean;
    procedure SmokeLanguage(Sender: TObject);
    procedure SmokeStorage(Sender: TObject);
    procedure InitLanguage;
    function Tr(ID: TCaptionID): string;
    procedure BindText(Widget: TComponent; ID: TCaptionID);
    procedure ApplyLanguage;
    procedure CreateLanguagePage;
    procedure LayoutLanguages(Sender: TObject);
    procedure LanguageKey(Sender: TObject; var Key: Word; Shift: TShiftState);
    procedure SelectLanguage(Sender: TObject);
    procedure TrayPage(Sender: TObject);
    procedure AddTrayItem(ID: TCaptionID; Handler: TNotifyEvent);
    procedure CreateSettingsPage;
    procedure CreateStoragePage;
    procedure RefreshStorage;
    procedure OpenFolder(Sender: TObject);
    procedure RunHelper(Sender: TObject);
    procedure ReadHelper;
    procedure LoadDatabases;
    procedure SaveDatabase;
    procedure ShowSettings(Sender: TObject);
    function Command: TProcess;
    function ExecuteCommand(var Child: TProcess): Boolean;
    procedure ActionButton(Bar: TPanel; ID: TCaptionID; Handler: TNotifyEvent);
    procedure StartServer(Sender: TObject);
    procedure StopServer(Sender: TObject);
    procedure RestartServer(Sender: TObject);
    procedure OpenServer(Sender: TObject);
    procedure Save(Sender: TObject);
    procedure Tick(Sender: TObject);
    procedure RestoreWindow(Sender: TObject);
    procedure HideWindow(Sender: TObject; var CanClose: Boolean);
    procedure QuitDesktop(Sender: TObject);
  public
    constructor Create(AOwner: TComponent); override;
    destructor Destroy; override;
  end;

const
  {$IFDEF WINDOWS}Suffix = '.exe';{$ELSE}Suffix = '';{$ENDIF}

{$I language.inc}
{$I settings.inc}

procedure TDashboard.ActionButton(Bar: TPanel; ID: TCaptionID; Handler: TNotifyEvent);
var Button: TButton;
begin
  Button := TButton.Create(Self);
  Button.Parent := Bar;
  Button.SetBounds(8 + (Bar.ControlCount - 1) * 114, 7, 110, 32);
  BindText(Button,ID);
  Button.OnClick := Handler;
  AddTrayItem(ID,Handler);
end;

procedure TDashboard.OpenFolder(Sender: TObject);
var Folder: string;
begin
  Folder := TButton(Sender).Hint;
  while (Folder<>'') and not DirectoryExists(Folder) do begin
    if ExtractFileDir(Folder)=Folder then Exit;
    Folder := ExtractFileDir(Folder);
  end;
  if Folder<>'' then OpenDocument(Folder);
end;

procedure TDashboard.RefreshStorage;
var Local: Boolean;
begin
  Local := GetEnvironmentVariable('MONGO_URL')='';
  if SingleFile and (GetEnvironmentVariable('WEKAN_DESKTOP_LOCAL_DB')<>'') then
    Local := GetEnvironmentVariable('WEKAN_DESKTOP_LOCAL_DB')='sqlite';
  if not Bun then Local := Local and (GetEnvironmentVariable('WEKAN_DB')<>'mongodb')
    and (Settings.Get('database','sqlite')='sqlite')
    and ((GetEnvironmentVariable('FERRETDB_HANDLER')='') or
         (GetEnvironmentVariable('FERRETDB_HANDLER')='sqlite'));
  if Local then SQLitePath.Text := SQLitePath.Hint
  else SQLitePath.Text := Tr(txOther);
  SQLiteFolder.Enabled := Local;
end;

procedure TDashboard.CreateStoragePage;
var Files, DB, LastDir: string; Y: Integer;
  procedure AddPath(ID: TCaptionID; const Value: string; IsFile: Boolean; IsDatabase: Boolean = False);
  var L: TLabel; Button: TButton; Field: TEdit;
  begin
    L := TLabel.Create(Self);
    L.Parent := StoragePage;
    L.SetBounds(14,Y+5,120,24);
    if IsDatabase then L.Caption := 'SQLite' else BindText(L,ID);
    Field := TEdit.Create(Self);
    Field.Parent := StoragePage;
    // A hidden Win32 tab may not have a client width until first shown.
    Field.SetBounds(140,Y,400,30);
    Field.ReadOnly := True;
    Field.Text := Value;
    Field.Hint := Value;
    Button := TButton.Create(Self);
    Button.Parent := StoragePage;
    Button.SetBounds(0,Y,112,30);
    Button.Anchors := [akTop];
    Button.AnchorParallel(akRight,14,StoragePage);
    Field.AnchorToNeighbour(akRight,9,Button);
    BindText(Button,txFolder);
    if IsFile then Button.Hint := ExtractFileDir(Value) else Button.Hint := Value;
    Button.OnClick := @OpenFolder;
    if IsDatabase then begin
      SQLitePath := Field;
      SQLiteFolder := Button;
    end;
    Inc(Y,44);
  end;
begin
  StoragePage := TTabSheet.Create(Pages);
  StoragePage.PageControl := Pages;
  BindText(StoragePage,txStorage);
  Files := IncludeTrailingPathDelimiter(DataDir);
  LastDir := ExtractFileName(ExcludeTrailingPathDelimiter(DataDir));
  if (LastDir<>'files') and (LastDir<>'wekan-files') then
    Files := Files + 'files' + PathDelim;
  DB := GetEnvironmentVariable('FERRETDB_SQLITE_DIR');
  if SingleFile or (DB='') then DB := Files + 'db'
  else if not FilenameIsAbsolute(DB) then DB := Root + DB;
  Y := 18;
  AddPath(txDataDir,DataDir,False);
  AddPath(txDatabase,IncludeTrailingPathDelimiter(ExpandFileName(DB))+'wekan.sqlite',True,True);
  AddPath(txAttachments,Files+'attachments',False);
  AddPath(txAvatars,Files+'avatars',False);
  AddPath(txSettings,Config,True);
  RefreshStorage;
end;

constructor TDashboard.Create(AOwner: TComponent);
var Bar: TPanel; TimerLabel: TLabel; Input: TFileStream; Picture: TPicture;
    DefaultPort, I: Integer; IconStream: TMemoryStream;
begin
  inherited CreateNew(AOwner);
  Caption := 'WeKan Desktop';
  Position := poScreenCenter;
  SetBounds(0, 0, 840, 570);
  Constraints.MinWidth := 830;
  Constraints.MinHeight := 525;
  Root := ExtractFilePath(ExpandFileName(ParamStr(0)));
  // The BSD and Alpine launchers keep their native entry point in desktop-libs.
  if ExtractFileName(ExcludeTrailingPathDelimiter(Root))='desktop-libs' then
    Root := ExpandFileName(Root+'..')+PathDelim;
  DataDir := GetEnvironmentVariable('WRITABLE_PATH');
  {$IFDEF DARWIN}
  if FileExists(Root + '../Resources/run-wekan.cjs') then begin
    Root := ExpandFileName(Root + '../Resources') + PathDelim;
    if DataDir = '' then DataDir := GetUserDir + 'Library/Application Support/WeKan';
  end;
  {$ENDIF}
  // Portable ZIPs keep the dashboard and writable files beside bundle/.
  if DirectoryExists(Root+'scripts') and DirectoryExists(Root+'bundle') then begin
    if DataDir='' then begin
      if DirectoryExists(Root+'wekan-files') then DataDir := Root+'wekan-files'
      else DataDir := Root+'files';
    end;
    Root := Root+'bundle'+PathDelim;
  end;
  if DataDir = '' then DataDir := Root + 'data';
  DataDir := ExpandFileName(DataDir);
  InitLanguage;
  Config := IncludeTrailingPathDelimiter(DataDir) + 'settings.json';
  Bun := FileExists(Root + 'start-bun.cjs');
  SingleFile := GetEnvironmentVariable('WEKAN_DESKTOP_SEA') <> '';
  DefaultPort := 8080;
  if SingleFile then Engine := GetEnvironmentVariable('WEKAN_DESKTOP_SEA')
  else if Bun then begin
    Engine := GetEnvironmentVariable('WEKAN_BUN_RUNTIME');
    if Engine = '' then Engine := Root + 'bun' + Suffix;
    Script := Root + 'start-bun.cjs';
    DefaultPort := 3000;
  end else begin
    Engine := Root + 'node' + Suffix;
    if FileExists(Root + 'bundle/node') then Engine := Root + 'bundle/node';
    if FileExists(Root + 'node-runtime/run-node') then Engine := Root + 'node-runtime/run-node';
    Script := Root + 'run-wekan.cjs';
  end;
  if FileExists(Config) then begin
    Input := TFileStream.Create(Config, fmOpenRead);
    try Settings := GetJSON(Input) as TJSONObject finally Input.Free end;
  end else Settings := TJSONObject.Create;
  Status := TLabel.Create(Self);
  Status.Parent := Self;
  Status.SetBounds(16, 16, 780, 26);
  TimerLabel := TLabel.Create(Self);
  TimerLabel.Parent := Self;
  TimerLabel.SetBounds(16, 62, 80, 24);
  BindText(TimerLabel,txPort);
  Port := TEdit.Create(Self);
  Port.Parent := Self;
  Port.SetBounds(62, 56, 80, 30);
  Port.Text := IntToStr(Settings.Get('port',DefaultPort));
  PublicURL := TEdit.Create(Self);
  PublicURL.Parent := Self;
  PublicURL.SetBounds(155, 56, 655, 30);
  PublicURL.Text := Settings.Get('rootURL','');
  MenuItems := TPopupMenu.Create(Self);
  AddTrayItem(txDashboard,@RestoreWindow);
  AddTrayItem(txLog,@TrayPage);
  AddTrayItem(txStorage,@TrayPage);
  AddTrayItem(txLanguage,@TrayPage);
  Bar := TPanel.Create(Self);
  Bar.Parent := Self;
  Bar.SetBounds(0, 96, 835, 48);
  Bar.BevelOuter := bvNone;
  ActionButton(Bar,txSave,@Save);
  ActionButton(Bar,txRun,@StartServer);
  ActionButton(Bar,txStop,@StopServer);
  ActionButton(Bar,txRestart,@RestartServer);
  ActionButton(Bar,txOpen,@OpenServer);
  if not Bun then ActionButton(Bar,txSettings,@ShowSettings);
  ActionButton(Bar,txExit,@QuitDesktop);
  Pages := TPageControl.Create(Self);
  Pages.Parent := Self;
  Pages.SetBounds(12, 152, ClientWidth-24, ClientHeight-164);
  Pages.Anchors := [akLeft,akTop,akRight,akBottom];
  LogPage := TTabSheet.Create(Pages);
  LogPage.PageControl := Pages;
  BindText(LogPage,txLog);
  CreateStoragePage;
  CreateLanguagePage;
  if not Bun then CreateSettingsPage;
  Pages.ActivePage := LogPage;
  Logs := TMemo.Create(Self);
  Logs.Parent := LogPage;
  Logs.Align := alClient;
  Logs.ReadOnly := True;
  Logs.ScrollBars := ssAutoBoth;
  Tray := TTrayIcon.Create(Self);
  Tray.PopupMenu := MenuItems;
  Tray.Hint := 'WeKan Desktop';
  Tray.OnClick := @RestoreWindow;
  Picture := TPicture.Create;
  IconStream := TMemoryStream.Create;
  try
    IconStream.WriteBuffer(TrayImage,SizeOf(TrayImage));
    IconStream.Position := 0;
    Picture.LoadFromStream(IconStream);
    Tray.Icon.Assign(Picture.Bitmap);
    Application.Icon.Assign(Tray.Icon);
    Icon.Assign(Tray.Icon);
  finally Picture.Free; IconStream.Free end;
  ApplyLanguage;
  Tray.Visible := True;
  OnCloseQuery := @HideWindow;
  Poll := TTimer.Create(Self);
  Poll.Interval := 200;
  Poll.OnTimer := @Tick;
  // Window-only tests quit without polling the database helper's pipes.
  if (ParamStr(1)<>'--smoke-window') and (ParamStr(1)<>'--smoke-ui')
     and not Bun and FileExists(Engine) then LoadDatabases;
  if Bun and (ParamStr(1)='--start') then StartServer(Self);
  if (ParamStr(1)='--smoke-stack') and (GetEnvironmentVariable('WRITABLE_PATH')<>'') and not FileExists(Config) then begin
    Save(Self);
    StartServer(Self);
    SmokeTicks := 1;
  end;
  if (ParamStr(1)='--smoke-language') and (GetEnvironmentVariable('WRITABLE_PATH')<>'') then
    Poll.OnTimer := @SmokeLanguage;
  if ParamStr(1)='--smoke-window' then begin
    Poll.Interval := 1000;
    Poll.OnTimer := @SmokeStorage;
  end;
  if ParamStr(1)='--smoke-ui' then begin
    Pages.ActivePage := StoragePage;
    if Icon.Empty or Application.Icon.Empty or Tray.Icon.Empty then
      raise Exception.Create('Missing WeKan icon');
    WriteLn('Dashboard ready');
    WriteLn(SelectedLanguage.Caption);
    for I := 0 to StoragePage.ControlCount-1 do
      if StoragePage.Controls[I] is TEdit then WriteLn(TEdit(StoragePage.Controls[I]).Text);
    Flush(Output);
    Poll.Interval := 2000;
    Poll.OnTimer := @SmokeStorage;
  end;
end;

procedure TDashboard.SmokeStorage(Sender: TObject);
var I, Fields, Buttons: Integer; Widget: TControl;
begin
  {$IFDEF WINDOWS}
  // The native memo and tab handles exist only after the form is shown.
  // Run the failing launch once, before switching away from the log.
  if (ParamStr(1)='--smoke-window') and (SmokeTicks=0) then begin
    if not Showing or not Logs.HandleAllocated then Halt(10);
    Inc(SmokeTicks);
    Helper := Command;
    Helper.Executable := Root;
    if ExecuteCommand(Helper) then Halt(11);
    if Assigned(Helper) then Halt(12);
    if Pages.ActivePage<>LogPage then Halt(13);
    if Logs.GetTextLen=0 then Halt(14);
  end;
  {$ENDIF}
  // Exercise the first tab switch after the native window is visible.
  if Pages.ActivePage <> StoragePage then begin
    Pages.ActivePage := StoragePage;
    Exit;
  end;
  Fields := 0;
  Buttons := 0;
  for I := 0 to StoragePage.ControlCount-1 do begin
    Widget := StoragePage.Controls[I];
    if Widget is TEdit then begin
      Inc(Fields);
      if TEdit(Widget).Text = '' then Halt(15);
      if Widget.Width < 200 then Halt(16);
    end else if Widget is TButton then Inc(Buttons)
    else Continue;
    if not TWinControl(Widget).Showing or (Widget.Left < 0) or (Widget.Width <= 0) or
       (Widget.Left + Widget.Width > StoragePage.ClientWidth) then Halt(17);
  end;
  if (Fields <> 5) or (Buttons <> 5) then Halt(18);
  QuitDesktop(Sender);
end;

procedure TDashboard.Save(Sender: TObject);
var P: Integer; S: TStringStream; Temp: string;
begin
  P := StrToIntDef(Port.Text,0);
  if (P<1) or (P>65535) then raise Exception.Create(Tr(txError)+' · '+Tr(txPort));
  if (PublicURL.Text<>'') and (Pos('http://',PublicURL.Text)<>1)
     and (Pos('https://',PublicURL.Text)<>1) then raise Exception.Create(Tr(txError)+' · '+Tr(txPublicURL));
  if not Bun then SaveDatabase;
  ForceDirectories(DataDir);
  Settings.Integers['port'] := P;
  Settings.Strings['rootURL'] := PublicURL.Text;
  Temp := GetTempFileName(IncludeTrailingPathDelimiter(DataDir),'wkn');
  try
    S := TStringStream.Create(Settings.AsJSON);
    try
      with TFileStream.Create(Temp,fmCreate, &600) do
      try CopyFrom(S,0) finally Free end;
    finally S.Free end;
    if not RenameFile(Temp, Config) then RaiseLastOSError;
  finally DeleteFile(Temp) end;
  RefreshStorage;
  Status.Caption := Tr(txSaved);
end;

procedure TDashboard.StartServer(Sender: TObject);
begin
  if Assigned(Server) then Exit;
  Server := Command;
  if SingleFile then Server.Parameters.Add('start');
  if Bun and FileExists(Root+'bunaot'+Suffix) then Server.Parameters.Add('--aot');
  Pages.ActivePage := LogPage;
  if not ExecuteCommand(Server) then Exit;
  Status.Caption := Tr(txRunning)+' · ' + DataDir;
  Tray.Hint := 'WeKan · '+Tr(txRunning);
end;

procedure TDashboard.StopServer(Sender: TObject);
begin
  if not Assigned(Server) or Stopping then Exit;
  Stopping := True;
  Status.Caption := Tr(txStop)+'…';
  Tray.Hint := 'WeKan · '+Tr(txStop)+'…';
  {$IFDEF WINDOWS}
  ExecuteProcess('taskkill.exe', ['/PID',IntToStr(Server.ProcessID),'/T','/F']);
  {$ELSE}
  fpKill(Server.ProcessID, SIGTERM);
  {$ENDIF}
end;

procedure TDashboard.RestartServer(Sender: TObject);
begin
  if not Assigned(Server) then StartServer(Self)
  else begin Restarting := True; StopServer(Self) end;
end;

procedure TDashboard.Tick(Sender: TObject);
var Buf: string; N: Integer;
begin
  if Assigned(Helper) then ReadHelper;
  if SmokeTicks>0 then begin
    Inc(SmokeTicks);
    if SmokeTicks=16 then RestartServer(Self);
    if SmokeTicks=36 then QuitDesktop(Self);
  end;
  if not Assigned(Server) then Exit;
  N := Server.Output.NumBytesAvailable;
  if N>0 then begin
    if N>65536 then N:=65536;
    SetLength(Buf,N);
    SetLength(Buf,Server.Output.Read(Buf[1],N));
    if Logs.GetTextLen>65536 then Logs.Clear;
    Logs.Append(TrimRight(Buf));
  end;
  // A short-lived child can write between the first pipe check and exit.
  if Server.Running or (Server.Output.NumBytesAvailable>0) then Exit;
  Status.Caption := Tr(txStopped)+' · ' + IntToStr(Server.ExitCode);
  if (Server.ExitCode<>0) and not Stopping then
    Logs.Append(Tr(txError)+' · '+Engine+' · '+Status.Caption);
  FreeAndNil(Server);
  Tray.Hint := 'WeKan · '+Tr(txStopped);
  Stopping := False;
  if Quitting then Application.Terminate
  else if Restarting then begin Restarting := False; StartServer(Self) end;
end;

procedure TDashboard.OpenServer(Sender: TObject);
var Address: string;
begin
  Address := GetEnvironmentVariable('ROOT_URL');
  if Address='' then Address := Settings.Get('rootURL','');
  if Address='' then begin
    Address := GetEnvironmentVariable('PORT');
    if Address='' then Address := Port.Text;
    Address := 'http://localhost:'+Address;
  end;
  if (Pos('http://',Address)=1) or (Pos('https://',Address)=1) then OpenURL(Address);
end;

procedure TDashboard.RestoreWindow(Sender: TObject);
begin WindowState := wsNormal; Show; BringToFront end;

procedure TDashboard.HideWindow(Sender: TObject; var CanClose: Boolean);
begin
  CanClose := False;
  {$IFDEF gtk2}
  // Some Linux panels do not display legacy tray icons.
  WindowState := wsMinimized;
  {$ELSE}
  Hide;
  {$ENDIF}
end;

procedure TDashboard.QuitDesktop(Sender: TObject);
begin
  Quitting := True;
  if Assigned(Server) then StopServer(Self) else Application.Terminate;
end;

destructor TDashboard.Destroy;
begin
  if Assigned(Server) then begin StopServer(Self); Server.Free end;
  Helper.Free;
  Settings.Free;
  inherited Destroy;
end;

var Dashboard: TDashboard;
begin
  Application.Initialize;
  Application.CreateForm(TDashboard,Dashboard);
  Application.Run;
end.
