{******************************************************************************
* HighScore Plus XRD Data Export Script
* =====================================
*
* Author: Ilya Yurev with Cline AI Assistant
* Email: i.o.yurev@yandex.ru
* Version: 1.5.0
* SchemaVersion: 2.1
* Tested compatible HighScore Version: 3.0.5.15611
* Description: Exports comprehensive X-ray diffraction (XRD) data from HighScore Plus 
*              documents in a structured, tab-separated format.
*              Schema 2.1 adds the optional per-point column ObservedESD in [DATA_POINTS]
*              and the key HasESD in [STATISTICS]. The column is written only when every
*              exported point carries an ESD (TScanPoint.IsESDPresent), so a reader never
*              sees a partially filled sigma column.
*******************************************************************************}
program ExportStructuredData;

const
  TAB = Chr(9);
  
  PHASES_HEADER = 'ID' + TAB + 'Title' + TAB + 'Formula' + TAB + 'SpaceGroup' + TAB + 
                  'Weight_Percentage' + TAB + 'ScaleFactor' + TAB + 'RBragg' + TAB +
                  'a' + TAB + 'b' + TAB + 'c' + TAB + 'alpha' + TAB + 'beta' + TAB + 'gamma' + TAB +
                  'U' + TAB + 'V' + TAB + 'W' + TAB + 'Shape1' + TAB + 'Shape2' + TAB + 'Shape3' + TAB +
                  'OverallB' + TAB + 'PrefOriParam1' + TAB + 'PrefOriH' + TAB + 'PrefOriK' + TAB + 'PrefOriL' + TAB +
                  'ICSD_Code' + TAB + 'COD_Code' + TAB + 'PCOD_Code' + TAB +
                  'Author' + TAB + 'Journal' + TAB + 'Year' + TAB + 'Publication' + TAB +
                  'Volume' + TAB + 'Density' + TAB + 'FormulaMass';
                  
  PEAKS_HEADER = 'Index' + TAB + 'Position' + TAB + 'Height' + TAB + 
                 'Area' + TAB + 'FWHM' + TAB + 'RelativeIntensity' + TAB + 'Assignment';

var
  OutputFile: TextFile;
  FileName: string;
  IsCalculatedDataPresent: Boolean;
  IsESDPresent: Boolean;

// ---------------- Helper Functions ----------------

function GetAnodeMaterialString(AnodeMaterial: Integer): string;
begin
  case AnodeMaterial of
    0: Result := 'NotUsed';
    1: Result := 'Cu';
    2: Result := 'Mo';
    3: Result := 'Co';
    4: Result := 'Ag';
    5: Result := 'Cr';
    6: Result := 'Fe';
    7: Result := 'Ni';
    8: Result := 'W';
    9: Result := 'Au';
    10: Result := 'Other';
  else
    Result := 'Unknown';
  end;
end;

function GetScanAxesTypeString(ScanAxesType: Integer): string;
begin
  case ScanAxesType of
    0: Result := 'TwoThetaOnly';
    1: Result := 'TwoThetaOmega';
    2: Result := 'Gonio';
    3: Result := 'OmegaTwoTheta';
    4: Result := 'OmegaOnly';
    5: Result := 'PHI';
    6: Result := 'PSI';
    7: Result := 'Q';
    8: Result := 'X';
    9: Result := 'Y';
    10: Result := 'Z';
    11: Result := 'StaticPSD';
    12: Result := 'None';
  else
    Result := 'Unknown';
  end;
end;

function ValidateDocumentStructure: Boolean;
begin
  Result := False;
  try
    if not Assigned(XDoc) then
    begin
      ShowMessage('Error: HighScore document is not open!');
      Exit;
    end;
    if not Assigned(XDoc.AnchorDataset) then
    begin
      ShowMessage('Error: No anchor dataset!');
      Exit;
    end;
    if not Assigned(XDoc.AnchorDataset.Scan) then
    begin
      ShowMessage('Error: No scan data!');
      Exit;
    end;
    Result := True;
  except
    ShowMessage('Error: Invalid document structure!');
  end;
end;

// ---------------- Data Formatting Functions ----------------

function SafeGetString(const Value: string): string;
begin
  try
    if Value <> '' then Result := Value else Result := 'N/A';
  except
    Result := 'N/A';
  end;
end;

