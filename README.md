# HighScore Plus XRD Data Export Script

A comprehensive Pascal script for exporting structured X-ray diffraction (XRD) data from PANalytical HighScore Plus software in tab-separated format.

## Overview

This project provides a complete solution for exporting detailed XRD data from HighScore Plus documents. The main script `export_data.pas` extracts comprehensive information including document metadata, scan parameters, phase information, peak data, refinement parameters, and raw scan points with both observed and calculated intensities.

## Features

- **Structured Data Export**: Outputs data in organized sections with clear headers.
- **Value with Deviation Formatting**: All refinable parameters (cell dimensions, profile shapes, peak positions/areas, etc.) are exported with their Estimated Standard Deviations (ESD) in a clear `value +- deviation` format.
- **Comprehensive Coverage**: Includes all major XRD data types:
  - Document metadata and file information
  - Scan parameters and radiation properties
  - Phase information (weight percentages, cell parameters, profile parameters like U,V,W)
  - Peak data with assignments and FWHM
  - Refinement statistics, global parameters, and background coefficients
  - Raw scan points (observed, calculated, and background intensities)
- **Error Handling**: Robust error protection with safe data access functions to prevent script crashes.
- **Memory Efficient**: Streaming output for large datasets.
- **High Compatibility**: Tested with HighScore Plus version 3.0.5.15611.

## Usage

1. Open an XRD document in HighScore Plus
2. Copy the Pascal code from `export_data.pas` into the HighScore Plus script editor
3. Run the script
4. Select output file location when prompted
5. Review the exported structured data in the generated text file

The exported file will contain multiple sections:
- `[GENERAL]` - Export metadata
- `[DOCUMENT]` - Document information
- `[FILE_INFORMATION]` - File properties
- `[DATASET]` - Dataset parameters
- `[RADIATION]` - Radiation properties
- `[SCAN_PROPERTIES]` - Scan settings
- `[STATISTICS]` - Data statistics
- `[GLOBAL_PARAMETERS]` - Refinement parameters & background coefficients
- `[PHASES]` - Phase information with cell & profile parameters
- `[REFINEMENT_SUMMARY]` - Refinement summary
- `[PEAKS]` - Peak data with assignments
- `[DATA_POINTS]` - Raw scan data

## Export Format

The data is exported in tab-separated values (TSV) format with structured sections:
- Headers clearly define each data section.
- Tab-separated values for easy import into spreadsheet applications (Excel, Origin, Python/Pandas).
- Guaranteed dot `.` decimal separator regardless of Windows locale settings.

## Requirements

- HighScore Plus (tested with version 3.0.5.15611)
- **FastScript Compatibility**: The script is optimized for the FastScript engine used in HighScore Plus. Note that standard Pascal `Char` type is not supported; `String[1]` is used as a replacement.
- For HTML docs formatting: Python with BeautifulSoup4 library

## Development & API Guidelines

### HighScore API Availability
Some properties appear in documentation but are actually inaccessible at runtime.
- **Inaccessible properties**: `AsReceivedWeightPercentage`, `ReCalculatedWeightPercentage`, `TScan.ScanProperties` (SampleName, Mode, etc.).
- **Strategy**: Always use try-catch blocks. If a "Property not found" error occurs, it must be removed from export or caught safely.

### Documentation Study
Official documentation is the primary source of truth.

### Pascal Syntax for HighScore (FastScript)
- **No complex enums**: Use simple integers or case statements.
- **No 'with' statements**: Access properties directly to avoid scope confusion.
- **No complex Exception objects**: Use simple `try...except...end` without `on E: Exception`.
- **No 'do' in wrong places**: Ensure `for` and `while` loops have the `do` keyword correctly placed.
- **Types**: Prefer `Double`, `Integer`, `string`. **Use `Variant` specifically when accessing complex nested OLE objects** (like `TExtendedValue` returned by `WeightPercentage` or cell parameters) to bypass strict typing limitations in the FastScript engine.

## Version History

- **Version 1.4.1**: 
  - Fixed FastScript compatibility (replaced `Char` with `String[1]`).
  - Improved NaN/Inf detection in floating-point values.
  - Refined file handling and error reporting.
- **Version 1.4**: 
  - Added `SchemaVersion: 2.0` for tracking format changes.
  - Implemented global `DecimalSeparator` restoration using try..finally block.
  - Improved calculated data detection via multi-point sampling.
- **Version 1.3**: 
  - Fixed local `DecimalSeparator` and improved `SafeGetFloat` reliability.
- **Version 1.2**: 
  - Added refinable parameters formatting (`value +- deviation`).
  - Added Phase Weight Percentage and Profile Parameters export.
  - Added Background Coefficients export.
- **Version 1.1**: Initial refactored release with comprehensive XRD data export.