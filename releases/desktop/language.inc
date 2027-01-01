type TCaptionControl = class(TControl);

function LocaleKey(const Value: string): string;
begin
  Result := LowerCase(StringReplace(Value,'_','-',[rfReplaceAll]));
  if Pos('.',Result)>0 then SetLength(Result,Pos('.',Result)-1);
  if Pos('@',Result)>0 then SetLength(Result,Pos('@',Result)-1);
end;

function FindLanguage(Code: string): Integer;
var I, P: Integer;
begin
  Code := LocaleKey(Code);
  repeat
    for I := Low(Catalog) to High(Catalog) do
      if LocaleKey(Catalog[I].Code)=Code then Exit(I);
    P := LastDelimiter('-',Code);
    if P>0 then SetLength(Code,P-1);
  until P=0;
  Result := -1;
end;

function SystemLanguage: string;
{$IFDEF DARWIN}
var Preferred: CFArrayRef; Buffer: array[0..127] of Char;
{$ENDIF}
begin
  Result := GetEnvironmentVariable('WEKAN_DESKTOP_LOCALE');
  if Result='' then Result := GetLanguageID.LanguageID;
  {$IFDEF DARWIN}
  // AppleLocale can describe a different region from the display language.
  Preferred := CFLocaleCopyPreferredLanguages;
  if Assigned(Preferred) then
  try
    if (CFArrayGetCount(Preferred)>0) and
       CFStringGetCString(CFStringRef(CFArrayGetValueAtIndex(Preferred,0)),
         Buffer,SizeOf(Buffer),kCFStringEncodingUTF8) then Result := Buffer;
  finally CFRelease(Preferred) end;
  {$ENDIF}
end;

procedure TDashboard.InitLanguage;
var Saved: TStringList;
begin
  LanguageFile := IncludeTrailingPathDelimiter(DataDir)+'desktop-language.txt';
  CurrentLanguage := -1;
  if FileExists(LanguageFile) then begin
    Saved := TStringList.Create;
    try
      try
        Saved.LoadFromFile(LanguageFile);
        CurrentLanguage := FindLanguage(Trim(Saved.Text));
      except on E: EInOutError do CurrentLanguage := -1;
             on E: EFOpenError do CurrentLanguage := -1 end;
    finally Saved.Free end;
  end;
  if CurrentLanguage<0 then CurrentLanguage := FindLanguage(SystemLanguage);
  if CurrentLanguage<0 then CurrentLanguage := FindLanguage('en');
end;

function TDashboard.Tr(ID: TCaptionID): string;
begin
  Result := Catalog[CurrentLanguage].Labels[ID];
end;

procedure TDashboard.BindText(Widget: TComponent; ID: TCaptionID);
var N: Integer;
begin
  N := Length(Bindings);
  SetLength(Bindings,N+1);
  Bindings[N].Widget := Widget;
  Bindings[N].ID := ID;
end;

procedure TDashboard.ApplyLanguage;
var I, Choice: Integer; S: string;
begin
  for I := 0 to High(Bindings) do with Bindings[I] do begin
    S := Tr(ID);
    if Widget is TMenuItem then TMenuItem(Widget).Caption := S
    else begin
      if ID=txRestart then S := '↻';
      TCaptionControl(Widget).Caption := S;
      if (Widget is TButton) and (TButton(Widget).Parent is TPanel) then begin
        TButton(Widget).Hint := Tr(ID);
        TButton(Widget).ShowHint := True;
      end;
    end;
  end;
  PublicURL.TextHint := Tr(txPublicURL)+' ('+Tr(txDefault)+' http://localhost:'+Port.Text+')';
  SelectedLanguage.Caption := Tr(txLanguage)+'  ·  '+Catalog[CurrentLanguage].Name+
    '  ('+Catalog[CurrentLanguage].Code+')';
  if Catalog[CurrentLanguage].RTL then SelectedLanguage.BiDiMode := bdRightToLeft
  else SelectedLanguage.BiDiMode := bdLeftToRight;
  if not Bun then begin
    Connection.TextHint := Tr(txKeepSecret);
    Token.TextHint := Tr(txKeepSecret);
    Choice := TLSMode.ItemIndex;
    TLSMode.Items[0] := Tr(txOff);
    TLSMode.Items[1] := 'localhost';
    TLSMode.Items[2] := Tr(txPublic);
    TLSMode.ItemIndex := Choice;
  end;
  RefreshStorage;
  if Assigned(Server) then S := Tr(txRunning) else S := Tr(txStopped);
  Tray.Hint := 'WeKan · '+S;
  Status.Caption := S+' · '+DataDir;
  if Bun and SQLiteFolder.Enabled then Status.Caption := 'SQLite · '+Status.Caption;
end;