function SafeGetFloat(const Value: Double): string;
var s: string;
begin
  try
    s := UpperCase(FloatToStr(Value));
    // Robust detection of NaN/Inf across different platforms/locales
    if (Pos('NAN', s) > 0) or (Pos('INF', s) > 0) or (Pos('#', s) > 0) then
      Result := 'N/A'
    else
      Result := FloatToStr(Value);
  except
    Result := 'N/A';
  end;
end;

function SafeGetInt(const Value: Integer): string;
begin
  Result := IntToStr(Value);
end;

function SafeGetBool(const Value: Boolean): string;
begin
  Result := BoolToStr(Value, True);
end;

// Formats value and its deviation (ESD) into "value +- deviation"
function SafeFormatRefinable(const V, D: Double): string;
var sV, sD: string;
begin
  try
    sV := SafeGetFloat(V);
    sD := SafeGetFloat(D);
    // Return N/A if value is missing; don't return partial formats like "N/A +- 0.01"
    if (sV = 'N/A') then 
      Result := 'N/A'
    else if (sD <> 'N/A') and (D <> 0) then
      Result := sV + ' +- ' + sD
    else
      Result := sV;
  except
    Result := 'N/A';
  end;
end;

// ---------------- Safe Property Extractors ----------------

function GetCellParam(PhaseIndex: Integer; ParamType: Integer): string;
var Phase: Variant;
begin
  try
    Phase := XDoc.AnchorDataset.Structure.Phases[PhaseIndex];
    case ParamType of
      1: Result := SafeFormatRefinable(Phase.Cell.A.Value, Phase.Cell.A.Deviation);
      2: Result := SafeFormatRefinable(Phase.Cell.B.Value, Phase.Cell.B.Deviation);
      3: Result := SafeFormatRefinable(Phase.Cell.C.Value, Phase.Cell.C.Deviation);
      4: Result := SafeFormatRefinable(Phase.Cell.Alpha.Value, Phase.Cell.Alpha.Deviation);
      5: Result := SafeFormatRefinable(Phase.Cell.Beta.Value, Phase.Cell.Beta.Deviation);
      6: Result := SafeFormatRefinable(Phase.Cell.Gamma.Value, Phase.Cell.Gamma.Deviation);
    else Result := 'N/A';
    end;
  except
    Result := 'N/A';
  end;
end;

function GetProfileParam(PhaseIndex: Integer; ParamType: Integer): string;
var Phase: Variant;
begin
  try
    Phase := XDoc.AnchorDataset.Structure.Phases[PhaseIndex];
    case ParamType of
      1: Result := SafeFormatRefinable(Phase.PhaseProfile.U.Value, Phase.PhaseProfile.U.Deviation);
      2: Result := SafeFormatRefinable(Phase.PhaseProfile.V.Value, Phase.PhaseProfile.V.Deviation);
      3: Result := SafeFormatRefinable(Phase.PhaseProfile.W.Value, Phase.PhaseProfile.W.Deviation);
      4: Result := SafeFormatRefinable(Phase.PhaseProfile.PeakShape1.Value, Phase.PhaseProfile.PeakShape1.Deviation);
      5: Result := SafeFormatRefinable(Phase.PhaseProfile.PeakShape2.Value, Phase.PhaseProfile.PeakShape2.Deviation);
      6: Result := SafeFormatRefinable(Phase.PhaseProfile.PeakShape3.Value, Phase.PhaseProfile.PeakShape3.Deviation);
      7: Result := SafeFormatRefinable(Phase.OverallB.Value, Phase.OverallB.Deviation);
    else Result := 'N/A';
    end;
  except
    Result := 'N/A';
  end;
end;

function GetWeightPct(PhaseIndex: Integer): string;
var 
  WaveLength: Double;
  WPct: Variant;
begin
  try
    WaveLength := XDoc.AnchorDataset.Radiation.KAlpha1;
    WPct := XDoc.AnchorDataset.Structure.Phases.WeightPercentage(PhaseIndex, WaveLength);
    Result := SafeFormatRefinable(WPct.Value, WPct.ESD);
  except
    Result := 'N/A';
  end;
end;

