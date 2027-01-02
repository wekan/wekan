const
  TLSValues: array[0..2] of string = ('off','local','public');
  UpdateNames: array[0..2] of string = ('wekan','ferretdb','caddy');

function TDashboard.Command: TProcess;
var I: Integer;
begin
  Result := TProcess.Create(nil);
  Result.Executable := Engine;
  Result.CurrentDirectory := Root;
  for I := 1 to GetEnvironmentVariableCount do
    Result.Environment.Add(GetEnvironmentString(I));
  {$IFDEF LINUX}
  if FileExists(Root+'desktop-libs/loader') then begin
    Result.Environment.Values['LC_ALL'] := '';
    Result.Environment.Values['LOCPATH'] := '';
    Result.Environment.Values['GCONV_PATH'] := '';
  end;
  {$ENDIF}
  {$IFDEF BSD}
  if FileExists(Root+'desktop-libs/dashboard') then
    Result.Environment.Values['LD_LIBRARY_PATH'] := GetEnvironmentVariable('WEKAN_BSD_LIBRARY_PATH');
  {$ENDIF}
  Result.Environment.Values['WRITABLE_PATH'] := DataDir;
  if not SingleFile then Result.Parameters.Add(Script);
  Result.Options := [poUsePipes, poStderrToOutPut, poNoConsole];
end;

procedure TDashboard.ShowSettings(Sender: TObject);
begin
  RestoreWindow(Sender);
  Pages.ActivePage := ConfigPage;
end;

procedure TDashboard.CreateSettingsPage;
var I: Integer; Auto: TJSONObject;
  procedure LabelAt(ID: TCaptionID; Y: Integer);
  var L: TLabel;
  begin
    L := TLabel.Create(Self);
    L.Parent := ConfigPage;
    L.SetBounds(12,Y+5,125,24);
    BindText(L,ID);
    if ID=txDatabaseNote then begin
      L.AutoSize := False;
      L.SetBounds(12,Y,755,38);
      L.WordWrap := True;
    end;
  end;
  function Choice(X,Y,W: Integer): TComboBox;
  begin
    Result := TComboBox.Create(Self);
    Result.Parent := ConfigPage;
    Result.Style := csDropDownList;
    Result.SetBounds(X,Y,W,30);
  end;
  function Secret(Y: Integer): TEdit;
  begin
    Result := TEdit.Create(Self);
    Result.Parent := ConfigPage;
    Result.SetBounds(150,Y,610,30);
    Result.PasswordChar := '*';
  end;
  procedure AddAction(ID: TCaptionID; const Code: string; X,Y,W: Integer);
  var B: TButton;
  begin
    B := TButton.Create(Self);
    B.Parent := ConfigPage;
    BindText(B,ID);
    B.Hint := Code;
    B.SetBounds(X,Y,W,32);
    B.OnClick := @RunHelper;
  end;
begin
  ConfigPage := TTabSheet.Create(Pages);
  ConfigPage.PageControl := Pages;
  BindText(ConfigPage,txSettings);
  LabelAt(txPublicURL,12);
  TLSMode := Choice(150,12,164);
  TLSMode.Items.AddStrings(TLSValues);
  TLSMode.ItemIndex := Max(0,TLSMode.Items.IndexOf(Settings.Get('https','off')));
  LabelAt(txDatabase,50);
  Database := Choice(150,50,260);
  Database.Items.Add(Settings.Get('database','sqlite'));
  Database.ItemIndex := 0;
  LabelAt(txConnection,88);
  Connection := Secret(88);
  LabelAt(txToken,126);
  Token := Secret(126);
  LabelAt(txDatabaseNote,164);
  LabelAt(txAutomatic,202);
  Auto := Settings.Get('autoUpdate',TJSONObject(nil));
  for I := 0 to 2 do begin
    Automatic[I] := TCheckBox.Create(Self);
    Automatic[I].Parent := ConfigPage;
    Automatic[I].SetBounds(150+I*165,202,162,28);
    Automatic[I].Caption := UpdateNames[I];
    Automatic[I].Checked := Assigned(Auto) and Auto.Get(UpdateNames[I],False);
  end;
  ComponentName := Choice(150,240,155);
  ComponentName.Items.AddStrings(UpdateNames);
  ComponentName.ItemIndex := 0;
  AddAction(txCheck,'--check',310,240,120);
  AddAction(txDownload,'--update',435,240,120);
  AddAction(txInstall,'--install-service',150,278,215);
  AddAction(txRemove,'--remove-service',375,278,210);
end;