procedure TDashboard.LayoutLanguages(Sender: TObject);
var I, Columns, W: Integer;
begin
  if LanguageGrid.ClientWidth<100 then Exit;
  W := LanguageGrid.ClientWidth-24;
  Columns := Max(1,W div 185);
  if (LanguageGrid.ColCount=Columns) and (LanguageGrid.DefaultColWidth=W div Columns) then Exit;
  LanguageGrid.BeginUpdate;
  try
    LanguageGrid.ColCount := Columns;
    LanguageGrid.RowCount := (Length(Catalog)+Columns-1) div Columns;
    LanguageGrid.DefaultColWidth := W div Columns;
    for I := 0 to Columns*LanguageGrid.RowCount-1 do
      if I<Length(Catalog) then
        LanguageGrid.Cells[I mod Columns,I div Columns] := Catalog[I].Name
      else LanguageGrid.Cells[I mod Columns,I div Columns] := '';
  finally LanguageGrid.EndUpdate end;
  if LanguageGrid.Showing and LanguageGrid.HandleAllocated then begin
    LanguageGrid.Col := CurrentLanguage mod Columns;
    LanguageGrid.Row := CurrentLanguage div Columns;
  end;
end;

procedure TDashboard.SelectLanguage(Sender: TObject);
var Index: Integer; Saved: TStringList;
begin
  Index := LanguageGrid.Row*LanguageGrid.ColCount+LanguageGrid.Col;
  if (Index<0) or (Index>High(Catalog)) then Exit;
  CurrentLanguage := Index;
  ApplyLanguage;
  Saved := TStringList.Create;
  try
    Saved.Add(Catalog[Index].Code);
    ForceDirectories(DataDir);
    Saved.SaveToFile(LanguageFile);
  finally Saved.Free end;
end;

procedure TDashboard.LanguageKey(Sender: TObject; var Key: Word; Shift: TShiftState);
begin
  if (Key=13) or (Key=32) then begin
    SelectLanguage(Sender);
    Key := 0;
  end;
end;

procedure TDashboard.CreateLanguagePage;
begin
  LanguagePage := TTabSheet.Create(Pages);
  LanguagePage.PageControl := Pages;
  BindText(LanguagePage,txLanguage);
  SelectedLanguage := TLabel.Create(Self);
  SelectedLanguage.Parent := LanguagePage;
  SelectedLanguage.AutoSize := False;
  SelectedLanguage.Height := 38;
  SelectedLanguage.Layout := tlCenter;
  SelectedLanguage.Align := alTop;
  SelectedLanguage.Font.Style := [fsBold];
  LanguageGrid := TStringGrid.Create(Self);
  LanguageGrid.Parent := LanguagePage;
  LanguageGrid.Align := alClient;
  LanguageGrid.FixedCols := 0;
  LanguageGrid.FixedRows := 0;
  LanguageGrid.DefaultRowHeight := 32;
  LanguageGrid.ScrollBars := ssVertical;
  LanguageGrid.Options := [goVertLine,goHorzLine,goDrawFocusSelected,goThumbTracking];
  LanguageGrid.OnClick := @SelectLanguage;
  LanguageGrid.OnKeyDown := @LanguageKey;
  LanguageGrid.OnResize := @LayoutLanguages;
  LayoutLanguages(Self);
end;

procedure TDashboard.TrayPage(Sender: TObject);
begin
  RestoreWindow(Sender);
  case TCaptionID(TMenuItem(Sender).Tag) of
    txStorage: Pages.ActivePage := StoragePage;
    txLanguage: Pages.ActivePage := LanguagePage;
    txLog: Pages.ActivePage := LogPage;
  end;
end;

procedure TDashboard.AddTrayItem(ID: TCaptionID; Handler: TNotifyEvent);
var Item: TMenuItem;
begin
  Item := TMenuItem.Create(MenuItems);
  Item.Tag := Ord(ID);
  BindText(Item,ID);
  Item.OnClick := Handler;
  MenuItems.Items.Add(Item);
end;

procedure TDashboard.SmokeLanguage(Sender: TObject);
var I, Index: Integer;
begin
  Poll.Enabled := False;
  for I := 0 to MenuItems.Items.Count-1 do
    if MenuItems.Items[I].Tag=Ord(txLanguage) then MenuItems.Items[I].Click;
  WriteLn('Before ',SelectedLanguage.Caption);
  Index := FindLanguage(ParamStr(2));
  if Index>=0 then begin
    LanguageGrid.Col := Index mod LanguageGrid.ColCount;
    LanguageGrid.Row := Index div LanguageGrid.ColCount;
    SelectLanguage(LanguageGrid);
  end;
  WriteLn('After ',SelectedLanguage.Caption);
  WriteLn('Page ',Pages.ActivePage.Caption);
  WriteLn('Grid ',LanguageGrid.ColCount,' ',LanguageGrid.RowCount);
  for I := 0 to MenuItems.Items.Count-1 do
    WriteLn('Tray ',MenuItems.Items[I].Caption);
  Flush(Output);
  QuitDesktop(Self);
end;