function GetCalculatedIntensityValue(Index: Integer): Double;
begin
  try
    if (Index >= 0) and (Index < XDoc.AnchorDataset.Scan.ScanPoints.Count) then
      Result := XDoc.AnchorDataset.Scan.ScanPoints[Index].CalculatedIntensity
    else
      Result := 0;
  except
    Result := 0;
  end;
end;

function GetBackgroundIntensityValue(Index: Integer): Double;
begin
  try
    if (Index >= 0) and (Index < XDoc.AnchorDataset.Scan.ScanPoints.Count) then
    begin
      if XDoc.AnchorDataset.Scan.ScanPoints[Index].IsBackgroundIntensityPresent then
        Result := XDoc.AnchorDataset.Scan.ScanPoints[Index].BackgroundIntensity
      else
        Result := 0;
    end
    else
      Result := 0;
  except
    Result := 0;
  end;
end;

function GetRelativePeakIntensity(PeakIndex: Integer): Double;
begin
  try
    if (XDoc.AnchorDataset.Peaks.Count > 0) and 
       (PeakIndex >= 0) and (PeakIndex < XDoc.AnchorDataset.Peaks.Count) and
       (XDoc.AnchorDataset.Peaks[0].Height > 0) then
    begin
      Result := (XDoc.AnchorDataset.Peaks[PeakIndex].Height / XDoc.AnchorDataset.Peaks[0].Height) * 100;
      if Result < 0 then Result := 0
      else if Result > 10000 then Result := 10000;
    end
    else Result := 100;
  except
    Result := 100;
  end;
end;

function GetPeakAssignment(PeakIndex: Integer): string;
var
  PhaseID, i: Integer;
begin
  Result := 'Unassigned';
  try
    if (PeakIndex >= 0) and (PeakIndex < XDoc.AnchorDataset.Peaks.Count) then
    begin
      PhaseID := XDoc.AnchorDataset.Peaks[PeakIndex].PhaseID;
      if PhaseID <> -1 then
      begin
        for i := 0 to XDoc.AnchorDataset.Structure.Phases.Count - 1 do
        begin
          if XDoc.AnchorDataset.Structure.Phases[i].UniqueID = PhaseID then
          begin
            Result := SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].Title);
            if Result = 'N/A' then Result := 'Phase_' + IntToStr(i);
            Break;
          end;
        end;
      end;
    end;
  except
    Result := 'Unassigned';
  end;
end;

function CheckCalculatedDataPresence: Boolean;
var 
  Count, Mid: Integer;
begin
  Result := False;
  try
    Count := XDoc.AnchorDataset.Scan.ScanPoints.Count;
    if (Count > 0) then
    begin
      Mid := Count div 2;
      // Multi-point sampling for non-zero calculated data
      if (Abs(GetCalculatedIntensityValue(0)) > 1e-9) or 
         (Abs(GetCalculatedIntensityValue(Mid)) > 1e-9) or 
         (Abs(GetCalculatedIntensityValue(Count - 1)) > 1e-9) or
         (Abs(GetCalculatedIntensityValue(Count div 4)) > 1e-9) or
         (Abs(GetCalculatedIntensityValue(3 * Count div 4)) > 1e-9) then
      begin
        Result := True;
      end;
    end;
  except
    Result := False;
  end;
end;

// Проверка полноты ESD: колонка пишется только если ESD есть у КАЖДОЙ
// выгружаемой точки. Частичная колонка дала бы полосу с дырами — хуже, чем
// честная пуассоновская оценка на стороне читателя.
function CheckESDPresence: Boolean;
var
  i, Exported: Integer;
begin
  Result := False;
  try
    Exported := 0;
    for i := 0 to XDoc.AnchorDataset.Scan.ScanPoints.Count - 1 do
    begin
      if not XDoc.AnchorDataset.Scan.ScanPoints[i].IsObservedIntensityPresent then
        Continue;
      Inc(Exported);
      if not XDoc.AnchorDataset.Scan.ScanPoints[i].IsESDPresent then
        Exit;
    end;
    Result := Exported > 0;
  except
    Result := False;
  end;
end;

// ---------------- Export Sections ----------------

const
  { Single source of truth for the version the script writes into the report.
    Updated by hand once, they diverged once: the header was raised to 1.5.0
    while the emitted string stayed 1.4.1, so a correct run reported itself as
    the previous version. Any change here must also be made in the header. }
  SCRIPT_VERSION = '1.5.0';
  SCHEMA_VERSION = '2.1';