procedure TDashboard.SaveDatabase;
var BackendName: string; I: Integer; Auto: TJSONObject;
begin
  BackendName := Database.Text;
  if BackendName='' then raise Exception.Create(Tr(txError)+' · '+Tr(txDatabase));
  if (BackendName<>'sqlite') and (Connection.Text='') and
     ((BackendName<>Settings.Get('database','sqlite')) or (Settings.Get('connection','')='')) then
    raise Exception.Create(Tr(txError)+' · '+Tr(txConnection));
  if TLSMode.ItemIndex<>0 then
    if Pos('https://',PublicURL.Text)<>1 then raise Exception.Create(Tr(txPublicURL)+' · https://');
  if (BackendName='sqlite') or (BackendName<>Settings.Get('database','sqlite')) then begin
    Settings.Delete('connection');
    Settings.Delete('databaseToken');
  end;
  if (BackendName<>'sqlite') and (Connection.Text<>'') then Settings.Strings['connection'] := Connection.Text;
  if ((BackendName='libsql') or (BackendName='turso-cloud')) and (Token.Text<>'') then
    Settings.Strings['databaseToken'] := Token.Text;
  Settings.Strings['database'] := BackendName;
  Settings.Strings['https'] := TLSValues[TLSMode.ItemIndex];
  Auto := TJSONObject.Create;
  for I := 0 to 2 do Auto.Add(UpdateNames[I],Automatic[I].Checked);
  Settings.Objects['autoUpdate'] := Auto;
  Connection.Clear;
  Token.Clear;
end;

function TDashboard.ExecuteCommand(var Child: TProcess): Boolean;
begin
  // The initial database probe runs during form construction. A rejected
  // executable must leave the dashboard open so the user can read the error.
  Result := False;
  try
    Child.Execute;
    Result := True;
  except
    on E: Exception do begin
      Status.Caption := Tr(txError)+' · '+Child.Executable;
      FreeAndNil(Child);
      Pages.ActivePage := LogPage;
      Logs.Append(Status.Caption+' · '+E.Message);
      {$IFDEF WINDOWS}
      // ERROR_OLD_WIN_VERSION, localized by the system.
      if (Win32MajorVersion=5) and FileExists(Engine) then
        Logs.Append(StringReplace(SysErrorMessage(1150), '%1', Engine, [rfReplaceAll]));
      {$ENDIF}
    end;
  end;
end;

procedure TDashboard.LoadDatabases;
begin
  HelperAction := '--databases';
  Helper := Command;
  Helper.Parameters.Add(HelperAction);
  ExecuteCommand(Helper);
end;

procedure TDashboard.RunHelper(Sender: TObject);
begin
  if Assigned(Helper) then Exit;
  HelperAction := TButton(Sender).Hint;
  if HelperAction='--install-service' then Save(Self);
  Helper := Command;
  if SingleFile and (Pos('-service',HelperAction)>0) then begin
    Helper.Parameters.Add('autostart');
    if HelperAction='--install-service' then Helper.Parameters.Add('install')
    else Helper.Parameters.Add('remove');
  end else begin
    Helper.Parameters.Add(HelperAction);
    if (HelperAction='--check') or (HelperAction='--update') then
      Helper.Parameters.Add(ComponentName.Text);
  end;
  HelperResult := '';
  Status.Caption := TButton(Sender).Caption + '…';
  ExecuteCommand(Helper);
end;

procedure TDashboard.ReadHelper;
var S, Selected: string; N,I: Integer; Names: TJSONArray;
begin
  N := Helper.Output.NumBytesAvailable;
  if N>0 then begin
    SetLength(S,N);
    SetLength(S,Helper.Output.Read(S[1],N));
    HelperResult := HelperResult+S;
  end;
  if Helper.Running or (Helper.Output.NumBytesAvailable>0) then Exit;
  try
    if (HelperAction='--databases') and (Helper.ExitStatus=0) then begin
      Names := GetJSON(HelperResult) as TJSONArray;
      try
        Selected := Database.Text;
        Database.Items.Clear;
        for I:=0 to Names.Count-1 do Database.Items.Add(Names.Strings[I]);
        Database.ItemIndex := Database.Items.IndexOf(Selected);
      finally Names.Free end;
    end else begin
      if (Helper.ExitCode<>0) and (Trim(HelperResult)='') then
        HelperResult := Tr(txError)+' · '+Engine+' · '+HelperAction+' · '+IntToStr(Helper.ExitCode);
      Logs.Append(Trim(HelperResult));
      Status.Caption := Trim(HelperResult);
      Pages.ActivePage := LogPage;
    end;
  finally FreeAndNil(Helper) end;
end;