procedure WriteSectionHeader(const SectionName: string);
begin
  Writeln(OutputFile, '[' + SectionName + ']');
end;

procedure WriteKeyValue(const Key, Value: string);
begin
  Writeln(OutputFile, Key + ': ' + Value);
end;

procedure ExportGeneralSection;
begin
  WriteSectionHeader('GENERAL');
  WriteKeyValue('ExportDate', DateTimeToStr(Now));
  WriteKeyValue('ScriptVersion', SCRIPT_VERSION);
  WriteKeyValue('SchemaVersion', SCHEMA_VERSION);
  Writeln(OutputFile, '');
end;

procedure ExportDocumentSection;
begin
  WriteSectionHeader('DOCUMENT');
  WriteKeyValue('Name', SafeGetString(XDoc.Name));
  WriteKeyValue('FileName', SafeGetString(XDoc.FileName));
  WriteKeyValue('PackageName', SafeGetString(XDoc.PackageName));
  WriteKeyValue('PackageVersion', SafeGetString(XDoc.PackageVersion));
  WriteKeyValue('NoOfVisibleScans', SafeGetInt(XDoc.NoOfVisibleScans));
  Writeln(OutputFile, '');
end;

procedure ExportFileInformationSection;
begin
  WriteSectionHeader('FILE_INFORMATION');
  WriteKeyValue('Author', SafeGetString(XDoc.FileInformation.Author));
  WriteKeyValue('Title', SafeGetString(XDoc.FileInformation.Title));
  WriteKeyValue('Category', SafeGetString(XDoc.FileInformation.Category));
  WriteKeyValue('Comment', SafeGetString(XDoc.FileInformation.Comment));
  WriteKeyValue('Company', SafeGetString(XDoc.FileInformation.Company));
  WriteKeyValue('Manager', SafeGetString(XDoc.FileInformation.Manager));
  WriteKeyValue('Keywords', SafeGetString(XDoc.FileInformation.Keywords));
  WriteKeyValue('Topic', SafeGetString(XDoc.FileInformation.Topic));
  WriteKeyValue('EditingTime [min]', SafeGetInt(XDoc.FileInformation.EditingTime));
  Writeln(OutputFile, '');
end;

procedure ExportDatasetSection;
begin
  WriteSectionHeader('DATASET');
  WriteKeyValue('Name', SafeGetString(XDoc.AnchorDataset.Name));
  WriteKeyValue('AnodeMaterial', GetAnodeMaterialString(XDoc.AnchorDataset.AnodeMaterial));
  WriteKeyValue('ScanAxesType', GetScanAxesTypeString(XDoc.AnchorDataset.ScanAxesType));
  WriteKeyValue('ClusterNumber', SafeGetInt(XDoc.AnchorDataset.ClusterNumber));
  WriteKeyValue('IsBackgroundSubtracted', SafeGetBool(XDoc.AnchorDataset.IsBackgroundSubtracted));
  WriteKeyValue('IsKAlpha2Stripped', SafeGetBool(XDoc.AnchorDataset.IsKAlpha2Stripped));
  Writeln(OutputFile, '');
end;

procedure ExportRadiationSection;
begin
  WriteSectionHeader('RADIATION');
  WriteKeyValue('KAlpha1', SafeGetFloat(XDoc.AnchorDataset.Radiation.KAlpha1));
  WriteKeyValue('KAlpha2', SafeGetFloat(XDoc.AnchorDataset.Radiation.KAlpha2));
  WriteKeyValue('KAlpha2KAlpha1Ratio', SafeGetFloat(XDoc.AnchorDataset.Radiation.KAlpha2KAlpha1Ratio));
  WriteKeyValue('KBeta', SafeGetFloat(XDoc.AnchorDataset.Radiation.KBeta));
  Writeln(OutputFile, '');
end;

procedure ExportScanPropertiesSection;
begin
  WriteSectionHeader('SCAN_PROPERTIES');
  WriteKeyValue('StepTime [sec]', SafeGetFloat(XDoc.AnchorDataset.Scan.StepTime));
  WriteKeyValue('StartPosition [deg]', SafeGetFloat(XDoc.AnchorDataset.Scan.StartPosition));
  WriteKeyValue('EndPosition [deg]', SafeGetFloat(XDoc.AnchorDataset.Scan.EndPosition));
  WriteKeyValue('StepSize [deg]', SafeGetFloat(XDoc.AnchorDataset.Scan.StepSize));
  Writeln(OutputFile, '');
end;

procedure ExportStatisticsSection;
begin
  WriteSectionHeader('STATISTICS');
  try
    WriteKeyValue('TotalPeaks', SafeGetInt(XDoc.AnchorDataset.Peaks.Count));
    WriteKeyValue('HasCalculatedData', SafeGetBool(IsCalculatedDataPresent));
    WriteKeyValue('HasESD', SafeGetBool(IsESDPresent));
  except
    WriteKeyValue('Error', 'Could not access statistics');
  end;
  Writeln(OutputFile, '');
end;

procedure ExportGlobalParametersSection;
var j: Integer;
begin
  WriteSectionHeader('GLOBAL_PARAMETERS');
  try
    if Assigned(XDoc.AnchorDataset.Structure.GlobalParameters) then
    begin
      WriteKeyValue('Rwp', SafeGetFloat(XDoc.AnchorDataset.Structure.GlobalParameters.WeightedRprofile));
      WriteKeyValue('Rp', SafeGetFloat(XDoc.AnchorDataset.Structure.GlobalParameters.Rprofile));
      WriteKeyValue('Rexp', SafeGetFloat(XDoc.AnchorDataset.Structure.GlobalParameters.Rexpected));
      WriteKeyValue('GOF', SafeGetFloat(XDoc.AnchorDataset.Structure.GlobalParameters.GoodnessOfFit));
      
      // Global Refinable values formatted as Val +- Dev
      WriteKeyValue('DifA', SafeFormatRefinable(XDoc.AnchorDataset.Structure.GlobalParameters.DifA.Value, XDoc.AnchorDataset.Structure.GlobalParameters.DifA.Deviation));
      WriteKeyValue('DifC', SafeFormatRefinable(XDoc.AnchorDataset.Structure.GlobalParameters.DifC.Value, XDoc.AnchorDataset.Structure.GlobalParameters.DifC.Deviation));
      WriteKeyValue('ZeroShift', SafeFormatRefinable(XDoc.AnchorDataset.Structure.GlobalParameters.ZeroShift.Value, XDoc.AnchorDataset.Structure.GlobalParameters.ZeroShift.Deviation));
      WriteKeyValue('SpecimenDisplacement', SafeFormatRefinable(XDoc.AnchorDataset.Structure.GlobalParameters.SpecimenDisplacement.Value, XDoc.AnchorDataset.Structure.GlobalParameters.SpecimenDisplacement.Deviation));
      
      // Background
      try
        WriteKeyValue('Background_Flat', SafeFormatRefinable(XDoc.AnchorDataset.Structure.GlobalParameters.Background.Flat.Value, XDoc.AnchorDataset.Structure.GlobalParameters.Background.Flat.Deviation));
        for j := 0 to XDoc.AnchorDataset.Structure.GlobalParameters.Background.Coefficients.Count - 1 do
        begin
          WriteKeyValue('Background_Coeff_' + IntToStr(j+1), 
            SafeFormatRefinable(XDoc.AnchorDataset.Structure.GlobalParameters.Background.Coefficients.Items[j].Value, 
                                XDoc.AnchorDataset.Structure.GlobalParameters.Background.Coefficients.Items[j].Deviation));
        end;
      except
        // Ignored if background elements unavailable
      end;
    end
    else
    begin
      WriteKeyValue('Status', 'No global parameters available');
    end;
  except
    WriteKeyValue('Error', 'Could not access global parameters.');
  end;
  Writeln(OutputFile, '');
end;

procedure ExportPhasesSection;
var
  i: Integer;
  Line: string;
begin
  if XDoc.AnchorDataset.Structure.Phases.Count > 0 then
  begin
    WriteSectionHeader('PHASES');
    Writeln(OutputFile, PHASES_HEADER);
    
    for i := 0 to XDoc.AnchorDataset.Structure.Phases.Count - 1 do
    begin
      Line := SafeGetInt(i) + TAB +
              SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].Title) + TAB +
              SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].Formula) + TAB +
              SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].SpaceGroup.LongHermannMauguinSymbol) + TAB +
              GetWeightPct(i) + TAB +
              SafeFormatRefinable(XDoc.AnchorDataset.Structure.Phases[i].ScaleFactor.Value, XDoc.AnchorDataset.Structure.Phases[i].ScaleFactor.Deviation) + TAB +
              SafeGetFloat(XDoc.AnchorDataset.Structure.Phases[i].RBragg) + TAB +
              
              GetCellParam(i, 1) + TAB + // a
              GetCellParam(i, 2) + TAB + // b
              GetCellParam(i, 3) + TAB + // c
              GetCellParam(i, 4) + TAB + // alpha
              GetCellParam(i, 5) + TAB + // beta
              GetCellParam(i, 6) + TAB + // gamma
              
              GetProfileParam(i, 1) + TAB + // U
              GetProfileParam(i, 2) + TAB + // V
              GetProfileParam(i, 3) + TAB + // W
              GetProfileParam(i, 4) + TAB + // Shape1
              GetProfileParam(i, 5) + TAB + // Shape2
              GetProfileParam(i, 6) + TAB + // Shape3
              GetProfileParam(i, 7) + TAB + // OverallB
              
              SafeFormatRefinable(XDoc.AnchorDataset.Structure.Phases[i].PreferedOrientationParameter1.Value, XDoc.AnchorDataset.Structure.Phases[i].PreferedOrientationParameter1.Deviation) + TAB +
              SafeGetFloat(XDoc.AnchorDataset.Structure.Phases[i].PrefOriDirH) + TAB +
              SafeGetFloat(XDoc.AnchorDataset.Structure.Phases[i].PrefOriDirK) + TAB +
              SafeGetFloat(XDoc.AnchorDataset.Structure.Phases[i].PrefOriDirL) + TAB +
              
              SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].BibliographicData.ICDDDatabaseCode) + TAB +
              SafeGetInt(XDoc.AnchorDataset.Structure.Phases[i].BibliographicData.CODDatabaseCode) + TAB +
              SafeGetInt(XDoc.AnchorDataset.Structure.Phases[i].BibliographicData.PCODDatabaseCode) + TAB +
              SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].BibliographicData.AuthorName) + TAB +
              SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].BibliographicData.JournalName) + TAB +
              SafeGetInt(XDoc.AnchorDataset.Structure.Phases[i].BibliographicData.JournalYear) + TAB +
              SafeGetString(XDoc.AnchorDataset.Structure.Phases[i].BibliographicData.PublicationTitle) + TAB +
              
              SafeGetFloat(XDoc.AnchorDataset.Structure.Phases[i].Cell.Volume) + TAB +
              SafeGetFloat(XDoc.AnchorDataset.Structure.Phases[i].Density) + TAB +
              SafeGetFloat(XDoc.AnchorDataset.Structure.Phases[i].FormulaMass);
              
      Writeln(OutputFile, Line);
    end;
    Writeln(OutputFile, '');
  end;
end;

procedure ExportRefinementSummarySection;
begin
  WriteSectionHeader('REFINEMENT_SUMMARY');
  try
    if Assigned(XDoc.AnchorDataset.Structure) then
    begin
      WriteKeyValue('NumberOfFreeParameters', SafeGetInt(XDoc.AnchorDataset.Structure.NumberOfFreeParameters));
      WriteKeyValue('RefinementMode', SafeGetInt(XDoc.AnchorDataset.Structure.RefinementMode));
    end
    else
    begin
      WriteKeyValue('Status', 'No refinement data available');
    end;
  except
    WriteKeyValue('Error', 'Could not access refinement summary.');
  end;
  Writeln(OutputFile, '');
end;

procedure ExportPeaksSection;
var
  i: Integer;
  Line: string;
begin
  WriteSectionHeader('PEAKS');
  Writeln(OutputFile, PEAKS_HEADER);
  
  for i := 0 to XDoc.AnchorDataset.Peaks.Count - 1 do
  begin
    Line := SafeGetInt(i) + TAB +
            SafeFormatRefinable(XDoc.AnchorDataset.Peaks[i].Position.Value, XDoc.AnchorDataset.Peaks[i].Position.Deviation) + TAB +
            SafeGetFloat(XDoc.AnchorDataset.Peaks[i].Height) + TAB +
            SafeFormatRefinable(XDoc.AnchorDataset.Peaks[i].Area.Value, XDoc.AnchorDataset.Peaks[i].Area.Deviation) + TAB +
            SafeFormatRefinable(XDoc.AnchorDataset.Peaks[i].FWHM.Value, XDoc.AnchorDataset.Peaks[i].FWHM.Deviation) + TAB +
            SafeGetFloat(GetRelativePeakIntensity(i)) + TAB +
            SafeGetString(GetPeakAssignment(i));
    Writeln(OutputFile, Line);
  end;
  Writeln(OutputFile, '');
end;

procedure ExportDataPointsSection;
var
  i: Integer;
  Line: string;
begin
  WriteSectionHeader('DATA_POINTS');
  if IsCalculatedDataPresent then
    Line := 'Position' + TAB + 'Observed' + TAB + 'Calculated' + TAB + 'Background'
  else
    Line := 'Position' + TAB + 'Observed' + TAB + 'Background';
  if IsESDPresent then
    Line := Line + TAB + 'ObservedESD';
  Writeln(OutputFile, Line);
  
  for i := 0 to XDoc.AnchorDataset.Scan.ScanPoints.Count - 1 do
  begin
    if XDoc.AnchorDataset.Scan.ScanPoints[i].IsObservedIntensityPresent then
    begin
      Line := SafeGetFloat(XDoc.AnchorDataset.Scan.ScanPoints[i].Position) + TAB +
              SafeGetFloat(XDoc.AnchorDataset.Scan.ScanPoints[i].ObservedIntensity);
      if IsCalculatedDataPresent then
        Line := Line + TAB + SafeGetFloat(GetCalculatedIntensityValue(i));
      Line := Line + TAB + SafeGetFloat(GetBackgroundIntensityValue(i));
      if IsESDPresent then
        Line := Line + TAB + SafeGetFloat(XDoc.AnchorDataset.Scan.ScanPoints[i].ESD);
      Writeln(OutputFile, Line);
    end;
  end;
end;

// ---------------- Execution ----------------

function ShowSaveDialog: Boolean;
var
  SaveDlg: TSaveDialog;
begin
  Result := False;
  SaveDlg := TSaveDialog.Create(nil);
  try
    SaveDlg.Title := 'Export Structured Data';
    SaveDlg.Filter := 'Text Files (*.txt)|*.txt|All Files (*.*)|*.*';
    SaveDlg.DefaultExt := 'txt';
    if Assigned(XDoc) and (XDoc.FileName <> '') then
    begin
      SaveDlg.FileName := ChangeFileExt(ExtractFileName(XDoc.FileName), '_XRD_Export.txt');
      SaveDlg.InitialDir := ExtractFilePath(XDoc.FileName);
    end
    else
    begin
      SaveDlg.FileName := 'XRD_Export.txt';
      SaveDlg.InitialDir := '';
    end;
    
    if SaveDlg.Execute then
    begin
      FileName := SaveDlg.FileName;
      Result := True;
    end
    else
      ShowMessage('Export cancelled by user');
  finally
    SaveDlg.Free;
  end;
end;

var
  SavedDecimalSeparator: String[1];
begin
  // Set decimal separator for consistent machine-readable output
  SavedDecimalSeparator := DecimalSeparator;
  DecimalSeparator := '.';
  try
    if not ValidateDocumentStructure then Exit;
    IsCalculatedDataPresent := CheckCalculatedDataPresence;
    IsESDPresent := CheckESDPresence;
    if not ShowSaveDialog then Exit;

    AssignFile(OutputFile, FileName);
    Rewrite(OutputFile); // Call Rewrite outside try..finally to avoid CloseFile on unopened file
    try
      ExportGeneralSection;
      ExportDocumentSection;
      ExportFileInformationSection;
      ExportDatasetSection;
      ExportRadiationSection;
      ExportScanPropertiesSection;
      ExportStatisticsSection;
      ExportGlobalParametersSection;
      ExportPhasesSection;
      ExportRefinementSummarySection;
      ExportPeaksSection;
      ExportDataPointsSection;
      
      ShowMessage('Structured data saved successfully.' + #13#10 + 'File: ' + FileName);
    finally
      CloseFile(OutputFile);
    end;
  except
    ShowMessage('Critical error occurred while writing the file.');
  end;
  
  // Restore original global decimal separator
  DecimalSeparator := SavedDecimalSeparator;
end.
